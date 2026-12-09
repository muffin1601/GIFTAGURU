import { getPopupSettings } from "@/lib/campaign/popup-settings";
import Image from "next/image";
import Link from "next/link";
import ActionForm, { AdminInput, AdminSelect, AdminTextarea } from "@/components/admin/ActionForm";
import StatCard from "@/components/admin/StatCard";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth/admin";
import { NEW_YEAR_CAMPAIGN_SLUG } from "@/lib/campaign/service";
import { CAMPAIGN_LEAD_SOURCE } from "@/lib/campaign/constants";
import { coversNow, formatInr, formatIst, planNextCycle, willRenew } from "@/lib/campaign/engine";
import { getCampaignAnalytics } from "@/lib/admin/campaign-analytics";
import { toIstLocalInput } from "@/lib/validations/campaign";
import {
  createKitAction,
  createPlanAction,
  deletePlanAction,
  endCurrentCycleAction,
  updateCampaignAction,
  updatePopupAction,
  updatePlanKitsAction,
} from "@/lib/actions/campaign-admin";

export const metadata = { title: "New Year Offers | Admin" };

const label = "space-y-1 text-sm font-medium text-navy-950";
const hint = "block text-xs font-normal text-ink-600";

export default async function AdminCampaignsPage() {
  await requirePermission("campaigns.manage");

  // Before migration 0024 runs the tables do not exist (Prisma P2021); show
  // setup guidance instead of an error page.
  const campaign = await prisma.promoCampaign.findUnique({
    where: { slug: NEW_YEAR_CAMPAIGN_SLUG },
    include: {
      plans: { orderBy: { position: "asc" }, include: { kits: true } },
      kits: {
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        include: {
          items: { orderBy: { sortOrder: "asc" } },
          product: {
            select: {
              name: true,
              slug: true,
              minOrderQuantity: true,
              images: { orderBy: { sortOrder: "asc" }, take: 1, select: { url: true } },
              variants: { orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }], take: 1, select: { inventory: true } },
            },
          },
        },
      },
      cycles: { orderBy: { sequence: "desc" }, take: 5, include: { plan: { select: { label: true } } } },
    },
  }).catch((error: unknown) => {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2021") return null;
    throw error;
  });

  if (!campaign) {
    return (
      <div className="panel p-8">
        <h2 className="font-display text-3xl text-navy-950">New Year Offers</h2>
        <p className="mt-3 text-sm text-ink-700">
          The campaign tables are not set up yet. Run the migration <code>supabase/migrations/0024_new_year_mega_sale.sql</code> with <code>npm run db:migrate</code>, then reload this page.
        </p>
      </div>
    );
  }

  const now = new Date();
  const timing = { startsAt: campaign.startsAt, endsAt: campaign.endsAt, cycleHours: campaign.cycleHours, isRecurring: campaign.isRecurring };
  const latest = campaign.cycles[0] ?? null;
  const current = latest && coversNow(latest, now) ? latest : null;
  const planIds = campaign.plans.map((plan) => plan.id);
  const nextWindow = current
    ? planNextCycle(timing, current, new Date(current.endsAt.getTime() + 1000), planIds)
    : planNextCycle(timing, latest, now > campaign.startsAt ? now : campaign.startsAt, planIds);
  const nextPlan = nextWindow?.planId ? campaign.plans.find((plan) => plan.id === nextWindow.planId) : null;

  const [analytics, catalogueCount, recentOrders, recentLeads] = await Promise.all([
    getCampaignAnalytics(campaign.id),
    prisma.product.count({ where: { status: "active" } }),
    prisma.order.findMany({
      where: { items: { some: { product: { promoKit: { campaignId: campaign.id } } } } },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { id: true, orderNumber: true, createdAt: true, total: true, paymentStatus: true, status: true },
    }),
    prisma.lead.findMany({
      where: { source: { in: [CAMPAIGN_LEAD_SOURCE, "Giftaguru New Year 2027 Offer Page"] } },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { id: true, name: true, company: true, productName: true, quantity: true, totalBudget: true, status: true, createdAt: true },
    }),
  ]);

  const popup = await getPopupSettings();
  const kitNames = new Map(campaign.kits.map((kit) => [kit.id, kit.product.name]));
  const drafts = campaign.kits.filter((kit) => kit.status === "draft");
  const unverified = drafts.filter((kit) => kit.adminNotes?.startsWith("System-proposed draft"));

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wide text-gold-600">Marketing</p>
          <h1 className="mt-2 font-display text-4xl text-navy-950">New Year Offers</h1>
          <p className="mt-2 text-sm text-ink-600">
            {campaign.name} ·{" "}
            <span className={`badge ${campaign.status === "published" ? "badge-positive" : "badge-attention"}`}>{campaign.status}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/${campaign.slug}?preview=1`} target="_blank" className="btn btn-secondary">Preview (incl. drafts)</Link>
          <Link href={`/${campaign.slug}`} target="_blank" className="btn btn-primary">View live page</Link>
        </div>
      </div>

      {unverified.length > 0 ? (
        <div className="panel border-l-4 border-l-gold-500 p-4 text-sm">
          <p className="font-semibold text-navy-950">{unverified.length} system-proposed draft kit{unverified.length === 1 ? "" : "s"} need costing before they can go live.</p>
          <p className="mt-1 text-ink-700">
            Their contents and ₹ prices were proposed from the 2027 diary and calendar imagery; the catalogue has no priced single diaries, calendars or pens to build them from.
            Confirm contents and supplier cost, enter stock, add a verified original price only if one exists, then publish.
          </p>
        </div>
      ) : null}

      {/* Cycle status */}
      <section className="panel p-5">
        <h2 className="font-display text-xl text-navy-950">Offer cycle</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">Running now</p>
            {current ? (
              <>
                <p className="mt-1 text-lg font-semibold text-navy-950">Cycle {current.sequence}{current.plan ? ` · ${current.plan.label}` : ""}</p>
                <p className="text-sm text-ink-700">{formatIst(current.startsAt)} → {formatIst(current.endsAt)}</p>
                <p className="mt-1 text-xs text-ink-600">{willRenew(timing, current) ? "Renews automatically when it ends." : "Final cycle: the campaign ends with it."}</p>
                <ActionForm action={endCurrentCycleAction} submitLabel="End this cycle now" confirmMessage="End the running cycle now? Customers' carts will be repriced to the next cycle." className="mt-3">
                  <input type="hidden" name="campaignId" value={campaign.id} />
                </ActionForm>
              </>
            ) : (
              <p className="mt-1 text-sm text-ink-700">
                {campaign.status !== "published"
                  ? "No cycle: the campaign is not published."
                  : now < campaign.startsAt
                    ? `Starts ${formatIst(campaign.startsAt)}.`
                    : campaign.endsAt && now >= campaign.endsAt
                      ? "The campaign has ended."
                      : "No cycle is stored for now. The first storefront visit activates it automatically."}
              </p>
            )}
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">Next</p>
            {nextWindow && campaign.status === "published" ? (
              <>
                <p className="mt-1 text-lg font-semibold text-navy-950">Cycle {nextWindow.sequence}{nextPlan ? ` · ${nextPlan.label}` : ""}</p>
                <p className="text-sm text-ink-700">{formatIst(nextWindow.startsAt)} → {formatIst(nextWindow.endsAt)}</p>
              </>
            ) : (
              <p className="mt-1 text-sm text-ink-700">{campaign.status !== "published" ? "Publish the campaign to schedule cycles." : "No further cycle is scheduled."}</p>
            )}
          </div>
        </div>
        {campaign.cycles.length > 0 ? (
          <details className="mt-4 text-sm">
            <summary className="cursor-pointer font-medium text-navy-950">Recent cycles</summary>
            <ul className="mt-2 space-y-1 text-ink-700">
              {campaign.cycles.map((cycle) => (
                <li key={cycle.id}>#{cycle.sequence}: {formatIst(cycle.startsAt)} → {formatIst(cycle.endsAt)}{cycle.plan ? ` (${cycle.plan.label})` : ""}</li>
              ))}
            </ul>
          </details>
        ) : null}
      </section>

      {/* Performance */}
      <section className="space-y-4">
        <h2 className="font-display text-2xl text-navy-950">Performance</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Visitors (unique)" value={analytics.visitors.toLocaleString("en-IN")} />
          <StatCard label="Paid orders" value={analytics.orders.paid} />
          <StatCard label="Revenue (paid, ex-tax lines)" value={formatInr(analytics.orders.revenue)} />
          <StatCard label="Conversion rate" value={analytics.conversionRate === null ? "Not enough data" : `${(analytics.conversionRate * 100).toFixed(2)}%`} />
          <StatCard label="Stayed 1+ minute" value={analytics.pageViews > 0 ? `${analytics.events.engaged_60s ?? 0} (${Math.round(((analytics.events.engaged_60s ?? 0) / analytics.pageViews) * 100)}%)` : 0} />
          <StatCard label="Quick views" value={analytics.events.quick_view ?? 0} />
          <StatCard label="Add to cart" value={analytics.events.add_to_cart ?? 0} />
          <StatCard label="Enquiries" value={analytics.enquiries} />
          <StatCard label="Popup impressions" value={analytics.events.popup_impression ?? 0} />
          <StatCard label="Popup submissions" value={analytics.events.popup_submit ?? 0} />
          <StatCard label="Popup dismissals" value={analytics.events.popup_dismiss ?? 0} />
          <StatCard label="Checkout abandonment" value={analytics.checkoutAbandonment === null ? "Not measurable yet" : `${Math.round(analytics.checkoutAbandonment * 100)}%`} />
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="panel p-4">
            <h3 className="font-semibold text-navy-950">Most viewed kits</h3>
            {analytics.kitEngagement.length === 0 ? <p className="mt-2 text-sm text-ink-600">No kit views yet.</p> : (
              <table className="mt-2 w-full text-sm">
                <thead><tr className="text-left text-xs text-ink-500"><th className="py-1">Kit</th><th>Views</th><th>Added</th></tr></thead>
                <tbody>
                  {analytics.kitEngagement.slice(0, 6).map((row) => (
                    <tr key={row.kitId} className="border-t border-line"><td className="py-1.5">{kitNames.get(row.kitId) ?? "Removed kit"}</td><td>{row.quickViews}</td><td>{row.addToCart}</td></tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <div className="panel p-4">
            <h3 className="font-semibold text-navy-950">Sales by price band</h3>
            {analytics.byBand.length === 0 ? <p className="mt-2 text-sm text-ink-600">No paid orders yet.</p> : (
              <table className="mt-2 w-full text-sm">
                <thead><tr className="text-left text-xs text-ink-500"><th className="py-1">Band</th><th>Orders</th><th>Kits</th><th>Revenue</th></tr></thead>
                <tbody>
                  {analytics.byBand.map((row) => <tr key={row.band} className="border-t border-line"><td className="py-1.5">₹{row.band}</td><td>{row.paidOrders}</td><td>{row.units}</td><td>{formatInr(row.revenue)}</td></tr>)}
                </tbody>
              </table>
            )}
          </div>
          <div className="panel p-4">
            <h3 className="font-semibold text-navy-950">Sales by offer cycle</h3>
            {analytics.byCycle.length === 0 ? <p className="mt-2 text-sm text-ink-600">No paid orders yet.</p> : (
              <table className="mt-2 w-full text-sm">
                <thead><tr className="text-left text-xs text-ink-500"><th className="py-1">Cycle</th><th>Orders</th><th>Revenue</th></tr></thead>
                <tbody>
                  {analytics.byCycle.map((row) => <tr key={String(row.cycle)} className="border-t border-line"><td className="py-1.5">{row.cycle ?? "–"}</td><td>{row.paidOrders}</td><td>{formatInr(row.revenue)}</td></tr>)}
                </tbody>
              </table>
            )}
          </div>
        </div>
        <p className="text-xs text-ink-600">
          Engagement is first-party and anonymous (random browser id, no personal data). Orders and revenue come from the orders table and count only payments marked paid.
          Scroll depth: 25% {analytics.events.scroll_25 ?? 0} · 50% {analytics.events.scroll_50 ?? 0} · 75% {analytics.events.scroll_75 ?? 0} · 100% {analytics.events.scroll_100 ?? 0}.
          WhatsApp clicks: {analytics.events.whatsapp_click ?? 0}. Budget clicks: {analytics.events.budget_click ?? 0}.
        </p>
      </section>

      {/* Kits */}
      <section className="panel p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="font-display text-xl text-navy-950">Gifting kits ({campaign.kits.length})</h2>
          <p className="text-xs text-ink-600">{catalogueCount} active catalogue products available to link as kit contents.</p>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[48rem] text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-ink-500">
                <th className="py-2">Kit</th><th>Band</th><th>Offer</th><th>Original</th><th>Branding</th><th>MOQ</th><th>Stock</th><th>Status</th><th>Order</th><th />
              </tr>
            </thead>
            <tbody>
              {campaign.kits.map((kit) => {
                const inventory = kit.product.variants[0]?.inventory;
                const stock = inventory ? inventory.quantityAvailable - inventory.quantityReserved : 0;
                return (
                  <tr key={kit.id} className="border-t border-line align-middle">
                    <td className="py-2">
                      <div className="flex items-center gap-3">
                        <span className="relative size-12 shrink-0 overflow-hidden rounded bg-sunken">
                          {kit.product.images[0] ? <Image src={kit.product.images[0].url} alt="" fill sizes="3rem" className="object-contain" /> : null}
                        </span>
                        <span>
                          <span className="font-medium text-navy-950">{kit.product.name}</span>
                          {kit.isFeatured ? <span className="ml-2 text-xs text-gold-700">Featured</span> : null}
                          <span className="block text-xs text-ink-600">{kit.items.length} item{kit.items.length === 1 ? "" : "s"}</span>
                        </span>
                      </div>
                    </td>
                    <td>₹{kit.priceBand}</td>
                    <td>{formatInr(Number(kit.offerPrice))}</td>
                    <td>{kit.originalPrice ? formatInr(Number(kit.originalPrice)) : <span className="text-ink-500">–</span>}</td>
                    <td>{kit.brandingCharge !== null ? formatInr(Number(kit.brandingCharge)) : <span className="text-ink-500">Enquiry</span>}</td>
                    <td>{kit.product.minOrderQuantity}</td>
                    <td className={stock <= 0 ? "font-semibold text-red-700" : ""}>{stock}</td>
                    <td><span className={`badge ${kit.status === "published" ? "badge-positive" : "badge-attention"}`}>{kit.status}</span></td>
                    <td>{kit.sortOrder}</td>
                    <td className="text-right"><Link href={`/admin/campaigns/kits/${kit.id}`} className="font-semibold underline">Edit</Link></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <ActionForm action={createKitAction} submitLabel="Create draft kit" className="mt-5 grid gap-3 border-t border-line pt-4 sm:grid-cols-[1fr_10rem_auto] sm:items-end">
          <input type="hidden" name="campaignId" value={campaign.id} />
          <label className={label}>New kit name<AdminInput name="name" required minLength={3} maxLength={120} placeholder="e.g. Desk Essentials Kit" /></label>
          <label className={label}>Price band<AdminSelect name="priceBand" defaultValue="99" options={["89", "99", "149", "199", "349"]} labels={{ "89": "₹89", "99": "₹99", "149": "₹149", "199": "₹199", "349": "₹349" }} /></label>
        </ActionForm>
      </section>

      <section className="panel p-5">
        <h2 className="font-display text-xl text-navy-950">Customer offers popup</h2>
        <ActionForm action={updatePopupAction} submitLabel="Save popup settings" className="mt-4 grid gap-4">
          <label className={label}><input type="checkbox" name="enabled" defaultChecked={popup.enabled} /> Enable popup</label>
          <label className={label}>Delay (5-10 seconds)<AdminInput type="number" name="delaySeconds" min={5} max={10} defaultValue={popup.delaySeconds} required /></label>
          <label className={label}>Heading<AdminInput name="heading" defaultValue={popup.heading} maxLength={120} required /></label>
          <label className={label}>Supporting text<AdminTextarea name="description" defaultValue={popup.description} maxLength={400} required /></label>
        </ActionForm>
        <p className="mt-3 text-sm text-ink-600">Shown once per session; submitted visitors are remembered in their browser. Captured contacts appear in Leads and the recent leads list.</p>
      </section>

      {/* Campaign settings */}
      <section className="panel p-5">
        <h2 className="font-display text-xl text-navy-950">Campaign settings</h2>
        <p className="mt-1 text-sm text-ink-600">All dates and times are Indian Standard Time. Saving takes effect immediately; no redeploy needed.</p>
        <ActionForm action={updateCampaignAction} submitLabel="Save campaign" className="mt-4 grid gap-4 md:grid-cols-2">
          <input type="hidden" name="id" value={campaign.id} />
          <label className={label}>Campaign name<AdminInput name="name" required defaultValue={campaign.name} /></label>
          <label className={label}>
            Status
            <AdminSelect name="status" defaultValue={campaign.status} options={["draft", "published", "archived"]} labels={{ draft: "Draft (hidden)", published: "Published (live)", archived: "Archived" }} />
            <span className={hint}>Publishing needs at least one published kit with stock.</span>
          </label>
          <label className={label}>
            Offer cycle length
            <AdminSelect name="cycleHours" defaultValue={String(campaign.cycleHours)} options={["48", "24"]} labels={{ "48": "48 hours", "24": "24 hours" }} />
            <span className={hint}>Applies to the next cycle; the running cycle keeps the end time customers were shown.</span>
          </label>
          <label className="flex items-center gap-2 text-sm font-medium text-navy-950">
            <input type="checkbox" name="isRecurring" value="true" defaultChecked={campaign.isRecurring} className="size-4 accent-navy-950" />
            Start a new cycle automatically when one ends
          </label>
          <label className={label}>Campaign start (IST)<AdminInput type="datetime-local" name="startsAt" required defaultValue={toIstLocalInput(campaign.startsAt)} /></label>
          <label className={label}>
            Final end (IST, optional)
            <AdminInput type="datetime-local" name="endsAt" defaultValue={toIstLocalInput(campaign.endsAt)} />
            <span className={hint}>No cycle runs past this moment.</span>
          </label>
          <label className={label}>Hero tagline<AdminInput name="heroTitle" maxLength={120} defaultValue={campaign.heroTitle ?? ""} /></label>
          <label className={label}>Announcement bar text<AdminInput name="announcementText" maxLength={160} defaultValue={campaign.announcementText ?? ""} /><span className={hint}>The bar always shows the live starting price and a Shop Now link.</span></label>
          <label className={`${label} md:col-span-2`}>Hero description<AdminTextarea name="heroSubtitle" rows={2} maxLength={300} defaultValue={campaign.heroSubtitle ?? ""} /></label>
          <label className={label}>Banner image path or URL<AdminInput name="heroImageUrl" defaultValue={campaign.heroImageUrl ?? ""} /></label>
          <label className={label}>Or upload a new banner<input type="file" name="heroImage" accept=".png,.jpg,.jpeg,.webp" className="field-input text-sm" /><span className={hint}>PNG, JPG or WEBP up to 4MB. Used for the homepage promo.</span></label>
          <fieldset className="md:col-span-2">
            <legend className="text-sm font-medium text-navy-950">Promotions (shown only while a cycle is live)</legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {([
                ["showAnnouncement", "Site-wide announcement bar", campaign.showAnnouncement],
                ["showNavLink", "New Year Offers navigation link (desktop and mobile)", campaign.showNavLink],
                ["showHomeBanner", "Homepage promotional banner", campaign.showHomeBanner],
                ["showProductPromo", "Link on product pages", campaign.showProductPromo],
              ] as const).map(([name, text, checked]) => (
                <label key={name} className="flex items-center gap-2 text-sm text-navy-950">
                  <input type="checkbox" name={name} value="true" defaultChecked={checked} className="size-4 accent-navy-950" />{text}
                </label>
              ))}
            </div>
          </fieldset>
        </ActionForm>
      </section>

      {/* Rotation */}
      <section className="panel p-5">
        <h2 className="font-display text-xl text-navy-950">Cycle rotation (optional)</h2>
        <p className="mt-1 max-w-3xl text-sm text-ink-600">
          With no plans, every cycle offers all published kits at their own prices. Add plans to rotate: cycle 1 uses plan 1, cycle 2 plan 2, and so on, repeating.
          A plan can also set a lower cycle price for a kit. Changes apply from the next cycle.
        </p>
        <div className="mt-4 space-y-4">
          {campaign.plans.map((plan) => (
            <div key={plan.id} className="rounded border border-line p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-navy-950">Plan {plan.position}: {plan.label}{plan.headline ? <span className="font-normal text-ink-600"> · {plan.headline}</span> : null}</p>
                <ActionForm action={deletePlanAction} submitLabel="Delete plan" confirmMessage="Delete this plan?" className="flex items-center gap-2">
                  <input type="hidden" name="planId" value={plan.id} />
                </ActionForm>
              </div>
              <ActionForm action={updatePlanKitsAction} submitLabel="Save plan kits" className="mt-3 space-y-2">
                <input type="hidden" name="planId" value={plan.id} />
                <div className="grid gap-2 md:grid-cols-2">
                  {campaign.kits.filter((kit) => kit.status !== "archived").map((kit) => {
                    const entry = plan.kits.find((candidate) => candidate.kitId === kit.id);
                    return (
                      <div key={kit.id} className="flex flex-wrap items-center gap-2 text-sm">
                        <label className="flex flex-1 items-center gap-2">
                          <input type="checkbox" name="kitIds" value={kit.id} defaultChecked={Boolean(entry)} className="size-4 accent-navy-950" />
                          {kit.product.name} <span className="text-ink-500">(₹{kit.priceBand}{kit.status !== "published" ? `, ${kit.status}` : ""})</span>
                        </label>
                        <AdminInput name={`price:${kit.id}`} type="number" step="0.01" min={1} max={kit.priceBand} placeholder={`Price (default ${Number(kit.offerPrice)})`} defaultValue={entry?.offerPrice ? String(Number(entry.offerPrice)) : ""} className="w-44" aria-label={`Cycle price for ${kit.product.name}`} />
                      </div>
                    );
                  })}
                </div>
              </ActionForm>
            </div>
          ))}
        </div>
        <ActionForm action={createPlanAction} submitLabel="Add plan" className="mt-4 grid gap-3 border-t border-line pt-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <input type="hidden" name="campaignId" value={campaign.id} />
          <label className={label}>Plan label<AdminInput name="label" required placeholder="e.g. Calendar week" /></label>
          <label className={label}>Headline shown to customers (optional)<AdminInput name="headline" maxLength={160} placeholder="e.g. This cycle: desk calendars" /></label>
        </ActionForm>
      </section>

      {/* Orders and enquiries */}
      <section className="grid gap-4 lg:grid-cols-2">
        <div className="panel p-5">
          <h2 className="font-display text-xl text-navy-950">Campaign orders</h2>
          {recentOrders.length === 0 ? <p className="mt-2 text-sm text-ink-600">No orders containing campaign kits yet.</p> : (
            <table className="mt-3 w-full text-sm">
              <thead><tr className="text-left text-xs text-ink-500"><th className="py-1">Order</th><th>Placed</th><th>Total</th><th>Payment</th></tr></thead>
              <tbody>
                {recentOrders.map((order) => (
                  <tr key={order.id} className="border-t border-line">
                    <td className="py-1.5"><Link className="underline" href={`/admin/orders/${order.orderNumber}`}>{order.orderNumber}</Link></td>
                    <td>{formatIst(order.createdAt)}</td>
                    <td>{formatInr(Number(order.total))}</td>
                    <td><span className={`badge ${order.paymentStatus === "paid" ? "badge-positive" : "badge-attention"}`}>{order.paymentStatus}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <div className="panel p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl text-navy-950">Campaign enquiries</h2>
            <Link href="/admin/leads" className="text-sm underline">All leads</Link>
          </div>
          {recentLeads.length === 0 ? <p className="mt-2 text-sm text-ink-600">No campaign enquiries yet.</p> : (
            <table className="mt-3 w-full text-sm">
              <thead><tr className="text-left text-xs text-ink-500"><th className="py-1">Contact</th><th>Kit</th><th>Qty</th><th>Est. value</th></tr></thead>
              <tbody>
                {recentLeads.map((lead) => (
                  <tr key={lead.id} className="border-t border-line">
                    <td className="py-1.5"><Link className="underline" href={`/admin/leads/${lead.id}`}>{lead.name}</Link>{lead.company ? <span className="block text-xs text-ink-600">{lead.company}</span> : null}</td>
                    <td>{lead.productName ?? "Custom"}</td>
                    <td>{lead.quantity ?? "–"}</td>
                    <td>{lead.totalBudget ? formatInr(Number(lead.totalBudget)) : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}
