import "server-only";

/** Lead payload for the central CRM. The CRM records every lead from this site with source "Giftaguru". */
export type CrmLead = {
  name?: string;
  company?: string;
  email?: string;
  phone?: string;
  location?: string;
  productCode?: string;
  productName?: string;
  category?: string;
  quantity?: string;
  requirements?: string;
  pageUrl?: string;
  formName?: string;
  /** This site's own lead id: lets the CRM ignore a retried submission instead of duplicating it. */
  externalId?: string;
  submittedAt?: string;
};

export type CrmPushResult = { ok: boolean; status: number | "not_configured" | "network_error"; duplicate?: boolean; crmLeadId?: string };

const clip = (value: string | undefined, max: number) => value?.trim().slice(0, max) || undefined;
const CRM_PATH = "/api/giftaguru/capture-lead";

/**
 * Forwards a lead to the CRM's Giftaguru endpoint. The lead is already stored locally, so a CRM outage never
 * fails the visitor's submission; the outcome is returned so the caller can record it for a later resend.
 * One retry on a network error, 429 or 5xx.
 */
export async function pushLeadToCrm(lead: CrmLead): Promise<CrmPushResult> {
  const url = process.env.CRM_API_URL;
  const key = process.env.CRM_API_KEY;
  if (!url || !key) {
    console.error("crm: CRM_API_URL/CRM_API_KEY not configured; lead NOT forwarded", { externalId: lead.externalId });
    return { ok: false, status: "not_configured" };
  }
  // Guard against the old misconfiguration that filed every Giftaguru lead under Printkee.
  if (!new URL(url).pathname.endsWith(CRM_PATH)) {
    console.error(`crm: CRM_API_URL must point to ${CRM_PATH}; lead NOT forwarded`, { externalId: lead.externalId });
    return { ok: false, status: "not_configured" };
  }

  const body = JSON.stringify({
    name: clip(lead.name, 200),
    company: clip(lead.company, 200),
    email: clip(lead.email, 254),
    phone: clip(lead.phone, 30),
    location: clip(lead.location, 200),
    productCode: clip(lead.productCode, 100),
    productName: clip(lead.productName, 300),
    category: clip(lead.category, 200),
    quantity: clip(lead.quantity, 50),
    requirements: clip(lead.requirements, 5000),
    pageUrl: clip(lead.pageUrl, 1000),
    formName: clip(lead.formName, 100),
    externalId: clip(lead.externalId, 100),
    submittedAt: lead.submittedAt,
  });

  let last: CrmPushResult = { ok: false, status: "network_error" };
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": key },
        body,
        signal: AbortSignal.timeout(8000),
      });
      const data = (await res.json().catch(() => ({}))) as { duplicate?: boolean; data?: { id?: string } };
      last = { ok: res.ok, status: res.status, duplicate: data.duplicate === true, crmLeadId: data.data?.id };
      if (res.ok) return last;
      if (res.status !== 429 && res.status < 500) break; // a 4xx will not succeed on retry
    } catch (error) {
      last = { ok: false, status: "network_error" };
      console.error("crm: capture-lead request failed", { attempt, error: error instanceof Error ? error.name : "unknown" });
    }
    if (attempt === 1) await new Promise((r) => setTimeout(r, 750));
  }
  console.error("crm: lead NOT accepted by CRM", { status: last.status, externalId: lead.externalId });
  return last;
}
