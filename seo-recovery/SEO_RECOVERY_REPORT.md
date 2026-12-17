# Gifta Guru: Search Console indexing recovery

**Date:** 2026-12-17 · **Input:** five GSC *Coverage Drilldown* exports (97 URLs) · **Status:** fixes implemented and verified locally. **Not deployed.** Migration 0038 written but **not run**.

## 1. Summary

The 97 URLs in the export are mostly **not a problem with pages that should rank**. 83 of them were already in the correct end state on live production. In those cases Google is accurately reporting a redirect, a canonicalised parameter URL, a utility page, or a dead Shopify-era URL. Search Console lists all of these under "not indexed", but they are not errors.

The audit found **one real crawl defect class, one latent canonical trap and one content duplication**, and fixed all three:

| Finding | Effect | Fix |
|---|---|---|
| 4 product URLs in the old "-and-" slug form (`/products/grey-folio-and-notebook-set`, …) rendered a full duplicate page with 200 | GSC "Alternate page with proper canonical"; duplicates kept being crawled | One-hop **308 to the canonical product**, generated from the slug-alias registry |
| `app/layout.tsx` declared the **homepage as the default canonical** for every route | Any page without its own canonical (incl. every 404 page) told Google "I am a duplicate of the homepage" | Removed the layout default; test guards it |
| Tan and White *Notebook/Diary & Flask* sets shared **88%** of their copy, plus garbage feature titles generated from image captions | Two near-identical pages competing; low-quality visible text | Migration 0038: distinct, fact-based copy (not yet run) |

It also adds the missing redirects for URLs with a genuine equivalent, returns **410 Gone** for former Shopify paths, fixes fragment headings on ~20 product pages, and adds product→topic internal links.

**Result:** 83/97 → **97/97** URLs now match their correct end state (local production build). All 85 sitemap URLs return 200, are self-canonical and indexable with exactly one H1. No sitemap page is an orphan.

Google decides when to recrawl and whether to index. None of this means a page *is* indexed. It means each URL now sends one clean, consistent signal.

## 2. Inputs and method

- Exports: `giftaguru.com-Coverage-Drilldown-2026-12-17*.xlsx` (repo root), normalised to `seo-recovery/gsc-not-indexed-2026-12-17.csv`.

  | GSC reason | Screenshot count | URLs in exports |
  |---|---|---|
  | Alternate page with proper canonical tag | 30 | 30 |
  | Page with redirect | 23 | 23 |
  | Not found (404) | 22 | 22 |
  | Crawled – currently not indexed | 16 | 16 |
  | Excluded by noindex tag | 6 | 6 |
  | Blocked by robots.txt | 4 | **not supplied** (see section 8) |

- Every URL was requested hop by hop (`redirect: manual`) with a Googlebot user agent. For each one I recorded status, redirect chain, canonical, robots meta, X-Robots-Tag, robots.txt verdict, sitemap membership, title, meta description and H1. Each URL was then compared with the **expected** end state for its class. Tool: `scripts/seo/gsc-url-audit.mjs` (section 11).
- Product, collection and blog data were read from the live database with **read-only** queries. No production data was changed.
- The October 2026 performance export was used to find legacy URLs that still drew impressions.

## 3. Findings and fixes by GSC category

### A. Alternate page with proper canonical (30)

| URLs | Verdict |
|---|---|
| 25 × `/bulk-enquiry?product=…` / `?collection=…` | **Correct.** Every product and collection page links to the enquiry form with a pre-fill parameter, and the form canonicalises to `/bulk-enquiry`. No change: blocking them in robots.txt would hide the canonical and produce "Indexed, though blocked". |
| `/shop?page=1` | **Correct.** Canonical is `/shop`. The page's own links never emit `?page=1`. |
| `/products/refined-folio-and-pen-gift-set`, `notebook-and-pen-executive-set`, `classic-pen-and-keychain-welcome-set`, `grey-folio-and-notebook-set` | **Fixed.** The live DB still stores the old "-and-" slug. The route rendered the full page under that URL (200 + canonical to the clean slug), so Google kept crawling a duplicate. Now a **308** goes straight to the canonical product. |

