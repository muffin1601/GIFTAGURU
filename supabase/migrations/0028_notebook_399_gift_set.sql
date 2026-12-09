-- ₹399 Royal Blue executive notebook & pen gift set, from
-- "public/All products sorted for new year-2027 GG/Notebook 399".
-- Added twice, as the existing offer notebooks are:
--   1. an offer kit on /new-year-2027 (promo-kit tag, ₹399 band, MOQ 10), and
--   2. a regular catalogue product in Office & Stationery at ₹399, MOQ 10.
-- Stock 500 each, matching the other New Year notebooks. Re-runnable.

alter table public.promo_kits drop constraint if exists promo_kits_price_band_check;
alter table public.promo_kits add constraint promo_kits_price_band_check
  check (price_band in (89, 99, 129, 149, 159, 199, 399));

insert into public.products
  (slug, name, description, category_id, base_price, compare_at_price, is_customizable, min_order_quantity,
   occasion_tags, status, is_featured, product_code, key_features, package_includes, specifications, seo_description)
select src.slug, src.name, src.description, (select id from public.categories where slug = 'office-stationery'),
       399, null, true, 10, src.tags, 'active', false, src.code,
       '[
         {"title": "Royal blue soft-touch cover", "description": "Royal blue cover with a polished silver metal strip running across it"},
         {"title": "Matching blue and gold pen", "description": "Blue metal ballpoint pen with gold-tone tip and clip"},
         {"title": "Ready-to-gift black box", "description": "Notebook and pen sit in a black presentation box with a fitted insert"},
         {"title": "Logo branding available", "description": "Add your company logo for client, leadership and employee gifting"}
       ]'::jsonb,
       '["Royal blue notebook with silver metal strip", "Blue and gold metal ballpoint pen", "Black presentation gift box"]'::jsonb,
       '[
         {"label": "Product Name", "value": "Royal Blue Executive Notebook & Pen Gift Set"},
         {"label": "Gift Set Format", "value": "Boxed notebook and pen gift set"},
         {"label": "Colour", "value": "Royal blue with silver and gold-tone accents"},
         {"label": "Pen Type", "value": "Metal ballpoint pen"},
         {"label": "Packaging", "value": "Black presentation gift box with fitted insert"},
         {"label": "Branding", "value": "Logo branding on request"},
         {"label": "Usage", "value": "Corporate gifting, New Year gifting, client and employee appreciation"}
       ]'::jsonb,
       'Royal blue executive notebook & pen gift set in a black gift box. Logo branding for corporate & New Year gifting. ₹399, bulk orders from 10.'
from (values
  ('new-year-2027-notebook-399-set-1', 'Royal Blue Executive Notebook & Pen Gift Set in Gift Box',
   'A royal blue executive notebook with a silver metal strip and a matching blue and gold pen, presented in a black gift box. New Year 2027 offer at ₹399, ready for bulk orders and logo branding.',
   array['promo-kit', 'new-year-2027'], 'GG-NY27-NB399-SET-1'),
  ('royal-blue-executive-notebook-pen-gift-set', 'Royal Blue Executive Notebook & Pen Gift Set',
   'A royal blue executive notebook with a polished silver metal strip, paired with a blue and gold metal ballpoint pen and presented in a black gift box. A ready-to-gift corporate set for clients, leadership and employee appreciation, with logo branding available.',
   array['corporate-gifts', 'client-gifts', 'employee-appreciation-gifts'], 'GG-NB399-BLUE')
) as src(slug, name, description, tags, code)
on conflict (slug) do nothing;

insert into public.product_variants (product_id, name, sku, is_default)
select p.id, 'Standard', src.sku, true
from (values
  ('new-year-2027-notebook-399-set-1', 'GG-NY27-NB399-SET-1-STD'),
  ('royal-blue-executive-notebook-pen-gift-set', 'GG-NB399-BLUE-STD')
) as src(slug, sku)
join public.products p on p.slug = src.slug
on conflict (sku) do nothing;

insert into public.inventory (variant_id, quantity_available, quantity_reserved)
select v.id, 500, 0 from public.product_variants v
where v.sku in ('GG-NY27-NB399-SET-1-STD', 'GG-NB399-BLUE-STD')
on conflict (variant_id) do nothing;

insert into public.product_images (product_id, variant_id, url, alt_text, sort_order)
select p.id, v.id, '/All products sorted for new year-2027 GG/Notebook 399/' || img.file, p.name || ' – image ' || img.ord, img.ord - 1
from public.products p
join public.product_variants v on v.product_id = p.id and v.is_default
cross join unnest(array['initial.webp', '3.webp', '4.webp', '2.webp']) with ordinality as img(file, ord)
where p.slug in ('new-year-2027-notebook-399-set-1', 'royal-blue-executive-notebook-pen-gift-set')
  and not exists (select 1 from public.product_images existing where existing.product_id = p.id);

insert into public.promo_kits (campaign_id, product_id, price_band, offer_price, status, sort_order, occasions, admin_notes)
select c.id, p.id, 399, 399, 'published', 118, array['employees', 'clients', 'events'],
       'Created from the "Notebook 399" folder: notebook, pen and gift box shown in the photos.'
from public.products p
cross join (select id from public.promo_campaigns where slug = 'new-year-2027') c
where p.slug = 'new-year-2027-notebook-399-set-1'
on conflict (product_id) do nothing;

insert into public.promo_kit_items (kit_id, label, quantity, sort_order)
select k.id, item.label, 1, item.ord - 1
from public.promo_kits k
join public.products p on p.id = k.product_id
cross join unnest(array['Royal blue notebook with silver metal strip', 'Blue and gold metal ballpoint pen', 'Black presentation gift box']) with ordinality as item(label, ord)
where p.slug = 'new-year-2027-notebook-399-set-1'
  and not exists (select 1 from public.promo_kit_items existing where existing.kit_id = k.id);
