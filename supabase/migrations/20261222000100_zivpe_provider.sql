-- Pay2Smart — ZivPe provider for every service except Vi and Jio mobile recharge
--
-- Routing (live mode):
--   * mobile recharge with operator jio or vi  -> Robotik / LAPU
--   * every other recharge or bill service      -> ZivPe
--
-- ZivPe uses its own operator/provider codes (numeric for mobile/DTH `recharges`
-- and bill_pay operator_code for bill services). Codes change over time, so
-- they live in the catalogue tables and can be edited in Admin -> Services.
--
-- ZivPe amounts are sent in rupees; Pay2Smart still stores integer paise.
-- `api_order_id` is always our order number, which makes retries safe: a
-- pending order is only ever settled through check_status / callback.

-- ---------------------------------------------------------------------------
-- Provider codes
-- ---------------------------------------------------------------------------
alter table public.operators add column if not exists zivpe_code text;
-- Some mobile operators (Airtel) have a separate lower-amount provider code.
alter table public.operators add column if not exists zivpe_code_low text;
alter table public.operators add column if not exists zivpe_low_max_paise bigint;

alter table public.billers add column if not exists provider_code text;

comment on column public.operators.provider_code is 'Robotik operator_id (used for Vi and Jio mobile recharge only)';
comment on column public.operators.zivpe_code is 'ZivPe provider_id (mobile/DTH recharges)';
comment on column public.operators.zivpe_code_low is 'ZivPe provider_id used when amount_paise <= zivpe_low_max_paise';
comment on column public.billers.provider_code is 'ZivPe operator_code (bill_pay / bill_fetch services)';

-- Mobile operators handled by ZivPe (Jio and Vi stay on Robotik).
update public.operators set provider_code = '16'
 where code = 'jio' and category_id = 'mobile';
update public.operators set provider_code = null
 where code = 'airtel' and category_id = 'mobile' and provider_code = '1';

update public.operators set zivpe_code = '1', zivpe_code_low = '2', zivpe_low_max_paise = 29900
 where code = 'airtel' and category_id = 'mobile';
-- BSNL has Talktime (6) and Special/Combo (7). Data packs / STVs use 7.
update public.operators set zivpe_code = '7', zivpe_code_low = null, zivpe_low_max_paise = null
 where code = 'bsnl' and category_id = 'mobile';
-- Jio and Vi are always sent to Robotik; clear ZivPe codes if someone adds them.
update public.operators set zivpe_code = null, zivpe_code_low = null, zivpe_low_max_paise = null
 where code in ('jio', 'vi') and category_id = 'mobile';

-- DTH is handled by ZivPe (Robotik is mobile Vi/Jio only).
update public.operators set zivpe_code = '11' where code = 'tata_play' and category_id = 'dth';
update public.operators set zivpe_code = '8'  where code = 'airtel_dth' and category_id = 'dth';
update public.operators set zivpe_code = '9'  where code = 'dish' and category_id = 'dth';
update public.operators set zivpe_code = '10' where code = 'sun_direct' and category_id = 'dth';
update public.operators set zivpe_code = '12' where code = 'd2h' and category_id = 'dth';

-- Bill services: ZivPe operator_code from the official operator code CSV.
update public.billers set provider_code = '550' where code = 'elec_mseb';
update public.billers set provider_code = '572' where code = 'elec_tata_power';
update public.billers set provider_code = '500' where code = 'elec_adani_mumbai';
update public.billers set provider_code = '510' where code = 'elec_bses_rajdhani';
update public.billers set provider_code = '512' where code = 'elec_bses_yamuna';
update public.billers set provider_code = '507' where code = 'elec_bescom';
update public.billers set provider_code = '570' where code = 'elec_tneb';
update public.billers set provider_code = '587' where code = 'elec_uppcl';
update public.billers set provider_code = '514' where code = 'elec_cesc';
update public.billers set provider_code = '563' where code = 'elec_pspcl';
update public.billers set provider_code = '540' where code = 'elec_kseb';
update public.billers set provider_code = '575' where code = 'elec_torrent_ahmedabad';
update public.billers set provider_code = '581' where code = 'elec_cesu';
update public.billers set provider_code = '568' where code = 'elec_apspdcl';

update public.billers set provider_code = '40'  where code = 'bb_airtel';
update public.billers set provider_code = '30'  where code = 'bb_act';
update public.billers set provider_code = '153' where code = 'bb_hathway';

update public.billers set provider_code = '1184' where code = 'loan_bajaj';
update public.billers set provider_code = '849'  where code = 'loan_hdfc';
update public.billers set provider_code = '1132' where code = 'loan_tata';
update public.billers set provider_code = '868'  where code = 'loan_idfc';
update public.billers set provider_code = '791'  where code = 'loan_chola';
update public.billers set provider_code = '989'  where code = 'loan_muthoot';

-- ---------------------------------------------------------------------------
-- Data Card category (ZivPe enabled service) and missing billers
-- ---------------------------------------------------------------------------
insert into public.categories
  (id, name, group_name, kind, icon, badge, tagline, input_label, input_hint, input_type, commission_bps, sort_order)
values
  ('datacard', 'Data card', 'Recharge', 'biller', 'wifi', null, 'Data card recharge', 'Data card number', 'As printed on your data card', 'text', 120, 45)
on conflict (id) do nothing;

