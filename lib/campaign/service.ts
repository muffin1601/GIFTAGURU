import "server-only";

import { cache } from "react";
import { unstable_cache } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { isDatabaseConfigured } from "@/lib/env";
import { logger, errorMessage } from "@/lib/logger";
import {
  KIT_BADGES,
  campaignPhase,
  coversNow,
  discountPercent,
  isCalendarKit,
  isJustStarted,
  campaignBand,
  kitPricing,
  planNextCycle,
  savingsPerUnit,
  willRenew,
  type CampaignPhase,
  type CampaignTiming,
  type CycleWindow,
  type KitBadge,
  type PriceBand,
} from "@/lib/campaign/engine";

/**
 * Server side of the promotional campaign system.
 *
 * Two read paths, deliberately separate:
 *  - Storefront display (`getCampaignView`, `getCampaignFlags`): campaign
 *    config and kits are cached under CAMPAIGN_CACHE_TAG for 60s and
 *    invalidated by every admin save, so a page view costs one small cycle
 *    lookup at most.
 *  - Money path (`getKitOffers`): never cached. The cart and the Razorpay
 *    order route resolve eligibility and price from the database on every
 *    call, so a cached page can never make a customer pay a stale price.
 */

export const CAMPAIGN_CACHE_TAG = "promo-campaign";
export const NEW_YEAR_CAMPAIGN_SLUG = "new-year-2027";
export { PROMO_KIT_TAG } from "@/lib/campaign/engine";
import { PROMO_KIT_TAG } from "@/lib/campaign/engine";

/* ------------------------------------------------------------------ */
/* Serializable shapes (safe to pass to client components)             */
/* ------------------------------------------------------------------ */

export interface StorefrontKit {
  id: string;
  productId: string;
  slug: string;
  name: string;
  description: string;
  band: PriceBand;
  /** Offer price for the live cycle (or the kit's own price in preview), ex-GST. */
  offerPrice: number;
  originalPrice: number | null;
  discountPercent: number | null;
  savingsPerUnit: number;
  brandingCharge: number | null;
  minQuantity: number;
  /** Sellable units at read time (available - reserved). */
  stock: number;
  isCustomizable: boolean;
  isFeatured: boolean;
  status: string;
  sortOrder: number;
  badges: KitBadge[];
  occasions: string[];
  images: { url: string; alt: string }[];
  items: { label: string; quantity: number; productSlug: string | null }[];
  specifications: { label: string; value: string }[];
  customizationOptions: string[];
  brandingMethods: string[];
}

export interface CampaignCycleView {
  id: string;
  sequence: number;
  startsAt: string;
  endsAt: string;
  renews: boolean;
  justStarted: boolean;
  planLabel: string | null;
  planHeadline: string | null;
}

export interface CampaignView {
  id: string;
  slug: string;
  name: string;
  status: string;
  heroTitle: string;
  heroSubtitle: string;
  heroImageUrl: string;
  announcementText: string;
  cycleHours: number;
  isRecurring: boolean;
  startsAt: string;
  endsAt: string | null;
  phase: CampaignPhase;
  cycle: CampaignCycleView | null;
  /** ISO time the server rendered this view; lets the countdown correct clock skew. */
  serverNow: string;
  kits: StorefrontKit[];
  startingPrice: number | null;
  preview: boolean;
}

export interface CampaignFlags {
  live: boolean;
  path: string;
  startingPrice: number | null;
  announcementText: string | null;
  showAnnouncement: boolean;
  showNavLink: boolean;
  showHomeBanner: boolean;
  showProductPromo: boolean;
  heroImageUrl: string | null;
}

/* ------------------------------------------------------------------ */
/* Config loading                                                       */
/* ------------------------------------------------------------------ */

const kitInclude = {
  items: { orderBy: { sortOrder: "asc" }, include: { product: { select: { slug: true, status: true } } } },
  planEntries: true,
  product: {
    include: {
      images: { orderBy: { sortOrder: "asc" } },
      variants: { orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }], take: 1, include: { inventory: true } },
    },
  },
} satisfies Prisma.PromoKitInclude;

