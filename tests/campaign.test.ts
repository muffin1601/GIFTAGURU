import assert from "node:assert/strict";
import test from "node:test";
import {
  campaignPhase,
  checkKitQuantity,
  cycleCopy,
  discountPercent,
  formatInr,
  formatIst,
  kitUnitPrice,
  planNextCycle,
  quoteKitOrder,
  offerPacketShipping,
  isCalendarKit,
  savingsPerUnit,
  splitDuration,
  willRenew,
  type CampaignTiming,
} from "../lib/campaign/engine.ts";
import { customizationKey } from "../lib/cart/customization.ts";
import { kitFormSchema, parseIstLocal, publishProblems, toIstLocalInput } from "../lib/validations/campaign.ts";
import { roleCan } from "../lib/auth/permissions.ts";

const H = 60 * 60 * 1000;
const start = new Date("2026-12-01T00:00:00+05:30");
const at = (hours: number) => new Date(start.getTime() + hours * H);
const timing = (overrides: Partial<CampaignTiming> = {}): CampaignTiming => ({ startsAt: start, endsAt: null, cycleHours: 48, isRecurring: true, ...overrides });

/* ---------------------------- cycle scheduling ---------------------------- */

test("first cycle starts at the campaign start and lasts the configured hours", () => {
  const cycle = planNextCycle(timing(), null, at(5));
  assert.deepEqual(cycle, { sequence: 1, startsAt: at(0), endsAt: at(48), planId: null });
});

test("no cycle before the campaign starts or after the final end", () => {
  assert.equal(planNextCycle(timing(), null, at(-1)), null);
  assert.equal(planNextCycle(timing({ endsAt: at(100) }), null, at(100)), null);
});

test("a running cycle is never replaced (refresh / other browsers see the same one)", () => {
  const current = { sequence: 1, startsAt: at(0), endsAt: at(48), planId: null };
  assert.equal(planNextCycle(timing(), current, at(47.99)), null);
});

test("the next cycle starts exactly where the previous one ended", () => {
  const previous = { sequence: 1, startsAt: at(0), endsAt: at(48), planId: null };
  assert.deepEqual(planNextCycle(timing(), previous, at(48)), { sequence: 2, startsAt: at(48), endsAt: at(96), planId: null });
});

test("idle gaps are skipped on the original grid instead of drifting with traffic", () => {
  const previous = { sequence: 1, startsAt: at(0), endsAt: at(48), planId: null };
  // Nobody visited for days: we land in the cycle that would be running now.
  const cycle = planNextCycle(timing(), previous, at(48 * 3 + 5));
  assert.deepEqual(cycle, { sequence: 4, startsAt: at(144), endsAt: at(192), planId: null });
});

test("concurrent requests at a boundary compute the identical row (unique key makes one insert win)", () => {
  const previous = { sequence: 1, startsAt: at(0), endsAt: at(48), planId: null };
  const a = planNextCycle(timing(), previous, at(48.0001), ["p1", "p2"]);
  const b = planNextCycle(timing(), previous, at(60), ["p1", "p2"]);
  assert.deepEqual(a, b);
});

test("cycles are clipped to the final campaign end", () => {
  const previous = { sequence: 1, startsAt: at(0), endsAt: at(48), planId: null };
  const cycle = planNextCycle(timing({ endsAt: at(70) }), previous, at(50));
  assert.equal(cycle?.endsAt.getTime(), at(70).getTime());
  assert.equal(willRenew(timing({ endsAt: at(70) }), cycle!), false);
});

test("a non-recurring campaign runs exactly one cycle", () => {
  const once = timing({ isRecurring: false });
  const first = planNextCycle(once, null, at(1));
  assert.equal(first?.sequence, 1);
  assert.equal(planNextCycle(once, first, at(49)), null);
  // Arriving after the single window without any stored cycle: nothing runs.
  assert.equal(planNextCycle(once, null, at(49)), null);
  assert.equal(willRenew(once, first!), false);
});

