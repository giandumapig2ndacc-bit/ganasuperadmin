-- Initial schema for Super Admin Command Center

create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  tagline text not null,
  icon_key text not null default 'building' check (icon_key in ('factory', 'wrench', 'car', 'building')),
  accent_color text not null default '#f5a524',
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'INACTIVE')),
  admin_name text not null,
  admin_email text not null,
  revenue_cents bigint not null default 0,
  customers_count integer not null default 0,
  closed_deals_count integer not null default 0,
  dashboard_title text not null,
  dashboard_subtitle text not null,
  table_title text not null,
  table_columns jsonb not null default '["Reference","Customer","Item","Owner","Status"]'::jsonb,
  kpis jsonb not null default '[]'::jsonb,
  summary_panels jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null,
  role text not null default 'org_admin' check (role in ('super_admin', 'org_admin')),
  organization_id uuid references public.organizations(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_profiles_organization_id on public.profiles(organization_id);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  category text not null,
  unit_price_label text not null,
  availability text not null,
  updated_label text not null default 'Sep 21',
  created_at timestamptz not null default now()
);

create index if not exists idx_products_organization_id on public.products(organization_id);

create table if not exists public.org_records (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  reference_code text not null,
  customer_name text not null,
  item_label text not null,
  owner_or_metric text not null,
  status text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_org_records_organization_id on public.org_records(organization_id);

create table if not exists public.pipeline_stages (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  stage_name text not null,
  count integer not null default 0,
  color text not null default '#f5a524',
  sort_order integer not null default 0
);

create index if not exists idx_pipeline_stages_organization_id on public.pipeline_stages(organization_id);

create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete set null,
  message text not null,
  indicator_color text not null default '#60a5fa',
  time_label text not null default 'Just now',
  created_at timestamptz not null default now()
);

create index if not exists idx_activity_logs_organization_id on public.activity_logs(organization_id);

-- Enable Row Level Security on all public tables
alter table public.organizations enable row level security;
alter table public.profiles enable row level security;
alter table public.products enable row level security;
alter table public.org_records enable row level security;
alter table public.pipeline_stages enable row level security;
alter table public.activity_logs enable row level security;

-- Profiles policies
create policy "Users read own profile or super_admin reads all"
  on public.profiles for select
  to authenticated
  using (
    (select auth.uid()) = id
    or (select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'super_admin'
  );

create policy "Super admin updates profiles"
  on public.profiles for update
  to authenticated
  using ((select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'super_admin')
  with check ((select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'super_admin');

-- Organizations policies
create policy "Super admin or assigned org admin reads organizations"
  on public.organizations for select
  to authenticated
  using (
    (select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'super_admin'
    or exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid())
        and p.organization_id = organizations.id
    )
  );

create policy "Super admin inserts organizations"
  on public.organizations for insert
  to authenticated
  with check ((select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'super_admin');

create policy "Super admin updates organizations"
  on public.organizations for update
  to authenticated
  using ((select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'super_admin')
  with check ((select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'super_admin');

create policy "Super admin deletes organizations"
  on public.organizations for delete
  to authenticated
  using ((select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'super_admin');

-- Products policies
create policy "Read products for super_admin or assigned org"
  on public.products for select
  to authenticated
  using (
    (select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'super_admin'
    or exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid())
        and p.organization_id = products.organization_id
    )
  );

create policy "Insert products for super_admin or assigned org"
  on public.products for insert
  to authenticated
  with check (
    (select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'super_admin'
    or exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid())
        and p.organization_id = products.organization_id
    )
  );

create policy "Update products for super_admin or assigned org"
  on public.products for update
  to authenticated
  using (
    (select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'super_admin'
    or exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid())
        and p.organization_id = products.organization_id
    )
  )
  with check (
    (select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'super_admin'
    or exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid())
        and p.organization_id = products.organization_id
    )
  );

-- Org records policies
create policy "Read org_records for super_admin or assigned org"
  on public.org_records for select
  to authenticated
  using (
    (select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'super_admin'
    or exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid())
        and p.organization_id = org_records.organization_id
    )
  );

create policy "Insert org_records for super_admin or assigned org"
  on public.org_records for insert
  to authenticated
  with check (
    (select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'super_admin'
    or exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid())
        and p.organization_id = org_records.organization_id
    )
  );

create policy "Update org_records for super_admin or assigned org"
  on public.org_records for update
  to authenticated
  using (
    (select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'super_admin'
    or exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid())
        and p.organization_id = org_records.organization_id
    )
  )
  with check (
    (select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'super_admin'
    or exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid())
        and p.organization_id = org_records.organization_id
    )
  );

-- Pipeline stages policies
create policy "Read pipeline_stages for super_admin or assigned org"
  on public.pipeline_stages for select
  to authenticated
  using (
    (select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'super_admin'
    or exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid())
        and p.organization_id = pipeline_stages.organization_id
    )
  );

create policy "Insert pipeline_stages for super_admin or assigned org"
  on public.pipeline_stages for insert
  to authenticated
  with check (
    (select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'super_admin'
    or exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid())
        and p.organization_id = pipeline_stages.organization_id
    )
  );

create policy "Update pipeline_stages for super_admin or assigned org"
  on public.pipeline_stages for update
  to authenticated
  using (
    (select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'super_admin'
    or exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid())
        and p.organization_id = pipeline_stages.organization_id
    )
  )
  with check (
    (select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'super_admin'
    or exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid())
        and p.organization_id = pipeline_stages.organization_id
    )
  );

-- Activity logs policies
create policy "Read activity_logs for super_admin or assigned org"
  on public.activity_logs for select
  to authenticated
  using (
    (select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'super_admin'
    or exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid())
        and p.organization_id = activity_logs.organization_id
    )
  );

create policy "Insert activity_logs for super_admin or assigned org"
  on public.activity_logs for insert
  to authenticated
  with check (
    (select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'super_admin'
    or exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid())
        and p.organization_id = activity_logs.organization_id
    )
  );
