"use server";

import { popupSettingsSchema, POPUP_SETTINGS_KEY } from "@/lib/campaign/popup";
import { randomUUID } from "node:crypto";
import { revalidatePath, revalidateTag } from "next/cache";
import { Prisma } from "@prisma/client";
import { PermissionError, requirePermission } from "@/lib/auth/admin";
import { logAdminAction } from "@/lib/audit";
import { isSupabaseAdminConfigured } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { createAdminClient } from "@/lib/supabase/admin";
import { CAMPAIGN_CACHE_TAG } from "@/lib/campaign/service";
import { campaignMinimum, displayPrice, PROMO_KIT_TAG } from "@/lib/campaign/engine";
import { slugify } from "@/lib/utils";
import {
  campaignSettingsSchema,
  kitFormSchema,
  newKitSchema,
  planKitsSchema,
  planSchema,
  publishProblems,
} from "@/lib/validations/campaign";

/**
 * New Year Offers management. Every action:
 *  - requires the `campaigns.manage` capability (server-side, not just hidden UI),
 *  - re-validates its input,
 *  - writes an audit entry,
 *  - drops the campaign cache immediately so the storefront, cart and
 *    promotions reflect the change on the next request (no redeploy).
 */

type State = { error?: string; success?: string };

const UPLOAD_BUCKET = "product-images";
const UPLOAD_PREFIX = "campaign-images/";
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
const ALLOWED_UPLOAD_TYPES = ["image/png", "image/jpeg", "image/jpg", "image/webp"];

async function guard() {
  try {
    return { admin: await requirePermission("campaigns.manage") };
  } catch (error) {
    if (error instanceof PermissionError) return { error: error.message };
    throw error;
  }
}

function invalidate(kitSlug?: string) {
  // { expire: 0 }: the next request must not be served the old offer.
  revalidateTag(CAMPAIGN_CACHE_TAG, { expire: 0 });
  revalidatePath("/admin/campaigns", "layout");
  revalidatePath("/new-year-2027");
  revalidatePath("/", "layout");
  if (kitSlug) revalidatePath(`/products/${kitSlug}`);
}

async function uploadImage(file: FormDataEntryValue | null): Promise<{ url?: string; error?: string }> {
  if (!(file instanceof File) || file.size === 0) return {};
  if (!ALLOWED_UPLOAD_TYPES.includes(file.type)) return { error: "Upload a PNG, JPG or WEBP image." };
  if (file.size > MAX_UPLOAD_BYTES) return { error: "Images must be 4MB or smaller. Export as WEBP or JPG to reduce the size." };
  if (!isSupabaseAdminConfigured()) return { error: "Image storage is not configured on this environment." };
  const supabase = createAdminClient();
  const extension = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
  const path = `${UPLOAD_PREFIX}${randomUUID()}.${extension}`;
  const { error } = await supabase.storage.from(UPLOAD_BUCKET).upload(path, file, { contentType: file.type, upsert: false });
  if (error) return { error: `Upload failed: ${error.message}` };
  return { url: supabase.storage.from(UPLOAD_BUCKET).getPublicUrl(path).data.publicUrl };
}

/* ------------------------------------------------------------------ */
/* Campaign settings                                                   */
/* ------------------------------------------------------------------ */