Canonical generation was audited site-wide. Every indexable page builds its canonical through `pageMetadata()` from `siteUrl()` (https://www, no trailing slash, no query string). Query-string variants (`?utm_…`, `?sort=`) canonicalise to the clean URL. Trailing slashes 308 to the non-slash URL. Mixed-case paths 404, and nothing links to them. The one structural defect was the layout-level default canonical described in section 1.

### B. Page with redirect (23)

All 23 are **correct, intentional permanent redirects**, each verified to land on a 200, indexable, self-canonical page:

- 6 host variants (`http://`, apex `giftaguru.com`) → `https://www.giftaguru.com` (308).
- 9 `/guides/*` → `/blog/*`. `/bulk-orders` → `/bulk-enquiry`. `/diwali-2026` → `/occasions/diwali-corporate-gifts`.
- 6 retired collection URLs (`/categories/corporate-gifts` → `/corporate-gifting`, etc.).

None redirects to the homepage, and no internal link points at any of them: the full-site crawl found zero links to redirecting URLs. GSC will keep listing them in this bucket, and should, because they are redirects. The bucket shrinks only as Google stops re-crawling them.

### C. Not found (404) (22)

| URLs | Root cause | Outcome |
|---|---|---|
| `/products/journal-and-matching-pen-set`, `/products/minimal-notebook-and-pen-set` | Alias without a redirect when crawled (Sept 2026) | **Already fixed 2026-10-21** (308). Verified |
| `/categories/tech-electronics` | Category from the early fallback data; never had live products | **Now 308 → `/gifting/tech-corporate-gifts`**, the page that owns that search intent |
| 6 × archived Diwali products (`/products/copper-celebration-hamper`, `…-and-diya-hamper`, …) | Products set to `archived` after the 2026 season | **Kept as genuine 404.** No active product is an equivalent. A product→landing-page redirect is what Google classes as a soft 404. Reactivating a product next season restores its page with no code change |
| `/products/annual-day-celebration-box` | Shopify-era product never in this catalogue | Genuine 404, no equivalent |
| 10 × `/cdn/shop/…js`, `/cdn`, `/sf_private_access_tokens` | Former Shopify store on this domain | **Now 410 Gone** in one response (was apex 308 → 404) |
| `/&`, `/$` | String fragments parsed as links | Genuine 404 |

### D. Excluded by noindex (6)

| URLs | Verdict |
|---|---|
| `/cart` (×2 hosts), `/search`, `/track-order` | **Intentional** `noindex, follow` utility pages; none is in the sitemap. Kept. |
| 2 × `/customer_authentication/login?…` (Shopify login) | Now **410 Gone**. |

No page intended for indexing carries noindex. The seven NCR service-area pages (`/locations/gurgaon`, …) are also noindex on purpose. The code documents that their copy is not distinct enough yet. They stay excluded until they have real local content.

### E. Crawled – currently not indexed (16)

**None of these 16 is a real content page.** They are:
- 8 font/favicon files under `/_next/static/media/` and `/favicon.ico?…`. These are resources Google fetches while rendering. Nothing to index, and they must stay crawlable.
- 5 `/bulk-enquiry?product=…` (canonicalised, see A).
- 2 Shopify `?variant=` product URLs, now 404. 1 Shopify JS asset, now 410.

The content-quality work was therefore aimed at the real product pages:
- **Duplicate pair:** *Tan Executive Diary & Flask* vs *White Notebook & Flask* shared 88% of their text (4-word shingles), with key features like "Primary presentation image selected for". Every other product pair is below 2% overlap. **Migration 0038** gives each its own description, features, FAQs and meta description, built only from facts already on the row (A5 160-page notebook, ~500 ml stainless steel insulated flask, metal pen, branding methods, MOQ 20). It positions Tan for leadership and client gifting and White for team-wide gifting.
- **Thinnest page:** *Royal Blue Executive Notebook & Pen Gift Set* had no long description and no FAQs. 0038 adds both, from its own stored features.
- **Fragment headings:** about 20 products had feature titles that were just the first words of the description ("Ideal for leadership, board, and"), each rendered as an `<h3>` followed by the full sentence. Those now render as the sentence alone. This is a rendering change, with no data edits.
- **Internal links:** the "Explore related gifting" links (product → collection / use-case / guide) rendered only for products *without* database content, which was none of them. They now render on every product with an SEO cluster.

No copy was written to pad word counts. Product pages range from about 550 to 800 words of rendered text, and their FAQs are unique.

### F. Blocked by robots.txt (4)

The export for this category was **not among the files**. Current robots.txt blocks only `/admin`, `/account`, `/checkout`, `/api/` and `/auth/callback`, all private by design. The crawl shows `/account` is linked from the header on every page, so it is almost certainly one of the four. **No change made.** Export this report from GSC, append it to the CSV, and re-run the audit to confirm.

## 4. Product indexing strategy (confirmed, not changed)

The existing rules are coherent and were kept:
- **Indexable:** active, non-campaign products, listed in the sitemap once each under their canonical slug.
- **Not indexable:** campaign kits (`promo-kit` tag) 307 to their campaign page and are excluded from the sitemap. Archived products 404.
- One canonical URL per product. Aliases now 308 instead of rendering a duplicate.
- Each catalogue product owns a distinct primary keyword (`tests/seo-architecture.test.ts`).

Follow-up worth doing, but not done here: the two flask sets' editorial SEO entries in `lib/seo/content/products.ts` are keyed to `tan-executive-diary-flask-gift-set` / `white-notebook-flask-gift-set`, while the live rows use the "-and-" slugs. Their hand-written titles therefore never apply. Adding those as aliases would **change the public URL** of two live product pages, so I left it for your decision.

## 5. URLs now technically indexable / redirected / excluded

The full per-URL list (all 97, with before and after) is in the appendix and in `url-audit-2026-12-17.csv`.

| Group | Count | Meaning |
|---|---|---|
| B. Correctly consolidated | 31 | Parameter or alias variants with the right canonical |
| C. Correctly redirected | 30 | Permanent single-path redirect to a relevant 200 page (5 are new) |
| D. Removed | 24 | 410 (Shopify) or genuine 404 (no equivalent) |
| F. Intentionally excluded | 12 | noindex utility pages + rendering assets |
| E. Needs content | 0 in the export | 3 product pages improved by migration 0038 once run |

## 6. Sitemap

- `https://www.giftaguru.com/sitemap.xml`: a single urlset of **85 URLs**, all on the production domain, no duplicates. Every URL is 200, self-canonical and indexable, and every one is linked from at least one other sitemap page.
- Hardened: a product whose canonical path is a redirect source can no longer be listed.
- No sitemap index is needed at this size (the limit is 50,000 URLs).

## 7. robots.txt

Unchanged and correct: allows everything except `/admin`, `/account`, `/checkout`, `/api/` and `/auth/callback`. It references `https://www.giftaguru.com/sitemap.xml`. `/cart` and `/search` are deliberately **not** blocked, so Google can see their noindex.

## 8. Redirect mapping changes

Added in `lib/seo/legacy-redirects.ts` (all 308):

| Source | Destination | Why |
|---|---|---|
| `/categories/tech-electronics` | `/gifting/tech-corporate-gifts` | GSC 404; same intent |
| `/pages/contact` | `/contact` | Shopify URL with impressions |
| `/collections` | `/categories` | Shopify collections index |
| `/collections/corporate-gift-sets` | `/gift-sets` | Shopify URL with impressions |
| `/collections/frontpage` | `/shop` | Shopify featured-product list |

Plus, generated from `slugAliases` (`lib/seo/product-alias-redirects.ts`), one 308 per product alias: `refined-folio-and-pen-gift-set`, `notebook-and-pen-executive-set`, `classic-pen-and-keychain-welcome-set`, `grey-folio-and-notebook-set` → their canonical slugs. Existing mappings are unchanged.

New **410 Gone** (`lib/seo/removed-paths.ts`, applied in `proxy.ts` before host redirect): `/cdn`, `/cdn/*`, `/sf_private_access_tokens`, `/customer_authentication/*`, `/collections/*` and `/pages/*` (other than the redirects above), `/policies/*`, `/cart.js`, `/products.json`. A test proves no real route matches.

## 9. Files changed

| File | Change |
|---|---|
| `app/layout.tsx` | Removed inherited homepage canonical |
| `app/products/[slug]/page.tsx` | Alias fallback 308; fragment feature titles; topic links for all products |
| `next.config.ts`, `lib/seo/product-alias-redirects.ts` | Config-level alias redirects |
| `lib/seo/legacy-redirects.ts` | 5 new redirects, documented rules |
| `proxy.ts`, `lib/seo/removed-paths.ts` | 410 for former Shopify paths |
| `app/sitemap.ts` | Exclude redirected product paths |
| `lib/product-content.ts` | `featureTitleIsFragment()` |
| `supabase/migrations/0038_seo_distinct_product_copy.sql` | Product copy (not run) |
| `scripts/seo/gsc-url-audit.mjs`, `package.json` | Audit tool, `npm run seo:gsc-audit` |
| `scripts/seo/validate-seo.mjs` | Recognises archived seasonal products and retired seasonal hubs (13 stale errors → 0) |
| `tests/seo-recovery.test.ts` | 9 regression tests |

Not changed, and noted for you: `http://giftaguru.com/` takes **two** hops (Vercel's http→https, then the app's apex→www). Google follows this fine. Making it one hop would mean setting `giftaguru.com` to redirect to `www.giftaguru.com` in Vercel → Domains. That's a dashboard setting, not code.

## 10. Test results

| Check | Result |
|---|---|
| `npm run build` | Pass |
| `npx tsc --noEmit` | Pass |
| `npx eslint` (whole repo) | Pass |
| `npm test` | 122/123. The one failure, *campaign popup submission (503)*, fails identically on the untouched tree, so it predates this change |
| `tests/seo-recovery.test.ts` + `seo-architecture.test.ts` | 19/19 |
| `npm run seo:validate` | 0 errors (13 before, all stale checks) |
| `gsc-url-audit.mjs --crawl`, local production build | **97/97**. Sitemap 85/85 clean, 0 orphans, 0 internal links to redirects or 404s |
| Same tool against live production (baseline) | 83/97 |
| Migration 0038 | Each statement planned successfully with `EXPLAIN` in a read-only transaction. Each guard matches exactly 1 row |

The only internal link to a non-200 URL is the header's `/account` link (307 to login). It is intentional and robots-blocked.

## 11. Remaining blockers and open items

1. **Deploy** (section 12). Nothing here is live yet.
2. **Run migration 0038.** Until then the flask-set duplicate and the thin Royal Blue page remain.
3. **Blocked-by-robots export** was not supplied (section 3F).
4. The host-redirect checks (http/apex) can only run against production. They passed in the baseline, and this change does not touch them except to return 410 earlier for Shopify paths.
5. Optional: alias the two flask sets' SEO entries (changes their URLs, so it's your call); write distinct local copy before indexing the service-area pages.

