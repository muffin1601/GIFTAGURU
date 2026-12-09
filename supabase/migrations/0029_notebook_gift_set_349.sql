-- Royal Blue executive notebook & pen gift set (added in 0028 at ₹399) is now ₹349,
-- on the New Year offer page and in the regular catalogue. Adds the 5th photo
-- (open notebook, ruled pages). Re-runnable.

-- Offer band: ₹399 is replaced by ₹349.
alter table public.promo_kits drop constraint if exists promo_kits_price_band_check;

update public.promo_kits k
set price_band = 349, offer_price = 349, updated_at = now()
from public.products p
where p.id = k.product_id and p.slug = 'new-year-2027-notebook-399-set-1';

alter table public.promo_kits add constraint promo_kits_price_band_check
  check (price_band in (89, 99, 129, 149, 159, 199, 349));

update public.products
set base_price = 349,
    description = replace(description, '₹399', '₹349'),
    seo_description = replace(seo_description, '₹399', '₹349'),
    key_features = case
      when key_features @> '[{"title": "Ruled writing pages"}]'::jsonb then key_features
      else key_features || '[{"title": "Ruled writing pages", "description": "Lined pages with a date line on every page"}]'::jsonb
    end,
    updated_at = now()
where slug in ('new-year-2027-notebook-399-set-1', 'royal-blue-executive-notebook-pen-gift-set');

insert into public.product_images (product_id, variant_id, url, alt_text, sort_order)
select p.id, v.id, '/All products sorted for new year-2027 GG/Notebook 399/5.jpeg', p.name || ' – image 5', 4
from public.products p
join public.product_variants v on v.product_id = p.id and v.is_default
where p.slug in ('new-year-2027-notebook-399-set-1', 'royal-blue-executive-notebook-pen-gift-set')
  and not exists (
    select 1 from public.product_images existing
    where existing.product_id = p.id and existing.url like '%/Notebook 399/5.jpeg'
  );
