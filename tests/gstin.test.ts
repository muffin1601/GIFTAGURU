import { test } from "node:test";
import assert from "node:assert/strict";

import { isValidGstin, normalizeGstin } from "../lib/gstin.ts";

test("accepts valid GSTINs however they are typed", () => {
  for (const gstin of ["27AAPFU0939F1ZV", "29AAGCB7383J1Z4", "27aapfu0939f1zv", "27 AAPFU 0939 F1ZV", "27-AAPFU0939F-1ZV"]) {
    assert.ok(isValidGstin(gstin), gstin);
  }
});

test("rejects typos, wrong length and malformed numbers", () => {
  for (const gstin of [
    "27AAPFU0939F1ZW", // wrong check character
    "27AAPFU0939F1VZ", // transposed last two
    "27AAPFU0939F1Z", // 14 characters
    "27AAPFU0939F1ZVX", // 16 characters
    "2AAAPFU0939F1ZV", // state code not two digits
    "27AAPFU0939F0ZV", // entity number cannot be 0
    "27AAPFU0939F1XV", // 14th character must be Z
    "ABCDEFGHIJKLMNO",
    "",
  ]) {
    assert.ok(!isValidGstin(gstin), gstin);
  }
});

test("normalises case, spaces and hyphens", () => {
  assert.equal(normalizeGstin(" 27aapfu0939f1zv "), "27AAPFU0939F1ZV");
  assert.equal(normalizeGstin("27-AAPFU 0939F-1ZV"), "27AAPFU0939F1ZV");
});
