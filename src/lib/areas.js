import { supabase } from './supabase'

// Neighborhood areas (public.neighborhoods, 42-wave1-search.sql): NYC's 2020
// Neighborhood Tabulation Areas trimmed around Cuna's own street-drawn areas.
// kind = 'neighborhood' | 'park' | 'airport' | 'cemetery' | 'other'. Only
// kind 'neighborhood' appears in lists, filters and search; the others are
// drawn on the map so it reads as a map, and never match a listing.
//
// The shapes come back as one ~500 KB FeatureCollection (simplified
// geometries) from the neighborhoods_geojson RPC and are cached for the
// session. The lightweight list (no shapes) is a plain table read.

const SHAPES_KEY = 'cuna:areas:v1'
let shapesMemo = null
let listMemo = null
let codesMemo = null
let codesAsking = null
let codesFailed = 0

export const BOROUGHS = ['Manhattan', 'Brooklyn', 'Queens', 'Bronx', 'Staten Island']

function byBoroughThenName(a, b) {
  const bi = BOROUGHS.indexOf(a.borough) - BOROUGHS.indexOf(b.borough)
  return bi !== 0 ? bi : a.name.localeCompare(b.name)
}

// [{ id, slug, name, borough, kind }] for kind = neighborhood, grouped-ready.
export async function listNeighborhoods() {
  if (listMemo) return listMemo
  const { data, error } = await supabase
    .from('neighborhoods')
    .select('id, slug, name, borough, kind, area_km2')
    .eq('kind', 'neighborhood')
  if (error) throw error
  listMemo = (data || []).sort(byBoroughThenName)
  return listMemo
}

// The city's own area code of each neighborhood, { [id]: 'BK0601' }, for
// grouping the list by planning district (src/lib/areaGroups.js). Only rows
// that came from the city's 2020 file carry one; Cuna's own areas are placed
// by name there.
//
// A SEPARATE read on purpose, so the shared list above can never break on
// it. It never throws: any error gives null, and the list is then shown A
// to Z with no groups. A good answer is kept for the page's life; a failed
// read is tried once more at most.
export async function listAreaCodes() {
  if (codesMemo) return codesMemo
  if (codesAsking) return codesAsking
  if (codesFailed >= 2) return null
  codesAsking = (async () => {
    try {
      const { data, error } = await supabase
        .from('neighborhoods')
        .select('id, source, source_id')
        .eq('kind', 'neighborhood')
      if (error) throw error
      const codes = {}
      for (const row of data || []) {
        if (row && row.source === 'nyc_dcp_nta2020' && typeof row.source_id === 'string' && row.source_id) codes[row.id] = row.source_id
      }
      codesMemo = codes
      return codes
    } catch (error) {
      codesFailed += 1
      console.warn('listAreaCodes: the area codes did not load, so neighborhoods are listed A to Z', error?.message || error)
      return null
    } finally {
      codesAsking = null
    }
  })()
  return codesAsking
}

// { geojson, all, byId } with every kind; `all` is the properties list.
export async function loadAreaShapes() {
  if (shapesMemo) return shapesMemo
  try {
    const raw = sessionStorage.getItem(SHAPES_KEY)
    if (raw) {
      shapesMemo = hydrate(JSON.parse(raw))
      return shapesMemo
    }
  } catch { /* storage unavailable; fall through to the network */ }
  const { data, error } = await supabase.rpc('neighborhoods_geojson')
  if (error) throw error
  shapesMemo = hydrate(data)
  try { sessionStorage.setItem(SHAPES_KEY, JSON.stringify(data)) } catch { /* too big for this browser; fine */ }
  return shapesMemo
}

function hydrate(geojson) {
  const all = (geojson?.features || []).map(f => f.properties)
  const byId = new Map(all.map(a => [a.id, a]))
  return { geojson, all, byId }
}

// Groups a neighborhood list by borough, in borough order.
export function groupByBorough(list) {
  const groups = new Map()
  for (const b of BOROUGHS) groups.set(b, [])
  for (const n of list) {
    if (!groups.has(n.borough)) groups.set(n.borough, [])
    groups.get(n.borough).push(n)
  }
  return [...groups.entries()].filter(([, items]) => items.length > 0)
}

// Resolves typed names (the old renter_profiles.neighborhoods list) to ids.
export function idsForNames(list, names) {
  const wanted = new Set((names || []).map(n => String(n || '').trim().toLowerCase()).filter(Boolean))
  if (wanted.size === 0) return []
  return list.filter(n => wanted.has(n.name.toLowerCase())).map(n => n.id)
}
