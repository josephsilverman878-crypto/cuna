// Ask Cuna and the saved search: the one place the server reads it.
//
// "The saved search" is what Browse starts from: the person's last search
// on Cuna, or, before they ever searched, the four "Looking for" boxes of
// their Profile read as a rental search (src/lib/searchPrefs.js decides).
//
//   loadPrefs(ctx)          reads it, with the person's OWN token, from their
//                           own row, under row-level security. The column
//                           list is PREF_COLUMNS and nothing else; what is
//                           copied out of the row is PREF_FIELDS and nothing
//                           else. No other table is read here.
//   savedSearchStatus(ctx)  the JSON of POST /api/chat { action: 'saved_search' }
//   prefsCard(ctx, opts)    the "Save this to your profile?" card, built from
//                           the server's own reading of the search tool call,
//                           never from the model's words
//
// Nothing here writes. The save is the person's tap, in their own browser
// (saveSearchPrefs() in src/lib/search.js). Nothing is read from the request
// body: a preference sent by a browser is not looked at. Only an error code
// is ever logged, never a row, a value or an account id.
//
// Behind AI_CHAT_PROFILE_ENABLED (chatProfileEnabled() in api/_ai-config.js),
// except the signed-out card, which reads no account at all.
import { userClient } from './_ai-store.js'
import { loadCity } from './_ai-city.js'
import { toFilters } from './_ai-search.js'
import { PREF_COLUMNS, PREF_FIELDS, PREF_FILTER_KEYS, PREFS_NOTE, prefsFromRow, prefsFromSearch, prefsToSearch, prefsLine } from '../src/lib/searchPrefs.js'

const NOT_READ = { ok: false, prefs: null }

// -> { ok: false, prefs: null }   signed out, a poster, no token, no client, or the read failed
//    { ok: true,  prefs: null }   no row, or nothing set
//    { ok: true,  prefs }
// Never throws.
export async function loadPrefs(ctx) {
  const actor = ctx?.actor
  if (actor?.kind !== 'user' || !actor.token || !actor.userId || ctx.role === 'poster') return NOT_READ
  try {
    const c = ctx.userDb || userClient(actor.token, ctx.env)   // ctx.userDb: the tests' stand-in
    if (!c) return NOT_READ
    const { data, error } = await c.from('renter_profiles').select(PREF_COLUMNS).eq('id', actor.userId).maybeSingle()
    if (error) {
      console.error('Saved search read failed:', String(error.code || 'error').slice(0, 40))
      return NOT_READ
    }
    if (!data) return { ok: true, prefs: null }
    const city = ctx.city || await loadCity(ctx.env)
    ctx.city = city
    return { ok: true, prefs: prefsFromRow(data, city.hoods.map(h => ({ id: h.id, name: h.name }))) }
  } catch (err) {
    console.error('Saved search read failed:', String(err?.code || err?.name || 'error').slice(0, 40))
    return NOT_READ
  }
}

// What the browser is told when it asks whether Ask Cuna uses the saved
// search (the switch is already known to be on). `on` is false whenever the
// row was not read, so the line on screen never claims more than the server
// does. Never throws.
export async function savedSearchStatus(ctx) {
  const r = await loadPrefs(ctx)
  return { ok: true, on: r.ok, prefs: r.ok ? r.prefs : null }
}

// Only the filter keys a card may carry (the tool's sqft_min stays behind).
function pick(filters) {
  const out = {}
  for (const k of PREF_FILTER_KEYS) if (filters?.[k] !== undefined) out[k] = filters[k]
  return out
}
// Two filter values as the chat's search reads them: lists in any order,
// everything else as text ("4500" is 4500).
function same(a, b) {
  if (Array.isArray(a) || Array.isArray(b)) return [...(a || [])].map(String).sort().join('|') === [...(b || [])].map(String).sort().join('|')
  return String(a ?? '') === String(b ?? '')
}
// The fields a search sets, in the order of PREF_FIELDS.
function fieldsSet(search) {
  return PREF_FIELDS.filter(k => (k === 'neighborhoods' ? search.neighborhoods.length > 0 : search.filters[k] !== undefined))
}

