/**
 * Pure campaign logic: offer-cycle scheduling, kit pricing and quantity rules.
 *
 * No runtime imports, no I/O. The server (cycle activation, cart, checkout),
 * the storefront (countdown, calculator, quick view) and the tests all call the
 * same functions, so the figure a customer sees and the figure they are
 * charged cannot be computed two different ways.
 */

/** Occasion tag on every campaign kit product; storefront listings exclude it. */
export const PROMO_KIT_TAG = "promo-kit";

export const PRICE_BANDS = [89, 99, 149, 199, 349] as const;

/**
 * Per-kit price/MOQ overrides keyed by product slug. Empty in normal running;
 * the 2026-12-04 ₹10 payment-test override was removed with the calendar kits.
 */
export const TEST_KIT_OVERRIDES: Record<string, { offerPrice: number; minQuantity: number }> = {};

/**
 * Calendars are withdrawn from the offer. Any kit whose slug or name mentions
 * a calendar (either spelling) is hidden from the offer page and refused at
 * cart and checkout. Code-level so it holds whatever the DB rows say.
 */
export function isCalendarKit(kit: { slug?: string | null; name?: string | null }): boolean {
  return /calend[ae]r/i.test(`${kit.slug ?? ""} ${kit.name ?? ""}`);
}

/** Offer kits ship in packets of 10 pieces at a flat charge per packet started. */
export const OFFER_PACKET_SIZE = 10;
export const OFFER_PACKET_CHARGE = 160;

/** Shipping for `quantity` offer-kit pieces: ₹160 per packet, 1–10 pcs = 1 packet. */
export function offerPacketShipping(quantity: number): number {
  const pieces = Math.max(0, Math.floor(quantity));
  return Math.ceil(pieces / OFFER_PACKET_SIZE) * OFFER_PACKET_CHARGE;
}

/** Offer price and MOQ for a kit: its band, unless a test override applies. */
export function kitPricing(productSlug: string, band: number): { offerPrice: number; minQuantity: number } {
  return TEST_KIT_OVERRIDES[productSlug] ?? { offerPrice: displayPrice(band), minQuantity: campaignMinimum(band) };
}

/**
 * New Year Gifts page: every kit is sold ₹50 above its stored band. The band
 * stays the DB/grouping key (and sets MOQ); this is the price customers see
 * and pay, applied here only so page, cart and checkout cannot disagree.
 */
export const NEW_YEAR_PRICE_MARKUP = 50;
export function displayPrice(band: number): number {
  return band + NEW_YEAR_PRICE_MARKUP;
}
export function campaignMinimum(price: number): number {
  return price === 89 || price === 99 ? 20 : 10;
}

/** Supports existing rows while the additive migration is being applied. */
export function campaignBand(price: number): PriceBand | null {
  const band = price === 129 ? 149 : price === 159 ? 199 : price;
  return isPriceBand(band) ? band : null;
}

export type PriceBand = (typeof PRICE_BANDS)[number];

export const KIT_BADGES = ["new-arrival", "best-seller", "best-value", "customizable", "new-year-special"] as const;
export type KitBadge = (typeof KIT_BADGES)[number];

export const BADGE_LABELS: Record<KitBadge, string> = {
  "new-arrival": "New Arrival",
  "best-seller": "Best Seller",
  "best-value": "Best Value",
  customizable: "Customizable",
  "new-year-special": "New Year Special",
};

export const BAND_COPY: Record<PriceBand, { title: string; tagline: string; description: string }> = {
  89: {
    title: "Everyday Notebook Offers",
    tagline: "₹89 Notebooks",
    description: "Colourful notebooks at our lowest bulk-gifting price for teams, events and giveaways.",
  },
  99: {
    title: "Budget-Friendly Gifts",
    tagline: "₹99 Kits",
    description: "Affordable gifting options for events, employees, students and promotional campaigns.",
  },
  149: {
    title: "Best Value Gifts",
    tagline: "₹149 Kits",
    description: "Practical and attractive gifting combinations.",
  },
  199: {
    title: "Premium Value Gifts",
    tagline: "₹199 Kits",
    description: "Elevated gifting combinations at affordable prices.",
  },
  349: {
    title: "Executive Gift Sets",
    tagline: "₹349 Gift Sets",
    description: "Boxed executive diary and pen gift sets for clients, leadership and premium employee gifting.",
  },
};

export function isPriceBand(value: number): value is PriceBand {
  return (PRICE_BANDS as readonly number[]).includes(value);
}

/* ------------------------------------------------------------------ */
/* Offer cycles                                                         */
/* ------------------------------------------------------------------ */

