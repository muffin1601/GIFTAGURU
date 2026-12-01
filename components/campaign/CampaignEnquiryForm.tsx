"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { formatInr, quoteKitOrder } from "@/lib/campaign/engine";
import { useCart } from "@/components/cart/CartProvider";
import { useCampaignShop } from "@/components/campaign/CampaignShop";
import { trackCampaign } from "@/lib/campaign/track";
import { trackGenerateLead } from "@/lib/analytics/ga4";
import { CAMPAIGN_LEAD_SOURCE } from "@/lib/campaign/constants";


/**
 * Bulk / branding enquiry. Submits to the existing /api/leads route, which
 * stores the lead, emails sales and forwards it to the CRM server-side (the
 * CRM key never reaches the browser). The server also drops a repeat of the
 * same enquiry within ten minutes, and the button locks while sending, so a
 * double tap cannot create two leads.
 */
export default function CampaignEnquiryForm() {
  const { kits, kitById, enquiry, slug, cycleSequence, origin } = useCampaignShop();
  const cart = useCart();
  const formRef = useRef<HTMLFormElement>(null);
  const [kitId, setKitId] = useState<string>("");
  const [quantity, setQuantity] = useState<number>(100);
  const [branding, setBranding] = useState(false);
  const [status, setStatus] = useState<{ state: "idle" | "sending" | "sent" | "error"; message?: string }>({ state: "idle" });

  // Prefill from whichever card, quick view or calculator started the
  // enquiry (adjusted during render), then move focus to the first field.
  const [seenNonce, setSeenNonce] = useState(enquiry.nonce);
  if (enquiry.nonce !== seenNonce) {
    setSeenNonce(enquiry.nonce);
    if (enquiry.kitId) setKitId(enquiry.kitId);
    if (enquiry.quantity) setQuantity(enquiry.quantity);
    setBranding(enquiry.branding);
    setStatus({ state: "idle" });
  }
  useEffect(() => {
    if (enquiry.nonce === 0) return;
    formRef.current?.querySelector<HTMLInputElement>("input[name=name]")?.focus({ preventScroll: true });
  }, [enquiry.nonce]);

  const kit = kitId ? kitById.get(kitId) : undefined;
  const estimate = kit
    ? quoteKitOrder({
        kit: { offerPrice: kit.offerPrice, originalPrice: kit.originalPrice, brandingCharge: kit.brandingCharge },
        quantity,
        withBranding: branding && kit.brandingCharge !== null,
        gstRatePercent: cart.gstRatePercent,
        shippingCharge: cart.shippingCharge,
        freeShippingThreshold: cart.freeShippingThreshold,
      }).subtotal
    : null;

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status.state === "sending") return;
    const data = new FormData(event.currentTarget);
    const customization = String(data.get("customization") ?? "").trim();
    const city = String(data.get("city") ?? "").trim();
    setStatus({ state: "sending" });

    const summary = [
      `${CAMPAIGN_LEAD_SOURCE} enquiry`,
      kit ? `Kit: ${kit.name} (₹${kit.band} kit, ${formatInr(kit.offerPrice)} per kit)` : "Kit: not decided yet / custom kit",
      `Quantity: ${quantity}`,
      branding ? "Logo branding required" : null,
      estimate !== null ? `Estimated order value (before taxes and delivery): ${formatInr(estimate)}` : null,
      customization ? `Requirements: ${customization}` : null,
    ].filter(Boolean).join("\n");

    try {
      const response = await fetch("/api/leads", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          type: "bulk_order",
          source: CAMPAIGN_LEAD_SOURCE,
          name: data.get("name"),
          company: data.get("company") || undefined,
          email: data.get("email"),
          phone: data.get("phone"),
          message: summary,
          requirementType: "New Year gifting kits",
          productId: kit?.productId ?? "",
          productName: kit?.name,
          productSlug: kit?.slug,
          productUrl: kit ? `${origin}/${slug}?kit=${kit.slug}` : `${origin}/${slug}`,
          quantity: String(quantity),
          budget: estimate !== null ? formatInr(estimate) : undefined,
          totalBudget: estimate !== null ? String(estimate) : undefined,
          deliveryLocation: city || undefined,
          brandingRequired: branding,
          brandingOptions: branding ? ["Logo branding"] : [],
          website: data.get("website") || undefined,
          campaign: {
            slug,
            ...(kit ? { kitId: kit.id } : {}),
            ...(cycleSequence ? { cycleSequence } : {}),
            ...(estimate !== null ? { estimatedValue: estimate } : {}),
            ...(customization ? { customization: customization.slice(0, 500) } : {}),
          },
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string; message?: string; duplicate?: boolean };
      if (!response.ok || (payload as { demo?: boolean }).demo) {
        setStatus({ state: "error", message: payload.error ?? "We couldn't send your enquiry. Please try again or message us on WhatsApp." });
        return;
      }
      setStatus({ state: "sent", message: payload.message });
      try { localStorage.setItem("gg_ny27_lead_submitted", "1"); } catch { /* Storage unavailable. */ }
      if (!payload.duplicate) {
        trackCampaign("enquiry_submit", { kitId: kit?.id ?? null, value: estimate ?? null, cycle: cycleSequence });
        trackGenerateLead({ formType: "campaign_bulk_enquiry", source: slug });
      }
    } catch {
      setStatus({ state: "error", message: "Network problem. Your details are still here; please try again." });
    }
  }

  if (status.state === "sent") {
    return (
      <div role="status" className="rounded-2xl border border-pine-700/30 bg-pine-100 p-6 text-center">
        <CheckCircle2 className="mx-auto size-10 text-pine-700" aria-hidden="true" />
        <p className="mt-3 font-display text-2xl text-pine-950">Thank you. Your enquiry is with our team.</p>
        <p className="mt-2 text-sm text-ink-700">{status.message ?? "We'll contact you shortly with availability and a quotation."}</p>
        <button type="button" onClick={() => setStatus({ state: "idle" })} className="btn btn-secondary mt-4">Send another enquiry</button>
      </div>
    );
  }

  return (
    <form ref={formRef} onSubmit={submit} className="grid gap-4 rounded-2xl border border-line bg-white p-4 sm:grid-cols-2 sm:p-6" noValidate={false}>
      <Field label="Your name" name="name" autoComplete="name" required minLength={2} />
      <Field label="Company" name="company" autoComplete="organization" />
      <Field label="Phone" name="phone" type="tel" autoComplete="tel" required pattern="[+]?[0-9\s\-]{10,15}" title="10 to 15 digits, optionally starting with +" inputMode="tel" />
      <Field label="Work email" name="email" type="email" autoComplete="email" required />
      <label className="grid gap-1.5 text-sm font-semibold text-pine-950">
        Gifting kit
        <select value={kitId} onChange={(event) => { setKitId(event.target.value); setQuantity((current) => Math.max(current, kitById.get(event.target.value)?.minQuantity ?? 1)); }} className="field-input min-h-12 font-normal">
          <option value="">Not sure yet / custom kit</option>
          {kits.map((option) => <option key={option.id} value={option.id}>{option.name} (₹{option.band})</option>)}
        </select>
      </label>
      <label className="grid gap-1.5 text-sm font-semibold text-pine-950">
        Quantity
        <input type="number" inputMode="numeric" min={kit?.minQuantity ?? 1} max={100000} required value={quantity} onChange={(event) => setQuantity(Math.max(kit?.minQuantity ?? 1, Number(event.target.value) || 1))} className="field-input min-h-12 font-normal" />
      </label>
      <Field label="Delivery city (optional)" name="city" autoComplete="address-level2" />
      <label className="flex min-h-12 items-center gap-3 self-end text-sm">
        <input type="checkbox" checked={branding} onChange={(event) => setBranding(event.target.checked)} className="size-5 accent-pine-800" />
        I need logo branding
      </label>
      <label className="grid gap-1.5 text-sm font-semibold text-pine-950 sm:col-span-2">
        Customisation requirements (optional)
        <textarea name="customization" rows={3} maxLength={500} className="field-input font-normal" placeholder="Logo placement, packaging, delivery date, multiple locations…" />
      </label>
      {/* Honeypot: hidden from people, filled by bots, rejected by the API. */}
      <div aria-hidden="true" className="hidden">
        <label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
      </div>
      <div className="flex flex-wrap items-center gap-4 sm:col-span-2">
        <button type="submit" disabled={status.state === "sending"} className="btn min-h-12 rounded-full bg-pine-800 px-8 font-semibold text-ivory hover:bg-pine-900 disabled:opacity-60">
          {status.state === "sending" ? "Sending…" : "Request Bulk Quotation"}
        </button>
        {estimate !== null ? <p className="text-sm text-ink-700">Estimated value: <strong className="text-pine-950">{formatInr(estimate)}</strong></p> : null}
      </div>
      {status.state === "error" ? <p role="alert" className="text-sm font-medium text-red-700 sm:col-span-2">{status.message}</p> : null}
    </form>
  );
}

function Field({ label, ...props }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="grid gap-1.5 text-sm font-semibold text-pine-950">
      {label}
      <input {...props} className="field-input min-h-12 font-normal" />
    </label>
  );
}
