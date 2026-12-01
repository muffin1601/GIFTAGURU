import Image from "next/image";
import Link from "next/link";
import { BadgeCheck, CreditCard, Headphones, Package, Palette, Truck } from "lucide-react";
import Accordion from "@/components/ui/Accordion";
import JsonLd from "@/components/seo/JsonLd";
import CampaignShop from "@/components/campaign/CampaignShop";
import Countdown from "@/components/campaign/Countdown";
import KitBrowser from "@/components/campaign/KitBrowser";
import CampaignEnquiryForm from "@/components/campaign/CampaignEnquiryForm";
import CampaignSeoContent from "@/components/campaign/CampaignSeoContent";
import type { PopupSettings } from "@/lib/campaign/popup";
import RecentlyViewed from "@/components/campaign/RecentlyViewed";
import type { CampaignView, StorefrontKit } from "@/lib/campaign/service";
import { newYearCampaign } from "@/lib/campaign/new-year";
import { PRICE_BANDS, cycleCopy, formatInr, formatIst } from "@/lib/campaign/engine";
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
  popupSettings,
}: {
  popupSettings: PopupSettings;
  slug: string;
  view: CampaignView | null;
  settings: StoreSettings;
  preview: boolean;
  initialKitSlug: string | null;
}) {
  const groups = PRICE_BANDS.map((band) => (view?.kits ?? []).filter((kit) => kit.band === band));
  const kits = Array.from({ length: Math.max(0, ...groups.map((group) => group.length)) }, (_, index) => groups.flatMap((group) => group[index] ? [group[index]] : [])).flat();
  const live = view?.phase === "live";
  const purchasable = Boolean(view && live && !preview);
  const copy = view?.cycle ? cycleCopy({ renews: view.cycle.renews, justStarted: view.cycle.justStarted }) : null;
  const faqs = buildFaqs(view, settings);
  const base = siteUrl();

  return (
    <div className="pb-28 lg:pb-0">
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
          // Collection markup describes real kits and offers. A multi-product
          // collection does not qualify for Google's single-product rich result.
          ...(kits.length > 0 && !preview
            ? [{
                "@context": "https://schema.org",
                "@type": "ItemList",
                name: "New Year 2027 gifting kits",
                itemListElement: kits.map((kit, index) => ({
                  "@type": "ListItem", position: index + 1,
                  item: {
                    "@type": "Product", name: kit.name, sku: kit.id,
                    description: kit.description || kit.items.map((item) => `${item.quantity} × ${item.label}`).join(", "),
                    image: kit.images.map((image) => new URL(image.url, base).href),
                    url: `${base}${PATH}#kit-${kit.id}`,
                    ...(live ? { offers: {
                      "@type": "Offer", price: kit.offerPrice, priceCurrency: "INR",
                      availability: kit.stock >= kit.minQuantity ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
                      eligibleQuantity: { "@type": "QuantitativeValue", minValue: kit.minQuantity, unitText: "kits" },
                      url: `${base}${PATH}#kit-${kit.id}`,
                      ...(view?.cycle ? { availabilityStarts: view.cycle.startsAt, availabilityEnds: view.cycle.endsAt } : {}),
                      seller: { "@type": "Organization", name: "Giftaguru", url: base },
                      priceSpecification: { "@type": "UnitPriceSpecification", price: kit.offerPrice, priceCurrency: "INR", valueAddedTaxIncluded: false },
                    } } : {}),
                  },
                })),
              }]
            : []),
          faqPageSchema(faqs.map(({ question, answer }) => ({ question, answer }))),
        ]}
      />

      <CampaignShop
        popupSettings={popupSettings}
        slug={slug}
        origin={base}
        countdown={view?.cycle && view.phase === "live" ? { endsAt: view.cycle.endsAt, serverNow: view.serverNow } : null}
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

        <Hero view={view} kits={kits} copy={copy} />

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

        {kits.length > 0 ? <KitBrowser kits={kits} /> : <NoOffers view={view} />}

        <CampaignSeoContent />

        <RecentlyViewed />

        <TrustSection settings={settings} />

        <section id="enquiry" aria-labelledby="enquiry-title" className="scroll-mt-40 bg-canvas py-8 sm:py-10">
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

        <section aria-labelledby="faq-title" className="bg-ivory py-8 sm:py-10">
          <div className="mx-auto grid max-w-7xl items-start gap-8 px-4 sm:px-6 lg:grid-cols-[0.7fr_1.3fr] lg:gap-16 lg:px-8">
            <div>
              <h2 id="faq-title" className="font-display text-3xl text-pine-950 sm:text-4xl">New Year Gifting FAQs</h2>
              <p className="mt-3 text-sm text-ink-700">Kits, branding, bulk orders and what happens when an offer cycle ends.</p>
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

