-- Process 8.0: Multi-Subsidiary Sales Cube Analytics (OLAP Star Schema, ETL, RPC & RLS)

-- ============================================================================
-- 1. Staging, Dimension, Fact, Audit & Saved Views Tables
-- ============================================================================

create table if not exists public.sa_etl_staging_sales (
  source_row_key text primary key,
  org_slug text not null,
  org_name text not null,
  sector text not null,
  accent_color text not null default '#f5a524',
  source_order_key text not null,
  source_grain text not null check (source_grain in ('line_item', 'daily_rollup')),
  sale_date date not null,
  category text not null,
  sub_group text not null,
  item_name text not null,
  sku_or_ref text not null,
  customer_name text not null,
  customer_segment text not null,
  customer_status text not null,
  channel text not null,
  payment_method text not null,
  status_group text not null,
  raw_status text not null,
  revenue_php numeric(14,2) not null default 0,
  completed_revenue_php numeric(14,2) not null default 0,
  pipeline_revenue_php numeric(14,2) not null default 0,
  quantity numeric(14,2) not null default 0,
  order_count_weight integer not null default 0,
  refund_or_void_php numeric(14,2) not null default 0,
  cost_php numeric(14,2),
  loaded_at timestamptz not null default now()
);

create index if not exists idx_sa_etl_staging_org_slug on public.sa_etl_staging_sales (org_slug);

create table if not exists public.sa_etl_dim_date (
  date_key date primary key,
  day text not null,
  week text not null,
  month text not null,
  quarter text not null,
  year text not null,
  weekday text not null
);

create table if not exists public.sa_etl_dim_org (
  org_id bigserial primary key,
  org_slug text unique not null,
  org_name text not null,
  sector text not null,
  accent_color text not null default '#f5a524'
);

create table if not exists public.sa_etl_dim_product (
  product_id bigserial primary key,
  org_slug text not null,
  category text not null,
  sub_group text not null,
  item_name text not null,
  sku_or_ref text not null,
  unique (org_slug, category, sub_group, item_name, sku_or_ref)
);

create table if not exists public.sa_etl_dim_customer (
  customer_id bigserial primary key,
  org_slug text not null,
  customer_name text not null,
  customer_segment text not null,
  customer_status text not null,
  unique (org_slug, customer_name, customer_segment, customer_status)
);

create table if not exists public.sa_etl_dim_channel (
  channel_id bigserial primary key,
  channel text not null,
  payment_method text not null,
  unique (channel, payment_method)
);

create table if not exists public.sa_etl_dim_status (
  status_id bigserial primary key,
  status_group text not null,
  raw_status text not null,
  unique (status_group, raw_status)
);

create table if not exists public.sa_etl_fact_sales (
  fact_id bigserial primary key,
  source_row_key text unique not null,
  source_order_key text not null,
  source_grain text not null check (source_grain in ('line_item', 'daily_rollup')),
  date_key date not null references public.sa_etl_dim_date(date_key),
  org_id bigint not null references public.sa_etl_dim_org(org_id),
  product_id bigint not null references public.sa_etl_dim_product(product_id),
  customer_id bigint not null references public.sa_etl_dim_customer(customer_id),
  channel_id bigint not null references public.sa_etl_dim_channel(channel_id),
  status_id bigint not null references public.sa_etl_dim_status(status_id),
  revenue_php numeric(14,2) not null default 0,
  completed_revenue_php numeric(14,2) not null default 0,
  pipeline_revenue_php numeric(14,2) not null default 0,
  quantity numeric(14,2) not null default 0,
  order_count_weight integer not null default 0,
  refund_or_void_php numeric(14,2) not null default 0,
  gross_margin_php numeric(14,2)
);

create index if not exists idx_sa_etl_fact_date_org_status
  on public.sa_etl_fact_sales (date_key, org_id, status_id);
create index if not exists idx_sa_etl_fact_org_product
  on public.sa_etl_fact_sales (org_id, product_id);
create index if not exists idx_sa_etl_fact_channel_customer
  on public.sa_etl_fact_sales (channel_id, customer_id);

