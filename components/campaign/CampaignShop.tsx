"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import type { Product } from "@/types";
import type { StorefrontKit } from "@/lib/campaign/service";
import { checkKitQuantity, formatInr, quoteKitOrder, type QuantityVerdict } from "@/lib/campaign/engine";
import { MAX_DIRECT_PURCHASE_QUANTITY, buildWhatsAppUrl } from "@/lib/config/store";
import { useCart } from "@/components/cart/CartProvider";
import { setCampaignSlug, trackCampaign } from "@/lib/campaign/track";
import CampaignLeadPopup from "@/components/campaign/CampaignLeadPopup";
import type { PopupSettings } from "@/lib/campaign/popup";
import KitQuickView from "@/components/campaign/KitQuickView";
import MiniCart from "@/components/campaign/MiniCart";
import Countdown from "@/components/campaign/Countdown";

/**
 * Shared client state for the campaign page: which kit is open in quick view,
 * the mini cart, recently viewed kits and the enquiry prefill.
 *
 * Server-rendered sections place client <KitCard>s inside this provider, so
 * the page's primary content (names, prices, contents) is in the HTML for
 * search engines while interactions still share one quick view and one cart.
 */

interface EnquiryPrefill {
  kitId: string | null;
  quantity: number | null;
  branding: boolean;
  nonce: number;
}

export interface ShopCountdown {
  endsAt: string;
  serverNow: string;
}

interface CampaignShopValue {
  slug: string;
  /** The live cycle's end, so sticky bars can keep the countdown in view. */
  countdown: ShopCountdown | null;
  /** Canonical site origin from the server, so shared links match SSR and hydration. */
  origin: string;
  kits: StorefrontKit[];
  kitById: Map<string, StorefrontKit>;
  preview: boolean;
  purchasable: boolean;
  cycleSequence: number | null;
  recent: string[];
  enquiry: EnquiryPrefill;
  openKit: (kitId: string) => void;
  openCart: () => void;
  startEnquiry: (kitId: string | null, quantity?: number | null, branding?: boolean) => void;
}

const ShopContext = createContext<CampaignShopValue | null>(null);
const RECENT_KEY = "gg_ny27_recent";
const RECENT_EVENT = "gg-ny27-recent";

/* Recently viewed lives in localStorage (a per-browser convenience). Read
   through useSyncExternalStore so the server render and hydration agree on an
   empty list, and unreadable storage simply means the row never appears. */
