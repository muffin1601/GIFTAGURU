/**
 * Indian GST identification number (GSTIN) helpers, shared by the checkout
 * form and the create-order route so both apply the same rule.
 *
 * A GSTIN is 15 characters: 2-digit state code, the 10-character PAN, an
 * entity number (1-9 or A-Z), the letter Z, and a check character computed
 * from the first 14. Checking that character catches almost every typo.
 */
const CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** Uppercases and strips spaces and hyphens, the usual ways people type it. */
export function normalizeGstin(value: string): string {
  return value.toUpperCase().replace(/[\s-]+/g, "");
}

function checkCharacter(first14: string): string {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const product = CHARS.indexOf(first14[i]) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return CHARS[(36 - (sum % 36)) % 36];
}

/** True for a structurally valid GSTIN whose check character matches. */
export function isValidGstin(value: string): boolean {
  const gstin = normalizeGstin(value);
  return GSTIN_PATTERN.test(gstin) && checkCharacter(gstin.slice(0, 14)) === gstin[14];
}

export const GSTIN_ERROR = "Enter a valid 15-character GST number (for example 27AAPFU0939F1ZV), or leave it blank.";
