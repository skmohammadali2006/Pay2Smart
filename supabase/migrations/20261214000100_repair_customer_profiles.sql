-- Pay2Smart — repair accounts created before the signup trigger existed.
--
-- Safe to run on a live project: every statement is idempotent and only adds
-- rows that are missing. It also restores the service-role grants that edge
-- functions rely on and refreshes PostgREST's schema cache.

-- 1. Profiles for Auth users that have none.
insert into public.profiles (id, email, phone, full_name, referral_code)
select
  u.id,
  coalesce(nullif(lower(btrim(u.email)), ''), u.id::text || '@phone.pay2smart.in'),
  nullif(btrim(coalesce(u.raw_user_meta_data ->> 'phone', u.phone, '')), ''),
  left(
    coalesce(
      nullif(btrim(coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name', '')), ''),
      'Pay2Smart user'
    ),
    60
  ),
  upper(substr(md5(u.id::text || clock_timestamp()::text), 1, 8))
from auth.users u
where not exists (select 1 from public.profiles p where p.id = u.id)
  and not exists (
    select 1 from public.profiles p2
    where lower(p2.email) = lower(coalesce(nullif(btrim(u.email), ''), u.id::text || '@phone.pay2smart.in'))
  );

-- 2. Wallet for every profile (the trigger normally does this).
insert into public.wallets (user_id)
select p.id
from public.profiles p
where not exists (select 1 from public.wallets w where w.user_id = p.id);

-- 3. Service role must be able to read/write every table, otherwise edge
--    functions see an empty profile and answer "Account not found".
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- 4. Ask PostgREST to pick up the changes immediately.
notify pgrst, 'reload schema';
