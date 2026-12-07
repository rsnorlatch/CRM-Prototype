-- Allow admins to mark manually sent wa.me campaigns complete.
grant update (status) on public.broadcast_campaigns to authenticated;

drop policy if exists "campaigns_admin_update" on public.broadcast_campaigns;
create policy "campaigns_admin_update" on public.broadcast_campaigns
for update to authenticated
using ((select public.is_admin()))
with check ((select public.is_admin()));
