-- 2026-12-10: ₹99 set 1 photos 2 and 3 showed an older plain black diary (no clasp,
-- no pen loop), not the wave-stitched clasp diary on the cover. Gallery is the cover only
-- until matching photos arrive. Re-runnable.

delete from public.product_images
where product_id = (select id from public.products where slug = 'new-year-2027-notebook-99-set-1')
  and url <> '/All products sorted for new year-2027 GG/Notebook-99-DONE/set 1/initial.webp';
