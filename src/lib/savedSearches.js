import { supabase } from './supabase'
import { filtersForServer, filtersForAlerts } from './search'

// Saved searches (public.saved_searches, 42-wave1-search.sql). Own rows only,
// up to 20 per user (database trigger). A new active listing that matches
// one writes a notification (kind 'saved_search') for its owner; the daily
// digest emails those only when SAVED_SEARCH_EMAILS_ENABLED=true.
//
// Shape: { id, name, filters, neighborhood_ids, area_geojson, created_at, updated_at }

const COLUMNS = 'id, name, filters, neighborhood_ids, area_geojson, created_at, updated_at'

// Which of the newer filter keys the alert matcher in the database
// understands: a Set of 'beds_max' and / or 'move_in'. Asked once per page
// load, and only when a search that has one of them is being saved. Before
// the owner's script 73 the function does not exist: the call fails
// quietly and the answer is an empty Set, which is kept, so the missing
// function is asked for once. Never throws.
let keysAsked = null
export function alertKeys() {
  if (!keysAsked) {
    keysAsked = (async () => {
      try {
        const { data, error } = await supabase.rpc('saved_search_alert_keys')
        if (error || !Array.isArray(data)) return new Set()
        return new Set(data.filter(k => typeof k === 'string'))
      } catch {
        return new Set()
      }
    })()
  }
  return keysAsked
}

// The filters as a saved search stores them. A search with a bedroom top or
// a move-in date first asks what alerts understand and stores only that
// (filtersForAlerts), so an alert never promises a match it cannot make.
// Any other search costs no extra request.
async function filtersToStore(filters) {
  const all = filtersForServer(filters)
  if (all.beds_max === undefined && all.move_in === undefined) return all
  return filtersForAlerts(filters, await alertKeys())
}

export async function listSavedSearches(userId) {
  return supabase
    .from('saved_searches')
    .select(COLUMNS)
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
}

export async function createSavedSearch(userId, { name, filters, neighborhoodIds, area }) {
  const stored = await filtersToStore(filters)
  return supabase
    .from('saved_searches')
    .insert({
      user_id: userId,
      name: String(name || '').trim().slice(0, 80),
      filters: stored,
      neighborhood_ids: neighborhoodIds || [],
      area_geojson: area || null,
    })
    .select(COLUMNS)
    .single()
}

export async function updateSavedSearch(userId, id, patch) {
  const row = {}
  if (patch.name !== undefined) row.name = String(patch.name || '').trim().slice(0, 80)
  if (patch.filters !== undefined) row.filters = await filtersToStore(patch.filters)
  if (patch.neighborhoodIds !== undefined) row.neighborhood_ids = patch.neighborhoodIds || []
  if (patch.area !== undefined) row.area_geojson = patch.area || null
  return supabase
    .from('saved_searches')
    .update(row)
    .eq('id', id)
    .eq('user_id', userId)
    .select(COLUMNS)
    .single()
}

export async function deleteSavedSearch(userId, id) {
  return supabase
    .from('saved_searches')
    .delete()
    .eq('id', id)
    .eq('user_id', userId)
}

export async function getSavedSearch(userId, id) {
  return supabase
    .from('saved_searches')
    .select(COLUMNS)
    .eq('id', id)
    .eq('user_id', userId)
    .maybeSingle()
}