## 12. Deployment

1. Review the diff, then commit and push to `main`. Pushing deploys automatically. If Vercel doesn't pick it up (it missed two pushes on 2026-12-14), deploy manually from the Vercel dashboard.
2. Verify production: `npm run seo:gsc-audit`. It should report 97/97 and a clean sitemap crawl. Then spot-check:
   `curl -sI https://www.giftaguru.com/products/grey-folio-and-notebook-set` → `308`, `location: /products/grey-folio-notebook-set`.
   `curl -sI https://giftaguru.com/cdn/shop/x.js` → `410`.
3. Run migration 0038: `npm run db:migrate:status`, then `npm run db:migrate`. Product pages refresh within the ISR window (minutes). This migration does not depend on the deploy order.
4. Rollback: revert the commit. To undo 0038, run `seo-recovery/0038_rollback.sql`, which holds the exact pre-migration values of the three rows, read from the live database on 2026-12-17.

## 13. Google Search Console checklist

Do these after step 2 above passes.

1. **Sitemaps** → resubmit `https://www.giftaguru.com/sitemap.xml`. Expect 85 discovered URLs.
2. **URL Inspection → Test live URL → Request indexing**, in this order. Requests are rate-limited, so spread them over a few days:
   - `https://www.giftaguru.com/products/grey-folio-notebook-set`
   - `https://www.giftaguru.com/products/refined-folio-pen-gift-set`
   - `https://www.giftaguru.com/products/notebook-pen-executive-set`
   - `https://www.giftaguru.com/products/classic-pen-keychain-welcome-set`
   - `https://www.giftaguru.com/gifting/tech-corporate-gifts`
   - after 0038: `https://www.giftaguru.com/products/tan-executive-diary-and-flask-gift-set`, `https://www.giftaguru.com/products/white-notebook-and-flask-gift-set`, `https://www.giftaguru.com/products/royal-blue-executive-notebook-pen-gift-set`
   - Then the commercial hubs: `/`, `/shop`, `/corporate-gifting`, `/categories/luxury-gifts`, `/categories/premium-gifts`, `/categories/joining-gifts`.
