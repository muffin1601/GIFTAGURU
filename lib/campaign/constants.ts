/**
 * Plain constants shared by server code and client components. Kept out of
 * any "use client" module: a value exported from one is a client reference on
 * the server, not the value itself.
 */

/** Lead `source` for every New Year campaign enquiry (CRM and admin filter on it). */
export const CAMPAIGN_LEAD_SOURCE = "New Year 2027 Mega Sale";
