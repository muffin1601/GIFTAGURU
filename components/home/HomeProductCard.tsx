import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { Product } from "@/types";
import { formatPrice } from "@/lib/utils";

/** Editorial product card backed by the live product record. */
export default function HomeProductCard({ product }: { product: Product }) {
  return (
    <article className="hanna-card border border-line bg-surface p-2 pb-4 sm:p-3 sm:pb-6">
      <Link href={`/products/${product.slug}`} className="group block">
        <div className="hanna-image relative aspect-square border border-line bg-[#eeefec]">
          {product.image ? (
            <Image src={product.image} alt={product.name} fill sizes="(min-width: 1024px) 24vw, 50vw" className="object-contain p-3 sm:p-5 transition-opacity duration-200 group-hover:opacity-85" />
          ) : (
            <span className="absolute inset-0 flex items-center justify-center px-5 text-center text-xs font-semibold uppercase tracking-[0.12em] text-ink-500">Image coming soon</span>
          )}
        </div>
        <p className="type-meta mt-3 capitalize sm:mt-4">{product.category.replaceAll("-", " ")} · MOQ {product.minQuantity}</p>
        <h3 className="mt-1.5 font-display text-base text-navy-950 sm:mt-2 sm:text-xl">{product.name}</h3>
      </Link>
      <div className="mt-3 flex flex-col items-start gap-2 px-1 sm:mt-4 sm:flex-row sm:items-end sm:justify-between sm:gap-3 sm:px-2">
        <div><p className="text-sm font-semibold text-navy-950">{formatPrice(product.price)}</p><span className="type-meta">Branding available</span></div>
        <Link href={`/products/${product.slug}`} className="group inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.1em] text-navy-950"><span className="link-underline">View product</span><ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" strokeWidth={1.5} aria-hidden="true" /></Link>
      </div>
    </article>
  );
}
