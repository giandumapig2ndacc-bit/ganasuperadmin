-- Mirror live subsidiary products relationally in public.products, clean stale seed rows, and de-bloat sa_etl_dim_product.

alter table public.products
  add column if not exists source_key text,
  add column if not exists is_live boolean not null default false,
  add column if not exists sku_or_ref text,
  add column if not exists unit_price_php numeric(14, 2),
  add column if not exists stock_quantity integer,
  add column if not exists synced_at timestamptz;

create unique index if not exists products_org_source_key_uidx
  on public.products (organization_id, source_key)
  where source_key is not null;

create index if not exists products_org_is_live_idx
  on public.products (organization_id, is_live);

drop policy if exists "Super admin deletes products" on public.products;
create policy "Super admin deletes products"
  on public.products for delete
  using ((((select auth.jwt()) -> 'app_metadata') ->> 'role') = 'super_admin');

create or replace function public.sync_org_products(
  p_org_slug text,
  p_products jsonb
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_org_id uuid;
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

  create temp table if not exists _incoming_org_products (
    source_key text primary key,
    name text not null,
    category text not null,
    unit_price_label text not null,
    availability text not null,
    updated_label text not null,
    sku_or_ref text,
    unit_price_php numeric(14, 2),
    stock_quantity integer,
    created_at timestamptz not null
  ) on commit drop;

  truncate table _incoming_org_products;

  insert into _incoming_org_products (
    source_key,
    name,
    category,
    unit_price_label,
    availability,
    updated_label,
    sku_or_ref,
    unit_price_php,
    stock_quantity,
    created_at
  )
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
        when nullif(trim(elem->>'created_at'), '') is not null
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
  order by clean_key;

  select count(*) into v_incoming_count from _incoming_org_products;
  if v_incoming_count = 0 then
    return 0;
  end if;

  -- IS DISTINCT FROM avoids touching unchanged rows (0 extra WAL writes and 0 spurious Realtime refreshes).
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
  from _incoming_org_products i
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
    and (
      p.source_key is null
      or not exists (
        select 1 from _incoming_org_products i where i.source_key = p.source_key
      )
    );

  return v_incoming_count;
end;
$$;

revoke all on function public.sync_org_products(text, jsonb) from public, anon;
grant execute on function public.sync_org_products(text, jsonb) to authenticated;

-- 1. Remove stale demo seed rows for the three live-connected businesses.
delete from public.products p
using public.organizations o
where p.organization_id = o.id
  and o.slug in ('the-hungry-moon', 'hardware-services', 'toyota-dealership')
  and p.source_key is null;

delete from public.org_records r
using public.organizations o
where r.organization_id = o.id
  and o.slug in ('the-hungry-moon', 'hardware-services', 'toyota-dealership');

delete from public.pipeline_stages s
using public.organizations o
where s.organization_id = o.id
  and o.slug in ('the-hungry-moon', 'hardware-services', 'toyota-dealership');

-- 2. Backfill real subsidiary products immediately from subsidiary_snapshots.
with snap_products as (
  select distinct on (o.id, clean_key)
    o.id as organization_id,
    o.slug as org_slug,
    clean_key as source_key,
    coalesce(nullif(trim(elem->>'name'), ''), 'Unnamed item') as name,
    coalesce(nullif(trim(elem->>'category'), ''), 'General') as category,
    coalesce(nullif(trim(elem->>'unit_price_label'), ''), 'Price TBD') as unit_price_label,
    coalesce(nullif(trim(elem->>'availability'), ''), 'Available') as availability,
    coalesce(nullif(trim(elem->>'updated_label'), ''), 'Live') as updated_label,
    case
      when nullif(trim(elem->>'sku_or_ref'), '') is not null then nullif(trim(elem->>'sku_or_ref'), '')
      when o.slug = 'the-hungry-moon' and clean_key like 'food-prod-%'
        then nullif(substring(clean_key from '^food-prod-(.+)$'), '')
      else null
    end as sku_or_ref,
    case
      when nullif(trim(elem->>'unit_price_php'), '') ~ '^-?[0-9]+(\.[0-9]+)?$'
        then round((elem->>'unit_price_php')::numeric, 2)
      when substring(coalesce(elem->>'unit_price_label', '') from '₱\s*([0-9,]+(?:\.[0-9]+)?)') is not null
        then round(replace(substring(elem->>'unit_price_label' from '₱\s*([0-9,]+(?:\.[0-9]+)?)'), ',', '')::numeric, 2)
      else null
    end as unit_price_php,
    case
      when nullif(trim(elem->>'stock_quantity'), '') ~ '^-?[0-9]+$'
        then (elem->>'stock_quantity')::integer
      when lower(coalesce(elem->>'availability', '')) like 'out of stock%'
        then 0
      when substring(trim(coalesce(elem->>'availability', '')) from '^([0-9,]+)') is not null
        then replace(substring(trim(elem->>'availability') from '^([0-9,]+)'), ',', '')::integer
      else null
    end as stock_quantity,
    coalesce(s.fetched_at, now()) as synced_at,
    coalesce(
      case
        when nullif(trim(elem->>'created_at'), '') is not null
          then (elem->>'created_at')::timestamptz
        else null
      end,
      s.fetched_at,
      now()
    ) as created_at
  from public.subsidiary_snapshots s
  join public.organizations o on o.slug = s.slug
  cross join lateral jsonb_array_elements(coalesce(s.snapshot->'products', '[]'::jsonb)) as elem
  cross join lateral (
    select nullif(trim(coalesce(elem->>'source_key', elem->>'id')), '') as clean_key
  ) k
  where clean_key is not null
  order by o.id, clean_key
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
  organization_id,
  source_key,
  name,
  category,
  unit_price_label,
  availability,
  updated_label,
  true,
  sku_or_ref,
  unit_price_php,
  stock_quantity,
  synced_at,
  created_at
from snap_products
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
  synced_at = excluded.synced_at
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

-- 3. De-bloat sa_etl_dim_product by stripping per-order / per-date values from sku_or_ref and relinking facts.
update public.sa_etl_staging_sales
set sku_or_ref = case
  when org_slug = 'toyota-dealership' and sku_or_ref ~* '^SO-[0-9]+' then '—'
  when org_slug = 'the-hungry-moon' and source_grain = 'daily_rollup'
    then coalesce(nullif(trim(category), ''), 'DAILY-SUMMARY')
  when org_slug = 'the-hungry-moon' and sku_or_ref = source_order_key
    then coalesce(nullif(trim(item_name), ''), 'POS-ORDER')
  when org_slug = 'hardware-services' and sku_or_ref = source_order_key
    then 'HARDWARE-ORDER'
  else sku_or_ref
end
where (org_slug = 'toyota-dealership' and sku_or_ref ~* '^SO-[0-9]+')
   or (org_slug = 'the-hungry-moon' and source_grain = 'daily_rollup' and sku_or_ref <> coalesce(nullif(trim(category), ''), 'DAILY-SUMMARY'))
   or (org_slug = 'the-hungry-moon' and sku_or_ref = source_order_key)
   or (org_slug = 'hardware-services' and sku_or_ref = source_order_key);

insert into public.sa_etl_dim_product (org_slug, category, sub_group, item_name, sku_or_ref)
select distinct s.org_slug, s.category, s.sub_group, s.item_name, s.sku_or_ref
from public.sa_etl_staging_sales s
on conflict (org_slug, category, sub_group, item_name, sku_or_ref) do nothing;

update public.sa_etl_fact_sales f
set product_id = p.product_id
from public.sa_etl_staging_sales s
join public.sa_etl_dim_product p
  on p.org_slug = s.org_slug
 and p.category = s.category
 and p.sub_group = s.sub_group
 and p.item_name = s.item_name
 and p.sku_or_ref = s.sku_or_ref
where f.source_row_key = s.source_row_key
  and f.product_id <> p.product_id;

delete from public.sa_etl_dim_product p
where not exists (
  select 1 from public.sa_etl_fact_sales f where f.product_id = p.product_id
);
