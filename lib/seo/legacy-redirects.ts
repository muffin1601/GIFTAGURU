/**
 * Permanent redirects for URLs published by the former storefront.
 *
 * These URLs have external discovery history in Search Console, but the
 * current information architecture serves the same intent at the destination
 * below. Keeping this list in one place lets next.config.ts send a 308 before
 * a dynamic route renders, while the SEO validator protects it from regressions.
 *
 * Rules (enforced by tests/seo-recovery.test.ts):
 * - a destination is never itself a source, so every redirect is one hop;
 * - nothing redirects to the homepage: a URL with no genuine equivalent
 *   stays a 404, or a 410 if it belongs to the former Shopify store (see
 *   lib/seo/removed-paths.ts).
 *
 * Product slug aliases (the "-and-" forms) are NOT listed here: the product
 * route redirects any alias in lib/seo/content/products.ts to its canonical
 * slug, so a new alias needs no entry in this file.
 */
export const legacySeoRedirects = [
  { source: "/bulk-orders", destination: "/bulk-enquiry" },
  { source: "/guides", destination: "/blog" },
  { source: "/guides/:slug", destination: "/blog/:slug" },
  { source: "/categories/client-gifts", destination: "/gifting/client-appreciation" },
  { source: "/categories/corporate-gifts", destination: "/corporate-gifting" },
  { source: "/categories/employee-appreciation-gifts", destination: "/gifting/employee-appreciation" },
  { source: "/categories/employee-welcome-kits", destination: "/categories/joining-gifts" },
  { source: "/categories/festive-corporate-gifts", destination: "/occasions/festive-corporate-gifting" },
  { source: "/categories/gift-sets-hampers", destination: "/gift-sets" },
  { source: "/products/journal-and-matching-pen-set", destination: "/products/journal-matching-pen-set" },
  { source: "/products/minimal-notebook-and-pen-set", destination: "/products/minimal-notebook-pen-set" },
  // Added 2026-12-17 from the Search Console coverage export.
  // The early "Tech & Electronics" category (data/product-categories.ts
  // fallback) never had products in the live catalogue; the tech-gifting
  // page serves the same search intent.
  { source: "/categories/tech-electronics", destination: "/gifting/tech-corporate-gifts" },
  // Shopify-era URLs that still drew impressions in the October 2026
  // performance export, each with a like-for-like page here. Other
  // /collections/* and /pages/* paths have no equivalent and answer 410.
  { source: "/pages/contact", destination: "/contact" },
  { source: "/collections", destination: "/categories" },
  { source: "/collections/corporate-gift-sets", destination: "/gift-sets" },
  // Shopify's "frontpage" collection is the store's featured-product list.
  { source: "/collections/frontpage", destination: "/shop" },
] as const;
