-- Allow authenticated clients to read profiles only where the existing
-- profiles_read RLS policy permits it: own profile or active staff.
-- Required by the security_invoker public.admin_users view.
grant select on table public.profiles to authenticated;
notify pgrst, 'reload schema';
