import { z } from "zod";

export const POPUP_SETTINGS_KEY = "new_year_2027_popup";
export const popupSettingsSchema = z.object({
  enabled: z.boolean().default(true),
  delaySeconds: z.number().int().min(5).max(10).default(7),
  heading: z.string().trim().min(5).max(120).default("Unlock Exclusive New Year Gifting Offers!"),
  description: z.string().trim().min(10).max(400).default("Discover amazing corporate gifting deals starting at just ₹99. Share your contact details to receive our latest offers and personalized bulk gifting assistance."),
});
export type PopupSettings = z.infer<typeof popupSettingsSchema>;
export const DEFAULT_POPUP_SETTINGS = popupSettingsSchema.parse({});

export function indianMobile(value: string): string | null {
  const digits = value.replace(/[\s()+-]/g, "").replace(/^(?:0091|91)(?=\d{10}$)/, "");
  return /^[6-9]\d{9}$/.test(digits) ? `+91${digits}` : null;
}
