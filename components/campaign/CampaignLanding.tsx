import Image from "next/image";
import Link from "next/link";
import { BadgeCheck, CreditCard, Headphones, Package, Palette, ReceiptIndianRupee, Truck } from "lucide-react";
import Accordion from "@/components/ui/Accordion";
import Container from "@/components/ui/Container";
import JsonLd from "@/components/seo/JsonLd";
import CampaignShop from "@/components/campaign/CampaignShop";
import Countdown from "@/components/campaign/Countdown";
import KitBrowser from "@/components/campaign/KitBrowser";
import KitCard from "@/components/campaign/KitCard";
import CompareKits from "@/components/campaign/CompareKits";
import BudgetCalculator from "@/components/campaign/BudgetCalculator";
import CampaignEnquiryForm from "@/components/campaign/CampaignEnquiryForm";
import RecentlyViewed from "@/components/campaign/RecentlyViewed";
import type { CampaignView, StorefrontKit } from "@/lib/campaign/service";
import { newYearCampaign } from "@/lib/campaign/new-year";
import { PRICE_BANDS, cycleCopy, formatInr, formatIst, withGst } from "@/lib/campaign/engine";
import type { StoreSettings } from "@/lib/data/store-settings";
import { breadcrumbSchema, faqPageSchema } from "@/lib/seo/schema";
import { siteUrl } from "@/lib/env";
import { MAX_DIRECT_PURCHASE_QUANTITY, STORE_CONTACT } from "@/lib/config/store";

const PATH = newYearCampaign.path;

/**
 * The New Year 2027 Mega Gifting Sale page body. Pure presentation over the
 * data the route fetches (app/new-year-2027/page.tsx), so all primary content
 * -- kit names, contents, prices -- is server-rendered HTML.
 */
