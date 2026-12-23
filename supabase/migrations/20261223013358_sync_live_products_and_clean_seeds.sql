-- 1. Extend public.products to store synced relational catalog rows from live subsidiaries.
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

-- 2. Atomic per-organization product mirror RPC (upserts live items and prunes removed live items).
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
  v_count integer := 0;
begin
  if coalesce((((select auth.jwt()) -> 'app_metadata') ->> 'role'), '') <> 'super_admin' then
    raise exception 'Forbidden: Super Admin access required.' using errcode = '42501';
  end if;

  if p_products is null or jsonb_typeof(p_products) <> 'array' or jsonb_array_length(p_products) = 0 then
    return 0;
  end if;

  select id into v_org_id
  from public.organizations
  where slug = p_org_slug;

  if v_org_id is null then
    return 0;
  end if;

  with incoming as (
    select distinct on (source_key)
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
    from (
      select
        nullif(btrim(elem->>'source_key'), '') as source_key,
        coalesce(nullif(btrim(elem->>'name'), ''), 'Unnamed item') as name,
        coalesce(nullif(btrim(elem->>'category'), ''), 'General') as category,
        coalesce(nullif(btrim(elem->>'unit_price_label'), ''), 'Price TBD') as unit_price_label,
        coalesce(nullif(btrim(elem->>'availability'), ''), 'Available') as availability,
        coalesce(nullif(btrim(elem->>'updated_label'), ''), 'Recently') as updated_label,
        nullif(btrim(elem->>'sku_or_ref'), '') as sku_or_ref,
        case
          when jsonb_typeof(elem->'unit_price_php') = 'number' then (elem->>'unit_price_php')::numeric(14, 2)
          else null
        end as unit_price_php,
        case
          when jsonb_typeof(elem->'stock_quantity') = 'number' then round((elem->>'stock_quantity')::numeric)::integer
          else null
        end as stock_quantity,
        coalesce(nullif(elem->>'created_at', '')::timestamptz, now()) as created_at
      from jsonb_array_elements(p_products) as elem
    ) parsed
    where source_key is not null
    order by source_key
  ),
  upserted as (
    insert into public.products (
      organization_id,
      source_key,
      is_live,
      name,
      category,
      unit_price_label,
      availability,
      updated_label,
      sku_or_ref,
      unit_price_php,
      stock_quantity,
      created_at,
      synced_at
    )
    select
      v_org_id,
      i.source_key,
      true,
      i.name,
      i.category,
      i.unit_price_label,
      i.availability,
      i.updated_label,
      i.sku_or_ref,
      i.unit_price_php,
      i.stock_quantity,
      i.created_at,
      now()
    from incoming i
    on conflict (organization_id, source_key) where source_key is not null
    do update set
      is_live = true,
      name = excluded.name,
      category = excluded.category,
      unit_price_label = excluded.unit_price_label,
      availability = excluded.availability,
      updated_label = excluded.updated_label,
      sku_or_ref = excluded.sku_or_ref,
      unit_price_php = excluded.unit_price_php,
      stock_quantity = excluded.stock_quantity,
      synced_at = now()
    returning source_key
  )
  select count(*) into v_count from upserted;

  if v_count > 0 then
    delete from public.products p
    where p.organization_id = v_org_id
      and p.is_live = true
      and (
        p.source_key is null
        or not exists (
          select 1
          from jsonb_array_elements(p_products) as elem
          where nullif(btrim(elem->>'source_key'), '') = p.source_key
        )
      );
  end if;

  return v_count;
end;
$$;

revoke all on function public.sync_org_products(text, jsonb) from public;
revoke all on function public.sync_org_products(text, jsonb) from anon;
grant execute on function public.sync_org_products(text, jsonb) to authenticated;

-- 3. Remove obsolete demo seed rows for the 3 live-connected subsidiaries.
delete from public.products p
using public.organizations o
where p.organization_id = o.id
  and o.slug in ('the-hungry-moon', 'hardware-services', 'toyota-dealership')
  and p.is_live = false;

delete from public.org_records r
using public.organizations o
where r.organization_id = o.id
  and o.slug in ('the-hungry-moon', 'hardware-services', 'toyota-dealership');

