"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Check, Minus, Plus, ShoppingBag, X, Zap } from "lucide-react";
import type { StorefrontKit } from "@/lib/campaign/service";
import { BADGE_LABELS, displayPrice, formatInr } from "@/lib/campaign/engine";
import { useCart } from "@/components/cart/CartProvider";
import { trackCampaign } from "@/lib/campaign/track";
import { useCampaignShop, useKitPurchase, verdictMessage } from "@/components/campaign/CampaignShop";
import SocialIcon from "@/components/ui/SocialIcon";

export default function KitQuickView({
  kit,
  onClose,
  onAdded,
}: {
  kit: StorefrontKit | null;
  onClose: () => void;
  onAdded: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const opener = useRef<Element | null>(null);

  // Native modal dialog: focus is trapped, Escape closes, the page behind is
  // inert, and focus returns to the card that opened it.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (kit && !dialog.open) {
      opener.current = document.activeElement;
      dialog.showModal();
    } else if (!kit && dialog.open) {
      dialog.close();
    }
  }, [kit]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="kit-quick-view-title"
      onClose={() => {
        onClose();
        if (opener.current instanceof HTMLElement) opener.current.focus({ preventScroll: true });
      }}
      onClick={(event) => {
        // Clicking the backdrop (the dialog element itself) closes it.
        if (event.target === dialogRef.current) dialogRef.current?.close();
      }}
      className="ny-dialog fixed inset-x-0 bottom-0 top-auto m-0 w-full sm:inset-0 sm:m-auto sm:h-fit sm:w-[min(64rem,calc(100vw-3rem))]"
    >
      {kit ? <QuickViewBody key={kit.id} kit={kit} onClose={() => dialogRef.current?.close()} onAdded={onAdded} /> : null}
    </dialog>
  );
}

