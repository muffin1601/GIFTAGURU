-- 2026-12-17 SEO recovery (seo-recovery/SEO_RECOVERY_REPORT.md, section E).
--
-- 1. tan-executive-diary-and-flask-gift-set and white-notebook-and-flask-gift-set
--    shared 88% of their page copy (one template with the colour swapped), and
--    both rendered key features generated from image captions ("Primary
--    presentation image selected for"). Two near-identical pages compete with
--    each other and are a typical "Crawled - currently not indexed" cause. Each
--    now gets its own description, features and FAQs, built ONLY from facts
--    already stored on the row (contents, A5 160-page notebook, ~500 ml
--    stainless steel insulated flask, metal ballpoint pen, branding methods,
--    MOQ 20). Copy is no longer Diwali-only, since both sets are on sale all year.
-- 2. royal-blue-executive-notebook-pen-gift-set had no long description and no
--    FAQs, making it the thinnest product page. It gets both, from its own
--    stored features and specifications.
--
-- Guarded: each UPDATE only replaces the original template text (or NULL), so
-- an admin edit made before this runs is never overwritten. Names, slugs,
-- prices and images are untouched. Re-runnable (a second run matches nothing).

update public.products
set
  description = $$A tan hardbound executive diary, a matching metal ballpoint pen and a stainless steel insulated flask, presented together in a premium gift box for leadership and client gifting.$$,
  long_description = $$The Tan Executive Diary & Flask Gift Set is built for the people a company most wants to thank in person: senior leaders, key clients and long-standing partners. The tan hardbound diary is A5 with 160 ruled pages, so it is used every working day, and the matching metal ballpoint pen keeps the desk set consistent.

The stainless steel insulated flask (approx. 500 ml) moves the gift beyond stationery. It travels to meetings and site visits, which keeps a discreetly branded item in sight long after the gift box is opened.

The warm tan finish suits engraved or printed logos that should look understated rather than promotional. Branding is by logo print or laser engraving, depending on the finish of each component; share your artwork and the team will confirm what each piece can carry.

Orders start at 20 sets. For year-end, festive or milestone gifting, send your recipient count and delivery locations so dispatch can be planned around one list.$$,
  key_features = $$[
    {"title": "Executive tan diary", "description": "A5 hardbound diary with 160 ruled pages in a warm tan finish"},
    {"title": "Matching metal pen", "description": "Metal ballpoint pen chosen to match the diary"},
    {"title": "Insulated travel flask", "description": "Stainless steel insulated flask, approx. 500 ml, for meetings and travel"},
    {"title": "Understated branding", "description": "Logo print or laser engraving, matched to each component's finish"},
    {"title": "Presentation gift box", "description": "All three pieces arrive together in a premium gift box"},
    {"title": "Leadership and client lists", "description": "Sized for senior, client and partner gifting from 20 sets"}
  ]$$::jsonb,
  faqs = $$[
    {"question": "Who is the Tan Executive Diary & Flask Gift Set best suited to?", "answer": "It is positioned for leadership teams, key clients and partners, where a diary, pen and flask together make a more considered gift than a single item."},
    {"question": "What size is the diary and the flask?", "answer": "The tan hardbound diary is approximately A5 with 160 ruled pages. The stainless steel insulated flask holds approximately 500 ml."},
    {"question": "How is our logo applied?", "answer": "By logo print or laser engraving, depending on the finish of each component. Share your artwork and the team will confirm the method for the diary, pen and flask."}
  ]$$::jsonb,
  seo_description = $$Tan executive diary, matching metal pen and 500 ml insulated flask in a premium gift box. Logo print or engraving for leadership and client gifting, from 20 sets.$$,
  updated_at = now()
where slug = 'tan-executive-diary-and-flask-gift-set'
  and long_description like 'This executive Diwali diary and flask gift set brings together%';

update public.products
set
  description = $$A white hardbound notebook, a metal ballpoint pen and a stainless steel insulated flask in a premium gift box: a clean, practical set for employee and team gifting.$$,
  long_description = $$The White Notebook & Flask Gift Set is a clean, practical combination for gifting across a whole team. The white hardbound notebook is A5 with 160 ruled pages, paired with a metal ballpoint pen for everyday notes.

The stainless steel insulated flask (approx. 500 ml) is the piece recipients use most, at the desk, in the car or on the move, which makes it a useful gift rather than a decorative one.

A white finish gives logos and brand colours a neutral background, so the set works for most brand palettes without a custom colour run. Branding is by logo print or laser engraving, depending on the finish of each component.

Orders start at 20 sets, which suits department-wide appreciation, onboarding batches and year-end gifting. Share the recipient count and delivery split to plan a single order across offices.$$,
  key_features = $$[
    {"title": "White hardbound notebook", "description": "A5 notebook with 160 ruled pages in a clean white finish"},
    {"title": "Metal ballpoint pen", "description": "Everyday metal ballpoint pen to complete the desk set"},
    {"title": "Insulated flask", "description": "Stainless steel insulated flask, approx. 500 ml, for daily use"},
    {"title": "Neutral base for any brand", "description": "White finish lets most logo colours stand out without a custom colour run"},
    {"title": "Premium gift box", "description": "Notebook, pen and flask presented together in one box"},
    {"title": "Team-wide gifting", "description": "Practical for department, onboarding and year-end lists from 20 sets"}
  ]$$::jsonb,
  faqs = $$[
    {"question": "What is included in the White Notebook & Flask Gift Set?", "answer": "A white hardbound A5 notebook with 160 ruled pages, a metal ballpoint pen and a stainless steel insulated flask of approximately 500 ml, in a premium gift box."},
    {"question": "Is it suitable for gifting a whole team?", "answer": "Yes. It is a practical everyday set with a 20-set minimum, used for department appreciation, onboarding batches and year-end gifting."},
    {"question": "Will our brand colours work on a white set?", "answer": "White gives most logo colours a neutral background. Branding is by logo print or laser engraving depending on each component's finish; share your artwork to confirm."}
  ]$$::jsonb,
  seo_description = $$White A5 notebook, metal pen and 500 ml insulated flask in a premium gift box. A practical branded set for employee and team gifting, from 20 sets.$$,
  updated_at = now()
where slug = 'white-notebook-and-flask-gift-set'
  and long_description like 'This white notebook and flask corporate gift set brings together%';

update public.products
set
  long_description = $$The Royal Blue Executive Notebook & Pen Gift Set pairs a royal blue soft-touch notebook, crossed by a polished silver metal strip, with a blue metal ballpoint pen finished with a gold-tone tip and clip. Both sit in a black presentation box with a fitted insert, so the set is ready to hand over without extra wrapping.

The ruled pages carry a date line on every page, which suits meeting notes and daily planning rather than a single-year diary format, so the gift stays useful well beyond the season it was given in.

Royal blue with silver and gold-tone accents reads as polished without being loud, which makes the set a fit for client thank-yous, leadership gifting and employee appreciation alike. Logo branding is available on request.

The minimum order is 10 sets, a practical entry point for smaller client lists and team gifting.$$,
  faqs = $$[
    {"question": "What comes in the Royal Blue Executive Notebook & Pen Gift Set?", "answer": "A royal blue notebook with a polished silver metal strip, a blue and gold metal ballpoint pen, and a black presentation gift box with a fitted insert."},
    {"question": "Can the set be branded with our logo?", "answer": "Yes. Logo branding is available on request; share your artwork when you enquire."},
    {"question": "What is the minimum order quantity?", "answer": "The minimum order is 10 sets."}
  ]$$::jsonb,
  updated_at = now()
where slug = 'royal-blue-executive-notebook-pen-gift-set'
  and long_description is null;
