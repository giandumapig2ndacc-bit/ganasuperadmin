-- Fix auth_rls_initplan by wrapping auth.jwt() directly in (select auth.jwt())

alter policy "Users read own profile or super_admin reads all"
  on public.profiles
  using ((select auth.uid()) = id or (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'super_admin'));

alter policy "Super admin updates profiles"
  on public.profiles
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'super_admin')
  with check (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'super_admin');

alter policy "Super admin or assigned org admin reads organizations"
  on public.organizations
  using (
    (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'super_admin')
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.organization_id = organizations.id)
  );

alter policy "Super admin inserts organizations"
  on public.organizations
  with check (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'super_admin');

alter policy "Super admin updates organizations"
  on public.organizations
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'super_admin')
  with check (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'super_admin');

alter policy "Super admin deletes organizations"
  on public.organizations
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'super_admin');

alter policy "Read products for super_admin or assigned org"
  on public.products
  using (
    (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'super_admin')
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.organization_id = products.organization_id)
  );

alter policy "Insert products for super_admin or assigned org"
  on public.products
  with check (
    (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'super_admin')
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.organization_id = products.organization_id)
  );

alter policy "Update products for super_admin or assigned org"
  on public.products
  using (
    (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'super_admin')
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.organization_id = products.organization_id)
  )
  with check (
    (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'super_admin')
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.organization_id = products.organization_id)
  );

alter policy "Read org_records for super_admin or assigned org"
  on public.org_records
  using (
    (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'super_admin')
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.organization_id = org_records.organization_id)
  );

alter policy "Insert org_records for super_admin or assigned org"
  on public.org_records
  with check (
    (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'super_admin')
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.organization_id = org_records.organization_id)
  );

alter policy "Update org_records for super_admin or assigned org"
  on public.org_records
  using (
    (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'super_admin')
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.organization_id = org_records.organization_id)
  )
  with check (
    (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'super_admin')
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.organization_id = org_records.organization_id)
  );

alter policy "Read pipeline_stages for super_admin or assigned org"
  on public.pipeline_stages
  using (
    (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'super_admin')
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.organization_id = pipeline_stages.organization_id)
  );

alter policy "Insert pipeline_stages for super_admin or assigned org"
  on public.pipeline_stages
  with check (
    (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'super_admin')
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.organization_id = pipeline_stages.organization_id)
  );

alter policy "Update pipeline_stages for super_admin or assigned org"
  on public.pipeline_stages
  using (
    (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'super_admin')
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.organization_id = pipeline_stages.organization_id)
  )
  with check (
    (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'super_admin')
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.organization_id = pipeline_stages.organization_id)
  );

alter policy "Read activity_logs for super_admin or assigned org"
  on public.activity_logs
  using (
    (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'super_admin')
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.organization_id = activity_logs.organization_id)
  );

alter policy "Insert activity_logs for super_admin or assigned org"
  on public.activity_logs
  with check (
    (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'super_admin')
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.organization_id = activity_logs.organization_id)
  );