function QuickViewBody({ kit, onClose, onAdded }: { kit: StorefrontKit; onClose: () => void; onAdded: () => void }) {
  const [imageIndex, setImageIndex] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const { shippingTimeline, shippingMessage } = useCart();
  const { preview, purchasable, startEnquiry, cycleSequence, kits, openKit } = useCampaignShop();
  const purchase = useKitPurchase(kit);
  const image = kit.images[imageIndex] ?? kit.images[0];
  const quote = purchase.quote!;
  const problem = verdictMessage(purchase.verdict);

  return (
    <div className="flex max-h-[92dvh] flex-col overflow-hidden rounded-t-2xl bg-ivory text-ink-900 shadow-2xl sm:max-h-[90dvh] sm:rounded-2xl">
      <div className="flex items-center justify-between border-b border-line px-4 py-3 sm:px-6">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-pine-800">₹{displayPrice(kit.band)} New Year Gift</p>
        <button type="button" onClick={onClose} className="grid size-11 place-items-center rounded-full text-ink-700 hover:bg-sunken" aria-label="Close quick view">
          <X className="size-5" aria-hidden="true" />
        </button>
      </div>

      <div className="grid overflow-y-auto sm:grid-cols-[1fr_1.1fr]">
        {/* Gallery */}
        <div className="bg-white p-4 sm:p-6">
          <button type="button" aria-label={zoomed ? "Zoom out product image" : "Zoom product image"} aria-pressed={zoomed} onClick={() => setZoomed(!zoomed)} className="relative block aspect-square w-full cursor-zoom-in overflow-hidden rounded-xl bg-white">
            {image ? (
              <Image src={image.url} alt={image.alt} fill sizes="(min-width: 640px) 30rem, 100vw" className={`object-contain transition-transform ${zoomed ? "scale-150" : ""}`} />
            ) : (
              <span className="absolute inset-0 grid place-items-center text-sm text-ink-600">Image coming soon</span>
            )}
          </button>
          {kit.images.length > 1 ? (
            <div className="mt-3 flex gap-2 overflow-x-auto" role="group" aria-label="Kit images">
              {kit.images.map((candidate, index) => (
                <button
                  key={candidate.url}
                  type="button"
                  onClick={() => setImageIndex(index)}
                  aria-label={`Show image ${index + 1} of ${kit.images.length}`}
                  aria-pressed={index === imageIndex}
                  className={`relative size-16 shrink-0 overflow-hidden rounded-lg border-2 bg-white ${index === imageIndex ? "border-pine-800" : "border-transparent"}`}
                >
                  <Image src={candidate.url} alt="" fill sizes="4rem" className="object-contain transition-transform hover:scale-150 focus:scale-150" />
                </button>
              ))}
            </div>
          ) : null}
        </div>

        {/* Details */}
        <div className="flex flex-col gap-5 p-4 sm:p-6">
          <div>
            {kit.badges.length > 0 ? (
              <ul className="mb-2 flex flex-wrap gap-1.5" aria-label="Highlights">
                {kit.badges.map((badge) => (
                  <li key={badge} className="rounded-full bg-champagne-200 px-2.5 py-0.5 text-[0.7rem] font-semibold text-pine-950">{BADGE_LABELS[badge]}</li>
                ))}
              </ul>
            ) : null}
            <h2 id="kit-quick-view-title" className="font-display text-2xl leading-tight text-pine-950 sm:text-3xl">{kit.name}</h2>
            {kit.description ? <p className="mt-2 text-sm leading-6 text-ink-700">{kit.description}</p> : null}
          </div>

          <div className="rounded-xl border border-champagne-300/60 bg-champagne-100 p-4">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="font-display text-4xl text-pine-950">{formatInr(kit.offerPrice)}</span>
              <span className="text-sm text-ink-700">per kit</span>
              {kit.originalPrice !== null && kit.discountPercent ? (
                <>
                  <span className="text-sm text-ink-600 line-through">{formatInr(kit.originalPrice)}</span>
                  <span className="rounded bg-pine-800 px-2 py-0.5 text-xs font-semibold text-ivory">{kit.discountPercent}% off</span>
                </>
              ) : null}
            </div>
          </div>

          <section aria-labelledby="kit-contents-title">
            <h3 id="kit-contents-title" className="text-sm font-semibold text-pine-950">What&apos;s in the kit</h3>
            <ul className="mt-2 space-y-1.5 text-sm text-ink-800">
              {kit.items.map((item) => (
                <li key={item.label} className="flex gap-2">
                  <Check className="mt-0.5 size-4 shrink-0 text-pine-700" aria-hidden="true" />
                  <span>
                    {item.quantity > 1 ? `${item.quantity} × ` : ""}
                    {item.productSlug ? <Link href={`/products/${item.productSlug}`} className="link-underline">{item.label}</Link> : item.label}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-lg bg-white p-3">
              <dt className="text-xs text-ink-600">Availability</dt>
              <dd className="font-semibold text-pine-950">{kit.stock > 0 ? (kit.stock < 100 ? `${kit.stock} kits available` : "In stock") : "Out of stock"}</dd>
            </div>
            <div className="rounded-lg bg-white p-3">
              <dt className="text-xs text-ink-600">Delivery</dt>
              <dd className="font-semibold text-pine-950">{shippingTimeline}</dd>
            </div>
            <div className="rounded-lg bg-white p-3">
              <dt className="text-xs text-ink-600">Branding</dt>
              <dd className="font-semibold text-pine-950">
                {kit.brandingCharge !== null ? `Logo branding +${formatInr(kit.brandingCharge)}/kit` : kit.isCustomizable ? "On bulk enquiry" : "Not available"}
              </dd>
            </div>
          </dl>

          {kit.specifications.length > 0 ? (
            <details className="rounded-lg border border-line bg-white px-3">
              <summary className="cursor-pointer py-3 text-sm font-semibold text-pine-950">Specifications</summary>
              <dl className="pb-3 text-sm">
                {kit.specifications.map((spec) => (
                  <div key={spec.label} className="flex justify-between gap-4 border-t border-line py-2">
                    <dt className="text-ink-600">{spec.label}</dt>
                    <dd className="text-right text-ink-900">{spec.value}</dd>
                  </div>
                ))}
              </dl>
            </details>
          ) : null}

          {/* Quantity and live total */}
          <div className="space-y-3 rounded-xl border border-line bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label htmlFor="qv-quantity" className="text-sm font-semibold text-pine-950">Quantity</label>
              <div className="inline-flex h-12 items-center rounded-full border border-line-strong">
                <button type="button" className="grid size-12 place-items-center rounded-full disabled:opacity-40" aria-label="Decrease quantity" disabled={purchase.quantity <= purchase.minimum} onClick={() => purchase.setQuantity(purchase.quantity - 1)}>
                  <Minus className="size-4" aria-hidden="true" />
                </button>
                <input
                  id="qv-quantity"
                  type="number"
                  inputMode="numeric"
                  min={purchase.minimum}
                  value={purchase.quantity}
                  onChange={(event) => purchase.setQuantity(Number(event.target.value))}
                  className="w-16 bg-transparent text-center font-semibold tabular-nums [appearance:textfield] focus:outline-none [&::-webkit-inner-spin-button]:appearance-none"
                />
                <button type="button" className="grid size-12 place-items-center rounded-full" aria-label="Increase quantity" onClick={() => purchase.setQuantity(purchase.quantity + 1)}>
                  <Plus className="size-4" aria-hidden="true" />
                </button>
              </div>
            </div>
            {purchase.brandingOffered ? (
              <label className="flex min-h-11 items-center gap-3 text-sm">
                <input type="checkbox" checked={purchase.branding} onChange={(event) => purchase.setBranding(event.target.checked)} className="size-5 accent-pine-800" />
                <span>Add logo branding (+{formatInr(kit.brandingCharge!)} per kit). We&apos;ll collect your artwork after you order.</span>
              </label>
            ) : null}
            <dl className="space-y-1.5 border-t border-line pt-3 text-sm">
              <Row term={`Kits (${purchase.quantity} × ${formatInr(kit.offerPrice)})`} value={formatInr(quote.productSubtotal)} />
              {quote.brandingTotal > 0 ? <Row term="Logo branding" value={formatInr(quote.brandingTotal)} /> : null}
              {quote.gst > 0 ? <Row term="GST" value={formatInr(quote.gst)} /> : null}
              <Row term="Shipping" value={quote.shipping > 0 ? formatInr(quote.shipping) : "Free"} />
              <div className="flex justify-between gap-4 border-t border-line pt-2 text-base font-semibold text-pine-950">
                <dt>Total payable</dt>
                <dd className="tabular-nums">{formatInr(quote.total)}</dd>
              </div>
              {quote.savings > 0 ? <p className="text-xs font-semibold text-pine-700">You save {formatInr(quote.savings)} on this order.</p> : null}
            </dl>
            <p className="text-xs text-ink-600">{shippingMessage}.</p>
            {problem ? <p role="status" className="text-sm font-medium text-red-700">{problem}</p> : null}
            {purchase.message ? (
              <p role="status" className={`text-sm font-medium ${purchase.message.tone === "error" ? "text-red-700" : "text-pine-700"}`}>{purchase.message.text}</p>
            ) : null}
            {!purchasable ? (
              <p role="status" className="text-sm text-ink-700">
                {preview ? "Preview mode: draft kits cannot be bought." : "Online ordering is not available right now. You can still request a quote."}
              </p>
            ) : null}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={!purchase.canBuy || purchase.busy !== null}
              onClick={async () => {
                if (await purchase.add()) onAdded();
              }}
              className="btn min-h-12 rounded-full border border-pine-800 bg-white font-semibold text-pine-900 hover:bg-pine-100 disabled:opacity-50"
            >
              <ShoppingBag className="size-4" aria-hidden="true" />
              {purchase.busy === "add" ? "Adding…" : "Add to Cart"}
            </button>
            <button
              type="button"
              disabled={!purchase.canBuy || purchase.busy !== null}
              onClick={() => void purchase.buyNow()}
              className="btn min-h-12 rounded-full bg-pine-800 font-semibold text-ivory hover:bg-pine-900 disabled:opacity-50"
            >
              <Zap className="size-4" aria-hidden="true" />
              {purchase.busy === "buy" ? "Starting…" : "Buy Now"}
            </button>
            <a
              href={purchase.whatsappUrl()}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => trackCampaign("whatsapp_click", { kitId: kit.id, band: kit.band, cycle: cycleSequence })}
              className="btn min-h-12 rounded-full border border-line-strong bg-white text-sm font-semibold text-ink-900 hover:border-[#25D366]"
            >
              <SocialIcon platform="whatsapp" className="size-4 text-[#1da851]" />
              WhatsApp Enquiry
            </a>
            <button
              type="button"
              onClick={() => startEnquiry(kit.id, purchase.quantity, purchase.branding)}
              className="btn min-h-12 rounded-full border border-line-strong bg-white text-sm font-semibold text-ink-900 hover:border-pine-800"
            >
              Bulk Enquiry
            </button>
            <div className="mt-4 border-t border-line pt-4">
              <h3 className="text-sm font-semibold text-pine-950">You may also like</h3>
              <div className="mt-2 grid gap-2">
                {kits.filter((candidate) => candidate.id !== kit.id).sort((a, b) => Number(b.band === kit.band) - Number(a.band === kit.band)).slice(0, 3).map((candidate) => (
                  <button key={candidate.id} type="button" onClick={() => openKit(candidate.id)} className="flex min-h-11 items-center justify-between gap-3 rounded-lg border border-line bg-white px-3 py-2 text-left text-xs hover:border-pine-800">
                    <span>{candidate.name}</span><strong>{formatInr(candidate.offerPrice)}</strong>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Row({ term, value }: { term: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-ink-700">{term}</dt>
      <dd className="tabular-nums text-ink-900">{value}</dd>
    </div>
  );
}
