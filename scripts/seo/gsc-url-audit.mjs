#!/usr/bin/env node
/**
 * URL-level SEO audit for Google Search Console "not indexed" exports.
 *
 *   node scripts/seo/gsc-url-audit.mjs [--csv seo-recovery/gsc-not-indexed-2026-12-17.csv]
 *        [--origin https://www.giftaguru.com] [--crawl] [--out seo-recovery/audit-results.json]
 *
 * For every URL in the CSV it records the full redirect chain (each hop is
 * requested with redirect: "manual"), the final status, canonical, robots meta,
 * X-Robots-Tag, title, meta description, H1s, robots.txt verdict and sitemap
 * inclusion. Each URL is then compared against the EXPECTED outcome for its
 * URL class (see `expectationFor`). Exit code 1 when any expectation fails, so
 * the script works as a regression gate against production or a local server.
 *
 * --origin  Rewrites giftaguru.com / www.giftaguru.com to another origin (for
 *           example http://localhost:3123). Host-canonicalisation checks are
 *           skipped there, because a local server cannot answer for other hosts.
 * --crawl   Also fetches every sitemap URL, checks each is 200 + indexable +
 *           self-canonical, and collects internal links to find links that
 *           point at redirects or 404s, and sitemap URLs with no internal links.
 *
 * No dependencies: Node 18+ fetch and regex HTML parsing, which is adequate
 * for the server-rendered <head> this site emits.
 */
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? fallback : args[i + 1];
};
const CSV = flag("csv", "seo-recovery/gsc-not-indexed-2026-12-17.csv");
const PROD = "https://www.giftaguru.com";
const ORIGIN = (flag("origin", PROD) || PROD).replace(/\/$/, "");
const LOCAL = ORIGIN !== PROD;
const CRAWL = args.includes("--crawl");
const OUT = flag("out", null);
const UA = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html) GiftaGuruSeoAudit/1.0";

// ---------------------------------------------------------------- helpers
function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((c) => c !== "")) rows.push(row);
      row = [];
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""])));
}

/** Maps a production URL onto the origin under test. */
function localise(url) {
  if (!LOCAL) return url;
  const u = new URL(url);
  const o = new URL(ORIGIN);
  u.protocol = o.protocol;
  u.host = o.host;
  return u.toString();
}

/** Maps an origin-under-test URL back to production form for comparisons. */
function productionise(url) {
  if (!url || !LOCAL) return url;
  return url.split(ORIGIN).join(PROD);
}

/** Encode the way a browser/Googlebot would before requesting. */
function encodeForRequest(url) {
  try { return new URL(url).toString(); } catch { return encodeURI(url); }
}

const decode = (s) => s
  .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ");
