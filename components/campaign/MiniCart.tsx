"use client";

import { useEffect, useRef } from "react";
import Image from "next/image";
import Link from "next/link";
import { Minus, Plus, Trash2, X } from "lucide-react";
import { cartItemUnitPrice, useCart } from "@/components/cart/CartProvider";
import { formatInr } from "@/lib/campaign/engine";
import { MAX_DIRECT_PURCHASE_QUANTITY } from "@/lib/config/store";
import { trackCampaign } from "@/lib/campaign/track";

/**
 * Mini-cart drawer over the same server-owned cart as /cart. Quantity changes
 * and removals go through the existing cart actions, so the drawer, the
 * header badge and the cart page can never disagree.
 */
export default function MiniCart({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { items, subtotal, giftWrapPrice, gstRatePercent, shippingCharge, freeShippingThreshold, updateQuantity, removeItem, pending, error } = useCart();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const shipping = subtotal >= freeShippingThreshold ? 0 : shippingCharge;
  const gst = Math.round((subtotal * gstRatePercent) / 100);
  const savings = items.reduce((sum, item) => {
    const original = item.offer?.eligible ? item.offer.originalPrice : null;
    return original && item.offer && original > item.offer.offerPrice ? sum + (original - item.offer.offerPrice) * item.quantity : sum;
  }, 0);
  const blocked = items.some((item) => item.requiresSalesQuote || item.exceedsStock || (item.offer && !item.offer.eligible));

  return (
    <dialog
      ref={ref}
      aria-labelledby="mini-cart-title"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === ref.current) ref.current?.close();
      }}
      className="ny-dialog fixed inset-x-0 bottom-0 top-auto m-0 h-[85dvh] w-full sm:inset-y-0 sm:left-auto sm:right-0 sm:h-dvh sm:w-[26rem]"
    >
      <div className="flex h-full flex-col rounded-t-2xl bg-ivory shadow-2xl sm:rounded-none">
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <h2 id="mini-cart-title" className="font-display text-2xl text-pine-950">Your cart</h2>
          <button type="button" onClick={() => ref.current?.close()} className="grid size-11 place-items-center rounded-full hover:bg-sunken" aria-label="Close cart">
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>

        {items.length === 0 ? (
          <div className="grid flex-1 place-items-center p-8 text-center">
            <div>
              <p className="text-ink-700">Your cart is empty.</p>
              <button type="button" onClick={() => ref.current?.close()} className="btn btn-primary mt-4">Browse New Year kits</button>
            </div>
          </div>
        ) : (
          <>
            <ul className="flex-1 divide-y divide-line overflow-y-auto px-5" aria-busy={pending}>
              {items.map((item) => (
                <li key={item.lineId} className="flex gap-3 py-4">
                  <div className="relative size-16 shrink-0 overflow-hidden rounded-lg bg-white">
                    {item.image ? <Image src={item.image} alt="" fill sizes="4rem" className="object-contain" /> : null}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold leading-snug text-pine-950">{item.name}</p>
                    <p className="text-xs text-ink-600">
                      {formatInr(cartItemUnitPrice(item))} / kit + GST
                      {item.logoBranding ? " · logo branding" : ""}
                    </p>
                    {item.offer && !item.offer.eligible ? <p className="mt-1 text-xs font-medium text-red-700">{item.offer.reason}</p> : null}
                    {item.exceedsStock ? <p className="mt-1 text-xs font-medium text-red-700">Only {item.maxQuantity} available.</p> : null}
                    <div className="mt-2 flex items-center gap-2">
                      <div className="inline-flex h-10 items-center rounded-full border border-line-strong">
                        <button
                          type="button"
                          className="grid size-10 place-items-center disabled:opacity-40"
                          aria-label={`Decrease quantity of ${item.name}`}
                          disabled={pending || item.quantity <= item.minQuantity}
                          onClick={() => updateQuantity(item.lineId, item.quantity - 1)}
                        >
                          <Minus className="size-3.5" aria-hidden="true" />
                        </button>
                        <span className="w-9 text-center text-sm font-semibold tabular-nums" aria-live="polite">{item.quantity}</span>
                        <button
                          type="button"
                          className="grid size-10 place-items-center disabled:opacity-40"
                          aria-label={`Increase quantity of ${item.name}`}
                          disabled={pending || item.quantity >= Math.min(MAX_DIRECT_PURCHASE_QUANTITY, item.maxQuantity)}
                          onClick={() => updateQuantity(item.lineId, item.quantity + 1)}
                        >
                          <Plus className="size-3.5" aria-hidden="true" />
                        </button>
                      </div>
                      <button type="button" onClick={() => removeItem(item.lineId)} className="grid size-10 place-items-center rounded-full text-ink-600 hover:text-red-700" aria-label={`Remove ${item.name}`}>
                        <Trash2 className="size-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  <p className="text-sm font-semibold tabular-nums text-pine-950">{formatInr(cartItemUnitPrice(item) * item.quantity + (item.giftWrap ? giftWrapPrice : 0))}</p>
                </li>
              ))}
            </ul>
            <div className="border-t border-line bg-white px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-4">
              {error ? <p role="alert" className="mb-2 text-sm text-red-700">{error}</p> : null}
              <dl className="space-y-1 text-sm">
                <div className="flex justify-between"><dt className="text-ink-700">Subtotal</dt><dd className="tabular-nums">{formatInr(subtotal)}</dd></div>
                <div className="flex justify-between"><dt className="text-ink-700">GST ({gstRatePercent}%)</dt><dd className="tabular-nums">{formatInr(gst)}</dd></div>
                <div className="flex justify-between"><dt className="text-ink-700">Delivery</dt><dd>{shipping > 0 ? formatInr(shipping) : "Free"}</dd></div>
                {savings > 0 ? <div className="flex justify-between font-semibold text-pine-700"><dt>Offer savings</dt><dd className="tabular-nums">{formatInr(savings)}</dd></div> : null}
                <div className="flex justify-between border-t border-line pt-2 text-base font-semibold text-pine-950"><dt>Total</dt><dd className="tabular-nums">{formatInr(subtotal + gst + shipping)}</dd></div>
              </dl>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Link href="/cart" className="btn min-h-12 rounded-full border border-pine-800 bg-white font-semibold text-pine-900">View cart</Link>
                {blocked ? (
                  <span className="btn min-h-12 cursor-not-allowed rounded-full bg-pine-800/50 font-semibold text-ivory" aria-disabled="true">Checkout</span>
                ) : (
                  <Link href="/checkout" onClick={() => trackCampaign("checkout_start", { value: subtotal })} className="btn min-h-12 rounded-full bg-pine-800 font-semibold text-ivory hover:bg-pine-900">
                    Checkout
                  </Link>
                )}
              </div>
              {blocked ? <p className="mt-2 text-xs text-red-700">Resolve the highlighted items to continue.</p> : null}
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
