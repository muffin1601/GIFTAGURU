import "server-only";
import { prisma } from "@/lib/prisma";
import { isDatabaseConfigured } from "@/lib/env";
import { DEFAULT_POPUP_SETTINGS, POPUP_SETTINGS_KEY, popupSettingsSchema } from "./popup";

export async function getPopupSettings() {
  if (!isDatabaseConfigured()) return DEFAULT_POPUP_SETTINGS;
  try {
    const row = await prisma.storeSetting.findUnique({ where: { key: POPUP_SETTINGS_KEY } });
    const value = typeof row?.value === "string" ? JSON.parse(row.value) : row?.value ?? {};
    const parsed = popupSettingsSchema.safeParse(value);
    return parsed.success ? parsed.data : DEFAULT_POPUP_SETTINGS;
  } catch { return DEFAULT_POPUP_SETTINGS; }
}
