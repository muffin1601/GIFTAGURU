import test from "node:test";
import assert from "node:assert/strict";
import nodeModule from "node:module";

// Runtime is Node 24; this project still carries the Node 20 type package.
const { registerHooks } = nodeModule as unknown as {
  registerHooks(hooks: { resolve(specifier: string, context: object, nextResolve: (specifier: string, context: object) => unknown): unknown }): void;
};

// Exercise both route handlers, including CRM forwarding, with all external
// writes replaced. Tests must never send sales emails or create real CRM leads.
const state = { leads: [] as Record<string, unknown>[], crm: [] as Record<string, unknown>[], emails: 0 };
Object.assign(globalThis, { __campaignLeadTest: state });
const stubs: Record<string, string> = {
  "@/lib/env": "export const isDatabaseConfigured = () => true;",
  "@/lib/rate-limit": "export const clientKey=async()=> 'test'; export const consume=()=>({ok:true}); export const tooManyRequests=()=>new Response('',{status:429});",
  "@/lib/email/service": "export const sendLeadEmails=async()=>{globalThis.__campaignLeadTest.emails++;};",
  "@/lib/crm": "export const pushLeadToCrm=async lead=>{globalThis.__campaignLeadTest.crm.push(lead);return {ok:true,status:201};};",
  "@/lib/prisma": `
    const state=globalThis.__campaignLeadTest;
    const tx={
      $queryRaw:async()=>[],
      lead:{
        findFirst:async({where})=>state.leads.find(l=>l.email===where.email && l.source===where.source)??null,
        create:async({data})=>{const lead={...data,id:'test-lead-'+state.leads.length,createdAt:new Date()};state.leads.push(lead);return lead;}
      }
    };
    export const prisma={$transaction:async callback=>callback(tx),lead:{update:async({where,data})=>{const l=state.leads.find(x=>x.id===where.id);Object.assign(l,data);return l;}}};
  `,
};
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "next/server") return nextResolve("next/server.js", context);
    if (specifier in stubs) return { url: `data:text/javascript,${encodeURIComponent(stubs[specifier])}`, shortCircuit: true };
    return nextResolve(specifier, context);
  },
});
const { POST } = await import("../app/api/campaign/lead/route.ts");
const payload = { name: "", company: "Example test company", phone: "98765 43210", email: "TEST@example.com", website: "", marketingConsent: false, landingUrl: "https://giftaguru.com/new-year-2027", utm: { utm_source: "test-campaign" } };
const request = (body: unknown) => new Request("http://localhost/api/campaign/lead", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

test("popup submission validates, saves attribution, forwards to CRM once, and deduplicates retries", async () => {
  const response = await POST(request(payload));
  assert.equal(response.status, 200);
  assert.equal(state.leads.length, 1);
  assert.equal(state.leads[0].phone, "+919876543210");
  assert.equal(state.leads[0].email, "test@example.com");
  assert.equal(state.leads[0].name, "Guest (name not provided)");
  assert.equal(state.leads[0].source, "Giftaguru New Year 2027 Offer Page");
  const metadata = state.leads[0].metadata as { campaign: Record<string, unknown> };
  assert.equal(metadata.campaign.marketingConsent, false);
  assert.deepEqual(metadata.campaign.utm, { utm_source: "test-campaign" });
  assert.equal(state.crm.length, 1);
  assert.match(String(state.crm[0].requirements), /test-campaign/);
  assert.match(String(state.crm[0].requirements), /Submitted at:/);
  assert.equal(state.emails, 1);
  const duplicate = await POST(request(payload));
  assert.equal((await duplicate.json()).duplicate, true);
  assert.equal(state.leads.length, 1);
  assert.equal(state.crm.length, 1);
  assert.equal(state.emails, 1);
});

test("invalid email, invalid Indian mobile, honeypot and malformed JSON never reach storage or CRM", async () => {
  const before = state.leads.length;
  for (const invalid of [{ ...payload, email: "invalid" }, { ...payload, phone: "1234567890" }, { ...payload, website: "spam" }]) {
    assert.equal((await POST(request(invalid))).status, 400);
  }
  assert.equal((await POST(new Request("http://localhost/api/campaign/lead", { method: "POST", body: "{" }))).status, 400);
  assert.equal(state.leads.length, before);
});
