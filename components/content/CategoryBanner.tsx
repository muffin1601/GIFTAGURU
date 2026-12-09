import Image from "next/image";
import Link from "next/link";
import { getCategoryBanner, type BannerCategory } from "@/lib/data/category-banner";

export default async function CategoryBanner({ category }: { category?: BannerCategory }) {
  const banner = await getCategoryBanner(category).catch(() => null);
  if (!banner?.isPublished) return null;
  return (
    <Link href={banner.linkUrl} className="relative block aspect-[8/3] max-h-[45rem] w-full overflow-hidden bg-sunken">
      <Image src={banner.imageUrl} alt={banner.label} fill preload sizes="100vw" className="object-cover object-center" />
    </Link>
  );
}
