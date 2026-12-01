import Image from "next/image";
import Link from "next/link";
import Container from "@/components/ui/Container";
import { ArrowRight, Sparkles } from "lucide-react";
import { getCampaignFlags } from "@/lib/campaign/service";
import { formatInr } from "@/lib/campaign/engine";

/**
 * Site-wide promotion touchpoints. Each renders only while an offer cycle is
 * live with at least one purchasable kit, and only if the admin has that
 * touchpoint switched on -- the site never advertises a sale it cannot fill.
 * The advertised "from" price is the lowest price actually on offer now.
 */

function headline(startingPrice: number | null) {
  return startingPrice !== null ? `Gifting Kits Starting at ${formatInr(startingPrice)}` : "New Year Gifting Kits";
}

export async function CampaignAnnouncementBar() {
  const flags = await getCampaignFlags();
  if (!flags.showAnnouncement) return null;
  return (
    <div className="bg-pine-900 text-ivory">
      <Container>
        <Link
          href={flags.path}
          className="flex min-h-10 items-center justify-center gap-2 py-2 text-center text-xs font-medium sm:text-sm"
        >
          <Sparkles className="hidden size-4 shrink-0 text-champagne-300 sm:block" aria-hidden="true" />
          <span>
            New Year 2027 Mega Sale – {headline(flags.startingPrice)}
            <span className="ml-2 font-semibold text-champagne-300 underline underline-offset-4">Shop Now</span>
          </span>
        </Link>
      </Container>
    </div>
  );
}

export async function CampaignHomeBanner() {
  const flags = await getCampaignFlags();
  if (!flags.showHomeBanner) return null;
  return (
    <section aria-label="New Year 2027 Mega Sale" className="bg-canvas py-6">
      <Container>
        <Link
          href={flags.path}
          className="ny-hero group relative flex flex-col gap-5 overflow-hidden rounded-2xl p-6 text-ivory sm:flex-row sm:items-center sm:justify-between sm:p-8"
        >
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-champagne-300">New Year 2027 Mega Gifting Sale</p>
            <p className="mt-2 font-display text-3xl sm:text-4xl">{headline(flags.startingPrice)}</p>
            <p className="mt-2 max-w-xl text-sm text-champagne-100/80">Ready-to-gift diaries, calendars and stationery kits for employees, clients and events.</p>
          </div>
          <span className="inline-flex min-h-12 items-center gap-2 self-start rounded-full bg-champagne-300 px-6 font-semibold text-pine-950 sm:self-auto">
            Shop Offers <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
          </span>
          {flags.heroImageUrl ? (
            <Image src={flags.heroImageUrl} alt="" width={240} height={90} className="pointer-events-none absolute -right-10 -top-6 hidden w-60 rotate-6 rounded-lg opacity-20 lg:block" />
          ) : null}
        </Link>
      </Container>
    </section>
  );
}

export async function CampaignProductPromo() {
  const flags = await getCampaignFlags();
  if (!flags.showProductPromo) return null;
  return (
    <Link
      href={flags.path}
      className="mt-6 flex items-center justify-between gap-3 rounded-xl border border-champagne-300 bg-champagne-100 px-4 py-3 text-sm text-pine-950 hover:border-pine-700"
    >
      <span>
        <strong>New Year 2027 Mega Sale:</strong> {headline(flags.startingPrice).replace("Gifting Kits", "gifting kits")}
      </span>
      <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
    </Link>
  );
}