create table if not exists public.sa_etl_refresh_runs (
  id bigserial primary key,
  refreshed_at timestamptz not null default now(),
  fact_rows integer not null default 0,
  subsidiary_status jsonb not null default '{}'::jsonb,
  duration_ms integer not null default 0
);

create table if not exists public.sa_olap_saved_views (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  config jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ============================================================================
-- 2. Denormalized Star-Join View & Materialized Rollup Views
-- ============================================================================

create or replace view public.sa_etl_sales_cube_view
with (security_invoker = true) as
select
  f.fact_id,
  f.source_order_key,
  f.source_grain,
  d.date_key,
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
join public.sa_etl_dim_date d on d.date_key = f.date_key
join public.sa_etl_dim_org o on o.org_id = f.org_id
join public.sa_etl_dim_product p on p.product_id = f.product_id
join public.sa_etl_dim_customer c on c.customer_id = f.customer_id
join public.sa_etl_dim_channel ch on ch.channel_id = f.channel_id
join public.sa_etl_dim_status st on st.status_id = f.status_id;

create materialized view if not exists public.sa_etl_mv_month_org_category as
select
  month,
  org_slug,
  org_name,
  category,
  status_group,
  coalesce(sum(revenue_php), 0)::numeric(14,2) as revenue_php,
  coalesce(sum(completed_revenue_php), 0)::numeric(14,2) as completed_revenue_php,
  coalesce(sum(quantity), 0)::numeric(14,2) as quantity,
  (
    count(distinct case when source_grain = 'line_item' then source_order_key end)
    + coalesce(sum(case when source_grain = 'daily_rollup' then order_count_weight else 0 end), 0)
  )::bigint as order_count
from public.sa_etl_sales_cube_view
group by month, org_slug, org_name, category, status_group;

create unique index if not exists idx_sa_etl_mv_month_org_cat_pk
  on public.sa_etl_mv_month_org_category (month, org_slug, category, status_group);

create materialized view if not exists public.sa_etl_mv_month_channel as
select
  month,
  org_slug,
  org_name,
  channel,
  payment_method,
  coalesce(sum(revenue_php), 0)::numeric(14,2) as revenue_php,
  coalesce(sum(completed_revenue_php), 0)::numeric(14,2) as completed_revenue_php,
  coalesce(sum(quantity), 0)::numeric(14,2) as quantity,
  (
    count(distinct case when source_grain = 'line_item' then source_order_key end)
    + coalesce(sum(case when source_grain = 'daily_rollup' then order_count_weight else 0 end), 0)
  )::bigint as order_count
from public.sa_etl_sales_cube_view
group by month, org_slug, org_name, channel, payment_method;

create unique index if not exists idx_sa_etl_mv_month_channel_pk
  on public.sa_etl_mv_month_channel (month, org_slug, channel, payment_method);

-- ============================================================================
-- 3. Row-Level Security (Super Admin Only)
-- ============================================================================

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
    execute format('alter table public.%I enable row level security', tbl);
    execute format('revoke all on table public.%I from anon, authenticated', tbl);
    execute format('grant select, insert, update, delete on table public.%I to authenticated', tbl);
    execute format('drop policy if exists "Super admin manages %s" on public.%I', tbl, tbl);
    execute format(
      'create policy "Super admin manages %s" on public.%I for all to authenticated using ((select (auth.jwt() -> ''app_metadata'' ->> ''role'')) = ''super_admin'') with check ((select (auth.jwt() -> ''app_metadata'' ->> ''role'')) = ''super_admin'')',
      tbl,
      tbl
    );
  end loop;
end $$;

revoke all on public.sa_etl_sales_cube_view from anon, authenticated;
grant select on public.sa_etl_sales_cube_view to authenticated;
revoke all on public.sa_etl_mv_month_org_category from anon, authenticated;
revoke all on public.sa_etl_mv_month_channel from anon, authenticated;

-- ============================================================================
-- 4. Atomic Per-Org Staging Replacement & Idempotent Cube Refresh ETL
-- ============================================================================

create or replace function public.replace_staging_org_sales(
  p_org_slug text,
  p_rows jsonb
)
returns integer
language plpgsql
security definer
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
security definer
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

  -- 1. Load Dimensions idempotently from sa_etl_staging_sales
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

  -- 2. Atomically rebuild fact table
  truncate table public.sa_etl_fact_sales restart identity;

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

  -- 3. Refresh materialized aggregate rollups
  refresh materialized view public.sa_etl_mv_month_org_category;
  refresh materialized view public.sa_etl_mv_month_channel;

  insert into public.sa_etl_refresh_runs (refreshed_at, fact_rows, subsidiary_status, duration_ms)
  values (v_refreshed_at, v_fact_rows, coalesce(p_subsidiary_status, '{}'::jsonb), greatest(0, coalesce(p_duration_ms, 0)));

  return jsonb_build_object(
    'refreshed_at', v_refreshed_at,
    'fact_rows', v_fact_rows,
    'subsidiary_status', coalesce(p_subsidiary_status, '{}'::jsonb)
  );
end;
$$;

-- ============================================================================
-- 5. OLAP Engine RPC (Strict Allowlist, Parameterized Filters, ROLLUP/CUBE/Compare)
-- ============================================================================

create or replace function public.olap_query(
  measures text[] default array['completed_revenue_php', 'order_count', 'quantity', 'avg_order_value_php'],
  row_dims text[] default array['org_name'],
  col_dims text[] default array[]::text[],
  filters jsonb default '{}'::jsonb,
  level jsonb default '{}'::jsonb,
  top_n int default null,
  compare text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_role text := coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '');
  v_allowed_dims text[] := array[
    'year', 'quarter', 'month', 'week', 'day', 'weekday',
    'sector', 'org_slug', 'org_name',
    'category', 'sub_group', 'item_name',
    'customer_segment', 'customer_name',
    'channel', 'payment_method',
    'status_group', 'raw_status'
  ];
  v_allowed_measures text[] := array[
    'revenue_php', 'completed_revenue_php', 'pipeline_revenue_php',
    'quantity', 'order_count', 'avg_order_value_php',
    'refund_or_void_php', 'gross_margin_php'
  ];
  v_time_dims text[] := array['year', 'quarter', 'month', 'week', 'day'];
  v_row_dims text[] := array[]::text[];
  v_col_dims text[] := array[]::text[];
  v_all_dims text[] := array[]::text[];
  v_measures text[] := array[]::text[];
  v_dim text;
  v_m text;
  v_select_dims text := '';
  v_select_measures text := '';
  v_group_expr text := '';
  v_grouping_bits text := '0';
  v_where_clauses text[] := array['1=1'];
  v_filter_key text;
  v_filter_val jsonb;
  v_filter_arr text[];
  v_date_from date := null;
  v_date_to date := null;
  v_mode text := lower(coalesce(level ->> 'mode', 'rollup'));
  v_include_facets boolean := coalesce((level ->> 'include_facets')::boolean, false);
  v_compare text := upper(nullif(btrim(coalesce(compare, '')), ''));
  v_primary_measure text;
  v_time_dim text := null;
  v_part_dims text[] := array[]::text[];
  v_part_join text := '';
  v_prev_key_expr text := null;
  v_order_dir text := 'desc';
  v_top_limit int := null;
  v_sql text;
  v_kpi_sql text;
  v_rows jsonb := '[]'::jsonb;
  v_totals jsonb := '{}'::jsonb;
  v_kpi_totals jsonb := '{}'::jsonb;
  v_dim_values jsonb := null;
  v_measure_expr text;
  v_col_ident text;
  i int;
begin
  if current_user <> 'postgres' and v_role <> 'super_admin' then
    raise exception 'Forbidden: super_admin role required' using errcode = '42501';
  end if;

  -- Validate & deduplicate row_dims
  if row_dims is not null then
    foreach v_dim in array row_dims loop
      if not (v_dim = any(v_allowed_dims)) then
        raise exception 'Invalid row dimension: %', v_dim;
      end if;
      if not (v_dim = any(v_row_dims)) then
        v_row_dims := array_append(v_row_dims, v_dim);
      end if;
    end loop;
  end if;

  -- Validate & deduplicate col_dims
  if col_dims is not null then
    foreach v_dim in array col_dims loop
      if not (v_dim = any(v_allowed_dims)) then
        raise exception 'Invalid column dimension: %', v_dim;
      end if;
      if not (v_dim = any(v_col_dims)) and not (v_dim = any(v_row_dims)) then
        v_col_dims := array_append(v_col_dims, v_dim);
      end if;
    end loop;
  end if;

  v_all_dims := v_row_dims || v_col_dims;
  if coalesce(array_length(v_all_dims, 1), 0) > 5 then
    raise exception 'At most 5 total dimensions are supported per query';
  end if;

  -- Validate measures
  if measures is null or array_length(measures, 1) is null then
    v_measures := array['completed_revenue_php'];
  else
    foreach v_m in array measures loop
      if not (v_m = any(v_allowed_measures)) then
        raise exception 'Invalid measure: %', v_m;
      end if;
      if not (v_m = any(v_measures)) then
        v_measures := array_append(v_measures, v_m);
      end if;
    end loop;
  end if;
  v_primary_measure := v_measures[1];

  if v_compare is not null and v_compare not in ('MOM', 'QOQ', 'YOY') then
    raise exception 'Invalid compare mode: %', v_compare;
  end if;

  -- Build parameterized WHERE clauses from filters JSONB
  if filters is not null and jsonb_typeof(filters) = 'object' then
    if nullif(btrim(coalesce(filters ->> 'date_from', '')), '') is not null then
      v_date_from := (filters ->> 'date_from')::date;
      v_where_clauses := array_append(v_where_clauses, 'date_key >= $1');
    end if;
    if nullif(btrim(coalesce(filters ->> 'date_to', '')), '') is not null then
      v_date_to := (filters ->> 'date_to')::date;
      v_where_clauses := array_append(v_where_clauses, 'date_key <= $2');
    end if;

    for v_filter_key, v_filter_val in select key, value from jsonb_each(filters) loop
      if v_filter_key in ('date_from', 'date_to') then
        continue;
      end if;
      if not (v_filter_key = any(v_allowed_dims)) then
        raise exception 'Invalid filter dimension: %', v_filter_key;
      end if;

      if jsonb_typeof(v_filter_val) = 'array' then
        select array_agg(x) into v_filter_arr from jsonb_array_elements_text(v_filter_val) as x;
        if coalesce(array_length(v_filter_arr, 1), 0) > 0 then
          v_where_clauses := array_append(
            v_where_clauses,
            format('%I = any(%L::text[])', v_filter_key, v_filter_arr)
          );
        end if;
      elsif jsonb_typeof(v_filter_val) = 'string' and btrim(v_filter_val #>> '{}') <> '' then
        v_where_clauses := array_append(
          v_where_clauses,
          format('%I = %L', v_filter_key, v_filter_val #>> '{}')
        );
      end if;
    end loop;
  end if;

  -- Build safe measure expressions
  for i in 1..array_length(v_measures, 1) loop
    v_m := v_measures[i];
    v_measure_expr := case v_m
      when 'revenue_php' then 'coalesce(sum(revenue_php), 0)::numeric(14,2)'
      when 'completed_revenue_php' then 'coalesce(sum(completed_revenue_php), 0)::numeric(14,2)'
      when 'pipeline_revenue_php' then 'coalesce(sum(pipeline_revenue_php), 0)::numeric(14,2)'
      when 'quantity' then 'coalesce(sum(quantity), 0)::numeric(14,2)'
      when 'order_count' then '(count(distinct case when source_grain = ''line_item'' then source_order_key end) + coalesce(sum(case when source_grain = ''daily_rollup'' then order_count_weight else 0 end), 0))::bigint'
      when 'avg_order_value_php' then 'coalesce(round(coalesce(sum(completed_revenue_php), 0) / nullif(count(distinct case when source_grain = ''line_item'' and status_group = ''Completed'' then source_order_key end) + coalesce(sum(case when source_grain = ''daily_rollup'' and status_group = ''Completed'' then order_count_weight else 0 end), 0), 0), 2), 0)::numeric(14,2)'
      when 'refund_or_void_php' then 'coalesce(sum(refund_or_void_php), 0)::numeric(14,2)'
      when 'gross_margin_php' then 'sum(gross_margin_php)::numeric(14,2)'
    end;
    if i > 1 then
      v_select_measures := v_select_measures || ', ';
    end if;
    v_select_measures := v_select_measures || format('%s as %I', v_measure_expr, v_m);
  end loop;

  -- Build dimension SELECT, GROUP BY (ROLLUP / CUBE), and GROUPING() mask
  if coalesce(array_length(v_all_dims, 1), 0) > 0 then
    for i in 1..array_length(v_all_dims, 1) loop
      v_col_ident := format('%I', v_all_dims[i]);
      if i > 1 then
        v_select_dims := v_select_dims || ', ';
      end if;
      v_select_dims := v_select_dims || v_col_ident;

      if v_all_dims[i] = any(v_time_dims) and v_time_dim is null then
        v_time_dim := v_all_dims[i];
      else
        v_part_dims := array_append(v_part_dims, v_col_ident);
      end if;
    end loop;

    v_grouping_bits := format('grouping(%s)', v_select_dims);

    if v_mode = 'cube' then
      v_group_expr := format('group by cube(%s)', v_select_dims);
    elsif coalesce(array_length(v_col_dims, 1), 0) > 0 and coalesce(array_length(v_row_dims, 1), 0) > 0 then
      -- Pivot mode: detail cells + column totals + rolled-up row totals (rollup includes grand total ())
      v_group_expr := format(
        'group by grouping sets ((%s), (%s), %s)',
        v_select_dims,
        array_to_string(array(select format('%I', x) from unnest(v_col_dims) as x), ', '),
        format('rollup(%s)', array_to_string(array(select format('%I', x) from unnest(v_row_dims) as x), ', '))
      );
    else
      v_group_expr := format('group by rollup(%s)', v_select_dims);
    end if;
  end if;

  -- Materialized views stay internal/revoked (Postgres MVs do not support RLS); query the RLS-enforced cube view.
  if top_n is not null and top_n <> 0 then
    v_top_limit := abs(top_n);
    v_order_dir := case when top_n < 0 then 'asc' else 'desc' end;
  end if;

  -- Build exact calendar prior-period expression & partition join for MoM / QoQ / YoY (evaluated BEFORE top_n)
  if v_compare is not null and v_time_dim is not null then
    v_prev_key_expr := case
      when v_time_dim = 'month' and v_compare = 'MOM' then
        'to_char((to_date(a.month || ''-01'', ''YYYY-MM-DD'') - interval ''1 month'')::date, ''YYYY-MM'')'
      when v_time_dim = 'month' and v_compare = 'YOY' then
        'to_char((to_date(a.month || ''-01'', ''YYYY-MM-DD'') - interval ''1 year'')::date, ''YYYY-MM'')'
      when v_time_dim = 'quarter' and v_compare = 'QOQ' then
        'case when right(a.quarter, 1) = ''1'' then (left(a.quarter, 4)::int - 1)::text || ''-Q4'' else left(a.quarter, 4) || ''-Q'' || (right(a.quarter, 1)::int - 1)::text end'
      when v_time_dim = 'quarter' and v_compare = 'YOY' then
        '(left(a.quarter, 4)::int - 1)::text || right(a.quarter, 3)'
      when v_time_dim = 'year' and v_compare = 'YOY' then
        '(a.year::int - 1)::text'
      else null
    end;

    if coalesce(array_length(v_part_dims, 1), 0) > 0 then
      for i in 1..array_length(v_part_dims, 1) loop
        v_part_join := v_part_join || format(' and p.%s is not distinct from a.%s', v_part_dims[i], v_part_dims[i]);
      end loop;
    end if;
  end if;

  -- Assemble full analytical query with grand totals, calendar compare BEFORE top_n, % of total, and running total
  if coalesce(array_length(v_all_dims, 1), 0) = 0 then
    v_sql := format(
      $q$
      with base as (
        select %s, 0 as _gmask, true as is_grand_total, false as is_subtotal
        from %s
        where %s
      )
      select coalesce(jsonb_agg(to_jsonb(base)), '[]'::jsonb) from base
      $q$,
      v_select_measures,
      v_source_rel,
      array_to_string(v_where_clauses, ' and ')
    );
  else
    v_sql := format(
      $q$
      with agg as (
        select
          %s,
          %s,
          %s as _gmask,
          (%s = %s) as is_grand_total,
          (%s > 0 and %s < %s) as is_subtotal
        from %s
        where %s
        %s
      ),
      gt as (
        select coalesce(max(case when is_grand_total then %I end), 0) as grand_primary
        from agg
      ),
      detail_compared as (
        select
          a.*,
          %s as prev_value
        from agg a
        %s
        where not a.is_grand_total and not a.is_subtotal
      ),
      detail_ranked as (
        select
          d.*,
          row_number() over (order by d.%I %s nulls last, %s) as _rn
        from detail_compared d
      ),
      filtered as (
        select %s, %s, _gmask, is_grand_total, is_subtotal, prev_value
        from detail_ranked
        where ($3::int is null or _rn <= $3::int)
        union all
        select %s, %s, _gmask, is_grand_total, is_subtotal, null::numeric as prev_value
        from agg
        where is_grand_total or is_subtotal
      ),
      enriched as (
        select
          f.*,
          case
            when gt.grand_primary <> 0 then round((f.%I / gt.grand_primary) * 100.0, 2)
            else 0
          end as pct_of_total,
          case
            when not f.is_grand_total and not f.is_subtotal then
              sum(f.%I) over (
                partition by f.is_grand_total, f.is_subtotal
                order by %s
                rows between unbounded preceding and current row
              )
            else null
          end as running_total
        from filtered f
        cross join gt
      )
      select coalesce(
        jsonb_agg(
          to_jsonb(e) || jsonb_build_object(
            'growth_pct',
            case
              when e.prev_value is not null and e.prev_value <> 0 then
                round(((e.%I - e.prev_value) / abs(e.prev_value)) * 100.0, 2)
              else null
            end
          )
          order by e.is_grand_total asc, e._gmask asc, %s
        ),
        '[]'::jsonb
      )
      from enriched e
      $q$,
      v_select_dims,
      v_select_measures,
      v_grouping_bits,
      v_grouping_bits,
      (power(2, array_length(v_all_dims, 1))::int - 1),
      v_grouping_bits,
      v_grouping_bits,
      (power(2, array_length(v_all_dims, 1))::int - 1),
      v_source_rel,
      array_to_string(v_where_clauses, ' and '),
      v_group_expr,
      v_primary_measure,
      case
        when v_prev_key_expr is not null then format('p.%I::numeric', v_primary_measure)
        when v_compare is not null and v_time_dim is not null then
          format(
            'lag(a.%I::numeric, 1) over (%s order by a.%I asc)',
            v_primary_measure,
            case
              when coalesce(array_length(v_part_dims, 1), 0) > 0 then
                'partition by ' || array_to_string(array(select format('a.%s', x) from unnest(v_part_dims) as x), ', ')
              else ''
            end,
            v_time_dim
          )
        else 'null::numeric'
      end,
      case
        when v_prev_key_expr is not null then
          format(
            'left join agg p on not p.is_grand_total and not p.is_subtotal and p.%I = %s%s',
            v_time_dim,
            v_prev_key_expr,
            v_part_join
          )
        else ''
      end,
      v_primary_measure,
      v_order_dir,
      v_select_dims,
      v_select_dims,
      array_to_string(array(select format('%I', x) from unnest(v_measures) as x), ', '),
      v_select_dims,
      array_to_string(array(select format('%I', x) from unnest(v_measures) as x), ', '),
      v_primary_measure,
      v_primary_measure,
      case when v_time_dim is not null then format('%I asc nulls last, %s', v_time_dim, v_select_dims) else format('%I desc nulls last, %s', v_primary_measure, v_select_dims) end,
      v_primary_measure,
      case when v_time_dim is not null then format('e.%I asc nulls last', v_time_dim) else format('e.%I %s nulls last', v_primary_measure, v_order_dir) end
    );
  end if;

  execute v_sql into v_rows using v_date_from, v_date_to, v_top_limit;

  -- Extract grand total row and merge always-present headline KPIs so unchecking columns never zeroes the KPI strip
  select elem into v_totals
  from jsonb_array_elements(v_rows) as elem
  where (elem ->> 'is_grand_total')::boolean = true
  limit 1;

  v_kpi_sql := format(
    $k$
    select jsonb_build_object(
      'completed_revenue_php', coalesce(sum(completed_revenue_php), 0)::numeric(14,2),
      'revenue_php', coalesce(sum(revenue_php), 0)::numeric(14,2),
      'order_count', (count(distinct case when source_grain = 'line_item' then source_order_key end) + coalesce(sum(case when source_grain = 'daily_rollup' then order_count_weight else 0 end), 0))::bigint,
      'quantity', coalesce(sum(quantity), 0)::numeric(14,2),
      'avg_order_value_php', coalesce(round(coalesce(sum(completed_revenue_php), 0) / nullif(count(distinct case when source_grain = 'line_item' and status_group = 'Completed' then source_order_key end) + coalesce(sum(case when source_grain = 'daily_rollup' and status_group = 'Completed' then order_count_weight else 0 end), 0), 0), 2), 0)::numeric(14,2)
    )
    from public.sa_etl_sales_cube_view
    where %s
    $k$,
    array_to_string(v_where_clauses, ' and ')
  );
  execute v_kpi_sql into v_kpi_totals using v_date_from, v_date_to;
  v_totals := coalesce(v_kpi_totals, '{}'::jsonb) || coalesce(v_totals, '{}'::jsonb);

  -- Only run the 10 DISTINCT facet scans when requested (initial load or right after cube refresh)
  if v_include_facets then
    select jsonb_build_object(
      'org_name', coalesce((select jsonb_agg(distinct org_name order by org_name) from public.sa_etl_dim_org), '[]'::jsonb),
      'org_slug', coalesce((select jsonb_agg(distinct org_slug order by org_slug) from public.sa_etl_dim_org), '[]'::jsonb),
      'sector', coalesce((select jsonb_agg(distinct sector order by sector) from public.sa_etl_dim_org), '[]'::jsonb),
      'category', coalesce((select jsonb_agg(distinct category order by category) from public.sa_etl_dim_product), '[]'::jsonb),
      'channel', coalesce((select jsonb_agg(distinct channel order by channel) from public.sa_etl_dim_channel), '[]'::jsonb),
      'payment_method', coalesce((select jsonb_agg(distinct payment_method order by payment_method) from public.sa_etl_dim_channel), '[]'::jsonb),
      'status_group', coalesce((select jsonb_agg(distinct status_group order by status_group) from public.sa_etl_dim_status), '[]'::jsonb),
      'year', coalesce((select jsonb_agg(distinct year order by year) from public.sa_etl_dim_date), '[]'::jsonb),
      'min_date', (select min(date_key) from public.sa_etl_dim_date),
      'max_date', (select max(date_key) from public.sa_etl_dim_date)
    ) into v_dim_values;
  end if;

  return jsonb_build_object(
    'rows', coalesce(v_rows, '[]'::jsonb),
    'totals', coalesce(v_totals, '{}'::jsonb),
    'facets', v_dim_values,
    'meta', jsonb_build_object(
      'row_dims', to_jsonb(v_row_dims),
      'col_dims', to_jsonb(v_col_dims),
      'measures', to_jsonb(v_measures),
      'compare', v_compare,
      'mode', v_mode,
      'top_n', top_n
    )
  );
end;
$$;

revoke all on function public.replace_staging_org_sales(text, jsonb) from anon, public;
grant execute on function public.replace_staging_org_sales(text, jsonb) to authenticated;

revoke all on function public.refresh_sales_cube(jsonb, integer) from anon, public;
grant execute on function public.refresh_sales_cube(jsonb, integer) to authenticated;

revoke all on function public.olap_query(text[], text[], text[], jsonb, jsonb, int, text) from anon, public;
grant execute on function public.olap_query(text[], text[], text[], jsonb, jsonb, int, text) to authenticated;
