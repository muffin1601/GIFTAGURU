-- New Year Gifts page: selling price = tier (price_band) + ₹50.
-- The storefront/cart/checkout already add the ₹50 in code (displayPrice).
-- This keeps promo_kits.offer_price and the kit's product row in step so admin
-- screens and order/product data show the price customers actually pay.
-- Rows whose verified original_price would not exceed the new price are left
-- alone (promo_kits_original_above_offer would reject them): review manually.
begin;

update public.products p
set base_price = k.price_band + 50
from public.promo_kits k
where k.product_id = p.id
  and (k.original_price is null or k.original_price > k.price_band + 50)
  and (p.compare_at_price is null or p.compare_at_price > k.price_band + 50);

update public.promo_kits k
set offer_price = k.price_band + 50
where k.original_price is null or k.original_price > k.price_band + 50;

commit;
