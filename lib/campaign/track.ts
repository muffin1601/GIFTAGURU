"use client";

import { trackCampaignEvent } from "@/lib/analytics/ga4";

/**
 * Browser-side campaign analytics.
 *
 * Events go two places: GA4 (through the site's existing single gtag
 * bootstrap) and the first-party /api/campaign/events endpoint that powers the
 * admin campaign dashboard. Neither ever receives personal data -- the visitor
 * id is a random string minted here, not derived from the person.
 *
 * Events are queued and flushed in small batches with sendBeacon so tracking
 * never delays a click or blocks navigation.
 */

export type CampaignEvent =
  | "popup_impression"
  | "popup_submit"
  | "popup_dismiss"
  | "page_view"
  | "impression"
  | "budget_click"
  | "quick_view"
  | "add_to_cart"
  | "buy_now"
  | "checkout_start"
  | "whatsapp_click"
  | "enquiry_submit"
  | "calculator_use"
  | "compare_view"
  | "scroll_25"
  | "scroll_50"
  | "scroll_75"
  | "scroll_100"
  | "engaged_60s";

const GA_NAMES: Partial<Record<CampaignEvent, string>> = {
  popup_impression: "campaign_popup_impression",
  popup_submit: "campaign_popup_submit",
  popup_dismiss: "campaign_popup_dismiss",
  page_view: "view_promotion",
  budget_click: "select_promotion",
  quick_view: "view_item",
  whatsapp_click: "campaign_whatsapp_click",
  enquiry_submit: "campaign_enquiry",
  calculator_use: "campaign_calculator_use",
  compare_view: "campaign_compare_view",
  buy_now: "campaign_buy_now",
  engaged_60s: "campaign_engaged_60s",
};

const VISITOR_KEY = "gg_campaign_vid";
const queue: { event: CampaignEvent; kitId?: string | null; value?: number | null }[] = [];
let slug = "new-year-2027";
let timer: ReturnType<typeof setTimeout> | null = null;
let listening = false;

function visitorId(): string | null {
  try {
    let id = window.localStorage.getItem(VISITOR_KEY);
    if (!id) {
      id = crypto.randomUUID();
      window.localStorage.setItem(VISITOR_KEY, id);
    }
    return id;
  } catch {
    return null;
  }
}

function flush() {
  if (timer) clearTimeout(timer);
  timer = null;
  if (queue.length === 0 || typeof navigator === "undefined") return;
  const events = queue.splice(0, 25);
  const body = JSON.stringify({ slug, visitor: visitorId(), events });
  try {
    const sent = navigator.sendBeacon?.("/api/campaign/events", new Blob([body], { type: "application/json" }));
    if (!sent) void fetch("/api/campaign/events", { method: "POST", body, headers: { "content-type": "application/json" }, keepalive: true }).catch(() => undefined);
  } catch {
    // Analytics must never break the page.
  }
  if (queue.length > 0) schedule();
}

function schedule() {
  if (!timer) timer = setTimeout(flush, 4000);
  if (!listening && typeof window !== "undefined") {
    listening = true;
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") flush();
    });
  }
}

export function setCampaignSlug(value: string) {
  slug = value;
}

export function trackCampaign(
  event: CampaignEvent,
  details: { kitId?: string | null; value?: number | null; band?: number; kitName?: string; cycle?: number | null } = {},
) {
  if (typeof window === "undefined") return;
  queue.push({ event, kitId: details.kitId ?? null, value: details.value ?? null });
  schedule();
  const gaName = GA_NAMES[event];
  if (gaName) {
    trackCampaignEvent(gaName, {
      promotion_id: slug,
      promotion_name: "New Year 2027 Mega Gifting Sale",
      item_id: details.kitId ?? undefined,
      item_name: details.kitName,
      price_band: details.band,
      value: details.value ?? undefined,
      currency: details.value ? "INR" : undefined,
      cycle: details.cycle ?? undefined,
    });
  }
}