const strip = (s) => decode(s.replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();

function attr(tag, name) {
  const m = tag.match(new RegExp(`${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i"));
  return m ? decode(m[1] ?? m[2]) : null;
}

function parseHead(html) {
  const metas = [...html.matchAll(/<meta\b[^>]*>/gi)].map((m) => m[0]);
  const links = [...html.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]);
  const metaContent = (key, val) => {
    const tag = metas.find((t) => (attr(t, key) || "").toLowerCase() === val);
    return tag ? attr(tag, "content") : null;
  };
  const canonicals = links.filter((t) => (attr(t, "rel") || "").toLowerCase() === "canonical").map((t) => attr(t, "href"));
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const h1s = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map((m) => strip(m[1])).filter(Boolean);
  const hrefs = [...html.matchAll(/<a\b[^>]*\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)].map((m) => decode(m[1] ?? m[2]));
  const robotsMetas = metas.filter((t) => ["robots", "googlebot"].includes((attr(t, "name") || "").toLowerCase())).map((t) => attr(t, "content"));
  return {
    title: titleMatch ? strip(titleMatch[1]) : null,
    description: metaContent("name", "description"),
    canonicals,
    robotsMeta: robotsMetas.join(", ") || null,
    h1s,
    hrefs,
    textLength: strip(html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, "")).length,
  };
}

// --------------------------------------------------------- robots.txt
function parseRobots(text) {
  const groups = [];
  let current = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    const m = line.match(/^([a-z-]+)\s*:\s*(.*)$/i);
    if (!m) continue;
    const [, key, value] = m;
    const k = key.toLowerCase();
    if (k === "user-agent") {
      if (!current || current.rules.length) { current = { agents: [], rules: [] }; groups.push(current); }
      current.agents.push(value.toLowerCase());
    } else if ((k === "allow" || k === "disallow") && current) {
      current.rules.push({ type: k, path: value });
    }
  }
  const group = groups.find((g) => g.agents.includes("googlebot")) || groups.find((g) => g.agents.includes("*"));
  const sitemaps = [...text.matchAll(/^sitemap\s*:\s*(\S+)/gim)].map((m) => m[1]);
  return { rules: group ? group.rules : [], sitemaps };
}

function robotsVerdict(rules, url) {
  const u = new URL(url);
  const target = u.pathname + u.search;
  let best = null;
  for (const rule of rules) {
    if (!rule.path) continue;
    const re = new RegExp("^" + rule.path.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$"));
    if (re.test(target) && (!best || rule.path.length > best.path.length || (rule.path.length === best.path.length && rule.type === "allow"))) best = rule;
  }
  return best && best.type === "disallow" ? `blocked by "Disallow: ${best.path}"` : "allowed";
}

// ------------------------------------------------------------ fetching
async function fetchOnce(url) {
  const res = await fetch(encodeForRequest(url), { redirect: "manual", headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml,*/*" } });
  const location = res.headers.get("location");
  const type = res.headers.get("content-type") || "";
  const body = type.includes("text/html") && res.status < 300 ? await res.text() : (await res.arrayBuffer(), "");
  return { status: res.status, location: location ? new URL(location, url).toString() : null, type, xRobots: res.headers.get("x-robots-tag"), body };
}

async function follow(url) {
  const hops = [];
  let current = url;
  for (let i = 0; i < 10; i++) {
    let r;
    try { r = await fetchOnce(current); } catch (error) { return { hops, error: String(error.message || error) }; }
    hops.push({ url: current, status: r.status, location: r.location });
    if (r.status >= 300 && r.status < 400 && r.location) {
      if (hops.some((h) => h.url === r.location)) return { hops, error: "redirect loop" };
      current = r.location;
      continue;
    }
    return { hops, final: { url: current, ...r } };
  }
  return { hops, error: "more than 10 redirects" };
}

async function loadSitemap(url, seen = new Set()) {
  if (seen.has(url)) return [];
  seen.add(url);
  const res = await fetch(url, { headers: { "user-agent": UA } });
  const xml = await res.text();
  if (res.status !== 200) throw new Error(`sitemap ${url} answered ${res.status}`);
  if (!/<(urlset|sitemapindex)\b/.test(xml)) throw new Error(`sitemap ${url} is not sitemap XML`);
  const locs = [...xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)].map((m) => decode(m[1]));
  if (/<sitemapindex\b/.test(xml)) {
    const nested = [];
    for (const child of locs) nested.push(...(await loadSitemap(localise(child), seen)));
    return nested;
  }
  return locs;
}

// ------------------------------------------------------- expectations
/**
 * The correct end state for each class of URL in the GSC export. Ordered:
 * the first matching rule wins. `kind` drives the checks in `evaluate`.
 */
const SHOPIFY_PREFIXES = ["/cdn/", "/cdn", "/sf_private_access_tokens", "/customer_authentication/", "/collections/clearance"];
const NOINDEX_UTILITY = ["/cart", "/search", "/track-order"];

const EXPECTED_REDIRECTS = {
  "/bulk-orders": "/bulk-enquiry",
  "/guides": "/blog",
  "/categories/client-gifts": "/gifting/client-appreciation",
  "/categories/corporate-gifts": "/corporate-gifting",
  "/categories/employee-appreciation-gifts": "/gifting/employee-appreciation",
  "/categories/employee-welcome-kits": "/categories/joining-gifts",
  "/categories/festive-corporate-gifts": "/occasions/festive-corporate-gifting",
  "/categories/gift-sets-hampers": "/gift-sets",
  "/categories/tech-electronics": "/gifting/tech-corporate-gifts",
  "/diwali-2026": "/occasions/diwali-corporate-gifts",
  "/products/journal-and-matching-pen-set": "/products/journal-matching-pen-set",
  "/products/minimal-notebook-and-pen-set": "/products/minimal-notebook-pen-set",
  "/products/refined-folio-and-pen-gift-set": "/products/refined-folio-pen-gift-set",
  "/products/notebook-and-pen-executive-set": "/products/notebook-pen-executive-set",
  "/products/classic-pen-and-keychain-welcome-set": "/products/classic-pen-keychain-welcome-set",
  "/products/grey-folio-and-notebook-set": "/products/grey-folio-notebook-set",
  "/pages/contact": "/contact",
  "/collections": "/categories",
  "/collections/corporate-gift-sets": "/gift-sets",
  "/collections/frontpage": "/shop",
};

// Diwali products archived after the 2026 season. No active product is an
// equivalent, so they stay a genuine 404 (not 410: they are expected back for
// the next season, and reactivating the row restores the page with no code
// change). A product-to-landing-page redirect is what Google treats as a soft 404.
const ARCHIVED_SEASONAL = new Set([
  "/products/copper-festive-bottle-and-diya-hamper",
  "/products/white-festive-flask-and-tumbler-hamper",
  "/products/copper-celebration-hamper",
  "/products/premium-diya-and-glass-gift-box",
  "/products/black-celebration-flask-and-mug-hamper",
  "/products/executive-black-mug-and-diary-gift-box",
  "/products/black-festive-flask-and-cookie-hamper",
]);

function expectationFor(rawUrl) {
  const u = new URL(rawUrl);
  const p = u.pathname;
  const hostVariant = u.protocol !== "https:" || u.host !== "www.giftaguru.com";
  const base = { hostVariant };

  if (p.startsWith("/_next/static/") || p === "/favicon.ico") return { ...base, kind: "asset", note: "Static asset, not an HTML page. Google lists it because it fetched it while rendering. Nothing to index; leave crawlable so rendering works." };
  if (SHOPIFY_PREFIXES.some((x) => p === x || p.startsWith(x)) || p === "/&" || p === "/$") return { ...base, kind: "gone", note: "Former Shopify storefront asset or malformed path, with no equivalent. Should answer 410 Gone (404 acceptable)." };
  if (p.startsWith("/guides/")) return { ...base, kind: "redirect", to: p.replace("/guides/", "/blog/") };
  if (EXPECTED_REDIRECTS[p]) return { ...base, kind: "redirect", to: EXPECTED_REDIRECTS[p] };
  if (ARCHIVED_SEASONAL.has(p)) return { ...base, kind: "gone", note: "Seasonal Diwali product, archived after the 2026 season. Genuine 404 until reactivated." };
  if (p === "/products/annual-day-celebration-box" || p === "/products/black-envelope-notebook-navy-pen-gift-box-set") return { ...base, kind: "gone", note: "Shopify-era product that was never part of this catalogue, with no equivalent product." };
  if (NOINDEX_UTILITY.includes(p)) return { ...base, kind: "noindex", note: "Utility page. Intentionally noindex, follow." };
  if (p === "/bulk-enquiry" && u.search) return { ...base, kind: "canonicalised", to: "/bulk-enquiry", note: "Form pre-fill parameters. Correctly canonicalised to /bulk-enquiry." };
  if (p === "/shop" && u.searchParams.get("page") === "1") return { ...base, kind: "canonicalised", to: "/shop" };
  return { ...base, kind: "indexable", note: "Should be 200, self-canonical, indexable." };
}

const pathOf = (url) => { try { const u = new URL(url); return u.pathname + u.search; } catch { return url; } };
// "https://host" and "https://host/" are the same URL; compare without the root slash.
const sameUrl = (a, b) => Boolean(a && b) && a.replace(/^(https?:\/\/[^/]+)\/$/, "$1") === b.replace(/^(https?:\/\/[^/]+)\/$/, "$1");

function evaluate(row, result, exp, ctx) {
  const problems = [];
  const hops = result.hops;
  const final = result.final;
  const first = hops[0];
  if (result.error) problems.push(result.error);

  // Host canonicalisation: one permanent hop straight to the final https://www URL.
  if (exp.hostVariant && !LOCAL) {
    if (!first || ![301, 308].includes(first.status)) problems.push(`host variant did not answer a permanent redirect (got ${first?.status})`);
    if (hops.length - 1 > 2) problems.push(`redirect chain of ${hops.length - 1} hops`);
  }

  const finalPath = final ? pathOf(productionise(final.url)) : null;
  const head = final && final.body ? parseHead(final.body) : null;
  const canonical = head?.canonicals?.[0] ? productionise(head.canonicals[0]) : null;
  const robots = [head?.robotsMeta, final?.xRobots].filter(Boolean).join(" | ") || null;
  const noindex = /noindex/i.test(robots || "");

  switch (exp.kind) {
    case "asset":
      break;
    case "gone":
      if (final && ![404, 410].includes(final.status)) problems.push(`expected 404/410, got ${final.status} at ${finalPath}`);
      break;
    case "redirect": {
      const appHops = hops.filter((h) => h.status >= 300 && h.status < 400);
      const wantPerm = !exp.temporary;
      const pathHop = appHops.find((h) => h.location && pathOf(productionise(h.location)).split("?")[0] !== pathOf(productionise(h.url)).split("?")[0]);
      if (!pathHop) problems.push("no redirect to a new path");
      else if (wantPerm && ![301, 308].includes(pathHop.status)) problems.push(`path redirect is ${pathHop.status}, expected permanent 301/308`);
      if (finalPath?.split("?")[0] !== exp.to) problems.push(`ends at ${finalPath}, expected ${exp.to}`);
      if (final?.status !== 200) problems.push(`destination answered ${final?.status}`);
      if (noindex) problems.push(`destination is noindex (${robots})`);
      if (canonical && pathOf(canonical) !== exp.to) problems.push(`destination canonical is ${canonical}`);
      if (appHops.length > 2) problems.push(`redirect chain of ${appHops.length} hops`);
      break;
    }
    case "noindex":
      if (final?.status !== 200) problems.push(`expected 200, got ${final?.status}`);
      if (!noindex) problems.push("expected noindex, page is indexable");
      if (ctx.sitemap.has(`${PROD}${exp.to ?? pathOf(row.url)}`)) problems.push("noindex URL is listed in the sitemap");
      break;
    case "canonicalised":
      if (final?.status !== 200) problems.push(`expected 200, got ${final?.status}`);
      if (!canonical || pathOf(canonical) !== exp.to) problems.push(`canonical is ${canonical}, expected ${exp.to}`);
      break;
    case "indexable":
      if (final?.status !== 200) problems.push(`expected 200, got ${final?.status}`);
      if (noindex) problems.push(`noindex (${robots})`);
      if (!sameUrl(canonical, `${PROD}${finalPath}`)) problems.push(`canonical ${canonical} is not self`);
      if (!head?.title) problems.push("no <title>");
      if (!head?.description) problems.push("no meta description");
      if ((head?.h1s.length ?? 0) < 1) problems.push("no H1");
      if (![...ctx.sitemap].some((u) => sameUrl(u, `${PROD}${finalPath}`))) problems.push("not in sitemap");
      break;
  }

  if (final && head && head.canonicals.length > 1 && new Set(head.canonicals).size > 1) problems.push(`conflicting canonicals: ${head.canonicals.join(", ")}`);

  return {
    url: row.url,
    gscReason: row.gsc_reason,
    lastCrawled: row.last_crawled,
    expected: exp.kind + (exp.to ? ` -> ${exp.to}` : ""),
    chain: hops.map((h) => `${h.status}${h.location ? ` -> ${pathOf(productionise(h.location))}` : ""}`).join(" | "),
    finalStatus: final?.status ?? null,
    finalUrl: final ? productionise(final.url) : null,
    canonical,
    robots,
    robotsTxt: ctx.robotsRules ? robotsVerdict(ctx.robotsRules, row.url) : "n/a",
    inSitemap: final ? ctx.sitemap.has(productionise(final.url)) : false,
    title: head?.title ?? null,
    description: head?.description ?? null,
    h1: head?.h1s?.[0] ?? null,
    h1Count: head?.h1s?.length ?? 0,
    indexable: Boolean(final?.status === 200 && !noindex && sameUrl(canonical, productionise(final.url)) && head),
    note: exp.note ?? null,
    pass: problems.length === 0,
    problems,
  };
}

// --------------------------------------------------------------- main
async function pool(items, size, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: size }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); }
  }));
  return out;
}

const rows = parseCsv(fs.readFileSync(CSV, "utf8"));
console.log(`Auditing ${rows.length} URLs from ${CSV} against ${ORIGIN}${LOCAL ? " (local mode: host checks skipped)" : ""}\n`);

const robotsRes = await fetch(`${ORIGIN}/robots.txt`, { headers: { "user-agent": UA } });
const robotsText = await robotsRes.text();
const robots = parseRobots(robotsText);
const sitemapUrl = robots.sitemaps[0] ?? `${PROD}/sitemap.xml`;
const sitemapList = (await loadSitemap(localise(sitemapUrl))).map(productionise);
const sitemap = new Set(sitemapList);
const sitemapChecks = [];
if (robotsRes.status !== 200) sitemapChecks.push(`robots.txt answered ${robotsRes.status}`);
if (!robots.sitemaps.some((s) => productionise(s) === `${PROD}/sitemap.xml`)) sitemapChecks.push(`robots.txt does not reference ${PROD}/sitemap.xml (has ${robots.sitemaps.join(", ") || "none"})`);
const offDomain = sitemapList.filter((u) => !u.startsWith(`${PROD}/`) && u !== PROD);
if (offDomain.length) sitemapChecks.push(`${offDomain.length} sitemap URLs not on ${PROD}: ${offDomain.slice(0, 3).join(", ")}`);
if (sitemap.size !== sitemapList.length) sitemapChecks.push(`sitemap has ${sitemapList.length - sitemap.size} duplicate entries`);

const ctx = { sitemap, robotsRules: robots.rules };
const results = await pool(rows, 6, async (row) => {
  const exp = expectationFor(row.url);
  const res = await follow(localise(row.url));
  return evaluate(row, res, exp, ctx);
});

// ------------------------------------------------------- site crawl
let crawl = null;
if (CRAWL) {
  const linkTargets = new Map(); // production path -> Set(source page)
  const pageResults = await pool(sitemapList, 6, async (url) => {
    const res = await follow(localise(url));
    const final = res.final;
    const head = final?.body ? parseHead(final.body) : null;
    const canonical = head?.canonicals?.[0] ? productionise(head.canonicals[0]) : null;
    const robotsMeta = [head?.robotsMeta, final?.xRobots].filter(Boolean).join(" | ");
    const problems = [];
    if (res.hops.length > 1) problems.push(`redirects: ${res.hops.map((h) => h.status).join(" -> ")}`);
    if (final?.status !== 200) problems.push(`status ${final?.status}`);
    if (/noindex/i.test(robotsMeta)) problems.push("noindex");
    if (!sameUrl(canonical, url)) problems.push(`canonical ${canonical}`);
    if (!head?.title) problems.push("no title");
    if (!head?.description) problems.push("no description");
    if ((head?.h1s.length ?? 0) !== 1) problems.push(`${head?.h1s.length ?? 0} H1s`);
    for (const href of head?.hrefs ?? []) {
      let target;
      try { target = new URL(href, localise(url)); } catch { continue; }
      if (productionise(target.origin) !== PROD) continue;
      const key = target.pathname + target.search;
      if (!linkTargets.has(key)) linkTargets.set(key, new Set());
      linkTargets.get(key).add(new URL(url).pathname);
    }
    return { url, status: final?.status ?? null, title: head?.title ?? null, h1: head?.h1s?.[0] ?? null, words: Math.round((head?.textLength ?? 0) / 6), problems };
  });

  // Every distinct internal link target, checked once.
  const targets = [...linkTargets.keys()].filter((p) => !p.startsWith("/_next/") && !p.startsWith("/api/") && !p.includes("#"));
  const linkStatus = await pool(targets, 8, async (p) => {
    const r = await follow(localise(`${PROD}${p}`));
    return { path: p, first: r.hops[0]?.status, final: r.final?.status, to: r.final ? pathOf(productionise(r.final.url)) : null };
  });
  const badLinks = linkStatus.filter((l) => l.first !== 200 && !(l.path.startsWith("/bulk-enquiry?")))
    .map((l) => ({ ...l, linkedFrom: [...linkTargets.get(l.path)].slice(0, 5), linkedFromCount: linkTargets.get(l.path).size }));
  const orphans = sitemapList.filter((u) => {
    const p = new URL(u).pathname;
    return p !== "/" && !linkTargets.has(p);
  });
  crawl = { pages: pageResults, badLinks, orphans };
}

// ------------------------------------------------------------- output
const failed = results.filter((r) => !r.pass);
for (const r of results) {
  console.log(`${r.pass ? "PASS" : "FAIL"}  ${r.url}\n      ${r.gscReason} | expected ${r.expected} | ${r.chain}${r.problems.length ? `\n      ! ${r.problems.join("; ")}` : ""}`);
}
console.log(`\nrobots.txt: ${robotsRes.status}, sitemap: ${sitemapList.length} URLs${sitemapChecks.length ? `\n! ${sitemapChecks.join("\n! ")}` : " (domain, duplicates and robots reference OK)"}`);
if (crawl) {
  const badPages = crawl.pages.filter((p) => p.problems.length);
  console.log(`\nSitemap crawl: ${crawl.pages.length} pages, ${badPages.length} with problems`);
  for (const p of badPages) console.log(`  ${p.url}: ${p.problems.join("; ")}`);
  console.log(`Internal links pointing at non-200 URLs: ${crawl.badLinks.length}`);
  for (const l of crawl.badLinks) console.log(`  ${l.path} (${l.first} -> ${l.final} ${l.to}) from ${l.linkedFromCount} pages e.g. ${l.linkedFrom.join(", ")}`);
  console.log(`Sitemap URLs with no internal link from any sitemap page: ${crawl.orphans.length}`);
  for (const o of crawl.orphans) console.log(`  ${o}`);
}
console.log(`\n${results.length - failed.length}/${results.length} GSC URLs match their expected end state.`);

if (OUT) {
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify({ origin: ORIGIN, generatedAt: new Date().toISOString(), sitemapCount: sitemapList.length, sitemapChecks, results, crawl }, null, 2));
  console.log(`Wrote ${OUT}`);
}

const crawlFailures = crawl ? crawl.pages.filter((p) => p.problems.length).length + crawl.badLinks.length : 0;
process.exit(failed.length || sitemapChecks.length || crawlFailures ? 1 : 0);
