"use client";

import Container from "@/components/ui/Container";

import KitCard from "@/components/campaign/KitCard";
import { useCampaignShop } from "@/components/campaign/CampaignShop";

/** Kits this browser opened in quick view. Renders nothing until there are some. */
export default function RecentlyViewed() {
  const { recent, kitById } = useCampaignShop();
  const kits = recent.map((id) => kitById.get(id)).filter((kit): kit is NonNullable<typeof kit> => Boolean(kit)).slice(0, 4);
  if (kits.length === 0) return null;
  return (
    <section aria-labelledby="recent-title" className="bg-ivory py-12">
      <Container>
        <h2 id="recent-title" className="font-display text-2xl text-pine-950 sm:text-3xl">Recently Viewed</h2>
        <div className="mt-5 grid grid-cols-2 gap-2.5 max-[339px]:grid-cols-1 sm:gap-5 lg:grid-cols-4">
          {kits.map((kit) => <KitCard key={kit.id} kit={kit} compact />)}
        </div>
      </Container>
    </section>
  );
}
