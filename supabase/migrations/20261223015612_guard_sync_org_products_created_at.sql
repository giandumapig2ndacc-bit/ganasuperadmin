-- Guard created_at cast in sync_org_products() so a single malformed timestamp string falls back to now() instead of aborting the org sync.
create or replace function public.sync_org_products(
  p_org_slug text,
  p_products jsonb
)
returns integer
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_org_id uuid;
  v_incoming_keys text[];
  v_incoming_count integer := 0;
begin
  if coalesce(((select auth.jwt()) -> 'app_metadata') ->> 'role', '') <> 'super_admin' then
    raise exception 'Forbidden: Super Admin access required' using errcode = '42501';
  end if;

  select id into v_org_id
  from public.organizations
  where slug = p_org_slug;

  if v_org_id is null then
    return 0;
  end if;

  if p_products is null
     or jsonb_typeof(p_products) <> 'array'
     or jsonb_array_length(p_products) = 0 then
    return 0;
  end if;

  select array_agg(distinct clean_key)
  into v_incoming_keys
  from jsonb_array_elements(p_products) as elem
  cross join lateral (
    select nullif(trim(coalesce(elem->>'source_key', elem->>'id')), '') as clean_key
  ) k
  where clean_key is not null;

  v_incoming_count := coalesce(array_length(v_incoming_keys, 1), 0);
  if v_incoming_count = 0 then
    return 0;
  end if;

  -- IS DISTINCT FROM avoids touching unchanged rows (0 extra WAL writes and 0 spurious Realtime refreshes).
  with incoming as (
    select distinct on (clean_key)
      clean_key as source_key,
      coalesce(nullif(trim(elem->>'name'), ''), 'Unnamed item') as name,
      coalesce(nullif(trim(elem->>'category'), ''), 'General') as category,
      coalesce(nullif(trim(elem->>'unit_price_label'), ''), 'Price TBD') as unit_price_label,
      coalesce(nullif(trim(elem->>'availability'), ''), 'Available') as availability,
      coalesce(nullif(trim(elem->>'updated_label'), ''), 'Live') as updated_label,
      nullif(trim(elem->>'sku_or_ref'), '') as sku_or_ref,
      case
        when nullif(trim(elem->>'unit_price_php'), '') ~ '^-?[0-9]+(\.[0-9]+)?$'
          then round((elem->>'unit_price_php')::numeric, 2)
        else null
      end as unit_price_php,
      case
        when nullif(trim(elem->>'stock_quantity'), '') ~ '^-?[0-9]+$'
          then (elem->>'stock_quantity')::integer
        else null
      end as stock_quantity,
      coalesce(
        case
          when nullif(trim(elem->>'created_at'), '') ~ '^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:?\d{2})?)?$'
            then (elem->>'created_at')::timestamptz
          else null
        end,
        now()
      ) as created_at
    from jsonb_array_elements(p_products) as elem
    cross join lateral (
      select nullif(trim(coalesce(elem->>'source_key', elem->>'id')), '') as clean_key
    ) k
    where clean_key is not null
    order by clean_key
  )
  insert into public.products (
    organization_id,
    source_key,
    name,
    category,
    unit_price_label,
    availability,
    updated_label,
    is_live,
    sku_or_ref,
    unit_price_php,
    stock_quantity,
    synced_at,
    created_at
  )
  select
    v_org_id,
    i.source_key,
    i.name,
    i.category,
    i.unit_price_label,
    i.availability,
    i.updated_label,
    true,
    i.sku_or_ref,
    i.unit_price_php,
    i.stock_quantity,
    now(),
    i.created_at
  from incoming i
  on conflict (organization_id, source_key) where source_key is not null
  do update set
    name = excluded.name,
    category = excluded.category,
    unit_price_label = excluded.unit_price_label,
    availability = excluded.availability,
    updated_label = excluded.updated_label,
    is_live = true,
    sku_or_ref = excluded.sku_or_ref,
    unit_price_php = excluded.unit_price_php,
    stock_quantity = excluded.stock_quantity,
    synced_at = now()
  where (
    public.products.name,
    public.products.category,
    public.products.unit_price_label,
    public.products.availability,
    public.products.updated_label,
    public.products.is_live,
    public.products.sku_or_ref,
    public.products.unit_price_php,
    public.products.stock_quantity
  ) is distinct from (
    excluded.name,
    excluded.category,
    excluded.unit_price_label,
    excluded.availability,
    excluded.updated_label,
    true,
    excluded.sku_or_ref,
    excluded.unit_price_php,
    excluded.stock_quantity
  );

  delete from public.products p
  where p.organization_id = v_org_id
    and p.is_live = true
    and (p.source_key is null or not (p.source_key = any(v_incoming_keys)));

  return v_incoming_count;
end;
$$;

revoke all on function public.sync_org_products(text, jsonb) from public, anon;
grant execute on function public.sync_org_products(text, jsonb) to authenticated;
