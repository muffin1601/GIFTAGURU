import type { MetadataRoute } from "next";
import { prisma } from "@/lib/prisma";
import { PROMO_KIT_TAG } from "@/lib/campaign/engine";
import { isDatabaseConfigured } from "@/lib/env";
import { siteUrl } from "@/lib/env";
import { categories as fallbackCategories } from "@/data/categories";
import { allLandingHubPaths, allLandingPages } from "@/lib/seo/content";
import { seasonalHubs } from "@/lib/seo/content/seasonal";
import { getPublishedBlogPosts } from "@/lib/blog/data";
import { getProductSeoContent } from "@/lib/seo/content/products";
import { products as fallbackProducts } from "@/data/products";
import { legacySeoRedirects } from "@/lib/seo/legacy-redirects";

export const revalidate = 3600;

function absoluteUrl(url: string, base: string) {
  return new URL(url, `${base}/`).toString();
}

const redirectSources = new Set<string>(legacySeoRedirects.map((redirect) => redirect.source));

/**
 * Database-driven. The previous version listed URLs from data/products.ts
 * and data/categories.ts -- static bootstrap fixtures with a single sample
 * product -- so the sitemap never reflected the real catalog admins actually
 * manage. This reads the same tables the storefront renders from, and only
 * includes what's genuinely live: active products, published collections.
 *
 * lastModified uses each row's real updatedAt, not the request time, so
 * Google can tell an unchanged product from one that was just edited.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();

  // Indexable, canonical, publicly useful pages only. Utility/account/auth
  // routes are intentionally absent -- they carry a noindex directive
  // instead (see lib/seo/metadata.ts usages), so listing them here would
  // contradict that signal.
  const staticRoutes = [
    "",
    "/shop",
    "/new-year-2027",
    "/corporate-gifting",
    "/categories",
    "/custom-gifts",
    // /bulk-orders permanently redirects to this canonical enquiry route.
    "/bulk-enquiry",
    "/about",
    "/contact",
    "/blog",
    "/locations",
    "/locations/new-delhi",
    "/privacy-policy",
    "/terms-and-conditions",
  ];

  const staticEntries: MetadataRoute.Sitemap = staticRoutes.map((route) => ({
    url: `${base}${route}`,
    changeFrequency: route === "" ? "daily" : "weekly",
    priority: route === "" ? 1 : 0.7,
  }));

  // Seasonal campaign hubs (/diwali-2026, ...). Read from the same registry
  // the routes render from, so a hub cannot exist without being listed here.
  // Crawled more often than an evergreen page because demand for these is
  // concentrated into a few weeks.
  const seasonalEntries: MetadataRoute.Sitemap = seasonalHubs.filter((hub) => hub.slug !== "diwali-2026").map((hub) => ({
    url: `${base}/${hub.slug}`,
    changeFrequency: "weekly" as const,
    priority: 0.8,
  }));

  // Editorial SEO pages (industries, gifting use-cases, occasions and multi-piece
  // gift sets) plus their hubs. Guides now permanently redirect to /blog, so
  // they must never be emitted beside their canonical blog URLs.
  // routes and the footer read from, so a page cannot exist without being
  // listed here.
  const landingEntries: MetadataRoute.Sitemap = [
    ...allLandingHubPaths().filter((path) => path !== "/guides").map((path) => ({
      url: `${base}${path}`,
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
    ...allLandingPages().filter((page) => page.family !== "guides").map((page) => ({
      url: `${base}${page.path}`,
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
  ];

  if (!isDatabaseConfigured()) {
    // No database configured (e.g. a fresh checkout of this repo): fall back
    // to the bundled fixture categories rather than emit an empty sitemap.
    const posts = await getPublishedBlogPosts();
    return [
      ...staticEntries,
      ...seasonalEntries,
      ...landingEntries,
      ...fallbackCategories.filter((category) => !redirectSources.has(`/categories/${category.slug}`)).map((category) => ({
        url: `${base}/categories/${category.slug}`,
        changeFrequency: "weekly" as const,
        priority: 0.7,
      })),
      ...fallbackProducts.map((product) => ({
        url: `${base}/products/${getProductSeoContent(product.slug)?.slug ?? product.slug}`,
        changeFrequency: "weekly" as const,
        priority: 0.6,
      })),
      ...posts.filter((post) => !post.canonicalUrl || post.canonicalUrl === `${base}/blog/${post.slug}`).map((post) => ({
        url: `${base}/blog/${post.slug}`,
        lastModified: post.updatedAt,
        changeFrequency: "monthly" as const,
        priority: 0.5,
        images: [absoluteUrl(post.featuredImageUrl, base)],
      })),
    ];
  }

  const [collections, products, posts] = await Promise.all([
    prisma.collection.findMany({
      where: {
        isPublished: true,
        products: { some: { product: { status: "active" } } },
      },
      select: { slug: true, updatedAt: true },
    }),
    prisma.product.findMany({
      // Campaign kits redirect to their campaign page, which is listed above.
      where: { status: "active", NOT: { occasionTags: { has: PROMO_KIT_TAG } } },
      select: { slug: true, updatedAt: true },
    }),
    getPublishedBlogPosts(),
  ]);

  return [
    ...staticEntries,
    ...seasonalEntries,
    ...landingEntries,
    ...collections.filter((collection) => !redirectSources.has(`/categories/${collection.slug}`)).map((collection) => ({
      url: `${base}/categories/${collection.slug}`,
      lastModified: collection.updatedAt,
      changeFrequency: "weekly" as const,
      priority: 0.7,
    })),
    // One entry per canonical slug (aliases collapse onto it), and never a
    // path that next.config.ts redirects away.
    ...products.filter((product, index, all) => all.findIndex((item) => (getProductSeoContent(item.slug)?.slug ?? item.slug) === (getProductSeoContent(product.slug)?.slug ?? product.slug)) === index)
      .filter((product) => !redirectSources.has(`/products/${getProductSeoContent(product.slug)?.slug ?? product.slug}`)).map((product) => ({
      url: `${base}/products/${getProductSeoContent(product.slug)?.slug ?? product.slug}`,
      lastModified: product.updatedAt,
      changeFrequency: "weekly" as const,
      priority: 0.6,
    })),
    ...posts.filter((post) => !post.canonicalUrl || post.canonicalUrl === `${base}/blog/${post.slug}`).map((post) => ({
      url: `${base}/blog/${post.slug}`,
      lastModified: post.updatedAt,
      changeFrequency: "monthly" as const,
      priority: 0.5,
      images: [absoluteUrl(post.featuredImageUrl, base)],
    })),
  ];
}
