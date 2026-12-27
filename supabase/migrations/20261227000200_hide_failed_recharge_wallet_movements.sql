-- Hide failed-recharge debit and refund movements from wallet history.
-- Keep ledger rows in storage for financial reconciliation and audit purposes.

create or replace function public.hide_failed_recharge_ledger(
  p_user_id uuid,
  p_reference_type text,
  p_reference_id text
)
returns boolean
language plpgsql
stable
security definer
set search_path = public
set row_security = off
as $$
begin
  if p_user_id is distinct from auth.uid() and not public.is_staff() then
    return true;
  end if;

  if p_reference_type <> 'order' or p_reference_id is null then
    return false;
  end if;

  return exists (
    select 1
    from public.orders o
    where o.id::text = p_reference_id
      and o.user_id = p_user_id
      and o.status = 'failed'
  );
end
$$;

revoke all on function public.hide_failed_recharge_ledger(uuid, text, text) from public, anon;
grant execute on function public.hide_failed_recharge_ledger(uuid, text, text) to authenticated;

drop policy if exists ledger_read on public.wallet_ledger;
create policy ledger_read
  on public.wallet_ledger
  for select
  to authenticated
  using (
    not public.hide_failed_recharge_ledger(user_id, reference_type, reference_id)
    and (user_id = (select auth.uid()) or public.is_staff())
  );

create or replace view public.admin_wallet_ledger
with (security_invoker = true) as
select l.id,
       l.user_id,
       p.phone,
       p.full_name,
       l.delta_paise,
       l.balance_after_paise,
       l.entry_type,
       l.reference_type,
       l.reference_id,
       l.note,
       l.created_at
from public.wallet_ledger l
join public.profiles p on p.id = l.user_id
where not public.hide_failed_recharge_ledger(l.user_id, l.reference_type, l.reference_id);

notify pgrst, 'reload schema';
