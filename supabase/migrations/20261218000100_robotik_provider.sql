-- Pay2Smart — Robotik / LAPU recharge integration
--
-- Adds provider tracking fields to orders, per-operator Robotik codes, safe
-- pending settlement (status check) RPCs and fixes coupon/cashback accounting:
--   * amount_paise is always the full recharge value sent to the provider.
--   * a coupon reduces the wallet debit (payable_amount_paise) once and is
--     never refunded/credited again on success.
--   * settings.cashback_percent_bps is credited only after success and no
--     longer reduces the amount debited up front.

-- ---------------------------------------------------------------------------
-- Schema additions
-- ---------------------------------------------------------------------------
alter table public.orders
  add column if not exists provider_order_id text,
  add column if not exists provider_recharge_id text,
  add column if not exists provider_req_id text,
  add column if not exists provider_status text,
  add column if not exists provider_message text,
  add column if not exists provider_payload jsonb not null default '{}'::jsonb,
  add column if not exists provider_submitted_at timestamptz,
  add column if not exists provider_checked_at timestamptz,
  add column if not exists provider_next_check_at timestamptz;

alter table public.orders drop constraint if exists orders_provider_status_check;
alter table public.orders add constraint orders_provider_status_check
  check (provider_status is null or provider_status in ('submitting', 'pending', 'success', 'failed', 'unknown'));

create index if not exists orders_provider_pending_idx
  on public.orders (provider, provider_checked_at)
  where status = 'processing';

-- Live provider code for each operator (Robotik operator_id). Only codes
-- confirmed from the Robotik documentation are seeded; staff fill the rest in
-- Admin → Services & plans → Operators.
alter table public.operators add column if not exists provider_code text;

update public.operators
   set provider_code = '1'
 where code = 'airtel' and category_id = 'mobile' and provider_code is null;
update public.operators
   set provider_code = '16'
 where code = 'jio' and category_id = 'mobile' and provider_code is null;

-- Live mode now names the Robotik adapter on new orders.
update public.app_settings
   set provider_name = 'robotik'
 where provider_mode = 'live'
   and lower(coalesce(provider_name, '')) in ('', 'bbps', 'live');

