import "server-only";

import { prisma } from "@/lib/prisma";
import { CAMPAIGN_LEAD_SOURCE } from "@/lib/campaign/constants";

/**
 * Campaign metrics for the admin dashboard.
 *
 * Engagement comes from first-party promo_events (no PII). Orders and revenue
 * come from the orders tables, never from browser events: revenue counts only
 * orders whose payment_status is 'paid', so an abandoned Razorpay modal is
 * never reported as a sale.
 */

export interface CampaignAnalytics {
  visitors: number;
  pageViews: number;
  events: Record<string, number>;
  kitEngagement: { kitId: string; quickViews: number; impressions: number; addToCart: number }[];
  orders: { total: number; paid: number; revenue: number; units: number };
  byBand: { band: number; paidOrders: number; units: number; revenue: number }[];
  byCycle: { cycle: number | null; paidOrders: number; revenue: number }[];
  enquiries: number;
  conversionRate: number | null;
  checkoutAbandonment: number | null;
}

export async function getCampaignAnalytics(campaignId: string): Promise<CampaignAnalytics> {
  const [eventRows, visitorRows, kitRows, orderRows, bandRows, cycleRows, enquiries] = await Promise.all([
    prisma.promoEvent.groupBy({ by: ["event"], where: { campaignId }, _count: { _all: true } }),
    prisma.$queryRaw<{ visitors: bigint }[]>`
      select count(distinct visitor) as visitors from public.promo_events
      where campaign_id = ${campaignId}::uuid and event = 'page_view' and visitor is not null`,
    prisma.$queryRaw<{ kit_id: string; quick_views: bigint; impressions: bigint; add_to_cart: bigint }[]>`
      select kit_id::text,
             count(*) filter (where event = 'quick_view') as quick_views,
             count(*) filter (where event = 'impression') as impressions,
             count(*) filter (where event = 'add_to_cart') as add_to_cart
      from public.promo_events
      where campaign_id = ${campaignId}::uuid and kit_id is not null
      group by kit_id`,
    prisma.$queryRaw<{ total: bigint; paid: bigint; revenue: string | null; units: bigint | null }[]>`
      select count(distinct o.id) as total,
             count(distinct o.id) filter (where o.payment_status = 'paid') as paid,
             coalesce(sum(oi.line_total) filter (where o.payment_status = 'paid'), 0)::text as revenue,
             coalesce(sum(oi.quantity) filter (where o.payment_status = 'paid'), 0) as units
      from public.order_items oi
      join public.orders o on o.id = oi.order_id
      join public.promo_kits k on k.product_id = oi.product_id
      where k.campaign_id = ${campaignId}::uuid`,
    prisma.$queryRaw<{ band: number; paid_orders: bigint; units: bigint; revenue: string }[]>`
      select k.price_band as band,
             count(distinct o.id) as paid_orders,
             coalesce(sum(oi.quantity), 0) as units,
             coalesce(sum(oi.line_total), 0)::text as revenue
      from public.order_items oi
      join public.orders o on o.id = oi.order_id and o.payment_status = 'paid'
      join public.promo_kits k on k.product_id = oi.product_id
      where k.campaign_id = ${campaignId}::uuid
      group by k.price_band
      order by k.price_band`,
    prisma.$queryRaw<{ cycle: string | null; paid_orders: bigint; revenue: string }[]>`
      select oi.customization -> 'campaign' ->> 'cycleSequence' as cycle,
             count(distinct o.id) as paid_orders,
             coalesce(sum(oi.line_total), 0)::text as revenue
      from public.order_items oi
      join public.orders o on o.id = oi.order_id and o.payment_status = 'paid'
      join public.promo_kits k on k.product_id = oi.product_id
      where k.campaign_id = ${campaignId}::uuid
      group by 1
      order by 1`,
    prisma.lead.count({ where: { source: { in: [CAMPAIGN_LEAD_SOURCE, "Giftaguru New Year 2027 Offer Page"] } } }),
  ]);

  const events = Object.fromEntries(eventRows.map((row) => [row.event, row._count._all]));
  const visitors = Number(visitorRows[0]?.visitors ?? 0);
  const order = orderRows[0];
  const paid = Number(order?.paid ?? 0);
  const checkoutStarts = events.checkout_start ?? 0;

  return {
    visitors,
    pageViews: events.page_view ?? 0,
    events,
    kitEngagement: kitRows
      .map((row) => ({ kitId: row.kit_id, quickViews: Number(row.quick_views), impressions: Number(row.impressions), addToCart: Number(row.add_to_cart) }))
      .sort((a, b) => b.quickViews - a.quickViews),
    orders: { total: Number(order?.total ?? 0), paid, revenue: Number(order?.revenue ?? 0), units: Number(order?.units ?? 0) },
    byBand: bandRows.map((row) => ({ band: row.band, paidOrders: Number(row.paid_orders), units: Number(row.units), revenue: Number(row.revenue) })),
    byCycle: cycleRows.map((row) => ({ cycle: row.cycle === null ? null : Number(row.cycle), paidOrders: Number(row.paid_orders), revenue: Number(row.revenue) })),
    enquiries,
    // Only meaningful once there is traffic; null renders as "not enough data".
    conversionRate: visitors > 0 ? paid / visitors : null,
    // Checkout starts that did not become a paid order. Approximate: one
    // visitor can start checkout more than once.
    checkoutAbandonment: checkoutStarts > 0 ? Math.max(0, 1 - paid / checkoutStarts) : null,
  };
}
