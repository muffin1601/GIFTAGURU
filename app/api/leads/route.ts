import { NextResponse } from "next/server";
import { isDatabaseConfigured } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { leadSchema } from "@/lib/validations/lead";
import { sendLeadEmails } from "@/lib/email/service";
import { pushLeadToCrm } from "@/lib/crm";
import { clientKey, consume, tooManyRequests } from "@/lib/rate-limit";
import { campaignBand, campaignMinimum, displayPrice, kitUnitPrice } from "@/lib/campaign/engine";

export async function POST(request: Request) {
  // Replaces a hand-rolled Map that was never pruned (one retained entry per
  // client IP, for the life of the process) and that only recorded an attempt
  // AFTER validation passed -- so malformed submissions were unthrottled and a
  // scripted flood of invalid payloads cost nothing. The counter is consumed
  // up front now, before any parsing or database work.
  const limit = consume(await clientKey("leads"), 5, 60_000);
  if (!limit.ok) {
    return tooManyRequests("Please wait a few seconds before submitting again.", limit.retryAfter);
  }

  const payload = await request.json().catch(() => null);
  const parsed = leadSchema.safeParse(payload);

  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Please check the form." }, { status: 400 });
  }

  if (parsed.data.website) {
    return NextResponse.json({ message: "Thanks. We received your enquiry." });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ demo: true, message: "Lead validated. DATABASE_URL is not configured." });
  }

  if (parsed.data.campaign?.kitId) {
    const kit = await prisma.promoKit.findFirst({ where: { id: parsed.data.campaign.kitId, campaign: { slug: parsed.data.campaign.slug } } });
    const band = kit ? campaignBand(kit.priceBand) : null;
    if (!kit || !band) return NextResponse.json({ error: "Please select a valid campaign kit." }, { status: 400 });
    const quantity = Number(parsed.data.quantity);
    if (!Number.isInteger(quantity) || quantity < campaignMinimum(band)) return NextResponse.json({ error: `Minimum order for this kit is ${campaignMinimum(band)} pieces.` }, { status: 400 });
    const estimatedValue = kitUnitPrice({ offerPrice: displayPrice(band), originalPrice: null, brandingCharge: kit.brandingCharge === null ? null : Number(kit.brandingCharge) }, parsed.data.brandingRequired) * quantity;
    parsed.data.productId = kit.productId;
    parsed.data.campaign.estimatedValue = estimatedValue;
    parsed.data.totalBudget = String(estimatedValue);
  }

  // Campaign forms are one tap from a double submit on mobile. The same
  // person enquiring about the same kit from the same campaign within ten
  // minutes is the same enquiry: answer with the original instead of creating
  // a second lead, a second sales email and a second CRM record.
  const saved = await prisma.$transaction(async (tx) => {
    if (parsed.data.campaign) {
      // Serializes retries for this campaign/contact so concurrent requests
      // cannot both pass the duplicate lookup and send two CRM notifications.
      // $executeRaw, not $queryRaw: pg_advisory_xact_lock returns `void`, which
      // $queryRaw cannot deserialize -- it threw on every campaign lead.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${parsed.data.source}), hashtext(${parsed.data.email}))`;

      const duplicate = await tx.lead.findFirst({
        where: {
          email: parsed.data.email,
          source: parsed.data.source,
          productSlug: parsed.data.productSlug ?? null,
          createdAt: { gte: new Date(Date.now() - 10 * 60_000) },
        },
        select: { id: true },
      });
      if (duplicate) {
        return { lead: null, duplicateId: duplicate.id };
      }
    }

    const lead = await tx.lead.create({
      data: {
        type: parsed.data.type,
        source: parsed.data.source,
        name: parsed.data.name,
        company: parsed.data.company,
        email: parsed.data.email,
        phone: parsed.data.phone,
        message: parsed.data.message,
        productId: parsed.data.productId || null,
        productName: parsed.data.productName,
        productSlug: parsed.data.productSlug,
        productUrl: parsed.data.productUrl,
        collectionId: parsed.data.collectionId || null,
        collectionName: parsed.data.collectionName,
        quantity: parsed.data.quantity,
        budget: parsed.data.budget,
        totalBudget: parsed.data.totalBudget,
        deliveryDate: parsed.data.deliveryDate ? new Date(parsed.data.deliveryDate) : null,
        deliveryLocation: parsed.data.deliveryLocation,
        brandingRequired: parsed.data.brandingRequired,
        brandingOptions: parsed.data.brandingOptions,
        logoUrl: parsed.data.logoUrl,
        metadata: {
          requirementType: parsed.data.requirementType ?? null,
          productCode: parsed.data.productCode ?? null,
          ...(parsed.data.campaign ? { campaign: parsed.data.campaign } : {}),
        },
      },
    });

    return { lead, duplicateId: null };
  });
  if (!saved.lead) return NextResponse.json({ id: saved.duplicateId, duplicate: true, message: "Thanks. We already have your enquiry and will be in touch shortly." });
  const lead = saved.lead;

  if (parsed.data.type === "bulk_order") {
    await prisma.bulkQuoteRequest.create({
      data: {
        fullName: parsed.data.name,
        email: parsed.data.email,
        phone: parsed.data.phone,
        companyName: parsed.data.company,
        productInterest: parsed.data.productName ?? parsed.data.collectionName,
        quantity: parsed.data.quantity ? Number.parseInt(parsed.data.quantity.replace(/\D/g, ""), 10) || undefined : undefined,
        budgetRange: parsed.data.budget,
        occasion: parsed.data.source,
        message: parsed.data.message,
      },
    });
  }

  const d = parsed.data;
  const [, crm] = await Promise.all([
    sendLeadEmails(lead.id),
    pushLeadToCrm({
      name: d.name,
      company: d.company,
      email: d.email,
      phone: d.phone,
      location: d.deliveryLocation,
      productCode: d.productCode,
      productName: d.productName,
      category: d.collectionName,
      quantity: d.quantity,
      pageUrl: d.productUrl || d.campaign?.landingUrl || request.headers.get("referer") || undefined,
      formName: d.source,
      externalId: lead.id,
      submittedAt: lead.createdAt.toISOString(),
      requirements: [
        d.message,
        d.requirementType && `Requirement type: ${d.requirementType}`,
        d.budget && `Budget: ${d.budget}`,
        d.totalBudget && `Total budget: ${d.totalBudget}`,
        d.deliveryDate && `Delivery date: ${d.deliveryDate}`,
        d.brandingRequired && `Branding: ${d.brandingOptions.length ? d.brandingOptions.join(", ") : "required"}`,
        d.logoUrl && `Logo: ${d.logoUrl}`,
        d.campaign?.estimatedValue !== undefined && `Estimated order value: Rs ${d.campaign.estimatedValue}`,
        d.campaign?.customization && `Customisation: ${d.campaign.customization}`,
        d.campaign?.cycleSequence && `Offer cycle: ${d.campaign.cycleSequence}`,
        d.campaign?.popup && `Campaign attribution: ${JSON.stringify(d.campaign)}`,
      ].filter(Boolean).join("\n"),
    }),
  ]);

  // Record the CRM outcome on the local lead so unsent leads can be found and resent (scripts/resync-crm-leads.ts).
  await prisma.lead
    .update({
      where: { id: lead.id },
      data: {
        metadata: {
          ...((lead.metadata as Record<string, unknown> | null) ?? {}),
          crm: { ok: crm.ok, status: crm.status, crmLeadId: crm.crmLeadId ?? null, at: new Date().toISOString() },
        },
      },
    })
    .catch((error: unknown) => console.error("crm: could not record CRM status", { leadId: lead.id, error: error instanceof Error ? error.name : "unknown" }));

  return NextResponse.json({ id: lead.id, message: "Thanks. We received your enquiry." });
}
