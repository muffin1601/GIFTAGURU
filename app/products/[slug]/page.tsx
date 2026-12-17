import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect, redirect } from "next/navigation";
import { PROMO_KIT_TAG } from "@/lib/campaign/engine";
import { CampaignProductPromo } from "@/components/campaign/CampaignPromos";
import { Clock, PackageCheck, ShieldCheck, Star } from "lucide-react";
import Container from "@/components/ui/Container";
import ProductCard from "@/components/ui/ProductCard";
import ProductGallery from "@/components/product/ProductGallery";
import ProductPurchasePanel from "@/components/product/ProductPurchasePanel";
import WishlistButton from "@/components/product/WishlistButton";
import ProductDetailAccordion from "@/components/product/ProductDetailAccordion";
import AddToCartButton from "@/components/cart/AddToCartButton";
import JsonLd from "@/components/seo/JsonLd";
import { getProductBySlug, searchProducts } from "@/lib/data/products";
import { PERSONALIZATION_MAX_LENGTH } from "@/lib/config/store";
import { getStoreSettings } from "@/lib/data/store-settings";
import { formatPrice } from "@/lib/utils";
import { pageMetadata, truncateDescription } from "@/lib/seo/metadata";
import { breadcrumbSchema, faqPageSchema, productSchema } from "@/lib/seo/schema";
import { getProductSeoContent } from "@/lib/seo/content/products";
import { productClusterLinks } from "@/lib/seo/content/clusters";
import { featureTitleIsFragment } from "@/lib/product-content";
import type { Product } from "@/types";
import ViewItemTracker from "@/components/analytics/ViewItemTracker";

