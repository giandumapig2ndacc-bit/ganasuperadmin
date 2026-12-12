# System Design — Super Admin Command Center

Multi-organization Super Admin dashboard built with Next.js 16 (App Router), Tailwind CSS v4, and Supabase (Postgres + Auth + RLS).

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```

2. Configure environment variables in `.env.local`:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://<your-project-ref>.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<your-publishable-key>

   # Server-only Toyota Dealership live KPI connection (never prefix with NEXT_PUBLIC_)
   TOYOTA_SUPABASE_URL=https://<toyota-project-ref>.supabase.co
   TOYOTA_SUPABASE_SERVICE_ROLE_KEY=<optional-service-role-key>
   # Or use publishable key + dedicated Toyota admin login:
   TOYOTA_SUPABASE_PUBLISHABLE_KEY=<toyota-publishable-key>
   TOYOTA_ADMIN_EMAIL=<toyota-admin-email>
   TOYOTA_ADMIN_PASSWORD=<toyota-admin-password>
   TOYOTA_ADMIN_URL=https://toyotaadealershipadmin.vercel.app

   # Server-only Iron Stock (Hardware) live KPI connection (never prefix with NEXT_PUBLIC_)
   HARDWARE_SUPABASE_URL=https://<hardware-project-ref>.supabase.co
   HARDWARE_SUPABASE_SERVICE_ROLE_KEY=<optional-service-role-key>
   HARDWARE_SUPABASE_PUBLISHABLE_KEY=<hardware-publishable-key>
   HARDWARE_ADMIN_EMAIL=<hardware-sync-email>
   HARDWARE_ADMIN_PASSWORD=<hardware-sync-password>
   HARDWARE_ADMIN_URL=https://aclint-hardware-system.vercel.app

   # Server-only The Hungry Moon (Food) live KPI connection (never prefix with NEXT_PUBLIC_)
   FOOD_SUPABASE_URL=https://<hungry-moon-project-ref>.supabase.co
   FOOD_SUPABASE_PUBLISHABLE_KEY=<hungry-moon-publishable-key>
   FOOD_SUPABASE_SERVICE_ROLE_KEY=<hungry-moon-service-role-key>
   FOOD_ADMIN_URL=https://hungry-moon.vercel.app/#/ops/admin
   ```

3. Apply database schema (`supabase/migrations/`) and seed demo data (`supabase/seed.sql`) in your Supabase project.

4. Start the development server:
   ```bash
   npm run dev
   ```

## Super Admin Account

Access is restricted to Super Admin credentials only:

- **Super Admin:** `giandumapig@gmail.com` (`Gian Dumapig`)
- **Initial Password (seeded):** `SuperAdmin2026!` (rotate in Supabase Authentication after first sign-in)

## Process 8.0: Sales Cube Analytics (`/olap`)

Multi-subsidiary OLAP star schema (`sa_etl_*`) and Postgres analytical RPC (`public.olap_query`) stored in the Super Admin Supabase database (`supabase/migrations/0010_olap_sales_cube.sql`):

- **Refresh the cube:** Open `/olap` and click **Refresh cube** (calls `POST /api/olap/refresh`). It extracts live sales from Toyota, Iron Stock, and The Hungry Moon in parallel (bounded by a 5s `AbortError` timeout), replaces each subsidiary's staged rows atomically via `replace_staging_org_sales()`, and runs `refresh_sales_cube()` to rebuild dimensions, `sa_etl_fact_sales`, and materialized views (`sa_etl_mv_month_org_category`, `sa_etl_mv_month_channel`). If an external database is offline, previously staged rows are retained automatically (or seeded from `subsidiary_snapshots`).
- **Add a new dimension or measure:**
  1. Add the column to `sa_etl_staging_sales` + the corresponding `sa_etl_dim_*` or `sa_etl_fact_sales` table and `sa_etl_sales_cube_view` in a new migration.
  2. Add the identifier to `v_allowed_dims` or `v_allowed_measures` (and its `CASE` expression) inside `public.olap_query(...)`.
  3. Register it in `OLAP_DIMENSIONS` or `OLAP_MEASURES` in `lib/olap-etl.ts` and populate it in the subsidiary normalizers.
