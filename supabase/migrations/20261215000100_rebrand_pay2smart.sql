-- Pay2Smart — rename an existing Pay2Back (or RechargePay) deployment in place.
-- Fresh installs already seed Pay2Smart, so the updates are no-ops there.

update public.app_settings
set app_name = 'Pay2Smart',
    upi_name = case
      when upi_name in ('', 'RechargePay', 'Pay2Back') then 'Pay2Smart'
      else upi_name
    end,
    support_email = case
      when support_email in ('care@rechargepay.example', 'care@pay2back.example')
        then 'care@pay2smart.example'
      else support_email
    end,
    upi_vpa = case
      when upi_vpa in ('rechargepay@upi', 'pay2back@upi') then 'pay2smart@upi'
      else upi_vpa
    end,
    upi_instructions = replace(replace(upi_instructions, 'Pay2Back', 'Pay2Smart'), 'RechargePay', 'Pay2Smart'),
    announcement = replace(replace(announcement, 'Pay2Back', 'Pay2Smart'), 'RechargePay', 'Pay2Smart'),
    maintenance_message = replace(replace(maintenance_message, 'Pay2Back', 'Pay2Smart'), 'RechargePay', 'Pay2Smart'),
    updated_at = now()
where id = 1;

update public.content_pages
set title = replace(replace(title, 'Pay2Back', 'Pay2Smart'), 'RechargePay', 'Pay2Smart'),
    body = replace(replace(body, 'Pay2Back', 'Pay2Smart'), 'RechargePay', 'Pay2Smart'),
    updated_at = case
      when title like '%Pay2Back%' or body like '%Pay2Back%'
        or title like '%RechargePay%' or body like '%RechargePay%' then now()
      else updated_at
    end
where title like '%Pay2Back%' or body like '%Pay2Back%'
   or title like '%RechargePay%' or body like '%RechargePay%';

update public.notifications
set title = replace(replace(title, 'Pay2Back', 'Pay2Smart'), 'RechargePay', 'Pay2Smart'),
    body = replace(replace(body, 'Pay2Back', 'Pay2Smart'), 'RechargePay', 'Pay2Smart')
where title like '%Pay2Back%' or body like '%Pay2Back%'
   or title like '%RechargePay%' or body like '%RechargePay%';

update public.coupons
set title = replace(replace(title, 'Pay2Back', 'Pay2Smart'), 'RechargePay', 'Pay2Smart'),
    description = replace(replace(description, 'Pay2Back', 'Pay2Smart'), 'RechargePay', 'Pay2Smart')
where title like '%Pay2Back%' or description like '%Pay2Back%'
   or title like '%RechargePay%' or description like '%RechargePay%';

update public.banners
set title = replace(replace(title, 'Pay2Back', 'Pay2Smart'), 'RechargePay', 'Pay2Smart'),
    subtitle = replace(replace(subtitle, 'Pay2Back', 'Pay2Smart'), 'RechargePay', 'Pay2Smart')
where title like '%Pay2Back%' or subtitle like '%Pay2Back%'
   or title like '%RechargePay%' or subtitle like '%RechargePay%';

-- Keep newly created accounts and top-up notifications on the new brand even
-- before the source migrations are re-applied.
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

revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.approve_topup(uuid, uuid, text) from public, anon;
grant execute on function public.approve_topup(uuid, uuid, text) to authenticated, service_role;

notify pgrst, 'reload schema';
