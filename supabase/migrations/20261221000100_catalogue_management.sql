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

-- Final database-side guard for every order creation path, including RPC calls
-- that do not originate from the current mobile UI.
create or replace function public.reject_coming_soon_order_items()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if exists (
    select 1 from public.categories
     where id = new.category_id and is_coming_soon
  ) then
    raise exception 'SERVICE_COMING_SOON';
  end if;

  if new.biller_id is not null and exists (
    select 1 from public.billers
     where id = new.biller_id and is_coming_soon
  ) then
    raise exception 'BILLER_COMING_SOON';
  end if;

  if new.operator_code is not null and exists (
    select 1 from public.operators
     where code = new.operator_code and is_coming_soon
  ) then
    raise exception 'OPERATOR_COMING_SOON';
  end if;

  if new.plan_id is not null and exists (
    select 1 from public.plans
     where id = new.plan_id and is_coming_soon
  ) then
    raise exception 'PLAN_COMING_SOON';
  end if;

  if new.circle_code is not null and exists (
    select 1 from public.circles
     where code = new.circle_code and is_coming_soon
  ) then
    raise exception 'CIRCLE_COMING_SOON';
  end if;

  return new;
end;
$$;

drop trigger if exists orders_reject_coming_soon_items on public.orders;
create trigger orders_reject_coming_soon_items
  before insert or update of category_id, biller_id, operator_code, circle_code, plan_id
  on public.orders
  for each row execute function public.reject_coming_soon_order_items();
