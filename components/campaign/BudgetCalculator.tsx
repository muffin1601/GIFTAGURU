"use client";

import { useRef, useState } from "react";
import type { StorefrontKit } from "@/lib/campaign/service";
import { formatInr } from "@/lib/campaign/engine";
import { useCart } from "@/components/cart/CartProvider";
import { useCampaignShop, useKitPurchase, verdictMessage } from "@/components/campaign/CampaignShop";
import { trackCampaign } from "@/lib/campaign/track";

/**
 * Corporate gifting budget calculator. Uses the same quote function as quick
 * view and the same GST/shipping formulas as checkout, so the estimate here is
 * the amount charged -- there is no extra fee waiting at payment.
 */
export default function BudgetCalculator({ kits }: { kits: StorefrontKit[] }) {
  const { kitById, startEnquiry, openCart, cycleSequence } = useCampaignShop();
  const { gstRatePercent } = useCart();
  const [kitId, setKitId] = useState(kits[0]?.id ?? "");
  const kit = kitById.get(kitId) ?? null;
  const [recipients, setRecipients] = useState(25);
  const [perRecipient, setPerRecipient] = useState(1);
  const purchase = useKitPurchase(kit, recipients * perRecipient);
  const used = useRef(false);

  function touched() {
    if (used.current) return;
    used.current = true;
    trackCampaign("calculator_use", { kitId, cycle: cycleSequence });
  }

  if (!kit || !purchase.quote) return null;
  const quote = purchase.quote;
  const problem = verdictMessage(purchase.verdict);
  const needsQuote = !purchase.verdict.ok && purchase.verdict.reason === "needs-quote";

  return (
    <div className="grid gap-6 rounded-2xl border border-line bg-white p-4 sm:p-6 lg:grid-cols-[1fr_1fr] lg:gap-10">
      <form className="grid content-start gap-4" onSubmit={(event) => event.preventDefault()} onChange={touched}>
        <label className="grid gap-1.5 text-sm font-semibold text-pine-950">
          Gifting kit
          <select value={kitId} onChange={(event) => setKitId(event.target.value)} className="field-input min-h-12 font-normal">
            {kits.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name} – {formatInr(option.offerPrice)} + GST
              </option>
            ))}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="grid gap-1.5 text-sm font-semibold text-pine-950">
            Recipients
            <input type="number" inputMode="numeric" min={1} max={10000} value={recipients} onChange={(event) => setRecipients(Math.max(1, Math.min(10000, Number(event.target.value) || 1)))} className="field-input min-h-12 font-normal" />
          </label>
          <label className="grid gap-1.5 text-sm font-semibold text-pine-950">
            Kits per recipient
            <input type="number" inputMode="numeric" min={1} max={20} value={perRecipient} onChange={(event) => setPerRecipient(Math.max(1, Math.min(20, Number(event.target.value) || 1)))} className="field-input min-h-12 font-normal" />
          </label>
        </div>
        <p className="text-sm text-ink-700">
          Total quantity: <strong className="text-pine-950">{purchase.quantity} kits</strong> · minimum {purchase.minimum}
        </p>
        {purchase.brandingOffered ? (
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input type="checkbox" checked={purchase.branding} onChange={(event) => purchase.setBranding(event.target.checked)} className="size-5 accent-pine-800" />
            Logo branding (+{formatInr(kit.brandingCharge!)} per kit)
          </label>
        ) : (
          <p className="text-sm text-ink-600">{kit.isCustomizable ? "Logo branding for this kit is priced on enquiry." : "Branding is not available for this kit."}</p>
        )}
      </form>

      <div className="rounded-xl bg-champagne-100 p-4 sm:p-5">
        <dl className="space-y-2 text-sm">
          <Line term="Price per kit" value={`${formatInr(kit.offerPrice)}`} />
          <Line term="Quantity" value={`${purchase.quantity}`} />
          <Line term="Product subtotal" value={formatInr(quote.productSubtotal)} />
          <Line term="Branding" value={quote.brandingTotal > 0 ? formatInr(quote.brandingTotal) : "–"} />
          <Line term={`GST (${gstRatePercent}%)`} value={formatInr(quote.gst)} />
          <Line term="Delivery" value={quote.shipping > 0 ? formatInr(quote.shipping) : "Free"} />
          <div className="flex items-baseline justify-between gap-4 border-t border-champagne-300 pt-3">
            <dt className="font-semibold text-pine-950">Estimated order value</dt>
            <dd className="font-display text-3xl tabular-nums text-pine-950" aria-live="polite">{formatInr(quote.total)}</dd>
          </div>
          {quote.savings > 0 ? <Line term="Your savings" value={formatInr(quote.savings)} strong /> : null}
        </dl>
        {problem ? <p role="status" className="mt-3 text-sm font-medium text-red-700">{problem}</p> : null}
        {purchase.message ? <p role="status" className={`mt-3 text-sm font-medium ${purchase.message.tone === "error" ? "text-red-700" : "text-pine-700"}`}>{purchase.message.text}</p> : null}
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button type="button" disabled={!purchase.canBuy || purchase.busy !== null} onClick={async () => { if (await purchase.add()) openCart(); }} className="btn min-h-12 rounded-full border border-pine-800 bg-white text-sm font-semibold text-pine-900 disabled:opacity-50">
            {purchase.busy === "add" ? "Adding…" : "Add to Cart"}
          </button>
          <button type="button" disabled={!purchase.canBuy || purchase.busy !== null} onClick={() => void purchase.buyNow()} className="btn min-h-12 rounded-full bg-pine-800 text-sm font-semibold text-ivory hover:bg-pine-900 disabled:opacity-50">
            {purchase.busy === "buy" ? "Starting…" : "Buy Now"}
          </button>
          <button type="button" onClick={() => startEnquiry(kit.id, purchase.quantity, purchase.branding)} className={`btn min-h-12 rounded-full text-sm font-semibold ${needsQuote ? "bg-pine-800 text-ivory" : "border border-line-strong bg-white text-ink-900"}`}>
            Request Bulk Quotation
          </button>
          <a
            href={purchase.whatsappUrl()}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => trackCampaign("whatsapp_click", { kitId: kit.id, cycle: cycleSequence })}
            className="btn min-h-12 rounded-full border border-line-strong bg-white text-sm font-semibold text-ink-900"
          >
            Discuss on WhatsApp
          </a>
        </div>
        <p className="mt-3 text-xs text-ink-600">Single delivery address. Splitting delivery across cities is priced per destination at checkout.</p>
      </div>
    </div>
  );
}

function Line({ term, value, strong = false }: { term: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 ${strong ? "font-semibold text-pine-700" : ""}`}>
      <dt className={strong ? "" : "text-ink-700"}>{term}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}
