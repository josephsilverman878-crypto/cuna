import { supabase } from './supabase'
import { adminRpcPage } from './bigReads.js'

// Suspicious-listing flags (public.listing_flags, 46-wave4-broker-tools.sql).
// The database writes them from a trigger when a listing goes live with a
// price under half the area median (5+ comparable live listings) or a photo
// already used by another poster. Admins list and resolve them through two
// SECURITY DEFINER functions that check is_admin themselves.
//
// 68-no-fake-listings.sql (a draft until Joseph runs it) adds four kinds,
// written by its own trigger from the checks in src/lib/listingRisk.js, and
// "holds": a risky listing from a poster who is not yet established waits off market until
// an admin approves it (admin_listing_holds / admin_decide_hold). The client
// never writes a flag or a hold; it only reads them through these functions.

export const FLAG_KINDS = {
  low_price: 'Price far below the area',
  reused_photos: 'Photo matches another listing',
  scam_wording: 'Wording to check in the description',
  contact_details: 'Link in the description',
  duplicate_address: 'Same address and unit as another poster',
  posting_burst: 'Many new listings in one day',
}

export function flagLabel(kind) {
  return FLAG_KINDS[kind] || kind
}

// The newest `limit` rows (one screen of 200 unless "Show more" asked for
// more) and the database's own total.
// -> { data, error, count }
export async function adminListFlags(open = true, limit) {
  return adminRpcPage(supabase, 'admin_listing_flags', { p_open: open }, { limit })
}

export async function adminResolveFlag(id, note) {
  return supabase.rpc('admin_resolve_flag', { p_id: id, p_note: note || null })
}

// Listings held for a look before they go live (68), oldest first, with the
// description, price and open flags an admin needs to decide. Before 68 is
// applied the function does not exist: isMissingFunction(error) is true and
// src/components/admin/AdminHolds.jsx shows nothing.
// -> { data, error, count }
export async function adminListHolds(open = true, limit) {
  return adminRpcPage(supabase, 'admin_listing_holds', { p_open: open }, { limit })
}

// approve: the listing goes Active (if nothing else stops it). refuse: it
// stays off market and cannot be made Active again.
export async function adminDecideHold(id, approve, note) {
  return supabase.rpc('admin_decide_hold', { p_id: id, p_approve: Boolean(approve), p_note: note || null })
}

// PostgREST's "no such function" (PGRST202), or Postgres's own (42883).
export function isMissingFunction(error) {
  return error?.code === 'PGRST202' || error?.code === '42883'
}

// The unique index listings_one_live_per_address_idx refuses a second
// Active / In-contract listing at the same address line (unit included).
export function isDuplicateAddressError(error) {
  return error?.code === '23505' && /listings_one_live_per_address_idx/.test(error.message || '')
}

export const DUPLICATE_ADDRESS_MESSAGE =
  'A live listing already exists on Cuna for this address and unit. If it is yours, edit that listing instead of posting it again.'