type KitRow = Prisma.PromoKitGetPayload<{ include: typeof kitInclude }>;

interface ConfigKit {
  kit: StorefrontKit;
  planPrices: Record<string, number | null>;
}

interface CampaignConfig {
  id: string;
  slug: string;
  name: string;
  status: string;
  cycleHours: number;
  isRecurring: boolean;
  startsAt: string;
  endsAt: string | null;
  heroTitle: string | null;
  heroSubtitle: string | null;
  heroImageUrl: string | null;
  announcementText: string | null;
  showAnnouncement: boolean;
  showNavLink: boolean;
  showHomeBanner: boolean;
  showProductPromo: boolean;
  plans: { id: string; position: number; label: string; headline: string | null }[];
  kits: ConfigKit[];
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string" && entry.trim().length > 0) : [];
}

function asSpecs(value: unknown): { label: string; value: string }[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const record = entry as Record<string, unknown>;
    const label = typeof record.label === "string" ? record.label : typeof record.name === "string" ? record.name : null;
    const val = typeof record.value === "string" ? record.value : null;
    return label && val ? [{ label, value: val }] : [];
  });
}

function toStorefrontKit(row: KitRow): StorefrontKit | null {
  const band = campaignBand(row.priceBand);
  if (!band) return null;
  // Calendars are withdrawn from the offer (page, banner price, admin preview).
  if (isCalendarKit({ slug: row.product.slug, name: row.product.name })) return null;
  const { offerPrice, minQuantity } = kitPricing(row.product.slug, band);
  const originalPrice = row.originalPrice === null ? null : Number(row.originalPrice);
  const inventory = row.product.variants[0]?.inventory;
  const stock = inventory ? Math.max(inventory.quantityAvailable - inventory.quantityReserved, 0) : 0;
  return {
    id: row.id,
    productId: row.productId,
    slug: row.product.slug,
    name: row.product.name,
    description: row.product.description ?? "",
    band,
    offerPrice,
    originalPrice,
    discountPercent: discountPercent({ offerPrice, originalPrice }),
    savingsPerUnit: savingsPerUnit({ offerPrice, originalPrice }),
    brandingCharge: row.brandingCharge === null ? null : Number(row.brandingCharge),
    minQuantity,
    stock,
    isCustomizable: row.product.isCustomizable,
    isFeatured: row.isFeatured,
    status: row.status,
    sortOrder: row.sortOrder,
    badges: row.badges.filter((badge): badge is KitBadge => (KIT_BADGES as readonly string[]).includes(badge)),
    occasions: row.occasions,
    images: row.product.images.map((image) => ({ url: image.url, alt: image.altText || row.product.name })),
    items: row.items.map((item) => ({
      label: item.label,
      quantity: item.quantity,
      // Only link to a component product a customer can actually open.
      productSlug: item.product && item.product.status === "active" ? item.product.slug : null,
    })),
    specifications: asSpecs(row.product.specifications),
    customizationOptions: asStringArray(row.product.customizationOptions),
    brandingMethods: asStringArray(row.product.brandingMethods),
  };
}

async function fetchConfig(slug: string, includeDrafts: boolean): Promise<CampaignConfig | null> {
  const campaign = await prisma.promoCampaign.findUnique({
    where: { slug },
    include: {
      plans: { orderBy: { position: "asc" } },
      kits: {
        where: includeDrafts
          ? { status: { in: ["draft", "published"] } }
          : { status: "published", product: { status: "active" } },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        include: kitInclude,
      },
    },
  });
  if (!campaign) return null;

  return {
    id: campaign.id,
    slug: campaign.slug,
    name: campaign.name,
    status: campaign.status,
    cycleHours: campaign.cycleHours,
    isRecurring: campaign.isRecurring,
    startsAt: campaign.startsAt.toISOString(),
    endsAt: campaign.endsAt?.toISOString() ?? null,
    heroTitle: campaign.heroTitle,
    heroSubtitle: campaign.heroSubtitle,
    heroImageUrl: campaign.heroImageUrl,
    announcementText: campaign.announcementText,
    showAnnouncement: campaign.showAnnouncement,
    showNavLink: campaign.showNavLink,
    showHomeBanner: campaign.showHomeBanner,
    showProductPromo: campaign.showProductPromo,
    plans: campaign.plans.map((plan) => ({ id: plan.id, position: plan.position, label: plan.label, headline: plan.headline })),
    kits: campaign.kits.flatMap((row) => {
      const kit = toStorefrontKit(row);
      if (!kit) return [];
      const planPrices: Record<string, number | null> = {};
      for (const entry of row.planEntries) planPrices[entry.planId] = entry.offerPrice === null ? null : Number(entry.offerPrice);
      return [{ kit, planPrices }];
    }),
  };
}

