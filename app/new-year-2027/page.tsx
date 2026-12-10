import { getPopupSettings } from "@/lib/campaign/popup-settings";
import { cache } from "react";
import type { Metadata } from "next";
import CampaignLanding from "@/components/campaign/CampaignLanding";
import { getCampaignView, NEW_YEAR_CAMPAIGN_SLUG } from "@/lib/campaign/service";
import { newYearCampaign } from "@/lib/campaign/new-year";
import { PRICE_BANDS, formatInr } from "@/lib/campaign/engine";
import { getAdminSession } from "@/lib/auth/admin";
import { getStoreSettings } from "@/lib/data/store-settings";
import { pageMetadata } from "@/lib/seo/metadata";
import { siteUrl } from "@/lib/env";

// Offer cycles change server-side state on a schedule, the page reads the
// visitor's session for admin preview, and the root layout reads the cart.
export const dynamic = "force-dynamic";

const PATH = newYearCampaign.path;
const loadView = cache((preview: boolean) => getCampaignView(NEW_YEAR_CAMPAIGN_SLUG, { preview }));

/* ------------------------------------------------------------------ */
/* SEO                                                                  */
/* ------------------------------------------------------------------ */

export async function generateMetadata(): Promise<Metadata> {
  const view = await loadView(false);
  const live = view?.phase === "live" && view.kits.length > 0;
  const bands = live ? PRICE_BANDS.filter((band) => view!.kits.some((kit) => kit.band === band)) : [];
  // Prices only appear in the title/description while kits are genuinely on
  // offer at them, so search snippets never advertise an ended price.
  const title = live && view!.startingPrice !== null
    ? `New Year Corporate Gifts 2027 from ${formatInr(view!.startingPrice)} | Giftaguru`
    : "New Year Corporate Gifts 2027 | Gifting Kits, Diaries & Notebooks | Giftaguru";
  const description = live
    ? `Explore affordable New Year 2027 corporate gifting kits from ${bands.map((band) => `₹${band}`).join(", ").replace(/, ([^,]*)$/, " and $1")}. Discover customized employee gifts, diaries, notebooks and bulk gifting offers at Giftaguru.`
    : "Explore New Year 2027 corporate gifting kits, customized employee gifts, 2027 diaries and notebooks, and bulk gifting offers at Giftaguru.";
  const image = `${siteUrl()}/images/social/new-year-2027-share.jpg`;
  const base = pageMetadata({ title, description, path: PATH, image, imageAlt: "New Year 2027 corporate gifting kits by Giftaguru" });
  return {
    ...base,
    keywords: [
      "New Year corporate gifts 2027",
      "New Year gifting kits",
      "corporate gifts under 100 rupees",
      "corporate gifts under 150 rupees",
      "affordable corporate gifts India",
      "New Year employee gifts",
      "bulk New Year gifts",
      "corporate diary and notebook gifts 2027",
    ],
    openGraph: {
      ...base.openGraph,
      images: [{ url: image, width: 1200, height: 630, type: "image/jpeg", alt: "New Year 2027 corporate gifting kits by Giftaguru" }],
    },
  };
}

/* ------------------------------------------------------------------ */
/* Page                                                                 */
/* ------------------------------------------------------------------ */

export default async function NewYearMegaSalePage({ searchParams }: { searchParams: Promise<{ kit?: string; preview?: string }> }) {
  const params = await searchParams;
  // Preview is admin-only: the query flag alone never reveals drafts.
  const preview = params.preview === "1" && Boolean(await getAdminSession().catch(() => null));
  // Only campaign kits are shown on this page -- no other catalogue products.
  const [view, settings, popupSettings] = await Promise.all([loadView(preview), getStoreSettings(), getPopupSettings()]);

  return (
    <CampaignLanding
      popupSettings={popupSettings}
      slug={NEW_YEAR_CAMPAIGN_SLUG}
      view={view}
      settings={settings}
      preview={preview}
      initialKitSlug={typeof params.kit === "string" ? params.kit : null}
    />
  );
}