function readRecentRaw(): string {
  try {
    return window.localStorage.getItem(RECENT_KEY) ?? "[]";
  } catch {
    return "[]";
  }
}
function subscribeRecent(onChange: () => void) {
  window.addEventListener(RECENT_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(RECENT_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}
function rememberViewed(kitId: string) {
  try {
    const current = JSON.parse(readRecentRaw());
    const list = Array.isArray(current) ? current.filter((id): id is string => typeof id === "string") : [];
    window.localStorage.setItem(RECENT_KEY, JSON.stringify([kitId, ...list.filter((id) => id !== kitId)].slice(0, 8)));
    window.dispatchEvent(new Event(RECENT_EVENT));
  } catch {
    /* storage unavailable: nothing to remember */
  }
}

export function useCampaignShop() {
  const value = useContext(ShopContext);
  if (!value) throw new Error("useCampaignShop must be used inside <CampaignShop>");
  return value;
}

export function kitAsProduct(kit: StorefrontKit): Product {
  return {
    id: kit.productId,
    slug: kit.slug,
    name: kit.name,
    category: "new-year-gifting-kits",
    description: kit.description,
    price: kit.offerPrice,
    minQuantity: kit.minQuantity,
    featured: kit.isFeatured,
    image: kit.images[0]?.url,
    inStock: kit.stock > 0,
    priceTiers: [],
  };
}

export default function CampaignShop({
  slug,
  origin,
  countdown = null,
  kits,
  preview,
  purchasable,
  cycleSequence,
  initialKitSlug,
  popupSettings,
  children,
}: {
  slug: string;
  origin: string;
  countdown?: ShopCountdown | null;
  kits: StorefrontKit[];
  preview: boolean;
  /** False between cycles or in preview: browsing works, buying does not. */
  purchasable: boolean;
  cycleSequence: number | null;
  initialKitSlug?: string | null;
  popupSettings: PopupSettings;
  children: React.ReactNode;
}) {
  const kitById = useMemo(() => new Map(kits.map((kit) => [kit.id, kit])), [kits]);
  // A shared kit link (?kit=slug) opens that kit's quick view on arrival.
  const [openKitId, setOpenKitId] = useState<string | null>(() => kits.find((candidate) => candidate.slug === initialKitSlug)?.id ?? null);
  const [cartOpen, setCartOpen] = useState(false);
  const recentRaw = useSyncExternalStore(subscribeRecent, readRecentRaw, () => "[]");
  const recent = useMemo(() => {
    try {
      const parsed = JSON.parse(recentRaw);
      return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string" && kitById.has(id)).slice(0, 8) : [];
    } catch {
      return [];
    }
  }, [recentRaw, kitById]);
  const [enquiry, setEnquiry] = useState<EnquiryPrefill>({ kitId: null, quantity: null, branding: false, nonce: 0 });
  const { count } = useCart();

  useEffect(() => setCampaignSlug(slug), [slug]);

  const openKit = useCallback(
    (kitId: string) => {
      const kit = kitById.get(kitId);
      if (!kit) return;
      setOpenKitId(kitId);
      trackCampaign("quick_view", { kitId, band: kit.band, kitName: kit.name, value: kit.offerPrice, cycle: cycleSequence });
      rememberViewed(kitId);
    },
    [cycleSequence, kitById],
  );

  const startEnquiry = useCallback((kitId: string | null, quantity: number | null = null, branding = false) => {
    setOpenKitId(null);
    setEnquiry((current) => ({ kitId, quantity, branding, nonce: current.nonce + 1 }));
    requestAnimationFrame(() => document.getElementById("enquiry")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }, []);

  // The shared-link kit was opened via initial state; record that view once.
  const initialTracked = useRef(false);
  useEffect(() => {
    if (initialTracked.current) return;
    initialTracked.current = true;
    const kit = kits.find((candidate) => candidate.slug === initialKitSlug);
    if (!kit) return;
    trackCampaign("quick_view", { kitId: kit.id, band: kit.band, kitName: kit.name, value: kit.offerPrice, cycle: cycleSequence });
    rememberViewed(kit.id);
  }, [cycleSequence, initialKitSlug, kits]);

  useHeaderOffset();
  usePageTracking(cycleSequence, kitById);

  // Lift the floating chat buttons above the sticky mobile cart bar.
  useEffect(() => {
    document.body.classList.add("has-campaign-bar");
    return () => document.body.classList.remove("has-campaign-bar");
  }, []);

  const value = useMemo<CampaignShopValue>(
    () => ({
      slug,
      origin,
      countdown,
      kits,
      kitById,
      preview,
      purchasable,
      cycleSequence,
      recent,
      enquiry,
      openKit,
      openCart: () => setCartOpen(true),
      startEnquiry,
    }),
    [slug, origin, countdown, kits, kitById, preview, purchasable, cycleSequence, recent, enquiry, openKit, startEnquiry],
  );

  const openKitData = openKitId ? kitById.get(openKitId) ?? null : null;

  return (
    <ShopContext.Provider value={value}>
      {children}
      {!preview ? <CampaignLeadPopup settings={popupSettings} blocked={Boolean(openKitId) || cartOpen} image={kits[0]?.images[0]} /> : null}
      <KitQuickView kit={openKitData} onClose={() => setOpenKitId(null)} onAdded={() => setCartOpen(true)} />
      <MiniCart open={cartOpen} onClose={() => setCartOpen(false)} />
      {/* Sticky mobile purchase bar. Fixed height (4.5rem) is mirrored by the
          page's bottom padding so it never hides the last section. */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-champagne-300/40 bg-pine-950/95 px-4 pb-[calc(0.625rem+env(safe-area-inset-bottom))] pt-2.5 text-ivory backdrop-blur lg:hidden">
        {countdown && purchasable ? (
          <p className="mx-auto mb-1.5 max-w-xl text-center text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-champagne-300">
            <Countdown endsAt={countdown.endsAt} serverNow={countdown.serverNow} label="New Year Sale Countdown" inline />
          </p>
        ) : null}
        <div className="mx-auto flex max-w-xl items-center gap-3">
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="flex min-h-12 flex-1 flex-col items-start justify-center rounded-lg px-1 text-left"
            aria-haspopup="dialog"
          >
            <span className="text-xs text-champagne-200/80">Your cart</span>
            <span className="text-sm font-semibold">{count === 0 ? "No items yet" : `${count} item${count === 1 ? "" : "s"}`}</span>
          </button>
          {count > 0 ? (
            <a href="/checkout" onClick={() => trackCampaign("checkout_start")} className="btn min-h-12 rounded-full bg-champagne-300 px-6 font-semibold text-pine-950 hover:bg-champagne-200">
              Checkout
            </a>
          ) : (
            <a href="#offers" className="btn min-h-12 rounded-full bg-champagne-300 px-6 font-semibold text-pine-950 hover:bg-champagne-200">
              Shop Offers
            </a>
          )}
        </div>
      </div>
    </ShopContext.Provider>
  );
}

/**
 * The site header is sticky and its height changes with breakpoint (and with
 * the contact strip wrapping on narrow phones). Publishing the measured height
 * as a CSS variable lets the category bar stick directly beneath it without
 * overlapping at any width.
 */
function useHeaderOffset() {
  useEffect(() => {
    const header = document.querySelector("body > header, header.sticky");
    if (!header) return;
    const apply = () => document.documentElement.style.setProperty("--site-header-h", `${Math.round(header.getBoundingClientRect().height)}px`);
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(header);
    return () => observer.disconnect();
  }, []);
}

/** Page view, scroll depth and one impression per kit, batched. */
function usePageTracking(cycleSequence: number | null, kitById: Map<string, StorefrontKit>) {
  useEffect(() => {
    trackCampaign("page_view", { cycle: cycleSequence });

    // Engagement goal: a visitor who spends 60 seconds actually looking at the
    // page (tab visible) is recorded once, so admin can see how many stay.
    let visibleSeconds = 0;
    const dwell = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      visibleSeconds += 1;
      if (visibleSeconds === 60) {
        trackCampaign("engaged_60s", { cycle: cycleSequence });
        clearInterval(dwell);
      }
    }, 1000);

    const reached = new Set<number>();
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const max = document.documentElement.scrollHeight - window.innerHeight;
        const depth = max <= 0 ? 100 : (window.scrollY / max) * 100;
        for (const mark of [25, 50, 75, 100] as const) {
          if (depth >= mark - 1 && !reached.has(mark)) {
            reached.add(mark);
            trackCampaign(`scroll_${mark}`);
          }
        }
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });

    const seen = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = (entry.target as HTMLElement).dataset.kitImpression;
          if (!entry.isIntersecting || !id || seen.has(id)) continue;
          seen.add(id);
          observer.unobserve(entry.target);
          const kit = kitById.get(id);
          trackCampaign("impression", { kitId: id, band: kit?.band, value: kit?.offerPrice });
        }
      },
      { threshold: 0.5 },
    );
    document.querySelectorAll<HTMLElement>("[data-kit-impression]").forEach((element) => observer.observe(element));

    return () => {
      window.removeEventListener("scroll", onScroll);
      clearInterval(dwell);
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [cycleSequence, kitById]);
}