function Hero({ view, kits, copy }: { view: CampaignView | null; kits: StorefrontKit[]; copy: ReturnType<typeof cycleCopy> | null }) {
  const live = view?.phase === "live" && kits.length > 0;
  const collage = (kits.length > 0 ? kits.flatMap((kit) => kit.images.slice(0, 1).map((image) => ({ ...image, name: kit.name }))) : [])
    .slice(0, 3);
  const sparkles = [[8, 18], [22, 72], [38, 10], [55, 84], [70, 24], [86, 60], [93, 14], [14, 90]];

  return (
    <section className="ny-hero relative overflow-hidden text-ivory" aria-labelledby="campaign-title">
      <div className="ny-sparkles" aria-hidden="true">
        {sparkles.map(([left, top], index) => <span key={index} style={{ left: `${left}%`, top: `${top}%`, animationDelay: `${index * 0.45}s` }} />)}
      </div>
      <div className={`relative mx-auto grid max-w-7xl items-center gap-8 px-4 py-5 sm:px-6 lg:gap-8 lg:px-8 lg:py-6 ${collage.length > 0 ? "lg:grid-cols-[1.05fr_0.95fr]" : ""}`}>
        <div>
          <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-champagne-100/70">
            <Link href="/" className="hover:underline">Home</Link>
            <span aria-hidden="true">/</span>
            <span aria-current="page">New Year 2027 Mega Sale</span>
          </nav>
          <h1 id="campaign-title" className="mt-4 font-display text-[2.15rem] leading-[1.05] sm:text-4xl lg:text-4xl">
            New Year 2027 <span className="text-champagne-300">Mega Gifting Sale</span>
          </h1>
          <p className="mt-3 font-display text-xl text-champagne-200 sm:text-2xl">{live ? `Premium Gifts. Incredible Prices. Starting at Just ${formatInr(view!.startingPrice ?? 99)}!` : "Premium Gifts. Incredible Prices."}</p>

          <p className="mt-4 max-w-xl text-sm leading-6 text-champagne-100/85 sm:text-base">
            {live
              ? `Corporate gifting made affordable with exclusive New Year offers on selected products and gifting kits. Choose from ${PRICE_BANDS.filter((band) => kits.some((kit) => kit.band === band)).map((band) => `₹${band}`).join(", ").replace(/, ([^,]*)$/, " and $1")} kits, pay securely online, or request a bulk quote.`
              : view?.phase === "upcoming"
                ? `New Year gifting kits go on offer ${formatIst(view.startsAt)}. Need them in bulk sooner? Request a quote.`
                : "New Year gifting kits for your team, clients and partners are coming soon. Request a bulk quote today."}
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            {live ? (
              <>
                <a href="#offers" className="btn min-h-12 rounded-full bg-champagne-300 px-7 font-semibold text-pine-950 hover:bg-champagne-200">Shop Offers</a>
                <a href="#offers" className="btn min-h-12 rounded-full border border-champagne-300/60 px-7 font-semibold text-ivory hover:bg-white/10">Explore All Kits</a>
              </>
            ) : (
              <>
                <a href="#enquiry" className="btn min-h-12 rounded-full bg-champagne-300 px-7 font-semibold text-pine-950 hover:bg-champagne-200">Request a Quote</a>
              </>
            )}
          </div>

          {view?.cycle && copy && live ? (
            <div className="mt-4">
              <Countdown endsAt={view.cycle.endsAt} serverNow={view.serverNow} label="Current Offer Cycle Ends In" />
            </div>
          ) : null}
        </div>

        {collage.length > 0 ? (
        <div className="relative mx-auto hidden w-full max-w-xs lg:grid grid-cols-[1.2fr_1fr] grid-rows-2 gap-3 sm:max-w-sm lg:max-w-sm">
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
                loading="eager"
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
  // Only services the store demonstrably runs today. Taxes and delivery
  // charges are deliberately shown at checkout only (business decision).
  const items = [
    { Icon: Package, title: "Corporate bulk orders", body: `Order up to ${MAX_DIRECT_PURCHASE_QUANTITY} kits online, or get a quotation for larger quantities.` },
    { Icon: Palette, title: "Custom logo branding", body: "Logo branding on customisable kits, priced upfront where shown or on enquiry." },
    { Icon: CreditCard, title: "Secure online payments", body: "Checkout through Razorpay. Card details never touch our servers." },
    { Icon: Truck, title: "Delivery across India", body: `${settings.shippingMessage}. ${settings.shippingTimeline}.` },
    { Icon: Headphones, title: "Customer support", body: `Call or WhatsApp ${STORE_CONTACT.phone}, or email ${STORE_CONTACT.email}.` },
    { Icon: BadgeCheck, title: "Clear kit contents", body: "Compare the listed items, quantities and product images before choosing your gifts." },
  ];
  return (
    <section aria-labelledby="trust-title" className="bg-pine-950 py-12 text-ivory sm:py-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <h2 id="trust-title" className="font-display text-3xl sm:text-4xl">Why Teams Order Their New Year Gifts From Us</h2>
        <ul className="mt-8 grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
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

function buildFaqs(view: CampaignView | null, settings: StoreSettings) {
  const cycleHours = view?.cycleHours ?? 48;
  const expiry = view?.isRecurring
    ? `Offers run in ${cycleHours}-hour cycles, shown by the countdown, and the next cycle starts automatically. Kits and prices can change between cycles. Your cart is repriced to the current cycle before checkout, and any kit that is no longer on offer is flagged so you can remove it, so you are never charged a price you were not shown.`
    : "When the offer ends, kits are no longer sold at offer prices. Your cart flags any kit that is no longer on offer before checkout, so you are never charged a price you were not shown.";

  return [
    { question: "What are the New Year offer prices and minimum quantities?", answer: "Kits cost Rs 99 with MOQ 20 (Rs 1,980), Rs 149 with MOQ 10 (Rs 1,490), or Rs 199 with MOQ 10 (Rs 1,990). These minimum order values exclude GST, delivery and any selected branding." },
    { question: "Are GST and delivery included in the offer price?", answer: `GST at ${settings.gstRatePercent}% is additional. ${settings.shippingCharge === 0 ? "Delivery is currently free under the store shipping settings." : `Delivery is ${formatInr(settings.shippingCharge)} below ${formatInr(settings.freeShippingThreshold)}; orders meeting that threshold qualify for free shipping.`} Selected branding and gift wrap are additional. Checkout displays the full total before payment.` },
    { question: "How do I pay for New Year gifts?", answer: "Use the cart and sign in to checkout through Razorpay. Available payment methods appear in the payment window. For a quotation, contact our team before paying." },
    { question: "When will my bulk gifts be delivered?", answer: `${settings.shippingTimeline}. Share your delivery PIN code, quantity and required date for confirmation before placing a time-sensitive order. Branding approval can affect preparation time.` },
    { question: "Can I mix different kits in one order?", answer: "Yes. Add several kits to your cart, observing the minimum quantity for each selected kit. Quick View shows its contents and calculates your selected quantity before you add it." },
    {
      question: "What is included in the gifting kits?",
      answer: "Each kit lists its contents on its card and in Quick View. Review the item quantities and available photographs; ask our team to clarify any details before ordering.",
    },
    {
      question: "Can I customize gifts with my company logo?",
      answer: "Yes, on customisable kits. Where a per-kit branding charge is shown you can add logo branding in Quick View. For other kits, ask about branding and artwork requirements through the bulk enquiry form or WhatsApp.",
    },
    {
      question: "When do I see my final amount?",
      answer: `At checkout: your full order amount is shown there before you pay. ${settings.shippingTimeline}.`,
    },
    {
      question: "How can I place a bulk order?",
      answer: `Add kits to your cart and pay online for up to ${MAX_DIRECT_PURCHASE_QUANTITY} of each kit. For larger quantities, branding or several delivery locations, use the bulk quotation form, WhatsApp us, or call ${STORE_CONTACT.phone}.`,
    },
    { question: "What happens when the current offer expires?", answer: expiry },
    {
      question: "Can I request a quotation?",
      answer: "Yes. Use Bulk Enquiry on any kit or the form on this page. Include your quantity, delivery city and branding needs and our team can confirm availability and pricing.",
    },
    {
      question: "Can 2027 diaries and calendars be personalised?",
      answer: "Many can. Personalisation options depend on the item, so share your artwork and preferences when you enquire and the team will confirm what is possible.",
    },
  ];
}
