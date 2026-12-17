/**
 * Resend website leads that the CRM did not accept (or that were never recorded as sent).
 * Safe to repeat: each lead is sent with its local id as `externalId`, so the CRM never duplicates it.
 *
 * Dry run (default, sends nothing):  node scripts/resync-crm-leads.mjs
 * Send:                               node scripts/resync-crm-leads.mjs --apply [--since=2026-12-01]
 */
import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

const apply = process.argv.includes("--apply");
const sinceArg = process.argv.find((a) => a.startsWith("--since="))?.slice(8);
const since = sinceArg ? new Date(sinceArg) : new Date(Date.now() - 30 * 86_400_000);
const url = process.env.CRM_API_URL;
const key = process.env.CRM_API_KEY;
if (!url?.endsWith("/api/giftaguru/capture-lead") || !key) {
  console.error("CRM_API_URL must end with /api/giftaguru/capture-lead and CRM_API_KEY must be set.");
  process.exit(1);
}

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

const leads = await prisma.lead.findMany({ where: { createdAt: { gte: since } }, orderBy: { createdAt: "asc" } });
const pending = leads.filter((l) => l.metadata?.crm?.ok !== true);
console.log(`${leads.length} lead(s) since ${since.toISOString().slice(0, 10)}; ${pending.length} not confirmed by the CRM.`);

let sent = 0, failed = 0;
for (const l of pending) {
  const body = {
    name: l.name, company: l.company ?? undefined, email: l.email, phone: l.phone, location: l.deliveryLocation ?? undefined,
    productCode: l.metadata?.productCode ?? undefined, productName: l.productName ?? undefined, category: l.collectionName ?? undefined,
    quantity: l.quantity ?? undefined, pageUrl: l.productUrl ?? undefined, formName: l.source, externalId: l.id,
    submittedAt: l.createdAt.toISOString(), requirements: [l.message, l.budget && `Budget: ${l.budget}`].filter(Boolean).join("\n"),
  };
  if (!apply) { console.log(`would send ${l.id} (${l.createdAt.toISOString()}, ${l.source})`); continue; }
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", "x-api-key": key }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) }).catch(() => null);
  const data = res ? await res.json().catch(() => ({})) : {};
  const ok = !!res?.ok;
  ok ? sent++ : failed++;
  await prisma.lead.update({ where: { id: l.id }, data: { metadata: { ...(l.metadata ?? {}), crm: { ok, status: res?.status ?? "network_error", crmLeadId: data?.data?.id ?? null, at: new Date().toISOString(), resync: true } } } });
  console.log(`${ok ? "sent" : "FAILED"} ${l.id} -> ${res?.status ?? "network error"}`);
}
if (apply) console.log(`Done: ${sent} sent, ${failed} failed.`);
await prisma.$disconnect();
await pool.end();