test("24-hour cycles and plan rotation follow the sequence", () => {
  const plans = ["a", "b", "c"];
  const t = timing({ cycleHours: 24 });
  const c1 = planNextCycle(t, null, at(1), plans)!;
  const c2 = planNextCycle(t, c1, at(25), plans)!;
  const c4 = planNextCycle(t, c2, at(73), plans)!;
  assert.equal(c1.endsAt.getTime() - c1.startsAt.getTime(), 24 * H);
  assert.deepEqual([c1.planId, c2.planId, c4.planId], ["a", "b", "a"]);
  assert.equal(c4.sequence, 4);
});

test("phase and honest countdown copy", () => {
  const cycle = { sequence: 1, startsAt: at(0), endsAt: at(48), planId: null };
  assert.equal(campaignPhase(timing(), cycle, at(1)), "live");
  assert.equal(campaignPhase(timing(), null, at(-1)), "upcoming");
  assert.equal(campaignPhase(timing(), null, at(500)), "ended");
  assert.equal(cycleCopy({ renews: true, justStarted: false }).countdownLabel, "Current Offer Cycle Ends In");
  assert.equal(cycleCopy({ renews: false, justStarted: false }).countdownLabel, "Offer Ends In");
  assert.equal(cycleCopy({ renews: true, justStarted: true }).status, "New Offer Cycle Is Now Live");
});

test("countdown split never goes negative", () => {
  assert.deepEqual(splitDuration(-5000), { days: 0, hours: 0, minutes: 0, seconds: 0, done: true });
  assert.deepEqual(splitDuration((2 * 86_400 + 3 * 3_600 + 4 * 60 + 5) * 1000), { days: 2, hours: 3, minutes: 4, seconds: 5, done: false });
});

test("times are shown in IST and admin inputs are read as IST", () => {
  assert.match(formatIst(new Date("2026-12-01T13:00:00Z")), /6:30\s?pm IST$/i);
  assert.equal(parseIstLocal("2026-12-01T18:30")?.toISOString(), "2026-12-01T13:00:00.000Z");
  assert.equal(toIstLocalInput(new Date("2026-12-01T13:00:00Z")), "2026-12-01T18:30");
  assert.equal(parseIstLocal("not a date"), null);
});

/* ------------------------------- pricing ---------------------------------- */

const kit = { offerPrice: 99, originalPrice: null, brandingCharge: 15 };

test("discount and savings only exist with a verified original price", () => {
  assert.equal(discountPercent(kit), null);
  assert.equal(savingsPerUnit(kit), 0);
  assert.equal(discountPercent({ offerPrice: 99, originalPrice: 149 }), 34);
  assert.equal(savingsPerUnit({ offerPrice: 99, originalPrice: 149 }), 50);
  assert.equal(discountPercent({ offerPrice: 99, originalPrice: 99 }), null);
});

test("branding is added per unit only when chosen and offered", () => {
  assert.equal(kitUnitPrice(kit, false), 99);
  assert.equal(kitUnitPrice(kit, true), 114);
  assert.equal(kitUnitPrice({ ...kit, brandingCharge: null }, true), 99);
});

test("order quote uses checkout's formulas: GST rounded to the rupee, ₹160 per packet of 10", () => {
  const quote = quoteKitOrder({ kit, quantity: 25, withBranding: true, gstRatePercent: 18 });
  assert.equal(quote.productSubtotal, 2475);
  assert.equal(quote.brandingTotal, 375);
  assert.equal(quote.subtotal, 2850);
  assert.equal(quote.gst, Math.round((2850 * 18) / 100)); // 513, as in create-order
  assert.equal(quote.shipping, 480); // 25 pcs = 3 packets
  assert.equal(quote.total, 2850 + 513 + 480);
  assert.equal(quoteKitOrder({ kit, quantity: 0, withBranding: false, gstRatePercent: 18 }).shipping, 0);
});

test("offer packet shipping: ₹160 per started packet of 10 pieces", () => {
  assert.equal(offerPacketShipping(0), 0);
  assert.equal(offerPacketShipping(1), 160);
  assert.equal(offerPacketShipping(10), 160);
  assert.equal(offerPacketShipping(11), 320);
  assert.equal(offerPacketShipping(20), 320);
  assert.equal(offerPacketShipping(99), 1600);
});

