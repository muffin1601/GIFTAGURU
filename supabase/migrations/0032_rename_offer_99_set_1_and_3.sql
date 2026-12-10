-- 2026-12-10: the ₹99 set 1 and set 3 offer notebooks got new photos (0031): a stitched
-- cover with a curved (wave) stitched flap, a brushed-metal clasp and a pen loop.
-- Names follow the photos. Slugs are unchanged. Alt text generated from the old name
-- ("<old name> – image N") is regenerated from the new name. Re-runnable.

with renames(slug, new_name) as (values
  ('new-year-2027-notebook-99-set-1', 'Black Wave-Stitched Diary with Metal Clasp & Pen Loop'),
  ('new-year-2027-notebook-99-set-3', 'Grey Wave-Stitched Ruled Notebook with Metal Clasp & Pen Loop')
),
old as (
  select p.id, p.name as old_name, r.new_name
  from public.products p join renames r on r.slug = p.slug
  where p.name <> r.new_name
),
images as (
  update public.product_images i
  set alt_text = o.new_name || substr(i.alt_text, length(o.old_name) + 1)
  from old o
  where i.product_id = o.id and i.alt_text like o.old_name || ' – image %'
  returning i.id
)
update public.products p
set name = o.new_name, updated_at = now()
from old o
where p.id = o.id;