export async function updateCampaignAction(_state: State, formData: FormData): Promise<State> {
  const auth = await guard();
  if (!auth.admin) return { error: auth.error };

  const upload = await uploadImage(formData.get("heroImage"));
  if (upload.error) return { error: upload.error };

  const parsed = campaignSettingsSchema.safeParse({
    ...Object.fromEntries(formData),
    heroImageUrl: upload.url ?? formData.get("heroImageUrl") ?? "",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the campaign settings." };
  const input = parsed.data;

  const before = await prisma.promoCampaign.findUnique({ where: { id: input.id } });
  if (!before) return { error: "Campaign not found." };

  if (input.status === "published") {
    const sellable = await prisma.promoKit.count({
      where: { campaignId: input.id, status: "published", product: { variants: { some: { inventory: { quantityAvailable: { gt: 0 } } } } } },
    });
    if (sellable === 0) return { error: "Publish at least one kit with stock before publishing the campaign." };
  }

  const after = await prisma.promoCampaign.update({
    where: { id: input.id },
    data: {
      name: input.name,
      status: input.status,
      cycleHours: input.cycleHours,
      isRecurring: input.isRecurring,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      heroTitle: input.heroTitle,
      heroSubtitle: input.heroSubtitle,
      heroImageUrl: input.heroImageUrl,
      announcementText: input.announcementText,
      showAnnouncement: input.showAnnouncement,
      showNavLink: input.showNavLink,
      showHomeBanner: input.showHomeBanner,
      showProductPromo: input.showProductPromo,
    },
  });

  // A running cycle keeps the window customers were shown. If the final end
  // date moved earlier than the running cycle's end, clip it so no cycle runs
  // past the campaign.
  if (input.endsAt) {
    await prisma.promoCycle.updateMany({
      where: { campaignId: input.id, endsAt: { gt: input.endsAt }, startsAt: { lt: input.endsAt } },
      data: { endsAt: input.endsAt },
    });
  }

  await logAdminAction(auth.admin, { action: "campaign.update", entityType: "promo_campaign", entityId: input.id, before, after });
  invalidate();
  return { success: "Campaign saved. Changes are live." };
}

/**
 * Ends the running cycle now. The next storefront request activates the
 * following cycle (or, if nothing follows, the campaign shows as ended).
 */
export async function endCurrentCycleAction(_state: State, formData: FormData): Promise<State> {
  const auth = await guard();
  if (!auth.admin) return { error: auth.error };
  const campaignId = String(formData.get("campaignId") ?? "");
  const now = new Date();
  const current = await prisma.promoCycle.findFirst({
    where: { campaignId, startsAt: { lte: now }, endsAt: { gt: now } },
    orderBy: { sequence: "desc" },
  });
  if (!current) return { error: "No cycle is running right now." };
  await prisma.promoCycle.update({ where: { id: current.id }, data: { endsAt: now } });
  await logAdminAction(auth.admin, { action: "campaign.cycle_ended_early", entityType: "promo_cycle", entityId: current.id, before: current, after: { endsAt: now } });
  invalidate();
  return { success: `Cycle ${current.sequence} ended. The next cycle starts on the next page view.` };
}

/* ------------------------------------------------------------------ */
/* Kits                                                                */
/* ------------------------------------------------------------------ */

export async function createKitAction(_state: State, formData: FormData): Promise<State> {
  const auth = await guard();
  if (!auth.admin) return { error: auth.error };
  const parsed = newKitSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the new kit." };
  const { campaignId, name, priceBand } = parsed.data;

  const campaign = await prisma.promoCampaign.findUnique({ where: { id: campaignId }, select: { slug: true } });
  if (!campaign) return { error: "Campaign not found." };
  const category = await prisma.category.findUnique({ where: { slug: "office-stationery" }, select: { id: true } });

  const baseSlug = `${campaign.slug}-${slugify(name)}`.slice(0, 90);
  const taken = new Set((await prisma.product.findMany({ where: { slug: { startsWith: baseSlug } }, select: { slug: true } })).map((row) => row.slug));
  let slug = baseSlug;
  for (let index = 2; taken.has(slug); index += 1) slug = `${baseSlug}-${index}`;

  const kit = await prisma.$transaction(async (tx) => {
    const product = await tx.product.create({
      data: {
        slug,
        name,
        categoryId: category?.id ?? null,
        basePrice: displayPrice(priceBand),
        isCustomizable: true,
        minOrderQuantity: campaignMinimum(priceBand),
        occasionTags: [PROMO_KIT_TAG, campaign.slug],
        status: "draft",
      },
    });
    const variant = await tx.productVariant.create({
      data: { productId: product.id, name: "Standard", sku: `GG-PROMO-${randomUUID().slice(0, 8).toUpperCase()}`, isDefault: true },
    });
    await tx.inventory.create({ data: { variantId: variant.id, quantityAvailable: 0, quantityReserved: 0 } });
    const count = await tx.promoKit.count({ where: { campaignId } });
    return tx.promoKit.create({
      data: { campaignId, productId: product.id, priceBand, offerPrice: displayPrice(priceBand), status: "draft", sortOrder: count + 1 },
    });
  });

  await logAdminAction(auth.admin, { action: "campaign.kit_create", entityType: "promo_kit", entityId: kit.id, after: { name, priceBand, slug } });
  invalidate();
  return { success: `Draft kit "${name}" created. Open it to add contents, images, prices and stock.` };
}

export async function updateKitAction(_state: State, formData: FormData): Promise<State> {
  const auth = await guard();
  if (!auth.admin) return { error: auth.error };

  const uploads: string[] = [];
  for (const file of formData.getAll("newImages")) {
    const upload = await uploadImage(file);
    if (upload.error) return { error: upload.error };
    if (upload.url) uploads.push(upload.url);
  }

  const raw = Object.fromEntries(formData);
  const parsed = kitFormSchema.safeParse({
    ...raw,
    badges: formData.getAll("badges").map(String),
    occasions: formData.getAll("occasions").map(String),
    images: [String(raw.images ?? ""), ...uploads].filter(Boolean).join("\n"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the kit details." };
  const input = parsed.data;

  if (input.status === "published") {
    const problems = publishProblems(input);
    if (problems.length > 0) return { error: `Before publishing: ${problems.join(", ")}.` };
  }

  const before = await prisma.promoKit.findUnique({
    where: { id: input.id },
    include: { items: true, product: { include: { images: true, variants: { include: { inventory: true }, orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }], take: 1 } } } },
  });
  if (!before) return { error: "Kit not found." };
  const variant = before.product.variants[0];
  if (!variant) return { error: "This kit's product has no variant. Recreate the kit." };

  const linkedIds = input.items.map((item) => item.productId).filter((id): id is string => Boolean(id));
  if (linkedIds.length > 0) {
    const found = await prisma.product.count({ where: { id: { in: linkedIds } } });
    if (found !== new Set(linkedIds).size) return { error: "One of the linked catalogue products no longer exists." };
  }

  const reserved = variant.inventory?.quantityReserved ?? 0;
  if (input.stock < reserved) return { error: `Stock cannot go below ${reserved}: that many kits are reserved by unpaid orders.` };

  await prisma.$transaction(async (tx) => {
    await tx.promoKit.update({
      where: { id: input.id },
      data: {
        priceBand: input.priceBand,
        offerPrice: input.offerPrice,
        originalPrice: input.originalPrice,
        brandingCharge: input.brandingCharge,
        status: input.status,
        isFeatured: input.isFeatured,
        sortOrder: input.sortOrder,
        badges: input.badges,
        occasions: input.occasions,
        adminNotes: input.adminNotes,
      },
    });
    // The kit's product row is what cart, checkout and orders read. Keep it in
    // step so admin order screens and emails show the same figures.
    await tx.product.update({
      where: { id: before.productId },
      data: {
        name: input.name,
        description: input.description,
        basePrice: input.offerPrice,
        compareAtPrice: input.originalPrice,
        minOrderQuantity: input.minOrderQuantity,
        isCustomizable: input.brandingCharge !== null || before.product.isCustomizable,
        status: input.status === "published" ? "active" : input.status === "archived" ? "archived" : "draft",
      },
    });
    await tx.inventory.upsert({
      where: { variantId: variant.id },
      create: { variantId: variant.id, quantityAvailable: input.stock, quantityReserved: 0 },
      update: { quantityAvailable: input.stock },
    });
    await tx.promoKitItem.deleteMany({ where: { kitId: input.id } });
    if (input.items.length > 0) {
      await tx.promoKitItem.createMany({
        data: input.items.map((item, index) => ({ kitId: input.id, productId: item.productId ?? null, label: item.label, quantity: item.quantity, sortOrder: index })),
      });
    }
    const currentUrls = before.product.images.sort((a, b) => a.sortOrder - b.sortOrder).map((image) => image.url);
    if (currentUrls.join("\n") !== input.images.join("\n")) {
      await tx.productImage.deleteMany({ where: { productId: before.productId } });
      await tx.productImage.createMany({
        data: input.images.map((url, index) => ({ productId: before.productId, variantId: variant.id, url, altText: `${input.name} – image ${index + 1}`, sortOrder: index })),
      });
    }
  });

  await logAdminAction(auth.admin, {
    action: "campaign.kit_update",
    entityType: "promo_kit",
    entityId: input.id,
    before: { ...before, product: { name: before.product.name, status: before.product.status }, stock: variant.inventory?.quantityAvailable ?? 0 },
    after: { ...input, items: input.items, images: input.images },
  });
  invalidate(before.product.slug);
  return { success: input.status === "published" ? "Kit saved and published." : "Kit saved." };
}

/* ------------------------------------------------------------------ */
/* Cycle plans (optional rotation)                                     */
/* ------------------------------------------------------------------ */

export async function createPlanAction(_state: State, formData: FormData): Promise<State> {
  const auth = await guard();
  if (!auth.admin) return { error: auth.error };
  const parsed = planSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the plan." };
  const last = await prisma.promoCyclePlan.findFirst({ where: { campaignId: parsed.data.campaignId }, orderBy: { position: "desc" } });
  const plan = await prisma.promoCyclePlan.create({
    data: { campaignId: parsed.data.campaignId, label: parsed.data.label, headline: parsed.data.headline, position: (last?.position ?? 0) + 1 },
  });
  await logAdminAction(auth.admin, { action: "campaign.plan_create", entityType: "promo_cycle_plan", entityId: plan.id, after: plan });
  invalidate();
  return { success: "Plan added. Choose its kits below. Rotation applies from the next cycle." };
}

export async function deletePlanAction(_state: State, formData: FormData): Promise<State> {
  const auth = await guard();
  if (!auth.admin) return { error: auth.error };
  const id = String(formData.get("planId") ?? "");
  const plan = await prisma.promoCyclePlan.findUnique({ where: { id }, include: { kits: true } });
  if (!plan) return { error: "Plan not found." };
  // Running cycles keep their row; plan_id is SET NULL, so a cycle whose plan
  // is deleted falls back to "all published kits" rather than going empty.
  await prisma.promoCyclePlan.delete({ where: { id } });
  await logAdminAction(auth.admin, { action: "campaign.plan_delete", entityType: "promo_cycle_plan", entityId: id, before: plan });
  invalidate();
  return { success: "Plan removed." };
}

export async function updatePlanKitsAction(_state: State, formData: FormData): Promise<State> {
  const auth = await guard();
  if (!auth.admin) return { error: auth.error };
  const planId = String(formData.get("planId") ?? "");
  const kitIds = formData.getAll("kitIds").map(String);
  const entries = kitIds.map((kitId) => {
    const price = String(formData.get(`price:${kitId}`) ?? "").trim();
    return { kitId, offerPrice: price ? Number(price) : null };
  });
  const parsed = planKitsSchema.safeParse({ planId, entries });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the plan prices." };

  const kits = await prisma.promoKit.findMany({ where: { id: { in: kitIds } }, select: { id: true, priceBand: true, originalPrice: true } });
  for (const entry of parsed.data.entries) {
    const kit = kits.find((candidate) => candidate.id === entry.kitId);
    if (!kit) return { error: "A selected kit no longer exists." };
    if (entry.offerPrice !== null && entry.offerPrice !== displayPrice(kit.priceBand)) return { error: `A plan price must equal the kit's ₹${displayPrice(kit.priceBand)} selling price.` };
  }

  const before = await prisma.promoCyclePlanKit.findMany({ where: { planId } });
  await prisma.$transaction([
    prisma.promoCyclePlanKit.deleteMany({ where: { planId } }),
    prisma.promoCyclePlanKit.createMany({
      data: parsed.data.entries.map((entry) => ({ planId, kitId: entry.kitId, offerPrice: entry.offerPrice === null ? null : new Prisma.Decimal(entry.offerPrice) })),
    }),
  ]);
  await logAdminAction(auth.admin, { action: "campaign.plan_kits_update", entityType: "promo_cycle_plan", entityId: planId, before, after: parsed.data.entries });
  invalidate();
  return { success: "Plan kits saved." };
}

export async function updatePopupAction(_state: State, formData: FormData): Promise<State> {
  const auth = await guard();
  if (!auth.admin) return { error: auth.error };
  const parsed = popupSettingsSchema.safeParse({ enabled: formData.get("enabled") === "on", delaySeconds: Number(formData.get("delaySeconds")), heading: formData.get("heading"), description: formData.get("description") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check popup settings." };
  const before = await prisma.storeSetting.findUnique({ where: { key: POPUP_SETTINGS_KEY } });
  const after = await prisma.storeSetting.upsert({ where: { key: POPUP_SETTINGS_KEY }, create: { key: POPUP_SETTINGS_KEY, value: parsed.data }, update: { value: parsed.data } });
  await logAdminAction(auth.admin, { action: "campaign.popup_update", entityType: "store_setting", entityId: after.key, before, after });
  invalidate();
  return { success: "Popup settings saved." };
}