/** Published config, cached for 60s and dropped immediately by admin saves. */
const loadPublishedConfig = unstable_cache(
  async (slug: string) => fetchConfig(slug, false),
  ["promo-campaign-config-v1"],
  { tags: [CAMPAIGN_CACHE_TAG], revalidate: 60 },
);

function timingOf(config: Pick<CampaignConfig, "startsAt" | "endsAt" | "cycleHours" | "isRecurring">): CampaignTiming {
  return {
    startsAt: new Date(config.startsAt),
    endsAt: config.endsAt ? new Date(config.endsAt) : null,
    cycleHours: config.cycleHours,
    isRecurring: config.isRecurring,
  };
}

/* ------------------------------------------------------------------ */
/* Cycle activation                                                     */
/* ------------------------------------------------------------------ */

interface StoredCycle extends CycleWindow {
  id: string;
}

type SerializedCycle = { id: string; sequence: number; startsAt: string; endsAt: string; planId: string | null };

function hydrate(cycle: SerializedCycle | null): StoredCycle | null {
  return cycle ? { ...cycle, startsAt: new Date(cycle.startsAt), endsAt: new Date(cycle.endsAt) } : null;
}

async function latestCycle(campaignId: string): Promise<SerializedCycle | null> {
  const row = await prisma.promoCycle.findFirst({ where: { campaignId }, orderBy: { sequence: "desc" } });
  return row
    ? { id: row.id, sequence: row.sequence, startsAt: row.startsAt.toISOString(), endsAt: row.endsAt.toISOString(), planId: row.planId }
    : null;
}

/** Short-lived cache: most requests in a 48h cycle need no query at all. */
const loadLatestCycleCached = unstable_cache(latestCycle, ["promo-campaign-cycle-v1"], {
  tags: [CAMPAIGN_CACHE_TAG],
  revalidate: 30,
});

/**
 * Returns the cycle running now, creating it if the previous one has ended.
 *
 * No cron: the first request after a boundary activates the next cycle. The
 * insert is `ON CONFLICT DO NOTHING` on (campaign_id, sequence), and
 * planNextCycle() is deterministic, so concurrent requests at the boundary all
 * compute the same row, exactly one insert lands, and everyone then reads that
 * one row -- every visitor sees the same expiry.
 */
async function resolveActiveCycle(config: CampaignConfig, now: Date, options: { fresh: boolean }): Promise<StoredCycle | null> {
  if (config.status !== "published") return null;
  const timing = timingOf(config);

  if (!options.fresh) {
    const cached = hydrate(await loadLatestCycleCached(config.id));
    if (coversNow(cached, now)) return cached;
  }

  const latest = hydrate(await latestCycle(config.id));
  if (coversNow(latest, now)) return latest;

  const next = planNextCycle(timing, latest, now, config.plans.map((plan) => plan.id));
  if (!next) return null;

  await prisma.$executeRaw`
    insert into public.promo_cycles (campaign_id, sequence, plan_id, starts_at, ends_at)
    values (${config.id}::uuid, ${next.sequence}, ${next.planId}::uuid, ${next.startsAt}, ${next.endsAt})
    on conflict (campaign_id, sequence) do nothing
  `;
  const stored = await prisma.promoCycle.findUnique({
    where: { campaignId_sequence: { campaignId: config.id, sequence: next.sequence } },
  });
  if (!stored) return null;
  logger.info("campaign.cycle_activated", { campaign: config.slug, sequence: stored.sequence });
  return { id: stored.id, sequence: stored.sequence, startsAt: stored.startsAt, endsAt: stored.endsAt, planId: stored.planId };
}

