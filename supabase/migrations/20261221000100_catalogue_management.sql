-- Catalogue controls: independent visibility and Coming soon state.
-- Deleting a category is restricted to admins. Existing orders remain protected
-- by their foreign keys, while child catalogue rows keep their existing cascade rules.

alter table public.categories
  add column if not exists is_coming_soon boolean not null default false;
alter table public.operators
  add column if not exists is_coming_soon boolean not null default false;
alter table public.circles
  add column if not exists is_coming_soon boolean not null default false;
alter table public.plans
  add column if not exists is_coming_soon boolean not null default false;
alter table public.billers
  add column if not exists is_coming_soon boolean not null default false;
alter table public.banners
  add column if not exists is_coming_soon boolean not null default false;

-- Keep catalogue creation and editing available to admin and ops.
-- Only admin can permanently delete a category.
drop policy if exists categories_staff_write on public.categories;
drop policy if exists categories_staff_insert on public.categories;
drop policy if exists categories_staff_update on public.categories;
drop policy if exists categories_admin_delete on public.categories;

create policy categories_staff_insert on public.categories
  for insert to authenticated
  with check (public.is_staff(array['admin', 'ops']));

create policy categories_staff_update on public.categories
  for update to authenticated
  using (public.is_staff(array['admin', 'ops']))
  with check (public.is_staff(array['admin', 'ops']));

create policy categories_admin_delete on public.categories
  for delete to authenticated
  using (public.is_staff(array['admin']));
