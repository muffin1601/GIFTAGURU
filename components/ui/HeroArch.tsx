import Image from "next/image";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Grid columns for every text + arched-picture page hero. The picture column
 * is a fixed width so the arch is the same size on every page at a given
 * screen width, whatever the length of the copy beside it.
 */
export const heroGridClass = "grid gap-10 lg:grid-cols-[minmax(0,1fr)_30rem] lg:items-center lg:gap-12 xl:grid-cols-[minmax(0,1fr)_36rem] xl:gap-16";

/**
 * The arched hero picture shared by PageHeader, the SEO landing pages and blog
 * posts. Always a 4:3 box: 36rem wide at most below lg, 30rem at lg, 36rem
 * from xl. Artwork with wording baked in (`contain`) is shown whole inside
 * the box instead of being cropped.
 */
export default function HeroArch({
  src,
  alt,
  contain = false,
  children,
}: {
  src: string;
  alt: string;
  contain?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className="relative order-first mx-auto w-full max-w-[36rem] lg:order-none">
      <div className="hanna-arch-frame relative aspect-[4/3] w-full bg-surface">
        {contain ? (
          // Blurred copy of the artwork fills the space either side of it.
          <Image src={src} alt="" aria-hidden fill sizes="10rem" className="scale-110 object-cover blur-2xl" />
        ) : null}
        <Image
          src={src}
          alt={alt}
          fill
          preload
          sizes="(min-width: 80rem) 36rem, (min-width: 64rem) 30rem, (min-width: 40rem) 36rem, 100vw"
          className={cn("object-center", contain ? "object-contain" : "object-cover")}
        />
      </div>
      {children}
    </div>
  );
}
