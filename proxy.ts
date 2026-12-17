import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { siteUrl } from "@/lib/env";
import { isRemovedLegacyPath } from "@/lib/seo/removed-paths";
import { updateSession } from "@/lib/supabase/middleware";

const GONE_HTML =
  '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>Page removed | Gifta Guru</title></head>' +
  '<body style="font-family:system-ui,sans-serif;max-width:40rem;margin:4rem auto;padding:0 1rem"><h1>This page has been removed</h1>' +
  '<p>It belonged to an earlier version of this website and is no longer available.</p><p><a href="/shop">Browse corporate gifts</a> or <a href="/">return home</a>.</p></body></html>';

export async function proxy(request: NextRequest) {
  const requestedUrl = new URL(request.url);

  // Former Shopify storefront paths: answer 410 Gone in one response, on any
  // host, rather than redirecting apex to www first and then returning 404.
  // See lib/seo/removed-paths.ts.
  if (isRemovedLegacyPath(requestedUrl.pathname)) {
    return new NextResponse(GONE_HTML, {
      status: 410,
      headers: { "content-type": "text/html; charset=utf-8", "x-robots-tag": "noindex", "cache-control": "public, max-age=86400" },
    });
  }

  // Canonical URLs, the sitemap and structured data all use www. Redirect the
  // apex host before any application work so historic Shopify paths discovered
  // on giftaguru.com cannot split indexing signals from www.giftaguru.com.
  const canonicalUrl = new URL(siteUrl());
  if (
    requestedUrl.host.toLowerCase() !== canonicalUrl.host.toLowerCase() ||
    requestedUrl.protocol.toLowerCase() !== canonicalUrl.protocol.toLowerCase()
  ) {
    requestedUrl.protocol = canonicalUrl.protocol;
    requestedUrl.host = canonicalUrl.host;
    return NextResponse.redirect(requestedUrl, 308);
  }

  return updateSession(request);
}

export const config = {
  // Static files never need the session refresh, so they skip the proxy
  // invocation entirely.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|woff2?|pdf|mp4)$).*)"],
};
