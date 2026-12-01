-- New Year 2027 Mega Gifting Sale: promotional campaigns, purchasable kits and
-- server-controlled recurring offer cycles.
--
-- ADDITIVE ONLY. No existing table or column is altered or dropped. Every
-- object is created with IF NOT EXISTS / ON CONFLICT so the file can be re-run.
--
-- Design notes
-- * A kit IS a row in public.products (with a variant + inventory), so the
--   existing cart, Razorpay checkout, inventory reservation, order emails and
--   admin order screens all work for kits unchanged. promo_kits adds the
--   campaign-specific facts: price band, offer price, verified original price,
--   branding charge, contents and badges.
-- * Kit products carry the occasion tag 'promo-kit'. Storefront listings
--   exclude that tag so a kit is only ever sold through the campaign page,
--   where its price is resolved against the live offer cycle.
-- * promo_cycles rows are created lazily by the first request that finds no
--   cycle covering "now" (see lib/campaign/service.ts). The unique
--   (campaign_id, sequence) constraint plus ON CONFLICT DO NOTHING makes that
--   race-safe without a cron job: concurrent requests compute the identical
--   row and only one insert lands.
-- * Every table is read and written by the server (Prisma, service role).
--   RLS is enabled with no public policies, so the anon/authenticated
--   PostgREST roles cannot read or modify any of it directly.
--
-- Seed data: ONE draft campaign and EIGHT draft kits. Nothing is published.
-- The live catalogue has no individual notebooks, pens, diaries or calendars
-- with approved costing (every active product is a gift set priced
-- Rs 499-2,999), so kit contents, offer prices and stock below are PROPOSALS
-- for admin review. Original price is left NULL so no discount is ever shown
-- until an admin enters a verified figure. Inventory is 0 until set.

create table if not exists public.promo_campaigns (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  cycle_hours integer not null default 48 check (cycle_hours in (24, 48)),
  is_recurring boolean not null default true,
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  hero_title text,
  hero_subtitle text,
  hero_image_url text,
  announcement_text text,
  show_announcement boolean not null default true,
  show_nav_link boolean not null default true,
  show_home_banner boolean not null default true,
  show_product_promo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint promo_campaigns_window check (ends_at is null or ends_at > starts_at)
);

create table if not exists public.promo_kits (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.promo_campaigns(id) on delete cascade,
  -- Restrict: a kit's product row carries order history and must not vanish.
  product_id uuid not null unique references public.products(id) on delete restrict,
  price_band integer not null check (price_band in (99, 129, 159)),
  offer_price numeric(10, 2) not null check (offer_price > 0),
  -- NULL until an admin enters a price the kit has genuinely been sold at.
  original_price numeric(10, 2),
  -- NULL means logo branding is not sold online for this kit (enquiry only).
  branding_charge numeric(10, 2) check (branding_charge is null or branding_charge >= 0),
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  is_featured boolean not null default false,
  sort_order integer not null default 0,
  badges text[] not null default '{}',
  occasions text[] not null default '{}',
  admin_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint promo_kits_original_above_offer check (original_price is null or original_price > offer_price)
);

create index if not exists promo_kits_campaign_idx on public.promo_kits (campaign_id, status, sort_order);

create table if not exists public.promo_kit_items (
  id uuid primary key default gen_random_uuid(),
  kit_id uuid not null references public.promo_kits(id) on delete cascade,
  -- Optional link to a catalogue product; the label is what customers see.
  product_id uuid references public.products(id) on delete set null,
  label text not null,
  quantity integer not null default 1 check (quantity > 0),
  sort_order integer not null default 0
);

create index if not exists promo_kit_items_kit_idx on public.promo_kit_items (kit_id, sort_order);

-- Optional rotation. With no plans, every cycle offers every published kit at
-- its own offer price. With plans, cycle N uses plan ((N - 1) mod plan count).
create table if not exists public.promo_cycle_plans (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.promo_campaigns(id) on delete cascade,
  position integer not null,
  label text not null,
  headline text,
  created_at timestamptz not null default now(),
  unique (campaign_id, position)
);

create table if not exists public.promo_cycle_plan_kits (
  plan_id uuid not null references public.promo_cycle_plans(id) on delete cascade,
  kit_id uuid not null references public.promo_kits(id) on delete cascade,
  -- NULL means "use the kit's own offer price" in this cycle.
  offer_price numeric(10, 2) check (offer_price is null or offer_price > 0),
  primary key (plan_id, kit_id)
);

create table if not exists public.promo_cycles (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.promo_campaigns(id) on delete cascade,
  sequence integer not null check (sequence > 0),
  plan_id uuid references public.promo_cycle_plans(id) on delete set null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint promo_cycles_window check (ends_at > starts_at),
  unique (campaign_id, sequence)
);

create index if not exists promo_cycles_lookup_idx on public.promo_cycles (campaign_id, sequence desc);

