import test from "node:test";
import assert from "node:assert/strict";
import { campaignBand, campaignMinimum, checkKitQuantity, quoteKitOrder } from "../lib/campaign/engine.ts";
import { indianMobile, popupSettingsSchema } from "../lib/campaign/popup.ts";
import { kitFormSchema } from "../lib/validations/campaign.ts";
import { leadSchema } from "../lib/validations/lead.ts";

for (const [price, minimum, subtotal] of [[99, 20, 1980], [149, 10, 1490], [199, 10, 1990]]) {
  test(`${price} offer requires ${minimum} pieces and has ${subtotal} minimum product value`, () => {
    assert.equal(campaignMinimum(price), minimum);
    assert.equal(checkKitQuantity({ quantity: minimum - 1, minimum: campaignMinimum(price), maxDirect: 99, available: 100 }).ok, false);
    assert.equal(checkKitQuantity({ quantity: minimum, minimum: campaignMinimum(price), maxDirect: 99, available: minimum - 1 }).ok, false);
    const quote = quoteKitOrder({ kit: { offerPrice: price, originalPrice: null, brandingCharge: null }, quantity: minimum, withBranding: false, gstRatePercent: 18, shippingCharge: 99, freeShippingThreshold: 5000 });
    assert.equal(quote.productSubtotal, subtotal);
    assert.ok(quote.total > subtotal);
  });
  test(`admin cannot save inconsistent ${price} offer prices or MOQ`, () => {
    const kit = { id: "7f4af9f3-7c66-4b77-9f60-9256782a01b4", name: "New Year kit", priceBand: price, offerPrice: price, minOrderQuantity: minimum, originalPrice: "", brandingCharge: "", stock: 100, status: "draft", items: "[]", images: "" };
    assert.equal(kitFormSchema.safeParse(kit).success, true);
    assert.equal(kitFormSchema.safeParse({ ...kit, minOrderQuantity: minimum - 1 }).success, false);
    assert.equal(kitFormSchema.safeParse({ ...kit, offerPrice: price - 1 }).success, false);
  });
}

test("legacy campaign bands map to the same current selling prices", () => {
  assert.equal(campaignBand(129), 149);
  assert.equal(campaignBand(159), 199);
  assert.equal(campaignBand(999), null);
});

test("Indian mobile validation normalizes country codes and rejects malformed numbers", () => {
  for (const phone of ["9876543210", "+91 98765 43210", "0091-9876543210", "(91) 9876543210"]) assert.equal(indianMobile(phone), "+919876543210");
  for (const phone of ["5876543210", "+1 9876543210", "987654321", "98765432100", "98765abc10"]) assert.equal(indianMobile(phone), null);
});

test("popup defaults to seven seconds and admin delay stays within 5-10 seconds", () => {
  assert.equal(popupSettingsSchema.parse({}).delaySeconds, 7);
  for (const delaySeconds of [5, 7, 10]) assert.equal(popupSettingsSchema.safeParse({ delaySeconds }).success, true);
  for (const delaySeconds of [0, 4, 11, 7.5]) assert.equal(popupSettingsSchema.safeParse({ delaySeconds }).success, false);
});

test("lead attribution preserves consent and UTM fields and rejects invalid email", () => {
  const input = { source: "Giftaguru New Year 2027 Offer Page", name: "Guest (name not provided)", phone: "+919876543210", email: "visitor@example.com", message: "Please help with New Year gifts.", campaign: { slug: "new-year-2027", popup: true, marketingConsent: false, landingUrl: "https://giftaguru.com/new-year-2027", utm: { utm_source: "test" } } };
  const parsed = leadSchema.parse(input);
  assert.equal(parsed.campaign?.marketingConsent, false);
  assert.deepEqual(parsed.campaign?.utm, { utm_source: "test" });
  assert.equal(leadSchema.safeParse({ ...input, email: "bad-email" }).success, false);
});