// No paths are prerendered at build time; each one is rendered on its first
// visit and then served from the ISR cache (see app/layout.tsx). Admin saves
// purge it through revalidateStorefront().
export function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const product = await getProductBySlug(slug);
  if (!product) {
    // A missing product should read as "not found," not silently invite
    // Google to index a placeholder title for a URL that 404s.
    return pageMetadata({
      title: "Product not found | Gifta Guru",
      description: "This product is no longer available.",
      path: `/products/${slug}`,
      index: false,
    });
  }

  // The editorial SEO layer wins where it exists: it carries a hand-written,
  // length-checked title and description built around this product's distinct
  // primary keyword. Products added later (by an admin, with no entry in that
  // file) still get sensible metadata from the catalog fields.
  const seo = getProductSeoContent(product.slug);

  const description = seo
    ? product.seoDescription || seo.metaDescription
    : truncateDescription(
        product.seoDescription || product.longDescription || product.description || `${product.name}, curated for corporate gifting by Gifta Guru.`,
      );

  return pageMetadata({
    title: `${seo?.seoTitle ?? product.name} | Gifta Guru`,
    description,
    path: `/products/${product.slug}`,
    image: product.images[0]?.url,
    imageAlt: product.images[0]?.alt ?? product.name,
    type: "website",
  });
}

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [product, settings] = await Promise.all([getProductBySlug(slug), getStoreSettings()]);
  // Must stay reachable BEFORE the response starts streaming, or this becomes
  // a soft 404 -- 200 OK serving "not found" UI.
  //
  // This segment used to carry a loading.tsx. Because not-found renders inside
  // the Suspense boundary that loading.js creates, the response had already
  // begun streaming by the time this ran, and Next cannot change the status
  // once that happens (it returns 404 only for non-streamed responses). Dead
  // product URLs -- of which there are many, left over from the previous
  // storefront -- therefore answered 200, which Google reports as "Excluded by
  // 'noindex' tag" and re-crawls far longer than a real 404.
  //
  // Do not add a loading.tsx back to this segment without solving that first;
  // scripts/seo/validate-seo.mjs check 14 fails the build if one reappears.
  if (!product) notFound();
  // Campaign kits are sold on their campaign page, where the live offer cycle
  // sets the price. A temporary redirect (not 308) because whether the kit is
  // on offer changes with the cycle.
  if (product.occasionTags.includes(PROMO_KIT_TAG)) {
    redirect(`/new-year-2027?kit=${encodeURIComponent(product.slug)}`);
  }
  // A slug alias (the database's older "-and-" form, see slugAliases in
  // lib/seo/content/products.ts) used to render the same page with 200 and a
  // canonical to the clean slug. Search Console filed those as "Alternate page
  // with proper canonical tag", and they kept being crawled as duplicates.
  // next.config.ts now 308s every registered alias before this route renders
  // (lib/seo/product-alias-redirects.ts); this is the fallback for any other
  // slug that resolves to a product under a different canonical slug.
  if (decodeURIComponent(slug) !== product.slug) {
    permanentRedirect(`/products/${product.slug}`);
  }

  const minimumQuantity = Math.max(product.minOrderQuantity, settings.minOrderQuantity);
  const inStock = product.variants.some((variant) => variant.quantityAvailable >= minimumQuantity);
  // Historic tiers below the storefront minimum are not purchasable and must
  // not reintroduce a 1–4 quantity range into the pricing table.
  const visiblePriceTiers = product.priceTiers.filter((tier) => tier.minQuantity >= minimumQuantity);
  const cardProduct: Product = {
    id: product.id,
    slug: product.slug,
    name: product.name,
    category: product.categorySlug ?? "corporate-gifts",
    description: product.description ?? "",
    price: product.basePrice,
    productCode: product.variants.find((variant) => variant.isDefault)?.sku ?? product.variants[0]?.sku ?? undefined,
    minQuantity: minimumQuantity,
    featured: true,
    image: product.images[0]?.url,
    inStock,
    priceTiers: product.priceTiers,
  };
  const related = await searchProducts({ categorySlug: product.categorySlug ?? undefined, limit: 4 });

  const seo = getProductSeoContent(product.slug);
  const clusterLinks = seo ? productClusterLinks[seo.cluster] : [];
  const hasStructuredContent = Boolean(
    product.longDescription || product.keyFeatures.length || product.specifications.length ||
    product.packageIncludes.length || product.customizationOptions.length ||
    product.brandingMethods.length || product.additionalDetails.length || product.faqs.length,
  );
  const visibleFaqs = product.faqs.length > 0 ? product.faqs : (hasStructuredContent ? [] : seo?.faqs ?? []);
  const schemaDescription = product.seoDescription || product.longDescription || product.description || `${product.name}, curated for corporate gifting by Gifta Guru.`;
  const material = product.specifications.find((item) => item.label.toLowerCase().startsWith("material"))?.value;
  const displaySpecifications = product.specifications.length > 0 ? product.specifications : [
    ...(product.variants[0]?.sku ? [{ label: "Product code", value: product.variants[0].sku }] : []),
    { label: "Minimum quantity", value: `${minimumQuantity} units` },
    { label: "Customization", value: product.isCustomizable ? "Available" : "Not available" },
  ];

  return (
    <>
      <JsonLd
        data={[
          breadcrumbSchema([
            { name: "Home", path: "/" },
            { name: "Shop", path: "/shop" },
            { name: product.name, path: `/products/${product.slug}` },
          ]),
          // Only ever the FAQs rendered visibly further down this page.
          faqPageSchema(visibleFaqs),
          productSchema({
            name: product.name,
            description: schemaDescription,
            slug: product.slug,
            images: product.images.map((image) => image.url),
            sku: product.variants[0]?.sku ?? undefined,
            price: product.basePrice,
            inStock,
            avgRating: product.avgRating || undefined,
            reviewCount: product.reviewCount,
            material,
          }),
        ]}
      />
      <ViewItemTracker
        item={{
          item_id: product.variants.find((variant) => variant.isDefault)?.sku ?? product.variants[0]?.sku ?? product.id,
          item_name: product.name,
          ...(product.categoryName ? { item_category: product.categoryName } : {}),
          ...(product.variants[0]?.name ? { item_variant: product.variants[0].name } : {}),
          price: product.basePrice,
          quantity: 1,
        }}
      />
      <Container className="product-detail-page py-8 pb-28 sm:py-12 lg:pb-20">
        <nav className="type-meta flex flex-wrap items-center gap-2" aria-label="Breadcrumb">
          <Link href="/" className="hover:text-navy-950">Home</Link>
          <span aria-hidden="true">/</span>
          <Link href="/shop" className="hover:text-navy-950">Shop</Link>
          <span aria-hidden="true">/</span>
          <span className="text-navy-950">{product.name}</span>
        </nav>

        <div className="mt-8 grid gap-10 lg:mt-12 lg:grid-cols-2 lg:gap-16">
          <ProductGallery images={product.images} name={product.name} />

          {/* Whitespace and hairlines separate the purchase sections -- the
              panel is deliberately not wrapped in one large card. */}
          <section className="site-section">
            <p className="type-eyebrow">{product.categoryName ?? "Corporate Gifts"}</p>
            <h1 className="type-h1 mt-4 font-bold">{seo?.h1 ?? product.name}</h1>

            {/* Ratings render only when real review data exists. */}
            {product.reviewCount > 0 && product.avgRating ? (
              <div className="mt-4 flex items-center gap-1.5 text-sm text-ink-700">
                <Star className="h-4 w-4 fill-gold-500 text-gold-500" aria-hidden="true" strokeWidth={1.5} />
                {product.avgRating.toFixed(1)} ({product.reviewCount}{" "}
                {product.reviewCount === 1 ? "review" : "reviews"})
              </div>
            ) : null}

            <p className="type-lead mt-5">{hasStructuredContent ? product.description : seo?.shortDescription ?? product.description}</p>

            <div className="mt-8 flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-[30px] bg-sunken px-6 py-5">
              <span className="font-display text-3xl text-navy-950">
                {formatPrice(product.basePrice)}
              </span>
              {product.compareAtPrice ? (
                <span className="text-base text-ink-500 line-through">
                  {formatPrice(product.compareAtPrice)}
                </span>
              ) : null}
              <span className="type-meta">excl. GST</span>
            </div>

            {visiblePriceTiers.length > 0 ? (
              <div className="mt-8">
                <h2 className="type-eyebrow">Volume Pricing</h2>
                <table className="mt-4 w-full text-sm">
                  <caption className="sr-only">Price per unit by order quantity</caption>
                  <thead>
                    <tr className="border-b border-line text-left">
                      <th scope="col" className="type-meta pb-2 font-normal">Quantity</th>
                      <th scope="col" className="type-meta pb-2 text-right font-normal">
                        Price per unit
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {visiblePriceTiers[0].minQuantity > minimumQuantity ? (
                      <tr className="border-b border-line">
                        <td className="py-3 text-ink-700">
                          {minimumQuantity} &ndash; {visiblePriceTiers[0].minQuantity - 1}
                        </td>
                        <td className="py-3 text-right font-semibold text-navy-950">
                          {formatPrice(product.basePrice)}
                        </td>
                      </tr>
                    ) : null}
                    {visiblePriceTiers.map((tier, index) => {
                      const next = visiblePriceTiers[index + 1];
                      return (
                        <tr key={tier.minQuantity} className="border-b border-line">
                          <td className="py-3 text-ink-700">
                            {tier.minQuantity}
                            {next ? ` – ${next.minQuantity - 1}` : "+"}
                          </td>
                          <td className="py-3 text-right font-semibold text-gold-600">
                            {formatPrice(tier.unitPrice)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <p className="type-meta mt-3">
                  Need a larger quantity?{" "}
                  <Link href="/bulk-enquiry" className="link-underline text-navy-950">
                    Request a quote
                  </Link>
                  .
                </p>
              </div>
            ) : null}

            <CampaignProductPromo />
            <div className="mt-10 border-t border-line pt-8">
              <ProductPurchasePanel product={cardProduct} />
              {/* The page is cached for every visitor, so the button reads
                  the signed-in customer's saved state after hydration. */}
              <WishlistButton
                productId={cardProduct.id}
                className="mt-6 border-t border-line pt-6"
              />
            </div>
          </section>
        </div>

        <div className="mt-16 grid gap-x-12 gap-y-8 border-t border-line pt-10 sm:grid-cols-3">
          {[
            { title: "Estimated delivery", copy: settings.shippingTimeline, Icon: Clock },
            { title: "Secure fulfilment", copy: "Server-side pricing and payment verification.", Icon: ShieldCheck },
            { title: "Bulk support", copy: "Dedicated assistance for custom quantities and packaging.", Icon: PackageCheck },
          ].map(({ title, copy, Icon }) => (
            <div key={title}>
              <Icon className="h-5 w-5 text-gold-600" strokeWidth={1.25} aria-hidden="true" />
              <h2 className="mt-3 font-display text-lg text-navy-950">{title}</h2>
              <p className="type-body mt-1.5">{copy}</p>
            </div>
          ))}
        </div>

        {hasStructuredContent ? (
          <div className="mt-16 space-y-14 border-t border-line pt-10">
            {product.longDescription ? (
              <section aria-labelledby="product-description">
                <h2 id="product-description" className="type-h2">Product description</h2>
                <p className="type-body mt-6 max-w-4xl whitespace-pre-line">{product.longDescription}</p>
              </section>
            ) : null}
            {product.keyFeatures.length > 0 ? (
              <section aria-labelledby="key-features">
                <h2 id="key-features" className="type-h2">Key features</h2>
                <ul className="mt-6 grid gap-x-10 gap-y-5 md:grid-cols-2">
                  {/* Imported features often carry a title that is only the
                      first words of the description ("Ideal for leadership,
                      board, and"). Rendered as an <h3> that produced fragment
                      headings and repeated every sentence, so those render
                      as the description alone. */}
                  {product.keyFeatures.map((feature) => featureTitleIsFragment(feature)
                    ? <li key={`${feature.title}-${feature.description}`} className="type-body border-b border-line pb-4">{feature.description}</li>
                    : <li key={`${feature.title}-${feature.description}`} className="border-b border-line pb-4"><h3 className="font-semibold text-navy-950">{feature.title}</h3><p className="type-body mt-1">{feature.description}</p></li>)}
                </ul>
              </section>
            ) : null}
            {displaySpecifications.length > 0 ? (
              <section aria-labelledby="specifications">
                <h2 id="specifications" className="type-h2">Specifications</h2>
                <dl className="mt-6 max-w-4xl border-t border-line">
                  {displaySpecifications.map((specification) => <div key={`${specification.label}-${specification.value}`} className="grid gap-1 border-b border-line py-3 sm:grid-cols-[minmax(10rem,0.7fr)_1.5fr] sm:gap-8"><dt className="font-semibold text-navy-950">{specification.label}</dt><dd className="type-body break-words">{specification.value}</dd></div>)}
                </dl>
              </section>
            ) : null}
            {product.packageIncludes.length > 0 ? (
              <section aria-labelledby="package-includes">
                <h2 id="package-includes" className="type-h2">{product.packageIncludes.length > 1 && product.name.toLowerCase().includes("hamper") ? "Hamper includes" : "Package includes"}</h2>
                <ul className="mt-6 grid gap-3 sm:grid-cols-2">{product.packageIncludes.map((item) => <li key={item} className="type-body flex gap-3"><span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-gold-600" /><span>{item}</span></li>)}</ul>
              </section>
            ) : null}
            {product.customizationOptions.length > 0 ? <section aria-labelledby="customization-options"><h2 id="customization-options" className="type-h2">Customization options</h2><ul className="mt-6 space-y-3">{product.customizationOptions.map((item) => <li key={item} className="type-body">{item}</li>)}</ul></section> : null}
            {product.brandingMethods.length > 0 ? <section aria-labelledby="branding-methods"><h2 id="branding-methods" className="type-h2">Branding methods</h2><ul className="mt-6 space-y-3">{product.brandingMethods.map((item) => <li key={item} className="type-body">{item}</li>)}</ul></section> : null}
            {product.additionalDetails.length > 0 ? <section aria-labelledby="additional-details"><h2 id="additional-details" className="type-h2">Additional product details</h2><dl className="mt-6 max-w-4xl border-t border-line">{product.additionalDetails.map((detail) => <div key={`${detail.label}-${detail.value}`} className="grid gap-1 border-b border-line py-3 sm:grid-cols-[minmax(10rem,0.7fr)_1.5fr] sm:gap-8"><dt className="font-semibold text-navy-950">{detail.label}</dt><dd className="type-body break-words">{detail.value}</dd></div>)}</dl></section> : null}
            {product.faqs.length > 0 ? <section aria-labelledby="product-faq"><h2 id="product-faq" className="type-h2">Frequently asked questions</h2><dl className="mt-8 max-w-4xl space-y-8">{product.faqs.map((faq) => <div key={faq.question}><dt className="font-display text-lg text-navy-950">{faq.question}</dt><dd className="type-body mt-2">{faq.answer}</dd></div>)}</dl></section> : null}
          </div>
        ) : (
          <section className="mt-16 border-t border-line pt-10">
            <h2 className="type-h2">Product details</h2>
            <div className="mt-8 max-w-3xl">
            <ProductDetailAccordion
              sections={[
                {
                  id: "specifications",
                  title: "Specifications",
                  content: (
                    <dl className="grid gap-x-12 sm:grid-cols-2">
                      {[
                        ...(product.variants[0]?.sku ? [["Product code", product.variants[0].sku]] : []),
                        ["Minimum quantity", `${settings.minOrderQuantity} units`],
                        ["Customization", product.isCustomizable ? "Available" : "Not available"],
                        ["Gift wrap", formatPrice(settings.giftWrapPrice)],
                        ["Logo proof", "Shared before production"],
                      ].map(([term, value]) => (
                        <div
                          key={term}
                          className="flex justify-between gap-6 border-b border-line py-2.5"
                        >
                          <dt>{term}</dt>
                          <dd className="text-right font-medium text-navy-950">{value}</dd>
                        </div>
                      ))}
                    </dl>
                  ),
                },
                {
                  id: "customization",
                  title: "What's Included & Customization",
                  content: (
                    <ul className="space-y-3">
                      <li>Company logo embossing or print where applicable</li>
                      <li>Personalization text up to {PERSONALIZATION_MAX_LENGTH} characters</li>
                      <li>Gift wrap and branded presentation boxes</li>
                      <li>Bulk quote support for high-volume orders</li>
                    </ul>
                  ),
                },
                {
                  id: "shipping",
                  title: "Shipping & Returns",
                  content: (
                    <div className="space-y-3">
                      <p>{settings.shippingTimeline}. Final shipping charges are calculated securely at checkout based on your delivery address and order size.</p>
                      <p>Customized and personalized orders are made to your specification and are not eligible for return once production has started. Contact our team before placing a bulk order if you have questions.</p>
                    </div>
                  ),
                },
              ]}
            />
            </div>
          </section>
        )}

        {/* Editorial SEO content. Present for the 24 catalog sets that have an
            entry in lib/seo/content/products.ts; a product added later simply
            renders the sections above until copy is written for it. */}
        {seo && !hasStructuredContent ? (
          <>
            <section className="mt-16 border-t border-line pt-10">
              <h2 className="type-h2">About this gift set</h2>
              <div className="mt-6 max-w-3xl">
                {seo.detailedDescription.map((paragraph) => (
                  <p key={paragraph} className="type-body mt-4">{paragraph}</p>
                ))}
              </div>

              <div className="mt-10 grid max-w-4xl gap-x-12 gap-y-10 sm:grid-cols-2">
                <div>
                  <h3 className="type-eyebrow">Key features</h3>
                  <ul className="mt-4 space-y-2">
                    {seo.keyFeatures.map((feature) => (
                      <li key={feature} className="type-body flex gap-3">
                        <span aria-hidden="true" className="mt-2 h-1 w-1 shrink-0 rounded-full bg-gold-600" />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h3 className="type-eyebrow">Who it&apos;s for</h3>
                  <ul className="mt-4 space-y-2">
                    {seo.useCases.map((useCase) => (
                      <li key={useCase} className="type-body flex gap-3">
                        <span aria-hidden="true" className="mt-2 h-1 w-1 shrink-0 rounded-full bg-gold-600" />
                        <span>{useCase}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </section>

            <section className="mt-16 border-t border-line pt-10">
              <h2 className="type-h2">Questions about this set</h2>
              <dl className="mt-8 max-w-3xl space-y-8">
                {seo.faqs.map((faq) => (
                  <div key={faq.question}>
                    <dt className="font-display text-lg text-navy-950">{faq.question}</dt>
                    <dd className="type-body mt-2">{faq.answer}</dd>
                  </div>
                ))}
              </dl>
            </section>
          </>
        ) : null}

        {/* Product -> topic links. These used to render only for products
            without database content, which in practice is none of them, so
            product pages linked to nothing but sibling products and /shop. */}
        {clusterLinks.length > 0 ? (
          <section className="mt-16 border-t border-line pt-10">
            <h2 className="type-h2">Explore related gifting</h2>
            <ul className="mt-6 flex flex-wrap gap-x-8 gap-y-3">
              {clusterLinks.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="link-underline text-navy-950">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section className="mt-16 border-t border-line pt-10">
          <h2 className="type-h2">Related products</h2>
          <div className="mt-10 grid grid-cols-2 gap-x-3 gap-y-6 sm:gap-x-8 sm:gap-y-12 lg:grid-cols-4">
            {related.filter((item) => item.slug !== product.slug).slice(0, 4).map((item) => (
              <ProductCard key={item.id} product={item} />
            ))}
          </div>
        </section>
      </Container>

      {/* Sticky mobile purchase bar. The page adds matching bottom padding so
          it never covers the last section. */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-canvas px-4 py-3 lg:hidden">
        <AddToCartButton product={cardProduct} className="btn btn-primary w-full" />
      </div>
    </>
  );
}