-- First-party campaign analytics. No PII: `visitor` is a random id minted in
-- the browser, never an email, phone, name or IP.
create table if not exists public.promo_events (
  id bigserial primary key,
  campaign_id uuid not null references public.promo_campaigns(id) on delete cascade,
  cycle_id uuid references public.promo_cycles(id) on delete set null,
  kit_id uuid references public.promo_kits(id) on delete set null,
  event text not null,
  value numeric(12, 2),
  visitor text,
  created_at timestamptz not null default now()
);

create index if not exists promo_events_campaign_time_idx on public.promo_events (campaign_id, created_at);
create index if not exists promo_events_event_idx on public.promo_events (campaign_id, event);

-- updated_at maintenance, reusing the project's existing trigger function.
drop trigger if exists promo_campaigns_set_updated_at on public.promo_campaigns;
create trigger promo_campaigns_set_updated_at before update on public.promo_campaigns
  for each row execute function public.set_updated_at();
drop trigger if exists promo_kits_set_updated_at on public.promo_kits;
create trigger promo_kits_set_updated_at before update on public.promo_kits
  for each row execute function public.set_updated_at();

alter table public.promo_campaigns enable row level security;
alter table public.promo_kits enable row level security;
alter table public.promo_kit_items enable row level security;
alter table public.promo_cycle_plans enable row level security;
alter table public.promo_cycle_plan_kits enable row level security;
alter table public.promo_cycles enable row level security;
alter table public.promo_events enable row level security;

-- ---------------------------------------------------------------------------
-- Seed: draft campaign
-- ---------------------------------------------------------------------------
insert into public.promo_campaigns
  (slug, name, status, cycle_hours, is_recurring, starts_at, ends_at, hero_title, hero_subtitle, hero_image_url, announcement_text)
values
  ('new-year-2027', 'New Year 2027 Mega Gifting Sale', 'draft', 48, true,
   now(), '2027-01-31 23:59:59+05:30',
   'Big Celebrations. Small Prices.',
   'Ready-to-gift New Year kits for employees, clients and events. Discover more, gift more, spend less.',
   '/giftabanner.webp',
   'New Year 2027 Mega Sale – Gifting Kits Starting at ₹99')
on conflict (slug) do nothing;

-- ---------------------------------------------------------------------------
-- Seed: draft kits (products are DRAFT, kits are DRAFT, inventory is 0)
-- ---------------------------------------------------------------------------
insert into public.products
  (slug, name, description, category_id, base_price, compare_at_price, is_customizable, min_order_quantity, occasion_tags, status, is_featured)
select src.slug, src.name, src.description, (select id from public.categories where slug = 'office-stationery'),
       src.band, null, true, 10, array['promo-kit', 'new-year-2027'], 'draft', false
from (
  values
    ('new-year-2027-desk-calendar-focus-kit', '2027 Desk Calendar – Focus Edition', 99,
      'A 2027 tent-style desk calendar with the Focus · Idea · Achieve cover, ready for logo branding on bulk orders.'),
    ('new-year-2027-illustrated-desk-calendar-kit', '2027 Illustrated Desk Calendar', 99,
      'An illustrated 2027 desk calendar for employee, student and event gifting.'),
    ('new-year-2027-botanical-desk-calendar-kit', '2027 Botanical Desk Calendar', 99,
      'A botanical-theme 2027 desk calendar for clients, employees and promotional campaigns.'),
    ('new-year-2027-diary-and-pen-combo', '2027 Diary & Pen Combo', 129,
      'A 2027 diary with a matching pen held in a pen loop on the cover.'),
    ('new-year-2027-strap-diary-and-pen-combo', '2027 Strap Diary & Pen Combo', 129,
      'A two-tone 2027 diary with a magnetic strap, paired with a ballpoint pen.'),
    ('new-year-2027-calendar-and-diary-set', '2027 Planner & Diary Set', 159,
      'A 2027 spiral planner paired with a textured 2027 diary.'),
    ('new-year-2027-executive-diary-gift-box', 'Executive 2027 Diary Gift Box', 159,
      'A 2027 schedule notebook and pen presented in a black gift box, with name personalisation shown.'),
    ('new-year-2027-name-plate-diary', '2027 Name-Plate Diary', 159,
      'A tan 2027 diary with a strap and a metal name plate for personalisation.')
) as src(slug, name, band, description)
on conflict (slug) do nothing;

insert into public.product_variants (product_id, name, sku, is_default)
select p.id, 'Standard', src.sku, true
from (
  values
    ('new-year-2027-desk-calendar-focus-kit', 'GG-NY27-01-STD'),
    ('new-year-2027-illustrated-desk-calendar-kit', 'GG-NY27-02-STD'),
    ('new-year-2027-botanical-desk-calendar-kit', 'GG-NY27-03-STD'),
    ('new-year-2027-diary-and-pen-combo', 'GG-NY27-04-STD'),
    ('new-year-2027-strap-diary-and-pen-combo', 'GG-NY27-05-STD'),
    ('new-year-2027-calendar-and-diary-set', 'GG-NY27-06-STD'),
    ('new-year-2027-executive-diary-gift-box', 'GG-NY27-07-STD'),
    ('new-year-2027-name-plate-diary', 'GG-NY27-08-STD')
) as src(slug, sku)
join public.products p on p.slug = src.slug
on conflict (sku) do nothing;