-- ---------------------------------------------------------------------------
-- start_recharge: correct coupon/cashback accounting and provider name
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
  v_cashback bigint := 0;
  v_commission bigint := 0;
  v_bps integer := 0;
  v_balance bigint;
  v_coupon text := nullif(upper(btrim(coalesce(p_coupon, ''))), '');
  v_payable_amount bigint := p_amount;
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

  -- A coupon reduces the wallet debit immediately. Automatic cashback is a
  -- separate reward credited only after the order succeeds. They are mutually
  -- exclusive so a discount is never granted twice.
  if v_coupon is not null then
    v_discount := public.coupon_discount(v_coupon, p_user, p_amount, p_category);
  elsif v_settings.cashback_percent_bps > 0 then
    v_cashback := (p_amount * v_settings.cashback_percent_bps) / 10000;
  end if;

  v_payable_amount := greatest(p_amount - v_discount, 0);
  v_commission := (p_amount * v_bps) / 10000;

  insert into public.orders (
    user_id, category_id, operator_code, biller_id, account_ref, circle_code,
    plan_id, amount_paise, cashback_paise, commission_paise, coupon_code,
    status, provider, idempotency_key, meta
  ) values (
    p_user, p_category, nullif(p_operator, ''), p_biller, btrim(p_account),
    nullif(p_circle, ''), p_plan, p_amount, v_cashback, v_commission, v_coupon,
    'processing',
    case when v_settings.provider_mode = 'live' then 'robotik' else 'demo' end,
    p_idempotency,
    coalesce(p_meta, '{}'::jsonb) || jsonb_build_object(
      'category_name', v_category.name,
      'operator_name', coalesce(v_operator.name, ''),
      'biller_name', coalesce(v_biller.name, ''),
      'plan_label', coalesce(v_plan.description, ''),
      'original_amount_paise', p_amount,
      'coupon_discount_paise', v_discount,
      'payable_amount_paise', v_payable_amount,
      'cashback_paise', v_cashback
    )
  ) returning * into v_order;

  -- Debit now, inside the same transaction as the order row. If the wallet is
  -- short, the whole function raises and nothing is written.
  v_balance := public.wallet_apply(
    p_user, -v_payable_amount, 'recharge', 'order', v_order.id::text,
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

-- ---------------------------------------------------------------------------
-- finish_recharge: do not double-credit coupons, refund payable, safe copy
-- ---------------------------------------------------------------------------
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
  v_paid bigint;
begin
  select * into v_order from public.orders where id = p_order for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if v_order.status in ('success', 'failed', 'refunded') then
    select balance_paise into v_balance from public.wallets where user_id = v_order.user_id;
    return jsonb_build_object('status', v_order.status, 'wallet_balance', v_balance);
  end if;

  v_paid := coalesce((v_order.meta->>'payable_amount_paise')::bigint, v_order.amount_paise);

  if p_success then
    update public.orders
       set status = 'success',
           provider_ref = coalesce(nullif(p_provider_ref, ''), provider_ref),
           completed_at = now(), failure_reason = null
     where id = p_order;
    v_balance := public.wallet_apply(
      v_order.user_id, v_order.cashback_paise, 'cashback', 'order', p_order::text,
      'Cashback for order ' || v_order.order_no
    );
  else
    update public.orders
       set status = 'failed',
           provider_ref = coalesce(nullif(p_provider_ref, ''), provider_ref),
           failure_reason = coalesce(p_failure, 'Provider declined the transaction'),
           completed_at = now()
     where id = p_order;
    v_balance := public.wallet_apply(
      v_order.user_id, v_paid, 'refund', 'order', p_order::text,
      'Refund for failed order ' || v_order.order_no
    );
  end if;

  insert into public.notifications (user_id, title, body, action_type, action_value)
  values (
    v_order.user_id,
    case when p_success then 'Recharge successful' else 'Recharge failed — money refunded' end,
    case when p_success
      then format('₹%s paid for %s. Tap to view the receipt.',
                  to_char(v_paid / 100.0, 'FM999999990.00'),
                  coalesce(v_order.meta->>'category_name', 'your service'))
      else format('We could not complete your %s payment. ₹%s is back in your wallet.',
                  coalesce(v_order.meta->>'category_name', 'service'),
                  to_char(v_paid / 100.0, 'FM999999990.00'))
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

-- ---------------------------------------------------------------------------
-- Provider orchestration RPCs (service_role only)
-- ---------------------------------------------------------------------------
create or replace function public.claim_recharge_provider(p_order uuid)
returns boolean
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_rows integer;
begin
  update public.orders
     set provider_order_id = coalesce(provider_order_id, order_no::text),
         provider_submitted_at = now(),
         provider_status = coalesce(provider_status, 'submitting'),
         updated_at = now()
   where id = p_order
     and status = 'processing'
     and provider_submitted_at is null;
  get diagnostics v_rows = row_count;
  return v_rows > 0;
end $$;

revoke all on function public.claim_recharge_provider(uuid) from public, anon, authenticated;
grant execute on function public.claim_recharge_provider(uuid) to service_role;

create or replace function public.claim_status_check(
  p_order uuid,
  p_min_seconds integer default 90
) returns boolean
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_rows integer;
begin
  update public.orders
     set provider_checked_at = now(), updated_at = now()
   where id = p_order
     and status = 'processing'
     and provider_submitted_at is not null
     and (provider_checked_at is null
          or provider_checked_at <= now() - make_interval(secs => greatest(coalesce(p_min_seconds, 90), 1)))
     and (provider_next_check_at is null or provider_next_check_at <= now());
  get diagnostics v_rows = row_count;
  return v_rows > 0;
end $$;

revoke all on function public.claim_status_check(uuid, integer) from public, anon, authenticated;
grant execute on function public.claim_status_check(uuid, integer) to service_role;

create or replace function public.record_provider_result(
  p_order uuid,
  p_outcome text,
  p_provider_ref text default null,
  p_failure text default null,
  p_provider_status text default null,
  p_provider_message text default null,
  p_recharge_id text default null,
  p_req_id text default null,
  p_payload jsonb default '{}'::jsonb,
  p_next_check_seconds integer default 90
) returns jsonb
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_order public.orders%rowtype;
  v_balance bigint;
  v_finish jsonb;
begin
  if p_outcome not in ('success', 'failure', 'pending') then
    raise exception 'INVALID_PROVIDER_OUTCOME';
  end if;

  select * into v_order from public.orders where id = p_order for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;

  if v_order.status in ('success', 'failed', 'refunded') then
    select balance_paise into v_balance from public.wallets where user_id = v_order.user_id;
    return jsonb_build_object(
      'status', v_order.status,
      'ignored', true,
      'wallet_balance', coalesce(v_balance, 0)
    );
  end if;

  update public.orders
     set provider_status = case p_outcome
           when 'success' then 'success'
           when 'failure' then 'failed'
           else coalesce(nullif(p_provider_status, ''), 'pending')
         end,
         provider_ref = coalesce(nullif(p_provider_ref, ''), provider_ref),
         provider_recharge_id = coalesce(nullif(p_recharge_id, ''), provider_recharge_id),
         provider_req_id = coalesce(nullif(p_req_id, ''), provider_req_id),
         provider_message = coalesce(nullif(p_provider_message, ''), provider_message),
         provider_payload = coalesce(p_payload, '{}'::jsonb),
         provider_checked_at = now(),
         provider_next_check_at = case
           when p_outcome = 'pending'
             then now() + make_interval(secs => greatest(coalesce(p_next_check_seconds, 90), 1))
           else null
         end,
         updated_at = now()
   where id = p_order;

  if p_outcome = 'success' then
    v_finish := public.finish_recharge(
      p_order, true, coalesce(nullif(p_provider_ref, ''), v_order.provider_ref), null
    );
    insert into public.audit_log (action, entity, entity_id, details)
    values ('order.provider_result', 'order', p_order::text,
            jsonb_build_object('outcome', 'success', 'provider_ref', p_provider_ref));
    return jsonb_build_object('status', 'success', 'ignored', false, 'wallet_balance', v_finish->'wallet_balance');
  elsif p_outcome = 'failure' then
    v_finish := public.finish_recharge(
      p_order,
      false,
      nullif(p_provider_ref, ''),
      coalesce(nullif(p_failure, ''), nullif(p_provider_message, ''), 'Provider declined the transaction')
    );
    insert into public.audit_log (action, entity, entity_id, details)
    values ('order.provider_result', 'order', p_order::text,
            jsonb_build_object('outcome', 'failure', 'provider_ref', p_provider_ref,
                               'failure', coalesce(p_failure, p_provider_message)));
    return jsonb_build_object('status', 'failed', 'ignored', false, 'wallet_balance', v_finish->'wallet_balance');
  end if;

  select balance_paise into v_balance from public.wallets where user_id = v_order.user_id;
  return jsonb_build_object(
    'status', 'processing',
    'ignored', false,
    'wallet_balance', coalesce(v_balance, 0)
  );
end $$;

revoke all on function public.record_provider_result(uuid, text, text, text, text, text, text, text, jsonb, integer) from public, anon, authenticated;
grant execute on function public.record_provider_result(uuid, text, text, text, text, text, text, text, jsonb, integer) to service_role;

-- ---------------------------------------------------------------------------
-- admin_refund_order: refund the amount actually debited, never a pending order
-- ---------------------------------------------------------------------------
create or replace function public.admin_refund_order(p_order uuid, p_note text default null)
returns jsonb
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_actor uuid := auth.uid();
  v_order public.orders%rowtype;
  v_balance bigint;
  v_refund bigint;
begin
  if not public.is_staff(array['admin', 'ops']) then raise exception 'NOT_ALLOWED'; end if;
  select * into v_order from public.orders where id = p_order for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if v_order.status = 'refunded' then
    select balance_paise into v_balance from public.wallets where user_id = v_order.user_id;
    return jsonb_build_object('status', 'refunded', 'wallet_balance', v_balance);
  end if;
  if v_order.status = 'failed' then raise exception 'ALREADY_REFUNDED_ON_FAILURE'; end if;
  if v_order.status = 'processing'
     and v_order.provider_submitted_at is not null
     and coalesce(v_order.provider_status, '') <> 'failed' then
    raise exception 'ORDER_STILL_PROCESSING';
  end if;

  v_refund := coalesce((v_order.meta->>'payable_amount_paise')::bigint, v_order.amount_paise);

  v_balance := public.wallet_apply(
    v_order.user_id, v_refund, 'refund', 'admin_order', p_order::text,
    coalesce(p_note, 'Refund issued by support'), v_actor
  );

  update public.orders
     set status = 'refunded', completed_at = coalesce(completed_at, now()),
         failure_reason = coalesce(p_note, 'Refunded by support')
   where id = p_order;

  perform public.log_audit(v_actor, null, 'order.refunded', 'order', p_order::text,
    jsonb_build_object('amount_paise', v_refund, 'original_amount_paise', v_order.amount_paise, 'note', p_note));

  insert into public.notifications (user_id, title, body, action_type, action_value)
  values (
    v_order.user_id,
    'Refund issued to your wallet',
    format('₹%s was returned to your wallet for order #%s.',
           to_char(v_refund / 100.0, 'FM999999990.00'), v_order.order_no),
    'orders', v_order.id::text
  );

  return jsonb_build_object('status', 'refunded', 'wallet_balance', v_balance);
end $$;

revoke all on function public.admin_refund_order(uuid, text) from public, anon;
grant execute on function public.admin_refund_order(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Admin orders view: safe provider fields + computed payable
-- ---------------------------------------------------------------------------
drop view if exists public.admin_orders;
create view public.admin_orders
with (security_invoker = true) as
select o.id, o.order_no, o.user_id, o.amount_paise, o.cashback_paise,
       o.commission_paise, o.status, o.category_id, o.operator_code,
       o.biller_id, o.account_ref, o.circle_code, o.provider, o.provider_ref,
       o.failure_reason, o.created_at, o.completed_at,
       p.phone, p.full_name,
       c.name as category_name, c.icon as category_icon,
       b.name as biller_name,
       o.coupon_code,
       o.provider_status, o.provider_message, o.provider_order_id,
       o.provider_recharge_id, o.provider_req_id,
       o.provider_submitted_at, o.provider_checked_at, o.provider_next_check_at,
       coalesce((o.meta->>'payable_amount_paise')::bigint, o.amount_paise) as payable_paise,
       coalesce((o.meta->>'coupon_discount_paise')::bigint, 0) as coupon_discount_paise
from public.orders o
join public.profiles p on p.id = o.user_id
join public.categories c on c.id = o.category_id
left join public.billers b on b.id = o.biller_id;

grant select on public.admin_orders to authenticated;

-- Ask PostgREST to expose the new columns/functions right away.
notify pgrst, 'reload schema';
