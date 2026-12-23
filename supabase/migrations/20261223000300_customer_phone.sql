-- Pay2Smart — customer mobile number
--
-- New signups and sign-ins require a 10-digit Indian mobile number in the app.
-- Store it in one canonical format (+91XXXXXXXXXX) so search, notifications and
-- the admin panel always match the same value. Existing profiles are
-- backfilled from Auth metadata/phone where a usable number exists; legacy and
-- staff Auth accounts without a number stay null until they add one.
--
-- The admin_users view already exposes phone next to email; it is refreshed
-- here as well so the console can show both immediately.

alter table public.profiles add column if not exists phone text;
create index if not exists profiles_phone_idx on public.profiles (phone);

-- Accepts 9876543210, 09876543210, 919876543210 or +91 98765 43210 and returns
-- +919876543210. Returns null for anything that is not a valid Indian mobile.
create or replace function public.normalize_phone(p_phone text)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  v_digits text;
begin
  v_digits := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
  if length(v_digits) = 12 and left(v_digits, 2) = '91' then
    v_digits := substr(v_digits, 3);
  elsif length(v_digits) = 11 and left(v_digits, 1) = '0' then
    v_digits := substr(v_digits, 2);
  end if;

  if v_digits !~ '^[6-9][0-9]{9}$' then
    return null;
  end if;

  return '+91' || v_digits;
end;
$$;

revoke all on function public.normalize_phone(text) from public, anon;
grant execute on function public.normalize_phone(text) to authenticated, service_role;

-- Backfill valid numbers from Auth data and canonicalize existing ones.
update public.profiles p
set phone = coalesce(
      public.normalize_phone(p.phone),
      public.normalize_phone(u.raw_user_meta_data ->> 'phone'),
      public.normalize_phone(u.phone)
    ),
    updated_at = now()
from auth.users u
where u.id = p.id
  and p.phone is distinct from coalesce(
    public.normalize_phone(p.phone),
    public.normalize_phone(u.raw_user_meta_data ->> 'phone'),
    public.normalize_phone(u.phone)
  );

-- Keep every stored phone canonical. A profile that already has a number
-- cannot clear it; a non-empty invalid value is rejected on insert or update.
-- Null stays allowed at the table level for legacy/staff Auth accounts.
create or replace function public.normalize_profile_phone()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_phone text;
begin
  v_phone := public.normalize_phone(new.phone);
  if v_phone is null then
    if nullif(btrim(coalesce(new.phone, '')), '') is not null then
      raise exception 'INVALID_PHONE' using errcode = '23514';
    end if;
    if tg_op = 'UPDATE' and old.phone is not null then
      raise exception 'PHONE_REQUIRED' using errcode = '23514';
    end if;
    new.phone := null;
  else
    new.phone := v_phone;
  end if;
  return new;
end;
$$;

revoke all on function public.normalize_profile_phone() from public, anon;
grant execute on function public.normalize_profile_phone() to authenticated, service_role;

drop trigger if exists trg_profiles_normalize_phone on public.profiles;
create trigger trg_profiles_normalize_phone
  before insert or update of phone on public.profiles
  for each row execute function public.normalize_profile_phone();

-- Admin customer list: phone and email side by side.
create or replace view public.admin_users
with (security_invoker = true) as
select p.id, p.phone, p.email, p.full_name, p.referral_code, p.status,
       p.created_at, p.last_login_at,
       coalesce(w.balance_paise, 0) as balance_paise,
       (select count(*) from public.orders o where o.user_id = p.id) as orders_count,
       (select coalesce(sum(o.amount_paise), 0) from public.orders o
         where o.user_id = p.id and o.status = 'success') as lifetime_paise
from public.profiles p
left join public.wallets w on w.user_id = p.id;

grant select on public.admin_users to authenticated;

notify pgrst, 'reload schema';
