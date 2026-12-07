-- New Year 2027 notebook offers (₹89 / ₹99 / ₹149 / ₹199), from "All products sorted for new year-2027 GG".
-- Products and kits are created as DRAFT with 500 units stock each: review and publish in Admin > New Year Offers.
alter table public.promo_kits drop constraint if exists promo_kits_price_band_check;
alter table public.promo_kits add constraint promo_kits_price_band_check
  check (price_band in (89, 99, 129, 149, 159, 199));

insert into public.products
  (slug, name, description, category_id, base_price, compare_at_price, is_customizable, min_order_quantity, occasion_tags, status, is_featured)
select src.slug, src.name, src.description, (select id from public.categories where slug = 'office-stationery'),
       src.band, null, true, case when src.band <= 99 then 20 else 10 end, array['promo-kit', 'new-year-2027'], 'draft', false
from (values
  ('new-year-2027-notebook-89-black', 'Notebook Black – ₹89', 89, 'A notebook gift for New Year 2027 at the ₹89 offer price, ready for bulk orders and logo branding.'),
  ('new-year-2027-notebook-89-blue', 'Notebook Blue – ₹89', 89, 'A notebook gift for New Year 2027 at the ₹89 offer price, ready for bulk orders and logo branding.'),
  ('new-year-2027-notebook-89-grey', 'Notebook Grey – ₹89', 89, 'A notebook gift for New Year 2027 at the ₹89 offer price, ready for bulk orders and logo branding.'),
  ('new-year-2027-notebook-89-orange', 'Notebook Orange – ₹89', 89, 'A notebook gift for New Year 2027 at the ₹89 offer price, ready for bulk orders and logo branding.'),
  ('new-year-2027-notebook-89-purple', 'Notebook Purple – ₹89', 89, 'A notebook gift for New Year 2027 at the ₹89 offer price, ready for bulk orders and logo branding.'),
  ('new-year-2027-notebook-89-red', 'Notebook Red – ₹89', 89, 'A notebook gift for New Year 2027 at the ₹89 offer price, ready for bulk orders and logo branding.'),
  ('new-year-2027-notebook-99-set-1', 'Notebook Set 1 – ₹99', 99, 'A notebook gift for New Year 2027 at the ₹99 offer price, ready for bulk orders and logo branding.'),
  ('new-year-2027-notebook-99-set-2', 'Notebook Set 2 – ₹99', 99, 'A notebook gift for New Year 2027 at the ₹99 offer price, ready for bulk orders and logo branding.'),
  ('new-year-2027-notebook-99-set-3', 'Notebook Set 3 – ₹99', 99, 'A notebook gift for New Year 2027 at the ₹99 offer price, ready for bulk orders and logo branding.'),
  ('new-year-2027-notebook-149-set-1', 'Notebook Set 1 – ₹149', 149, 'A notebook gift for New Year 2027 at the ₹149 offer price, ready for bulk orders and logo branding.'),
  ('new-year-2027-notebook-149-set-2', 'Notebook Set 2 – ₹149', 149, 'A notebook gift for New Year 2027 at the ₹149 offer price, ready for bulk orders and logo branding.'),
  ('new-year-2027-notebook-149-set-3', 'Notebook Set 3 – ₹149', 149, 'A notebook gift for New Year 2027 at the ₹149 offer price, ready for bulk orders and logo branding.'),
  ('new-year-2027-notebook-149-set-4', 'Notebook Set 4 – ₹149', 149, 'A notebook gift for New Year 2027 at the ₹149 offer price, ready for bulk orders and logo branding.'),
  ('new-year-2027-notebook-149-set-5', 'Notebook Set 5 – ₹149', 149, 'A notebook gift for New Year 2027 at the ₹149 offer price, ready for bulk orders and logo branding.'),
  ('new-year-2027-notebook-199-set-1', 'Notebook Set 1 – ₹199', 199, 'A notebook gift for New Year 2027 at the ₹199 offer price, ready for bulk orders and logo branding.'),
  ('new-year-2027-notebook-199-set-2', 'Notebook Set 2 – ₹199', 199, 'A notebook gift for New Year 2027 at the ₹199 offer price, ready for bulk orders and logo branding.'),
  ('new-year-2027-notebook-199-set-3', 'Notebook Set 3 – ₹199', 199, 'A notebook gift for New Year 2027 at the ₹199 offer price, ready for bulk orders and logo branding.')
) as src(slug, name, band, description)
on conflict (slug) do nothing;