export interface CampaignTiming {
  startsAt: Date;
  /** Final campaign end. No cycle ever runs past it. */
  endsAt: Date | null;
  cycleHours: number;
  isRecurring: boolean;
}

export interface CycleWindow {
  sequence: number;
  startsAt: Date;
  endsAt: Date;
  planId: string | null;
}

export type CampaignPhase = "upcoming" | "live" | "ended";

const HOUR_MS = 60 * 60 * 1000;

/** The cycle covering `now`, if `latest` is it. */
export function coversNow(cycle: Pick<CycleWindow, "startsAt" | "endsAt"> | null, now: Date): boolean {
  return Boolean(cycle && cycle.startsAt.getTime() <= now.getTime() && now.getTime() < cycle.endsAt.getTime());
}

/**
 * Decides which cycle row must exist for `now`, given the most recent stored
 * cycle. Returns null when no new row is needed (the latest cycle is still
 * running) or when no cycle can run (not started, ended, non-recurring and
 * already used).
 *
 * Deterministic in its inputs: two requests racing across a boundary compute
 * the identical row, so the database's unique (campaign, sequence) key turns
 * the loser into a no-op instead of a second, overlapping cycle.
 *
 * Gaps are skipped, not replayed: if nobody visited for three days, the next
 * cycle is the one that would be running now on the original grid, so cycle
 * boundaries never drift with traffic.
 */
export function planNextCycle(
  timing: CampaignTiming,
  latest: CycleWindow | null,
  now: Date,
  planIds: readonly string[] = [],
): CycleWindow | null {
  const nowMs = now.getTime();
  const durationMs = Math.max(1, timing.cycleHours) * HOUR_MS;
  const finalEndMs = timing.endsAt ? timing.endsAt.getTime() : Number.POSITIVE_INFINITY;

  if (nowMs < timing.startsAt.getTime() || nowMs >= finalEndMs) return null;
  if (coversNow(latest, now)) return null;

  let baseMs: number;
  let previousSequence: number;
  if (!latest) {
    baseMs = timing.startsAt.getTime();
    previousSequence = 0;
  } else {
    if (nowMs < latest.startsAt.getTime()) return null; // clock moved backwards; keep the stored cycle
    if (!timing.isRecurring) return null; // a one-off campaign runs a single cycle
    baseMs = latest.endsAt.getTime();
    previousSequence = latest.sequence;
  }

  const skipped = Math.max(0, Math.floor((nowMs - baseMs) / durationMs));
  if (!timing.isRecurring && skipped > 0) return null; // the single cycle has already elapsed
  const startMs = baseMs + skipped * durationMs;
  const endMs = Math.min(startMs + durationMs, finalEndMs);
  if (endMs <= startMs || nowMs >= endMs) return null;

  const sequence = previousSequence + skipped + 1;
  return {
    sequence,
    startsAt: new Date(startMs),
    endsAt: new Date(endMs),
    planId: planIds.length > 0 ? planIds[(sequence - 1) % planIds.length]! : null,
  };
}

/** True when another cycle will follow this one. Drives honest countdown copy. */
export function willRenew(timing: CampaignTiming, cycle: Pick<CycleWindow, "endsAt">): boolean {
  if (!timing.isRecurring) return false;
  if (!timing.endsAt) return true;
  return cycle.endsAt.getTime() < timing.endsAt.getTime();
}

export function campaignPhase(timing: CampaignTiming, activeCycle: CycleWindow | null, now: Date): CampaignPhase {
  if (activeCycle && coversNow(activeCycle, now)) return "live";
  if (now.getTime() < timing.startsAt.getTime()) return "upcoming";
  return "ended";
}

/**
 * Countdown and section copy. Renewing cycles are described as cycles, never
 * as a final deadline, so a continuously renewed offer is not presented as
 * "last chance".
 */
export function cycleCopy(input: { renews: boolean; justStarted: boolean }) {
  return {
    countdownLabel: input.renews ? "Current Offer Cycle Ends In" : "Offer Ends In",
    sectionTitle: input.renews ? "Today's Gifting Offers" : "New Year Gifting Offers",
    status: input.justStarted ? "New Offer Cycle Is Now Live" : "Explore This Cycle's Deals",
    renewalNote: input.renews
      ? "A new offer cycle starts automatically when this one ends. Kits and prices may change between cycles."
      : "This is the final offer cycle of the campaign.",
  };
}

/** A cycle is "just started" for the first two hours. */
export function isJustStarted(cycle: Pick<CycleWindow, "startsAt">, now: Date): boolean {
  const age = now.getTime() - cycle.startsAt.getTime();
  return age >= 0 && age < 2 * HOUR_MS;
}

