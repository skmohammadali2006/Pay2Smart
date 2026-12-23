-- ZivPe recharge amount bands sourced from zivpe-operator-codes.csv.
-- Airtel: code 2 applies from ₹10 to ₹299; code 1 starts at ₹349.
-- Amounts from ₹300 to ₹348 are intentionally unsupported.
-- Jio's ZivPe codes are reference-only while Jio continues to route through Robotik.

alter table public.operators
  add column if not exists zivpe_code_min_paise bigint,
  add column if not exists zivpe_code_low_min_paise bigint;

comment on column public.operators.zivpe_code_min_paise
  is 'Minimum paise required before the main ZivPe recharge code can be used.';
comment on column public.operators.zivpe_code_low_min_paise
  is 'Minimum paise required before the low-amount ZivPe recharge code can be used.';

update public.operators
set zivpe_code = '1',
    zivpe_code_low = '2',
    zivpe_code_low_min_paise = 1000,
    zivpe_low_max_paise = 29900,
    zivpe_code_min_paise = 34900
where code = 'airtel' and category_id = 'mobile';

update public.operators
set zivpe_code = '3',
    zivpe_code_low = '4',
    zivpe_code_low_min_paise = 1900,
    zivpe_low_max_paise = 24900,
    zivpe_code_min_paise = null
where code = 'jio' and category_id = 'mobile';
