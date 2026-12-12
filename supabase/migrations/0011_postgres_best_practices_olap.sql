-- Supabase Postgres Best Practices pass:
-- 1. Fix 20 auth_rls_initplan policies to wrap (select auth.jwt()) directly so Postgres evaluates it once per statement.
-- 2. Switch replace_staging_org_sales() & refresh_sales_cube() from SECURITY DEFINER to SECURITY INVOKER (eliminates 0029 lint).
-- 3. Add missing foreign key indexes on sa_etl_fact_sales (product_id, customer_id, status_id) & grant sequence usage for INVOKER ETL.
-- 4. Use LEFT JOIN on NOT NULL PK-backed FKs in sa_etl_sales_cube_view so Postgres prunes unreferenced dimension joins, and ANALYZE.

-- ============================================================================
-- 1. Fix auth_rls_initplan across all 20 flagged RLS policies
-- ============================================================================

drop policy if exists "Super admin inserts products" on public.products;
drop policy if exists "Super admin updates products" on public.products;
create policy "Super admin inserts products"
  on public.products for insert to authenticated
  with check (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'super_admin');
create policy "Super admin updates products"
  on public.products for update to authenticated
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'super_admin')
  with check (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'super_admin');

drop policy if exists "Super admin inserts org_records" on public.org_records;
drop policy if exists "Super admin updates org_records" on public.org_records;
create policy "Super admin inserts org_records"
  on public.org_records for insert to authenticated
  with check (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'super_admin');
create policy "Super admin updates org_records"
  on public.org_records for update to authenticated
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'super_admin')
  with check (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'super_admin');

drop policy if exists "Super admin inserts pipeline_stages" on public.pipeline_stages;
drop policy if exists "Super admin updates pipeline_stages" on public.pipeline_stages;
create policy "Super admin inserts pipeline_stages"
  on public.pipeline_stages for insert to authenticated
  with check (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'super_admin');
create policy "Super admin updates pipeline_stages"
  on public.pipeline_stages for update to authenticated
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'super_admin')
  with check (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'super_admin');

drop policy if exists "Super admin inserts activity_logs" on public.activity_logs;
create policy "Super admin inserts activity_logs"
  on public.activity_logs for insert to authenticated
  with check (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'super_admin');

drop policy if exists "Super admin reads subsidiary_snapshots" on public.subsidiary_snapshots;
drop policy if exists "Super admin inserts subsidiary_snapshots" on public.subsidiary_snapshots;
drop policy if exists "Super admin updates subsidiary_snapshots" on public.subsidiary_snapshots;
create policy "Super admin reads subsidiary_snapshots"
  on public.subsidiary_snapshots for select to authenticated
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'super_admin');
create policy "Super admin inserts subsidiary_snapshots"
  on public.subsidiary_snapshots for insert to authenticated
  with check (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'super_admin');
create policy "Super admin updates subsidiary_snapshots"
  on public.subsidiary_snapshots for update to authenticated
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'super_admin')
  with check (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'super_admin');

do $$
declare
  tbl text;
  tables text[] := array[
    'sa_etl_staging_sales',
    'sa_etl_dim_date',
    'sa_etl_dim_org',
    'sa_etl_dim_product',
    'sa_etl_dim_customer',
    'sa_etl_dim_channel',
    'sa_etl_dim_status',
    'sa_etl_fact_sales',
    'sa_etl_refresh_runs',
    'sa_olap_saved_views'
  ];
begin
  foreach tbl in array tables loop
    execute format('drop policy if exists "Super admin manages %s" on public.%I', tbl, tbl);
    execute format(
      'create policy "Super admin manages %s" on public.%I for all to authenticated using ((((select auth.jwt()) -> ''app_metadata'' ->> ''role'') = ''super_admin'')) with check ((((select auth.jwt()) -> ''app_metadata'' ->> ''role'') = ''super_admin''))',
      tbl,
      tbl
    );
  end loop;
end $$;

-- ============================================================================
-- 2. Missing Foreign Key Indexes on sa_etl_fact_sales + Sequence Grants
-- ============================================================================

