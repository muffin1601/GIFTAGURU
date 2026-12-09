-- SEO-friendly names for the New Year 2027 offer products (shown on /new-year-2027).
-- Names describe what each photo shows: colour, product type, closure/finish and use.
-- Slugs are unchanged, so links, carts, orders and redirects are unaffected.
-- Image alt text that was generated from the old name ("<old name> – image N") is
-- regenerated from the new name; alt text written by hand is left alone.

with renames(slug, new_name) as (values
  ('new-year-2027-notebook-89-black',   'Black Hardcover Notebook with Elastic Band & Pen Loop'),
  ('new-year-2027-notebook-89-blue',    'Royal Blue Hardcover Notebook with Elastic Band & Pen Loop'),
  ('new-year-2027-notebook-89-grey',    'Grey Hardcover Notebook with Elastic Band & Pen Loop'),
  ('new-year-2027-notebook-89-orange',  'Orange Hardcover Notebook with Elastic Band & Pen Loop'),
  ('new-year-2027-notebook-89-purple',  'Purple Hardcover Notebook with Elastic Band & Pen Loop'),
  ('new-year-2027-notebook-89-red',     'Red Hardcover Notebook with Elastic Band & Pen Loop'),
  ('new-year-2027-notebook-99-set-1',   'Black 2027 Dated Diary with Stitched Soft Cover'),
  ('new-year-2027-notebook-99-set-2',   'Red Textured Soft-Cover Notebook – Lightweight Diary'),
  ('new-year-2027-notebook-99-set-3',   'Grey Stitched Hardcover Notebook with Pen Loop'),
  ('new-year-2027-notebook-149-set-1',  'Tan 2027 Corporate Diary with Pen Loop & Ribbon Marker'),
  ('new-year-2027-notebook-149-set-2',  'Green & Grey 2027 Executive Diary with Metal Logo Clasp'),
  ('new-year-2027-notebook-149-set-3',  'Orange Ribbed Notebook with Gold Metal Clasp'),
  ('new-year-2027-notebook-149-set-4',  'Black Executive Notebook with Metal Logo Plate Clasp'),
  ('new-year-2027-notebook-149-set-5',  'Black & Grey Two-Tone Notebook with Elastic Band'),
  ('new-year-2027-notebook-199-set-1',  'Black Executive Diary & Pen Gift Set in Gift Box'),
  ('new-year-2027-notebook-199-set-2',  'Royal Blue Diary & Pen Gift Set with Gold Clasp'),
  ('new-year-2027-notebook-199-set-3',  'Navy & Red Two-Tone Notebook with Metal Bookmark'),
  ('new-year-2027-diary-and-pen-combo', '2027 Stitched Diary & Pen Combo with Pen Holder'),
  ('new-year-2027-strap-diary-and-pen-combo', 'Grey Two-Tone 2027 Strap Diary & Pen Gift Set'),
  ('new-year-2027-executive-diary-gift-box',  'Personalised 2027 Executive Diary & Pen Gift Box'),
  ('new-year-2027-name-plate-diary',          'Personalised Tan 2027 Diary with Engraved Name Plate')
),
old as (
  select p.id, p.name as old_name, r.new_name
  from public.products p join renames r on r.slug = p.slug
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
