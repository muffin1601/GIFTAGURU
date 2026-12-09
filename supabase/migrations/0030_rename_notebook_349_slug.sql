-- The Royal Blue notebook & pen offer kit is ₹349 (0029), so its slug, product code
-- and SKU stop saying 399. Carts and orders reference product/variant ids, not the
-- slug, so they are unaffected. Re-runnable: does nothing once renamed.

update public.products
set slug = 'new-year-2027-notebook-349-set-1',
    product_code = 'GG-NY27-NB349-SET-1',
    updated_at = now()
where slug = 'new-year-2027-notebook-399-set-1'
  and not exists (select 1 from public.products taken where taken.slug = 'new-year-2027-notebook-349-set-1');

update public.product_variants
set sku = 'GG-NY27-NB349-SET-1-STD', updated_at = now()
where sku = 'GG-NY27-NB399-SET-1-STD'
  and not exists (select 1 from public.product_variants taken where taken.sku = 'GG-NY27-NB349-SET-1-STD');