create index if not exists idx_sa_etl_fact_product_id
  on public.sa_etl_fact_sales (product_id);
create index if not exists idx_sa_etl_fact_customer_id
  on public.sa_etl_fact_sales (customer_id);
create index if not exists idx_sa_etl_fact_status_id
  on public.sa_etl_fact_sales (status_id);

grant usage, select on sequence
  public.sa_etl_dim_org_org_id_seq,
  public.sa_etl_dim_product_product_id_seq,
  public.sa_etl_dim_customer_customer_id_seq,
  public.sa_etl_dim_channel_channel_id_seq,
  public.sa_etl_dim_status_status_id_seq,
  public.sa_etl_fact_sales_fact_id_seq,
  public.sa_etl_refresh_runs_id_seq
to authenticated;

-- ============================================================================
-- 3. Enable Join Elimination in sa_etl_sales_cube_view (NOT NULL PK-backed FKs)
-- ============================================================================

create or replace view public.sa_etl_sales_cube_view
with (security_invoker = true) as
select
  f.fact_id,
  f.source_order_key,
  f.source_grain,
  f.date_key,
  d.year,
  d.quarter,
  d.month,
  d.week,
  d.day,
  d.weekday,
  o.org_slug,
  o.org_name,
  o.sector,
  o.accent_color,
  p.category,
  p.sub_group,
  p.item_name,
  p.sku_or_ref,
  c.customer_name,
  c.customer_segment,
  c.customer_status,
  ch.channel,
  ch.payment_method,
  st.status_group,
  st.raw_status,
  f.revenue_php,
  f.completed_revenue_php,
  f.pipeline_revenue_php,
  f.quantity,
  f.order_count_weight,
  f.refund_or_void_php,
  f.gross_margin_php
from public.sa_etl_fact_sales f
left join public.sa_etl_dim_date d on d.date_key = f.date_key
left join public.sa_etl_dim_org o on o.org_id = f.org_id
left join public.sa_etl_dim_product p on p.product_id = f.product_id
left join public.sa_etl_dim_customer c on c.customer_id = f.customer_id
left join public.sa_etl_dim_channel ch on ch.channel_id = f.channel_id
left join public.sa_etl_dim_status st on st.status_id = f.status_id;

-- ============================================================================
-- 4. Convert ETL RPCs from SECURITY DEFINER to SECURITY INVOKER
-- ============================================================================

create or replace function public.replace_staging_org_sales(
  p_org_slug text,
  p_rows jsonb
)
returns integer
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_role text := coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '');
  v_count integer := 0;
