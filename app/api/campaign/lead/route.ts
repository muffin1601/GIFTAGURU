import { NextResponse } from "next/server";
import { z } from "zod";
import { POST as captureLead } from "@/app/api/leads/route";
import { indianMobile } from "@/lib/campaign/popup";
import { clientKey, consume, tooManyRequests } from "@/lib/rate-limit";

const popupLead = z.object({
  name: z.string().trim().max(120).default(""),
  company: z.string().trim().max(160).default(""),
  phone: z.string().max(30).transform(indianMobile).refine((phone) => phone !== null, "Enter a valid Indian mobile number."),
  email: z.string().trim().toLowerCase().max(254).email("Enter a valid email address."),
  website: z.string().max(0).default(""),
  marketingConsent: z.boolean().default(false),
  landingUrl: z.string().url().max(500),
  utm: z.record(z.string().regex(/^utm_(source|medium|campaign|content|term)$/), z.string().max(200)).optional(),
});

export async function POST(request: Request) {
  const limit = consume(await clientKey("campaign-popup"), 5, 60_000);
  if (!limit.ok) return tooManyRequests("Please wait before submitting again.", limit.retryAfter);
  const payload = await request.json().catch(() => null);
  const parsed = popupLead.safeParse(payload);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Please check the form." }, { status: 400 });
  const input = parsed.data;
  try {
    return await captureLead(new Request(request.url, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({
        type: "general", source: "Giftaguru New Year 2027 Offer Page",
        name: input.name || "Guest (name not provided)", company: input.company,
        phone: input.phone, email: input.email, website: input.website,
        message: "Please help me explore New Year 2027 gifting offers.",
        campaign: { slug: "new-year-2027", name: "New Year 2027 Mega Gifting Sale", landingUrl: input.landingUrl, utm: input.utm, marketingConsent: input.marketingConsent, popup: true },
      }),
    }));
  } catch {
    return NextResponse.json({ error: "We could not save your details. Please try again shortly." }, { status: 503 });
  }
}
