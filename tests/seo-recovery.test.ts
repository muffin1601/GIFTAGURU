import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { legacySeoRedirects } from "../lib/seo/legacy-redirects.ts";
import { isRemovedLegacyPath } from "../lib/seo/removed-paths.ts";
import { productAliasRedirects } from "../lib/seo/product-alias-redirects.ts";
import { featureTitleIsFragment } from "../lib/product-content.ts";
import { allLandingPages, allLandingHubPaths } from "../lib/seo/content/index.ts";
import { collectionSeoContent } from "../lib/seo/content/collections.ts";
import { productSeoContent } from "../lib/seo/content/products.ts";

/**
 * Regression guards for the 2026-12-17 Search Console recovery
 * (seo-recovery/SEO_RECOVERY_REPORT.md). The HTTP-level check of every URL in
 * the export is scripts/seo/gsc-url-audit.mjs; these tests pin the code-level
 * rules behind it so the same problems cannot quietly come back.
 */

const ROOT = path.resolve(import.meta.dirname, "..");

// Pages the app serves as indexable 200s, from the same registries the
// sitemap reads, plus the static routes it lists.
const STATIC_ROUTES = ["/", "/shop", "/categories", "/corporate-gifting", "/custom-gifts", "/bulk-enquiry", "/about", "/contact", "/blog"];
const knownPaths = new Set<string>([
  ...STATIC_ROUTES,
  ...allLandingHubPaths(),
  ...allLandingPages().map((page) => page.path),
  ...collectionSeoContent.map((c) => `/categories/${c.slug}`),
  ...productSeoContent.map((p) => `/products/${p.slug}`),
]);

test("legacy redirects are single hops to real pages, never the homepage", () => {
  const redirects: { source: string; destination: string }[] = [...legacySeoRedirects];
  const sources = new Set(redirects.map((r) => r.source));
  const problems: string[] = [];
  for (const { source, destination } of redirects) {
    if (destination === "/") problems.push(`${source} redirects to the homepage`);
    if (sources.has(destination)) problems.push(`${source} -> ${destination} is a chain: the destination is itself redirected`);
    // Parameterised redirects (/guides/:slug) are checked by the guide test below.
    if (!destination.includes(":") && !knownPaths.has(destination)) problems.push(`${source} -> ${destination}: destination is not a known indexable page`);
  }
  assert.deepEqual(problems, []);
  assert.equal(sources.size, legacySeoRedirects.length, "duplicate redirect source");
});