begin
  if current_user <> 'postgres' and v_role <> 'super_admin' then
    raise exception 'Forbidden: super_admin role required' using errcode = '42501';
  end if;

  if p_org_slug is null or btrim(p_org_slug) = '' then
    raise exception 'Invalid org_slug';
  end if;

  delete from public.sa_etl_staging_sales where org_slug = p_org_slug;

  if p_rows is not null and jsonb_typeof(p_rows) = 'array' and jsonb_array_length(p_rows) > 0 then
    insert into public.sa_etl_staging_sales (
      source_row_key,
      org_slug,
      org_name,
      sector,
      accent_color,
      source_order_key,
      source_grain,
      sale_date,
      category,
      sub_group,
      item_name,
      sku_or_ref,
      customer_name,
      customer_segment,
      customer_status,
      channel,
      payment_method,
      status_group,
      raw_status,
      revenue_php,
      completed_revenue_php,
      pipeline_revenue_php,
      quantity,
      order_count_weight,
      refund_or_void_php,
      cost_php,
      loaded_at
    )
    select
      r.source_row_key,
      p_org_slug,
      coalesce(nullif(btrim(r.org_name), ''), p_org_slug),
      coalesce(nullif(btrim(r.sector), ''), 'General'),
      coalesce(nullif(btrim(r.accent_color), ''), '#f5a524'),
      coalesce(nullif(btrim(r.source_order_key), ''), r.source_row_key),
      case when r.source_grain = 'daily_rollup' then 'daily_rollup' else 'line_item' end,
      r.sale_date::date,
      coalesce(nullif(btrim(r.category), ''), 'Uncategorized'),
      coalesce(nullif(btrim(r.sub_group), ''), 'General'),
      coalesce(nullif(btrim(r.item_name), ''), 'Item'),
      coalesce(nullif(btrim(r.sku_or_ref), ''), '—'),
      coalesce(nullif(btrim(r.customer_name), ''), 'Walk-in'),
      coalesce(nullif(btrim(r.customer_segment), ''), 'Retail'),
      coalesce(nullif(btrim(r.customer_status), ''), 'Active'),
      coalesce(nullif(btrim(r.channel), ''), 'Direct'),
      coalesce(nullif(btrim(r.payment_method), ''), 'Unspecified'),
      coalesce(nullif(btrim(r.status_group), ''), 'Completed'),
      coalesce(nullif(btrim(r.raw_status), ''), 'completed'),
      coalesce(r.revenue_php, 0),
      coalesce(r.completed_revenue_php, 0),
      coalesce(r.pipeline_revenue_php, 0),
      coalesce(r.quantity, 0),
      coalesce(r.order_count_weight, 0),
      coalesce(r.refund_or_void_php, 0),
      r.cost_php,
      now()
    from jsonb_to_recordset(p_rows) as r(
      source_row_key text,
      org_name text,
      sector text,
      accent_color text,
      source_order_key text,
      source_grain text,
      sale_date text,
      category text,
      sub_group text,
      item_name text,
      sku_or_ref text,
      customer_name text,
      customer_segment text,
      customer_status text,
      channel text,
      payment_method text,
      status_group text,
      raw_status text,
      revenue_php numeric,
      completed_revenue_php numeric,
      pipeline_revenue_php numeric,
      quantity numeric,
      order_count_weight integer,
      refund_or_void_php numeric,
      cost_php numeric
    )
    on conflict (source_row_key) do update set
      revenue_php = excluded.revenue_php,
      completed_revenue_php = excluded.completed_revenue_php,
      pipeline_revenue_php = excluded.pipeline_revenue_php,
      quantity = excluded.quantity,
      order_count_weight = excluded.order_count_weight,
      refund_or_void_php = excluded.refund_or_void_php,
      cost_php = excluded.cost_php,
      loaded_at = now();

    get diagnostics v_count = row_count;
  end if;

  return v_count;
end;
$$;

create or replace function public.refresh_sales_cube(
  p_subsidiary_status jsonb default '{}'::jsonb,
  p_duration_ms integer default 0
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_role text := coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '');
  v_fact_rows integer := 0;
  v_refreshed_at timestamptz := now();
