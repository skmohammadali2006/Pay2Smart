-- RechargePay — one-shot Supabase setup
-- Paste this entire file into Supabase Dashboard → SQL Editor → New query → Run.
-- It applies the four migrations in order, then backfills profiles and wallets
-- for Auth users that were created before the trigger existed. Safe to re-run.
--
-- After it finishes, the app's "public.get_my_profile" error goes away.


-- ===========================================================================
-- supabase/migrations/20261212000100_schema.sql
-- ===========================================================================

-- RechargePay — core schema
-- Money is stored as integer paise (1 rupee = 100 paise). Never use floats.
-- Financial mutations happen only through SECURITY DEFINER functions declared in
-- 20261212000200_functions.sql; clients never write wallet or order rows directly.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Staff
-- ---------------------------------------------------------------------------
-- Staff sign in with Supabase Auth (email + password). A row here grants
-- access to the admin website. The mobile app never sees this table.
create table if not exists public.staff (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  email       text not null,
  full_name   text not null default '',
  role        text not null default 'support'
              check (role in ('admin', 'ops', 'support')),
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Customers
-- ---------------------------------------------------------------------------
-- Customers sign in with Supabase Auth (email + password). The profile row is
-- created by the auth.users trigger in 20261212000200_functions.sql, with the
-- same UUID so auth.uid() works in every RLS policy.
create table if not exists public.profiles (
  id             uuid primary key references auth.users (id) on delete cascade,
  email          text not null,
  phone          text,
  full_name      text not null default '',
  referral_code  text not null unique,
  referred_by    uuid references public.profiles (id),
  status         text not null default 'active'
                 check (status in ('active', 'blocked', 'closed')),
  blocked_reason text,
  tpin_hash      text,
  last_login_at  timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create unique index if not exists profiles_email_unique_idx
  on public.profiles (lower(email));
create index if not exists profiles_phone_idx on public.profiles (phone);
create index if not exists profiles_referral_idx on public.profiles (referral_code);

create table if not exists public.wallets (
  user_id     uuid primary key references public.profiles (id) on delete cascade,
  balance_paise bigint not null default 0 check (balance_paise >= 0),
  updated_at  timestamptz not null default now()
);

create table if not exists public.wallet_ledger (
  id             bigint generated always as identity primary key,
  user_id        uuid not null references public.profiles (id) on delete cascade,
  delta_paise    bigint not null,
  balance_after_paise bigint not null,
  entry_type     text not null
                 check (entry_type in ('topup', 'recharge', 'refund', 'cashback',
                                       'referral', 'adjustment', 'reversal')),
  reference_type text not null default '',
  reference_id   text not null default '',
  note           text,
  created_by     uuid,
  created_at     timestamptz not null default now()
);

-- One ledger entry per business event: retries can never double-credit.
create unique index if not exists wallet_ledger_idempotency_idx
  on public.wallet_ledger (user_id, entry_type, reference_type, reference_id)
  where reference_id <> '';

create index if not exists wallet_ledger_user_idx
  on public.wallet_ledger (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Catalogue
-- ---------------------------------------------------------------------------
create table if not exists public.categories (
  id             text primary key,
  name           text not null,
  group_name     text not null,
  kind           text not null default 'biller'
                 check (kind in ('plan', 'biller', 'amount')),
  icon           text not null default 'receipt',
  badge          text check (badge in ('Popular', 'New', 'Trending')),
  tagline        text not null default '',
  input_label    text not null default 'Customer number',
  input_hint     text not null default '',
  input_type     text not null default 'text'
                 check (input_type in ('text', 'mobile', 'number', 'vehicle')),
  commission_bps integer not null default 150 check (commission_bps between 0 and 10000),
  sort_order     integer not null default 0,
  is_active      boolean not null default true,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table if not exists public.operators (
  code         text primary key,
  category_id  text not null references public.categories (id) on delete cascade,
  name         text not null,
  short_name   text not null default '',
  color        text not null default '#0F172A',
  logo_text    text not null default '',
  is_active    boolean not null default true,
  sort_order   integer not null default 0
);

create index if not exists operators_category_idx on public.operators (category_id, sort_order);

create table if not exists public.circles (
  code       text primary key,
  name       text not null,
  is_active  boolean not null default true,
  sort_order integer not null default 0
);

create table if not exists public.plans (
  id             bigint generated always as identity primary key,
  operator_code  text not null references public.operators (code) on delete cascade,
  circle_code    text references public.circles (code),
  amount_paise   bigint not null check (amount_paise > 0),
  plan_type      text not null default 'prepaid'
                 check (plan_type in ('prepaid', 'postpaid', 'topup', 'data', 'combo', 'dth')),
  validity_label text not null default '',
  data_label     text not null default '',
  description    text not null default '',
  is_popular     boolean not null default false,
  is_active      boolean not null default true,
  sort_order     integer not null default 0,
  created_at     timestamptz not null default now()
);

create index if not exists plans_operator_idx on public.plans (operator_code, amount_paise);

create table if not exists public.billers (
  id             uuid primary key default gen_random_uuid(),
  category_id    text not null references public.categories (id) on delete cascade,
  code           text not null unique,
  name           text not null,
  short_name     text not null default '',
  state          text not null default 'All India',
  logo_text      text not null default '',
  supports_fetch boolean not null default true,
  min_amount_paise bigint not null default 1000,
  max_amount_paise bigint not null default 5000000,
  commission_bps integer,
  is_active      boolean not null default true,
  sort_order     integer not null default 0,
  created_at     timestamptz not null default now()
);

create index if not exists billers_category_idx on public.billers (category_id, sort_order);

-- ---------------------------------------------------------------------------
-- Orders
-- ---------------------------------------------------------------------------
create table if not exists public.orders (
  id               uuid primary key default gen_random_uuid(),
  order_no         bigint generated always as identity unique,
  user_id          uuid not null references public.profiles (id) on delete cascade,
  category_id      text not null references public.categories (id),
  operator_code    text,
  biller_id        uuid references public.billers (id),
  account_ref      text not null,
  circle_code      text,
  plan_id          bigint references public.plans (id),
  amount_paise     bigint not null check (amount_paise > 0),
  cashback_paise   bigint not null default 0 check (cashback_paise >= 0),
  commission_paise bigint not null default 0,
  coupon_code      text,
  status           text not null default 'created'
                   check (status in ('created', 'processing', 'success', 'failed', 'refunded')),
  provider         text not null default 'demo',
  provider_ref     text,
  failure_reason   text,
  idempotency_key  text not null,
  meta             jsonb not null default '{}'::jsonb,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  completed_at     timestamptz
);

create unique index if not exists orders_idempotency_idx
  on public.orders (user_id, idempotency_key);
create index if not exists orders_user_idx on public.orders (user_id, created_at desc);
create index if not exists orders_status_idx on public.orders (status, created_at desc);
create index if not exists orders_created_idx on public.orders (created_at desc);

-- ---------------------------------------------------------------------------
-- Money in (top-ups)
-- ---------------------------------------------------------------------------
create table if not exists public.topups (
  id            uuid primary key default gen_random_uuid(),
  topup_no      bigint generated always as identity unique,
  user_id       uuid not null references public.profiles (id) on delete cascade,
  amount_paise  bigint not null check (amount_paise > 0),
  method        text not null default 'upi_intent'
                check (method in ('upi_intent', 'upi_qr', 'gateway', 'manual')),
  status        text not null default 'pending'
                check (status in ('pending', 'paid', 'failed', 'expired', 'rejected')),
  gateway_ref   text,
  utr           text,
  screenshot_url text,
  utr_submitted_at timestamptz,
  note          text,
  credited_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index if not exists topups_user_idx on public.topups (user_id, created_at desc);
create index if not exists topups_status_idx on public.topups (status, created_at desc);

-- ---------------------------------------------------------------------------
-- Coupons & rewards
-- ---------------------------------------------------------------------------
create table if not exists public.coupons (
  code            text primary key,
  title           text not null,
  description     text not null default '',
  discount_type   text not null default 'percent'
                  check (discount_type in ('percent', 'flat')),
  percent_bps     integer not null default 0 check (percent_bps between 0 and 10000),
  flat_paise      bigint not null default 0 check (flat_paise >= 0),
  max_discount_paise bigint not null default 0,
  min_order_paise bigint not null default 0,
  categories      text[] not null default '{}',
  max_uses        integer not null default 0,
  used_count      integer not null default 0,
  per_user_limit  integer not null default 1,
  starts_at       timestamptz not null default now(),
  expires_at      timestamptz,
  is_active       boolean not null default true,
  created_at      timestamptz not null default now()
);

create table if not exists public.coupon_redemptions (
  id          bigint generated always as identity primary key,
  coupon_code text not null references public.coupons (code) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  order_id    uuid not null references public.orders (id) on delete cascade,
  discount_paise bigint not null,
  created_at  timestamptz not null default now(),
  unique (user_id, order_id)
);

-- ---------------------------------------------------------------------------
-- Support & engagement
-- ---------------------------------------------------------------------------
create table if not exists public.support_tickets (
  id             uuid primary key default gen_random_uuid(),
  ticket_no      bigint generated always as identity unique,
  user_id        uuid not null references public.profiles (id) on delete cascade,
  subject        text not null,
  category       text not null default 'general',
  priority       text not null default 'normal'
                 check (priority in ('low', 'normal', 'high', 'urgent')),
  status         text not null default 'open'
                 check (status in ('open', 'pending', 'resolved', 'closed')),
  source         text not null default 'app' check (source in ('app', 'whatsapp', 'admin')),
  last_message_at timestamptz not null default now(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create index if not exists support_tickets_user_idx on public.support_tickets (user_id, created_at desc);
create index if not exists support_tickets_status_idx on public.support_tickets (status, last_message_at desc);

create table if not exists public.support_messages (
  id         bigint generated always as identity primary key,
  ticket_id  uuid not null references public.support_tickets (id) on delete cascade,
  sender     text not null check (sender in ('user', 'staff', 'system')),
  sender_id  uuid,
  body       text not null,
  created_at timestamptz not null default now()
);

create index if not exists support_messages_ticket_idx on public.support_messages (ticket_id, created_at);

create table if not exists public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid references public.profiles (id) on delete cascade,
  audience   text not null default 'user' check (audience in ('user', 'all')),
  title      text not null,
  body       text not null,
  image_url  text,
  action_type text not null default 'none'
              check (action_type in ('none', 'wallet', 'orders', 'support', 'url')),
  action_value text,
  read_at    timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);

create table if not exists public.banners (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  subtitle    text not null default '',
  image_url   text,
  action_type text not null default 'none'
              check (action_type in ('none', 'category', 'url', 'wallet')),
  action_value text,
  sort_order  integer not null default 0,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Admin configuration & audit
-- ---------------------------------------------------------------------------
create table if not exists public.app_settings (
  id                  integer primary key default 1 check (id = 1),
  app_name            text not null default 'RechargePay',
  support_whatsapp    text not null default '919999999999',
  support_phone       text not null default '+919999999999',
  support_email       text not null default 'care@example.com',
  upi_vpa             text not null default 'rechargepay@upi',
  upi_name            text not null default 'RechargePay',
  upi_qr_url          text not null default '',
  upi_instructions    text not null default 'Pay the exact amount, then submit the UTR and a screenshot of the payment.',
  app_tagline         text not null default 'Every bill. One wallet.',
  signup_enabled      boolean not null default true,
  provider_mode       text not null default 'demo' check (provider_mode in ('demo', 'live')),
  provider_name       text not null default 'demo',
  min_topup_paise     bigint not null default 10000,
  max_topup_paise     bigint not null default 1000000,
  min_recharge_paise  bigint not null default 1000,
  max_recharge_paise  bigint not null default 5000000,
  cashback_percent_bps integer not null default 0,
  referral_bonus_paise bigint not null default 0,
  maintenance_mode    boolean not null default false,
  maintenance_message text not null default 'Recharges are paused for a short maintenance window. Please try again soon.',
  announcement        text not null default '',
  updated_at          timestamptz not null default now(),
  updated_by          uuid
);

-- Editable legal / informational pages shown inside the app.
create table if not exists public.content_pages (
  slug        text primary key,
  title       text not null,
  body        text not null default '',
  is_active   boolean not null default true,
  updated_at  timestamptz not null default now(),
  updated_by  uuid
);

create table if not exists public.audit_log (
  id         bigint generated always as identity primary key,
  actor_id   uuid,
  actor_email text,
  action     text not null,
  entity     text not null default '',
  entity_id  text not null default '',
  details    jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists audit_log_created_idx on public.audit_log (created_at desc);

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

do $$
declare
  t text;
begin
  foreach t in array array['profiles', 'categories', 'orders', 'topups', 'support_tickets', 'app_settings', 'staff', 'content_pages']
  loop
    execute format('drop trigger if exists trg_touch_%1$s on public.%1$s', t);
    execute format('create trigger trg_touch_%1$s before update on public.%1$s
                    for each row execute function public.touch_updated_at()', t);
  end loop;
end $$;

create or replace function public.create_wallet_for_profile()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.wallets (user_id) values (new.id)
  on conflict (user_id) do nothing;
  return new;
end $$;

drop trigger if exists trg_profile_wallet on public.profiles;
create trigger trg_profile_wallet after insert on public.profiles
  for each row execute function public.create_wallet_for_profile();

-- ===========================================================================
-- supabase/migrations/20261212000200_functions.sql
-- ===========================================================================

-- RechargePay — business functions
-- SECURITY DEFINER functions are the only way money moves. They are owned by
-- postgres and are not callable by app users unless explicitly granted.

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.is_staff(p_roles text[] default null)
returns boolean
language sql stable security definer set search_path = public, extensions
as $$
  select exists (
    select 1 from public.staff s
    where s.user_id = auth.uid()
      and s.is_active
      and (p_roles is null or s.role = any (p_roles))
  );
$$;

revoke all on function public.is_staff(text[]) from public, anon;
grant execute on function public.is_staff(text[]) to authenticated, service_role;

create or replace function public.log_audit(
  p_actor uuid,
  p_email text,
  p_action text,
  p_entity text default '',
  p_entity_id text default '',
  p_details jsonb default '{}'::jsonb
) returns void
language sql security definer set search_path = public, extensions
as $$
  insert into public.audit_log (actor_id, actor_email, action, entity, entity_id, details)
  values (p_actor, p_email, p_action, p_entity, p_entity_id, p_details);
$$;

revoke all on function public.log_audit(uuid, text, text, text, text, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Customer bootstrap: every Supabase Auth user gets a profile + wallet.
-- ---------------------------------------------------------------------------
create or replace function public.make_referral_code(p_seed text)
returns text
language plpgsql volatile security definer set search_path = public, extensions
as $$
declare
  v_code text;
  v_try integer := 0;
begin
  loop
    v_code := upper(substr(encode(digest(p_seed || v_try::text, 'sha256'), 'hex'), 1, 8));
    exit when not exists (select 1 from public.profiles where referral_code = v_code);
    v_try := v_try + 1;
    if v_try > 20 then
      v_code := upper(substr(encode(digest(gen_random_uuid()::text, 'sha256'), 'hex'), 1, 8));
      exit;
    end if;
  end loop;
  return v_code;
end $$;

revoke all on function public.make_referral_code(text) from public, anon, authenticated;

create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_name text;
  v_phone text;
  v_referral text;
  v_referrer uuid;
  v_bonus bigint := 0;
begin
  v_name := btrim(coalesce(new.raw_user_meta_data ->> 'full_name', ''));
  v_phone := nullif(btrim(coalesce(new.raw_user_meta_data ->> 'phone', new.phone, '')), '');
  v_referral := upper(btrim(coalesce(new.raw_user_meta_data ->> 'referral_code', '')));

  insert into public.profiles (id, email, phone, full_name, referral_code)
  values (
    new.id,
    coalesce(new.email, ''),
    v_phone,
    left(coalesce(nullif(v_name, ''), 'RechargePay user'), 60),
    public.make_referral_code(new.id::text)
  )
  on conflict (id) do nothing;

  insert into public.wallets (user_id) values (new.id)
  on conflict (user_id) do nothing;

  if v_referral <> '' then
    select id into v_referrer from public.profiles
     where referral_code = v_referral and id <> new.id limit 1;
    if found then
      update public.profiles set referred_by = v_referrer where id = new.id;
      select referral_bonus_paise into v_bonus from public.app_settings where id = 1;
      if coalesce(v_bonus, 0) > 0 then
        perform public.wallet_apply(new.id, v_bonus, 'referral', 'welcome', new.id::text,
          'Welcome bonus from referral code ' || v_referral, null);
        perform public.wallet_apply(v_referrer, v_bonus, 'referral', 'referral', new.id::text,
          'Referral bonus for inviting a friend', null);
      end if;
    end if;
  end if;

  insert into public.notifications (user_id, title, body, action_type)
  values (new.id, 'Welcome to RechargePay',
          'Your wallet is ready. Add money with UPI and pay any recharge or bill in seconds.',
          'wallet');

  return new;
end $$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.get_my_profile()
returns jsonb
language sql stable security definer set search_path = public, extensions
as $$
  select jsonb_build_object(
    'id', p.id,
    'email', p.email,
    'phone', coalesce(p.phone, ''),
    'full_name', p.full_name,
    'referral_code', p.referral_code,
    'status', p.status,
    'has_tpin', (p.tpin_hash is not null and p.tpin_hash <> ''),
    'wallet_balance', coalesce(w.balance_paise, 0),
    'created_at', p.created_at
  )
  from public.profiles p
  left join public.wallets w on w.user_id = p.id
  where p.id = auth.uid();
$$;

revoke all on function public.get_my_profile() from public, anon;
grant execute on function public.get_my_profile() to authenticated;

-- ---------------------------------------------------------------------------
-- Wallet engine
-- ---------------------------------------------------------------------------
create or replace function public.wallet_apply(
  p_user uuid,
  p_delta bigint,
  p_kind text,
  p_ref_type text default '',
  p_ref_id text default '',
  p_note text default null,
  p_created_by uuid default null
) returns bigint
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_balance bigint;
  v_new bigint;
begin
  if p_delta = 0 then
    select balance_paise into v_balance from public.wallets where user_id = p_user;
    return coalesce(v_balance, 0);
  end if;

  if p_kind not in ('topup', 'recharge', 'refund', 'cashback', 'referral', 'adjustment', 'reversal') then
    raise exception 'INVALID_LEDGER_TYPE';
  end if;

  -- Idempotency: the same business event can only move money once.
  if p_ref_id <> '' and exists (
    select 1 from public.wallet_ledger
    where user_id = p_user and entry_type = p_kind
      and reference_type = p_ref_type and reference_id = p_ref_id
  ) then
    select balance_paise into v_balance from public.wallets where user_id = p_user;
    return coalesce(v_balance, 0);
  end if;

  select balance_paise into v_balance
  from public.wallets where user_id = p_user for update;

  if not found then
    raise exception 'WALLET_NOT_FOUND';
  end if;

  v_new := v_balance + p_delta;
  if v_new < 0 then
    raise exception 'INSUFFICIENT_BALANCE';
  end if;

  update public.wallets
     set balance_paise = v_new, updated_at = now()
   where user_id = p_user;

  insert into public.wallet_ledger
    (user_id, delta_paise, balance_after_paise, entry_type,
     reference_type, reference_id, note, created_by)
  values
    (p_user, p_delta, v_new, p_kind,
     coalesce(p_ref_type, ''), coalesce(p_ref_id, ''), p_note, p_created_by);

  return v_new;
end $$;

revoke all on function public.wallet_apply(uuid, bigint, text, text, text, text, uuid) from public, anon, authenticated;
grant execute on function public.wallet_apply(uuid, bigint, text, text, text, text, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- TPIN
-- ---------------------------------------------------------------------------
create or replace function public.verify_tpin(p_user uuid, p_pin text)
returns boolean
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_hash text;
begin
  select tpin_hash into v_hash from public.profiles where id = p_user;
  if v_hash is null or v_hash = '' then
    return false;
  end if;
  return v_hash = crypt(p_pin, v_hash);
end $$;

revoke all on function public.verify_tpin(uuid, text) from public, anon, authenticated;
grant execute on function public.verify_tpin(uuid, text) to service_role;

create or replace function public.set_tpin(p_pin text, p_old_pin text default null)
returns void
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_user uuid := auth.uid();
  v_hash text;
begin
  if v_user is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  if p_pin !~ '^[0-9]{4}$' then
    raise exception 'TPIN_MUST_BE_4_DIGITS';
  end if;

  select tpin_hash into v_hash from public.profiles where id = v_user for update;
  if not found then
    raise exception 'PROFILE_NOT_FOUND';
  end if;
  if v_hash is not null and v_hash <> '' then
    if p_old_pin is null or v_hash <> crypt(p_old_pin, v_hash) then
      raise exception 'INVALID_TPIN';
    end if;
  end if;

  update public.profiles
     set tpin_hash = crypt(p_pin, gen_salt('bf', 8)), updated_at = now()
   where id = v_user;

  insert into public.audit_log (actor_id, action, entity, entity_id)
  values (v_user, 'tpin.changed', 'profile', v_user::text);
end $$;

revoke all on function public.set_tpin(text, text) from public, anon;
grant execute on function public.set_tpin(text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Coupons
-- ---------------------------------------------------------------------------
create or replace function public.coupon_discount(
  p_code text,
  p_user uuid,
  p_amount bigint,
  p_category text
) returns bigint
language plpgsql security definer set search_path = public, extensions
as $$
declare
  c public.coupons%rowtype;
  v_used integer;
  v_discount bigint;
begin
  if p_code is null or btrim(p_code) = '' then
    return 0;
  end if;

  select * into c from public.coupons
   where code = upper(btrim(p_code)) for update;

  if not found or not c.is_active then
    raise exception 'COUPON_INVALID';
  end if;
  if c.starts_at > now() or (c.expires_at is not null and c.expires_at < now()) then
    raise exception 'COUPON_EXPIRED';
  end if;
  if p_amount < c.min_order_paise then
    raise exception 'COUPON_MIN_ORDER';
  end if;
  if cardinality(c.categories) > 0 and not (p_category = any (c.categories)) then
    raise exception 'COUPON_NOT_FOR_SERVICE';
  end if;
  if c.max_uses > 0 and c.used_count >= c.max_uses then
    raise exception 'COUPON_EXHAUSTED';
  end if;

  select count(*) into v_used
    from public.coupon_redemptions
   where coupon_code = c.code and user_id = p_user;
  if v_used >= c.per_user_limit then
    raise exception 'COUPON_ALREADY_USED';
  end if;

  if c.discount_type = 'percent' then
    v_discount := (p_amount * c.percent_bps) / 10000;
    if c.max_discount_paise > 0 and v_discount > c.max_discount_paise then
      v_discount := c.max_discount_paise;
    end if;
  else
    v_discount := c.flat_paise;
  end if;

  if v_discount > p_amount then
    v_discount := p_amount;
  end if;
  return greatest(v_discount, 0);
end $$;

revoke all on function public.coupon_discount(text, uuid, bigint, text) from public, anon, authenticated;

create or replace function public.validate_coupon(
  p_code text,
  p_amount bigint,
  p_category text
) returns jsonb
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_user uuid := auth.uid();
  v_discount bigint;
begin
  if v_user is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  v_discount := public.coupon_discount(p_code, v_user, p_amount, p_category);
  return jsonb_build_object('valid', true, 'discount_paise', v_discount);
exception
  when others then
    return jsonb_build_object('valid', false, 'discount_paise', 0, 'message', sqlerrm);
end $$;

revoke all on function public.validate_coupon(text, bigint, text) from public, anon;
grant execute on function public.validate_coupon(text, bigint, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Recharge / bill payment
-- ---------------------------------------------------------------------------
create or replace function public.start_recharge(
  p_user uuid,
  p_category text,
  p_operator text,
  p_biller uuid,
  p_account text,
  p_circle text,
  p_plan bigint,
  p_amount bigint,
  p_coupon text,
  p_idempotency text,
  p_meta jsonb default '{}'::jsonb
) returns jsonb
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_settings public.app_settings%rowtype;
  v_category public.categories%rowtype;
  v_biller public.billers%rowtype;
  v_operator public.operators%rowtype;
  v_plan public.plans%rowtype;
  v_order public.orders%rowtype;
  v_discount bigint := 0;
  v_commission bigint := 0;
  v_bps integer := 0;
  v_balance bigint;
  v_coupon text := nullif(upper(btrim(coalesce(p_coupon, ''))), '');
begin
  if p_idempotency is null or length(p_idempotency) < 8 then
    raise exception 'IDEMPOTENCY_REQUIRED';
  end if;

  -- Fast path: the same tap replayed.
  select * into v_order from public.orders
   where user_id = p_user and idempotency_key = p_idempotency;
  if found then
    select balance_paise into v_balance from public.wallets where user_id = p_user;
    return to_jsonb(v_order) || jsonb_build_object('wallet_balance', v_balance, 'replayed', true);
  end if;

  select * into v_settings from public.app_settings where id = 1;
  if not found then raise exception 'NOT_CONFIGURED'; end if;
  if v_settings.maintenance_mode then raise exception 'MAINTENANCE'; end if;

  select * into v_category from public.categories
   where id = p_category and is_active;
  if not found then raise exception 'SERVICE_UNAVAILABLE'; end if;

  if p_account is null or length(btrim(p_account)) < 3 or length(p_account) > 64 then
    raise exception 'INVALID_ACCOUNT';
  end if;
  if p_amount is null or p_amount < v_settings.min_recharge_paise
     or p_amount > v_settings.max_recharge_paise then
    raise exception 'AMOUNT_OUT_OF_RANGE';
  end if;

  if p_operator is not null and p_operator <> '' then
    select * into v_operator from public.operators
     where code = p_operator and category_id = p_category and is_active;
    if not found then raise exception 'OPERATOR_UNAVAILABLE'; end if;
  end if;

  if p_biller is not null then
    select * into v_biller from public.billers
     where id = p_biller and category_id = p_category and is_active;
    if not found then raise exception 'BILLER_UNAVAILABLE'; end if;
    if p_amount < v_biller.min_amount_paise or p_amount > v_biller.max_amount_paise then
      raise exception 'AMOUNT_OUT_OF_RANGE';
    end if;
    v_bps := coalesce(v_biller.commission_bps, v_category.commission_bps);
  else
    v_bps := v_category.commission_bps;
  end if;

  if p_plan is not null then
    select * into v_plan from public.plans where id = p_plan and is_active;
    if not found then raise exception 'PLAN_UNAVAILABLE'; end if;
    if p_operator is distinct from v_plan.operator_code then
      raise exception 'PLAN_MISMATCH';
    end if;
    if p_amount <> v_plan.amount_paise then
      raise exception 'PLAN_AMOUNT_MISMATCH';
    end if;
  end if;

  if v_coupon is not null then
    v_discount := public.coupon_discount(v_coupon, p_user, p_amount, p_category);
  elsif v_settings.cashback_percent_bps > 0 then
    v_discount := (p_amount * v_settings.cashback_percent_bps) / 10000;
  end if;

  v_commission := (p_amount * v_bps) / 10000;

  insert into public.orders (
    user_id, category_id, operator_code, biller_id, account_ref, circle_code,
    plan_id, amount_paise, cashback_paise, commission_paise, coupon_code,
    status, provider, idempotency_key, meta
  ) values (
    p_user, p_category, nullif(p_operator, ''), p_biller, btrim(p_account),
    nullif(p_circle, ''), p_plan, p_amount, v_discount, v_commission, v_coupon,
    'processing', v_settings.provider_name, p_idempotency,
    coalesce(p_meta, '{}'::jsonb) || jsonb_build_object(
      'category_name', v_category.name,
      'operator_name', coalesce(v_operator.name, ''),
      'biller_name', coalesce(v_biller.name, ''),
      'plan_label', coalesce(v_plan.description, '')
    )
  ) returning * into v_order;

  -- Debit now, inside the same transaction as the order row. If the wallet is
  -- short, the whole function raises and nothing is written.
  v_balance := public.wallet_apply(
    p_user, -p_amount, 'recharge', 'order', v_order.id::text,
    format('%s · %s', v_category.name, v_order.account_ref)
  );

  if v_coupon is not null then
    insert into public.coupon_redemptions (coupon_code, user_id, order_id, discount_paise)
    values (v_coupon, p_user, v_order.id, v_discount);
    update public.coupons set used_count = used_count + 1 where code = v_coupon;
  end if;

  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values (p_user, 'order.created', 'order', v_order.id::text,
          jsonb_build_object('amount_paise', p_amount, 'category', p_category));

  return to_jsonb(v_order) || jsonb_build_object('wallet_balance', v_balance, 'replayed', false);
exception
  when unique_violation then
    select * into v_order from public.orders
     where user_id = p_user and idempotency_key = p_idempotency;
    select balance_paise into v_balance from public.wallets where user_id = p_user;
    return to_jsonb(v_order) || jsonb_build_object('wallet_balance', v_balance, 'replayed', true);
end $$;

revoke all on function public.start_recharge(uuid, text, text, uuid, text, text, bigint, bigint, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.start_recharge(uuid, text, text, uuid, text, text, bigint, bigint, text, text, jsonb) to service_role;

create or replace function public.finish_recharge(
  p_order uuid,
  p_success boolean,
  p_provider_ref text default null,
  p_failure text default null
) returns jsonb
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_order public.orders%rowtype;
  v_balance bigint;
begin
  select * into v_order from public.orders where id = p_order for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if v_order.status in ('success', 'failed', 'refunded') then
    select balance_paise into v_balance from public.wallets where user_id = v_order.user_id;
    return jsonb_build_object('status', v_order.status, 'wallet_balance', v_balance);
  end if;

  if p_success then
    update public.orders
       set status = 'success', provider_ref = p_provider_ref,
           completed_at = now(), failure_reason = null
     where id = p_order;
    v_balance := public.wallet_apply(
      v_order.user_id, v_order.cashback_paise, 'cashback', 'order', p_order::text,
      'Cashback for order ' || v_order.order_no
    );
  else
    update public.orders
       set status = 'failed', provider_ref = p_provider_ref,
           failure_reason = coalesce(p_failure, 'Provider declined the transaction'),
           completed_at = now()
     where id = p_order;
    v_balance := public.wallet_apply(
      v_order.user_id, v_order.amount_paise, 'refund', 'order', p_order::text,
      'Refund for failed order ' || v_order.order_no
    );
  end if;

  insert into public.notifications (user_id, title, body, action_type, action_value)
  values (
    v_order.user_id,
    case when p_success then 'Recharge successful' else 'Recharge failed — money refunded' end,
    case when p_success
      then format('₹%s paid for %s. Tap to view the receipt.',
                  to_char(v_order.amount_paise / 100.0, 'FM999999990.00'),
                  coalesce(v_order.meta->>'category_name', 'your service'))
      else format('We could not complete your %s payment. ₹%s is back in your wallet.',
                  coalesce(v_order.meta->>'category_name', 'service'),
                  to_char(v_order.amount_paise / 100.0, 'FM999999990.00'))
    end,
    'orders', v_order.id::text
  );

  return jsonb_build_object(
    'status', case when p_success then 'success' else 'failed' end,
    'wallet_balance', v_balance
  );
end $$;

revoke all on function public.finish_recharge(uuid, boolean, text, text) from public, anon, authenticated;
grant execute on function public.finish_recharge(uuid, boolean, text, text) to service_role;

-- What the user sees on a receipt / history row.
create or replace function public.my_order(p_order uuid)
returns jsonb
language sql stable security definer set search_path = public, extensions
as $$
  select to_jsonb(o) || jsonb_build_object(
    'category_name', c.name,
    'category_icon', c.icon,
    'biller_name', b.name,
    'operator_name', op.name
  )
  from public.orders o
  join public.categories c on c.id = o.category_id
  left join public.billers b on b.id = o.biller_id
  left join public.operators op on op.code = o.operator_code
  where o.id = p_order and o.user_id = auth.uid();
$$;

revoke all on function public.my_order(uuid) from public, anon;
grant execute on function public.my_order(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Top-ups
-- ---------------------------------------------------------------------------
drop index if exists public.topups_utr_unique_idx;
create unique index if not exists topups_utr_live_unique_idx
  on public.topups (utr) where utr is not null and status in ('pending', 'paid');

create or replace function public.submit_topup_proof(
  p_topup uuid,
  p_utr text,
  p_screenshot_url text default null
)
returns jsonb
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_user uuid := auth.uid();
  v_topup public.topups%rowtype;
begin
  if p_utr is null or p_utr !~ '^[0-9]{8,18}$' then
    raise exception 'INVALID_UTR';
  end if;
  if p_screenshot_url is not null and length(p_screenshot_url) > 800 then
    raise exception 'INVALID_SCREENSHOT';
  end if;
  select * into v_topup from public.topups
   where id = p_topup and user_id = v_user for update;
  if not found then raise exception 'TOPUP_NOT_FOUND'; end if;
  if v_topup.status <> 'pending' then raise exception 'TOPUP_ALREADY_HANDLED'; end if;
  if exists (
    select 1 from public.topups t
     where t.utr = p_utr and t.id <> p_topup and t.status in ('pending', 'paid')
  ) then
    raise exception 'UTR_ALREADY_USED';
  end if;

  update public.topups
     set utr = p_utr,
         screenshot_url = coalesce(nullif(btrim(coalesce(p_screenshot_url, '')), ''), screenshot_url),
         method = 'manual',
         utr_submitted_at = now(),
         note = 'Payment proof submitted, awaiting verification'
   where id = p_topup;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.submit_topup_proof(uuid, text, text) from public, anon;
grant execute on function public.submit_topup_proof(uuid, text, text) to authenticated;

-- Backwards-compatible wrapper for older app builds.
create or replace function public.submit_topup_utr(p_topup uuid, p_utr text)
returns jsonb
language sql security definer set search_path = public, extensions
as $$ select public.submit_topup_proof(p_topup, p_utr, null); $$;

revoke all on function public.submit_topup_utr(uuid, text) from public, anon;
grant execute on function public.submit_topup_utr(uuid, text) to authenticated;

create or replace function public.approve_topup(
  p_topup uuid,
  p_actor uuid default null,
  p_note text default null
) returns jsonb
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_topup public.topups%rowtype;
  v_balance bigint;
  v_actor uuid := coalesce(p_actor, auth.uid());
  v_email text;
begin
  if v_actor is null or not public.is_staff(array['admin', 'ops']) then
    raise exception 'NOT_ALLOWED';
  end if;

  select * into v_topup from public.topups where id = p_topup for update;
  if not found then raise exception 'TOPUP_NOT_FOUND'; end if;
  if v_topup.status = 'paid' then
    select balance_paise into v_balance from public.wallets where user_id = v_topup.user_id;
    return jsonb_build_object('status', 'paid', 'wallet_balance', v_balance, 'replayed', true);
  end if;
  if v_topup.status <> 'pending' then raise exception 'TOPUP_NOT_PENDING'; end if;

  v_balance := public.wallet_apply(
    v_topup.user_id, v_topup.amount_paise, 'topup', 'topup', p_topup::text,
    coalesce(p_note, 'Wallet top-up confirmed'), v_actor
  );

  update public.topups
     set status = 'paid', credited_at = now(), note = coalesce(p_note, note)
   where id = p_topup;

  select email into v_email from public.staff where user_id = v_actor;
  perform public.log_audit(
    v_actor, v_email, 'topup.approved', 'topup', p_topup::text,
    jsonb_build_object('amount_paise', v_topup.amount_paise, 'user_id', v_topup.user_id)
  );

  insert into public.notifications (user_id, title, body, action_type, action_value)
  values (v_topup.user_id, 'Money added to wallet',
          format('₹%s was credited to your RechargePay wallet.',
                 to_char(v_topup.amount_paise / 100.0, 'FM999999990.00')),
          'wallet', null);

  return jsonb_build_object('status', 'paid', 'wallet_balance', v_balance, 'replayed', false);
end $$;

revoke all on function public.approve_topup(uuid, uuid, text) from public, anon;
grant execute on function public.approve_topup(uuid, uuid, text) to authenticated, service_role;

create or replace function public.reject_topup(p_topup uuid, p_reason text default null)
returns jsonb
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_actor uuid := auth.uid();
  v_topup public.topups%rowtype;
begin
  if not public.is_staff(array['admin', 'ops']) then raise exception 'NOT_ALLOWED'; end if;
  select * into v_topup from public.topups where id = p_topup for update;
  if not found then raise exception 'TOPUP_NOT_FOUND'; end if;
  if v_topup.status = 'paid' then raise exception 'ALREADY_PAID'; end if;

  update public.topups
     set status = 'rejected',
         note = coalesce(nullif(btrim(coalesce(p_reason, '')), ''), 'Payment could not be verified')
   where id = p_topup;
  perform public.log_audit(v_actor, null, 'topup.rejected', 'topup', p_topup::text,
    jsonb_build_object('reason', p_reason));
  insert into public.notifications (user_id, title, body, action_type, action_value)
  values (v_topup.user_id, 'Wallet top-up rejected',
          coalesce(nullif(btrim(coalesce(p_reason, '')), ''), 'We could not verify this payment. Please contact support.'),
          'wallet', null);
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.reject_topup(uuid, text) from public, anon;
grant execute on function public.reject_topup(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Admin operations
-- ---------------------------------------------------------------------------
create or replace function public.admin_adjust_wallet(
  p_user uuid,
  p_delta bigint,
  p_note text
) returns jsonb
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_actor uuid := auth.uid();
  v_balance bigint;
begin
  if not public.is_staff(array['admin', 'ops']) then raise exception 'NOT_ALLOWED'; end if;
  if p_delta = 0 then raise exception 'INVALID_AMOUNT'; end if;
  if p_note is null or length(btrim(p_note)) < 4 then raise exception 'NOTE_REQUIRED'; end if;

  v_balance := public.wallet_apply(
    p_user, p_delta, 'adjustment', 'manual', gen_random_uuid()::text,
    p_note, v_actor
  );

  perform public.log_audit(v_actor, null, 'wallet.adjusted', 'profile', p_user::text,
    jsonb_build_object('delta_paise', p_delta, 'note', p_note));

  return jsonb_build_object('balance_paise', v_balance);
end $$;

revoke all on function public.admin_adjust_wallet(uuid, bigint, text) from public, anon;
grant execute on function public.admin_adjust_wallet(uuid, bigint, text) to authenticated;

create or replace function public.admin_refund_order(p_order uuid, p_note text default null)
returns jsonb
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_actor uuid := auth.uid();
  v_order public.orders%rowtype;
  v_balance bigint;
begin
  if not public.is_staff(array['admin', 'ops']) then raise exception 'NOT_ALLOWED'; end if;
  select * into v_order from public.orders where id = p_order for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if v_order.status = 'refunded' then
    select balance_paise into v_balance from public.wallets where user_id = v_order.user_id;
    return jsonb_build_object('status', 'refunded', 'wallet_balance', v_balance);
  end if;
  if v_order.status = 'failed' then raise exception 'ALREADY_REFUNDED_ON_FAILURE'; end if;

  v_balance := public.wallet_apply(
    v_order.user_id, v_order.amount_paise, 'refund', 'admin_order', p_order::text,
    coalesce(p_note, 'Refund issued by support'), v_actor
  );

  update public.orders
     set status = 'refunded', completed_at = coalesce(completed_at, now()),
         failure_reason = coalesce(p_note, 'Refunded by support')
   where id = p_order;

  perform public.log_audit(v_actor, null, 'order.refunded', 'order', p_order::text,
    jsonb_build_object('amount_paise', v_order.amount_paise, 'note', p_note));

  return jsonb_build_object('status', 'refunded', 'wallet_balance', v_balance);
end $$;

revoke all on function public.admin_refund_order(uuid, text) from public, anon;
grant execute on function public.admin_refund_order(uuid, text) to authenticated;

create or replace function public.admin_reset_tpin(p_user uuid)
returns jsonb
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_actor uuid := auth.uid();
begin
  if not public.is_staff(array['admin', 'ops']) then raise exception 'NOT_ALLOWED'; end if;
  update public.profiles set tpin_hash = null where id = p_user;
  perform public.log_audit(v_actor, null, 'tpin.reset', 'profile', p_user::text);
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.admin_reset_tpin(uuid) from public, anon;
grant execute on function public.admin_reset_tpin(uuid) to authenticated;

create or replace function public.admin_set_user_status(
  p_user uuid, p_status text, p_reason text default null
) returns jsonb
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_actor uuid := auth.uid();
begin
  if not public.is_staff(array['admin', 'ops']) then raise exception 'NOT_ALLOWED'; end if;
  if p_status not in ('active', 'blocked', 'closed') then raise exception 'INVALID_STATUS'; end if;
  update public.profiles
     set status = p_status,
         blocked_reason = case when p_status = 'blocked' then p_reason else null end
   where id = p_user;
  perform public.log_audit(v_actor, null, 'user.status', 'profile', p_user::text,
    jsonb_build_object('status', p_status, 'reason', p_reason));
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.admin_set_user_status(uuid, text, text) from public, anon;
grant execute on function public.admin_set_user_status(uuid, text, text) to authenticated;

create or replace function public.admin_metrics(p_days integer default 30)
returns jsonb
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_since timestamptz := now() - make_interval(days => greatest(p_days, 1));
  v_result jsonb;
begin
  if not public.is_staff() then raise exception 'NOT_ALLOWED'; end if;

  select jsonb_build_object(
    'gmv_paise', coalesce(sum(o.amount_paise) filter (where o.status = 'success'), 0),
    'orders', count(*),
    'success_orders', count(*) filter (where o.status = 'success'),
    'failed_orders', count(*) filter (where o.status in ('failed', 'refunded')),
    'success_rate', case when count(*) = 0 then 0
      else round(100.0 * count(*) filter (where o.status = 'success') / count(*), 1) end,
    'revenue_paise', coalesce(sum(o.commission_paise - o.cashback_paise)
      filter (where o.status = 'success'), 0),
    'cashback_paise', coalesce(sum(o.cashback_paise) filter (where o.status = 'success'), 0)
  ) into v_result
  from public.orders o
  where o.created_at >= v_since;

  v_result := v_result || jsonb_build_object(
    'topups_paise', (select coalesce(sum(amount_paise), 0) from public.topups
                     where status = 'paid' and created_at >= v_since),
    'new_users', (select count(*) from public.profiles where created_at >= v_since),
    'pending_topups', (select count(*) from public.topups where status = 'pending'),
    'open_tickets', (select count(*) from public.support_tickets where status in ('open', 'pending')),
    'wallet_float_paise', (select coalesce(sum(balance_paise), 0) from public.wallets),
    'daily', coalesce((
      select jsonb_agg(row_to_json(d) order by d.day)
      from (
        select to_char(date_trunc('day', o.created_at), 'YYYY-MM-DD') as day,
               count(*) as orders,
               coalesce(sum(o.amount_paise) filter (where o.status = 'success'), 0) as gmv_paise,
               coalesce(sum(o.commission_paise) filter (where o.status = 'success'), 0) as revenue_paise
        from public.orders o
        where o.created_at >= date_trunc('day', v_since)
        group by 1
      ) d
    ), '[]'::jsonb),
    'recent_orders', coalesce((
      select jsonb_agg(row_to_json(r) order by r.created_at desc)
      from (
        select o.id, o.order_no, o.amount_paise, o.status, o.created_at,
               p.full_name, p.phone, c.name as category_name
        from public.orders o
        join public.profiles p on p.id = o.user_id
        join public.categories c on c.id = o.category_id
        order by o.created_at desc limit 8
      ) r
    ), '[]'::jsonb),
    'top_services', coalesce((
      select jsonb_agg(row_to_json(s) order by s.orders desc)
      from (
        select c.id, c.name, count(*) as orders,
               coalesce(sum(o.amount_paise) filter (where o.status = 'success'), 0) as gmv_paise
        from public.orders o
        join public.categories c on c.id = o.category_id
        where o.created_at >= v_since
        group by c.id, c.name
        order by count(*) desc limit 6
      ) s
    ), '[]'::jsonb)
  );

  return v_result;
end $$;

revoke all on function public.admin_metrics(integer) from public, anon;
grant execute on function public.admin_metrics(integer) to authenticated;

-- ---------------------------------------------------------------------------
-- Public settings (never expose provider credentials)
-- ---------------------------------------------------------------------------
drop view if exists public.public_settings;
create or replace view public.public_settings as
select app_name, app_tagline, support_whatsapp, support_phone, support_email,
       upi_vpa, upi_name, upi_qr_url, upi_instructions, signup_enabled,
       provider_mode, min_topup_paise, max_topup_paise,
       min_recharge_paise, max_recharge_paise, cashback_percent_bps,
       referral_bonus_paise, maintenance_mode, maintenance_message, announcement
from public.app_settings where id = 1;

grant select on public.public_settings to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Admin reporting views
-- ---------------------------------------------------------------------------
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

create or replace view public.admin_orders
with (security_invoker = true) as
select o.id, o.order_no, o.user_id, o.amount_paise, o.cashback_paise,
       o.commission_paise, o.status, o.category_id, o.operator_code,
       o.biller_id, o.account_ref, o.circle_code, o.provider, o.provider_ref,
       o.failure_reason, o.created_at, o.completed_at,
       p.phone, p.full_name,
       c.name as category_name, c.icon as category_icon,
       b.name as biller_name
from public.orders o
join public.profiles p on p.id = o.user_id
join public.categories c on c.id = o.category_id
left join public.billers b on b.id = o.biller_id;

grant select on public.admin_orders to authenticated;

create or replace view public.admin_wallet_ledger
with (security_invoker = true) as
select l.id, l.user_id, p.phone, p.full_name, l.delta_paise,
       l.balance_after_paise, l.entry_type, l.reference_type, l.reference_id,
       l.note, l.created_at
from public.wallet_ledger l
join public.profiles p on p.id = l.user_id;

grant select on public.admin_wallet_ledger to authenticated;

-- ===========================================================================
-- supabase/migrations/20261212000300_rls.sql
-- ===========================================================================

-- RechargePay — Row Level Security
-- Customers and staff both authenticate with Supabase Auth (email + password).
-- A customer's profile id equals auth.uid(). Staff are matched in public.staff.
-- Service-role calls (edge functions) bypass RLS by design.

alter table public.staff enable row level security;
alter table public.profiles enable row level security;
alter table public.wallets enable row level security;
alter table public.wallet_ledger enable row level security;
alter table public.categories enable row level security;
alter table public.operators enable row level security;
alter table public.circles enable row level security;
alter table public.plans enable row level security;
alter table public.billers enable row level security;
alter table public.orders enable row level security;
alter table public.topups enable row level security;
alter table public.coupons enable row level security;
alter table public.coupon_redemptions enable row level security;
alter table public.support_tickets enable row level security;
alter table public.support_messages enable row level security;
alter table public.notifications enable row level security;
alter table public.banners enable row level security;
alter table public.app_settings enable row level security;
alter table public.audit_log enable row level security;
alter table public.content_pages enable row level security;

-- ---------------------------------------------------------------------------
-- Column privileges
-- ---------------------------------------------------------------------------
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (full_name, phone) on public.profiles to authenticated;

revoke insert, update, delete on public.wallets from anon, authenticated;
revoke insert, update, delete on public.wallet_ledger from anon, authenticated;
revoke insert, update, delete on public.orders from anon, authenticated;
revoke insert, update, delete on public.topups from anon, authenticated;

grant select on public.wallets to authenticated;
grant select on public.wallet_ledger to authenticated;
grant select on public.orders to authenticated;
grant select on public.topups to authenticated;

-- Catalogue: readable by every signed-in customer; writable by staff only.
grant select on public.categories, public.operators, public.circles,
                 public.plans, public.billers, public.banners
  to authenticated;
grant insert, update, delete on public.categories, public.operators,
      public.circles, public.plans, public.billers, public.banners
  to authenticated;
grant usage, select on all sequences in schema public to authenticated;

grant select on public.coupons to authenticated;
grant insert, update, delete on public.coupons to authenticated;

grant select on public.support_tickets to authenticated;
grant insert, update on public.support_tickets to authenticated;
grant select, insert on public.support_messages to authenticated;

grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant insert, update, delete on public.notifications to authenticated;

grant select on public.app_settings to authenticated;
grant update on public.app_settings to authenticated;

grant select on public.staff to authenticated;
grant insert, update, delete on public.staff to authenticated;

grant select on public.audit_log to authenticated;

-- Legal / informational pages are readable before sign-in (privacy policy and
-- terms are linked from the login screen) and editable by staff.
grant select on public.content_pages to anon, authenticated;
grant insert, update, delete on public.content_pages to authenticated;

-- ---------------------------------------------------------------------------
-- Staff
-- ---------------------------------------------------------------------------
drop policy if exists staff_read_self on public.staff;
create policy staff_read_self on public.staff
  for select to authenticated
  using (user_id = auth.uid() or public.is_staff(array['admin']));

drop policy if exists staff_admin_write on public.staff;
create policy staff_admin_write on public.staff
  for all to authenticated
  using (public.is_staff(array['admin']))
  with check (public.is_staff(array['admin']));

-- ---------------------------------------------------------------------------
-- Profiles & wallet
-- ---------------------------------------------------------------------------
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.is_staff());

drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

drop policy if exists wallets_read on public.wallets;
create policy wallets_read on public.wallets
  for select to authenticated
  using (user_id = auth.uid() or public.is_staff());

drop policy if exists ledger_read on public.wallet_ledger;
create policy ledger_read on public.wallet_ledger
  for select to authenticated
  using (user_id = auth.uid() or public.is_staff());

-- ---------------------------------------------------------------------------
-- Catalogue
-- ---------------------------------------------------------------------------
drop policy if exists categories_read on public.categories;
create policy categories_read on public.categories
  for select to authenticated using (is_active or public.is_staff());

drop policy if exists categories_staff_write on public.categories;
create policy categories_staff_write on public.categories
  for all to authenticated
  using (public.is_staff(array['admin', 'ops']))
  with check (public.is_staff(array['admin', 'ops']));

drop policy if exists operators_read on public.operators;
create policy operators_read on public.operators
  for select to authenticated using (is_active or public.is_staff());

drop policy if exists operators_staff_write on public.operators;
create policy operators_staff_write on public.operators
  for all to authenticated
  using (public.is_staff(array['admin', 'ops']))
  with check (public.is_staff(array['admin', 'ops']));

drop policy if exists circles_read on public.circles;
create policy circles_read on public.circles
  for select to authenticated using (true);
drop policy if exists circles_staff_write on public.circles;
create policy circles_staff_write on public.circles
  for all to authenticated
  using (public.is_staff(array['admin', 'ops']))
  with check (public.is_staff(array['admin', 'ops']));

drop policy if exists plans_read on public.plans;
create policy plans_read on public.plans
  for select to authenticated using (is_active or public.is_staff());

drop policy if exists plans_staff_write on public.plans;
create policy plans_staff_write on public.plans
  for all to authenticated
  using (public.is_staff(array['admin', 'ops']))
  with check (public.is_staff(array['admin', 'ops']));

drop policy if exists billers_read on public.billers;
create policy billers_read on public.billers
  for select to authenticated using (is_active or public.is_staff());

drop policy if exists billers_staff_write on public.billers;
create policy billers_staff_write on public.billers
  for all to authenticated
  using (public.is_staff(array['admin', 'ops']))
  with check (public.is_staff(array['admin', 'ops']));

drop policy if exists banners_read on public.banners;
create policy banners_read on public.banners
  for select to authenticated using (is_active or public.is_staff());

drop policy if exists banners_staff_write on public.banners;
create policy banners_staff_write on public.banners
  for all to authenticated
  using (public.is_staff(array['admin', 'ops']))
  with check (public.is_staff(array['admin', 'ops']));

-- ---------------------------------------------------------------------------
-- Orders & top-ups
-- ---------------------------------------------------------------------------
drop policy if exists orders_read on public.orders;
create policy orders_read on public.orders
  for select to authenticated
  using (user_id = auth.uid() or public.is_staff());

drop policy if exists topups_read on public.topups;
create policy topups_read on public.topups
  for select to authenticated
  using (user_id = auth.uid() or public.is_staff());

-- ---------------------------------------------------------------------------
-- Coupons
-- ---------------------------------------------------------------------------
drop policy if exists coupons_read on public.coupons;
create policy coupons_read on public.coupons
  for select to authenticated
  using ((is_active and (expires_at is null or expires_at > now())) or public.is_staff());

drop policy if exists coupons_staff_write on public.coupons;
create policy coupons_staff_write on public.coupons
  for all to authenticated
  using (public.is_staff(array['admin', 'ops']))
  with check (public.is_staff(array['admin', 'ops']));

drop policy if exists redemptions_read on public.coupon_redemptions;
create policy redemptions_read on public.coupon_redemptions
  for select to authenticated
  using (user_id = auth.uid() or public.is_staff());

-- ---------------------------------------------------------------------------
-- Support
-- ---------------------------------------------------------------------------
drop policy if exists tickets_read on public.support_tickets;
create policy tickets_read on public.support_tickets
  for select to authenticated
  using (user_id = auth.uid() or public.is_staff());

drop policy if exists tickets_insert on public.support_tickets;
create policy tickets_insert on public.support_tickets
  for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists tickets_update_owner on public.support_tickets;
create policy tickets_update_owner on public.support_tickets
  for update to authenticated
  using (user_id = auth.uid() or public.is_staff())
  with check (user_id = auth.uid() or public.is_staff());

drop policy if exists messages_read on public.support_messages;
create policy messages_read on public.support_messages
  for select to authenticated
  using (
    public.is_staff()
    or exists (select 1 from public.support_tickets t
               where t.id = ticket_id and t.user_id = auth.uid())
  );

drop policy if exists messages_insert on public.support_messages;
create policy messages_insert on public.support_messages
  for insert to authenticated
  with check (
    (sender = 'user' and exists (
      select 1 from public.support_tickets t
      where t.id = ticket_id and t.user_id = auth.uid()))
    or public.is_staff()
  );

-- ---------------------------------------------------------------------------
-- Notifications, banners, settings, audit
-- ---------------------------------------------------------------------------
drop policy if exists notifications_read on public.notifications;
create policy notifications_read on public.notifications
  for select to authenticated
  using (user_id = auth.uid() or (audience = 'all' and user_id is null) or public.is_staff());

drop policy if exists notifications_mark_read on public.notifications;
create policy notifications_mark_read on public.notifications
  for update to authenticated
  using (user_id = auth.uid() or public.is_staff())
  with check (user_id = auth.uid() or public.is_staff());

drop policy if exists notifications_staff_insert on public.notifications;
create policy notifications_staff_insert on public.notifications
  for insert to authenticated
  with check (public.is_staff(array['admin', 'ops', 'support']));

drop policy if exists settings_read on public.app_settings;
create policy settings_read on public.app_settings
  for select to authenticated using (true);

drop policy if exists settings_staff_write on public.app_settings;
create policy settings_staff_write on public.app_settings
  for update to authenticated
  using (public.is_staff(array['admin']))
  with check (public.is_staff(array['admin']));

drop policy if exists audit_read on public.audit_log;
create policy audit_read on public.audit_log
  for select to authenticated using (public.is_staff());

-- ---------------------------------------------------------------------------
-- Storage: public banner images uploaded by staff
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('banners', 'banners', true)
on conflict (id) do nothing;

drop policy if exists banners_storage_read on storage.objects;
create policy banners_storage_read on storage.objects
  for select using (bucket_id = 'banners');

drop policy if exists banners_storage_write on storage.objects;
create policy banners_storage_write on storage.objects
  for all to authenticated
  using (bucket_id = 'banners' and public.is_staff(array['admin', 'ops']))
  with check (bucket_id = 'banners' and public.is_staff(array['admin', 'ops']));

drop policy if exists content_pages_read_public on public.content_pages;
create policy content_pages_read_public on public.content_pages
  for select to anon
  using (is_active);

drop policy if exists content_pages_read on public.content_pages;
create policy content_pages_read on public.content_pages
  for select to authenticated
  using (is_active or public.is_staff());

drop policy if exists content_pages_staff_write on public.content_pages;
create policy content_pages_staff_write on public.content_pages
  for all to authenticated
  using (public.is_staff(array['admin', 'ops']))
  with check (public.is_staff(array['admin', 'ops']));

-- ===========================================================================
-- supabase/migrations/20261212000400_seed.sql
-- ===========================================================================

-- RechargePay — seed catalogue (generated by scripts/generate-seed.mjs)
-- Demo catalogue for India. Review tariffs and biller coverage before going live.

insert into public.app_settings (id) values (1) on conflict (id) do nothing;

update public.app_settings set
  support_whatsapp = '919999999999',
  support_phone = '+919999999999',
  support_email = 'care@rechargepay.example',
  upi_vpa = 'rechargepay@upi',
  upi_name = 'RechargePay',
  provider_mode = 'demo',
  provider_name = 'demo'
where id = 1
  and support_whatsapp = '919999999999';

insert into public.categories
  (id, name, group_name, kind, icon, badge, tagline, input_label, input_hint, input_type, commission_bps, sort_order)
values
  ('mobile', 'Mobile recharge', 'Recharge', 'plan', 'smartphone', null, 'Prepaid mobile top-up', 'Mobile number', '10-digit number', 'mobile', 180, 10),
  ('fastag', 'FASTag recharge', 'Recharge', 'biller', 'car', null, 'Top up any FASTag wallet', 'Vehicle / FASTag ID', 'e.g. 34161FA810...', 'vehicle', 120, 20),
  ('dth', 'DTH', 'Recharge', 'plan', 'satellite-dish', null, 'Tata Play, Airtel, Dish & more', 'Subscriber ID', '10-digit subscriber ID', 'number', 220, 30),
  ('ev', 'EV recharge', 'Recharge', 'biller', 'plug-zap', null, 'Charge your electric vehicle', 'Charger / customer ID', 'From your charger app', 'text', 150, 40),
  ('electricity', 'Electricity', 'Daily need bills', 'biller', 'zap', null, 'All state electricity boards', 'Consumer number', 'As printed on your bill', 'text', 80, 50),
  ('credit_card', 'Credit card', 'Daily need bills', 'biller', 'credit-card', 'Popular', 'Pay any credit card bill', 'Card number (last 4 suffice)', 'For bill fetch use full card number', 'number', 90, 60),
  ('loan', 'Loan repayment', 'Daily need bills', 'biller', 'landmark', null, 'EMI and loan payments', 'Loan account number', 'From your lender', 'text', 60, 70),
  ('lpg', 'LPG cylinder', 'Daily need bills', 'biller', 'flame', null, 'Indane, HP Gas & Bharat Gas', 'Consumer number', '17-digit LPG ID', 'number', 100, 80),
  ('postpaid', 'Mobile postpaid', 'Daily need bills', 'biller', 'smartphone-charging', null, 'Postpaid mobile bills', 'Mobile number', '10-digit number', 'mobile', 100, 90),
  ('landline', 'Landline', 'Daily need bills', 'biller', 'phone', null, 'Landline bills', 'Landline number', 'With STD code', 'text', 100, 100),
  ('broadband', 'Broadband', 'Daily need bills', 'biller', 'wifi', null, 'Fiber and broadband bills', 'Account number', 'From your ISP', 'text', 120, 110),
  ('water', 'Water', 'Daily need bills', 'biller', 'droplets', null, 'Municipal water bills', 'Consumer number', 'As printed on your bill', 'text', 80, 120),
  ('cable_tv', 'Cable TV', 'Daily need bills', 'biller', 'tv', null, 'Cable TV subscriptions', 'Subscriber ID', 'From your operator', 'text', 120, 130),
  ('piped_gas', 'Piped gas', 'Daily need bills', 'biller', 'flame-kindling', null, 'PNG / piped gas bills', 'Customer number', 'From your gas bill', 'text', 100, 140),
  ('insurance', 'LIC / insurance', 'Daily need bills', 'biller', 'shield-check', null, 'Life and health premiums', 'Policy number', 'From your policy document', 'text', 70, 150),
  ('metro', 'Metro', 'Travel & gifts', 'biller', 'train-front', 'New', 'Recharge metro cards', 'Metro card number', 'From the back of your card', 'number', 100, 160),
  ('gift_cards', 'Gift cards', 'Travel & gifts', 'biller', 'gift', null, 'Amazon, Flipkart, Google Play', 'Email to deliver the card', 'We email the gift code', 'text', 200, 170),
  ('municipal_services', 'Municipal services', 'Housing & societies', 'biller', 'building-2', null, 'Certificates and civic fees', 'Application / reference number', 'From your municipality', 'text', 60, 180),
  ('municipal_taxes', 'Municipal taxes', 'Housing & societies', 'biller', 'receipt-text', null, 'Property tax payments', 'Property ID', 'From your tax receipt', 'text', 80, 190),
  ('housing', 'Housing / apartment', 'Housing & societies', 'biller', 'building', null, 'Society maintenance dues', 'Flat / unit number', 'e.g. A-1204', 'text', 120, 200),
  ('clubs', 'Clubs & association', 'Housing & societies', 'biller', 'users', null, 'Club and association dues', 'Membership number', 'From your club', 'text', 120, 210),
  ('education', 'Education fees', 'Others', 'biller', 'graduation-cap', null, 'School and college fees', 'Student ID / application no', 'From the institution', 'text', 70, 220),
  ('donation', 'Donation', 'Others', 'biller', 'heart-handshake', null, 'Give with confidence', 'Donor reference', 'Optional', 'text', 0, 230),
  ('traffic_challan', 'Traffic challan', 'Others', 'biller', 'ticket', null, 'Pay e-challans', 'Challan number', 'From the e-challan notice', 'text', 0, 240),
  ('hospital', 'Hospital bills', 'Others', 'biller', 'heart-pulse', null, 'Hospital and clinic bills', 'Patient / bill number', 'From your hospital', 'text', 60, 250)
on conflict (id) do update set
  name = excluded.name, group_name = excluded.group_name, kind = excluded.kind,
  icon = excluded.icon, badge = excluded.badge, tagline = excluded.tagline,
  input_label = excluded.input_label, input_hint = excluded.input_hint,
  input_type = excluded.input_type, commission_bps = excluded.commission_bps,
  sort_order = excluded.sort_order;

insert into public.circles (code, name, sort_order) values
  ('andhra_pradesh', 'Andhra Pradesh', 10),
  ('assam', 'Assam', 20),
  ('bihar_and_jharkhand', 'Bihar & Jharkhand', 30),
  ('delhi_ncr', 'Delhi NCR', 40),
  ('gujarat', 'Gujarat', 50),
  ('haryana', 'Haryana', 60),
  ('himachal_pradesh', 'Himachal Pradesh', 70),
  ('jammu_and_kashmir', 'Jammu & Kashmir', 80),
  ('karnataka', 'Karnataka', 90),
  ('kerala', 'Kerala', 100),
  ('kolkata', 'Kolkata', 110),
  ('madhya_pradesh_and_chhattisgarh', 'Madhya Pradesh & Chhattisgarh', 120),
  ('maharashtra_and_goa', 'Maharashtra & Goa', 130),
  ('mumbai', 'Mumbai', 140),
  ('north_east', 'North East', 150),
  ('odisha', 'Odisha', 160),
  ('punjab', 'Punjab', 170),
  ('rajasthan', 'Rajasthan', 180),
  ('tamil_nadu', 'Tamil Nadu', 190),
  ('up_east', 'UP East', 200),
  ('up_west', 'UP West', 210),
  ('west_bengal', 'West Bengal', 220)
on conflict (code) do update set name = excluded.name, sort_order = excluded.sort_order;

insert into public.operators (code, category_id, name, short_name, color, logo_text, sort_order) values
  ('jio', 'mobile', 'Jio', 'Jio', '#0B2A6F', 'JIO', 10),
  ('airtel', 'mobile', 'Airtel', 'Airtel', '#E40000', 'A', 20),
  ('vi', 'mobile', 'Vi', 'Vi', '#ED1C24', 'Vi', 30),
  ('bsnl', 'mobile', 'BSNL', 'BSNL', '#003399', 'BSNL', 40),
  ('mtnl', 'mobile', 'MTNL', 'MTNL', '#0055A5', 'MTNL', 50),
  ('tata_play', 'dth', 'Tata Play', 'Tata Play', '#1B4FA0', 'TP', 10),
  ('airtel_dth', 'dth', 'Airtel Digital TV', 'Airtel DTH', '#E40000', 'AD', 20),
  ('dish', 'dth', 'Dish TV', 'Dish', '#ED1C24', 'DT', 30),
  ('sun_direct', 'dth', 'Sun Direct', 'Sun Direct', '#F26522', 'SD', 40),
  ('d2h', 'dth', 'd2h', 'd2h', '#6A1B9A', 'd2h', 50)
on conflict (code) do update set category_id = excluded.category_id, name = excluded.name,
  short_name = excluded.short_name, color = excluded.color, logo_text = excluded.logo_text,
  sort_order = excluded.sort_order;

-- Plans are seeded once; delete and re-run this section after tariff changes.
insert into public.plans (operator_code, circle_code, amount_paise, plan_type, validity_label, data_label, description, is_popular, sort_order)
select v.* from (values
  ('jio', null::text, 14900, 'prepaid', '20 days', '1 GB/day', '1 GB/day · unlimited calls · 100 SMS/day', true, 0),
  ('jio', null::text, 19900, 'prepaid', '28 days', '1.5 GB/day', '1.5 GB/day · unlimited calls · 100 SMS/day', true, 10),
  ('jio', null::text, 23900, 'prepaid', '28 days', '2 GB/day', '2 GB/day · unlimited calls · 100 SMS/day', true, 20),
  ('jio', null::text, 29900, 'prepaid', '28 days', '2 GB/day', '2 GB/day · unlimited 5G · JioCinema', false, 30),
  ('jio', null::text, 34900, 'prepaid', '28 days', '2.5 GB/day', '2.5 GB/day · unlimited calls · JioTV', false, 40),
  ('jio', null::text, 39900, 'prepaid', '56 days', '2 GB/day', '2 GB/day · unlimited calls · 100 SMS/day', false, 50),
  ('jio', null::text, 44900, 'prepaid', '84 days', '2 GB/day', '2 GB/day · unlimited calls · JioCinema', false, 60),
  ('jio', null::text, 71900, 'prepaid', '84 days', '2 GB/day', '2 GB/day · unlimited 5G · JioSaavn', false, 70),
  ('jio', null::text, 10100, 'prepaid', 'Top-up', '', '₹101 talktime top-up', false, 80),
  ('jio', null::text, 20100, 'prepaid', 'Top-up', '', '₹201 talktime top-up', false, 90),
  ('airtel', null::text, 15500, 'prepaid', '24 days', '1 GB/day', '1 GB/day · unlimited calls · 100 SMS/day', true, 0),
  ('airtel', null::text, 19900, 'prepaid', '28 days', '1.5 GB/day', '1.5 GB/day · unlimited calls · Hello Tunes', true, 10),
  ('airtel', null::text, 23900, 'prepaid', '28 days', '2 GB/day', '2 GB/day · unlimited calls · 100 SMS/day', true, 20),
  ('airtel', null::text, 29900, 'prepaid', '28 days', '2 GB/day', '2 GB/day · unlimited 5G · Xstream Play', false, 30),
  ('airtel', null::text, 35900, 'prepaid', '28 days', '2.5 GB/day', '2.5 GB/day · unlimited calls · Disney+ Hotstar', false, 40),
  ('airtel', null::text, 39900, 'prepaid', '56 days', '2 GB/day', '2 GB/day · unlimited calls · 100 SMS/day', false, 50),
  ('airtel', null::text, 49900, 'prepaid', '84 days', '2 GB/day', '2 GB/day · unlimited calls · Xstream Play', false, 60),
  ('airtel', null::text, 83900, 'prepaid', '84 days', '2.5 GB/day', '2.5 GB/day · unlimited 5G · OTT bundle', false, 70),
  ('airtel', null::text, 10000, 'prepaid', 'Top-up', '', '₹100 talktime top-up', false, 80),
  ('airtel', null::text, 20000, 'prepaid', 'Top-up', '', '₹200 talktime top-up', false, 90),
  ('vi', null::text, 14900, 'prepaid', '20 days', '1 GB/day', '1 GB/day · unlimited calls · 100 SMS/day', true, 0),
  ('vi', null::text, 19900, 'prepaid', '28 days', '1.5 GB/day', '1.5 GB/day · unlimited calls · 100 SMS/day', true, 10),
  ('vi', null::text, 23900, 'prepaid', '28 days', '2 GB/day', '2 GB/day · unlimited calls · Weekend rollover', true, 20),
  ('vi', null::text, 29900, 'prepaid', '28 days', '2 GB/day', '2 GB/day · unlimited calls · Vi Movies & TV', false, 30),
  ('vi', null::text, 34900, 'prepaid', '28 days', '2.5 GB/day', '2.5 GB/day · unlimited calls · 100 SMS/day', false, 40),
  ('vi', null::text, 39900, 'prepaid', '56 days', '2 GB/day', '2 GB/day · unlimited calls · 100 SMS/day', false, 50),
  ('vi', null::text, 44900, 'prepaid', '84 days', '1.5 GB/day', '1.5 GB/day · unlimited calls · Vi Movies & TV', false, 60),
  ('vi', null::text, 71900, 'prepaid', '84 days', '2 GB/day', '2 GB/day · unlimited calls · 100 SMS/day', false, 70),
  ('vi', null::text, 10000, 'prepaid', 'Top-up', '', '₹100 talktime top-up', false, 80),
  ('bsnl', null::text, 9900, 'prepaid', '26 days', '1 GB/day', '1 GB/day · unlimited calls · 100 SMS/day', true, 0),
  ('bsnl', null::text, 14900, 'prepaid', '30 days', '1 GB/day', '1 GB/day · unlimited calls · 100 SMS/day', true, 10),
  ('bsnl', null::text, 19900, 'prepaid', '52 days', '1 GB/day', '1 GB/day · unlimited calls · 100 SMS/day', true, 20),
  ('bsnl', null::text, 24900, 'prepaid', '90 days', '1 GB/day', '1 GB/day · unlimited calls · 100 SMS/day', false, 30),
  ('bsnl', null::text, 29900, 'prepaid', '90 days', '2 GB/day', '2 GB/day · unlimited calls · 100 SMS/day', false, 40),
  ('bsnl', null::text, 11000, 'prepaid', 'Top-up', '', '₹110 talktime top-up', false, 50),
  ('mtnl', null::text, 19900, 'prepaid', '30 days', '1.5 GB/day', '1.5 GB/day · unlimited local calls', true, 0),
  ('mtnl', null::text, 29900, 'prepaid', '30 days', '2 GB/day', '2 GB/day · unlimited calls · 100 SMS/day', true, 10),
  ('mtnl', null::text, 49900, 'prepaid', '90 days', '2 GB/day', '2 GB/day · unlimited calls · 100 SMS/day', true, 20),
  ('tata_play', null::text, 19900, 'dth', '30 days', '', 'Hindi Lite · 100+ channels', false, 0),
  ('tata_play', null::text, 29900, 'dth', '30 days', '', 'Hindi Value · 150+ channels', true, 10),
  ('tata_play', null::text, 39900, 'dth', '30 days', '', 'Hindi Value HD · 170+ channels', false, 20),
  ('tata_play', null::text, 49900, 'dth', '30 days', '', 'Premium HD · 250+ channels', false, 30),
  ('tata_play', null::text, 59900, 'dth', '30 days', '', 'Sports & movies HD pack', false, 40),
  ('airtel_dth', null::text, 19900, 'dth', '30 days', '', 'Value pack · 100+ channels', false, 0),
  ('airtel_dth', null::text, 29900, 'dth', '30 days', '', 'Family pack · 150+ channels', true, 10),
  ('airtel_dth', null::text, 39900, 'dth', '30 days', '', 'HD family pack · 180+ channels', false, 20),
  ('airtel_dth', null::text, 49900, 'dth', '30 days', '', 'Sports and entertainment HD', false, 30),
  ('dish', null::text, 19900, 'dth', '30 days', '', 'Dish Lite · 100+ channels', false, 0),
  ('dish', null::text, 29900, 'dth', '30 days', '', 'Dish Family · 150+ channels', true, 10),
  ('dish', null::text, 39900, 'dth', '30 days', '', 'Dish HD · 180+ channels', false, 20),
  ('sun_direct', null::text, 19900, 'dth', '30 days', '', 'South value pack', false, 0),
  ('sun_direct', null::text, 29900, 'dth', '30 days', '', 'South family HD', true, 10),
  ('sun_direct', null::text, 44900, 'dth', '30 days', '', 'South premium HD', false, 20),
  ('d2h', null::text, 19900, 'dth', '30 days', '', 'd2h Value · 100+ channels', false, 0),
  ('d2h', null::text, 29900, 'dth', '30 days', '', 'd2h Family · 150+ channels', true, 10),
  ('d2h', null::text, 39900, 'dth', '30 days', '', 'd2h HD pack', false, 20)
) as v(operator_code, circle_code, amount_paise, plan_type, validity_label, data_label, description, is_popular, sort_order)
where not exists (select 1 from public.plans);

insert into public.billers
  (category_id, code, name, short_name, state, supports_fetch, sort_order)
values
  ('fastag', 'fastag_icici', 'ICICI Bank FASTag', 'ICICI', 'All India', true, 0),
  ('fastag', 'fastag_hdfc', 'HDFC Bank FASTag', 'HDFC', 'All India', true, 10),
  ('fastag', 'fastag_sbi', 'SBI FASTag', 'SBI', 'All India', true, 20),
  ('fastag', 'fastag_axis', 'Axis Bank FASTag', 'Axis', 'All India', true, 30),
  ('fastag', 'fastag_paytm', 'Paytm FASTag', 'Paytm', 'All India', true, 40),
  ('fastag', 'fastag_airtel', 'Airtel Payments Bank FASTag', 'Airtel', 'All India', true, 50),
  ('fastag', 'fastag_idfc', 'IDFC FIRST Bank FASTag', 'IDFC', 'All India', true, 60),
  ('fastag', 'fastag_kotak', 'Kotak Mahindra FASTag', 'Kotak', 'All India', true, 70),
  ('fastag', 'fastag_bob', 'Bank of Baroda FASTag', 'BOB', 'All India', true, 80),
  ('fastag', 'fastag_ihmcl', 'NETC / IHMCL FASTag', 'NETC', 'All India', true, 90),
  ('ev', 'ev_tata_power', 'Tata Power EZ Charge', 'Tata Power', 'All India', true, 0),
  ('ev', 'ev_statiq', 'Statiq Charging', 'Statiq', 'All India', true, 10),
  ('ev', 'ev_chargezone', 'ChargeZone', 'ChargeZone', 'All India', true, 20),
  ('ev', 'ev_jiobp', 'Jio-bp pulse', 'Jio-bp', 'All India', true, 30),
  ('ev', 'ev_ather', 'Ather Grid', 'Ather', 'All India', true, 40),
  ('electricity', 'elec_mseb', 'Maharashtra State Electricity Board', 'MSEB', 'Maharashtra', true, 0),
  ('electricity', 'elec_tata_power', 'Tata Power Mumbai', 'Tata Power', 'Maharashtra', true, 10),
  ('electricity', 'elec_adani_mumbai', 'Adani Electricity Mumbai', 'Adani', 'Maharashtra', true, 20),
  ('electricity', 'elec_bses_rajdhani', 'BSES Rajdhani', 'BSES', 'Delhi', true, 30),
  ('electricity', 'elec_bses_yamuna', 'BSES Yamuna', 'BSES', 'Delhi', true, 40),
  ('electricity', 'elec_bescom', 'BESCOM', 'BESCOM', 'Karnataka', true, 50),
  ('electricity', 'elec_tneb', 'Tamil Nadu Electricity Board', 'TNEB', 'Tamil Nadu', true, 60),
  ('electricity', 'elec_uppcl', 'UPPCL', 'UPPCL', 'Uttar Pradesh', true, 70),
  ('electricity', 'elec_cesc', 'CESC Kolkata', 'CESC', 'West Bengal', true, 80),
  ('electricity', 'elec_pspcl', 'PSPCL', 'PSPCL', 'Punjab', true, 90),
  ('electricity', 'elec_kseb', 'KSEB', 'KSEB', 'Kerala', true, 100),
  ('electricity', 'elec_torrent_ahmedabad', 'Torrent Power Ahmedabad', 'Torrent', 'Gujarat', true, 110),
  ('electricity', 'elec_mpeb', 'MPPKVVCL (MPEB)', 'MPEB', 'Madhya Pradesh', true, 120),
  ('electricity', 'elec_cesu', 'CESU Odisha', 'CESU', 'Odisha', true, 130),
  ('electricity', 'elec_apspdcl', 'APSPDCL', 'APSPDCL', 'Andhra Pradesh', true, 140),
  ('water', 'water_djb', 'Delhi Jal Board', 'DJB', 'Delhi', true, 0),
  ('water', 'water_bwssb', 'BWSSB Bengaluru', 'BWSSB', 'Karnataka', true, 10),
  ('water', 'water_mjp', 'Mumbai Water (MJP)', 'MJP', 'Maharashtra', true, 20),
  ('water', 'water_hmwssb', 'Hyderabad Water Board', 'HMWSSB', 'Telangana', true, 30),
  ('water', 'water_pmc', 'Pune Municipal Water', 'PMC', 'Maharashtra', true, 40),
  ('water', 'water_kmc', 'Kolkata Municipal Water', 'KMC', 'West Bengal', true, 50),
  ('piped_gas', 'gas_mgl', 'Mahanagar Gas', 'MGL', 'Maharashtra', true, 0),
  ('piped_gas', 'gas_igl', 'Indraprastha Gas', 'IGL', 'Delhi NCR', true, 10),
  ('piped_gas', 'gas_adani_total', 'Adani Total Gas', 'Adani', 'Gujarat', true, 20),
  ('piped_gas', 'gas_gujarat', 'Gujarat Gas', 'GGL', 'Gujarat', true, 30),
  ('piped_gas', 'gas_torrent', 'Torrent Gas', 'Torrent', 'Uttar Pradesh', true, 40),
  ('cable_tv', 'cable_hathway', 'Hathway', 'Hathway', 'All India', false, 0),
  ('cable_tv', 'cable_den', 'DEN Networks', 'DEN', 'All India', false, 10),
  ('cable_tv', 'cable_siti', 'Siti Networks', 'Siti', 'All India', false, 20),
  ('cable_tv', 'cable_gtpl', 'GTPL', 'GTPL', 'Gujarat', false, 30),
  ('cable_tv', 'cable_fastway', 'Fastway', 'Fastway', 'Punjab', false, 40),
  ('broadband', 'bb_jiofiber', 'JioFiber', 'Jio', 'All India', true, 0),
  ('broadband', 'bb_airtel', 'Airtel Xstream Fiber', 'Airtel', 'All India', true, 10),
  ('broadband', 'bb_act', 'ACT Fibernet', 'ACT', 'All India', true, 20),
  ('broadband', 'bb_bsnl', 'BSNL Broadband', 'BSNL', 'All India', true, 30),
  ('broadband', 'bb_hathway', 'Hathway Broadband', 'Hathway', 'All India', true, 40),
  ('broadband', 'bb_excitel', 'Excitel', 'Excitel', 'All India', true, 50),
  ('landline', 'll_airtel', 'Airtel Landline', 'Airtel', 'All India', true, 0),
  ('landline', 'll_bsnl', 'BSNL Landline', 'BSNL', 'All India', true, 10),
  ('landline', 'll_mtnl_delhi', 'MTNL Delhi', 'MTNL', 'Delhi', true, 20),
  ('landline', 'll_mtnl_mumbai', 'MTNL Mumbai', 'MTNL', 'Maharashtra', true, 30),
  ('landline', 'll_jio', 'Jio Fixed Voice', 'Jio', 'All India', true, 40),
  ('lpg', 'lpg_indane', 'Indane (IndianOil)', 'Indane', 'All India', true, 0),
  ('lpg', 'lpg_hp', 'HP Gas', 'HP Gas', 'All India', true, 10),
  ('lpg', 'lpg_bharat', 'Bharat Gas', 'Bharat', 'All India', true, 20),
  ('credit_card', 'cc_hdfc', 'HDFC Bank Credit Card', 'HDFC', 'All India', true, 0),
  ('credit_card', 'cc_icici', 'ICICI Bank Credit Card', 'ICICI', 'All India', true, 10),
  ('credit_card', 'cc_sbi', 'SBI Card', 'SBI', 'All India', true, 20),
  ('credit_card', 'cc_axis', 'Axis Bank Credit Card', 'Axis', 'All India', true, 30),
  ('credit_card', 'cc_kotak', 'Kotak Credit Card', 'Kotak', 'All India', true, 40),
  ('credit_card', 'cc_amex', 'American Express', 'Amex', 'All India', true, 50),
  ('credit_card', 'cc_rbl', 'RBL Bank Credit Card', 'RBL', 'All India', true, 60),
  ('credit_card', 'cc_idfc', 'IDFC FIRST Credit Card', 'IDFC', 'All India', true, 70),
  ('loan', 'loan_bajaj', 'Bajaj Finserv', 'Bajaj', 'All India', true, 0),
  ('loan', 'loan_hdfc', 'HDFC Loans', 'HDFC', 'All India', true, 10),
  ('loan', 'loan_tata', 'Tata Capital', 'Tata', 'All India', true, 20),
  ('loan', 'loan_idfc', 'IDFC FIRST Loans', 'IDFC', 'All India', true, 30),
  ('loan', 'loan_chola', 'Chola Finance', 'Chola', 'All India', true, 40),
  ('loan', 'loan_muthoot', 'Muthoot Finance', 'Muthoot', 'All India', true, 50),
  ('insurance', 'ins_lic', 'LIC of India', 'LIC', 'All India', true, 0),
  ('insurance', 'ins_hdfc_life', 'HDFC Life', 'HDFC Life', 'All India', true, 10),
  ('insurance', 'ins_icici_pru', 'ICICI Prudential Life', 'ICICI Pru', 'All India', true, 20),
  ('insurance', 'ins_sbi_life', 'SBI Life', 'SBI Life', 'All India', true, 30),
  ('insurance', 'ins_max_life', 'Max Life', 'Max Life', 'All India', true, 40),
  ('insurance', 'ins_star_health', 'Star Health', 'Star', 'All India', true, 50),
  ('insurance', 'ins_new_india', 'New India Assurance', 'NIA', 'All India', true, 60),
  ('metro', 'metro_delhi', 'Delhi Metro Card', 'DMRC', 'Delhi', false, 0),
  ('metro', 'metro_mumbai', 'Mumbai Metro Card', 'MMRC', 'Maharashtra', false, 10),
  ('metro', 'metro_bengaluru', 'Namma Metro Card', 'BMRCL', 'Karnataka', false, 20),
  ('metro', 'metro_hyderabad', 'Hyderabad Metro Card', 'L&T Metro', 'Telangana', false, 30),
  ('metro', 'metro_chennai', 'Chennai Metro Card', 'CMRL', 'Tamil Nadu', false, 40),
  ('gift_cards', 'gift_amazon', 'Amazon Pay Gift Card', 'Amazon', 'All India', false, 0),
  ('gift_cards', 'gift_flipkart', 'Flipkart Gift Card', 'Flipkart', 'All India', false, 10),
  ('gift_cards', 'gift_googleplay', 'Google Play Gift Card', 'Google Play', 'All India', false, 20),
  ('gift_cards', 'gift_swiggy', 'Swiggy Money', 'Swiggy', 'All India', false, 30),
  ('gift_cards', 'gift_zomato', 'Zomato Gift Card', 'Zomato', 'All India', false, 40),
  ('gift_cards', 'gift_myntra', 'Myntra Gift Card', 'Myntra', 'All India', false, 50),
  ('municipal_taxes', 'tax_bbmp', 'BBMP Property Tax', 'BBMP', 'Karnataka', true, 0),
  ('municipal_taxes', 'tax_mcd', 'MCD Property Tax', 'MCD', 'Delhi', true, 10),
  ('municipal_taxes', 'tax_bmc', 'BMC Property Tax', 'BMC', 'Maharashtra', true, 20),
  ('municipal_taxes', 'tax_ghmc', 'GHMC Property Tax', 'GHMC', 'Telangana', true, 30),
  ('municipal_taxes', 'tax_pmc', 'Pune Property Tax', 'PMC', 'Maharashtra', true, 40),
  ('municipal_services', 'mun_bmc_services', 'BMC Citizen Services', 'BMC', 'Maharashtra', false, 0),
  ('municipal_services', 'mun_bbmp_services', 'BBMP Citizen Services', 'BBMP', 'Karnataka', false, 10),
  ('municipal_services', 'mun_mcd_services', 'MCD Citizen Services', 'MCD', 'Delhi', false, 20),
  ('housing', 'housing_mygate', 'MyGate Society Dues', 'MyGate', 'All India', false, 0),
  ('housing', 'housing_nobrokerhood', 'NoBrokerHood Dues', 'NoBrokerHood', 'All India', false, 10),
  ('housing', 'housing_apnacomplex', 'ApnaComplex Dues', 'ApnaComplex', 'All India', false, 20),
  ('housing', 'housing_adda', 'ADDA Maintenance', 'ADDA', 'All India', false, 30),
  ('clubs', 'club_generic', 'Club / association dues', 'Club', 'All India', false, 0),
  ('clubs', 'club_sports', 'Sports club membership', 'Sports', 'All India', false, 10),
  ('education', 'edu_school_fee', 'School fees (generic)', 'School', 'All India', false, 0),
  ('education', 'edu_college_fee', 'College fees (generic)', 'College', 'All India', false, 10),
  ('education', 'edu_coaching', 'Coaching / tuition fees', 'Coaching', 'All India', false, 20),
  ('education', 'edu_exam_fee', 'Exam / application fee', 'Exam', 'All India', false, 30),
  ('donation', 'don_akshaya_patra', 'Akshaya Patra', 'APF', 'All India', false, 0),
  ('donation', 'don_cry', 'CRY', 'CRY', 'All India', false, 10),
  ('donation', 'don_goonj', 'Goonj', 'Goonj', 'All India', false, 20),
  ('donation', 'don_giveindia', 'GiveIndia', 'Give', 'All India', false, 30),
  ('traffic_challan', 'challan_delhi', 'Delhi Traffic Police', 'Delhi', 'Delhi', false, 0),
  ('traffic_challan', 'challan_mumbai', 'Mumbai Traffic Police', 'Mumbai', 'Maharashtra', false, 10),
  ('traffic_challan', 'challan_parivahan', 'Parivahan e-Challan', 'Parivahan', 'All India', false, 20),
  ('hospital', 'hosp_apollo', 'Apollo Hospitals', 'Apollo', 'All India', false, 0),
  ('hospital', 'hosp_fortis', 'Fortis Healthcare', 'Fortis', 'All India', false, 10),
  ('hospital', 'hosp_max', 'Max Healthcare', 'Max', 'All India', false, 20),
  ('hospital', 'hosp_manipal', 'Manipal Hospitals', 'Manipal', 'All India', false, 30)
on conflict (code) do update set category_id = excluded.category_id, name = excluded.name,
  short_name = excluded.short_name, state = excluded.state,
  supports_fetch = excluded.supports_fetch, sort_order = excluded.sort_order;

insert into public.coupons
  (code, title, description, discount_type, percent_bps, flat_paise, max_discount_paise,
   min_order_paise, categories, max_uses, per_user_limit)
values
  ('WELCOME10', '10% off your first payment', 'Up to ₹50 off on payments above ₹99', 'percent', 1000, 0, 5000, 9900, array['mobile', 'dth', 'electricity', 'fastag', 'broadband', 'credit_card']::text[], 0, 1),
  ('RECHARGE20', 'Flat ₹20 off', 'Flat ₹20 off mobile recharges above ₹199', 'flat', 0, 2000, 0, 19900, array['mobile']::text[], 0, 1),
  ('BILL50', 'Flat ₹50 off bills', 'Flat ₹50 off any bill above ₹500', 'flat', 0, 5000, 0, 50000, array['electricity', 'water', 'piped_gas', 'broadband', 'credit_card', 'insurance']::text[], 200, 1),
  ('DTH15', '15% off DTH', 'Up to ₹40 off DTH recharges', 'percent', 1500, 0, 4000, 14900, array['dth']::text[], 500, 2)
on conflict (code) do update set title = excluded.title, description = excluded.description,
  discount_type = excluded.discount_type, percent_bps = excluded.percent_bps,
  flat_paise = excluded.flat_paise, max_discount_paise = excluded.max_discount_paise,
  min_order_paise = excluded.min_order_paise, categories = excluded.categories,
  per_user_limit = excluded.per_user_limit;

insert into public.banners (title, subtitle, image_url, action_type, action_value, sort_order)
select v.* from (values
  ('Recharge in seconds', 'Instant mobile and DTH top-ups, 24×7', null::text, 'category', 'mobile', 10),
  ('Pay bills, earn cashback', 'Electricity, water, gas and more in one place', null::text, 'category', 'electricity', 20),
  ('Add money, pay instantly', 'Top up your wallet with UPI and never miss a bill', null::text, 'wallet', null::text, 30)
) as v(title, subtitle, image_url, action_type, action_value, sort_order)
where not exists (select 1 from public.banners);

-- ---------------------------------------------------------------------------
-- Legal / informational pages (editable from the admin website)
-- ---------------------------------------------------------------------------
insert into public.content_pages (slug, title, body) values
  ('privacy', 'Privacy Policy', 'RechargePay respects your privacy. We collect only the information needed to create your account and process recharges and bill payments: your name, email address, optional phone number, wallet activity and the bill details you enter.

We never store your card PIN, UPI PIN, net-banking password or biller passwords. Payment proof screenshots you upload are used only to verify wallet top-ups and are stored on Cloudflare R2.

We share the minimum required details with billers and payment partners to complete a transaction. We do not sell personal data. You can request a copy or deletion of your data by writing to support.

Cookies and local storage are used to keep you signed in and to remember your preferences. Contact us for any privacy request.'),
  ('terms', 'Terms & Conditions', 'By creating a RechargePay account you agree to use the service lawfully and to provide accurate recharge and bill details.

Wallet balance is a prepaid balance for buying services inside RechargePay. It is not a bank deposit and does not earn interest. Top-ups are verified manually; false payment proof may lead to suspension.

Recharges and bill payments are fulfilled through partner networks. If a transaction fails, the amount is refunded to your wallet. Cashback and coupon benefits are credited after a successful transaction.

We may pause a service for maintenance or decline a transaction that looks fraudulent. Accounts found abusing offers or chargebacks may be blocked. These terms are governed by Indian law.'),
  ('about', 'About RechargePay', 'RechargePay is an India-first recharge and bill payment app. One wallet pays your mobile, DTH, FASTag, electricity, water, gas, broadband, credit card, loan, insurance, metro, municipal and other bills.

We focus on three things: a clean experience, honest pricing and fast refunds. Payments are protected by a 4-digit TPIN and every transaction has a receipt in the app.

RechargePay is built with a Rust mobile app, a Supabase backend and a separate operations console for our support team.'),
  ('refunds', 'Refund Policy', 'If a recharge or bill payment fails at the biller, the full amount is credited back to your RechargePay wallet automatically, usually within minutes.

If the biller confirms success but you believe the service was not delivered, raise a support ticket with the order number within 7 days. We coordinate with the biller and update you in the ticket.

Wallet top-ups are verified manually. If a top-up is rejected because the UTR or screenshot could not be verified, no money is deducted from your wallet. Contact support with the UPI reference for a review.

Cashback already credited may be reversed if an order is refunded.'),
  ('contact', 'Contact Us', 'Customer support is available from the Support tab in the app.

WhatsApp: use the green WhatsApp button for the fastest reply.
Email: care@rechargepay.example
Phone: +91 99999 99999

Support hours: Monday to Saturday, 9:00 AM to 9:00 PM IST. Payment issues are prioritised.'),
  ('faq', 'Frequently Asked Questions', 'How long does a recharge take? Most mobile recharges complete in seconds. Bills can take a few minutes.

What if a payment fails? The money returns to your wallet automatically.

How do I add money? Open Wallet, enter an amount, pay the shown UPI ID or scan the QR, then submit the UTR and a screenshot. Our team verifies it.

I forgot my TPIN. Open Profile, Payment TPIN and set a new one. Staff will never ask for your TPIN.

Why is my top-up pending? Manual verification usually takes a few minutes during support hours. You will get a notification when it is approved.')
on conflict (slug) do update set title = excluded.title, body = excluded.body;

update public.app_settings set
  app_tagline = 'Every bill. One wallet.',
  upi_instructions = 'Pay the exact amount to the UPI ID below, then submit the 12-digit UTR and a screenshot of the payment. Your wallet is credited after our team verifies it.',
  upi_qr_url = ''
where id = 1;

-- ===========================================================================
-- Backfill profiles and wallets for existing Auth users
-- ===========================================================================
insert into public.profiles (id, email, phone, full_name, referral_code)
select
  u.id,
  coalesce(u.email, ''),
  nullif(btrim(coalesce(u.raw_user_meta_data ->> 'phone', u.phone, '')), ''),
  left(coalesce(nullif(btrim(coalesce(u.raw_user_meta_data ->> 'full_name', '')), ''), 'RechargePay user'), 60),
  public.make_referral_code(u.id::text)
from auth.users u
on conflict (id) do nothing;

insert into public.wallets (user_id)
select p.id from public.profiles p
on conflict (user_id) do nothing;

insert into public.notifications (user_id, title, body, action_type)
select p.id, 'Welcome to RechargePay',
       'Your wallet is ready. Add money with UPI and pay any recharge or bill in seconds.',
       'wallet'
from public.profiles p
where not exists (
  select 1 from public.notifications n
  where n.user_id = p.id and n.title = 'Welcome to RechargePay'
);

-- Ask PostgREST to pick up the new functions immediately.
notify pgrst, 'reload schema';
