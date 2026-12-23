-- Hungry Moon dishes use binary kitchen availability (Available vs 86'd), not numeric stock counts.
update public.products p
set stock_quantity = null
from public.organizations o
where p.organization_id = o.id
  and o.slug = 'the-hungry-moon'
  and p.is_live = true
  and p.stock_quantity is not null;
