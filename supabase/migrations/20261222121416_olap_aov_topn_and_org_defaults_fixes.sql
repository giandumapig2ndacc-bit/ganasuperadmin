-- Fix OLAP AOV/quantity on non-completed slices, Top-N orphan subtotals, week YoY compare, and create_organization_with_defaults fake numbers.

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
      when 'quantity' then 'coalesce(case when coalesce(sum(case when status_group <> ''Cancelled / Voided'' then quantity else 0 end), 0) > 0 then sum(case when status_group <> ''Cancelled / Voided'' then quantity else 0 end) else sum(quantity) end, 0)::numeric(14,2)'
      when 'order_count' then '(count(distinct case when source_grain = ''line_item'' then source_order_key end) + coalesce(sum(case when source_grain = ''daily_rollup'' then order_count_weight else 0 end), 0))::bigint'
      when 'avg_order_value_php' then 'coalesce(round(case when (count(distinct case when source_grain = ''line_item'' and status_group = ''Completed'' then source_order_key end) + coalesce(sum(case when source_grain = ''daily_rollup'' and status_group = ''Completed'' then order_count_weight else 0 end), 0)) > 0 then coalesce(sum(completed_revenue_php), 0) / nullif(count(distinct case when source_grain = ''line_item'' and status_group = ''Completed'' then source_order_key end) + coalesce(sum(case when source_grain = ''daily_rollup'' and status_group = ''Completed'' then order_count_weight else 0 end), 0), 0) else coalesce(sum(revenue_php), 0) / nullif(count(distinct case when source_grain = ''line_item'' then source_order_key end) + coalesce(sum(case when source_grain = ''daily_rollup'' then order_count_weight else 0 end), 0), 0) end, 2), 0)::numeric(14,2)'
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
      when v_time_dim = 'week' and v_compare = 'YOY' then
        '(left(a.week, 4)::int - 1)::text || right(a.week, 4)'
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
          where is_grand_total or ($3::int is null and is_subtotal)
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
      'quantity', coalesce(case when coalesce(sum(case when status_group <> 'Cancelled / Voided' then quantity else 0 end), 0) > 0 then sum(case when status_group <> 'Cancelled / Voided' then quantity else 0 end) else sum(quantity) end, 0)::numeric(14,2),
      'avg_order_value_php', coalesce(round(case when (count(distinct case when source_grain = 'line_item' and status_group = 'Completed' then source_order_key end) + coalesce(sum(case when source_grain = 'daily_rollup' and status_group = 'Completed' then order_count_weight else 0 end), 0)) > 0 then coalesce(sum(completed_revenue_php), 0) / nullif(count(distinct case when source_grain = 'line_item' and status_group = 'Completed' then source_order_key end) + coalesce(sum(case when source_grain = 'daily_rollup' and status_group = 'Completed' then order_count_weight else 0 end), 0), 0) else coalesce(sum(revenue_php), 0) / nullif(count(distinct case when source_grain = 'line_item' then source_order_key end) + coalesce(sum(case when source_grain = 'daily_rollup' then order_count_weight else 0 end), 0), 0) end, 2), 0)::numeric(14,2)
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

revoke all on function public.olap_query(text[], text[], text[], jsonb, jsonb, int, text) from anon, public;
grant execute on function public.olap_query(text[], text[], text[], jsonb, jsonb, int, text) to authenticated;

create or replace function public.create_organization_with_defaults(
  p_slug text,
  p_name text,
  p_tagline text,
  p_icon_key text,
  p_accent_color text,
  p_admin_name text,
  p_admin_email text,
  p_revenue_cents bigint,
  p_customers_count integer,
  p_closed_deals_count integer
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_org_id uuid;
  v_rev_label text := '₱' || to_char(round(greatest(0, coalesce(p_revenue_cents, 0)) / 100.0), 'FM999,999,999,990');
  v_cust integer := greatest(0, coalesce(p_customers_count, 0));
  v_deals integer := greatest(0, coalesce(p_closed_deals_count, 0));
begin
  insert into public.organizations (
    slug, name, tagline, icon_key, accent_color, status,
    admin_name, admin_email, revenue_cents, customers_count, closed_deals_count,
    dashboard_title, dashboard_subtitle, table_title, table_columns, kpis, summary_panels
  ) values (
    p_slug,
    p_name,
    p_tagline,
    p_icon_key,
    p_accent_color,
    'ACTIVE',
    p_admin_name,
    p_admin_email,
    greatest(0, coalesce(p_revenue_cents, 0)),
    v_cust,
    v_deals,
    p_name || ' Dashboard',
    p_tagline || ' • Business overview',
    'Recent records',
    '["Reference","Customer","Item","Owner","Status"]'::jsonb,
    jsonb_build_array(
      jsonb_build_object('label', 'Total revenue', 'value', v_rev_label, 'detail', v_deals::text || ' completed orders', 'icon', 'boxes'),
      jsonb_build_object('label', 'Customers', 'value', v_cust::text, 'detail', 'Active accounts', 'icon', 'warehouse'),
      jsonb_build_object('label', 'Completed orders', 'value', v_deals::text, 'detail', 'Recorded total', 'icon', 'gauge'),
      jsonb_build_object('label', 'Active records', 'value', '0', 'detail', 'No records yet', 'icon', 'shield-check')
    ),
    jsonb_build_array(
      jsonb_build_object('title', 'Operations overview', 'body', p_name || ' workspace managed by ' || p_admin_name || '.'),
      jsonb_build_object('title', 'Sales summary', 'body', v_rev_label || ' revenue • ' || v_cust::text || ' customers • ' || v_deals::text || ' completed orders.')
    )
  )
  returning id into v_org_id;

  insert into public.pipeline_stages (organization_id, stage_name, count, color, sort_order) values
    (v_org_id, 'Pending', 0, '#f5a524', 1),
    (v_org_id, 'In Progress', 0, '#60a5fa', 2),
    (v_org_id, 'Completed', v_deals, '#32d583', 3),
    (v_org_id, 'Cancelled', 0, '#91a0b7', 4);

  insert into public.activity_logs (organization_id, message, indicator_color, time_label) values
    (v_org_id, p_name || ' added by Super Admin', '#f5a524', 'Just now');

  return v_org_id;
end;
$$;

revoke execute on function public.create_organization_with_defaults(
  text, text, text, text, text, text, text, bigint, integer, integer
) from public, anon;

grant execute on function public.create_organization_with_defaults(
  text, text, text, text, text, text, text, bigint, integer, integer
) to authenticated;

-- Backfill unit quantity = 1 on Toyota cancelled single-vehicle sales so Cancelled/Voided item counts are accurate.
update public.sa_etl_staging_sales
set quantity = 1
where org_slug = 'toyota-dealership'
  and status_group = 'Cancelled / Voided'
  and quantity = 0;

update public.sa_etl_fact_sales f
set quantity = s.quantity
from public.sa_etl_staging_sales s
where f.source_row_key = s.source_row_key
  and s.org_slug = 'toyota-dealership'
  and s.status_group = 'Cancelled / Voided'
  and f.quantity = 0;