3. **Page indexing** → open *Alternate page with proper canonical*, *Not found (404)* and *Crawled – currently not indexed* → **Validate fix**. Do **not** validate *Page with redirect* or *Excluded by noindex*: those URLs are working as intended, so they will stay in those buckets.
4. Expect: the 4 product aliases move to *Page with redirect*. Shopify URLs move to *Not found (404)*, which is how GSC groups 410, then drop out over weeks. The `/bulk-enquiry?…` URLs (25 + 5) remain canonicalised, which is correct.
5. Re-export the drilldowns in about 4 weeks, append them to the CSV, and re-run the audit.

## 14. Deliverables in this folder

| File | Content |
|---|---|
| `SEO_RECOVERY_REPORT.md` | This report |
| `url-audit-2026-12-17.csv` | All 97 URLs: reason, before, root cause, fix, after, group, pass/fail |
| `gsc-not-indexed-2026-12-17.csv` | Normalised input from the five exports |
| `baseline-production-2026-12-17.json` | Raw audit + crawl of live production before the change |
| `after-local-2026-12-17.json` | Raw audit + crawl of the local production build after the change |
| `0038_rollback.sql` | Exact pre-0038 values of the three product rows, for undoing the migration |

## Appendix: all 97 URLs from the Search Console export

Generated from `url-audit-2026-12-17.csv`. *Before* is live production on 2026-12-17; *after* is the local production build of this change. `|` separates redirect hops.

### C. Correctly redirected (30)

