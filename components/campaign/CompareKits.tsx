"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import type { StorefrontKit } from "@/lib/campaign/service";
import { PRICE_BANDS, formatInr, type PriceBand } from "@/lib/campaign/engine";
import { useCart } from "@/components/cart/CartProvider";
import { useCampaignShop } from "@/components/campaign/CampaignShop";
import { trackCampaign } from "@/lib/campaign/track";

export const OCCASION_LABELS: Record<string, string> = {
  employees: "Employees",
  clients: "Clients",
  partners: "Business partners",
  events: "Events",
  students: "Students",
  promotions: "Promotions",
  leadership: "Leadership",
};

export default function CompareKits({ kits }: { kits: StorefrontKit[] }) {
  const [band, setBand] = useState<PriceBand | "all">("all");
  const { openKit } = useCampaignShop();
  const { minOrderQuantity } = useCart();
  const ref = useRef<HTMLDivElement>(null);
  const shown = (band === "all" ? kits : kits.filter((kit) => kit.band === band)).slice(0, 8);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) {
        trackCampaign("compare_view");
        observer.disconnect();
      }
    }, { threshold: 0.3 });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const bandsPresent = PRICE_BANDS.filter((candidate) => kits.some((kit) => kit.band === candidate));

  return (
    <div ref={ref}>
      <div role="group" aria-label="Compare kits in" className="flex flex-wrap gap-2">
        {(["all", ...bandsPresent] as const).map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={band === option}
            onClick={() => setBand(option)}
            className={`min-h-10 rounded-full px-4 text-sm font-semibold ${band === option ? "bg-pine-800 text-ivory" : "border border-line-strong bg-white text-ink-800"}`}
          >
            {option === "all" ? "All budgets" : `₹${option}`}
          </button>
        ))}
      </div>

      <div className="mt-5 overflow-x-auto rounded-2xl border border-line bg-white" tabIndex={0} aria-label="Kit comparison table, scrolls horizontally">
        <table className="w-full min-w-[40rem] border-collapse text-sm">
          <caption className="sr-only">Comparison of New Year gifting kits by price, contents, customisation, minimum quantity and occasion</caption>
          <thead>
            <tr>
              <th scope="col" className="sticky left-0 z-10 w-32 bg-champagne-100 p-3 text-left text-xs font-semibold uppercase tracking-wide text-pine-800">Kit</th>
              {shown.map((kit) => (
                <th key={kit.id} scope="col" className="min-w-40 border-l border-line p-3 text-left align-top">
                  <button type="button" onClick={() => openKit(kit.id)} className="group block text-left">
                    <span className="relative mb-2 block aspect-square w-24 overflow-hidden rounded-lg bg-white">
                      {kit.images[0] ? <Image src={kit.images[0].url} alt="" fill sizes="6rem" className="object-contain" /> : null}
                    </span>
                    <span className="font-display text-base leading-snug text-pine-950 group-hover:underline">{kit.name}</span>
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <CompareRow label="Price">
              {shown.map((kit) => (
                <td key={kit.id} className="border-l border-t border-line p-3 align-top">
                  <span className="font-display text-xl text-pine-950">{formatInr(kit.offerPrice)}</span> <span className="text-xs text-ink-600">+ GST</span>
                  {kit.discountPercent ? <span className="block text-xs font-semibold text-pine-700">{kit.discountPercent}% off {formatInr(kit.originalPrice!)}</span> : null}
                </td>
              ))}
            </CompareRow>
            <CompareRow label="Included">
              {shown.map((kit) => (
                <td key={kit.id} className="border-l border-t border-line p-3 align-top">
                  <ul className="list-disc space-y-0.5 pl-4 text-ink-800">
                    {kit.items.map((item) => <li key={item.label}>{item.quantity > 1 ? `${item.quantity} × ` : ""}{item.label}</li>)}
                  </ul>
                </td>
              ))}
            </CompareRow>
            <CompareRow label="Customisation">
              {shown.map((kit) => (
                <td key={kit.id} className="border-l border-t border-line p-3 align-top text-ink-800">
                  {kit.brandingCharge !== null ? `Logo branding, +${formatInr(kit.brandingCharge)}/kit` : kit.isCustomizable ? "On bulk enquiry" : "Not available"}
                </td>
              ))}
            </CompareRow>
            <CompareRow label="Minimum qty">
              {shown.map((kit) => (
                <td key={kit.id} className="border-l border-t border-line p-3 align-top font-semibold text-ink-900">{Math.max(kit.minQuantity, minOrderQuantity)} kits</td>
              ))}
            </CompareRow>
            <CompareRow label="Best for">
              {shown.map((kit) => (
                <td key={kit.id} className="border-l border-t border-line p-3 align-top text-ink-800">
                  {kit.occasions.length ? kit.occasions.map((occasion) => OCCASION_LABELS[occasion] ?? occasion).join(", ") : "All occasions"}
                </td>
              ))}
            </CompareRow>
          </tbody>
        </table>
      </div>
      {kits.length > shown.length ? <p className="mt-2 text-xs text-ink-600">Showing {shown.length} of {kits.length}. Choose a budget to narrow the comparison.</p> : null}
    </div>
  );
}

function CompareRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <tr>
      <th scope="row" className="sticky left-0 z-10 border-t border-line bg-champagne-100 p-3 text-left align-top text-xs font-semibold uppercase tracking-wide text-pine-800">{label}</th>
      {children}
    </tr>
  );
}