/** Kits offered in a cycle, priced for that cycle. */
function kitsForCycle(config: CampaignConfig, cycle: StoredCycle | null): StorefrontKit[] {
  if (!cycle) return [];
  return config.kits.flatMap(({ kit, planPrices }) => {
    if (cycle.planId === null) return [kit];
    if (!(cycle.planId in planPrices)) return [];
    return [kit];
  });
}

/* ------------------------------------------------------------------ */
/* Storefront reads                                                     */
/* ------------------------------------------------------------------ */


/**
 * Before migration 0024 has run, the campaign tables do not exist (Prisma
 * P2021). That is a setup state, not a fault: warn once per process instead of
 * logging an error on every page view (the header reads campaign flags).
 */
let warnedMissingTables = false;
function logReadFailure(event: string, slug: string, error: unknown) {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2021") {
    if (!warnedMissingTables) {
      warnedMissingTables = true;
      logger.warn("campaign.tables_missing", { hint: "Run supabase/migrations/0024_new_year_mega_sale.sql (npm run db:migrate)." });
    }
    return;
  }
  logger.error(event, { slug, message: errorMessage(error) });
}

const DEFAULT_HERO_IMAGE = "/images/banners/new-year-2027/hero.webp";

/**
 * Everything the campaign page renders. `preview` (admins only -- the caller
 * must check) shows draft kits at their own prices regardless of cycle, and is
 * never cached.
 */
export async function getCampaignView(slug: string, options: { preview?: boolean } = {}): Promise<CampaignView | null> {
  if (!isDatabaseConfigured()) return null;
  const now = new Date();
  try {
    const preview = Boolean(options.preview);
    const config = preview ? await fetchConfig(slug, true) : await loadPublishedConfig(slug);
    if (!config) return null;

    const timing = timingOf(config);
    const stored = await resolveActiveCycle(config, now, { fresh: false });
    // Admin preview of an unpublished campaign: show the cycle (and countdown)
    // it WOULD run if published now. Computed only -- never stored, never
    // shown to customers (preview requires an admin session).
    const previewWindow = preview && !stored
      ? planNextCycle({ ...timing, startsAt: now < timing.startsAt ? timing.startsAt : now }, null, now < timing.startsAt ? timing.startsAt : now, config.plans.map((plan) => plan.id))
      : null;
    const cycle: StoredCycle | null = stored ?? (previewWindow ? { ...previewWindow, id: "preview" } : null);
    const plan = cycle?.planId ? config.plans.find((candidate) => candidate.id === cycle.planId) : undefined;
    const kits = preview ? config.kits.map((entry) => entry.kit) : kitsForCycle(config, cycle);
    const prices = kits.filter((kit) => kit.stock > 0 || preview).map((kit) => kit.offerPrice);

    return {
      id: config.id,
      slug: config.slug,
      name: config.name,
      status: config.status,
      heroTitle: config.heroTitle || "Big Celebrations. Small Prices.",
      heroSubtitle: config.heroSubtitle || "Ready-to-gift New Year kits for employees, clients and events.",
      heroImageUrl: config.heroImageUrl || DEFAULT_HERO_IMAGE,
      announcementText: config.announcementText || "New Year 2027 Mega Sale – Gifting Kits",
      cycleHours: config.cycleHours,
      isRecurring: config.isRecurring,
      startsAt: config.startsAt,
      endsAt: config.endsAt,
      phase: previewWindow ? "live" : campaignPhase(timing, cycle, now),
      cycle: cycle
        ? {
            id: cycle.id,
            sequence: cycle.sequence,
            startsAt: cycle.startsAt.toISOString(),
            endsAt: cycle.endsAt.toISOString(),
            renews: willRenew(timing, cycle),
            justStarted: isJustStarted(cycle, now),
            planLabel: plan?.label ?? null,
            planHeadline: plan?.headline ?? null,
          }
        : null,
      serverNow: now.toISOString(),
      kits,
      startingPrice: prices.length > 0 ? Math.min(...prices) : null,
      preview,
    };
  } catch (error) {
    logReadFailure("campaign.view_failed", slug, error);
    return null;
  }
}