test("every /guides/:slug redirect lands on an existing /blog/:slug page", () => {
  const guideRedirect = legacySeoRedirects.find((r) => r.source === "/guides/:slug");
  assert.equal(guideRedirect?.destination, "/blog/:slug");
  // /blog/[slug] serves every guide: lib/blog/data.ts builds its posts from
  // the same guide registry, so no guide slug can redirect into a 404.
  assert.ok(allLandingPages().some((p) => p.family === "guides"));
  const blogData = fs.readFileSync(path.join(ROOT, "lib", "blog", "data.ts"), "utf8");
  assert.match(blogData, /guidePages\.map\(/);
});

test("the GSC 404 URLs with an equivalent page are redirected", () => {
  const sources = new Map(legacySeoRedirects.map((r) => [r.source as string, r.destination as string]));
  assert.equal(sources.get("/categories/tech-electronics"), "/gifting/tech-corporate-gifts");
  assert.equal(sources.get("/products/journal-and-matching-pen-set"), "/products/journal-matching-pen-set");
  assert.equal(sources.get("/products/minimal-notebook-and-pen-set"), "/products/minimal-notebook-pen-set");
  assert.equal(sources.get("/pages/contact"), "/contact");
});

test("former Shopify paths answer 410 Gone, real routes never do", () => {
  for (const gone of [
    "/cdn",
    "/cdn/shop/t/11/assets/variant-resolution.js",
    "/sf_private_access_tokens",
    "/customer_authentication/login",
    "/collections/clearance",
    "/collections/diaries-notebooks",
    "/pages/shipping-policy",
    "/policies/refund-policy",
  ]) {
    assert.ok(isRemovedLegacyPath(gone), `${gone} should be gone`);
  }

  // No live app route may be swallowed by the 410 rule.
  const appRoutes = fs.readdirSync(path.join(ROOT, "app"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => `/${entry.name}`);
  for (const route of [...appRoutes, ...knownPaths, "/products/annual-day-celebration-box", "/account/orders"]) {
    assert.ok(!isRemovedLegacyPath(route), `${route} is a real (or 404) route but is marked gone`);
  }
});

test("redirected Shopify paths are not shadowed by the 410 rule ordering", () => {
  // next.config.ts redirects run before proxy.ts, so these still redirect even
  // though their prefix is in the removed list. Guard that they stay listed.
  const sources = new Set(legacySeoRedirects.map((r) => r.source as string));
  for (const p of ["/collections", "/collections/corporate-gift-sets", "/collections/frontpage", "/pages/contact"]) {
    assert.ok(sources.has(p), `${p} should be a redirect`);
  }
  const nextConfig = fs.readFileSync(path.join(ROOT, "next.config.ts"), "utf8");
  assert.match(nextConfig, /legacySeoRedirects\.map/);
});

test("the root layout declares no canonical for pages to inherit", () => {
  const layout = fs.readFileSync(path.join(ROOT, "app", "layout.tsx"), "utf8");
  const metadataBlock = layout.slice(layout.indexOf("export const metadata"), layout.indexOf("export default"));
  assert.doesNotMatch(metadataBlock, /alternates\s*:/, "a layout canonical is inherited by every page that omits its own");
});

test("every product slug alias has exactly one config-level redirect to its canonical page", () => {
  const all = [
    ...legacySeoRedirects.map((r) => ({ source: r.source as string, destination: r.destination as string })),
    ...productAliasRedirects(),
  ];
  const bySource = new Map<string, string>();
  for (const r of all) {
    assert.ok(!bySource.has(r.source), `redirect source ${r.source} defined twice`);
    bySource.set(r.source, r.destination);
  }
  for (const product of productSeoContent) {
    for (const alias of product.slugAliases ?? []) {
      assert.equal(bySource.get(`/products/${alias}`), `/products/${product.slug}`, `alias ${alias} is not redirected`);
    }
  }
  for (const r of productAliasRedirects()) assert.ok(!bySource.has(r.destination), `${r.source} -> ${r.destination} is a chain`);
});

test("product aliases redirect permanently to the canonical slug", () => {
  const page = fs.readFileSync(path.join(ROOT, "app", "products", "[slug]", "page.tsx"), "utf8");
  assert.match(page, /permanentRedirect\(`\/products\/\$\{product\.slug\}`\)/);
  // A loading.tsx starts streaming before the redirect runs, which turns the
  // 308 into a 200 with a client-side meta refresh.
  const files = fs.readdirSync(path.join(ROOT, "app", "products", "[slug]"));
  assert.ok(!files.some((f) => f.startsWith("loading.")), "app/products/[slug] must not have a loading file");
});

test("feature titles that only repeat the description are detected", () => {
  assert.ok(featureTitleIsFragment({ title: "Ideal for leadership, board, and", description: "Ideal for leadership, board, and investor gifting" }));
  assert.ok(featureTitleIsFragment({ title: "Bulk orders supported", description: "Bulk orders supported" }));
  assert.ok(featureTitleIsFragment({ title: "", description: "Anything" }));
  assert.ok(!featureTitleIsFragment({ title: "Insulated flask", description: "Stainless steel insulated flask, approx. 500 ml" }));
  // A title that is a prefix only mid-word is a real, distinct title.
  assert.ok(!featureTitleIsFragment({ title: "Pen", description: "Pens are included" }));
});