export default function CampaignLanding({
  slug,
  view,
  settings,
  preview,
  initialKitSlug,
}: {
  slug: string;
  view: CampaignView | null;
  settings: StoreSettings;
  preview: boolean;
  initialKitSlug: string | null;
}) {
  const kits = view?.kits ?? [];
  const live = view?.phase === "live";
  const purchasable = Boolean(view && live && !preview);
  const copy = view?.cycle ? cycleCopy({ renews: view.cycle.renews, justStarted: view.cycle.justStarted }) : null;
  const featured = kits.filter((kit) => kit.isFeatured);
  const diaryKits = kits.filter((kit) => /diar|planner|notebook|journal/i.test(`${kit.name} ${kit.items.map((item) => item.label).join(" ")}`));
  const calendarKits = kits.filter((kit) => /calend[ae]r/i.test(`${kit.name} ${kit.items.map((item) => item.label).join(" ")}`));
  const employeeKits = kits.filter((kit) => kit.occasions.some((occasion) => ["employees", "students", "events"].includes(occasion)));
  const clientKits = kits.filter((kit) => kit.occasions.some((occasion) => ["clients", "partners", "leadership"].includes(occasion)));
  const faqs = buildFaqs(view, settings, kits);
  const base = siteUrl();

  return (
    <div className="pb-24 lg:pb-0">
      <JsonLd
        data={[
          breadcrumbSchema([
            { name: "Home", path: "/" },
            { name: "New Year 2027 Mega Sale", path: PATH },
          ]),
          {
            "@context": "https://schema.org",
            "@type": "CollectionPage",
            name: "New Year 2027 Mega Gifting Sale",
            description: "New Year 2027 corporate gifting kits, 2027 diaries and desk calendars for employees, clients and events.",
            url: `${base}${PATH}`,
            isPartOf: { "@type": "WebSite", url: base },
          },
          // An ItemList, not Product markup: kits have no standalone page, and
          // Google's Product rich results are for single-product pages.
          ...(kits.length > 0 && !preview
            ? [{
                "@context": "https://schema.org",
                "@type": "ItemList",
                name: "New Year 2027 gifting kits",
                itemListElement: kits.map((kit, index) => ({ "@type": "ListItem", position: index + 1, name: kit.name })),
              }]
            : []),
          faqPageSchema(faqs.map(({ question, answer }) => ({ question, answer }))),
        ]}
      />

      <CampaignShop
        slug={slug}
        origin={base}
        kits={kits}
        preview={preview}
        purchasable={purchasable}
        cycleSequence={view?.cycle?.sequence ?? null}
        initialKitSlug={initialKitSlug}
      >
        {preview ? (
          <div role="status" className="bg-champagne-300 px-4 py-2 text-center text-sm font-semibold text-pine-950">
            Admin preview: showing draft and published kits at their own prices. Buying is disabled. <Link href="/admin/campaigns" className="underline">Back to New Year Offers</Link>
          </div>
        ) : null}

        <Hero view={view} kits={kits} settings={settings} copy={copy} />

        {view?.cycle && copy ? (
          <div className="border-b border-champagne-300/40 bg-pine-950 text-ivory">
            <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-3 text-sm sm:px-6 lg:px-8">
              <p>
                <strong className="text-champagne-300">{copy.status}</strong>
                {view.cycle.planHeadline ? <span className="text-champagne-100/80"> · {view.cycle.planHeadline}</span> : null}
              </p>
              <p className="text-champagne-100/75">{copy.renewalNote}</p>
            </div>
          </div>
        ) : null}

        {featured.length > 0 ? (
          <section aria-labelledby="featured-title" className="bg-canvas py-12 sm:py-14">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
              <h2 id="featured-title" className="font-display text-3xl text-pine-950 sm:text-4xl">Featured New Year Deals</h2>
              <div className="ny-scroll-row -mx-4 mt-6 flex gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-5 sm:overflow-visible sm:px-0 lg:grid-cols-4">
                {featured.slice(0, 4).map((kit, index) => (
                  <div key={kit.id} className="w-[70vw] max-w-72 shrink-0 sm:w-auto sm:max-w-none">
                    <KitCard kit={kit} priority={index < 2} />
                  </div>
                ))}
              </div>
            </div>
          </section>
        ) : null}

        {kits.length > 0 ? <KitBrowser kits={kits} /> : <NoOffers view={view} />}

        {/* The New Year 2027 banner, mid-page between the offers and the
            comparison, in the same frame as the homepage hero banner.
            Admin-replaceable via the campaign banner. Below the fold, so it
            loads lazily and never competes with the hero for LCP. */}
        <section aria-label="New Year 2027 banner" className="bg-canvas">
          <Container className="py-4 sm:py-6">
            <a
              href={kits.length > 0 ? "#offers" : "#enquiry"}
              aria-label="Explore New Year 2027 gift kits"
              className="relative block aspect-[8/3] overflow-hidden rounded-xl bg-sunken focus-visible:outline-offset-[-4px] sm:rounded-2xl"
            >
              <Image
                src={view?.heroImageUrl ?? newYearCampaign.bannerImage}
                alt="New Year 2027 corporate gift kits: joining, premium, luxury and eco-friendly kits"
                fill
                sizes="(min-width: 84rem) 78rem, (min-width: 64rem) calc(100vw - 6rem), (min-width: 40rem) calc(100vw - 4rem), calc(100vw - 2.5rem)"
                className="object-contain"
              />
            </a>
          </Container>
        </section>


        {kits.length > 1 ? (
          <section aria-labelledby="compare-title" className="bg-ivory py-12 sm:py-16">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
              <h2 id="compare-title" className="font-display text-3xl text-pine-950 sm:text-4xl">Compare Gifting Kits</h2>
              <p className="mt-2 max-w-2xl text-sm text-ink-700">Price, contents, customisation, minimum quantity and the occasions each kit suits, side by side.</p>
              <div className="mt-6"><CompareKits kits={kits} /></div>
            </div>
          </section>
        ) : null}

        {kits.length > 0 ? (
          <section id="calculator" aria-labelledby="calculator-title" className="scroll-mt-40 bg-canvas py-12 sm:py-16">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
              <h2 id="calculator-title" className="font-display text-3xl text-pine-950 sm:text-4xl">Corporate Gifting Budget Calculator</h2>
              <p className="mt-2 max-w-2xl text-sm text-ink-700">
                Pick a kit and your number of recipients to see the full order value with GST and delivery, exactly as checkout will charge it.
                Online orders go up to {MAX_DIRECT_PURCHASE_QUANTITY} kits per kit; larger orders are quoted by our team.
              </p>
              <div className="mt-6"><BudgetCalculator kits={kits} /></div>
            </div>
          </section>
        ) : null}

        {diaryKits.length > 0 || calendarKits.length > 0 ? (
          <section id="diaries-calendars" aria-labelledby="dc-title" className="scroll-mt-40 border-y border-line bg-sunken py-12 sm:py-16">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
              <h2 id="dc-title" className="font-display text-3xl text-pine-950 sm:text-4xl">Corporate Diaries &amp; Calendars 2027</h2>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-ink-700">
                Planners and desk calendars stay on a desk all year, which makes them one of the most useful New Year corporate gifts.
              </p>
              {diaryKits.length > 0 ? (
                <>
                  <h3 className="mt-10 font-display text-2xl text-pine-950">New Year Diaries 2027</h3>
                  <div className="mt-4 grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">
                    {diaryKits.slice(0, 4).map((kit) => <KitCard key={kit.id} kit={kit} headingLevel={4} compact />)}
                  </div>
                </>
              ) : null}
              {calendarKits.length > 0 ? (
                <>
                  <h3 className="mt-12 font-display text-2xl text-pine-950">New Year Calendars 2027</h3>
                  <div className="mt-4 grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">
                    {calendarKits.slice(0, 4).map((kit) => <KitCard key={kit.id} kit={kit} headingLevel={4} compact />)}
                  </div>
                </>
              ) : null}
            </div>
          </section>
        ) : null}

        {employeeKits.length > 0 || clientKits.length > 0 ? (
          <section aria-labelledby="ideas-title" className="bg-canvas py-12 sm:py-16">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
              <h2 id="ideas-title" className="sr-only">Gifting ideas by recipient</h2>
              {employeeKits.length > 0 ? (
                <div>
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <h3 className="font-display text-3xl text-pine-950">Employee Gifting Ideas</h3>
                    <Link href="/gifting/employee-appreciation" className="link-underline text-sm font-semibold text-pine-800">Employee appreciation gifts →</Link>
                  </div>
                  <p className="mt-2 max-w-2xl text-sm text-ink-700">Affordable New Year employee gifts for whole teams, new joiners, town halls and events.</p>
                  <div className="mt-5 grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">
                    {employeeKits.slice(0, 4).map((kit) => <KitCard key={kit.id} kit={kit} headingLevel={4} compact />)}
                  </div>
                </div>
              ) : null}
              {clientKits.length > 0 ? (
                <div className={employeeKits.length > 0 ? "mt-14" : ""}>
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <h3 className="font-display text-3xl text-pine-950">Gifts for Clients &amp; Business Partners</h3>
                    <Link href="/gifting/client-appreciation" className="link-underline text-sm font-semibold text-pine-800">Client appreciation gifts →</Link>
                  </div>
                  <p className="mt-2 max-w-2xl text-sm text-ink-700">Presentable New Year kits to thank clients and partners, with logo branding where available.</p>
                  <div className="mt-5 grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">
                    {clientKits.slice(0, 4).map((kit) => <KitCard key={kit.id} kit={kit} headingLevel={4} compact />)}
                  </div>
                </div>
              ) : null}
            </div>
          </section>
        ) : null}

        <RecentlyViewed />

        <TrustSection settings={settings} />

        <section id="enquiry" aria-labelledby="enquiry-title" className="scroll-mt-40 bg-canvas py-12 sm:py-16">
          <div className="mx-auto grid max-w-7xl gap-8 px-4 sm:px-6 lg:grid-cols-[0.8fr_1.2fr] lg:px-8">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-pine-700">Bulk orders &amp; branding</p>
              <h2 id="enquiry-title" className="mt-2 font-display text-3xl text-pine-950 sm:text-4xl">Request a Bulk Quotation</h2>
              <p className="mt-3 text-sm leading-6 text-ink-700">
                Ordering more than {MAX_DIRECT_PURCHASE_QUANTITY} kits, need logo branding, or want a custom combination? Tell us what you need and our corporate gifting team will reply with availability and pricing.
              </p>
              <ul className="mt-5 space-y-2 text-sm text-ink-800">
                <li>Call <a className="link-underline" href={`tel:${STORE_CONTACT.phoneHref}`}>{STORE_CONTACT.phone}</a></li>
                <li>Email <a className="link-underline" href={`mailto:${STORE_CONTACT.email}`}>{STORE_CONTACT.email}</a></li>
              </ul>
            </div>
            <CampaignEnquiryForm />
          </div>
        </section>

        <section aria-labelledby="faq-title" className="bg-ivory py-12 sm:py-16">
          <div className="mx-auto grid max-w-7xl items-start gap-8 px-4 sm:px-6 lg:grid-cols-[0.7fr_1.3fr] lg:gap-16 lg:px-8">
            <div>
              <h2 id="faq-title" className="font-display text-3xl text-pine-950 sm:text-4xl">New Year Gifting FAQs</h2>
              <p className="mt-3 text-sm text-ink-700">Kits, minimum quantities, GST, delivery and what happens when an offer cycle ends.</p>
            </div>
            <div className="rounded-2xl border border-line bg-white px-5 sm:px-8">
              <Accordion items={faqs.map((faq, index) => ({ id: `ny-faq-${index}`, question: faq.question, answer: faq.answer }))} />
            </div>
          </div>
        </section>

        <section className="ny-hero text-ivory">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-6 px-4 py-12 sm:px-6 lg:px-8">
            <div>
              <h2 className="font-display text-3xl sm:text-4xl">Discover More. Gift More. Spend Less.</h2>
              <p className="mt-2 text-champagne-100/80">Corporate gifting made affordable for New Year 2027.</p>
            </div>
            <div className="flex flex-wrap gap-3">
              {kits.length > 0 ? <a href="#offers" className="btn min-h-12 rounded-full bg-champagne-300 px-7 font-semibold text-pine-950 hover:bg-champagne-200">Shop Offers</a> : null}
              <a href="#enquiry" className="btn min-h-12 rounded-full border border-champagne-300/60 px-7 font-semibold text-ivory hover:bg-white/10">Get a Quote</a>
            </div>
          </div>
        </section>
      </CampaignShop>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Sections                                                             */
/* ------------------------------------------------------------------ */

function Hero({ view, kits, settings, copy }: { view: CampaignView | null; kits: StorefrontKit[]; settings: StoreSettings; copy: ReturnType<typeof cycleCopy> | null }) {
  const live = view?.phase === "live" && kits.length > 0;
  const collage = (kits.length > 0 ? kits.flatMap((kit) => kit.images.slice(0, 1).map((image) => ({ ...image, name: kit.name }))) : [])
    .slice(0, 3);
  const sparkles = [[8, 18], [22, 72], [38, 10], [55, 84], [70, 24], [86, 60], [93, 14], [14, 90]];

  return (
    <section className="ny-hero relative overflow-hidden text-ivory" aria-labelledby="campaign-title">
      <div className="ny-sparkles" aria-hidden="true">
        {sparkles.map(([left, top], index) => <span key={index} style={{ left: `${left}%`, top: `${top}%`, animationDelay: `${index * 0.45}s` }} />)}
      </div>
      <div className={`relative mx-auto grid max-w-7xl items-center gap-8 px-4 pb-10 pt-5 sm:px-6 sm:pt-8 lg:gap-12 lg:px-8 lg:pb-16 lg:pt-12 ${collage.length > 0 ? "lg:grid-cols-[1.05fr_0.95fr]" : ""}`}>
        <div>
          <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-champagne-100/70">
            <Link href="/" className="hover:underline">Home</Link>
            <span aria-hidden="true">/</span>
            <span aria-current="page">New Year 2027 Mega Sale</span>
          </nav>
          <h1 id="campaign-title" className="mt-4 font-display text-[2.15rem] leading-[1.05] sm:text-5xl lg:text-6xl">
            New Year 2027 <span className="text-champagne-300">Mega Gifting Sale</span>
          </h1>
          <p className="mt-3 font-display text-xl text-champagne-200 sm:text-2xl">{view?.heroTitle ?? "Big Celebrations. Small Prices."}</p>

          {live && view?.startingPrice !== null && view?.startingPrice !== undefined ? (
            <p className="mt-5 flex flex-wrap items-baseline gap-x-3">
              <span className="text-sm font-semibold uppercase tracking-[0.16em] text-champagne-200">New Year gifts starting at just</span>
              <span className="font-display text-6xl leading-none text-champagne-300 sm:text-7xl">{formatInr(view.startingPrice)}</span>
              <span className="text-sm text-champagne-100/75">+ GST ({formatInr(withGst(view.startingPrice, settings.gstRatePercent))} incl. GST)</span>
            </p>
          ) : null}

          <p className="mt-4 max-w-xl text-sm leading-6 text-champagne-100/85 sm:text-base">
            {live
              ? `${view?.heroSubtitle ?? ""} Choose from ${PRICE_BANDS.filter((band) => kits.some((kit) => kit.band === band)).map((band) => `₹${band}`).join(", ").replace(/, ([^,]*)$/, " and $1")} kits, pay securely online, or request a bulk quote.`
              : view?.phase === "upcoming"
                ? `New Year gifting kits go on offer ${formatIst(view.startsAt)}. Need them in bulk sooner? Request a quote.`
                : "New Year gifting kits for your team, clients and partners are coming soon. Request a bulk quote today."}
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            {live ? (
              <>
                <a href="#offers" className="btn min-h-12 rounded-full bg-champagne-300 px-7 font-semibold text-pine-950 hover:bg-champagne-200">Shop Offers</a>
                <a href="#budgets" className="btn min-h-12 rounded-full border border-champagne-300/60 px-7 font-semibold text-ivory hover:bg-white/10">Explore All Kits</a>
              </>
            ) : (
              <>
                <a href="#enquiry" className="btn min-h-12 rounded-full bg-champagne-300 px-7 font-semibold text-pine-950 hover:bg-champagne-200">Request a Quote</a>
              </>
            )}
          </div>

          {view?.cycle && copy && live ? (
            <div className="mt-7">
              <Countdown endsAt={view.cycle.endsAt} serverNow={view.serverNow} label={copy.countdownLabel} />
            </div>
          ) : null}
        </div>

        {collage.length > 0 ? (
        <div className="relative mx-auto grid w-full max-w-md grid-cols-[1.2fr_1fr] grid-rows-2 gap-3 sm:max-w-lg lg:max-w-none">
          {collage.map((image, index) => (
            <div
              key={image.url}
              className={`relative overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-champagne-300/40 ${index === 0 ? "row-span-2 aspect-[3/4]" : "aspect-square"}`}
            >
              <Image
                src={image.url}
                alt={image.alt}
                fill
                sizes={index === 0 ? "(min-width: 1024px) 26vw, 55vw" : "(min-width: 1024px) 20vw, 42vw"}
                priority={index === 0}
                className="object-contain p-2"
              />
            </div>
          ))}
        </div>
        ) : null}
      </div>
    </section>
  );
}

function NoOffers({ view }: { view: CampaignView | null }) {
  const message = !view
    ? "New Year gifting offers are being prepared."
    : view.phase === "upcoming"
      ? `New Year gifting offers open ${formatIst(view.startsAt)}.`
      : view.phase === "ended" && view.status === "published"
        ? "This New Year offer has ended."
        : "New Year gifting offers are being finalised.";
  return (
    <section id="offers" aria-labelledby="no-offers-title" className="bg-ivory py-12">
      <div className="mx-auto max-w-3xl px-4 text-center">
        <h2 id="no-offers-title" className="font-display text-3xl text-pine-950">{message}</h2>
        <p className="mt-3 text-sm text-ink-700">Need New Year gifting kits in bulk? Tell us your quantity and budget and we&apos;ll send a quotation.</p>
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <a href="#enquiry" className="btn btn-primary">Request a Quote</a>
        </div>
      </div>
    </section>
  );
}

function TrustSection({ settings }: { settings: StoreSettings }) {
  // Only services the store demonstrably runs today. GST invoices are NOT
  // claimed: the system shows GST on every order but does not yet capture a
  // GSTIN or generate invoices (see the implementation report).
  const items = [
    { Icon: Package, title: "Corporate bulk orders", body: `Order up to ${MAX_DIRECT_PURCHASE_QUANTITY} kits online, or get a quotation for larger quantities.` },
    { Icon: Palette, title: "Custom logo branding", body: "Logo branding on customisable kits, priced upfront where shown or on enquiry." },
    { Icon: CreditCard, title: "Secure online payments", body: "Checkout through Razorpay. Card details never touch our servers." },
    { Icon: ReceiptIndianRupee, title: "Transparent GST", body: `${settings.gstRatePercent}% GST shown separately in your cart and checkout before you pay.` },
    { Icon: Truck, title: "Delivery across India", body: `${settings.shippingMessage}. ${settings.shippingTimeline}.` },
    { Icon: Headphones, title: "Customer support", body: `Call or WhatsApp ${STORE_CONTACT.phone}, or email ${STORE_CONTACT.email}.` },
    { Icon: BadgeCheck, title: "Quality checked", body: "Every order is prepared and checked before it leaves for delivery." },
  ];
  return (
    <section aria-labelledby="trust-title" className="bg-pine-950 py-12 text-ivory sm:py-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <h2 id="trust-title" className="font-display text-3xl sm:text-4xl">Why Teams Order Their New Year Gifts From Us</h2>
        <ul className="mt-8 grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
          {items.map(({ Icon, title, body }) => (
            <li key={title} className="border-t border-champagne-300/30 pt-4">
              <Icon className="size-6 text-champagne-300" aria-hidden="true" strokeWidth={1.5} />
              <h3 className="mt-3 font-semibold">{title}</h3>
              <p className="mt-1 text-sm leading-6 text-champagne-100/75">{body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* FAQs -- answers derived from live settings and kit data             */
/* ------------------------------------------------------------------ */

function buildFaqs(view: CampaignView | null, settings: StoreSettings, kits: StorefrontKit[]) {
  const minimums = kits.map((kit) => Math.max(kit.minQuantity, settings.minOrderQuantity));
  const lowestMoq = minimums.length ? Math.min(...minimums) : null;
  const shipping =
    settings.shippingCharge === 0
      ? `Delivery is currently free. ${settings.shippingTimeline}.`
      : `Delivery is ${formatInr(settings.shippingCharge)} per delivery address, and free once that address's order reaches ${formatInr(settings.freeShippingThreshold)}. ${settings.shippingTimeline}.`;
  const cycleHours = view?.cycleHours ?? 48;
  const expiry = view?.isRecurring
    ? `Offers run in ${cycleHours}-hour cycles, shown by the countdown, and the next cycle starts automatically. Kits and prices can change between cycles. Your cart is repriced to the current cycle before checkout, and any kit that is no longer on offer is flagged so you can remove it, so you are never charged a price you were not shown.`
    : "When the offer ends, kits are no longer sold at offer prices. Your cart flags any kit that is no longer on offer before checkout, so you are never charged a price you were not shown.";

  return [
    {
      question: "What is included in the gifting kits?",
      answer: "Each kit lists its exact contents on its card and in Quick View. What you see listed is what is packed; nothing is substituted without asking you first.",
    },
    {
      question: "What is the minimum order quantity?",
      answer: `${lowestMoq !== null ? `Minimum quantities are set per kit and start from ${lowestMoq} kits; each kit shows its own minimum. ` : "Each kit shows its own minimum order quantity. "}You can order up to ${MAX_DIRECT_PURCHASE_QUANTITY} of a kit online; for larger quantities, request a bulk quotation.`,
    },
    {
      question: "Can I customize gifts with my company logo?",
      answer: "Yes, on customisable kits. Where a per-kit branding charge is shown you can add logo branding in Quick View or the calculator, and we collect your artwork after you order. For other kits, ask about branding through the bulk enquiry form or WhatsApp.",
    },
    {
      question: "Are prices inclusive of GST?",
      answer: `No. Kit prices are shown excluding GST. GST at ${settings.gstRatePercent}% is added and shown separately in the calculator, cart and checkout before you pay.`,
    },
    { question: "Are delivery charges included?", answer: shipping },
    {
      question: "How can I place a bulk order?",
      answer: `Add kits to your cart and pay online for up to ${MAX_DIRECT_PURCHASE_QUANTITY} of each kit. For larger quantities, branding or several delivery locations, use the bulk quotation form, WhatsApp us, or call ${STORE_CONTACT.phone}.`,
    },
    { question: "What happens when the current offer expires?", answer: expiry },
    {
      question: "Can I request a quotation?",
      answer: "Yes. Use Request Bulk Quotation on any kit, in the calculator, or in the form on this page. Include your quantity, delivery city and branding needs and our team will reply with availability and pricing.",
    },
    {
      question: "Can 2027 diaries and calendars be personalised?",
      answer: "Many can. Personalisation options depend on the item, so share your artwork and preferences when you enquire and the team will confirm what is possible.",
    },
  ];
}