insert into public.billers
  (category_id, code, name, short_name, state, supports_fetch, min_amount_paise, max_amount_paise, provider_code, sort_order)
values
  ('postpaid', 'postpaid_airtel', 'Airtel Postpaid', 'Airtel', 'All India', true, 1000, 5000000, '411', 0),
  ('postpaid', 'postpaid_jio', 'Jio Postpaid', 'Jio', 'All India', true, 1000, 5000000, '413', 10),
  ('postpaid', 'postpaid_vi', 'Vi Postpaid', 'Vi', 'All India', true, 1000, 5000000, '418', 20),
  ('postpaid', 'postpaid_bsnl', 'BSNL Mobile Postpaid', 'BSNL', 'All India', true, 1000, 5000000, '412', 30),
  ('postpaid', 'postpaid_mtnl_delhi', 'MTNL Delhi Dolphin', 'MTNL Delhi', 'Delhi', true, 1000, 5000000, '414', 40),
  ('postpaid', 'postpaid_mtnl_mumbai', 'MTNL Mumbai Dolphin', 'MTNL Mumbai', 'Maharashtra', true, 1000, 5000000, '415', 50),
  ('datacard', 'datacard_bsnl', 'BSNL Data Card', 'BSNL', 'All India', true, 1000, 5000000, '13', 0),
  ('datacard', 'datacard_idea', 'Idea Internet', 'Idea', 'All India', true, 1000, 5000000, '14', 10),
  ('datacard', 'datacard_mtnl_delhi', 'MTNL Delhi Data Card', 'MTNL Delhi', 'Delhi', true, 1000, 5000000, '15', 20),
  ('datacard', 'datacard_mtnl_mumbai', 'MTNL Mumbai Data Card', 'MTNL Mumbai', 'Maharashtra', true, 1000, 5000000, '16', 30),
  ('datacard', 'datacard_mts', 'MTS MBlaze', 'MTS', 'All India', true, 1000, 5000000, '17', 40),
  ('datacard', 'datacard_reliance', 'Reliance NetConnect', 'Reliance', 'All India', true, 1000, 5000000, '18', 50),
  ('datacard', 'datacard_reliance_3g', 'Reliance NetConnect 3G', 'Reliance', 'All India', true, 1000, 5000000, '19', 60),
  ('datacard', 'datacard_reliance_plus', 'Reliance NetConnect+', 'Reliance', 'All India', true, 1000, 5000000, '20', 70),
  ('datacard', 'datacard_tata_whiz', 'Tata Photon Whiz', 'Tata', 'All India', true, 1000, 5000000, '21', 80),
  ('datacard', 'datacard_tata_photon', 'Tata Photon+', 'Tata', 'All India', true, 1000, 5000000, '22', 90),
  ('datacard', 'datacard_vodafone_3g', 'Vodafone 3G Data Card', 'Vodafone', 'All India', true, 1000, 5000000, '23', 100),
  ('datacard', 'datacard_vodafone_netcruise', 'Vodafone Netcruise', 'Vodafone', 'All India', true, 1000, 5000000, '24', 110)
on conflict (code) do update set
  category_id = excluded.category_id,
  name = excluded.name,
  short_name = excluded.short_name,
  state = excluded.state,
  supports_fetch = excluded.supports_fetch,
  min_amount_paise = excluded.min_amount_paise,
  max_amount_paise = excluded.max_amount_paise,
  provider_code = coalesce(billers.provider_code, excluded.provider_code),
  sort_order = excluded.sort_order;

-- ---------------------------------------------------------------------------
-- Bill fetch cache: keeps the fetched customer name so bill_pay can send it
-- without requiring a mobile app update. Service-role only.
-- ---------------------------------------------------------------------------
create table if not exists public.bill_fetch_cache (
  user_id       uuid not null references auth.users (id) on delete cascade,
  category_id   text not null references public.categories (id) on delete cascade,
  biller_id     uuid not null references public.billers (id) on delete cascade,
  account_ref   text not null,
  customer_name text not null default '',
  due_paise     bigint not null default 0,
  bill_number   text not null default '',
  due_date      text not null default '',
  provider      text not null default '',
  fetched_at    timestamptz not null default now(),
  primary key (user_id, category_id, biller_id, account_ref)
);

alter table public.bill_fetch_cache enable row level security;
revoke all on public.bill_fetch_cache from public, anon, authenticated;
grant all on public.bill_fetch_cache to service_role;

-- ---------------------------------------------------------------------------
-- Provider override for fresh orders. start_recharge still defaults live rows
-- to 'robotik'; the recharge function immediately writes the routed provider
-- (robotik only for Vi/Jio mobile, zivpe for everything else) before the
-- provider is claimed.
-- ---------------------------------------------------------------------------
create or replace function public.set_recharge_provider(p_order uuid, p_provider text)
returns boolean
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_rows integer;
begin
  if p_provider not in ('robotik', 'zivpe', 'demo') then
    raise exception 'INVALID_PROVIDER';
  end if;
  update public.orders
     set provider = p_provider,
         updated_at = now()
   where id = p_order
     and status = 'processing'
     and provider_submitted_at is null;
  get diagnostics v_rows = row_count;
  return v_rows > 0;
end $$;

revoke all on function public.set_recharge_provider(uuid, text) from public, anon, authenticated;
grant execute on function public.set_recharge_provider(uuid, text) to service_role;
