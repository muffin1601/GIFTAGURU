import { readdir } from "node:fs/promises";
import path from "node:path";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import ActionForm, { AdminInput, AdminSelect, AdminTextarea } from "@/components/admin/ActionForm";
import KitItemsEditor from "@/components/admin/campaign/KitItemsEditor";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth/admin";
import { BADGE_LABELS, KIT_BADGES, displayPrice, formatInr } from "@/lib/campaign/engine";
import { OCCASIONS } from "@/lib/validations/campaign";
import { updateKitAction } from "@/lib/actions/campaign-admin";

export const metadata = { title: "Edit kit | New Year Gifts" };

const label = "space-y-1 text-sm font-medium text-navy-950";
const hint = "block text-xs font-normal text-ink-600";

/** Bundled 2027 campaign photography an admin can pick from without uploading. */
async function campaignLibrary(): Promise<string[]> {
  const root = path.join(process.cwd(), "public", "products", "calendars-2027");
  const found: string[] = [];
  async function walk(dir: string, prefix: string) {
    for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
      if (entry.isDirectory()) await walk(path.join(dir, entry.name), `${prefix}/${entry.name}`);
      else if (/\.(webp|jpe?g|png)$/i.test(entry.name)) found.push(`${prefix}/${entry.name}`);
    }
  }
  await walk(root, "/products/calendars-2027");
  return found.sort();
}

