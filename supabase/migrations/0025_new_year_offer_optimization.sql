-- Preserve all products, images, inventory, leads and historical order amounts.
-- Expand the accepted bands before moving the New Year campaign's existing kits.
alter table public.promo_kits drop constraint if exists promo_kits_price_band_check;
alter table public.promo_kits add constraint promo_kits_price_band_check
  check (price_band in (99, 129, 149, 159, 199));

-- A historical verified price may be below today's selling price. Preserve it;
-- the storefront only shows a discount when original_price > offer_price.
alter table public.promo_kits drop constraint if exists promo_kits_original_above_offer;
alter table public.promo_kits add constraint promo_kits_original_above_offer
  check (original_price is null or original_price >= 0);

update public.promo_kits k
set price_band = case k.price_band when 129 then 149 when 159 then 199 else k.price_band end,
    offer_price = case k.price_band when 129 then 149 when 159 then 199 else k.price_band end
from public.promo_campaigns c
where c.id = k.campaign_id and c.slug = 'new-year-2027';

update public.products p
set base_price = k.offer_price,
    min_order_quantity = case k.price_band when 99 then 20 else 10 end
from public.promo_kits k join public.promo_campaigns c on c.id = k.campaign_id
where p.id = k.product_id and c.slug = 'new-year-2027';

update public.promo_cycle_plan_kits pk
set offer_price = k.offer_price
from public.promo_kits k join public.promo_campaigns c on c.id = k.campaign_id
where pk.kit_id = k.id and c.slug = 'new-year-2027' and pk.offer_price is not null;

insert into public.store_settings (key, value, label)
values ('new_year_2027_popup', '{"enabled":true,"delaySeconds":7,"heading":"Unlock Exclusive New Year Gifting Offers!","description":"Discover amazing corporate gifting deals starting at just ₹99. Share your contact details to receive our latest offers and personalized bulk gifting assistance."}'::jsonb, 'New Year offer popup')
on conflict (key) do nothing;