insert into public.product_variants (product_id, name, sku, is_default)
select p.id, 'Standard', src.sku, true
from (values
  ('new-year-2027-notebook-89-black', 'GG-NY27-NB89-BLACK-STD'),
  ('new-year-2027-notebook-89-blue', 'GG-NY27-NB89-BLUE-STD'),
  ('new-year-2027-notebook-89-grey', 'GG-NY27-NB89-GREY-STD'),
  ('new-year-2027-notebook-89-orange', 'GG-NY27-NB89-ORANGE-STD'),
  ('new-year-2027-notebook-89-purple', 'GG-NY27-NB89-PURPLE-STD'),
  ('new-year-2027-notebook-89-red', 'GG-NY27-NB89-RED-STD'),
  ('new-year-2027-notebook-99-set-1', 'GG-NY27-NB99-SET-1-STD'),
  ('new-year-2027-notebook-99-set-2', 'GG-NY27-NB99-SET-2-STD'),
  ('new-year-2027-notebook-99-set-3', 'GG-NY27-NB99-SET-3-STD'),
  ('new-year-2027-notebook-149-set-1', 'GG-NY27-NB149-SET-1-STD'),
  ('new-year-2027-notebook-149-set-2', 'GG-NY27-NB149-SET-2-STD'),
  ('new-year-2027-notebook-149-set-3', 'GG-NY27-NB149-SET-3-STD'),
  ('new-year-2027-notebook-149-set-4', 'GG-NY27-NB149-SET-4-STD'),
  ('new-year-2027-notebook-149-set-5', 'GG-NY27-NB149-SET-5-STD'),
  ('new-year-2027-notebook-199-set-1', 'GG-NY27-NB199-SET-1-STD'),
  ('new-year-2027-notebook-199-set-2', 'GG-NY27-NB199-SET-2-STD'),
  ('new-year-2027-notebook-199-set-3', 'GG-NY27-NB199-SET-3-STD')
) as src(slug, sku)
join public.products p on p.slug = src.slug
on conflict (sku) do nothing;

insert into public.inventory (variant_id, quantity_available, quantity_reserved)
select v.id, 500, 0 from public.product_variants v where v.sku like 'GG-NY27-NB%'
on conflict (variant_id) do update set quantity_available = excluded.quantity_available;

