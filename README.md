# System Design — Super Admin Command Center

Multi-organization Super Admin dashboard built with Next.js 16 (App Router), Tailwind CSS v4, and Supabase (Postgres + Auth + RLS).

## Local Setup

1. Install dependencies:
   ```bash
   cd superadmin
   npm install
   ```

2. Configure environment variables in `.env.local`:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://<your-project-ref>.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<your-publishable-key>
   # Optional: enable quick-fill demo account buttons locally only
   NEXT_PUBLIC_ENABLE_DEMO_LOGIN=true
   NEXT_PUBLIC_DEMO_PASSWORD=SuperAdmin123!

   # Server-only Toyota Dealership live KPI connection (never prefix with NEXT_PUBLIC_)
   TOYOTA_SUPABASE_URL=https://<toyota-project-ref>.supabase.co
   TOYOTA_SUPABASE_SERVICE_ROLE_KEY=<optional-service-role-key>
   # Or use publishable key + dedicated Toyota admin login:
   TOYOTA_SUPABASE_PUBLISHABLE_KEY=<toyota-publishable-key>
   TOYOTA_ADMIN_EMAIL=<toyota-admin-email>
   TOYOTA_ADMIN_PASSWORD=<toyota-admin-password>
   TOYOTA_ADMIN_URL=https://toyotaadealershipadmin.vercel.app
   ```

3. Apply database schema (`supabase/migrations/`) and seed demo data (`supabase/seed.sql`) in your Supabase project.

4. Start the development server:
   ```bash
   npm run dev
   ```

## Seeded Demo Accounts

Password for all seeded demo accounts: `SuperAdmin123!`

- **Super Admin:** `alex@systemdesign.io`
- **Food Manufacturing Admin:** `maya@foodmfg.com`
- **Hardware Services Admin:** `daniel@hardwaresvc.com`
- **Toyota Dealership Admin:** `priya@toyotadealer.com`
