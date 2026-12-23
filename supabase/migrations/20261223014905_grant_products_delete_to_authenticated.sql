-- Allow SECURITY INVOKER sync_org_products() to prune removed live products under the Super Admin DELETE RLS policy.
grant delete on public.products to authenticated;
