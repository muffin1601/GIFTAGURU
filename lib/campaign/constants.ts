/**
 * Plain constants shared by server code and client components. Kept out of
 * any "use client" module: a value exported from one is a client reference on
 * the server, not the value itself.
 */

/** Lead `source` for every New Year campaign enquiry (CRM and admin filter on it). */
export const CAMPAIGN_LEAD_SOURCE = "New Year Gifts 2027";
/** Every source label ever used by this campaign, so lead counts stay continuous across the rename. */
export const CAMPAIGN_LEAD_SOURCES = [CAMPAIGN_LEAD_SOURCE, "New Year 2027 Mega Sale", "Giftaguru New Year 2027 Offer Page"];
