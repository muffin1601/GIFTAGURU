import { NextResponse } from "next/server";
import { z } from "zod";
import { CAMPAIGN_EVENTS, recordCampaignEvents } from "@/lib/campaign/service";
import { clientKey, consume } from "@/lib/rate-limit";

/**
 * First-party campaign analytics sink (sendBeacon target).
 *
 * Accepts only an allow-listed event name, an optional kit id and a numeric
 * value, plus a random visitor id minted in the browser. No contact details,
 * free text or IP address are stored. Always answers 204 so a blocked or
 * malformed beacon never surfaces as an error in the visitor's console.
 */
const schema = z.object({
  slug: z.string().trim().regex(/^[a-z0-9-]{2,80}$/),
  visitor: z.string().trim().regex(/^[a-zA-Z0-9-]{8,64}$/).nullable().optional(),
  events: z
    .array(
      z.object({
        event: z.enum(CAMPAIGN_EVENTS),
        kitId: z.string().uuid().nullable().optional(),
        value: z.number().finite().min(0).max(100_000_000).nullable().optional(),
      }),
    )
    .min(1)
    .max(25),
});

export async function POST(request: Request) {
  const limit = consume(await clientKey("campaign-events"), 120, 60_000);
  if (!limit.ok) return new NextResponse(null, { status: 204 });

  let payload: unknown;
  try {
    payload = JSON.parse(await request.text());
  } catch {
    return new NextResponse(null, { status: 204 });
  }
  const parsed = schema.safeParse(payload);
  if (!parsed.success) return new NextResponse(null, { status: 204 });

  await recordCampaignEvents(parsed.data.slug, parsed.data.events, parsed.data.visitor ?? null);
  return new NextResponse(null, { status: 204 });
}
