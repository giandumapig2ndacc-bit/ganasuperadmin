-- Postgres best practices: least-privilege grants, composite indexes, CHECK/UNIQUE constraints, and atomic org creation RPC

-- 1. Principle of least privilege: remove broad default grants from anon & authenticated
revoke all on table
  public.organizations,
  public.profiles,
  public.products,
  public.org_records,
  public.pipeline_stages,
  public.activity_logs
from anon, authenticated;

grant select, insert, update, delete on table public.organizations to authenticated;
grant select, update on table public.profiles to authenticated;
grant select, insert, update on table public.products to authenticated;
grant select, insert, update on table public.org_records to authenticated;
grant select, insert, update on table public.pipeline_stages to authenticated;
grant select, insert on table public.activity_logs to authenticated;

-- 2. Composite / sorted indexes matching real app queries
create index if not exists idx_activity_logs_created_at
  on public.activity_logs (created_at desc);

create index if not exists idx_org_records_org_sort_created
  on public.org_records (organization_id, sort_order asc, created_at desc);

create index if not exists idx_pipeline_stages_org_sort
  on public.pipeline_stages (organization_id, sort_order asc);

-- 3. Idempotent CHECK & UNIQUE constraints
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'organizations_revenue_cents_nonneg'
      and conrelid = 'public.organizations'::regclass
  ) then
    alter table public.organizations
      add constraint organizations_revenue_cents_nonneg check (revenue_cents >= 0);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'organizations_customers_count_nonneg'
      and conrelid = 'public.organizations'::regclass
  ) then
    alter table public.organizations
      add constraint organizations_customers_count_nonneg check (customers_count >= 0);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'organizations_closed_deals_count_nonneg'
      and conrelid = 'public.organizations'::regclass
  ) then
    alter table public.organizations
      add constraint organizations_closed_deals_count_nonneg check (closed_deals_count >= 0);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'organizations_slug_format'
      and conrelid = 'public.organizations'::regclass
  ) then
    alter table public.organizations
      add constraint organizations_slug_format check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$');
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'pipeline_stages_count_nonneg'
      and conrelid = 'public.pipeline_stages'::regclass
  ) then
    alter table public.pipeline_stages
      add constraint pipeline_stages_count_nonneg check (count >= 0);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'pipeline_stages_org_stage_unique'
      and conrelid = 'public.pipeline_stages'::regclass
  ) then
    alter table public.pipeline_stages
      add constraint pipeline_stages_org_stage_unique unique (organization_id, stage_name);
  end if;
end $$;

-- 4. Atomic SECURITY INVOKER RPC for creating an organization + default pipeline + activity log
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
    p_revenue_cents,
    p_customers_count,
    p_closed_deals_count,
    p_name || ' Dashboard',
    p_tagline || ' • Operational & commercial performance',
    'Recent operations',
    '["Reference","Customer","Item","Owner","Status"]'::jsonb,
    jsonb_build_array(
      jsonb_build_object('label', 'Active orders', 'value', '12', 'detail', 'Updated just now', 'icon', 'boxes'),
      jsonb_build_object('label', 'Customers', 'value', p_customers_count::text, 'detail', 'Active accounts', 'icon', 'warehouse'),
      jsonb_build_object('label', 'Closed deals', 'value', p_closed_deals_count::text, 'detail', 'This month', 'icon', 'gauge'),
      jsonb_build_object('label', 'SLA health', 'value', '99.5%', 'detail', 'All systems normal', 'icon', 'shield-check')
    ),
    jsonb_build_array(
      jsonb_build_object('title', 'Operations overview', 'body', p_name || ' workspace initialized under ' || p_admin_name || '.'),
      jsonb_build_object('title', 'Commercial summary', 'body', p_customers_count::text || ' active customers • ' || p_closed_deals_count::text || ' closed deals tracked.')
    )
  )
  returning id into v_org_id;

  insert into public.pipeline_stages (organization_id, stage_name, count, color, sort_order) values
    (v_org_id, 'Lead', 24, '#f5a524', 1),
    (v_org_id, 'Contacted', 16, '#f5a524', 2),
    (v_org_id, 'Negotiation', 9, '#f5a524', 3),
    (v_org_id, 'Closed Deal', case when p_closed_deals_count > 0 then p_closed_deals_count else 4 end, '#32d583', 4);

  insert into public.activity_logs (organization_id, message, indicator_color, time_label) values
    (v_org_id, p_name || ' onboarded by Super Admin', '#f5a524', 'Just now');

  return v_org_id;
end;
$$;

revoke execute on function public.create_organization_with_defaults(
  text, text, text, text, text, text, text, bigint, integer, integer
) from public, anon;

grant execute on function public.create_organization_with_defaults(
  text, text, text, text, text, text, text, bigint, integer, integer
) to authenticated;