/* ------------------------------------------------------------------ */
/* Purchase logic shared by quick view and the calculator              */
/* ------------------------------------------------------------------ */

export function useKitPurchase(kit: StorefrontKit | null, initialQuantity?: number) {
  const router = useRouter();
  const cart = useCart();
  const { purchasable, cycleSequence, origin, slug } = useCampaignShop();
  const minimum = kit ? kit.minQuantity : 1;
  const [quantity, setQuantity] = useState(initialQuantity ?? minimum);
  const [branding, setBranding] = useState(false);
  const [busy, setBusy] = useState<"add" | "buy" | null>(null);
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);

  // A different kit starts clean; quantity separately follows its inputs
  // (the calculator drives it from recipients x kits per recipient) without
  // un-ticking branding the customer already chose. Adjusted during render,
  // React's recommended alternative to resetting state in an effect.
  const kitId = kit?.id ?? null;
  const quantityKey = `${kitId}|${minimum}|${initialQuantity ?? ""}`;
  const [tracked, setTracked] = useState({ kitId, quantityKey });
  if (tracked.kitId !== kitId || tracked.quantityKey !== quantityKey) {
    if (tracked.kitId !== kitId) {
      setBranding(false);
      setMessage(null);
    }
    setQuantity(initialQuantity ?? minimum);
    setTracked({ kitId, quantityKey });
  }

  const brandingOffered = Boolean(kit && kit.brandingCharge !== null);
  const quote = kit
    ? quoteKitOrder({
        kit: { offerPrice: kit.offerPrice, originalPrice: kit.originalPrice, brandingCharge: kit.brandingCharge },
        quantity,
        withBranding: branding && brandingOffered,
        gstRatePercent: cart.gstRatePercent,
        shippingCharge: cart.shippingCharge,
        freeShippingThreshold: cart.freeShippingThreshold,
      })
    : null;
  const verdict: QuantityVerdict = kit
    ? checkKitQuantity({ quantity, minimum, maxDirect: MAX_DIRECT_PURCHASE_QUANTITY, available: kit.stock })
    : { ok: false, reason: "out-of-stock" };

  const canBuy = Boolean(kit) && purchasable && verdict.ok;

  async function add(intent: "add" | "buy") {
    if (!kit || !canBuy) return false;
    setBusy(intent);
    setMessage(null);
    // Buy Now checks out exactly the quantity on screen; Add to Cart adds to it.
    const result = await cart.addItem(kitAsProduct(kit), { quantity, logoBranding: branding && brandingOffered, replace: intent === "buy" });
    setBusy(null);
    if (result.error) {
      setMessage({ tone: "error", text: result.error });
      return false;
    }
    trackCampaign(intent === "buy" ? "buy_now" : "add_to_cart", {
      kitId: kit.id,
      band: kit.band,
      kitName: kit.name,
      value: quote?.subtotal ?? 0,
      cycle: cycleSequence,
    });
    if (intent === "buy") {
      trackCampaign("checkout_start", { kitId: kit.id, value: quote?.total ?? 0 });
      router.push("/checkout");
    } else {
      setMessage({ tone: "success", text: `${quantity} × ${kit.name} added to your cart.` });
    }
    return true;
  }

  function whatsappUrl(): string {
    if (!kit) return buildWhatsAppUrl("Hello Gifta Guru, I'd like to know more about the New Year 2027 Mega Sale.");
    return buildWhatsAppUrl(
      [
        "Hello Gifta Guru, I'm interested in the New Year 2027 Mega Sale.",
        `Kit: ${kit.name}`,
        `Link: ${origin}/${slug}?kit=${kit.slug}`,
        `Quantity: ${quantity}`,
        `Offer price: ${formatInr(kit.offerPrice)} per kit`,
        `Branding: ${branding ? "Logo branding required" : "Not required"}`,
      ].join("\n"),
    );
  }

  return {
    quantity,
    // The minimum order is enforced but never displayed (business decision):
    // quantity simply cannot go below it.
    setQuantity: (value: number) => setQuantity(Math.max(minimum, Math.min(9999, Math.floor(Number.isFinite(value) ? value : minimum)))),
    minimum,
    branding,
    setBranding,
    brandingOffered,
    quote,
    verdict,
    canBuy,
    busy,
    message,
    add: () => add("add"),
    buyNow: () => add("buy"),
    whatsappUrl,
  };
}

export function verdictMessage(verdict: QuantityVerdict): string | null {
  if (verdict.ok) return null;
  switch (verdict.reason) {
    case "below-moq":
      return "Please increase the quantity.";
    case "needs-quote":
      return `Online orders go up to ${verdict.maximum} kits. For larger quantities, request a bulk quotation.`;
    case "out-of-stock":
      return "Currently out of stock. Request a quote and we'll confirm availability.";
    case "exceeds-stock":
      return `Only ${verdict.available} kits are available online right now.`;
  }
}
