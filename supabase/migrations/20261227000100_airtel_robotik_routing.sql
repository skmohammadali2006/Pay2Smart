-- Route Airtel mobile recharge through Robotik/LAPU, alongside Jio and Vi.
-- Airtel's Robotik operator ID 1 was seeded by the original Robotik migration,
-- then cleared when ZivPe became the default provider. Restore that mapping.
update public.operators
   set provider_code = '1',
       zivpe_code = null,
       zivpe_code_low = null,
       zivpe_low_max_paise = null
 where code = 'airtel'
   and category_id = 'mobile';

