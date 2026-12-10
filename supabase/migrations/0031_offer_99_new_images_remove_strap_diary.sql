-- 2026-12-10: new photos for the ₹99 set 1 (black) and set 3 (grey) offer notebooks,
-- and the Grey Two-Tone 2027 Strap Diary & Pen Gift Set leaves the New Year offer.
-- Re-runnable.

delete from public.product_images
where product_id in (select id from public.products
                     where slug in ('new-year-2027-notebook-99-set-1', 'new-year-2027-notebook-99-set-3'));

insert into public.product_images (product_id, variant_id, url, alt_text, sort_order)
select p.id, v.id, img.url, p.name || ' – image ' || img.ord, img.ord - 1
from (values
  ('new-year-2027-notebook-99-set-1', array['/All products sorted for new year-2027 GG/Notebook-99-DONE/set 1/initial.webp', '/All products sorted for new year-2027 GG/Notebook-99-DONE/set 1/2.webp', '/All products sorted for new year-2027 GG/Notebook-99-DONE/set 1/3.webp']),
  ('new-year-2027-notebook-99-set-3', array['/All products sorted for new year-2027 GG/Notebook-99-DONE/set 3/initial.webp', '/All products sorted for new year-2027 GG/Notebook-99-DONE/set 3/2.webp', '/All products sorted for new year-2027 GG/Notebook-99-DONE/set 3/3.webp'])
) as src(slug, urls)
join public.products p on p.slug = src.slug
join public.product_variants v on v.product_id = p.id and v.is_default
cross join lateral unnest(src.urls) with ordinality as img(url, ord);

update public.promo_kits
set status = 'archived', updated_at = now()
where product_id = (select id from public.products where slug = 'new-year-2027-strap-diary-and-pen-combo')
  and status <> 'archived';
