"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Minus, Plus } from "lucide-react";
import Container from "@/components/ui/Container";
import Button from "@/components/ui/Button";
import { cartItemUnitPrice, useCart } from "@/components/cart/CartProvider";
import { MAX_DIRECT_PURCHASE_QUANTITY, SALES_QUOTE_MESSAGE } from "@/lib/config/store";
import { formatPrice } from "@/lib/utils";
import { shippingForLines } from "@/lib/checkout/shipments";

export default function CartPageClient({ signedIn = false }: { signedIn?: boolean }) {
  const {
    items,
    merchandiseSubtotal,
    giftWrapTotal,
    subtotal,
    giftWrapPrice,
    minOrderQuantityMessage,
    freeShippingThreshold,
    shippingCharge,
    gstRatePercent,
    updateQuantity,
    removeItem,
    pending,
    ready,
    error,
  } = useCart();
  const [quantityMessage, setQuantityMessage] = useState<string | null>(null);
  const requiresSalesQuote = items.some((item) => item.requiresSalesQuote);
  const hasEndedOffer = items.some((item) => item.offer && !item.offer.eligible);
  // Only verified original prices produce a saving; kits without one show none.
  const offerSavings = items.reduce((sum, item) => {
    const original = item.offer?.eligible ? item.offer.originalPrice : null;
    return original && item.offer && original > item.offer.offerPrice ? sum + (original - item.offer.offerPrice) * item.quantity : sum;
  }, 0);

  // Same formula as checkout and the server order route -- shipping and GST
  // only depend on the merchandise+gift-wrap subtotal, not the address, so
  // there's no reason to make the shopper wait until checkout to see them.
  const shippingTotal = shippingForLines(
    items.map((item) => ({ lineTotal: item.lineTotal, offerQuantity: item.offer ? item.quantity : undefined })),
    { freeShippingThreshold, shippingCharge },
  );
  const gstTotal = Math.round((subtotal * gstRatePercent) / 100);
  const grandTotal = subtotal + shippingTotal + gstTotal;

  // The cart is read after hydration; don't tell a shopper with a full basket
  // that it is empty while that read is in flight.
  if (!ready) {
    return (
      <Container className="py-24 sm:py-32">
        <p className="type-eyebrow" role="status">Loading your cart…</p>
      </Container>
    );
  }

  if (items.length === 0) {
    return (
      <Container className="py-24 sm:py-32">
        <div className="max-w-lg">
          <span className="type-eyebrow">Cart</span>
          <h1 className="type-h1 mt-4">Your gifting journey starts here.</h1>
          <p className="type-lead mt-5">
            Browse our corporate collections and add gifts for quote-ready checkout.
          </p>
          <div className="mt-9 flex flex-wrap gap-3">
            <Button href="/shop">Explore Gifts</Button>
            <Button href="/bulk-enquiry" variant="secondary">
              Request a Quote
            </Button>
          </div>
        </div>
      </Container>
    );
  }

  return (
    <Container className="py-12 sm:py-16">
      <h1 className="type-h1">Cart</h1>

      <div className="mt-10 grid gap-12 lg:grid-cols-[1fr_22rem] lg:gap-16">
        <section aria-label="Cart items">
          <div className="border-t border-line">
            {items.map((item) => (
              // The cart-line id, not the product id: the same product can
              // legitimately occupy several lines with different personalization.
              <div key={item.lineId} className="grid gap-5 border-b border-line py-6 sm:grid-cols-[96px_1fr_auto]">
                {/* Decorative duplicate of the product-name link below, so it
                    is hidden from assistive tech and skipped by Tab rather
                    than presented as a second, nameless link to the same
                    place. Same treatment ProductCard already uses. */}
                <Link
                  href={`/products/${item.slug}`}
                  aria-hidden="true"
                  tabIndex={-1}
                  className="relative aspect-square overflow-hidden border border-line bg-surface"
                >
                  {item.image ? (
                    <Image src={item.image} alt="" fill sizes="96px" className="object-contain p-2" />
                  ) : null}
                </Link>

                <div className="min-w-0">
                  <Link
                    href={`/products/${item.slug}`}
                    className="link-underline font-display text-lg text-navy-950"
                  >
                    {item.name}
                  </Link>
                  {item.productCode ? <p className="type-meta mt-1">Product code: {item.productCode}</p> : null}
                  <p className="type-meta mt-1">Minimum order: {item.minQuantity} units</p>
                  {item.personalizationText ? (
                    <p className="type-meta mt-1">Text: {item.personalizationText}</p>
                  ) : null}
                  {item.logoFileName ? (
                    <p className="type-meta mt-1">Logo: {item.logoFileName}</p>
                  ) : null}
                  {item.giftWrap && !item.requiresSalesQuote ? (
                    <p className="type-meta mt-1">Gift wrap: {formatPrice(giftWrapPrice)}</p>
                  ) : null}
                  {item.requiresSalesQuote ? (
                    <p className="field-error mt-2.5 text-sm">{SALES_QUOTE_MESSAGE}</p>
                  ) : (
                    <p className="mt-2.5 text-sm font-semibold text-navy-950">
                      {formatPrice(cartItemUnitPrice(item))} / unit
                    </p>
                  )}
                  {item.offer ? (
                    item.offer.eligible ? (
                      <p className="type-meta mt-1">
                        <Link href={item.offer.campaignPath} className="link-underline">{item.offer.campaignName}</Link>
                        {item.logoBranding && item.offer.brandingCharge != null
                          ? ` · includes logo branding (${formatPrice(item.offer.brandingCharge)} / kit)`
                          : ""}
                      </p>
                    ) : (
                      <p role="alert" className="field-error mt-1.5 text-xs">
                        {item.offer.reason} Remove it to continue to checkout.
                      </p>
                    )
                  ) : null}
                  {item.exceedsStock ? (
                    <p role="status" className="field-error mt-1.5 text-xs">
                      Only {item.maxQuantity} in stock — reduce the quantity to check out.
                    </p>
                  ) : null}
                </div>

                <div className="flex items-center justify-between gap-4 sm:flex-col sm:items-end sm:justify-start">
                  <div className="inline-flex h-10 items-center border border-line bg-surface">
                    <button
                      type="button"
                      aria-label={`Decrease quantity of ${item.name}`}
                      disabled={pending}
                      className="px-3 text-navy-950 transition-colors duration-200 hover:text-gold-600 disabled:opacity-50"
                      onClick={() => {
                        if (item.quantity - 1 < item.minQuantity)
                          setQuantityMessage(minOrderQuantityMessage);
                        updateQuantity(item.lineId, item.quantity - 1);
                      }}
                    >
                      <Minus className="h-4 w-4" aria-hidden="true" strokeWidth={1.5} />
                    </button>
                    <span className="min-w-10 text-center text-sm font-semibold">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      aria-label={`Increase quantity of ${item.name}`}
                      // Stock is re-checked server-side regardless; disabling
                      // here just avoids an inevitable round-trip rejection.
                      disabled={pending || item.quantity >= item.maxQuantity}
                      className="px-3 text-navy-950 transition-colors duration-200 hover:text-gold-600 disabled:opacity-50"
                      onClick={() => {
                        if (item.quantity >= MAX_DIRECT_PURCHASE_QUANTITY) {
                          setQuantityMessage(SALES_QUOTE_MESSAGE);
                          return;
                        }
                        updateQuantity(item.lineId, item.quantity + 1);
                      }}
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" strokeWidth={1.5} />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeItem(item.lineId)}
                    disabled={pending}
                    className="link-underline text-xs font-semibold uppercase tracking-[0.08em] text-ink-500 disabled:opacity-50"
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div aria-live="polite">
            {/* Server-side rejection (stock, minimum quantity) takes priority
                over the optimistic client-side hint. */}
            {error ? (
              <p role="alert" className="field-error mt-5">
                {error}
              </p>
            ) : quantityMessage ? (
              <p role="alert" className="field-error mt-5">
                {quantityMessage}
              </p>
            ) : null}
          </div>
        </section>

        <aside className="cart-summary h-fit lg:sticky lg:top-44" aria-label="Order summary">
          <h2 className="type-eyebrow">Order Summary</h2>

          {requiresSalesQuote ? (
            <div className="mt-5 border-y border-line py-5">
              <p className="font-semibold text-navy-950">Sales quote required</p>
              <p className="type-body mt-2">{SALES_QUOTE_MESSAGE}</p>
              <Link href="/bulk-enquiry" className="btn btn-primary mt-4">Request a quote</Link>
            </div>
          ) : (
          <dl className="mt-5 border-t border-line text-sm">
            {[
              ["Merchandise", formatPrice(merchandiseSubtotal)],
              ...(giftWrapTotal > 0 ? [["Gift wrap", formatPrice(giftWrapTotal)]] : []),
              ["Shipping", shippingTotal > 0 ? formatPrice(shippingTotal) : "Free"],
              [`GST (${gstRatePercent}%)`, formatPrice(gstTotal)],
            ].map(([term, value]) => (
              <div key={term} className="flex justify-between gap-4 border-b border-line py-3">
                <dt className="text-ink-700">{term}</dt>
                <dd className="text-right text-navy-950">{value}</dd>
              </div>
            ))}
            {offerSavings > 0 ? (
              <div className="flex justify-between gap-4 border-b border-line py-3">
                <dt className="text-ink-700">New Year offer savings</dt>
                <dd className="text-right font-semibold text-emerald-800">{formatPrice(offerSavings)}</dd>
              </div>
            ) : null}
            <div className="flex justify-between gap-4 py-4">
              <dt className="font-semibold text-navy-950">Total</dt>
              <dd className="font-display text-xl text-navy-950">{formatPrice(grandTotal)}</dd>
            </div>
          </dl>
          )}

          {/* Checkout requires an account. Sending a signed-out shopper
              straight to /login (rather than to /checkout, which would bounce
              them) keeps the step visible instead of surprising. The basket is
              merged into their account on sign-in, so nothing is lost. */}
          {!requiresSalesQuote && hasEndedOffer ? (
            <p role="alert" className="field-error mt-3 text-sm">
              An offer in your cart has ended. Remove that item to continue to checkout.
            </p>
          ) : null}
          {!requiresSalesQuote && !hasEndedOffer ? (
            <Button href={signedIn ? "/checkout" : "/login?next=/checkout"} className="mt-3 w-full">
              {signedIn ? "Continue to Checkout" : "Sign in to Checkout"}
            </Button>
          ) : null}

          {!signedIn && !requiresSalesQuote ? (
            <p className="type-meta mt-3 text-center">
              Your cart is saved. New customer?{" "}
              <Link href="/signup?next=/checkout" className="link-underline text-navy-950">
                Create an account
              </Link>
              .
            </p>
          ) : null}

          <div className="mt-8 border-t border-line pt-6">
            <p className="text-sm font-medium text-navy-950">Need a larger corporate order?</p>
            <p className="type-body mt-1.5">
              Our gifting team can price volumes, branding and multi-city dispatch.
            </p>
            <Link href="/bulk-enquiry" className="link-underline mt-3 inline-block text-sm font-semibold text-navy-950">
              Talk to our team
            </Link>
          </div>
        </aside>
      </div>
    </Container>
  );
}
