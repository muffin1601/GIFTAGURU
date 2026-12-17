import { productSeoContent } from "./content/products";
import { legacySeoRedirects } from "./legacy-redirects";

/**
 * One permanent redirect per product slug alias (lib/seo/content/products.ts
 * `slugAliases`), straight to the product's canonical URL.
 *
 * Until 2026-12-17 an alias rendered the full product page with 200 and a
 * canonical tag pointing at the clean slug. Search Console reported every one
 * as "Alternate page with proper canonical tag" and kept re-crawling them.
 * Redirecting in next.config.ts happens before rendering and caching, so it
 * is always exactly one 308 hop.
 *
 * Aliases already listed by hand in legacySeoRedirects are skipped, so no
 * source is ever defined twice.
 */
export function productAliasRedirects(): { source: string; destination: string }[] {
  const existing = new Set<string>(legacySeoRedirects.map((redirect) => redirect.source));
  return productSeoContent.flatMap((product) =>
    (product.slugAliases ?? [])
      .map((alias) => ({ source: `/products/${alias}`, destination: `/products/${product.slug}` }))
      .filter((redirect) => !existing.has(redirect.source)),
  );
}
