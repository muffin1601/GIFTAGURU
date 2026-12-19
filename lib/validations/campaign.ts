import { z } from "zod";
import { formBoolean } from "@/lib/validations/form-boolean";
import { KIT_BADGES, PRICE_BANDS, campaignMinimum, displayPrice } from "@/lib/campaign/engine";

/**
 * Admin input contracts for New Year Offers management. Every server action
 * re-validates through these; nothing from the form is trusted.
 */

const IST_OFFSET = "+05:30";

/** `<input type="datetime-local">` value, always interpreted as IST. */
export function parseIstLocal(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const date = new Date(`${value}:00${IST_OFFSET}`);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Date -> `datetime-local` value in IST, for form defaults. */
export function toIstLocalInput(date: Date | null | undefined): string {
  if (!date) return "";
  const ist = new Date(date.getTime() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 16);
}

const istDate = z
  .string()
  .trim()
  .transform((value, context) => {
    const parsed = parseIstLocal(value);
    if (!parsed) {
      context.addIssue({ code: "custom", message: "Enter a valid date and time." });
      return z.NEVER;
    }
    return parsed;
  });

const optionalIstDate = z
  .string()
  .trim()
  .optional()
  .transform((value, context) => {
    if (!value) return null;
    const parsed = parseIstLocal(value);
    if (!parsed) {
      context.addIssue({ code: "custom", message: "Enter a valid end date and time." });
      return z.NEVER;
    }
    return parsed;
  });

const optionalText = (max: number) =>
  z.string().trim().max(max).optional().transform((value) => (value ? value : null));

/** Money field where blank means "none" (null), never zero. */
const optionalMoney = z
  .string()
  .trim()
  .optional()
  .transform((value, context) => {
    if (!value) return null;
    const amount = Number(value);
    if (!Number.isFinite(amount) || amount < 0 || amount > 1_000_000) {
      context.addIssue({ code: "custom", message: "Enter a valid amount." });
      return z.NEVER;
    }
    return Math.round(amount * 100) / 100;
  });

export const campaignSettingsSchema = z
  .object({
    id: z.string().uuid(),
    name: z.string().trim().min(3).max(120),
    status: z.enum(["draft", "published", "archived"]),
    cycleHours: z.coerce.number().refine((hours) => hours === 24 || hours === 48, "Offer cycles are 24 or 48 hours."),
    isRecurring: formBoolean,
    startsAt: istDate,
    endsAt: optionalIstDate,
    heroTitle: optionalText(120),
    heroSubtitle: optionalText(300),
    heroImageUrl: optionalText(500),
    announcementText: optionalText(160),
    showAnnouncement: formBoolean,
    showNavLink: formBoolean,
    showHomeBanner: formBoolean,
    showProductPromo: formBoolean,
  })
  .refine((value) => !value.endsAt || value.endsAt > value.startsAt, { message: "The final end date must be after the start date.", path: ["endsAt"] })
  .refine((value) => !value.heroImageUrl || value.heroImageUrl.startsWith("/") || value.heroImageUrl.startsWith("https://"), {
    message: "Banner image must be a site path starting with / or an https:// URL.",
    path: ["heroImageUrl"],
  });

export const kitItemSchema = z.object({
  productId: z.string().uuid().nullable().optional(),
  label: z.string().trim().min(2, "Each item needs a description.").max(160),
  quantity: z.coerce.number().int().min(1).max(100),
});

const kitItemsJson = z.string().transform((value, context) => {
  try {
    const parsed = z.array(kitItemSchema).max(20).safeParse(JSON.parse(value || "[]"));
    if (!parsed.success) {
      context.addIssue({ code: "custom", message: parsed.error.issues[0]?.message ?? "Check the kit contents." });
      return z.NEVER;
    }
    return parsed.data;
  } catch {
    context.addIssue({ code: "custom", message: "Kit contents could not be read." });
    return z.NEVER;
  }
});

const imageList = z
  .string()
  .optional()
  .transform((value) => (value ?? "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean))
  .refine((urls) => urls.length <= 12, "Use at most 12 images.")
  .refine((urls) => urls.every((url) => url.startsWith("/") || url.startsWith("https://")), "Image paths must start with / or https://.");

const csvOf = <T extends string>(allowed: readonly T[]) =>
  z
    .array(z.string())
    .optional()
    .transform((values) => [...new Set((values ?? []).filter((value): value is T => (allowed as readonly string[]).includes(value)))]);

export const OCCASIONS = ["employees", "clients", "partners", "events", "students", "promotions", "leadership"] as const;

export const kitFormSchema = z
  .object({
    id: z.string().uuid(),
    name: z.string().trim().min(3).max(120),
    description: optionalText(600),
    priceBand: z.coerce.number().refine((band) => (PRICE_BANDS as readonly number[]).includes(band), "Choose ₹89, ₹99, ₹149, ₹199 or ₹349."),
    offerPrice: z.coerce.number().positive("Offer price must be above zero.").max(100_000),
    originalPrice: optionalMoney,
    brandingCharge: optionalMoney,
    minOrderQuantity: z.coerce.number().int().min(1).max(10_000),
    stock: z.coerce.number().int().min(0).max(1_000_000),
    status: z.enum(["draft", "published", "archived"]),
    isFeatured: formBoolean,
    sortOrder: z.coerce.number().int().min(0).max(10_000).default(0),
    badges: csvOf(KIT_BADGES),
    occasions: csvOf(OCCASIONS),
    adminNotes: optionalText(2000),
    images: imageList,
    items: kitItemsJson,
  })
  .refine((kit) => kit.offerPrice === displayPrice(kit.priceBand), {
    message: "Selling price must be the tier price plus ₹50 (e.g. ₹149 for the ₹99 tier).",
    path: ["offerPrice"],
  })
  .refine((kit) => kit.minOrderQuantity === campaignMinimum(kit.priceBand), { message: "MOQ must be 20 for 89 or 99, and 10 for 149 or 199.", path: ["minOrderQuantity"] })
  .refine((kit) => kit.originalPrice === null || kit.originalPrice > kit.offerPrice, {
    message: "The original price must be higher than the selling price, or left blank.",
    path: ["originalPrice"],
  });

export type KitFormInput = z.infer<typeof kitFormSchema>;

/** Rules a kit must pass before it can be published. Returns problems, if any. */
export function publishProblems(kit: Pick<KitFormInput, "items" | "images" | "offerPrice">): string[] {
  const problems: string[] = [];
  if (kit.items.length === 0) problems.push("add at least one item to the kit contents");
  if (kit.images.length === 0) problems.push("add at least one image");
  if (!(kit.offerPrice > 0)) problems.push("set an offer price");
  return problems;
}

export const newKitSchema = z.object({
  campaignId: z.string().uuid(),
  name: z.string().trim().min(3).max(120),
  priceBand: z.coerce.number().refine((band) => (PRICE_BANDS as readonly number[]).includes(band), "Choose ₹89, ₹99, ₹149, ₹199 or ₹349."),
});

export const planSchema = z.object({
  campaignId: z.string().uuid(),
  label: z.string().trim().min(2).max(80),
  headline: optionalText(160),
});

export const planKitsSchema = z.object({
  planId: z.string().uuid(),
  entries: z.array(z.object({ kitId: z.string().uuid(), offerPrice: z.number().positive().max(100_000).nullable() })).max(100),
});
