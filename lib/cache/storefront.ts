import "server-only";
import { revalidatePath } from "next/cache";

/**
 * Purges every cached storefront page.
 *
 * Storefront pages are statically rendered and refreshed with ISR (see
 * app/layout.tsx). A product, price, category, collection, banner, FAQ,
 * testimonial or blog change can surface on many pages at once -- the home
 * grids, category pages, and every SEO landing page that lists products -- so
 * admin saves purge the whole tree rather than guessing which paths a record
 * appears on. Admin saves are rare, so the cost is a re-render on the next
 * visit to each page, not a sustained load.
 */
export function revalidateStorefront() {
  revalidatePath("/", "layout");
}
