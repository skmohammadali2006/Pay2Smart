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