begin
  if current_user <> 'postgres' and v_role <> 'super_admin' then
    raise exception 'Forbidden: super_admin role required' using errcode = '42501';
  end if;

  -- Serialize concurrent refreshes cleanly without ACCESS EXCLUSIVE table locks.
  perform pg_advisory_xact_lock(hashtext('public.refresh_sales_cube'));

  insert into public.sa_etl_dim_date (date_key, day, week, month, quarter, year, weekday)
  select distinct
    s.sale_date,
    to_char(s.sale_date, 'YYYY-MM-DD'),
    to_char(s.sale_date, 'IYYY-"W"IW'),
    to_char(s.sale_date, 'YYYY-MM'),
    to_char(s.sale_date, 'YYYY-"Q"Q'),
    to_char(s.sale_date, 'YYYY'),
    to_char(s.sale_date, 'FMDay')
  from public.sa_etl_staging_sales s
  on conflict (date_key) do nothing;

  insert into public.sa_etl_dim_org (org_slug, org_name, sector, accent_color)
  select distinct on (s.org_slug)
    s.org_slug, s.org_name, s.sector, s.accent_color
  from public.sa_etl_staging_sales s
  order by s.org_slug, s.loaded_at desc
  on conflict (org_slug) do update set
    org_name = excluded.org_name,
    sector = excluded.sector,
    accent_color = excluded.accent_color;

  insert into public.sa_etl_dim_product (org_slug, category, sub_group, item_name, sku_or_ref)
  select distinct s.org_slug, s.category, s.sub_group, s.item_name, s.sku_or_ref
  from public.sa_etl_staging_sales s
  on conflict (org_slug, category, sub_group, item_name, sku_or_ref) do nothing;

  insert into public.sa_etl_dim_customer (org_slug, customer_name, customer_segment, customer_status)
  select distinct s.org_slug, s.customer_name, s.customer_segment, s.customer_status
  from public.sa_etl_staging_sales s
  on conflict (org_slug, customer_name, customer_segment, customer_status) do nothing;

  insert into public.sa_etl_dim_channel (channel, payment_method)
  select distinct s.channel, s.payment_method
  from public.sa_etl_staging_sales s
  on conflict (channel, payment_method) do nothing;

  insert into public.sa_etl_dim_status (status_group, raw_status)
  select distinct s.status_group, s.raw_status
  from public.sa_etl_staging_sales s
  on conflict (status_group, raw_status) do nothing;

  -- Row-level DELETE respects SECURITY INVOKER + pg-safeupdate and avoids ACCESS EXCLUSIVE lock on readers.
  delete from public.sa_etl_fact_sales where fact_id > 0;

  insert into public.sa_etl_fact_sales (
    source_row_key,
    source_order_key,
    source_grain,
    date_key,
    org_id,
    product_id,
    customer_id,
    channel_id,
    status_id,
    revenue_php,
    completed_revenue_php,
    pipeline_revenue_php,
    quantity,
    order_count_weight,
    refund_or_void_php,
    gross_margin_php
  )
  select
    s.source_row_key,
    s.source_order_key,
    s.source_grain,
    s.sale_date,
    o.org_id,
    p.product_id,
    c.customer_id,
    ch.channel_id,
    st.status_id,
    s.revenue_php,
    s.completed_revenue_php,
    s.pipeline_revenue_php,
    s.quantity,
    s.order_count_weight,
    s.refund_or_void_php,
    case when s.cost_php is not null then (s.revenue_php - s.cost_php)::numeric(14,2) else null end
  from public.sa_etl_staging_sales s
  join public.sa_etl_dim_org o on o.org_slug = s.org_slug
  join public.sa_etl_dim_product p
    on p.org_slug = s.org_slug
    and p.category = s.category
    and p.sub_group = s.sub_group
    and p.item_name = s.item_name
    and p.sku_or_ref = s.sku_or_ref
  join public.sa_etl_dim_customer c
    on c.org_slug = s.org_slug
    and c.customer_name = s.customer_name
    and c.customer_segment = s.customer_segment
    and c.customer_status = s.customer_status
  join public.sa_etl_dim_channel ch
    on ch.channel = s.channel
    and ch.payment_method = s.payment_method
  join public.sa_etl_dim_status st
    on st.status_group = s.status_group
    and st.raw_status = s.raw_status;

  get diagnostics v_fact_rows = row_count;

  insert into public.sa_etl_refresh_runs (refreshed_at, fact_rows, subsidiary_status, duration_ms)
  values (v_refreshed_at, v_fact_rows, coalesce(p_subsidiary_status, '{}'::jsonb), greatest(0, coalesce(p_duration_ms, 0)));

  return jsonb_build_object(
    'refreshed_at', v_refreshed_at,
    'fact_rows', v_fact_rows,
    'subsidiary_status', coalesce(p_subsidiary_status, '{}'::jsonb)
  );
end;
$$;

revoke all on function public.replace_staging_org_sales(text, jsonb) from anon, public;
grant execute on function public.replace_staging_org_sales(text, jsonb) to authenticated;

revoke all on function public.refresh_sales_cube(jsonb, integer) from anon, public;
grant execute on function public.refresh_sales_cube(jsonb, integer) to authenticated;

-- Refresh planner statistics so OLAP queries choose Hash Joins over Nested Loops
analyze public.sa_etl_fact_sales;
analyze public.sa_etl_dim_date;
analyze public.sa_etl_dim_org;
analyze public.sa_etl_dim_product;
analyze public.sa_etl_dim_customer;
analyze public.sa_etl_dim_channel;
analyze public.sa_etl_dim_status;