insert into public.product_images (product_id, variant_id, url, alt_text, sort_order)
select p.id, v.id, img.url, p.name || ' – image ' || img.ord, img.ord - 1
from (values
  ('new-year-2027-notebook-89-black', array['/All products sorted for new year-2027 GG/Notebook-89-DONE/Black/initial.webp', '/All products sorted for new year-2027 GG/Notebook-89-DONE/Black/calendar_notebook_1200x1200.webp', '/All products sorted for new year-2027 GG/Notebook-89-DONE/Black/2.webp']),
  ('new-year-2027-notebook-89-blue', array['/All products sorted for new year-2027 GG/Notebook-89-DONE/Blue/initial.webp', '/All products sorted for new year-2027 GG/Notebook-89-DONE/Blue/calendar_notebook_1200x1200.webp', '/All products sorted for new year-2027 GG/Notebook-89-DONE/Blue/2.webp', '/All products sorted for new year-2027 GG/Notebook-89-DONE/Blue/3.webp']),
  ('new-year-2027-notebook-89-grey', array['/All products sorted for new year-2027 GG/Notebook-89-DONE/Grey/initial.webp', '/All products sorted for new year-2027 GG/Notebook-89-DONE/Grey/2.webp', '/All products sorted for new year-2027 GG/Notebook-89-DONE/Grey/3.webp', '/All products sorted for new year-2027 GG/Notebook-89-DONE/Grey/4.webp']),
  ('new-year-2027-notebook-89-orange', array['/All products sorted for new year-2027 GG/Notebook-89-DONE/Orange/initial.webp', '/All products sorted for new year-2027 GG/Notebook-89-DONE/Orange/planner_1200x1200.webp', '/All products sorted for new year-2027 GG/Notebook-89-DONE/Orange/2.webp', '/All products sorted for new year-2027 GG/Notebook-89-DONE/Orange/3.webp', '/All products sorted for new year-2027 GG/Notebook-89-DONE/Orange/4.webp']),
  ('new-year-2027-notebook-89-purple', array['/All products sorted for new year-2027 GG/Notebook-89-DONE/Purple/initial.webp', '/All products sorted for new year-2027 GG/Notebook-89-DONE/Purple/2.webp', '/All products sorted for new year-2027 GG/Notebook-89-DONE/Purple/3.webp']),
  ('new-year-2027-notebook-89-red', array['/All products sorted for new year-2027 GG/Notebook-89-DONE/Red/initial.webp', '/All products sorted for new year-2027 GG/Notebook-89-DONE/Red/red_notebook_collage_1200x1200.webp', '/All products sorted for new year-2027 GG/Notebook-89-DONE/Red/2.webp', '/All products sorted for new year-2027 GG/Notebook-89-DONE/Red/3.webp']),
  ('new-year-2027-notebook-99-set-1', array['/All products sorted for new year-2027 GG/Notebook-99-DONE/set 1/initial.webp', '/All products sorted for new year-2027 GG/Notebook-99-DONE/set 1/notebook_1200x1200 (2).webp', '/All products sorted for new year-2027 GG/Notebook-99-DONE/set 1/2.webp']),
  ('new-year-2027-notebook-99-set-2', array['/All products sorted for new year-2027 GG/Notebook-99-DONE/set 2/initial.webp', '/All products sorted for new year-2027 GG/Notebook-99-DONE/set 2/notebook_1200x1200 (1).webp']),
  ('new-year-2027-notebook-99-set-3', array['/All products sorted for new year-2027 GG/Notebook-99-DONE/set 3/initial.webp', '/All products sorted for new year-2027 GG/Notebook-99-DONE/set 3/2.webp']),
  ('new-year-2027-notebook-149-set-1', array['/All products sorted for new year-2027 GG/Notebook-149-DONE/set 1/intital.webp', '/All products sorted for new year-2027 GG/Notebook-149-DONE/set 1/2.webp', '/All products sorted for new year-2027 GG/Notebook-149-DONE/set 1/3.webp', '/All products sorted for new year-2027 GG/Notebook-149-DONE/set 1/4.webp']),
  ('new-year-2027-notebook-149-set-2', array['/All products sorted for new year-2027 GG/Notebook-149-DONE/set 2/initial.webp', '/All products sorted for new year-2027 GG/Notebook-149-DONE/set 2/2.webp', '/All products sorted for new year-2027 GG/Notebook-149-DONE/set 2/3.webp', '/All products sorted for new year-2027 GG/Notebook-149-DONE/set 2/4.webp']),
  ('new-year-2027-notebook-149-set-3', array['/All products sorted for new year-2027 GG/Notebook-149-DONE/set 3/initial.webp', '/All products sorted for new year-2027 GG/Notebook-149-DONE/set 3/orange_notebook_1200x1200 (1).webp', '/All products sorted for new year-2027 GG/Notebook-149-DONE/set 3/2.webp', '/All products sorted for new year-2027 GG/Notebook-149-DONE/set 3/3.webp']),
  ('new-year-2027-notebook-149-set-4', array['/All products sorted for new year-2027 GG/Notebook-149-DONE/set 4/initial.webp', '/All products sorted for new year-2027 GG/Notebook-149-DONE/set 4/1.webp', '/All products sorted for new year-2027 GG/Notebook-149-DONE/set 4/2.webp']),
  ('new-year-2027-notebook-149-set-5', array['/All products sorted for new year-2027 GG/Notebook-149-DONE/set 5/initial.webp', '/All products sorted for new year-2027 GG/Notebook-149-DONE/set 5/2.webp', '/All products sorted for new year-2027 GG/Notebook-149-DONE/set 5/3.webp']),
  ('new-year-2027-notebook-199-set-1', array['/All products sorted for new year-2027 GG/Notebook 199-DONE/set 1/initial.webp', '/All products sorted for new year-2027 GG/Notebook 199-DONE/set 1/2 (1).webp', '/All products sorted for new year-2027 GG/Notebook 199-DONE/set 1/3.webp', '/All products sorted for new year-2027 GG/Notebook 199-DONE/set 1/4.webp', '/All products sorted for new year-2027 GG/Notebook 199-DONE/set 1/5.webp']),
  ('new-year-2027-notebook-199-set-2', array['/All products sorted for new year-2027 GG/Notebook 199-DONE/set 2/initial.webp', '/All products sorted for new year-2027 GG/Notebook 199-DONE/set 2/2.webp', '/All products sorted for new year-2027 GG/Notebook 199-DONE/set 2/3.webp', '/All products sorted for new year-2027 GG/Notebook 199-DONE/set 2/4.webp', '/All products sorted for new year-2027 GG/Notebook 199-DONE/set 2/5.webp']),
  ('new-year-2027-notebook-199-set-3', array['/All products sorted for new year-2027 GG/Notebook 199-DONE/set 3/initial.webp', '/All products sorted for new year-2027 GG/Notebook 199-DONE/set 3/open_notebook_1200x1200.webp', '/All products sorted for new year-2027 GG/Notebook 199-DONE/set 3/2.webp', '/All products sorted for new year-2027 GG/Notebook 199-DONE/set 3/3.webp'])
) as src(slug, urls)
join public.products p on p.slug = src.slug
join public.product_variants v on v.product_id = p.id and v.is_default
cross join lateral unnest(src.urls) with ordinality as img(url, ord)
where not exists (select 1 from public.product_images existing where existing.product_id = p.id);

