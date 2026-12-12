-- Rebrand food-manufacturing slot to The Hungry Moon (the-hungry-moon) and remove stale local seed data

update public.organizations
set
  slug = 'the-hungry-moon',
  name = 'The Hungry Moon',
  tagline = 'Celestial Kitchen • Culinary & F&B',
  admin_name = 'Selene Arcilla',
  admin_email = 'selene@hungrymoon.ph',
  dashboard_title = 'The Hungry Moon Dashboard',
  dashboard_subtitle = 'Live sales, reservations, procurement, and operations'
where id = '11111111-1111-4111-8111-111111111101'
  or slug = 'food-manufacturing';

delete from public.products
where organization_id = '11111111-1111-4111-8111-111111111101';

delete from public.org_records
where organization_id = '11111111-1111-4111-8111-111111111101';

delete from public.pipeline_stages
where organization_id = '11111111-1111-4111-8111-111111111101';

delete from public.activity_logs
where organization_id = '11111111-1111-4111-8111-111111111101';