/** Remaining time split for a countdown. Never negative. */
export function splitDuration(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  return {
    days: Math.floor(total / 86_400),
    hours: Math.floor((total % 86_400) / 3_600),
    minutes: Math.floor((total % 3_600) / 60),
    seconds: total % 60,
    done: total === 0,
  };
}

const IST_FORMAT = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

/** e.g. "3 Dec 2026, 6:30 pm IST" -- always Indian Standard Time. */
export function formatIst(date: Date | string): string {
  return `${IST_FORMAT.format(typeof date === "string" ? new Date(date) : date)} IST`;
}

/* ------------------------------------------------------------------ */
/* Pricing                                                              */
/* ------------------------------------------------------------------ */

export interface KitPriceFacts {
  /** Offer price for the live cycle, excluding GST. */
  offerPrice: number;
  /** Verified regular price, or null when none is on record. */
  originalPrice: number | null;
  /** Per-unit logo branding charge, or null when branding is enquiry-only. */
  brandingCharge: number | null;
}

/** Unit price actually charged: offer price plus branding when chosen and offered. */
export function kitUnitPrice(kit: KitPriceFacts, withBranding: boolean): number {
  return roundMoney(kit.offerPrice + (withBranding && kit.brandingCharge !== null ? kit.brandingCharge : 0));
}

/** Whole-percent discount, only when a verified original price exceeds the offer. */
export function discountPercent(kit: Pick<KitPriceFacts, "offerPrice" | "originalPrice">): number | null {
  if (kit.originalPrice === null || kit.originalPrice <= kit.offerPrice) return null;
  return Math.round(((kit.originalPrice - kit.offerPrice) / kit.originalPrice) * 100);
}

export function savingsPerUnit(kit: Pick<KitPriceFacts, "offerPrice" | "originalPrice">): number {
  if (kit.originalPrice === null || kit.originalPrice <= kit.offerPrice) return 0;
  return roundMoney(kit.originalPrice - kit.offerPrice);
}

export function withGst(amount: number, gstRatePercent: number): number {
  return roundMoney(amount * (1 + gstRatePercent / 100));
}

export interface OrderQuoteInput {
  kit: KitPriceFacts;
  quantity: number;
  withBranding: boolean;
  gstRatePercent: number;
}

export interface OrderQuote {
  unitPrice: number;
  productSubtotal: number;
  brandingTotal: number;
  subtotal: number;
  gst: number;
  shipping: number;
  total: number;
  savings: number;
}

/**
 * Single-destination estimate using the exact formulas of the order route:
 * GST is rounded to the rupee on the subtotal, and shipping is ₹160 per packet
 * of 10 pieces (see offerPacketShipping).
 */
export function quoteKitOrder(input: OrderQuoteInput): OrderQuote {
  const quantity = Math.max(0, Math.floor(input.quantity));
  const unitPrice = kitUnitPrice(input.kit, input.withBranding);
  const productSubtotal = roundMoney(input.kit.offerPrice * quantity);
  const subtotal = roundMoney(unitPrice * quantity);
  const brandingTotal = roundMoney(subtotal - productSubtotal);
  const gst = Math.round((subtotal * input.gstRatePercent) / 100);
  const shipping = offerPacketShipping(quantity);
  return {
    unitPrice,
    productSubtotal,
    brandingTotal,
    subtotal,
    gst,
    shipping,
    total: roundMoney(subtotal + gst + shipping),
    savings: roundMoney(savingsPerUnit(input.kit) * quantity),
  };
}

export type QuantityVerdict =
  | { ok: true }
  | { ok: false; reason: "below-moq"; minimum: number }
  | { ok: false; reason: "needs-quote"; maximum: number }
  | { ok: false; reason: "out-of-stock" }
  | { ok: false; reason: "exceeds-stock"; available: number };

/** The same rules the cart service enforces, checked up front in the UI. */
export function checkKitQuantity(input: {
  quantity: number;
  minimum: number;
  maxDirect: number;
  available: number;
}): QuantityVerdict {
  if (input.available <= 0) return { ok: false, reason: "out-of-stock" };
  if (input.quantity < input.minimum) return { ok: false, reason: "below-moq", minimum: input.minimum };
  if (input.quantity > input.maxDirect) return { ok: false, reason: "needs-quote", maximum: input.maxDirect };
  if (input.quantity > input.available) return { ok: false, reason: "exceeds-stock", available: input.available };
  return { ok: true };
}

export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

const INR = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 0, maximumFractionDigits: 2 });

/** Rupees with paise only when there are paise: ₹99, ₹116.82, ₹1,16,820. */
export function formatInr(amount: number): string {
  return INR.format(roundMoney(amount));
}
