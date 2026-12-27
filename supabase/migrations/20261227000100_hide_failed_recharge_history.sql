-- Hide failed recharge attempts from customer and staff order history.
-- Keep underlying order rows and financial ledger entries for idempotency,
-- provider callback deduplication, and accounting reconciliation.

drop policy if exists orders_read on public.orders;
create policy orders_read
  on public.orders
  for select
  to authenticated
  using (
    status <> 'failed'
    and (user_id = (select auth.uid()) or public.is_staff())
  );

create or replace view public.admin_orders
with (security_invoker = true) as
select o.id,
       o.order_no,
       o.user_id,
       o.amount_paise,
       o.cashback_paise,
       o.commission_paise,
       o.status,
       o.category_id,
       o.operator_code,
       o.biller_id,
       o.account_ref,
       o.circle_code,
       o.provider,
       o.provider_ref,
       o.failure_reason,
       o.created_at,
       o.completed_at,
       p.phone,
       p.full_name,
       c.name as category_name,
       c.icon as category_icon,
       b.name as biller_name,
       o.coupon_code,
       o.provider_status,
       o.provider_message,
       o.provider_order_id,
       o.provider_recharge_id,
       o.provider_req_id,
       o.provider_submitted_at,
       o.provider_checked_at,
       o.provider_next_check_at,
       coalesce((o.meta ->> 'payable_amount_paise')::bigint, o.amount_paise) as payable_paise,
       coalesce((o.meta ->> 'coupon_discount_paise')::bigint, 0::bigint) as coupon_discount_paise
from public.orders o
join public.profiles p on p.id = o.user_id
join public.categories c on c.id = o.category_id
left join public.billers b on b.id = o.biller_id
where o.status <> 'failed';

create or replace function public.admin_metrics(p_days integer default 30)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_since timestamptz := now() - make_interval(days => greatest(p_days, 1));
  v_result jsonb;
begin
  if not public.is_staff() then
    raise exception 'NOT_ALLOWED';
  end if;

  select jsonb_build_object(
    'gmv_paise', coalesce(sum(o.amount_paise) filter (where o.status = 'success'), 0),
    'orders', count(*),
    'success_orders', count(*) filter (where o.status = 'success'),
    'success_rate', case when count(*) = 0 then 0
      else round(100.0 * count(*) filter (where o.status = 'success') / count(*), 1) end,
    'revenue_paise', coalesce(sum(o.commission_paise - o.cashback_paise)
      filter (where o.status = 'success'), 0),
    'cashback_paise', coalesce(sum(o.cashback_paise) filter (where o.status = 'success'), 0)
  ) into v_result
  from public.orders o
  where o.created_at >= v_since
    and o.status <> 'failed';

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
          and o.status <> 'failed'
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
        where o.status <> 'failed'
        order by o.created_at desc
        limit 8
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
          and o.status <> 'failed'
        group by c.id, c.name
        order by count(*) desc
        limit 6
      ) s
    ), '[]'::jsonb)
  );

  return v_result;
end
$$;

-- Remove existing failure notifications from customer notification history.
delete from public.notifications n
using public.orders o
where n.action_type = 'orders'
  and n.action_value = o.id::text
  and o.status = 'failed';

notify pgrst, 'reload schema';