/**
 * Site-wide promotion switches (announcement bar, nav link, homepage banner,
 * product-page link). Memoised per request because the header, layout and
 * page may all ask. A promotion is only "live" when a cycle is running AND at
 * least one kit is purchasable, so the site never advertises an empty sale.
 */
export const getCampaignFlags = cache(async (slug: string = NEW_YEAR_CAMPAIGN_SLUG): Promise<CampaignFlags> => {
  const off: CampaignFlags = {
    live: false,
    path: `/${slug}`,
    startingPrice: null,
    announcementText: null,
    showAnnouncement: false,
    showNavLink: true,
    showHomeBanner: false,
    showProductPromo: false,
    heroImageUrl: null,
  };
  if (!isDatabaseConfigured()) return off;
  try {
    const config = await loadPublishedConfig(slug);
    if (!config) return off;
    if (config.status === "archived") return { ...off, showNavLink: false };
    const cycle = await resolveActiveCycle(config, new Date(), { fresh: false });
    const kits = kitsForCycle(config, cycle).filter((kit) => kit.stock > 0);
    const live = Boolean(cycle) && kits.length > 0;
    const startingPrice = kits.length > 0 ? Math.min(...kits.map((kit) => kit.offerPrice)) : null;
    return {
      live,
      path: `/${slug}`,
      startingPrice,
      announcementText: config.announcementText,
      showAnnouncement: live && config.showAnnouncement,
      // The page exists (and keeps its SEO history) even between cycles, so
      // the nav link follows the admin switch, not the offer state.
      showNavLink: config.showNavLink,
      showHomeBanner: live && config.showHomeBanner,
      showProductPromo: live && config.showProductPromo,
      heroImageUrl: config.heroImageUrl,
    };
  } catch (error) {
    logReadFailure("campaign.flags_failed", slug, error);
    return off;
  }
});

/* ------------------------------------------------------------------ */
/* Money path                                                           */
/* ------------------------------------------------------------------ */

export interface KitOffer {
  kitId: string;
  productId: string;
  campaignId: string;
  campaignSlug: string;
  campaignName: string;
  cycleId: string | null;
  cycleSequence: number | null;
  eligible: boolean;
  /** Customer-facing reason when not eligible. */
  reason: string | null;
  offerPrice: number;
  originalPrice: number | null;
  brandingCharge: number | null;
  minQuantity: number;
}

/**
 * Authoritative eligibility and price for any campaign kits among `products`.
 * Products that are not kits are simply absent from the map, so callers leave
 * them on the ordinary pricing path untouched.
 *
 * Only products carrying the promo-kit tag are looked up. That keeps every
 * ordinary cart and checkout completely independent of the campaign tables --
 * a campaign outage (or code deployed before its migration) can never break
 * a normal purchase. For a tagged kit, a lookup failure throws: the money path
 * fails closed rather than selling a kit outside its offer.
 *
 * Never cached: this is what the cart and the Razorpay order route charge.
 */
