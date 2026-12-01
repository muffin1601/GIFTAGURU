# New Year 2027 Mega Gifting Sale: Implementation Report

Date: 1 Dec 2026 · Status: **built and tested, not committed, not deployed, migration not run**

## 1. The finding that shapes everything

The live catalogue has **no priced single notebooks, pens, diaries or calendars**. All 26 active products are gift sets priced ₹499–₹2,999, and the 2027 diaries and calendars exist only as photos in `public/CALENDERS 2027/`. No genuine ₹99 / ₹129 / ₹159 bundle can be built from approved prices.

As the brief instructed, the kits were therefore created as **unpublished drafts**. They use real campaign photography, list proposed contents and set the offer price at the band price. They have **no original price (so no discount is shown) and stock 0**. They need supplier costing before they can go live (see §6).

Until at least one kit is published with stock, the page shows an honest "offers being prepared" state with diaries, calendars and the quote form. It makes no price claims and shows no countdown.

## 2. What was built

| Area | Delivered |
|---|---|
| Campaign page `/new-year-2027` (same URL) | Shows **only campaign kits at their offer prices**: no other catalogue products. Hero (H1, live "from ₹X + GST" price, Shop Offers / Explore All Kits, IST countdown), cycle status strip, Featured Deals, Shop by Budget cards, sticky category bar (All / ₹99 / ₹129 / ₹159 / Diaries / Calendars / All Gifts link), offer grid grouped as "Shop Under ₹100 / Best Value ₹129 / Premium ₹159", the New Year 2027 banner (`giftabanner.webp`, admin-replaceable) mid-page in the homepage-banner frame, comparison table, budget calculator, Diaries & Calendars 2027 (diary and calendar kits only, shown when any exist), Employee and Client gifting sections, Recently Viewed, trust section, bulk enquiry form, FAQs, closing CTA |
| Kit cards | Image, ₹ band badge, contents, offer price + GST, original price / discount % / savings **only when a verified original exists**, MOQ, real stock, branding, Add to Cart, Buy Now, Quick View, Bulk Enquiry |
| Quick View | Native `<dialog>` (focus trap, Esc, focus return), gallery, contents, specs, MOQ, stock, delivery, branding option, quantity, live totals with GST and delivery, Add / Buy / WhatsApp / Bulk Enquiry. Bottom sheet on phones. Shareable via `?kit=slug` |
| Cart and checkout | Kits are real products, so the **existing** cart, Razorpay checkout, stock reservation, emails and admin order screens are reused. See §4 |
| Mini cart and mobile bar | Drawer over the server cart (change quantity, remove, savings, totals); sticky mobile cart bar that lifts the chat buttons above it |
| Enquiry / CRM | Posts to the existing `/api/leads` (database, sales email, CRM forward server-side) with source **"New Year 2027 Mega Sale"**, kit, quantity, estimated value, branding and customisation. Duplicate protection: the button locks while sending, and the server drops a repeat from the same email for the same kit within 10 minutes |
| WhatsApp | Prefilled with kit, link, quantity, offer price and branding |
| Site-wide promotion | Announcement bar, New Year Offers nav link (desktop and mobile), homepage banner below the hero, product-page link. Each is an admin switch and **shows only while a cycle is live with stock** |
| Admin: Marketing › New Year Offers | Cycle status (current and next, IST, end-now button), performance metrics, kits table, create draft kit, campaign settings (status, 24/48h, recurring, start/final end, hero copy, banner upload, promo switches), optional rotation plans with per-cycle prices, campaign orders and enquiries. Kit editor: contents linked to catalogue products, images (upload or pick from the campaign library), band, offer / verified original price, branding charge, MOQ, stock, status, featured, order, badges, occasions. Gated by the new `campaigns.manage` permission (admin and super_admin); every save is audit-logged and live immediately |
| Analytics | GA4 events via the existing gtag (no PII), plus first-party anonymous events (`/api/campaign/events`) for page views, impressions, budget clicks, quick views, add to cart, buy now, checkout start, WhatsApp, enquiries, calculator, compare and scroll depth. Orders and revenue come from the orders table and count **paid only** |

## 3. Countdown and recurring offers (no cron)

- Each cycle is a stored row (`promo_cycles`) with fixed start and end timestamps, so every visitor and browser counts down to the same instant. Refreshing changes nothing.
- The first request after a cycle ends creates the next one. The next window is computed deterministically and inserted with `ON CONFLICT (campaign_id, sequence) DO NOTHING`, so concurrent requests at the boundary produce exactly one row.
- Quiet periods are skipped on the original grid, so boundaries never drift with traffic. No cycle runs past the final end date. Non-recurring campaigns run a single cycle.
- Optional plans rotate kits and prices: cycle N uses plan ((N − 1) mod count). With no plans, every cycle offers all published kits.
- Honest copy: "Current Offer Cycle Ends In" for renewing cycles, "Offer Ends In" only for the true final cycle, and "New Offer Cycle Is Now Live" for the first two hours of a cycle.
- The countdown is an isolated client component (only it re-renders each second), corrects for device clock skew using the server time, and refreshes the page once at zero.

