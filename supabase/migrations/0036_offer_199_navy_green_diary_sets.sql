-- 2026-12-14: new photos for two ₹199 offer kits, and names that match them.
--   new-year-2027-name-plate-diary        → navy diary & pen gift box (notebook-199/set-4)
--   new-year-2027-executive-diary-gift-box → green diary & stylus pen gift box (notebook-199/set-5)
-- The old photos showed a tan 2027 diary and a grey 2027 diary. The new diaries are
-- ruled notebooks (no 2027 print), so names, descriptions and kit contents drop "2027".
-- Slugs are unchanged so existing links keep working. Re-runnable.

with src(slug, new_name, new_description) as (values
  ('new-year-2027-name-plate-diary',
   'Navy Blue Diary & Gold-Trim Pen Gift Set with Metal Name Plate',
   'A navy blue ruled diary with a magnetic strap and a metal name plate for your logo, a matching navy and gold pen, and a black gift box.'),
  ('new-year-2027-executive-diary-gift-box',
   'Green Diary & Gold-Trim Stylus Pen Gift Set with Metal Name Plate',
   'A green ruled diary with a magnetic strap and a metal name plate for your logo, a matching green and gold stylus pen, and a black gift box.')
)
update public.products p
set name = s.new_name, description = s.new_description, updated_at = now()
from src s
where p.slug = s.slug
  and (p.name <> s.new_name or p.description is distinct from s.new_description);

delete from public.product_images
where product_id in (select id from public.products
                     where slug in ('new-year-2027-name-plate-diary', 'new-year-2027-executive-diary-gift-box'));

insert into public.product_images (product_id, variant_id, url, alt_text, sort_order)
select p.id, v.id, img.url, p.name || ' – image ' || img.ord, img.ord - 1
from (values
  ('new-year-2027-name-plate-diary', array[
    '/products/new-year-2027/notebook-199/set-4/1.webp',
    '/products/new-year-2027/notebook-199/set-4/2.webp',
    '/products/new-year-2027/notebook-199/set-4/3.webp',
    '/products/new-year-2027/notebook-199/set-4/4.webp']),
  ('new-year-2027-executive-diary-gift-box', array[
    '/products/new-year-2027/notebook-199/set-5/1.webp',
    '/products/new-year-2027/notebook-199/set-5/2.webp',
    '/products/new-year-2027/notebook-199/set-5/3.webp',
    '/products/new-year-2027/notebook-199/set-5/4.webp',
    '/products/new-year-2027/notebook-199/set-5/5.webp'])
) as src(slug, urls)
join public.products p on p.slug = src.slug
join public.product_variants v on v.product_id = p.id and v.is_default
cross join lateral unnest(src.urls) with ordinality as img(url, ord);

-- Kit contents (shown under the name on offer cards).
delete from public.promo_kit_items
where kit_id in (select k.id from public.promo_kits k join public.products p on p.id = k.product_id
                 where p.slug in ('new-year-2027-name-plate-diary', 'new-year-2027-executive-diary-gift-box'));

insert into public.promo_kit_items (kit_id, label, quantity, sort_order)
select k.id, item.label, 1, item.ord - 1
from (values
  ('new-year-2027-name-plate-diary', array['Navy ruled diary with metal name plate', 'Navy & gold pen', 'Black gift box']),
  ('new-year-2027-executive-diary-gift-box', array['Green ruled diary with metal name plate', 'Green & gold stylus pen', 'Black gift box'])
) as src(slug, labels)
join public.products p on p.slug = src.slug
join public.promo_kits k on k.product_id = p.id
cross join lateral unnest(src.labels) with ordinality as item(label, ord);
