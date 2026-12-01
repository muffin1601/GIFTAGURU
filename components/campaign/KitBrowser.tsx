"use client";

import { useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { StorefrontKit } from "@/lib/campaign/service";
import { BAND_COPY, PRICE_BANDS, formatInr, type PriceBand } from "@/lib/campaign/engine";
import KitCard from "@/components/campaign/KitCard";
import { trackCampaign } from "@/lib/campaign/track";
import { useCampaignShop } from "@/components/campaign/CampaignShop";
import Countdown from "@/components/campaign/Countdown";

type Filter = "all" | `band-${PriceBand}` | "diaries" | "calendars";

const GROUP_TITLES: Record<PriceBand, string> = {
  99: "Shop Under ₹100",
  129: "Best Value ₹129 Kits",
  159: "Premium ₹159 Kits",
};

const isDiary = (kit: StorefrontKit) => /diar|planner|notebook|journal/i.test(`${kit.name} ${kit.items.map((item) => item.label).join(" ")}`);
const isCalendar = (kit: StorefrontKit) => /calend[ae]r/i.test(`${kit.name} ${kit.items.map((item) => item.label).join(" ")}`);

/**
 * Shop-by-budget cards, the sticky category bar and the offer grid. They share
 * one filter, so choosing a budget card filters the grid below it instantly;
 * the cart lives on the server, so switching budgets never loses anything.
 */
export default function KitBrowser({ kits }: { kits: StorefrontKit[] }) {
  const [filter, setFilter] = useState<Filter>("all");
  const gridRef = useRef<HTMLDivElement>(null);
  const { cycleSequence, countdown, purchasable } = useCampaignShop();

  const bands = useMemo(
    () =>
      PRICE_BANDS.map((band) => {
        const inBand = kits.filter((kit) => kit.band === band);
        return { band, kits: inBand, from: inBand.length ? Math.min(...inBand.map((kit) => kit.offerPrice)) : null, image: inBand.find((kit) => kit.images[0])?.images[0] };
      }),
    [kits],
  );
  const diaries = useMemo(() => kits.filter(isDiary), [kits]);
  const calendars = useMemo(() => kits.filter(isCalendar), [kits]);

  const tabs: { id: Filter; label: string; count: number }[] = [
    { id: "all", label: "All Offers", count: kits.length },
    ...bands.filter((entry) => entry.kits.length > 0).map((entry) => ({ id: `band-${entry.band}` as Filter, label: `₹${entry.band} Kits`, count: entry.kits.length })),
    ...(diaries.length ? [{ id: "diaries" as Filter, label: "Diaries", count: diaries.length }] : []),
    ...(calendars.length ? [{ id: "calendars" as Filter, label: "Calendars", count: calendars.length }] : []),
  ];

  function choose(next: Filter, scroll: boolean) {
    setFilter(next);
    if (next.startsWith("band-")) trackCampaign("budget_click", { band: Number(next.slice(5)), cycle: cycleSequence });
    if (scroll) requestAnimationFrame(() => gridRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  const visible =
    filter === "all"
      ? kits
      : filter === "diaries"
        ? diaries
        : filter === "calendars"
          ? calendars
          : kits.filter((kit) => `band-${kit.band}` === filter);

  return (
    <>
      <section id="budgets" aria-labelledby="budgets-title" className="scroll-mt-40 bg-ivory py-12 sm:py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-pine-700">Shop by budget</p>
          <h2 id="budgets-title" className="mt-2 font-display text-3xl text-pine-950 sm:text-4xl">Three prices. Plenty of choice.</h2>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {bands.map((entry) => {
              const copy = BAND_COPY[entry.band];
              const empty = entry.kits.length === 0;
              return (
                <button
                  key={entry.band}
                  type="button"
                  disabled={empty}
                  onClick={() => choose(`band-${entry.band}`, true)}
                  className="ny-card ny-reveal group relative flex min-h-48 overflow-hidden rounded-2xl border border-champagne-300/50 bg-gradient-to-br from-pine-900 to-pine-800 p-5 text-left text-ivory disabled:cursor-not-allowed disabled:opacity-60 sm:p-6"
                  aria-label={`${copy.tagline}: ${copy.title}. ${empty ? "No kits in this cycle." : `${entry.kits.length} kits.`}`}
                >
                  <div className="relative z-10 flex max-w-[58%] flex-col">
                    <span className="font-display text-5xl text-champagne-300 sm:text-6xl">₹{entry.band}</span>
                    <span className="mt-1 text-lg font-semibold">{copy.title}</span>
                    <span className="mt-1.5 text-sm leading-5 text-champagne-100/80">{copy.description}</span>
                    <span className="mt-auto inline-flex items-center gap-1.5 pt-4 text-sm font-semibold text-champagne-200">
                      {empty ? "None in this cycle" : `${entry.kits.length} kit${entry.kits.length === 1 ? "" : "s"}`}
                      {!empty ? <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" aria-hidden="true" /> : null}
                    </span>
                  </div>
                  {entry.image ? (
                    <div className="absolute bottom-0 right-0 top-0 w-[40%]">
                      <div className="absolute inset-y-5 right-4 left-1 overflow-hidden rounded-xl bg-white/95 shadow-xl ring-1 ring-champagne-300/40">
                        <Image src={entry.image.url} alt="" fill sizes="(min-width: 768px) 14vw, 40vw" className="object-contain p-1.5" />
                      </div>
                    </div>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <section id="offers" aria-labelledby="offers-title" className="bg-canvas pb-14 sm:pb-20">
        {/* Sticky category bar. Sits directly under the measured sticky site
            header (see useHeaderOffset), scrolls horizontally on phones. */}
        <div className="sticky z-30 border-y border-line bg-ivory/95 backdrop-blur" style={{ top: "var(--site-header-h, 7rem)" }}>
          <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 sm:px-6 lg:px-8">
          <nav aria-label="Offer categories" className="min-w-0 flex-1">
            <ul className="ny-scroll-row -mx-1 flex gap-2 overflow-x-auto py-2.5">
              {tabs.map((tab) => (
                <li key={tab.id}>
                  <button
                    type="button"
                    aria-pressed={filter === tab.id}
                    onClick={() => choose(tab.id, true)}
                    className={`min-h-10 whitespace-nowrap rounded-full px-4 text-sm font-semibold transition-colors ${
                      filter === tab.id ? "bg-pine-800 text-ivory" : "border border-line-strong bg-white text-ink-800 hover:border-pine-800"
                    }`}
                  >
                    {tab.label} <span className={filter === tab.id ? "text-champagne-200" : "text-ink-600"}>({tab.count})</span>
                  </button>
                </li>
              ))}
              <li>
                <Link href="/shop" className="inline-flex min-h-10 items-center whitespace-nowrap rounded-full border border-line-strong bg-white px-4 text-sm font-semibold text-ink-800 hover:border-pine-800">
                  All Gifts
                </Link>
              </li>
            </ul>
          </nav>
          {countdown && purchasable ? (
            <p className="hidden shrink-0 rounded-full bg-pine-900 px-4 py-2 text-xs font-semibold text-champagne-200 lg:block">
              <Countdown endsAt={countdown.endsAt} serverNow={countdown.serverNow} label="Offer ends in" inline />
            </p>
          ) : null}
          </div>
        </div>

        <div ref={gridRef} className="mx-auto max-w-7xl scroll-mt-[calc(var(--site-header-h,7rem)+4rem)] px-4 pt-8 sm:px-6 lg:px-8">
          <h2 id="offers-title" className="font-display text-3xl text-pine-950 sm:text-4xl">
            {filter === "all" ? "All New Year Offers" : tabs.find((tab) => tab.id === filter)?.label}
          </h2>
          <p className="mt-2 text-sm text-ink-700" aria-live="polite">
            {visible.length} kit{visible.length === 1 ? "" : "s"}
          </p>

          {filter === "all" ? (
            bands
              .filter((entry) => entry.kits.length > 0)
              .map((entry) => (
                <div key={entry.band} id={`kits-${entry.band}`} className="mt-10 first-of-type:mt-8">
                  <div className="flex flex-wrap items-end justify-between gap-2">
                    <h3 className="font-display text-2xl text-pine-950">{GROUP_TITLES[entry.band]}</h3>
                    {entry.from !== null ? <p className="text-sm text-ink-600">From {formatInr(entry.from)}</p> : null}
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4">
                    {entry.kits.map((kit) => <KitCard key={kit.id} kit={kit} headingLevel={4} />)}
                  </div>
                </div>
              ))
          ) : (
            <div className="mt-6 grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4">
              {visible.map((kit) => <KitCard key={kit.id} kit={kit} />)}
            </div>
          )}
        </div>
      </section>
    </>
  );
}
