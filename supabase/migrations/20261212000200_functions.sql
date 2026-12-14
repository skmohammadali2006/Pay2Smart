-- Pay2Smart — business functions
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
    left(coalesce(nullif(v_name, ''), 'Pay2Smart user'), 60),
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
  values (new.id, 'Welcome to Pay2Smart',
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

  if v_coupon is not null then
    v_discount := public.coupon_discount(v_coupon, p_user, p_amount, p_category);
  elsif v_settings.cashback_percent_bps > 0 then
    v_discount := (p_amount * v_settings.cashback_percent_bps) / 10000;
  end if;

  -- A real coupon reduces the wallet debit and the provider charge. Store the
  -- original amount, coupon discount and payable amount in the order metadata.
  v_payable_amount := greatest(p_amount - v_discount, 0);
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
      'plan_label', coalesce(v_plan.description, ''),
      'original_amount_paise', p_amount,
      'coupon_discount_paise', v_discount,
      'payable_amount_paise', v_payable_amount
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
      v_order.user_id,
      coalesce(
        nullif((v_order.meta->>'payable_amount_paise')::bigint, 0),
        v_order.amount_paise
      ),
      'refund', 'order', p_order::text,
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
          format('₹%s was credited to your Pay2Smart wallet.',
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
create or replace view public.public_settings
with (security_invoker = false) as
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