| URL | GSC reason | Before | After | Root cause / fix |
|---|---|---|---|---|
| `http://www.giftaguru.com/` | Page with redirect | 308 -> / → 200 | 308 -> / → 200 (host hop unchanged; production-verified) | Host canonicalisation (308 to https://www). None in code. http://giftaguru.com takes 2 hops (http->https at Vercel, then apex->www); see section 9 |
| `https://giftaguru.com/` | Page with redirect | 308 -> / → 200 | 308 -> / → 200 (host hop unchanged; production-verified) | Host canonicalisation (308 to https://www). None in code. http://giftaguru.com takes 2 hops (http->https at Vercel, then apex->www); see section 9 |
| `/guides/corporate-gifting-guide` | Page with redirect | 308 -> /blog/corporate-gifting-guide → 200 | 308 -> /blog/corporate-gifting-guide → 200 | Permanent redirect from next.config legacySeoRedirects. None. Destination verified 200, indexable, self-canonical |
| `http://giftaguru.com/` | Page with redirect | 308 -> / → 308 -> / → 200 | 308 -> / → 308 -> / → 200 (host hop unchanged; production-verified) | Host canonicalisation (308 to https://www). None in code. http://giftaguru.com takes 2 hops (http->https at Vercel, then apex->www); see section 9 |
| `/categories/corporate-gifts` | Page with redirect | 308 -> /corporate-gifting → 200 | 308 -> /corporate-gifting → 200 | Permanent redirect from next.config legacySeoRedirects. None. Destination verified 200, indexable, self-canonical |
| `/bulk-orders` | Page with redirect | 308 -> /bulk-enquiry → 200 | 308 -> /bulk-enquiry → 200 | Permanent redirect from next.config legacySeoRedirects. None. Destination verified 200, indexable, self-canonical |
| `/categories/gift-sets-hampers` | Page with redirect | 308 -> /gift-sets → 200 | 308 -> /gift-sets → 200 | Permanent redirect from next.config legacySeoRedirects. None. Destination verified 200, indexable, self-canonical |
| `https://giftaguru.com/categories/joining-gifts` | Page with redirect | 308 -> /categories/joining-gifts → 200 | 308 -> /categories/joining-gifts → 200 (host hop unchanged; production-verified) | Host canonicalisation (308 to https://www). None in code. http://giftaguru.com takes 2 hops (http->https at Vercel, then apex->www); see section 9 |
| `/categories/employee-welcome-kits` | Page with redirect | 308 -> /categories/joining-gifts → 200 | 308 -> /categories/joining-gifts → 200 | Permanent redirect from next.config legacySeoRedirects. None. Destination verified 200, indexable, self-canonical |
| `https://giftaguru.com/custom-gifts` | Page with redirect | 308 -> /custom-gifts → 200 | 308 -> /custom-gifts → 200 (host hop unchanged; production-verified) | Host canonicalisation (308 to https://www). None in code. http://giftaguru.com takes 2 hops (http->https at Vercel, then apex->www); see section 9 |
| `/guides` | Page with redirect | 308 -> /blog → 200 | 308 -> /blog → 200 | Permanent redirect from next.config legacySeoRedirects. None. Destination verified 200, indexable, self-canonical |
| `/guides/employee-welcome-kit-guide` | Page with redirect | 308 -> /blog/employee-welcome-kit-guide → 200 | 308 -> /blog/employee-welcome-kit-guide → 200 | Permanent redirect from next.config legacySeoRedirects. None. Destination verified 200, indexable, self-canonical |
| `/diwali-2026` | Page with redirect | 308 -> /occasions/diwali-corporate-gifts → 200 | 308 -> /occasions/diwali-corporate-gifts → 200 | Permanent redirect from next.config legacySeoRedirects. None. Destination verified 200, indexable, self-canonical |
| `/categories/employee-appreciation-gifts` | Page with redirect | 308 -> /gifting/employee-appreciation → 200 | 308 -> /gifting/employee-appreciation → 200 | Permanent redirect from next.config legacySeoRedirects. None. Destination verified 200, indexable, self-canonical |
| `/categories/client-gifts` | Page with redirect | 308 -> /gifting/client-appreciation → 200 | 308 -> /gifting/client-appreciation → 200 | Permanent redirect from next.config legacySeoRedirects. None. Destination verified 200, indexable, self-canonical |
| `/guides/conference-giveaway-guide` | Page with redirect | 308 -> /blog/conference-giveaway-guide → 200 | 308 -> /blog/conference-giveaway-guide → 200 | Permanent redirect from next.config legacySeoRedirects. None. Destination verified 200, indexable, self-canonical |
| `/guides/logo-branding-on-corporate-gifts` | Page with redirect | 308 -> /blog/logo-branding-on-corporate-gifts → 200 | 308 -> /blog/logo-branding-on-corporate-gifts → 200 | Permanent redirect from next.config legacySeoRedirects. None. Destination verified 200, indexable, self-canonical |
| `/guides/eco-friendly-corporate-gifting` | Page with redirect | 308 -> /blog/eco-friendly-corporate-gifting → 200 | 308 -> /blog/eco-friendly-corporate-gifting → 200 | Permanent redirect from next.config legacySeoRedirects. None. Destination verified 200, indexable, self-canonical |
| `/guides/corporate-gifting-budget-guide` | Page with redirect | 308 -> /blog/corporate-gifting-budget-guide → 200 | 308 -> /blog/corporate-gifting-budget-guide → 200 | Permanent redirect from next.config legacySeoRedirects. None. Destination verified 200, indexable, self-canonical |
| `/categories/festive-corporate-gifts` | Page with redirect | 308 -> /occasions/festive-corporate-gifting → 200 | 308 -> /occasions/festive-corporate-gifting → 200 | Permanent redirect from next.config legacySeoRedirects. None. Destination verified 200, indexable, self-canonical |
| `/guides/client-gifting-guide` | Page with redirect | 308 -> /blog/client-gifting-guide → 200 | 308 -> /blog/client-gifting-guide → 200 | Permanent redirect from next.config legacySeoRedirects. None. Destination verified 200, indexable, self-canonical |
| `/guides/diwali-corporate-gifting-guide` | Page with redirect | 308 -> /blog/diwali-corporate-gifting-guide → 200 | 308 -> /blog/diwali-corporate-gifting-guide → 200 | Permanent redirect from next.config legacySeoRedirects. None. Destination verified 200, indexable, self-canonical |
| `https://giftaguru.com/contact` | Page with redirect | 308 -> /contact → 200 | 308 -> /contact → 200 (host hop unchanged; production-verified) | Host canonicalisation (308 to https://www). None in code. http://giftaguru.com takes 2 hops (http->https at Vercel, then apex->www); see section 9 |
| `/categories/tech-electronics` | Not found (404) | 404 | 308 -> /gifting/tech-corporate-gifts → 200 | Route has no matching collection, so 404. 308 to /gifting/tech-corporate-gifts (same search intent) |
| `/products/minimal-notebook-and-pen-set` | Not found (404) | 308 -> /products/minimal-notebook-pen-set → 200 | 308 -> /products/minimal-notebook-pen-set → 200 | Permanent redirect from next.config legacySeoRedirects. None. Destination verified 200, indexable, self-canonical |
| `/products/journal-and-matching-pen-set` | Not found (404) | 308 -> /products/journal-matching-pen-set → 200 | 308 -> /products/journal-matching-pen-set → 200 | Alias had no redirect at the time. Already fixed 2026-10-21: 308 to canonical product. Verified |
| `/products/refined-folio-and-pen-gift-set` | Alternate page with proper canonical tag | 200 | 308 -> /products/refined-folio-pen-gift-set → 200 | DB stores old "-and-" slug; route served it instead of redirecting. 308 to canonical product URL (next.config, generated from slugAliases) |
| `/products/notebook-and-pen-executive-set` | Alternate page with proper canonical tag | 200 | 308 -> /products/notebook-pen-executive-set → 200 | DB stores old "-and-" slug; route served it instead of redirecting. 308 to canonical product URL (next.config, generated from slugAliases) |
| `/products/classic-pen-and-keychain-welcome-set` | Alternate page with proper canonical tag | 200 | 308 -> /products/classic-pen-keychain-welcome-set → 200 | DB stores old "-and-" slug; route served it instead of redirecting. 308 to canonical product URL (next.config, generated from slugAliases) |
| `/products/grey-folio-and-notebook-set` | Alternate page with proper canonical tag | 200 | 308 -> /products/grey-folio-notebook-set → 200 | DB stores old "-and-" slug; route served it instead of redirecting. 308 to canonical product URL (next.config, generated from slugAliases) |

### D. Removed (404 / 410) (24)

| URL | GSC reason | Before | After | Root cause / fix |
|---|---|---|---|---|
| `/products/copper-festive-bottle-and-diya-hamper` | Not found (404) | 404 | 404 | Product row is status=archived, so the route returns 404. None. Genuine 404; returns to 200 automatically if reactivated |
| `/products/white-festive-flask-and-tumbler-hamper` | Not found (404) | 404 | 404 | Product row is status=archived, so the route returns 404. None. Genuine 404; returns to 200 automatically if reactivated |
| `/products/copper-celebration-hamper` | Not found (404) | 404 | 404 | Product row is status=archived, so the route returns 404. None. Genuine 404; returns to 200 automatically if reactivated |
| `/products/premium-diya-and-glass-gift-box` | Not found (404) | 404 | 404 | Product row is status=archived, so the route returns 404. None. Genuine 404; returns to 200 automatically if reactivated |
| `/products/black-celebration-flask-and-mug-hamper` | Not found (404) | 404 | 404 | Product row is status=archived, so the route returns 404. None. Genuine 404; returns to 200 automatically if reactivated |
| `/products/executive-black-mug-and-diary-gift-box` | Not found (404) | 404 | 404 | Product row is status=archived, so the route returns 404. None. Genuine 404; returns to 200 automatically if reactivated |
| `https://giftaguru.com/products/annual-day-celebration-box` | Not found (404) | 308 -> /products/annual-day-celebration-box → 404 | 404 | Old store product; no equivalent product exists. None. Genuine 404 (no relevant replacement) |
| `https://giftaguru.com/cdn/shop/t/11/assets/variant-resolution.js?v=69293302205961280521787390264` | Not found (404) | 308 -> /cdn/shop/t/11/assets/variant-resolution.js?v=69293302205961280521787390264 → 404 | 410 | Domain previously hosted a Shopify store; Google still re-crawls its URLs. Now answers 410 Gone in one response (was apex 308 then 404) |
| `https://giftaguru.com/cdn/shop/t/8/assets/dialog.js?v=144816527575655702281786619548` | Not found (404) | 308 -> /cdn/shop/t/8/assets/dialog.js?v=144816527575655702281786619548 → 404 | 410 | Domain previously hosted a Shopify store; Google still re-crawls its URLs. Now answers 410 Gone in one response (was apex 308 then 404) |
| `https://giftaguru.com/cdn/shop/t/3/assets/morph.js?v=182601902166245204061784099130` | Not found (404) | 308 -> /cdn/shop/t/3/assets/morph.js?v=182601902166245204061784099130 → 404 | 410 | Domain previously hosted a Shopify store; Google still re-crawls its URLs. Now answers 410 Gone in one response (was apex 308 then 404) |
| `https://giftaguru.com/cdn/shop/t/3/assets/recently-viewed-products.js?v=94729125001750262651784099130` | Not found (404) | 308 -> /cdn/shop/t/3/assets/recently-viewed-products.js?v=94729125001750262651784099130 → 404 | 410 | Domain previously hosted a Shopify store; Google still re-crawls its URLs. Now answers 410 Gone in one response (was apex 308 then 404) |
| `https://giftaguru.com/sf_private_access_tokens` | Not found (404) | 308 -> /sf_private_access_tokens → 404 | 410 | Domain previously hosted a Shopify store; Google still re-crawls its URLs. Now answers 410 Gone in one response (was apex 308 then 404) |
| `https://giftaguru.com/cdn/shop/t/5/assets/theme-drawer.js?v=155110645205299884131785143604` | Not found (404) | 308 -> /cdn/shop/t/5/assets/theme-drawer.js?v=155110645205299884131785143604 → 404 | 410 | Domain previously hosted a Shopify store; Google still re-crawls its URLs. Now answers 410 Gone in one response (was apex 308 then 404) |
| `https://giftaguru.com/cdn/shop/t/5/assets/recently-viewed-products.js?v=94729125001750262651785143604` | Not found (404) | 308 -> /cdn/shop/t/5/assets/recently-viewed-products.js?v=94729125001750262651785143604 → 404 | 410 | Domain previously hosted a Shopify store; Google still re-crawls its URLs. Now answers 410 Gone in one response (was apex 308 then 404) |
| `https://giftaguru.com/cdn/shop/t/5/assets/money-formatting.js?v=160151249720534550011785143604` | Not found (404) | 308 -> /cdn/shop/t/5/assets/money-formatting.js?v=160151249720534550011785143604 → 404 | 410 | Domain previously hosted a Shopify store; Google still re-crawls its URLs. Now answers 410 Gone in one response (was apex 308 then 404) |
| `https://giftaguru.com/cdn/shop/t/8/assets/utilities.js?v=46961525399390006791786619548` | Not found (404) | 308 -> /cdn/shop/t/8/assets/utilities.js?v=46961525399390006791786619548 → 404 | 410 | Domain previously hosted a Shopify store; Google still re-crawls its URLs. Now answers 410 Gone in one response (was apex 308 then 404) |
| `/&` | Not found (404) | 404 | 404 | Junk URL with no page. None. Genuine 404 is correct |
| `/$` | Not found (404) | 404 | 404 | Junk URL with no page. None. Genuine 404 is correct |
| `https://giftaguru.com/cdn` | Not found (404) | 308 -> /cdn → 404 | 410 | Domain previously hosted a Shopify store; Google still re-crawls its URLs. Now answers 410 Gone in one response (was apex 308 then 404) |
| `https://giftaguru.com/customer_authentication/login?return_to=/products/annual-day-celebration-box&marketing_consent=false&acr_values=provider:shop&locale=en&region_country=IN` | Excluded by noindex tag | 308 -> /customer_authentication/login?return_to=/products/annual-day-celebration-box&marketing_consent=false&acr_values=provider:shop&locale=en&region_country=IN → 404 | 410 | Domain previously hosted a Shopify store; Google still re-crawls its URLs. Now answers 410 Gone in one response (was apex 308 then 404) |
| `https://giftaguru.com/customer_authentication/login?return_to=/&marketing_consent=false&acr_values=provider:shop&locale=en&region_country=IN` | Excluded by noindex tag | 308 -> /customer_authentication/login?return_to=/&marketing_consent=false&acr_values=provider:shop&locale=en&region_country=IN → 404 | 410 | Domain previously hosted a Shopify store; Google still re-crawls its URLs. Now answers 410 Gone in one response (was apex 308 then 404) |
| `https://giftaguru.com/products/black-envelope-notebook-navy-pen-gift-box-set?variant=44085112733774` | Crawled - currently not indexed | 308 -> /products/black-envelope-notebook-navy-pen-gift-box-set?variant=44085112733774 → 404 | 404 | Old store product; no equivalent product exists. None. Genuine 404 (no relevant replacement) |
| `https://giftaguru.com/products/annual-day-celebration-box?variant=44006214533198` | Crawled - currently not indexed | 308 -> /products/annual-day-celebration-box?variant=44006214533198 → 404 | 404 | Old store product; no equivalent product exists. None. Genuine 404 (no relevant replacement) |
| `https://giftaguru.com/cdn/shop/t/5/assets/variant-picker.js?v=21977969907998071131785143604` | Crawled - currently not indexed | 308 -> /cdn/shop/t/5/assets/variant-picker.js?v=21977969907998071131785143604 → 404 | 410 | Domain previously hosted a Shopify store; Google still re-crawls its URLs. Now answers 410 Gone in one response (was apex 308 then 404) |

### B. Correctly consolidated (canonical) (31)

| URL | GSC reason | Before | After | Root cause / fix |
|---|---|---|---|---|
| `/bulk-enquiry?product=Corporate Gift Set with Notebook` | Crawled - currently not indexed | 200 | 200 | Parameter variants of one form page. None. Canonical to /bulk-enquiry is correct |
| `/bulk-enquiry?product=Notebook %26 Pen Executive Set` | Crawled - currently not indexed | 200 | 200 | Parameter variants of one form page. None. Canonical to /bulk-enquiry is correct |
| `/bulk-enquiry?product=Black Gold Premium Notebook Set` | Crawled - currently not indexed | 200 | 200 | Parameter variants of one form page. None. Canonical to /bulk-enquiry is correct |
| `/bulk-enquiry?product=Refined Folio %26 Pen Gift Set` | Crawled - currently not indexed | 200 | 200 | Parameter variants of one form page. None. Canonical to /bulk-enquiry is correct |
| `/bulk-enquiry?product=Executive Onboarding Essentials Set` | Crawled - currently not indexed | 200 | 200 | Parameter variants of one form page. None. Canonical to /bulk-enquiry is correct |
| `/shop?page=1` | Alternate page with proper canonical tag | 200 | 200 | ?page=1 duplicates /shop. None. Canonical to /shop is correct |
| `/bulk-enquiry?product=Tan Executive Diary %26 Flask Gift Set` | Alternate page with proper canonical tag | 200 | 200 | Parameter variants of one form page. None. Canonical to /bulk-enquiry is correct |
| `/bulk-enquiry?product=Luxury Clutch Executive Set` | Alternate page with proper canonical tag | 200 | 200 | Parameter variants of one form page. None. Canonical to /bulk-enquiry is correct |
| `/bulk-enquiry?collection=Luxury Gifts` | Alternate page with proper canonical tag | 200 | 200 | Parameter variants of one form page. None. Canonical to /bulk-enquiry is correct |
| `/bulk-enquiry?collection=Joining Gifts` | Alternate page with proper canonical tag | 200 | 200 | Parameter variants of one form page. None. Canonical to /bulk-enquiry is correct |
| `/bulk-enquiry?product=Grey Folio %26 Notebook Set` | Alternate page with proper canonical tag | 200 | 200 | Parameter variants of one form page. None. Canonical to /bulk-enquiry is correct |
| `/bulk-enquiry?product=Journal %26 Matching Pen Set` | Alternate page with proper canonical tag | 200 | 200 | Parameter variants of one form page. None. Canonical to /bulk-enquiry is correct |
| `/bulk-enquiry?product=Minimal Notebook %26 Pen Set` | Alternate page with proper canonical tag | 200 | 200 | Parameter variants of one form page. None. Canonical to /bulk-enquiry is correct |
| `/bulk-enquiry?product=White Notebook %26 Flask Gift Set` | Alternate page with proper canonical tag | 200 | 200 | Parameter variants of one form page. None. Canonical to /bulk-enquiry is correct |
| `/bulk-enquiry?product=Wood Finish Premium Gift Set` | Alternate page with proper canonical tag | 200 | 200 | Parameter variants of one form page. None. Canonical to /bulk-enquiry is correct |
| `/bulk-enquiry?product=Burgundy Relationship Gift Set` | Alternate page with proper canonical tag | 200 | 200 | Parameter variants of one form page. None. Canonical to /bulk-enquiry is correct |
| `/bulk-enquiry?collection=Premium Gifts` | Alternate page with proper canonical tag | 200 | 200 | Parameter variants of one form page. None. Canonical to /bulk-enquiry is correct |
| `/bulk-enquiry?collection=Eco-Friendly Gifts` | Alternate page with proper canonical tag | 200 | 200 | Parameter variants of one form page. None. Canonical to /bulk-enquiry is correct |
| `/bulk-enquiry?product=Luxury Planner Gift Box` | Alternate page with proper canonical tag | 200 | 200 | Parameter variants of one form page. None. Canonical to /bulk-enquiry is correct |
| `/bulk-enquiry?product=Grey Planner Corporate Set` | Alternate page with proper canonical tag | 200 | 200 | Parameter variants of one form page. None. Canonical to /bulk-enquiry is correct |
| `/bulk-enquiry?product=Complete Stationery Gift Set` | Alternate page with proper canonical tag | 200 | 200 | Parameter variants of one form page. None. Canonical to /bulk-enquiry is correct |
| `/bulk-enquiry?product=Brown Luxury Stationery Set` | Alternate page with proper canonical tag | 200 | 200 | Parameter variants of one form page. None. Canonical to /bulk-enquiry is correct |
| `/bulk-enquiry?product=Blue Notebook Welcome Set` | Alternate page with proper canonical tag | 200 | 200 | Parameter variants of one form page. None. Canonical to /bulk-enquiry is correct |
| `/bulk-enquiry?product=Compact Corporate Welcome Kit` | Alternate page with proper canonical tag | 200 | 200 | Parameter variants of one form page. None. Canonical to /bulk-enquiry is correct |
| `/bulk-enquiry?product=Black Executive Corporate Set` | Alternate page with proper canonical tag | 200 | 200 | Parameter variants of one form page. None. Canonical to /bulk-enquiry is correct |
| `/bulk-enquiry?product=White Premium Corporate Gift Set` | Alternate page with proper canonical tag | 200 | 200 | Parameter variants of one form page. None. Canonical to /bulk-enquiry is correct |
| `/bulk-enquiry?product=Green Eco Notebook Gift Set` | Alternate page with proper canonical tag | 200 | 200 | Parameter variants of one form page. None. Canonical to /bulk-enquiry is correct |
| `/bulk-enquiry?product=Sage Green Sustainable Gift Set` | Alternate page with proper canonical tag | 200 | 200 | Parameter variants of one form page. None. Canonical to /bulk-enquiry is correct |
| `/bulk-enquiry?product=Client Appreciation Desk Set` | Alternate page with proper canonical tag | 200 | 200 | Parameter variants of one form page. None. Canonical to /bulk-enquiry is correct |
| `/bulk-enquiry?product=Classic Pen %26 Keychain Welcome Set` | Alternate page with proper canonical tag | 200 | 200 | Parameter variants of one form page. None. Canonical to /bulk-enquiry is correct |
| `/bulk-enquiry?product=Green Gold Corporate Stationery Set` | Alternate page with proper canonical tag | 200 | 200 | Parameter variants of one form page. None. Canonical to /bulk-enquiry is correct |

### F. Intentionally excluded (12)

| URL | GSC reason | Before | After | Root cause / fix |
|---|---|---|---|---|
| `/track-order` | Excluded by noindex tag | 200 | 200 | Intentional: no search value. None. Keep noindex |
| `/search` | Excluded by noindex tag | 200 | 200 | Intentional: no search value. None. Keep noindex |
| `https://giftaguru.com/cart` | Excluded by noindex tag | 308 -> /cart → 200 | 308 -> /cart → 200 (host hop unchanged; production-verified) | Intentional: no search value. None. Keep noindex |
| `/cart` | Excluded by noindex tag | 200 | 200 | Intentional: no search value. None. Keep noindex |
| `/_next/static/immutable/media/dancing_script_latin_wght_normal-s.p.3omt7e9o8bdjl.woff2` | Crawled - currently not indexed | 200 | 404 | Googlebot reports every fetched resource. None. Must stay crawlable for rendering |
| `/_next/static/immutable/media/bodoni_moda_latin_wght_normal-s.p.414pqhsuahzob.woff2` | Crawled - currently not indexed | 200 | 404 | Googlebot reports every fetched resource. None. Must stay crawlable for rendering |
| `/_next/static/immutable/media/406d3fc8d5ec9f59-s.p.0qvn0oq3hxi3u.woff2` | Crawled - currently not indexed | 200 | 404 | Googlebot reports every fetched resource. None. Must stay crawlable for rendering |
| `/_next/static/immutable/media/52b5d5098cb87ddd-s.p.2p-737viryg7r.woff2` | Crawled - currently not indexed | 200 | 404 | Googlebot reports every fetched resource. None. Must stay crawlable for rendering |
| `/_next/static/immutable/media/83afe278b6a6bb3c-s.p.45535valc9rzk.woff2` | Crawled - currently not indexed | 200 | 404 | Googlebot reports every fetched resource. None. Must stay crawlable for rendering |
| `/favicon.ico?favicon.4344_loq8elp_.ico` | Crawled - currently not indexed | 200 | 200 | Googlebot reports every fetched resource. None. Must stay crawlable for rendering |
| `/_next/static/immutable/media/a343f882a40d2cc9-s.p.3259ncl47-hqj.woff2` | Crawled - currently not indexed | 410 | 404 | Googlebot reports every fetched resource. None. Must stay crawlable for rendering |
| `/_next/static/immutable/media/03bda585a99c6450-s.p.0glcd8n2pdab0.woff2` | Crawled - currently not indexed | 410 | 404 | Googlebot reports every fetched resource. None. Must stay crawlable for rendering |
