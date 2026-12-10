-- 2026-12-10: the Black and Grey wave-stitched clasp notebooks (₹99 set 1 and set 3)
-- move to the ₹149 band. MOQ follows the band rule (₹149 → 10). Slugs keep "99" so
-- existing links keep working (149-set-1 and 149-set-3 are already taken). Re-runnable.

update public.promo_kits k
set price_band = 149, offer_price = 149, updated_at = now()
from public.products p
where p.id = k.product_id
  and p.slug in ('new-year-2027-notebook-99-set-1', 'new-year-2027-notebook-99-set-3');

update public.products
set base_price = 149,
    min_order_quantity = 10,
    description = replace(description, '₹99 offer price', '₹149 offer price'),
    updated_at = now()
where slug in ('new-year-2027-notebook-99-set-1', 'new-year-2027-notebook-99-set-3');