## 4. Money path changes

- `lib/campaign/service.ts › getKitOffers()` resolves a kit's eligibility and price from the database on **every** cart read and checkout. It is never cached.
- **Cart**: kit lines are repriced to the live cycle. An ended kit is flagged and blocks checkout. A kit outside the cycle cannot be added.
- **create-order**: rejects ended kits, charges offer price + branding (when sold), and snapshots campaign, cycle and offer price into the order line. A new `expectedTotal` guard returns 409 **before anything is reserved** if the total changed since the customer saw it, and the checkout page refreshes to show the new figures.
- Paid branding: new `logoBranding` line flag. It is added to the cart-line hash only when true, so all existing cart lines keep their identity (tested). It creates a customisation request so the team collects the artwork.
- Existing duplicate-order protection, webhook idempotency and signature verification are reused unchanged.
- **Deploy safety**: campaign tables are only queried for products tagged `promo-kit`. Normal carts and checkouts never touch them, so deploying before the migration cannot break purchases.

## 5. Database (additive only): `supabase/migrations/0024_new_year_mega_sale.sql`

- New tables: `promo_campaigns`, `promo_kits`, `promo_kit_items`, `promo_cycle_plans`, `promo_cycle_plan_kits`, `promo_cycles`, `promo_events`. RLS is enabled with no public policies (server-only access).
- Seeds: 1 draft campaign and 8 draft kit products (`promo-kit` tag, variant, inventory 0, images, contents).
- No existing table or column is altered. **Not run.** Review, then `npm run db:migrate`.

## 6. Draft kits awaiting approval (contents and prices UNVERIFIED)

| Band | Kit | Proposed contents | Image |
|---|---|---|---|
| ₹99 | 2027 Desk Calendar – Focus Edition | desk calendar | CALENDERS 2027/1 |
| ₹99 | 2027 Illustrated Desk Calendar | desk calendar | CALENDERS 2027/6 |
| ₹99 | 2027 Botanical Desk Calendar | desk calendar | CALENDERS 2027/7 |
| ₹129 | 2027 Diary & Pen Combo | diary with pen loop, ballpoint pen | 2027 diary (3) |
| ₹129 | 2027 Strap Diary & Pen Combo | strap diary, ballpoint pen | 2027 diary (1) |
| ₹159 | 2027 Planner & Diary Set | spiral planner, textured diary | calender_diary set |
| ₹159 | Executive 2027 Diary Gift Box | schedule notebook, metal-finish pen, gift box | 2027 diary (2) |
| ₹159 | 2027 Name-Plate Diary | tan diary with name plate | 2027 diary (4) |

All have MOQ 10 (a placeholder), stock 0, no original price and no branding charge. The ₹159 diary boxes may not be costable at that price; confirm with the supplier or archive them.

## 7. SEO

- Same URL. Title "New Year Corporate Gifts 2027 from ₹99 | Giftaguru" and the suggested description, but **prices appear only while kits are live at those prices**; otherwise neutral copy is used.
- One H1 with an H2/H3/H4 outline, the canonical with query strings stripped (`?kit=` and UTMs do not create duplicates), Open Graph with the share image, Breadcrumb, CollectionPage, ItemList and FAQPage JSON-LD.
- **Product JSON-LD is deliberately omitted**: kits have no standalone pages, and Google's Product rich results are for single-product pages.
- Kits are excluded from `/shop`, categories, search and the product sitemap. The kit product URL redirects (307) to the campaign page. `/new-year-2027` stays in the sitemap.

## 8. Testing (what actually ran)

- `npm test`: **97/97** (22 new: cycle scheduling, boundary race determinism, gaps, final end, rotation, IST, pricing and GST rounding identical to checkout, quantity rules, cart-hash stability, admin validation, permissions). `tsc` clean, ESLint clean, `npm run build` passes, SEO validator unchanged (one pre-existing `/diwali-2026` note).
- Browser, real page against the live database (migration not run): renders the honest fallback, nav shows "New Year 2027", and home, shop, a product, the cart and the sitemap all return 200. Checkout and admin redirect to sign-in.
- Browser, temporary fixture page (8 fixture kits, live cycle; deleted afterwards):
  - Filters and budget cards; sticky bar sits directly under the header.
  - Quick view opens from the URL with focus in, Esc closes it, and focus returns.
  - Totals: 25 × ₹159 + ₹500 branding + ₹806 GST = ₹5,281. MOQ and the 99-kit online limit block purchase.
  - WhatsApp message content; enquiry payload with `/api/leads` intercepted (one request on a double click, correct estimate, attribution and prefill).
  - Add to Cart server rejection path, with no database writes.
- Widths 320, 375, 390, 768, 1024 and 1440: no horizontal overflow; H1, price and CTA above the fold at 320×640; the mobile bar never overlaps the chat buttons.
- Bugs found and fixed during testing: hydration mismatch in the WhatsApp link, an invalid phone `pattern` regex that silently disabled validation, budget-card text overlap, a two-line button on phones, branding un-ticking when the calculator quantity changed, an extra error log on every page view before migration, and contrast and label mismatches.

