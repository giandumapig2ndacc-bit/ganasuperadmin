-- Standardize seeded display currency labels to Philippine Pesos (₱)

update public.products
set unit_price_label = replace(unit_price_label, '$', '₱')
where unit_price_label like '%$%';

update public.activity_logs
set message = replace(message, '$', '₱')
where message like '%$%';

update public.organizations
set
  kpis = replace(kpis::text, '$', '₱')::jsonb,
  summary_panels = replace(summary_panels::text, '$', '₱')::jsonb
where kpis::text like '%$%' or summary_panels::text like '%$%';
