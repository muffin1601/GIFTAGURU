import { NextResponse } from "next/server";
import { searchProducts } from "@/lib/data/products";

// Results are public catalogue data and identical for every visitor, so the
// CDN can answer repeats of the same query. Five minutes matches the
// storefront's ISR window.
const CACHE_HEADERS = { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" };

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  // A product name or code is never this long; capping it bounds the
  // ILIKE scans a scripted caller can force.
  const q = searchParams.get("q")?.slice(0, 100) || undefined;
  const category = searchParams.get("category")?.slice(0, 100) || undefined;

  const products = await searchProducts({
    query: q,
    categorySlug: category,
    limit: 10,
  });

  return NextResponse.json({
    results: products.map((product) => ({
      id: product.id,
      slug: product.slug,
      name: product.name,
      category: product.category,
      image: product.image,
      price: product.price,
      productCode: product.productCode ?? null,
    })),
  }, { headers: CACHE_HEADERS });
}
