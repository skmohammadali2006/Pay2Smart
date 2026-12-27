-- Allow an operator to use a specific Robotik LAPU for live recharge.
-- Null keeps the provider's existing automatic LAPU selection behaviour.
alter table public.operators
  add column if not exists robotik_lapu_id text;

comment on column public.operators.robotik_lapu_id is
  'Optional Robotik LAPU ID selected for recharge. Sent to /api/recharge as lapu_id only when configured.';
