-- Persisted snapshot cache for instant (<300ms) subsidiary rendering on cold starts & slow external DBs

create table if not exists public.subsidiary_snapshots (
  slug text primary key,
  admin_url text not null,
  snapshot jsonb not null,
  fetched_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.subsidiary_snapshots enable row level security;

revoke all on table public.subsidiary_snapshots from anon, authenticated;
grant select, insert, update on table public.subsidiary_snapshots to authenticated;

drop policy if exists "Super admin reads subsidiary_snapshots" on public.subsidiary_snapshots;
drop policy if exists "Super admin inserts subsidiary_snapshots" on public.subsidiary_snapshots;
drop policy if exists "Super admin updates subsidiary_snapshots" on public.subsidiary_snapshots;

create policy "Super admin reads subsidiary_snapshots"
  on public.subsidiary_snapshots for select
  to authenticated
  using ((select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'super_admin');

create policy "Super admin inserts subsidiary_snapshots"
  on public.subsidiary_snapshots for insert
  to authenticated
  with check ((select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'super_admin');

create policy "Super admin updates subsidiary_snapshots"
  on public.subsidiary_snapshots for update
  to authenticated
  using ((select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'super_admin')
  with check ((select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'super_admin');
