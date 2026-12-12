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
