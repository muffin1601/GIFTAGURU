import Container from "@/components/ui/Container";
import type { StorefrontKit } from "@/lib/campaign/service";
import KitCard from "@/components/campaign/KitCard";

export default function KitBrowser({ kits }: { kits: StorefrontKit[] }) {
  return (
    <section id="offers" aria-labelledby="offers-title" className="scroll-mt-32 bg-canvas py-6 sm:py-8">
      <Container>
        <h2 id="offers-title" className="font-display text-2xl text-pine-950 sm:text-3xl">Explore New Year offers</h2>
        <div className="mt-5 grid grid-cols-2 gap-2.5 max-[339px]:grid-cols-1 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4">
          {kits.map((kit, index) => <KitCard key={kit.id} kit={kit} priority={index < 2} />)}
        </div>
      </Container>
    </section>
  );
}