-- The seed runs as several statements so each later step can see the rows the
-- previous one wrote (a single CTE cannot read its own inserts).
insert into public.inventory (variant_id, quantity_available, quantity_reserved)
select v.id, 0, 0
from public.product_variants v
where v.sku like 'GG-NY27-%'
on conflict (variant_id) do nothing;

insert into public.product_images (product_id, variant_id, url, alt_text, sort_order)
select p.id, v.id, img.url, p.name || ' – image ' || img.ord, img.ord - 1
from (
  values
    ('new-year-2027-desk-calendar-focus-kit', array['/CALENDERS 2027/1/Initial.webp', '/CALENDERS 2027/1/2.webp', '/CALENDERS 2027/1/3.webp', '/CALENDERS 2027/1/4.webp']),
    ('new-year-2027-illustrated-desk-calendar-kit', array['/CALENDERS 2027/6/G-01_1791796940.jpg', '/CALENDERS 2027/6/G-02_1791796940.jpg', '/CALENDERS 2027/6/G-03_1791796940.jpg']),
    ('new-year-2027-botanical-desk-calendar-kit', array['/CALENDERS 2027/7/S-01_1791797062.jpg', '/CALENDERS 2027/7/S-03_1791797062.jpg']),
    ('new-year-2027-diary-and-pen-combo', array['/CALENDERS 2027/2027 diary (3).jpg']),
    ('new-year-2027-strap-diary-and-pen-combo', array['/CALENDERS 2027/2027 diary (1).jpg']),
    ('new-year-2027-calendar-and-diary-set', array['/CALENDERS 2027/calender_diary set (1).webp', '/CALENDERS 2027/calender_diary set (2).webp', '/CALENDERS 2027/calender_diary set (3).webp', '/CALENDERS 2027/calender_diary set (4).webp']),
    ('new-year-2027-executive-diary-gift-box', array['/CALENDERS 2027/2027 diary (2).jpg']),
    ('new-year-2027-name-plate-diary', array['/CALENDERS 2027/2027 diary (4).jpg'])
) as src(slug, urls)
join public.products p on p.slug = src.slug
join public.product_variants v on v.product_id = p.id and v.is_default
cross join lateral unnest(src.urls) with ordinality as img(url, ord)
where not exists (select 1 from public.product_images existing where existing.product_id = p.id);

insert into public.promo_kits (campaign_id, product_id, price_band, offer_price, status, sort_order, occasions, admin_notes)
select c.id, p.id, src.band, src.band, 'draft', src.position, src.occasions,
       'System-proposed draft. Contents, offer price, MOQ and stock are UNVERIFIED: confirm costing with the supplier, set stock, then publish.'
from (
  values
    (1, 'new-year-2027-desk-calendar-focus-kit', 99, array['employees', 'events', 'promotions']),
    (2, 'new-year-2027-illustrated-desk-calendar-kit', 99, array['employees', 'students', 'events']),
    (3, 'new-year-2027-botanical-desk-calendar-kit', 99, array['clients', 'employees', 'promotions']),
    (4, 'new-year-2027-diary-and-pen-combo', 129, array['employees', 'clients']),
    (5, 'new-year-2027-strap-diary-and-pen-combo', 129, array['employees', 'clients']),
    (6, 'new-year-2027-calendar-and-diary-set', 159, array['employees', 'clients', 'partners']),
    (7, 'new-year-2027-executive-diary-gift-box', 159, array['clients', 'partners', 'leadership']),
    (8, 'new-year-2027-name-plate-diary', 159, array['clients', 'leadership'])
) as src(position, slug, band, occasions)
join public.products p on p.slug = src.slug
cross join (select id from public.promo_campaigns where slug = 'new-year-2027') c
on conflict (product_id) do nothing;

insert into public.promo_kit_items (kit_id, label, quantity, sort_order)
select k.id, item.label, 1, item.ord - 1
from (
  values
    ('new-year-2027-desk-calendar-focus-kit', array['2027 desk calendar (Focus · Idea · Achieve design)']),
    ('new-year-2027-illustrated-desk-calendar-kit', array['2027 illustrated desk calendar']),
    ('new-year-2027-botanical-desk-calendar-kit', array['2027 botanical desk calendar']),
    ('new-year-2027-diary-and-pen-combo', array['2027 diary with pen loop', 'Ballpoint pen']),
    ('new-year-2027-strap-diary-and-pen-combo', array['2027 two-tone strap diary', 'Ballpoint pen']),
    ('new-year-2027-calendar-and-diary-set', array['2027 spiral planner', '2027 textured diary']),
    ('new-year-2027-executive-diary-gift-box', array['2027 schedule notebook', 'Metal-finish pen', 'Black gift box']),
    ('new-year-2027-name-plate-diary', array['2027 tan diary with name plate'])
) as src(slug, labels)
join public.products p on p.slug = src.slug
join public.promo_kits k on k.product_id = p.id
cross join lateral unnest(src.labels) with ordinality as item(label, ord)
where not exists (select 1 from public.promo_kit_items existing where existing.kit_id = k.id);
