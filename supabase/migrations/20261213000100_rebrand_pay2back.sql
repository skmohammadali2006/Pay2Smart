-- Pay2Back — rename an existing RechargePay deployment in place.
-- Fresh installs already seed Pay2Back, so every statement here is a no-op.

update public.app_settings
set app_name = 'Pay2Back',
    upi_name = case when upi_name in ('', 'RechargePay') then 'Pay2Back' else upi_name end,
    support_email = case
      when support_email = 'care@rechargepay.example' then 'care@pay2back.example'
      else support_email
    end,
    upi_vpa = case
      when upi_vpa = 'rechargepay@upi' then 'pay2back@upi'
      else upi_vpa
    end,
    updated_at = now()
where id = 1;

update public.content_pages
set title = replace(title, 'RechargePay', 'Pay2Back'),
    body = replace(body, 'RechargePay', 'Pay2Back'),
    updated_at = case
      when title like '%RechargePay%' or body like '%RechargePay%' then now()
      else updated_at
    end
where title like '%RechargePay%' or body like '%RechargePay%';

update public.notifications
set title = replace(title, 'RechargePay', 'Pay2Back'),
    body = replace(body, 'RechargePay', 'Pay2Back')
where title like '%RechargePay%' or body like '%RechargePay%';

-- The signed-out app reads this view before it has a JWT. It must run with the
-- view owner's privileges; otherwise anon would need SELECT on the whole
-- app_settings table, including staff-only columns.
alter view public.public_settings set (security_invoker = false);
grant select on public.public_settings to anon, authenticated;

notify pgrst, 'reload schema';
