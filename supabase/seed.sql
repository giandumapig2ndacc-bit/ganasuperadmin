-- Seed organizations, products, records, pipeline stages, activity logs, and demo auth users

do $$
declare
  v_food_id uuid := '11111111-1111-4111-8111-111111111101';
  v_hw_id   uuid := '11111111-1111-4111-8111-111111111102';
  v_toy_id  uuid := '11111111-1111-4111-8111-111111111103';

  v_alex_id   uuid := '22222222-2222-4222-8222-222222222201';
  v_maya_id   uuid := '22222222-2222-4222-8222-222222222202';
  v_daniel_id uuid := '22222222-2222-4222-8222-222222222203';
  v_priya_id  uuid := '22222222-2222-4222-8222-222222222204';
  v_pw text := extensions.crypt('SuperAdmin123!', extensions.gen_salt('bf'));
begin
  -- Organizations
  insert into public.organizations (
    id, slug, name, tagline, icon_key, accent_color, status,
    admin_name, admin_email, revenue_cents, customers_count, closed_deals_count,
    dashboard_title, dashboard_subtitle, table_title, table_columns, kpis, summary_panels, created_at
  ) values
  (
    v_food_id, 'food-manufacturing', 'Food Manufacturing', 'Industrial food production',
    'factory', '#f97316', 'ACTIVE', 'Maya Chen', 'maya@foodmfg.com',
    124000000, 128, 42,
    'Food Manufacturing Dashboard', 'Production, inventory, quality, and commercial performance',
    'Customer orders',
    '["Order","Customer","Product","Quantity","Status"]'::jsonb,
    '[
      {"label":"Production batches","value":"24 active","detail":"6 completed today","icon":"boxes"},
      {"label":"Raw material stock","value":"82%","detail":"4 items below par","icon":"warehouse"},
      {"label":"Output / yield","value":"96.4%","detail":"↑ 1.8% this week","icon":"gauge"},
      {"label":"Quality control","value":"98.7%","detail":"2 holds pending","icon":"shield-check"}
    ]'::jsonb,
    '[
      {"title":"Output & yield","body":"18,420 units produced • 96.4% yield • Line 3 is leading throughput."},
      {"title":"Quality control","body":"98.7% pass rate • 2 batches on hold • Next audit Friday."}
    ]'::jsonb,
    now() - interval '3 days'
  ),
  (
    v_hw_id, 'hardware-services', 'Hardware Services', 'Field & repair services',
    'wrench', '#60a5fa', 'ACTIVE', 'Daniel Ortiz', 'daniel@hardwaresvc.com',
    86400000, 96, 31,
    'Hardware Services Dashboard', 'Service operations, workforce, inventory, and billing',
    'Invoices & service tickets',
    '["Ticket","Customer","Service","Technician","Status"]'::jsonb,
    '[
      {"label":"Service tickets","value":"38 open","detail":"9 high priority","icon":"boxes"},
      {"label":"Jobs in progress","value":"16","detail":"7 due today","icon":"warehouse"},
      {"label":"Technicians","value":"24 active","detail":"86% utilization","icon":"gauge"},
      {"label":"Parts inventory","value":"91%","detail":"12 low-stock items","icon":"shield-check"}
    ]'::jsonb,
    '[
      {"title":"Parts inventory","body":"1,842 stocked parts • 12 low-stock alerts • $42.8K inventory value."},
      {"title":"Invoices","body":"$128K issued • $94K collected • 8 invoices due this week."}
    ]'::jsonb,
    now() - interval '2 days'
  ),
  (
    v_toy_id, 'toyota-dealership', 'Toyota Dealership', 'Automotive retail',
    'car', '#f5a524', 'ACTIVE', 'Priya Shah', 'priya@toyotadealer.com',
    172000000, 214, 67,
    'Toyota Dealership Dashboard', 'Vehicle sales, lead conversion, inventory, and service',
    'Sales & service appointments',
    '["Reference","Customer","Vehicle / service","Owner","Status"]'::jsonb,
    '[
      {"label":"Vehicle inventory","value":"124","detail":"18 arriving soon","icon":"boxes"},
      {"label":"Customers","value":"86 active","detail":"14 new today","icon":"warehouse"},
      {"label":"Test drives","value":"28","detail":"11 scheduled","icon":"gauge"},
      {"label":"Closed deals","value":"19","detail":"$684K this month","icon":"shield-check"}
    ]'::jsonb,
    '[
      {"title":"Sales this month","body":"19 vehicles sold • $684K gross sales • 7.2 day average close time."},
      {"title":"Service appointments","body":"32 scheduled this week • 84% bay utilization • 4 waiting approvals."}
    ]'::jsonb,
    now() - interval '1 day'
  )
  on conflict (slug) do nothing;

  -- Products (8 records matching Figma Consolidated Products)
  if not exists (select 1 from public.products) then
    insert into public.products (organization_id, name, category, unit_price_label, availability, updated_label, created_at) values
      (v_food_id, 'Premium Flour Blend', 'Raw product', '$42.00 / bag', 'In stock', 'Sep 21', now() - interval '8 hours'),
      (v_food_id, 'Private Label Production', 'Manufacturing service', 'From $8,500', 'Available', 'Sep 20', now() - interval '7 hours'),
      (v_hw_id, 'Preventive Maintenance', 'Service plan', '$249 / visit', 'Available', 'Sep 21', now() - interval '6 hours'),
      (v_hw_id, 'Hydraulic Pump Repair', 'Repair service', 'From $680', '3-day lead', 'Sep 19', now() - interval '5 hours'),
      (v_toy_id, 'Toyota Camry Hybrid', 'Vehicle', '$32,400', '12 units', 'Sep 21', now() - interval '4 hours'),
      (v_toy_id, 'Toyota RAV4', 'Vehicle', '$35,900', '8 units', 'Sep 21', now() - interval '3 hours'),
      (v_toy_id, 'Fleet Service Package', 'Service plan', '$1,240 / yr', 'Available', 'Sep 18', now() - interval '2 hours'),
      (v_hw_id, 'Industrial Parts Kit', 'Parts', '$390', 'Low stock', 'Sep 20', now() - interval '1 hour');
  end if;

  -- Operational records
  if not exists (select 1 from public.org_records) then
    insert into public.org_records (organization_id, reference_code, customer_name, item_label, owner_or_metric, status, sort_order) values
      (v_food_id, 'FM-1048', 'Northstar Foods', 'Premium Flour Blend', '480 bags', 'In production', 1),
      (v_food_id, 'FM-1047', 'Cedar Markets', 'Private Label Run', '12,000 units', 'Quality check', 2),
      (v_food_id, 'FM-1046', 'Harvest Co.', 'Protein Mix', '320 bags', 'Ready', 3),
      (v_hw_id, 'HS-1172', 'Atlas Facilities', 'Hydraulic repair', 'M. Brooks', 'In progress', 1),
      (v_hw_id, 'HS-1171', 'Evergreen Co.', 'Preventive maintenance', 'J. Patel', 'Scheduled', 2),
      (v_hw_id, 'HS-1169', 'Metro Works', 'Parts replacement', 'S. Kim', 'Invoice sent', 3),
      (v_toy_id, 'TD-2048', 'Jordan Lee', '2026 RAV4 Hybrid', 'A. Rivera', 'Closed deal', 1),
      (v_toy_id, 'TD-2047', 'Sam Wilson', '2026 Camry', 'K. Adams', 'Test drive', 2),
      (v_toy_id, 'SA-882', 'Nina Patel', '30K mile service', 'L. Chen', 'Tomorrow 9:30', 3);
  end if;

  -- Pipeline stages
  if not exists (select 1 from public.pipeline_stages) then
    insert into public.pipeline_stages (organization_id, stage_name, count, color, sort_order) values
      (v_food_id, 'Lead', 64, '#f5a524', 1),
      (v_food_id, 'Contacted', 48, '#f5a524', 2),
      (v_food_id, 'Negotiation', 27, '#f5a524', 3),
      (v_food_id, 'Closed Deal', 14, '#32d583', 4),
      (v_hw_id, 'Lead', 64, '#f5a524', 1),
      (v_hw_id, 'Contacted', 48, '#f5a524', 2),
      (v_hw_id, 'Negotiation', 27, '#f5a524', 3),
      (v_hw_id, 'Closed Deal', 14, '#32d583', 4),
      (v_toy_id, 'Lead', 86, '#f5a524', 1),
      (v_toy_id, 'Contacted', 48, '#f5a524', 2),
      (v_toy_id, 'Negotiation', 27, '#f5a524', 3),
      (v_toy_id, 'Closed Deal', 19, '#32d583', 4);
  end if;

  -- Activity logs
  if not exists (select 1 from public.activity_logs) then
    insert into public.activity_logs (organization_id, message, indicator_color, time_label, created_at) values
      (v_toy_id, 'Toyota Dealership closed deal #TD-2048 • $48,500', '#f5a524', '12m', now() - interval '12 minutes'),
      (v_food_id, 'Food Manufacturing completed batch FM-882', '#60a5fa', '28m', now() - interval '28 minutes'),
      (v_hw_id, 'Hardware Services assigned ticket HS-1172', '#60a5fa', '1h', now() - interval '1 hour'),
      (v_toy_id, 'Toyota Dealership added 12 vehicles to inventory', '#60a5fa', '2h', now() - interval '2 hours');
  end if;

  -- Demo Auth Users (password: SuperAdmin123!)
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token,
    is_sso_user, is_anonymous
  ) values
  (
    '00000000-0000-0000-0000-000000000000', v_alex_id, 'authenticated', 'authenticated',
    'alex@systemdesign.io', v_pw, now(),
    '{"provider":"email","providers":["email"],"role":"super_admin"}'::jsonb,
    '{"full_name":"Alex Morgan"}'::jsonb,
    now(), now(), '', '', '', '', false, false
  ),
  (
    '00000000-0000-0000-0000-000000000000', v_maya_id, 'authenticated', 'authenticated',
    'maya@foodmfg.com', v_pw, now(),
    '{"provider":"email","providers":["email"],"role":"org_admin"}'::jsonb,
    '{"full_name":"Maya Chen"}'::jsonb,
    now(), now(), '', '', '', '', false, false
  ),
  (
    '00000000-0000-0000-0000-000000000000', v_daniel_id, 'authenticated', 'authenticated',
    'daniel@hardwaresvc.com', v_pw, now(),
    '{"provider":"email","providers":["email"],"role":"org_admin"}'::jsonb,
    '{"full_name":"Daniel Ortiz"}'::jsonb,
    now(), now(), '', '', '', '', false, false
  ),
  (
    '00000000-0000-0000-0000-000000000000', v_priya_id, 'authenticated', 'authenticated',
    'priya@toyotadealer.com', v_pw, now(),
    '{"provider":"email","providers":["email"],"role":"org_admin"}'::jsonb,
    '{"full_name":"Priya Shah"}'::jsonb,
    now(), now(), '', '', '', '', false, false
  )
  on conflict (id) do nothing;

  insert into auth.identities (
    id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at
  ) values
  (gen_random_uuid(), v_alex_id, jsonb_build_object('sub', v_alex_id::text, 'email', 'alex@systemdesign.io'), 'email', v_alex_id::text, now(), now(), now()),
  (gen_random_uuid(), v_maya_id, jsonb_build_object('sub', v_maya_id::text, 'email', 'maya@foodmfg.com'), 'email', v_maya_id::text, now(), now(), now()),
  (gen_random_uuid(), v_daniel_id, jsonb_build_object('sub', v_daniel_id::text, 'email', 'daniel@hardwaresvc.com'), 'email', v_daniel_id::text, now(), now(), now()),
  (gen_random_uuid(), v_priya_id, jsonb_build_object('sub', v_priya_id::text, 'email', 'priya@toyotadealer.com'), 'email', v_priya_id::text, now(), now(), now())
  on conflict do nothing;

  insert into public.profiles (id, email, full_name, role, organization_id) values
    (v_alex_id, 'alex@systemdesign.io', 'Alex Morgan', 'super_admin', null),
    (v_maya_id, 'maya@foodmfg.com', 'Maya Chen', 'org_admin', v_food_id),
    (v_daniel_id, 'daniel@hardwaresvc.com', 'Daniel Ortiz', 'org_admin', v_hw_id),
    (v_priya_id, 'priya@toyotadealer.com', 'Priya Shah', 'org_admin', v_toy_id)
  on conflict (id) do nothing;
end $$;
