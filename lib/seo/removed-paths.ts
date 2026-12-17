/**
 * URL namespaces that belonged to the former Shopify storefront on this
 * domain and have no equivalent in this application.
 *
 * Search Console still re-crawls them (theme assets under /cdn/shop, customer
 * login links, private access tokens, collection and policy pages). They
 * answered 404, after an extra apex-to-www hop. proxy.ts answers them with
 * 410 Gone in a single response instead. Google treats 410 as a deliberate,
 * permanent removal and drops it from its crawl queue faster than a 404.
 *
 * Only prefixes this app never serves belong here. Paths in
 * legacySeoRedirects (for example /collections/frontpage) are redirected by
 * next.config.ts before the proxy runs, so they never reach this check.
 */
const REMOVED_PREFIXES = [
  "/cdn/",
  "/customer_authentication/",
  "/collections/",
  "/pages/",
  "/policies/",
] as const;

const REMOVED_EXACT = new Set(["/cdn", "/sf_private_access_tokens", "/cart.js", "/products.json"]);

export function isRemovedLegacyPath(pathname: string): boolean {
  if (REMOVED_EXACT.has(pathname)) return true;
  return REMOVED_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}
