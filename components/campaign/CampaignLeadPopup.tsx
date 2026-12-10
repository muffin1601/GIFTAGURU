"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { X } from "lucide-react";
import { indianMobile, type PopupSettings } from "@/lib/campaign/popup";
import { trackCampaign } from "@/lib/campaign/track";

const SEEN = "gg_ny27_popup_seen";
export const SUBMITTED = "gg_ny27_lead_submitted";

export default function CampaignLeadPopup({ settings, blocked, image }: { settings: PopupSettings; blocked: boolean; image?: { url: string; alt: string } }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const busy = useRef(false);
  const shown = useRef(false);
  const opener = useRef<HTMLElement | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "success">("idle");
  const [error, setError] = useState("");
  const dismiss = useCallback(() => {
    if (status !== "success") trackCampaign("popup_dismiss");
    opener.current?.focus({ preventScroll: true });
  }, [status]);

  useEffect(() => {
    if (!settings.enabled || shown.current) return;
    try { if (sessionStorage.getItem(SEEN) || localStorage.getItem(SUBMITTED)) return; } catch { /* Storage may be disabled. */ }
    const started = performance.now();
    const timer = setInterval(() => {
      try { if (localStorage.getItem(SUBMITTED)) { clearInterval(timer); return; } } catch { /* Storage unavailable. */ }
      if (performance.now() - started < settings.delaySeconds * 1000 || blocked || document.visibilityState !== "visible" || document.querySelector("dialog[open], [role=dialog][aria-modal=true]")) return;
      if (!dialog.current || shown.current) return;
      shown.current = true;
      try { sessionStorage.setItem(SEEN, "1"); } catch { /* Once per mounted visit. */ }
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      dialog.current.showModal();
      trackCampaign("popup_impression");
      clearInterval(timer);
    }, 200);
    return () => clearInterval(timer);
  }, [settings, blocked]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    const data = new FormData(event.currentTarget);
    const phone = indianMobile(String(data.get("phone") ?? ""));
    if (!phone) { setError("Enter a valid Indian mobile number starting with 6, 7, 8 or 9."); return; }
    busy.current = true;
    setStatus("loading");
    setError("");
    try {
      const url = new URL(window.location.href);
      const utm = Object.fromEntries(["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"].flatMap((key) => url.searchParams.has(key) ? [[key, url.searchParams.get(key)!.slice(0, 200)]] : []));
      const response = await fetch("/api/campaign/lead", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: data.get("name"), company: data.get("company"), email: data.get("email"), phone, website: data.get("website"), marketingConsent: data.get("marketingConsent") === "on", landingUrl: `${url.origin}${url.pathname}`, utm }),
      });
      const result = await response.json().catch(() => ({ error: "We could not save your details. Please try again shortly." }));
      if (!response.ok || result.demo) throw new Error(result.error ?? "We could not save your details. Please try again shortly.");
      try { localStorage.setItem(SUBMITTED, "1"); } catch { /* Session dismissal still applies. */ }
      setStatus("success");
      trackCampaign("popup_submit");
    } catch (err) { setError(err instanceof Error ? err.message : "Please try again shortly."); setStatus("idle"); }
    finally { busy.current = false; }
  }

  return (
    <dialog ref={dialog} aria-labelledby="ny-lead-title" onClose={dismiss} className="ny-dialog m-auto w-[min(48rem,calc(100vw-1.5rem))] rounded-2xl bg-white p-0 text-ink-900">
      <div className="relative">
      <button type="button" onClick={() => dialog.current?.close()} aria-label="Close offers form" className="absolute right-2 top-2 z-10 grid size-11 place-items-center rounded-full bg-white text-pine-950 shadow"><X className="size-5" /></button>
      <div className="grid max-h-[calc(100dvh-1.5rem)] overflow-y-auto overscroll-contain rounded-2xl bg-white sm:max-h-[90dvh] sm:grid-cols-[0.7fr_1fr]">
        <div className="hidden flex-col justify-center bg-pine-950 p-6 text-champagne-200 sm:flex">
          <p className="text-xs font-semibold uppercase tracking-widest">New Year 2027</p>
          <p className="mt-3 font-display text-4xl">A thoughtful start.<br />An affordable gift.</p>
          {image ? <div className="relative mt-6 aspect-square overflow-hidden rounded-xl bg-white"><Image src={image.url} alt={image.alt} fill sizes="20rem" className="object-contain p-3" /></div> : null}
          <p className="mt-4 text-sm">₹89 · ₹99 · ₹149 · ₹199 · ₹349 per kit</p>
        </div>
        <div className="p-5 pt-14 sm:p-7 sm:pt-14">
          <h2 id="ny-lead-title" className="font-display text-2xl text-pine-950">{status === "success" ? "Thank you for your interest!" : settings.heading}</h2>
          {status === "success" ? <p role="status" className="mt-4 text-sm leading-6">Your details have been saved. Our team can help you explore New Year gifting options. Continue browsing the offers below.</p> : <>
            <p className="mt-3 text-sm leading-6 text-ink-700">{settings.description}</p>
            <form onSubmit={submit} className="mt-5 space-y-3">
              <label className="block text-sm">Full name <span className="text-ink-600">(optional)</span><input name="name" autoComplete="name" maxLength={120} className="field-input mt-1 min-h-11 w-full" /></label>
              <label className="block text-sm">Mobile number <input name="phone" type="tel" autoComplete="tel" inputMode="tel" required maxLength={18} placeholder="+91 98765 43210" className="field-input mt-1 min-h-11 w-full" /></label>
              <label className="block text-sm">Email address <input name="email" type="email" autoComplete="email" required maxLength={254} className="field-input mt-1 min-h-11 w-full" /></label>
              <label className="block text-sm">Company name <span className="text-ink-600">(optional)</span><input name="company" autoComplete="organization" maxLength={160} className="field-input mt-1 min-h-11 w-full" /></label>
              <div className="hidden" aria-hidden="true"><input name="website" tabIndex={-1} autoComplete="off" /></div>
              <label className="flex items-start gap-2 text-xs leading-5"><input type="checkbox" name="marketingConsent" className="mt-1" /> I would also like to receive future gifting offers by phone or email (optional).</label>
              <p className="text-xs leading-5 text-ink-600">We use your details to respond to your gifting request. Future marketing is optional. Read our <Link href="/privacy-policy" className="underline">privacy policy</Link>.</p>
              {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
              <button disabled={status === "loading"} className="btn min-h-11 w-full rounded-full bg-pine-800 text-white disabled:opacity-60">{status === "loading" ? "Saving…" : "Get Exclusive Offers"}</button>
            </form>
          </>}
          <button type="button" onClick={() => dialog.current?.close()} className="mt-4 min-h-11 w-full text-sm font-semibold text-pine-800 underline">Continue Shopping</button>
        </div>
      </div>
      </div>
    </dialog>
  );
}