test("calendar kits are recognised by slug or name, either spelling", () => {
  assert.equal(isCalendarKit({ slug: "new-year-2027-desk-calendar-focus-kit" }), true);
  assert.equal(isCalendarKit({ slug: "x", name: "2027 Calender and Diary Set" }), true);
  assert.equal(isCalendarKit({ slug: "new-year-2027-diary-and-pen-combo", name: "Diary and Pen Combo" }), false);
});

test("quantity rules mirror the cart service", () => {
  assert.deepEqual(checkKitQuantity({ quantity: 5, minimum: 10, maxDirect: 99, available: 500 }), { ok: false, reason: "below-moq", minimum: 10 });
  assert.deepEqual(checkKitQuantity({ quantity: 100, minimum: 10, maxDirect: 99, available: 500 }), { ok: false, reason: "needs-quote", maximum: 99 });
  assert.deepEqual(checkKitQuantity({ quantity: 50, minimum: 10, maxDirect: 99, available: 20 }), { ok: false, reason: "exceeds-stock", available: 20 });
  assert.deepEqual(checkKitQuantity({ quantity: 50, minimum: 10, maxDirect: 99, available: 0 }), { ok: false, reason: "out-of-stock" });
  assert.deepEqual(checkKitQuantity({ quantity: 10, minimum: 10, maxDirect: 99, available: 500 }), { ok: true });
});

test("rupee formatting keeps paise only when present", () => {
  assert.equal(formatInr(99).replace(/\s/g, ""), "₹99");
  assert.equal(formatInr(116.82).replace(/\s/g, ""), "₹116.82");
});

/* --------------------------- cart line identity --------------------------- */

test("adding the branding flag does not change existing cart line keys", () => {
  const plain = { personalizationText: "ACME", giftWrap: true };
  assert.equal(customizationKey({ ...plain, logoBranding: false }), customizationKey(plain));
  assert.notEqual(customizationKey({ ...plain, logoBranding: true }), customizationKey(plain));
  assert.equal(customizationKey({ logoBranding: false }), "");
});

/* ---------------------------- admin validation ---------------------------- */

const validKit = {
  id: "7f4af9f3-7c66-4b77-9f60-9256782a01b4",
  name: "Desk Calendar Kit",
  priceBand: "99",
  offerPrice: "149",
  originalPrice: "",
  brandingCharge: "",
  minOrderQuantity: "20",
  stock: "100",
  status: "draft",
  sortOrder: "1",
  badges: ["new-year-special", "made-up"],
  occasions: ["employees"],
  images: "/products/calendars-2027/design-1/1.webp",
  items: JSON.stringify([{ label: "2027 desk calendar", quantity: 1 }]),
};

test("kit form: valid input parses, blanks mean none, unknown badges are dropped", () => {
  const parsed = kitFormSchema.safeParse(validKit);
  assert.equal(parsed.success, true);
  if (!parsed.success) return;
  assert.equal(parsed.data.originalPrice, null);
  assert.equal(parsed.data.brandingCharge, null);
  assert.deepEqual(parsed.data.badges, ["new-year-special"]);
  assert.deepEqual(publishProblems(parsed.data), []);
});

test("kit form: a ₹99-tier kit must be priced at exactly ₹149, and original must exceed offer", () => {
  assert.equal(kitFormSchema.safeParse({ ...validKit, offerPrice: "159" }).success, false);
  assert.equal(kitFormSchema.safeParse({ ...validKit, originalPrice: "149" }).success, false);
  assert.equal(kitFormSchema.safeParse({ ...validKit, originalPrice: "199" }).success, true);
});

test("kit form: publishing needs contents and an image", () => {
  const parsed = kitFormSchema.parse({ ...validKit, images: "", items: "[]" });
  assert.deepEqual(publishProblems(parsed), ["add at least one item to the kit contents", "add at least one image"]);
});

test("both admin roles can manage campaigns", () => {
  assert.equal(roleCan("admin", "campaigns.manage"), true);
  assert.equal(roleCan("super_admin", "campaigns.manage"), true);
  assert.equal(roleCan(null, "campaigns.manage"), false);
});
