-- Give the ZivPe NCMC Recharge catalogue its own service category.
-- These billers remain inactive until their bill_pay flow is verified.

insert into public.categories
  (id,name,group_name,kind,icon,badge,tagline,input_label,input_hint,input_type,commission_bps,sort_order,is_active,is_coming_soon)
values
  ('ncmc','NCMC recharge','Travel & gifts','biller','credit-card',null,
   'Recharge supported National Common Mobility Cards','NCMC card number',
   'Enter the card number linked to your mobility card','text',100,285,false,true)
on conflict (id) do update set
  name=excluded.name,
  group_name=excluded.group_name,
  kind=excluded.kind,
  icon=excluded.icon,
  input_label=excluded.input_label,
  input_hint=excluded.input_hint,
  is_active=false,
  is_coming_soon=true;

update public.billers
set category_id='ncmc',
    is_active=false,
    is_coming_soon=true
where provider_code between '2044' and '2051'
  and name ilike '%NCMC%';

-- Normalize two source labels that contained punctuation/HTML entity noise.
update public.billers
set name='Ficus Telecom Pvt Ltd',
    short_name='Ficus Telecom'
where provider_code='125' and category_id='broadband';

update public.billers
set name='The Kelipada Bldg No. 4, C & D Wing Co-Operative Housing Society Ltd.',
    short_name='Kelipada Bldg No. 4'
where provider_code='1734' and category_id='housing';