export async function getKitOffers(products: { id: string; occasionTags: string[] }[]): Promise<Map<string, KitOffer>> {
  const offers = new Map<string, KitOffer>();
  const ids = [...new Set(products.filter((product) => product.occasionTags.includes(PROMO_KIT_TAG)).map((product) => product.id))];
  if (ids.length === 0 || !isDatabaseConfigured()) return offers;

  const kits = await prisma.promoKit.findMany({
    where: { productId: { in: ids } },
    include: { campaign: { include: { plans: { orderBy: { position: "asc" }, select: { id: true } } } }, planEntries: true, product: { select: { slug: true, name: true } } },
  });
  if (kits.length === 0) return offers;

  const now = new Date();
  const cycles = new Map<string, StoredCycle | null>();
  for (const kit of kits) {
    const campaign = kit.campaign;
    const band = campaignBand(kit.priceBand);
    if (!band) throw new Error("Invalid campaign price band.");
    if (!cycles.has(campaign.id)) {
      const config: CampaignConfig = {
        id: campaign.id,
        slug: campaign.slug,
        name: campaign.name,
        status: campaign.status,
        cycleHours: campaign.cycleHours,
        isRecurring: campaign.isRecurring,
        startsAt: campaign.startsAt.toISOString(),
        endsAt: campaign.endsAt?.toISOString() ?? null,
        heroTitle: null,
        heroSubtitle: null,
        heroImageUrl: null,
        announcementText: null,
        showAnnouncement: false,
        showNavLink: false,
        showHomeBanner: false,
        showProductPromo: false,
        plans: campaign.plans.map((plan, index) => ({ id: plan.id, position: index, label: "", headline: null })),
        kits: [],
      };
      cycles.set(campaign.id, await resolveActiveCycle(config, now, { fresh: true }));
    }
    const cycle = cycles.get(campaign.id) ?? null;
    const planEntry = cycle?.planId ? kit.planEntries.find((entry) => entry.planId === cycle.planId) : undefined;
    const inCycle = Boolean(cycle) && (cycle!.planId === null || Boolean(planEntry));

    let reason: string | null = null;
    if (isCalendarKit(kit.product)) reason = "Calendars are no longer part of the New Year offer.";
    else if (campaign.status !== "published" || kit.status !== "published") reason = "This New Year offer is not available right now.";
    else if (!cycle) reason = "This New Year offer has ended.";
    else if (!inCycle) reason = "This kit is not part of the current offer cycle.";

    offers.set(kit.productId, {
      kitId: kit.id,
      productId: kit.productId,
      campaignId: campaign.id,
      campaignSlug: campaign.slug,
      campaignName: campaign.name,
      cycleId: cycle?.id ?? null,
      cycleSequence: cycle?.sequence ?? null,
      eligible: reason === null,
      reason,
      ...kitPricing(kit.product.slug, band),
      originalPrice: kit.originalPrice === null ? null : Number(kit.originalPrice),
      brandingCharge: kit.brandingCharge === null ? null : Number(kit.brandingCharge),
    });
  }
  return offers;
}

/* ------------------------------------------------------------------ */
/* Analytics                                                            */
/* ------------------------------------------------------------------ */

export const CAMPAIGN_EVENTS = [
  "popup_impression",
  "popup_submit",
  "popup_dismiss",
  "page_view",
  "impression",
  "budget_click",
  "quick_view",
  "add_to_cart",
  "buy_now",
  "checkout_start",
  "whatsapp_click",
  "enquiry_submit",
  "calculator_use",
  "compare_view",
  "scroll_25",
  "scroll_50",
  "scroll_75",
  "scroll_100",
  "engaged_60s",
] as const;
export type CampaignEventName = (typeof CAMPAIGN_EVENTS)[number];

/** Best-effort write; analytics must never fail a customer request. */
export async function recordCampaignEvents(
  slug: string,
  events: { event: CampaignEventName; kitId?: string | null; value?: number | null }[],
  visitor: string | null,
): Promise<number> {
  if (!isDatabaseConfigured() || events.length === 0) return 0;
  try {
    const config = await loadPublishedConfig(slug);
    if (!config || config.status !== "published") return 0;
    const cycle = hydrate(await loadLatestCycleCached(config.id));
    const cycleId = cycle && coversNow(cycle, new Date()) ? cycle.id : null;
    const kitIds = new Set(config.kits.map((entry) => entry.kit.id));
    const result = await prisma.promoEvent.createMany({
      data: events.map((entry) => ({
        campaignId: config.id,
        cycleId,
        kitId: entry.kitId && kitIds.has(entry.kitId) ? entry.kitId : null,
        event: entry.event,
        value: entry.value ?? null,
        visitor,
      })),
    });
    return result.count;
  } catch (error) {
    logger.warn("campaign.events_write_failed", { message: errorMessage(error) });
    return 0;
  }
}
