import type { NextConfig } from "next";
import { legacySeoRedirects } from "./lib/seo/legacy-redirects";
import { productAliasRedirects } from "./lib/seo/product-alias-redirects";

// Admin-uploaded product images and customer logo uploads are served from
// Supabase storage's public URLs, which next/image refuses to optimize
// unless the host is explicitly allow-listed here.
const supabaseHostname = process.env.SUPABASE_URL ? new URL(process.env.SUPABASE_URL).hostname : undefined;

const nextConfig: NextConfig = {
  // Stops the framework and its version being advertised on every response.
  poweredByHeader: false,

  images: {
    // OFF since 2026-12-14. The Vercel account ran out of its Image
    // Optimization allowance: every size not already cached answered
    // "402 OPTIMIZED_IMAGE_REQUEST_PAYMENT_REQUIRED" and rendered as a broken
    // image. With this on, <Image> emits the file URL itself and the CDN serves
    // it as a static asset: no transformations, no quota. Product photos were
    // converted to WebP (~200-600 KB each) the same day to keep that affordable.
    // To re-enable (e.g. on Vercel Pro), delete this line; the settings below
    // then apply again.
    unoptimized: true,

    // Every distinct (src, width, quality, format) is a separately billed
    // transformation, and each one is re-transformed whenever its cache entry
    // expires. These settings keep that set small without lowering quality.
    //
    // 31 days instead of the 4-hour default. Safe because no image URL is
    // ever reused for different content: admin and customer uploads get a
    // random UUID path with upsert disabled, and files in public/ are
    // replaced under a new path. Keep it that way -- overwriting a file at
    // an existing path would serve the old optimized copy for up to 31 days.
    minimumCacheTTL: 2678400,
    // WebP only (the Next 16 default, made explicit). Adding AVIF would cache
    // and bill a second variant of every image for a ~20% byte saving.
    formats: ["image/webp"],
    // The default list also includes 3840. No source image here is wider than
    // 3000px (almost all are 2048px or less) and images are never enlarged,
    // so a 3840 request only produced a duplicate of the 2048 variant.
    deviceSizes: [640, 750, 828, 1080, 1200, 1920, 2048],
    // Default minus 32, which is never chosen: the smallest optimized slot on
    // the site is a 4rem (64px) thumbnail; 32px admin thumbnails are unoptimized.
    imageSizes: [48, 64, 96, 128, 256, 384],
    qualities: [75],
    remotePatterns: supabaseHostname
      ? [{ protocol: "https", hostname: supabaseHostname, pathname: "/storage/v1/object/public/**" }]
      : [],
  },

  // Admin image uploads (homepage banners, product images) go through Server
  // Actions, which reject bodies over 1MB by default. 5MB sits just above
  // Vercel's own 4.5MB request cap, which is the real ceiling in production.
  experimental: {
    serverActions: { bodySizeLimit: "5mb" },
  },

  // Consolidate the former storefront's discovered URLs into the current
  // canonical content. `permanent: true` produces an HTTP 308, preserving
  // query strings while telling search engines to transfer any signals to the
  // replacement URL.
  async redirects() {
    return [
      ...legacySeoRedirects.map((redirect) => ({ ...redirect, permanent: true })),
      // "-and-" product slug aliases -> canonical product URL (one 308 hop).
      ...productAliasRedirects().map((redirect) => ({ ...redirect, permanent: true })),
      { source: "/diwali-2026", destination: "/occasions/diwali-corporate-gifts", permanent: true },
      // Images moved on 2026-12-10. Emails already sent embed the old logo URL, and
      // social networks cache the old share image, so those two keep working.
      { source: "/SBanners/:path*", destination: "/images/brand/logo.png", permanent: true },
      { source: "/new-year-2027-share.jpg", destination: "/images/social/new-year-2027-share.jpg", permanent: true },
      // On 2026-12-14 every PNG under these folders became a WebP at the same
      // path (migration 0037). Keeps old URLs -- cached pages, image search,
      // links elsewhere -- resolving. The logo in images/brand stays a PNG and
      // is deliberately not matched. Note: if image optimization is ever turned
      // back on, the optimizer does NOT follow these redirects, so no stored
      // path may point at a .png here.
      { source: "/products/gift-sets/:path(.*)\\.png", destination: "/products/gift-sets/:path.webp", permanent: true },
      { source: "/images/:dir(banners|catalogue-2026)/:path(.*)\\.png", destination: "/images/:dir/:path.webp", permanent: true },
    ];
  },

  /**
   * Baseline security headers.
   *
   * The application previously sent none, which on a site that takes card
   * payments left the checkout page framable (clickjacking), allowed MIME
   * sniffing of user-uploaded logos, and leaked full referrer URLs to third
   * parties.
   *
   * Note what is deliberately NOT here: a script-src Content-Security-Policy.
   * Razorpay Checkout injects its own scripts, styles and iframes at runtime,
   * so a CSP has to be written against their current asset hosts and
   * revalidated whenever those change -- shipping a guessed one would break
   * payments. `frame-ancestors` is safe to set now because it constrains who
   * may embed US, not what we may load. See the QA report's recommendations.
   */
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), interest-cohort=()" },
          {
            // Two years, preload-eligible. Only ever sent over HTTPS by the
            // host; harmless on local http.
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