export default async function EditKitPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission("campaigns.manage");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const [kit, catalogue, library] = await Promise.all([
    prisma.promoKit.findUnique({
      where: { id },
      include: {
        campaign: { select: { slug: true, name: true } },
        items: { orderBy: { sortOrder: "asc" } },
        product: {
          include: {
            images: { orderBy: { sortOrder: "asc" } },
            variants: { orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }], take: 1, include: { inventory: true } },
          },
        },
      },
    }),
    prisma.product.findMany({
      where: { status: { in: ["active", "draft"] }, promoKit: null },
      orderBy: { name: "asc" },
      select: { id: true, name: true, status: true },
    }),
    campaignLibrary(),
  ]);
  if (!kit) notFound();

  const inventory = kit.product.variants[0]?.inventory;
  const images = kit.product.images.map((image) => image.url);

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/campaigns" className="text-sm underline">← New Year Gifts</Link>
        <h1 className="mt-2 font-display text-4xl text-navy-950">{kit.product.name}</h1>
        <p className="mt-1 text-sm text-ink-600">
          ₹{displayPrice(kit.priceBand)} kit · <span className={`badge ${kit.status === "published" ? "badge-positive" : "badge-attention"}`}>{kit.status}</span> ·{" "}
          <Link href={`/${kit.campaign.slug}?preview=1&kit=${kit.product.slug}`} target="_blank" className="underline">Preview</Link>
        </p>
      </div>

      {kit.adminNotes ? <div className="panel border-l-4 border-l-gold-500 p-4 text-sm text-ink-800">{kit.adminNotes}</div> : null}

      <ActionForm action={updateKitAction} submitLabel="Save kit" className="space-y-6">
        <input type="hidden" name="id" value={kit.id} />

        <section className="panel grid gap-4 p-5 md:grid-cols-2">
          <h2 className="font-display text-xl text-navy-950 md:col-span-2">Details</h2>
          <label className={label}>Kit name<AdminInput name="name" required minLength={3} maxLength={120} defaultValue={kit.product.name} /></label>
          <label className={label}>
            Status
            <AdminSelect name="status" defaultValue={kit.status} options={["draft", "published", "archived"]} labels={{ draft: "Draft (hidden)", published: "Published", archived: "Archived" }} />
            <span className={hint}>Publishing needs contents and at least one image. Archived kits keep their order history.</span>
          </label>
          <label className={`${label} md:col-span-2`}>Description<AdminTextarea name="description" rows={2} maxLength={600} defaultValue={kit.product.description ?? ""} /></label>
          <div className="md:col-span-2">
            <KitItemsEditor initial={kit.items.map((item) => ({ productId: item.productId, label: item.label, quantity: item.quantity }))} catalogue={catalogue} />
          </div>
        </section>

        <section className="panel grid gap-4 p-5 md:grid-cols-3">
          <h2 className="font-display text-xl text-navy-950 md:col-span-3">Pricing, quantity and stock</h2>
          <label className={label}>Price band<AdminSelect name="priceBand" defaultValue={String(kit.priceBand)} options={["89", "99", "149", "199", "349"]} labels={{ "89": "₹89 kits", "99": "₹99 kits", "149": "₹149 kits", "199": "₹199 kits", "349": "₹349 kits" }} /></label>
          <label className={label}>Selling price (₹, ex-GST)<AdminInput name="offerPrice" type="number" step="0.01" min={1} required defaultValue={String(Number(kit.offerPrice))} /><span className={hint}>Must equal the tier price + ₹50 (₹139 for the ₹89 tier, ₹149 for ₹99, ₹199 for ₹149, ₹249 for ₹199, ₹399 for ₹349). MOQ: 20 for ₹89 and ₹99; 10 for ₹149, ₹199 and ₹349.</span></label>
          <label className={label}>
            Verified original price (₹)
            <AdminInput name="originalPrice" type="number" step="0.01" min={1} defaultValue={kit.originalPrice ? String(Number(kit.originalPrice)) : ""} />
            <span className={hint}>Only a price this kit has genuinely sold at. Leave blank and no discount or saving is shown.</span>
          </label>
          <label className={label}>
            Logo branding charge per kit (₹)
            <AdminInput name="brandingCharge" type="number" step="0.01" min={0} defaultValue={kit.brandingCharge !== null ? String(Number(kit.brandingCharge)) : ""} />
            <span className={hint}>Blank = branding by enquiry only. Set it to sell branding online.</span>
          </label>
          <label className={label}>Minimum order (kits)<AdminInput name="minOrderQuantity" type="number" min={1} required defaultValue={String(kit.product.minOrderQuantity)} /></label>
          <label className={label}>
            Stock available
            <AdminInput name="stock" type="number" min={inventory?.quantityReserved ?? 0} required defaultValue={String(inventory?.quantityAvailable ?? 0)} />
            <span className={hint}>{inventory?.quantityReserved ?? 0} reserved by unpaid orders.</span>
          </label>
        </section>

        <section className="panel grid gap-4 p-5 md:grid-cols-2">
          <h2 className="font-display text-xl text-navy-950 md:col-span-2">Images</h2>
          <div className="flex flex-wrap gap-2 md:col-span-2">
            {images.map((url) => (
              <span key={url} className="relative size-24 overflow-hidden rounded border border-line bg-white">
                <Image src={url} alt="" fill sizes="6rem" className="object-contain" />
              </span>
            ))}
          </div>
          <label className={label}>
            Image paths, one per line (first is the main image)
            <AdminTextarea name="images" rows={5} defaultValue={images.join("\n")} />
          </label>
          <label className={label}>
            Upload images
            <input type="file" name="newImages" multiple accept=".png,.jpg,.jpeg,.webp" className="field-input text-sm" />
            <span className={hint}>Added after the paths above. PNG, JPG or WEBP up to 4MB each.</span>
          </label>
          <details className="text-sm md:col-span-2">
            <summary className="cursor-pointer font-medium text-navy-950">Campaign image library ({library.length}): copy a path into the list above</summary>
            <ul className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {library.map((url) => (
                <li key={url} className="flex items-center gap-2">
                  <span className="relative size-12 shrink-0 overflow-hidden rounded bg-white"><Image src={url} alt="" fill sizes="3rem" className="object-contain" /></span>
                  <code className="break-all text-xs">{url}</code>
                </li>
              ))}
            </ul>
          </details>
        </section>

        <section className="panel grid gap-4 p-5 md:grid-cols-2">
          <h2 className="font-display text-xl text-navy-950 md:col-span-2">Merchandising</h2>
          <fieldset>
            <legend className="text-sm font-medium text-navy-950">Badges</legend>
            <p className={hint}>Only use a badge that is true (Best Seller only with real sales).</p>
            <div className="mt-2 grid gap-1.5">
              {KIT_BADGES.map((badge) => (
                <label key={badge} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="badges" value={badge} defaultChecked={kit.badges.includes(badge)} className="size-4 accent-navy-950" />
                  {BADGE_LABELS[badge]}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="text-sm font-medium text-navy-950">Suitable for</legend>
            <p className={hint}>Drives the Employee and Client sections and the comparison table.</p>
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              {OCCASIONS.map((occasion) => (
                <label key={occasion} className="flex items-center gap-2 text-sm capitalize">
                  <input type="checkbox" name="occasions" value={occasion} defaultChecked={kit.occasions.includes(occasion)} className="size-4 accent-navy-950" />
                  {occasion}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="flex items-center gap-2 text-sm font-medium text-navy-950">
            <input type="checkbox" name="isFeatured" value="true" defaultChecked={kit.isFeatured} className="size-4 accent-navy-950" />
            Feature in Featured New Year Deals
          </label>
          <label className={label}>Display order<AdminInput name="sortOrder" type="number" min={0} defaultValue={String(kit.sortOrder)} /><span className={hint}>Lower numbers show first.</span></label>
          <label className={`${label} md:col-span-2`}>Internal notes (not shown to customers)<AdminTextarea name="adminNotes" rows={2} maxLength={2000} defaultValue={kit.adminNotes ?? ""} /></label>
        </section>

        <p className="text-sm text-ink-600">
          Current selling price {formatInr(Number(kit.offerPrice))} + GST. Changes apply on the next page view; carts are repriced before checkout.
        </p>
      </ActionForm>
    </div>
  );
}