delete from public.pipeline_stages s
using public.organizations o
where s.organization_id = o.id
  and o.slug in ('the-hungry-moon', 'hardware-services', 'toyota-dealership');

-- 4. Backfill real subsidiary products immediately from public.subsidiary_snapshots.
with snap_items as (
  select distinct on (o.id, source_key)
    o.id as organization_id,
    source_key,
    coalesce(nullif(btrim(elem->>'name'), ''), 'Unnamed item') as name,
    coalesce(nullif(btrim(elem->>'category'), ''), 'General') as category,
    coalesce(nullif(btrim(elem->>'unit_price_label'), ''), 'Price TBD') as unit_price_label,
    coalesce(nullif(btrim(elem->>'availability'), ''), 'Available') as availability,
    coalesce(nullif(btrim(elem->>'updated_label'), ''), 'Recently') as updated_label,
    nullif(btrim(elem->>'sku_or_ref'), '') as sku_or_ref,
    (regexp_match(
      replace(split_part(coalesce(elem->>'unit_price_label', ''), '/', 1), ',', ''),
      '([0-9]+(?:\.[0-9]+)?)'
    ))[1]::numeric(14, 2) as unit_price_php,
    case
      when s.slug = 'the-hungry-moon' then null
      when lower(coalesce(elem->>'availability', '')) like '%out of stock%' then 0
      else nullif(
        replace((regexp_match(coalesce(elem->>'availability', ''), '^([0-9,]+)\s'))[1], ',', ''),
        ''
      )::integer
    end as stock_quantity,
    coalesce(nullif(elem->>'created_at', '')::timestamptz, s.fetched_at, now()) as created_at,
    coalesce(s.fetched_at, now()) as synced_at
  from public.subsidiary_snapshots s
  join public.organizations o on o.slug = s.slug
  cross join lateral jsonb_array_elements(coalesce(s.snapshot->'products', '[]'::jsonb)) as elem
  cross join lateral (
    select coalesce(nullif(btrim(elem->>'source_key'), ''), nullif(btrim(elem->>'id'), '')) as source_key
  ) k
  where k.source_key is not null
  order by o.id, source_key
)
insert into public.products (
  organization_id,
  source_key,
  is_live,
  name,
  category,
  unit_price_label,
  availability,
  updated_label,
  sku_or_ref,
  unit_price_php,
  stock_quantity,
  created_at,
  synced_at
)
select
  organization_id,
  source_key,
  true,
  name,
  category,
  unit_price_label,
  availability,
  updated_label,
  sku_or_ref,
  unit_price_php,
  stock_quantity,
  created_at,
  synced_at
from snap_items
on conflict (organization_id, source_key) where source_key is not null
do update set
  is_live = true,
  name = excluded.name,
  category = excluded.category,
  unit_price_label = excluded.unit_price_label,
  availability = excluded.availability,
  updated_label = excluded.updated_label,
  sku_or_ref = coalesce(excluded.sku_or_ref, public.products.sku_or_ref),
  unit_price_php = excluded.unit_price_php,
  stock_quantity = excluded.stock_quantity,
  synced_at = excluded.synced_at;

-- 5. De-bloat sa_etl_dim_product by removing per-order and per-date keys from sku_or_ref.
update public.sa_etl_staging_sales
set sku_or_ref = case
  when org_slug = 'toyota-dealership' and sku_or_ref ~ '^SO-' then '—'
  when org_slug = 'the-hungry-moon' and source_grain = 'daily_rollup' then
    case when item_name = 'Daily Culinary Summary' then 'DAILY-SUMMARY' else category end
  when org_slug = 'the-hungry-moon' and source_grain = 'line_item' then
    case when sub_group = 'POS Order' then 'POS-ORDER' else item_name end
  when org_slug = 'hardware-services' and sub_group = 'General' then 'HARDWARE-ORDER'
  else sku_or_ref
end
where (org_slug = 'toyota-dealership' and sku_or_ref ~ '^SO-')
   or (org_slug = 'the-hungry-moon')
   or (org_slug = 'hardware-services' and sub_group = 'General');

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