// "Save this to your profile?", or null. Called once, after the answer.
//   opts: { stopped, cards }   cards = this answer's cards so far
// The card is { type: 'prefs', visitor, search: { filters, neighborhoods: [{ id, name }] }, changed }
// with `filters` in the shape Browse saves (numbers, what is off left out).
// It is built from what Cuna's own search read on this message (turn.last,
// set by search_cuna_listings).
//
// No card: for a poster; when no Cuna search ran, or it set nothing a card
// can carry; when the answer was stopped; when this answer already carries
// a save-a-search card (one such question per answer).
//   Signed out:  the card with `visitor: true`. The browser draws one line,
//                "Sign up to save this search." Not behind the switch, and
//                it reads no account.
//   Signed in:   only with the switch on and the saved search read for this
//                message (so not after "Start fresh", and not in a chat
//                about one Cuna). With nothing saved yet the card carries
//                the search. Otherwise it carries the SAVED search with only
//                what changed laid over it, so saving a new price never
//                drops the saved bedrooms or neighborhoods. Nothing changed:
//                no card. Offered once per chat for the same thing
//                (ctx.pastNotes: the notes of the earlier answers).
export function prefsCard(ctx, { stopped = false, cards = [] } = {}) {
  const last = ctx?.turn?.last
  if (stopped || !last || ctx.role === 'poster') return null
  if (cards.some(c => c?.type === 'action' && c.action === 'save_search')) return null
  const read = {
    filters: pick(last.filters),
    neighborhoods: (Array.isArray(last.neighborhoods) ? last.neighborhoods : []).map(h => ({ id: h.id, name: h.name })),
  }
  // The same search, checked: null when it holds nothing but "rent" (the
  // default), which is something to save only over a saved "buy".
  const asked = prefsFromSearch(read)
  if (Object.keys(read.filters).length === 0 && !asked) return null

  if (ctx.actor?.kind !== 'user') {
    if (!asked) return null
    const search = prefsToSearch(asked)
    return { type: 'prefs', visitor: true, search, changed: fieldsSet(search) }
  }
  if (!ctx.profileOn || !ctx.prefsLoaded) return null

  let search
  let changed
  if (!ctx.prefs) {
    if (!asked) return null
    search = prefsToSearch(asked)
    changed = fieldsSet(search)
  } else {
    const saved = prefsToSearch(ctx.prefs)
    // The saved search as the chat's search would read it, so its coarser
    // steps (bedrooms up to 4, baths 1 / 1.5 / 2 / 3) never look like a change.
    const savedRead = toFilters({
      ...saved.filters,
      listing_type: saved.filters.listing_type === 'sale' ? 'sale' : 'rent',
      amenities: saved.filters.amenities || [],
      pets: saved.filters.pets || [],
    })
    // A key the search did not set is not a change.
    changed = PREF_FILTER_KEYS.filter(k => read.filters[k] !== undefined && !same(read.filters[k], savedRead[k]))
    const places = asked ? asked.neighborhoods : []
    const newPlaces = places.length > 0 && !same(places.map(h => h.id), saved.neighborhoods.map(h => h.id))
    if (newPlaces) changed.push('neighborhoods')
    if (changed.length === 0) return null
    const filters = { ...saved.filters }
    for (const k of changed) {
      if (k === 'neighborhoods') continue
      const v = read.filters[k]
      if (k === 'listing_type') {
        if (v === 'sale') filters.listing_type = 'sale'
        else delete filters.listing_type
      } else filters[k] = Array.isArray(v) ? [...v] : Number(v)
    }
    // The result must still be a search that can find something. A saved
    // monthly rent means nothing for a sale (and a sale price nothing for a
    // rental): rent <-> buy drops a saved price the person did not just give.
    // A new price that crosses the saved one drops the saved one.
    if (changed.includes('listing_type')) {
      for (const k of ['price_min', 'price_max']) if (!changed.includes(k)) delete filters[k]
    }
    if (filters.price_min != null && filters.price_max != null && Number(filters.price_min) > Number(filters.price_max)) {
      if (!changed.includes('price_min')) delete filters.price_min
      else if (!changed.includes('price_max')) delete filters.price_max
    }
    const next = prefsFromSearch({ filters, neighborhoods: newPlaces ? places : saved.neighborhoods })
    if (!next) return null
    search = prefsToSearch(next)
    if (JSON.stringify(search) === JSON.stringify(prefsToSearch(prefsFromSearch(saved)))) return null
  }
  const summary = prefsLine(prefsFromSearch(search), { lead: false })
  if (!summary) return null
  if (String(ctx.pastNotes || '').includes(PREFS_NOTE + summary + ' (saved')) return null
  return { type: 'prefs', visitor: false, search, changed }
}
