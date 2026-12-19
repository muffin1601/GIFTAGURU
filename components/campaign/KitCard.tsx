"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { Eye, ShoppingBag } from "lucide-react";
import type { StorefrontKit } from "@/lib/campaign/service";
import { BADGE_LABELS, displayPrice, formatInr } from "@/lib/campaign/engine";
import { kitAsProduct, useCampaignShop } from "@/components/campaign/CampaignShop";
import { useCart } from "@/components/cart/CartProvider";
import { trackCampaign } from "@/lib/campaign/track";

/**
 * One kit. Everything shown here is real data from the kit record: badges
 * only appear when an admin has set them, discount and savings only when a
 * verified original price exists, and stock is the sellable figure from
 * inventory. Nothing is fabricated to manufacture urgency.
 */
export default function KitCard({
  kit,
  priority = false,
  compact = false,
  headingLevel = 3,
}: {
  kit: StorefrontKit;
  priority?: boolean;
  compact?: boolean;
  /** 4 when the card sits under a group heading, keeping the outline valid. */
  headingLevel?: 3 | 4;
}) {
  const Heading = headingLevel === 4 ? "h4" : "h3";
  const { openKit, openCart, purchasable, startEnquiry, cycleSequence } = useCampaignShop();
  const { addItem } = useCart();
  const router = useRouter();
  const [state, setState] = useState<{ busy: "add" | "buy" | null; error: string | null }>({ busy: null, error: null });
  const image = kit.images[0];
  const minimum = kit.minQuantity;
  const soldOut = kit.stock < minimum;
  // The global .btn is uppercase, letter-spaced and tall-padded: too wide for a
  // two-column phone grid. Phones get one tidy line; sm+ keeps the site style.
  const btn = "btn min-h-10 whitespace-nowrap px-2 py-0 text-[0.8rem] normal-case tracking-normal sm:min-h-11 sm:px-3 sm:text-xs sm:uppercase sm:tracking-[0.04em]";
  const contents = kit.items.map((item) => (item.quantity > 1 ? `${item.quantity} × ${item.label}` : item.label));

  async function quickAdd(intent: "add" | "buy") {
    setState({ busy: intent, error: null });
    const result = await addItem(kitAsProduct(kit), { quantity: minimum, replace: intent === "buy" });
    setState({ busy: null, error: result.error ?? null });
    if (result.error) return;
    trackCampaign(intent === "buy" ? "buy_now" : "add_to_cart", { kitId: kit.id, band: kit.band, kitName: kit.name, value: kit.offerPrice * minimum, cycle: cycleSequence });
    if (intent === "buy") {
      trackCampaign("checkout_start", { kitId: kit.id });
      router.push("/checkout");
    } else {
      openCart();
    }
  }

  return (
    <article id={`kit-${kit.id}`} data-kit-impression={kit.id} className="ny-card group relative flex h-full scroll-mt-32 flex-col overflow-hidden rounded-2xl border border-champagne-300/60 bg-white shadow-sm transition-shadow hover:shadow-lg">
      <button
        type="button"
        onClick={() => openKit(kit.id)}
        className="relative block aspect-square w-full overflow-hidden bg-white text-left max-[339px]:aspect-[4/3]"
        aria-label={`Quick view: ${kit.name}`}
      >
        {image ? (
          <Image
            src={image.url}
            alt={image.alt}
            fill
            sizes="(min-width: 1280px) 22rem, (min-width: 1024px) 30vw, (min-width: 640px) 45vw, 50vw"
            loading={priority ? "eager" : "lazy"}
            fetchPriority={priority ? "high" : "auto"}
            className="object-contain p-2 transition-transform duration-300 group-hover:scale-[1.04] motion-reduce:transform-none"
          />
        ) : (
          <span className="absolute inset-0 grid place-items-center text-sm text-ink-600">Image coming soon</span>
        )}
        <span className="absolute left-2 top-2 max-w-[calc(100%-1rem)] truncate rounded-full bg-pine-900 px-2 py-0.5 text-[0.65rem] font-bold text-champagne-200 sm:left-3 sm:top-3 sm:px-2.5 sm:py-1 sm:text-[0.7rem]">₹{displayPrice(kit.band)}<span className="max-[419px]:hidden"> New Year</span> Gift</span>
        {kit.discountPercent ? (
          <span className="absolute right-2 top-2 rounded-full bg-champagne-300 px-2 py-0.5 text-[0.65rem] sm:px-2.5 sm:py-1 sm:text-[0.7rem] font-bold text-pine-950 sm:right-3 sm:top-3">{kit.discountPercent}% off</span>
        ) : null}
        <span className="pointer-events-none absolute inset-x-3 bottom-3 hidden items-center justify-center gap-1.5 rounded-full bg-white/95 py-2 text-xs font-semibold text-pine-900 opacity-0 shadow transition-opacity group-hover:opacity-100 sm:flex">
          <Eye className="size-3.5" aria-hidden="true" /> Quick View
        </span>
      </button>

      <div className="flex min-w-0 flex-1 flex-col p-3 sm:p-4">
        {kit.isFeatured ? <p className="mb-1 text-xs font-semibold text-pine-700">Featured gift</p> : null}
        {kit.badges.length > 0 ? (
          <ul className="mb-1.5 flex flex-wrap gap-1" aria-label="Highlights">
            {kit.badges.slice(0, 2).map((badge) => (
              <li key={badge} className="rounded bg-champagne-100 px-1.5 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wide text-pine-800">{BADGE_LABELS[badge]}</li>
            ))}
          </ul>
        ) : null}
        <Heading className="font-display text-[0.95rem] leading-snug text-pine-950 sm:text-lg">
          <button type="button" onClick={() => openKit(kit.id)} title={kit.name} className="line-clamp-3 text-left hover:underline sm:line-clamp-none">{kit.name}</button>
        </Heading>
        {!compact ? (
          <p className="mt-1 line-clamp-1 text-xs leading-5 sm:line-clamp-2 text-ink-600 sm:text-[0.8rem]">
            <span className="sr-only">Includes: </span>
            {contents.join(" · ")}
          </p>
        ) : null}

        <div className="mt-2 flex flex-wrap items-baseline gap-x-2">
          <span className="font-display text-[1.4rem] leading-tight text-pine-950 sm:text-[1.7rem]">{formatInr(kit.offerPrice)}</span>
          {kit.originalPrice !== null && kit.discountPercent ? <span className="text-xs text-ink-600 line-through">{formatInr(kit.originalPrice)}</span> : null}
        </div>
        {kit.savingsPerUnit > 0 ? <p className="text-xs font-semibold text-pine-700">Save {formatInr(kit.savingsPerUnit)} per kit</p> : null}

        <dl className="mt-2 flex flex-wrap gap-x-3 gap-y-0.5 text-[0.7rem] text-ink-600 sm:text-xs">
          <div className="flex gap-1"><dt className="sr-only">Stock</dt><dd className={soldOut ? "font-semibold text-red-700" : "text-ink-800"}>{soldOut ? "Out of stock" : kit.stock < 100 ? `${kit.stock} available` : "In stock"}</dd></div>
          {kit.brandingCharge !== null || kit.isCustomizable ? <div><dd>Logo branding</dd></div> : null}
        </dl>

        <div className="mt-auto grid gap-2 pt-3 sm:pt-4">
          {purchasable && !soldOut ? (
            <>
              <button
                type="button"
                onClick={() => quickAdd("add")}
                disabled={state.busy !== null}
                aria-label={`Add to cart: ${kit.name}`}
                className={`${btn} w-full rounded-full bg-pine-800 font-semibold text-ivory hover:bg-pine-900 disabled:opacity-60 sm:text-sm`}
              >
                <ShoppingBag className="size-4 shrink-0" aria-hidden="true" />
                {state.busy === "add" ? "Adding…" : "Add to Cart"}
              </button>
              <div className="grid gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => quickAdd("buy")}
                  disabled={state.busy !== null}
                  className={`${btn} rounded-full border border-pine-800 bg-white font-semibold text-pine-900 hover:bg-pine-100 disabled:opacity-60`}
                >
                  {state.busy === "buy" ? "Starting…" : "Buy Now"}
                </button>
                <button type="button" onClick={() => openKit(kit.id)} className={`${btn} hidden rounded-full border border-line-strong bg-white font-semibold text-ink-900 hover:border-pine-800 sm:inline-flex`}>
                  Quick View
                </button>
              </div>
            </>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              <button type="button" onClick={() => startEnquiry(kit.id, minimum)} className={`${btn} rounded-full bg-pine-800 font-semibold text-ivory hover:bg-pine-900`}>
                Request Quote
              </button>
              <button type="button" onClick={() => openKit(kit.id)} className={`${btn} rounded-full border border-line-strong bg-white font-semibold text-ink-900 hover:border-pine-800`}>
                Quick View
              </button>
            </div>
          )}
          {purchasable && !soldOut ? (
            <button type="button" onClick={() => startEnquiry(kit.id, minimum)} className="min-h-9 text-xs font-semibold text-pine-800 underline-offset-4 hover:underline sm:min-h-11">
              Bulk Enquiry →
            </button>
          ) : null}
          {state.error ? <p role="alert" className="text-xs text-red-700">{state.error}</p> : null}
        </div>
      </div>
    </article>
  );
}