**Lighthouse (mobile, production build, local):**

| Page | Perf | A11y | Best practices | SEO | LCP | CLS | TBT |
|---|---|---|---|---|---|---|---|
| Live-offer UI (fixture) | 92 | 97 | 100 | n/a (noindex) | 3.3s | 0 | 100ms |
| Real page (no-offers state) | 77 | 96 | 100 | 100 | 5.9s | 0 | 110ms |

The LCP gap is server response time (1,020ms vs 510ms) from this office's round-trips to the Singapore database, not page weight (image load delay was 10–18ms). Production numbers depend on host-to-database latency and were **not measured**. The remaining contrast items come from the shared `ProductCard` component, which was left unchanged.

## 9. Not verified / blockers

1. **Migration not run**, so nothing against Postgres has been exercised: cycle activation insert, admin saves, kit publishing, campaign analytics queries. Run 0024, ideally on a Supabase branch first.
2. **Razorpay test-mode checkout of a kit not run.** Local `.env` has `rzp_live_` keys, so I did not risk a real charge. Switch to `rzp_test_` locally and run one kit order through payment, failure and webhook.
3. **Kits need costing** (§6) before anything can be published.
4. **GST invoices are not claimed**: the system shows GST but has no invoice generation or GSTIN capture. Confirm the business policy before adding that claim.
5. No testimonials or client logos were used (authorisation could not be verified).
6. Analytics events and abandonment are approximate (anonymous ids, beacons can be blocked). Revenue is exact (paid orders).

## 10. Managing offers (for the marketing team)

1. Admin › Marketing › **New Year Offers**.
2. Open a kit › set contents, price (at or below its band), stock and images › add a *verified* original price only if one exists › set status to **Published** › Save.
3. In **Campaign settings**: choose 24h or 48h, keep "start a new cycle automatically" on, set the start and final end (IST), turn on the promotions, set status to **Published** › Save. It is live on the next page view.
4. Optional: add **rotation plans** to vary kits and prices between cycles.
5. **Preview (incl. drafts)** shows unpublished kits to admins only. **End this cycle now** starts the next cycle immediately.
6. Watch **Performance**, **Campaign orders** and **Campaign enquiries** on the same page.

## Files

New: `supabase/migrations/0024_new_year_mega_sale.sql`, `lib/campaign/{engine,service,track,constants}.ts`, `lib/validations/campaign.ts`, `lib/actions/campaign-admin.ts`, `lib/admin/campaign-analytics.ts`, `app/api/campaign/events/route.ts`, `app/admin/campaigns/page.tsx`, `app/admin/campaigns/kits/[id]/page.tsx`, `components/admin/campaign/KitItemsEditor.tsx`, `components/campaign/{CampaignLanding,CampaignShop,KitCard,KitQuickView,KitBrowser,CompareKits,BudgetCalculator,CampaignEnquiryForm,MiniCart,RecentlyViewed,Countdown,CampaignPromos}.tsx`, `tests/campaign.test.ts`.

Modified: `app/new-year-2027/page.tsx`, `app/api/razorpay/create-order/route.ts`, `app/api/leads/route.ts`, `app/layout.tsx`, `app/page.tsx`, `app/products/[slug]/page.tsx`, `app/sitemap.ts`, `app/globals.css` (scoped additions), `lib/cart/{service,types,customization}.ts`, `lib/validations/{cart,lead}.ts`, `lib/data/products.ts`, `lib/analytics/ga4.ts`, `lib/auth/permissions.ts`, `prisma/schema.prisma`, `components/cart/{CartProvider,CartPageClient,CheckoutClient}.tsx`, `components/layout/Header.tsx`, `components/home/CorporateHomepage.tsx`, `components/lead/FloatingCommunication.tsx` (hook class only), `components/admin/AdminShell.tsx`.

## Update (1 Dec 2026, owner decisions)

- Migrations 0023 and 0024 were run on the live database. The campaign and all 8 kits are **published**: ₹99 / ₹129 / ₹159 per kit, stock 500 each, MOQ 10, 48-hour cycles until 31 Jan 2027. The page shows to everyone with no login. The code is still **not deployed**.
- **Prices are shown without GST or delivery on the campaign page** (cards, quick view, calculator, comparison, mini cart, hero, FAQs). GST and delivery are calculated and shown **at checkout only**; the checkout and server charge are unchanged. The standard `/cart` page (site-wide) still shows its existing GST breakdown.
- Engagement: the live countdown stays visible while browsing (sticky category bar on desktop, mobile purchase bar), the mini cart leads straight to Checkout, and a new **"Stayed 1+ minute"** metric (60 seconds of visible time, anonymous) appears in admin › New Year Offers › Performance.
- **MOQ is 10 for every offer kit but is not shown anywhere on the campaign page** (cards, quick view, comparison, calculator, FAQs). It is still enforced: quantity pickers cannot go below 10, Add to Cart / Buy Now add 10, and the cart and checkout reject anything lower.