insert into public.promo_kits (campaign_id, product_id, price_band, offer_price, status, sort_order, occasions, admin_notes)
select c.id, p.id, src.band, src.band, 'draft', 100 + src.position, array['employees', 'clients', 'events'],
       'Created from the New Year 2027 notebook folders. Contents, MOQ and stock are UNVERIFIED: set stock, then publish.'
from (values
  (1, 'new-year-2027-notebook-89-black', 89),
  (2, 'new-year-2027-notebook-89-blue', 89),
  (3, 'new-year-2027-notebook-89-grey', 89),
  (4, 'new-year-2027-notebook-89-orange', 89),
  (5, 'new-year-2027-notebook-89-purple', 89),
  (6, 'new-year-2027-notebook-89-red', 89),
  (7, 'new-year-2027-notebook-99-set-1', 99),
  (8, 'new-year-2027-notebook-99-set-2', 99),
  (9, 'new-year-2027-notebook-99-set-3', 99),
  (10, 'new-year-2027-notebook-149-set-1', 149),
  (11, 'new-year-2027-notebook-149-set-2', 149),
  (12, 'new-year-2027-notebook-149-set-3', 149),
  (13, 'new-year-2027-notebook-149-set-4', 149),
  (14, 'new-year-2027-notebook-149-set-5', 149),
  (15, 'new-year-2027-notebook-199-set-1', 199),
  (16, 'new-year-2027-notebook-199-set-2', 199),
  (17, 'new-year-2027-notebook-199-set-3', 199)
) as src(position, slug, band)
join public.products p on p.slug = src.slug
cross join (select id from public.promo_campaigns where slug = 'new-year-2027') c
on conflict (product_id) do nothing;

insert into public.promo_kit_items (kit_id, label, quantity, sort_order)
select k.id, 'Notebook', 1, 0
from public.promo_kits k join public.products p on p.id = k.product_id
where p.slug like 'new-year-2027-notebook-%'
  and not exists (select 1 from public.promo_kit_items existing where existing.kit_id = k.id);
