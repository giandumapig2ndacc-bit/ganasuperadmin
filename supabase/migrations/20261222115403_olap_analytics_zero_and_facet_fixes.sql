-- Fix Sales Analytics zero-value combinations, ghost facets, cross-tab Top-N, raw_status casing, and weekday ordering:
-- 1. Normalize raw_status to Title Case in replace_staging_org_sales() and clean existing live status/orphan dims.
-- 2. Prune unreferenced orphan rows from sa_etl_dim_* at the end of refresh_sales_cube().
-- 3. Query facets from active facts in sa_etl_sales_cube_view (scoped to active org_name/sector filters).
-- 4. Rank cross-tab Top/Lowest N by row totals so all columns populate and unranked rows are excluded.
-- 5. Order weekday rows Mon -> Sun when no Top-N limit is active.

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

  perform pg_advisory_xact_lock(hashtext('public.replace_staging_org_sales:' || p_org_slug));

  delete from public.sa_etl_staging_sales where org_slug = p_org_slug;

  if p_rows is not null and jsonb_typeof(p_rows) = 'array' and jsonb_array_length(p_rows) > 0 then
    insert into public.sa_etl_staging_sales (
      source_row_key, org_slug, org_name, sector, accent_color, source_order_key, source_grain,
      sale_date, category, sub_group, item_name, sku_or_ref, customer_name, customer_segment,
      customer_status, channel, payment_method, status_group, raw_status, revenue_php,
      completed_revenue_php, pipeline_revenue_php, quantity, order_count_weight,
      refund_or_void_php, cost_php, loaded_at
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
      initcap(coalesce(nullif(btrim(r.raw_status), ''), 'completed')),
      coalesce(r.revenue_php, 0),
      coalesce(r.completed_revenue_php, 0),
      coalesce(r.pipeline_revenue_php, 0),
      coalesce(r.quantity, 0),
      coalesce(r.order_count_weight, 0),
      coalesce(r.refund_or_void_php, 0),
      r.cost_php,
      now()
    from jsonb_to_recordset(p_rows) as r(
      source_row_key text, org_name text, sector text, accent_color text, source_order_key text,
      source_grain text, sale_date text, category text, sub_group text, item_name text,
      sku_or_ref text, customer_name text, customer_segment text, customer_status text,
      channel text, payment_method text, status_group text, raw_status text,
      revenue_php numeric, completed_revenue_php numeric, pipeline_revenue_php numeric,
      quantity numeric, order_count_weight integer, refund_or_void_php numeric, cost_php numeric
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
  select distinct s.status_group, initcap(btrim(s.raw_status))
  from public.sa_etl_staging_sales s
  on conflict (status_group, raw_status) do nothing;

  delete from public.sa_etl_fact_sales where fact_id > 0;

  insert into public.sa_etl_fact_sales (
    source_row_key, source_order_key, source_grain, date_key, org_id, product_id, customer_id,
    channel_id, status_id, revenue_php, completed_revenue_php, pipeline_revenue_php,
    quantity, order_count_weight, refund_or_void_php, gross_margin_php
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
    and st.raw_status = initcap(btrim(s.raw_status));

  get diagnostics v_fact_rows = row_count;

  -- Prune unreferenced dimension values so retired channels/payments/products never appear as 0-row filter chips.
  delete from public.sa_etl_dim_product p
  where not exists (select 1 from public.sa_etl_fact_sales f where f.product_id = p.product_id);
  delete from public.sa_etl_dim_customer c
  where not exists (select 1 from public.sa_etl_fact_sales f where f.customer_id = c.customer_id);
  delete from public.sa_etl_dim_channel ch
  where not exists (select 1 from public.sa_etl_fact_sales f where f.channel_id = ch.channel_id);
  delete from public.sa_etl_dim_status st
  where not exists (select 1 from public.sa_etl_fact_sales f where f.status_id = st.status_id);
  delete from public.sa_etl_dim_date d
  where not exists (select 1 from public.sa_etl_fact_sales f where f.date_key = d.date_key);
  delete from public.sa_etl_dim_org o
  where not exists (select 1 from public.sa_etl_fact_sales f where f.org_id = o.org_id);

  insert into public.sa_etl_refresh_runs (refreshed_at, fact_rows, subsidiary_status, duration_ms)
  values (v_refreshed_at, v_fact_rows, coalesce(p_subsidiary_status, '{}'::jsonb), greatest(0, coalesce(p_duration_ms, 0)));

  return jsonb_build_object(
    'refreshed_at', v_refreshed_at,
    'fact_rows', v_fact_rows,
    'subsidiary_status', coalesce(p_subsidiary_status, '{}'::jsonb)
  );
end;
$$;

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
  v_time_dims text[] := array['day', 'week', 'month', 'quarter', 'year'];
  v_row_dims text[] := array[]::text[];
  v_col_dims text[] := array[]::text[];
  v_all_dims text[] := array[]::text[];
  v_measures text[] := array[]::text[];
  v_dim text;
  v_m text;
  v_select_dims text := '';
  v_select_measures text := '';
  v_measures_list text := '';
  v_group_expr text := '';
  v_grouping_bits text := '0';
  v_where_clauses text[] := array['1=1'];
  v_org_facet_clauses text[] := array['1=1'];
  v_filter_key text;
  v_filter_val jsonb;
  v_filter_arr text[];
  v_filter_clause text;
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
  v_is_crosstab_top_n boolean := false;
  v_is_weekday_order boolean := false;
  v_row_dims_sql text := '';
  v_all_row_not_null text := '';
  v_all_row_is_null text := '';
  v_all_col_is_null text := '';
  v_any_col_not_null text := '';
  v_row_match_d text := '';
  v_row_match_a text := '';
  v_filtered_cte text := '';
  v_running_order text := '';
  v_final_order text := '';
  v_sql text;
  v_kpi_sql text;
  v_facet_sql text;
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
  v_measures_list := array_to_string(array(select format('%I', x) from unnest(v_measures) as x), ', ');

  if v_compare is not null and v_compare not in ('MOM', 'QOQ', 'YOY') then
    raise exception 'Invalid compare mode: %', v_compare;
  end if;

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

      v_filter_clause := null;
      if jsonb_typeof(v_filter_val) = 'array' then
        select array_agg(x) into v_filter_arr from jsonb_array_elements_text(v_filter_val) as x;
        if coalesce(array_length(v_filter_arr, 1), 0) > 0 then
          v_filter_clause := format('%I = any(%L::text[])', v_filter_key, v_filter_arr);
        end if;
      elsif jsonb_typeof(v_filter_val) = 'string' and btrim(v_filter_val #>> '{}') <> '' then
        v_filter_clause := format('%I = %L', v_filter_key, v_filter_val #>> '{}');
      end if;

      if v_filter_clause is not null then
        v_where_clauses := array_append(v_where_clauses, v_filter_clause);
        if v_filter_key in ('org_name', 'org_slug', 'sector') then
          v_org_facet_clauses := array_append(v_org_facet_clauses, v_filter_clause);
        end if;
      end if;
    end loop;
  end if;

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

  if coalesce(array_length(v_all_dims, 1), 0) > 0 then
    for i in 1..array_length(v_all_dims, 1) loop
      v_col_ident := format('%I', v_all_dims[i]);
      if i > 1 then
        v_select_dims := v_select_dims || ', ';
      end if;
      v_select_dims := v_select_dims || v_col_ident;

      if not (v_all_dims[i] = any(v_time_dims)) then
        v_part_dims := array_append(v_part_dims, v_col_ident);
      end if;
    end loop;

    foreach v_dim in array v_time_dims loop
      if v_dim = any(v_all_dims) then
        v_time_dim := v_dim;
        exit;
      end if;
    end loop;

    v_grouping_bits := format('grouping(%s)', v_select_dims);

    if v_mode = 'cube' then
      v_group_expr := format('group by cube(%s)', v_select_dims);
    elsif coalesce(array_length(v_col_dims, 1), 0) > 0 and coalesce(array_length(v_row_dims, 1), 0) > 0 then
      v_group_expr := format(
        'group by rollup(%s), grouping sets ((%s), ())',
        array_to_string(array(select format('%I', x) from unnest(v_row_dims) as x), ', '),
        array_to_string(array(select format('%I', x) from unnest(v_col_dims) as x), ', ')
      );
    else
      v_group_expr := format('group by rollup(%s)', v_select_dims);
    end if;
  end if;

  if top_n is not null and top_n <> 0 then
    v_top_limit := least(abs(top_n::bigint), 10000)::int;
    v_order_dir := case when top_n < 0 then 'asc' else 'desc' end;
  end if;

  v_is_crosstab_top_n :=
    v_top_limit is not null
    and coalesce(array_length(v_col_dims, 1), 0) > 0
    and coalesce(array_length(v_row_dims, 1), 0) > 0;
  v_is_weekday_order :=
    v_time_dim is null
    and ('weekday' = any(v_all_dims))
    and v_top_limit is null;

  if v_compare is not null and v_time_dim is not null then
    v_prev_key_expr := case
      when v_time_dim = 'day' and v_compare = 'MOM' then
        'to_char((to_date(a.day, ''YYYY-MM-DD'') - interval ''1 month'')::date, ''YYYY-MM-DD'')'
      when v_time_dim = 'day' and v_compare = 'YOY' then
        'to_char((to_date(a.day, ''YYYY-MM-DD'') - interval ''1 year'')::date, ''YYYY-MM-DD'')'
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

    if v_prev_key_expr is not null and coalesce(array_length(v_part_dims, 1), 0) > 0 then
      for i in 1..array_length(v_part_dims, 1) loop
        v_part_join := v_part_join || format(' and p.%s is not distinct from a.%s', v_part_dims[i], v_part_dims[i]);
      end loop;
    end if;
  end if;

  if coalesce(array_length(v_all_dims, 1), 0) = 0 then
    v_sql := format(
      $q$
      with base as (
        select %s, 0 as _gmask, true as is_grand_total, false as is_subtotal
        from public.sa_etl_sales_cube_view
        where %s
      )
      select coalesce(jsonb_agg(to_jsonb(base)), '[]'::jsonb) from base
      $q$,
      v_select_measures,
      array_to_string(v_where_clauses, ' and ')
    );
  else
    if v_is_crosstab_top_n then
      v_row_dims_sql := array_to_string(array(select format('%I', x) from unnest(v_row_dims) as x), ', ');
      v_all_row_not_null := array_to_string(array(select format('%I is not null', x) from unnest(v_row_dims) as x), ' and ');
      v_all_row_is_null := array_to_string(array(select format('%I is null', x) from unnest(v_row_dims) as x), ' and ');
      v_all_col_is_null := array_to_string(array(select format('%I is null', x) from unnest(v_col_dims) as x), ' and ');
      v_any_col_not_null := array_to_string(array(select format('%I is not null', x) from unnest(v_col_dims) as x), ' or ');
      v_row_match_d := array_to_string(array(select format('t.%I is not distinct from d.%I', x, x) from unnest(v_row_dims) as x), ' and ');
      v_row_match_a := array_to_string(array(select format('t.%I is not distinct from a.%I', x, x) from unnest(v_row_dims) as x), ' and ');

      v_filtered_cte := format(
        $f$
        top_row_keys as (
          select %s
          from agg
          where %s and %s
          order by %I %s nulls last, %s
          limit $3::int
        ),
        filtered as (
          select %s, %s, _gmask, is_grand_total, is_subtotal, prev_value
          from detail_compared d
          where exists (select 1 from top_row_keys t where %s)
          union all
          select %s, %s, _gmask, is_grand_total, is_subtotal, null::numeric as prev_value
          from agg a
          where a.is_grand_total
            or (%s and (%s))
            or (%s and %s and exists (select 1 from top_row_keys t where %s))
        )
        $f$,
        v_row_dims_sql,
        v_all_row_not_null,
        v_all_col_is_null,
        v_primary_measure,
        v_order_dir,
        v_row_dims_sql,
        v_select_dims,
        v_measures_list,
        v_row_match_d,
        v_select_dims,
        v_measures_list,
        v_all_row_is_null,
        v_any_col_not_null,
        v_all_row_not_null,
        v_all_col_is_null,
        v_row_match_a
      );
    else
      v_filtered_cte := format(
        $f$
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
        )
        $f$,
        v_primary_measure,
        v_order_dir,
        v_select_dims,
        v_select_dims,
        v_measures_list,
        v_select_dims,
        v_measures_list
      );
    end if;

    v_running_order := case
      when v_time_dim is not null then format('%I asc nulls last, %s', v_time_dim, v_select_dims)
      when v_is_weekday_order then format('array_position(array[''Monday'',''Tuesday'',''Wednesday'',''Thursday'',''Friday'',''Saturday'',''Sunday''], f.weekday) asc nulls last, %s', v_select_dims)
      else format('%I %s nulls last, %s', v_primary_measure, v_order_dir, v_select_dims)
    end;

    v_final_order := case
      when v_time_dim is not null then format('e.%I asc nulls last', v_time_dim)
      when v_is_weekday_order then 'array_position(array[''Monday'',''Tuesday'',''Wednesday'',''Thursday'',''Friday'',''Saturday'',''Sunday''], e.weekday) asc nulls last'
      else format('e.%I %s nulls last', v_primary_measure, v_order_dir)
    end;

    v_sql := format(
      $q$
      with agg as (
        select
          %s,
          %s,
          %s as _gmask,
          (%s = %s) as is_grand_total,
          (%s > 0 and %s < %s) as is_subtotal
        from public.sa_etl_sales_cube_view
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
      %s,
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
      array_to_string(v_where_clauses, ' and '),
      v_group_expr,
      v_primary_measure,
      case
        when v_prev_key_expr is not null then format('p.%I::numeric', v_primary_measure)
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
      v_filtered_cte,
      v_primary_measure,
      v_primary_measure,
      v_running_order,
      v_primary_measure,
      v_final_order
    );
  end if;

  execute v_sql into v_rows using v_date_from, v_date_to, v_top_limit;

  select elem into v_totals
  from jsonb_array_elements(v_rows) as elem
  where (elem ->> 'is_grand_total')::boolean = true
  limit 1;

  v_kpi_sql := format(
    $k$
    select jsonb_build_object(
      'completed_revenue_php', coalesce(sum(completed_revenue_php), 0)::numeric(14,2),
      'revenue_php', coalesce(sum(revenue_php), 0)::numeric(14,2),
      'pipeline_revenue_php', coalesce(sum(pipeline_revenue_php), 0)::numeric(14,2),
      'refund_or_void_php', coalesce(sum(refund_or_void_php), 0)::numeric(14,2),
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

  if v_include_facets then
    v_facet_sql := format(
      $fc$
      select jsonb_build_object(
        'org_name', coalesce((select jsonb_agg(distinct org_name order by org_name) from public.sa_etl_sales_cube_view), '[]'::jsonb),
        'org_slug', coalesce((select jsonb_agg(distinct org_slug order by org_slug) from public.sa_etl_sales_cube_view), '[]'::jsonb),
        'sector', coalesce((select jsonb_agg(distinct sector order by sector) from public.sa_etl_sales_cube_view), '[]'::jsonb),
        'category', coalesce((select jsonb_agg(distinct category order by category) from public.sa_etl_sales_cube_view where %s), '[]'::jsonb),
        'channel', coalesce((select jsonb_agg(distinct channel order by channel) from public.sa_etl_sales_cube_view where %s), '[]'::jsonb),
        'payment_method', coalesce((select jsonb_agg(distinct payment_method order by payment_method) from public.sa_etl_sales_cube_view where %s), '[]'::jsonb),
        'status_group', coalesce((select jsonb_agg(distinct status_group order by status_group) from public.sa_etl_sales_cube_view where %s), '[]'::jsonb),
        'year', coalesce((select jsonb_agg(distinct year order by year) from public.sa_etl_sales_cube_view where %s), '[]'::jsonb),
        'min_date', (select min(date_key) from public.sa_etl_sales_cube_view where %s),
        'max_date', (select max(date_key) from public.sa_etl_sales_cube_view where %s)
      )
      $fc$,
      array_to_string(v_org_facet_clauses, ' and '),
      array_to_string(v_org_facet_clauses, ' and '),
      array_to_string(v_org_facet_clauses, ' and '),
      array_to_string(v_org_facet_clauses, ' and '),
      array_to_string(v_org_facet_clauses, ' and '),
      array_to_string(v_org_facet_clauses, ' and '),
      array_to_string(v_org_facet_clauses, ' and ')
    );
    execute v_facet_sql into v_dim_values;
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

-- One-time cleanup on live rows: normalize existing raw_status casing & prune orphaned dimension rows
update public.sa_etl_staging_sales
set raw_status = initcap(btrim(raw_status))
where raw_status <> initcap(btrim(raw_status));

insert into public.sa_etl_dim_status (status_group, raw_status)
select distinct status_group, initcap(btrim(raw_status))
from public.sa_etl_dim_status
on conflict (status_group, raw_status) do nothing;

update public.sa_etl_fact_sales f
set status_id = canon.status_id
from public.sa_etl_dim_status old_st
join public.sa_etl_dim_status canon
  on canon.status_group = old_st.status_group
  and canon.raw_status = initcap(btrim(old_st.raw_status))
where f.status_id = old_st.status_id
  and old_st.status_id <> canon.status_id;

delete from public.sa_etl_dim_product p
where not exists (select 1 from public.sa_etl_fact_sales f where f.product_id = p.product_id);
delete from public.sa_etl_dim_customer c
where not exists (select 1 from public.sa_etl_fact_sales f where f.customer_id = c.customer_id);
delete from public.sa_etl_dim_channel ch
where not exists (select 1 from public.sa_etl_fact_sales f where f.channel_id = ch.channel_id);
delete from public.sa_etl_dim_status st
where not exists (select 1 from public.sa_etl_fact_sales f where f.status_id = st.status_id);
delete from public.sa_etl_dim_date d
where not exists (select 1 from public.sa_etl_fact_sales f where f.date_key = d.date_key);
delete from public.sa_etl_dim_org o
where not exists (select 1 from public.sa_etl_fact_sales f where f.org_id = o.org_id);
