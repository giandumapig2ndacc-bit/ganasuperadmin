-- Enforce super_admin-only writes across products, org_records, pipeline_stages, and activity_logs (idempotent)

drop policy if exists "Insert products for super_admin or assigned org" on public.products;
drop policy if exists "Update products for super_admin or assigned org" on public.products;
drop policy if exists "Super admin inserts products" on public.products;
drop policy if exists "Super admin updates products" on public.products;
create policy "Super admin inserts products"
  on public.products for insert
  to authenticated
  with check ((select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'super_admin');
create policy "Super admin updates products"
  on public.products for update
  to authenticated
  using ((select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'super_admin')
  with check ((select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'super_admin');

drop policy if exists "Insert org_records for super_admin or assigned org" on public.org_records;
drop policy if exists "Update org_records for super_admin or assigned org" on public.org_records;
drop policy if exists "Super admin inserts org_records" on public.org_records;
drop policy if exists "Super admin updates org_records" on public.org_records;
create policy "Super admin inserts org_records"
  on public.org_records for insert
  to authenticated
  with check ((select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'super_admin');
create policy "Super admin updates org_records"
  on public.org_records for update
  to authenticated
  using ((select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'super_admin')
  with check ((select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'super_admin');

drop policy if exists "Insert pipeline_stages for super_admin or assigned org" on public.pipeline_stages;
drop policy if exists "Update pipeline_stages for super_admin or assigned org" on public.pipeline_stages;
drop policy if exists "Super admin inserts pipeline_stages" on public.pipeline_stages;
drop policy if exists "Super admin updates pipeline_stages" on public.pipeline_stages;
create policy "Super admin inserts pipeline_stages"
  on public.pipeline_stages for insert
  to authenticated
  with check ((select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'super_admin');
create policy "Super admin updates pipeline_stages"
  on public.pipeline_stages for update
  to authenticated
  using ((select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'super_admin')
  with check ((select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'super_admin');

drop policy if exists "Insert activity_logs for super_admin or assigned org" on public.activity_logs;
drop policy if exists "Super admin inserts activity_logs" on public.activity_logs;
create policy "Super admin inserts activity_logs"
  on public.activity_logs for insert
  to authenticated
  with check ((select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'super_admin');
