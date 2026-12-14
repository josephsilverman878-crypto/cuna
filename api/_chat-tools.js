// Ask Cuna: the tools the model may call, and what each one really does.
//
// A tool never acts for the person. It reads Cuna's data, or it puts a card
// on the screen. Saving a listing, saving a search and sending a tour
// request happen only in the browser, through the existing paths, after
// the person taps Confirm on the card (propose_action only draws the card).
//
// Every tool returns { text, cards, facts }:
//   text   what the model reads back (also the grounding facts for the
//          dollar-figure check)
//   cards  what the browser draws, built from Cuna's own rows, never from
//          the model's words
import { publicClient, userClient, newRequestId } from './_ai-store.js'
import { loadCity, figuresFor, BOUNDARY_NOTE } from './_ai-city.js'
import { matches, listingLine } from './_ai-recommend.js'
import { toFilters, matchNeighborhoods, AMENITIES } from './_ai-search.js'
import { rankCandidates, normalizeCriteria, resolvePlace } from './_ai-guide.js'
import { listingFacts } from './_ai-listing-qa.js'
import { HELP_TEXT } from './_ai-help.js'
import { fillNotes } from './_ai-fill.js'
import { draft } from './_ai-draft.js'
import { webCards } from './_chat-check.js'
import { cardToken, outsideOn } from './_outside.js'
import { nearbyFor, SCHOOL_LIST_SCHOOL_YEAR } from '../src/lib/neighborhoodNearby.js'
import { checkupItems } from '../src/lib/listingCheckup.js'
import { CONTACT } from '../src/lib/helpContent.js'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const LISTING_COLUMNS = 'id, address, neighborhood, neighborhood_id, listing_type, property_type, price, net_effective_price, bedrooms, bathrooms, sqft, amenities, pets_policy, available_date, months_free, lease_term_months, photos, created_at, listed_at'
const SORTS = ['newest', 'price_asc', 'price_desc', 'net_asc', 'sqft_desc', 'updated']
const PETS = ['allowed', 'cats_only', 'none']

// ---------------------------------------------------------------- schemas
const filterProps = {
  listing_type: { type: 'string', enum: ['rent', 'sale'], description: 'Rent or buy. Set only if the person said which.' },
  price_min: { type: 'number', description: 'Lowest price in whole dollars (monthly rent, or sale price).' },
  price_max: { type: 'number', description: 'Highest price in whole dollars.' },
  beds_min: { type: 'number', description: 'Fewest bedrooms. A studio is 0.' },
  baths_min: { type: 'number' },
  sqft_min: { type: 'number' },
  amenities: { type: 'array', items: { type: 'string', enum: AMENITIES }, description: 'Only amenities the person named.' },
  pets: { type: 'array', items: { type: 'string', enum: PETS }, description: '"allowed" for a dog or pets in general, "cats_only" for a cat.' },
  neighborhoods: { type: 'array', items: { type: 'string' }, description: 'Neighborhood names as the person wrote them, for example "Astoria".' },
  subway_lines: { type: 'array', items: { type: 'string' }, description: 'Subway lines the person wants to be near, for example ["L"]. Matches neighborhoods with a station on that line inside them.' },
}

const SEARCH_LISTINGS = {
  name: 'search_cuna_listings',
  description: 'Search the active home listings posted on Cuna. Call this whenever the person asks for homes, apartments or listings, and again whenever their criteria change. Set only the filters the person asked for. The matching listings are shown to the person as cards automatically, so do not repeat their details in your reply; say in a sentence or two how they fit, or that nothing matched. Only listings returned by this tool exist on Cuna.',
  input_schema: { type: 'object', properties: { ...filterProps, limit: { type: 'integer', description: 'How many cards to show, 1 to 6. Default 4.' } }, additionalProperties: false },
}

const NEIGHBORHOOD_FACTS = {
  name: 'neighborhood_facts',
  description: "Cuna's data on New York City neighborhoods: reference rent ranges and recorded sale prices with their source and as-of period, the subway lines inside each neighborhood, public schools and school districts, hospitals, and how many homes are listed on Cuna there. Use it for any question about a neighborhood or about where to look. Either name neighborhoods, or leave `neighborhoods` empty and give `find` criteria to have Cuna rank neighborhoods on what the person stated. The neighborhoods are shown to the person as cards with their sources; use only figures this tool returns, with their source.",
  input_schema: {
    type: 'object',
    properties: {
      mode: { type: 'string', enum: ['rent', 'buy'], description: 'Renting or buying. Default rent.' },
      neighborhoods: { type: 'array', items: { type: 'string' }, description: 'Neighborhood names to look up (up to 5).' },
      find: {
        type: 'object',
        description: 'Criteria for ranking neighborhoods when none is named. Set only what the person stated.',
        properties: {
          budget_max: { type: 'number', description: 'Monthly rent or purchase budget in dollars.' },
          bedrooms: { type: 'string', enum: ['studio', '1', '2', '3+'] },
          commute_to: { type: 'string', description: 'Where they need to get to, as they wrote it: "Midtown", "Grand Central", an address.' },
          boroughs: { type: 'array', items: { type: 'string', enum: ['Manhattan', 'Brooklyn', 'Queens', 'Bronx', 'Staten Island'] } },
          lines: { type: 'array', items: { type: 'string' }, description: 'Subway lines they want.' },
          wants: { type: 'array', items: { type: 'string', enum: ['quiet', 'lively', 'nightlife', 'dining', 'green_space', 'walkable', 'transit', 'car_friendly'] } },
        },
        additionalProperties: false,
      },
      topics: { type: 'array', items: { type: 'string', enum: ['prices', 'subway', 'schools', 'hospitals', 'listings'] }, description: 'What the person asked about. Schools and hospitals are listed only when asked for.' },
    },
    additionalProperties: false,
  },
}

const SET_SEARCH = {
  name: 'set_search',
  description: "Offer to set the person's search in the Cuna feed (filters, neighborhoods, sort). Shows a card with the search and a button; the feed changes only when they tap it. Use it when the person asks to set, change or apply filters, or to browse an area.",
  input_schema: { type: 'object', properties: { ...filterProps, sort: { type: 'string', enum: SORTS } }, additionalProperties: false },
}

const PROPOSE_ACTION = {
  name: 'propose_action',
  description: 'Offer one action for the person to confirm: save a Cuna listing, save a search (Cuna then alerts them when a matching home is posted), or send a tour request for a Cuna listing. This only shows a confirmation card that says exactly what will happen. Nothing is saved or sent until the person taps Confirm, so never say something was saved or sent. Use listing ids only from search_cuna_listings results or the listing in context. Never for a home found on the web.',
  input_schema: {
    type: 'object',
    properties: {
      action: { type: 'string', enum: ['save_listing', 'save_search', 'tour_request'] },
      listing_id: { type: 'string', description: 'For save_listing and tour_request: the Cuna listing id.' },
      search: { type: 'object', description: 'For save_search: the criteria the person stated.', properties: filterProps, additionalProperties: false },
      message: { type: 'string', description: 'For tour_request: an optional short note to the agent, in the person\'s own words.' },
    },
    required: ['action'],
    additionalProperties: false,
  },
}

const SHOW_WEB_LISTINGS = {
  name: 'show_web_listings',
  description: 'Show homes you found with web_search as link cards. Call it after searching, with only homes that appeared in the search results of this message. Give each home\'s basics exactly as the source states them. A card whose url is not one of this message\'s search results is dropped. Do not describe these homes in your reply beyond a sentence: the cards carry the price, size, area and the link.',
  input_schema: {
    type: 'object',
    properties: {
      listings: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            url: { type: 'string', description: 'The search result\'s URL, copied exactly.' },
            price: { type: 'string', description: 'As the source states it, for example "$3,900/mo".' },
            beds: { type: 'string', description: 'As the source states it, for example "2 bed, 1 bath".' },
            area: { type: 'string', description: 'Neighborhood or area as the source states it.' },
            kind: { type: 'string', enum: ['rent', 'sale'] },
          },
          required: ['url', 'price'],
          additionalProperties: false,
        },
      },
    },
    required: ['listings'],
    additionalProperties: false,
  },
}

const POSTING_HELP = {
  name: 'posting_help',
  description: "Cuna's Help page and the rules the posting forms enforce. Call it before answering any question about posting, editing or managing a listing on Cuna, verification, fees, photos or statuses, and answer only from what it returns.",
  input_schema: { type: 'object', properties: {}, additionalProperties: false },
}
const FILL_FROM_NOTES = {
  name: 'fill_from_notes',
  description: "Read the notes about a home that the poster pasted in their latest message and turn them into Post-a-listing form fields. Takes no input: Cuna reads the notes straight from the poster's message. Shows a card with every field found and a button that opens the form filled in. Nothing is posted or saved.",
  input_schema: { type: 'object', properties: {}, additionalProperties: false },
}
const DRAFT_DESCRIPTION = {
  name: 'draft_description',
  description: 'Draft a listing description from facts the poster gave in this chat. Pass only what they stated. Shows the draft in a card they can copy.',
  input_schema: {
    type: 'object',
    properties: {
      listing_type: { type: 'string', enum: ['rent', 'sale'] }, property_type: { type: 'string' }, neighborhood: { type: 'string' },
      bedrooms: { type: 'number' }, bathrooms: { type: 'number' }, sqft: { type: 'number' }, price: { type: 'number' },
      available_date: { type: 'string', description: 'YYYY-MM-DD' }, lease_term_months: { type: 'number' }, months_free: { type: 'number' },
      pets_policy: { type: 'string', enum: PETS }, amenities: { type: 'array', items: { type: 'string', enum: AMENITIES } },
    },
    additionalProperties: false,
  },
}
const LISTING_CHECKUP = {
  name: 'listing_checkup',
  description: "Check one of the poster's own listings for what is missing or weak (photos, fees, price against the area, wording). Without listing_id it returns the poster's listings so you can ask which one.",
  input_schema: { type: 'object', properties: { listing_id: { type: 'string' } }, additionalProperties: false },
}

// The tool list for one kind of person. It is the same on every request of
// that kind, in the same order, so the prompt cache holds.
export function toolsFor({ role, webSearch }) {
  const tools = role === 'poster'
    ? [POSTING_HELP, FILL_FROM_NOTES, DRAFT_DESCRIPTION, LISTING_CHECKUP, NEIGHBORHOOD_FACTS, SEARCH_LISTINGS]
    : [SEARCH_LISTINGS, NEIGHBORHOOD_FACTS, SET_SEARCH, PROPOSE_ACTION]
  if (webSearch) {
    tools.push(SHOW_WEB_LISTINGS)
    // Anthropic's server tool. Search results only: no page is ever fetched.
    // max_uses counts across the whole turn, tool round-trips included.
    tools.push({
      type: 'web_search_20250305', name: 'web_search', max_uses: 3,
      user_location: { type: 'approximate', city: 'New York', region: 'New York', country: 'US', timezone: 'America/New_York' },
    })
  }
  return tools
}

export const STATUS_LINES = {
  search_cuna_listings: 'Looking through Cuna listings',
  neighborhood_facts: "Checking Cuna's neighborhood data",
  set_search: 'Setting up your search',
  propose_action: 'Preparing a confirmation',
  show_web_listings: 'Checking the links',
  web_search: 'Searching the web',
  posting_help: 'Reading the posting rules',
  fill_from_notes: 'Reading your notes',
  draft_description: 'Drafting a description',
  listing_checkup: 'Checking the listing',
}

// ---------------------------------------------------------------- helpers
function money(n) { return '$' + Math.round(Number(n)).toLocaleString('en-US') }
function clean(v, max) { return String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max) }
function names(v) { return (Array.isArray(v) ? v : []).map(x => clean(x, 60)).filter(Boolean).slice(0, 8) }

function listingCard(l) {
  return {
    id: l.id, address: clean(l.address, 120), neighborhood: clean(l.neighborhood, 60), listing_type: l.listing_type === 'sale' ? 'sale' : 'rent',
    price: Number(l.price), net_effective_price: Number(l.months_free) > 0 && l.net_effective_price ? Number(l.net_effective_price) : null,
    bedrooms: l.bedrooms, bathrooms: l.bathrooms, sqft: l.sqft || null,
    photo: Array.isArray(l.photos) && /^https:\/\//.test(String(l.photos[0] || '')) ? l.photos[0] : null,
    // The card's photo arrows: Cuna's own photo addresses, https only, at most 8.
    photos: cardPhotos(l.photos),
    listed_at: l.listed_at || l.created_at || null,
  }
}

const MAX_CARD_PHOTOS = 8
function cardPhotos(photos) {
  const out = []
  for (const p of Array.isArray(photos) ? photos : []) {
    if (typeof p !== 'string' || !/^https:\/\/\S+$/.test(p) || out.includes(p)) continue
    out.push(p)
    if (out.length >= MAX_CARD_PHOTOS) break
  }
  return out
}

// Filters from the model -> the feed's own filter shape plus matched
// neighborhoods. Lines widen to the neighborhoods with a station on them.
async function readCriteria(ctx, input) {
  const city = ctx.city || await loadCity(ctx.env)
  const filters = toFilters({ ...input, amenities: input.amenities || [], pets: input.pets || [] })
  const { matched, unmatched } = matchNeighborhoods(names(input.neighborhoods), city.hoods)
  const lines = names(input.subway_lines).map(s => s.toUpperCase().replace(/\s*(TRAIN|LINE)$/, '').trim()).filter(s => /^[A-Z0-9]{1,3}$/.test(s))
  const lineHoods = lines.length ? city.hoods.filter(h => h.lines.some(l => lines.includes(l))) : []
  return { city, filters, matched, unmatched, lines, lineHoods }
}

function criteriaWords(c) {
  const f = c.filters
  const out = []
  if (f.listing_type) out.push(f.listing_type === 'sale' ? 'to buy' : 'to rent')
  if (f.price_min) out.push(`at least ${money(f.price_min)}`)
  if (f.price_max) out.push(`up to ${money(f.price_max)}`)
  if (f.beds_min !== undefined) out.push(f.beds_min === '0' ? 'studio or larger' : `${f.beds_min}+ bedrooms`)
  if (f.baths_min) out.push(`${f.baths_min}+ baths`)
  if (f.sqft_min) out.push(`${f.sqft_min}+ square feet`)
  if (f.amenities?.length) out.push(f.amenities.join(', '))
  if (f.pets?.length) out.push('pets: ' + f.pets.join(', '))
  if (c.matched.length) out.push('in ' + c.matched.map(m => m.name).join(', '))
  if (c.lines.length) out.push('near the ' + c.lines.join(', ') + ' line' + (c.lines.length > 1 ? 's' : ''))
  return out.join('; ') || 'no filters'
}

// ---------------------------------------------------------------- renters
async function searchListings(ctx, input) {
  const c = await readCriteria(ctx, input)
  const db = ctx.db || publicClient(ctx.env)
  const { data, error } = await db.from('listings').select(LISTING_COLUMNS).eq('status', 'active').order('created_at', { ascending: false }).limit(300)
  if (error) return { text: 'The listings could not be read just now. Tell the person to try again in a moment.', cards: [] }
  const hoodIds = c.matched.map(m => m.id)
  const lineIds = new Set(c.lineHoods.map(h => h.id))
  const fit = (data || []).filter(l => matches(l, c.filters, hoodIds) && (c.lines.length === 0 || lineIds.has(l.neighborhood_id)))
  const notes = []
  if (c.unmatched.length) notes.push(`Not a Cuna neighborhood name, so not used: ${c.unmatched.join(', ')}.`)
  if (c.lines.length) notes.push(`"Near the ${c.lines.join(', ')}" means: in a neighborhood with a ${c.lines.join(' or ')} station inside its boundary (${c.lineHoods.length} neighborhoods).`)
  if (fit.length === 0) {
    return {
      text: `Searched Cuna for: ${criteriaWords(c)}.\nNo active listing on Cuna matches. ${notes.join(' ')}\nSay so plainly. Do not suggest any Cuna listing.` +
        (ctx.webSearch ? ' You may search the web for homes on other sites and show them with show_web_listings.' : '') +
        (ctx.role === 'poster' ? '' : ' Then offer: "Want an alert when a match is posted on Cuna?" (propose_action with action save_search, if they say yes).'),
      cards: [],
    }
  }
  const limit = Math.min(6, Math.max(1, Math.round(Number(input.limit)) || 4))
  const shown = fit.slice(0, limit)
  const lines = shown.map((l, i) => listingLine('L' + (i + 1), l) + ` | id ${l.id}`)
  return {
    text: `Searched Cuna for: ${criteriaWords(c)}.\n${fit.length} active listing${fit.length === 1 ? '' : 's'} match${fit.length === 1 ? 'es' : ''}; ${shown.length} ${shown.length === 1 ? 'is' : 'are'} shown to the person as cards, newest first:\n${lines.join('\n')}\n${notes.join(' ')}\nSource: Cuna listings, read just now.`,
    cards: [{ type: 'listings', items: shown.map(listingCard), total: fit.length }],
  }
}

async function neighborhoodFacts(ctx, input) {
  const city = ctx.city || await loadCity(ctx.env)
  const mode = input.mode === 'buy' ? 'buy' : 'rent'
  const topics = new Set(Array.isArray(input.topics) ? input.topics : [])
  const asked = names(input.neighborhoods).slice(0, 5)
  let rows = []
  let dest = null
  let criteria = null
  const notes = []
  if (asked.length) {
    const { matched, unmatched } = matchNeighborhoods(asked, city.hoods)
    const byId = new Map(city.hoods.map(h => [h.id, h]))
    rows = matched.slice(0, 6).map(m => ({ hood: byId.get(m.id), miles: null, shared: [] })).filter(r => r.hood)
    if (unmatched.length) notes.push(`Cuna has no neighborhood named: ${unmatched.join(', ')}.`)
  } else {
    criteria = normalizeCriteria(input.find || {}, mode)
    if (criteria.commute_to) {
      dest = await resolvePlace(city, criteria.commute_to, ctx.geoSearch).catch(() => null)
      if (!dest) notes.push(`"${criteria.commute_to}" could not be placed on the map, so no distances are given.`)
    }
    rows = rankCandidates(city, mode, criteria, dest).slice(0, 5)
  }
  if (rows.length === 0) return { text: `No neighborhood found. ${notes.join(' ')} Say so, and ask for a neighborhood name, a budget or where they need to get to.`, cards: [] }

  const out = []
  const items = []
  for (const r of rows) {
    const h = r.hood
    const figs = figuresFor(h, mode, criteria?.bedrooms || null, city.asOf)
    const near = h.ref ? nearbyFor(h.ref.id) : null
    const part = [`${h.name}, ${h.borough} (slug ${h.slug})`]
    part.push(figs.length
      ? figs.map(f => `- ${f.label}: ${f.value}. Source: ${f.source}, ${f.as_of}; area: ${f.boundary}.`).join('\n')
      : '- Cuna holds no price figure for this neighborhood.')
    part.push(`- Subway lines with a station inside Cuna's boundary: ${h.lines.length ? h.lines.join(' ') : 'none'}. Source: MTA station list.`)
    if (r.miles != null) {
      part.push(`- ${r.miles.toFixed(1)} miles in a straight line to ${dest.label}` + (r.shared.length ? `; subway lines shared with stations near ${dest.label}: ${r.shared.join(' ')}.` : '; no subway line shared with stations near it.') + ' Cuna has no travel times: never state minutes.')
    }
    if (near && topics.has('schools')) {
      part.push(`- Community School District ${near.primary_district}` + (near.other_districts?.length ? ` (parts in ${near.other_districts.join(', ')})` : '') + '. School assignment depends on the exact address.')
      part.push(`- Public schools inside the boundary (${near.schools.length}): ` + near.schools.slice(0, 14).map(s => `${s.name} (${s.grades || 'grades not listed'})`).join('; ') + `. Source: NYC Department of Education school locations, ${SCHOOL_LIST_SCHOOL_YEAR} school year. Names and grades only: no ratings.`)
    } else if (topics.has('schools')) part.push('- Cuna holds no school list for this neighborhood.')
    if (near && topics.has('hospitals')) part.push(`- Hospitals inside the boundary: ${near.hospitals.length ? near.hospitals.join('; ') : 'none'}. Source: New York State Department of Health hospital list.`)
    else if (topics.has('hospitals')) part.push('- Cuna holds no hospital list for this neighborhood.')
    out.push(part.join('\n'))
    items.push({
      id: h.id, slug: h.slug, name: h.name, borough: h.borough, lines: h.lines.slice(0, 14),
      figures: figs.slice(0, 4).map(f => ({ label: f.label, value: f.value, source: f.source, as_of: f.as_of })),
      miles: r.miles != null ? Number(r.miles.toFixed(1)) : null, dest: dest?.label || null,
      district: near && topics.has('schools') ? near.primary_district : null,
      schools: near && topics.has('schools') ? near.schools.length : null,
      hospitals: near && topics.has('hospitals') ? near.hospitals.slice(0, 4) : null,
      listed: h.listings[mode === 'buy' ? 'sale' : 'rent'].count,
    })
  }
  return {
    text: `${asked.length ? 'Looked up' : 'Ranked on the stated criteria'} (${mode === 'buy' ? 'buying' : 'renting'}), shown to the person as cards with these sources:\n\n${out.join('\n\n')}\n\n${notes.join(' ')}\n${BOUNDARY_NOTE}\nGive reasons only from these facts and only on what the person asked for.`,
    cards: [{ type: 'neighborhoods', mode, items, note: BOUNDARY_NOTE }],
  }
}

async function setSearch(ctx, input) {
  const c = await readCriteria(ctx, input)
  const hoods = [...c.matched]
  for (const h of c.lineHoods.slice(0, 40)) if (!hoods.some(m => m.id === h.id)) hoods.push({ id: h.id, name: h.name })
  if (Object.keys(c.filters).length === 0 && hoods.length === 0) return { text: 'No filter was given. Ask what to search for.', cards: [] }
  const sort = SORTS.includes(input.sort) ? input.sort : null
  return {
    text: `A search card is shown: ${criteriaWords(c)}. The feed changes when the person taps "Show these listings". ${c.unmatched.length ? 'Not a Cuna neighborhood name, left out: ' + c.unmatched.join(', ') + '.' : ''}`,
    cards: [{ type: 'search', filters: c.filters, neighborhoods: hoods.slice(0, 40), sort, lines: c.lines }],
  }
}

async function activeListing(ctx, id) {
  if (!UUID.test(String(id || ''))) return null
  const db = ctx.db || publicClient(ctx.env)
  const { data, error } = await db.from('listings').select(LISTING_COLUMNS).eq('id', id).eq('status', 'active').maybeSingle()
  return error ? null : data
}

async function proposeAction(ctx, input) {
  if (ctx.role === 'poster') return { text: 'Posters cannot save listings or request tours. Say so.', cards: [] }
  const action = input.action
  if (action === 'save_search') {
    const c = await readCriteria(ctx, input.search || {})
    const hoods = [...c.matched]
    for (const h of c.lineHoods.slice(0, 40)) if (!hoods.some(m => m.id === h.id)) hoods.push({ id: h.id, name: h.name })
    if (Object.keys(c.filters).length === 0 && hoods.length === 0) return { text: 'A saved search needs at least one criterion. Ask what to watch for.', cards: [] }
    return {
      text: `A confirmation card is shown for saving this search: ${criteriaWords(c)}. Nothing is saved until the person taps Confirm.`,
      cards: [{ type: 'action', action, search: { filters: c.filters, neighborhoods: hoods.slice(0, 40) } }],
    }
  }
  if (action !== 'save_listing' && action !== 'tour_request') return { text: 'Unknown action.', cards: [] }
  const l = await activeListing(ctx, input.listing_id)
  if (!l) return { text: 'That is not an active Cuna listing, so no card was shown. Use an id from search_cuna_listings. Homes found on the web cannot be saved or toured through Cuna.', cards: [] }
  return {
    text: `A confirmation card is shown for ${action === 'save_listing' ? 'saving' : 'requesting a tour of'} ${l.address}. Nothing is ${action === 'save_listing' ? 'saved' : 'sent'} until the person confirms on the card.`,
    cards: [{ type: 'action', action, listing: listingCard(l), message: action === 'tour_request' ? clean(input.message, 500) : '' }],
  }
}

function showWebListings(ctx, input) {
  const { cards, dropped } = webCards(input.listings, ctx.webResults)
  // With messaging to outside agents on, each card carries a signature over
  // its own link and labels. "Message agent" works only for a card that has
  // it, so the lookup cannot be pointed at a link Cuna's search did not
  // return, and the labels cannot be swapped for other words.
  const outside = ctx.role !== 'poster' && outsideOn(ctx.env)
  if (outside) for (const c of cards) c.msg = cardToken(c, ctx.env)
  if (cards.length === 0) {
    return { text: `No card was shown: ${dropped} of ${dropped} had a link that is not in this message's search results, or no price. Do not describe those homes. Say plainly what you could and could not find.`, cards: [] }
  }
  return {
    text: `${cards.length} link card${cards.length === 1 ? ' is' : 's are'} shown, marked "Found on the web, not verified by Cuna.": ` +
      cards.map(c => `${c.price}, ${[c.beds, c.area].filter(Boolean).join(', ')} on ${c.source}`).join(' | ') + '. ' +
      (dropped ? `${dropped} other${dropped === 1 ? ' was' : 's were'} not shown (link not in the search results, or no price). Write as if only the ${cards.length} shown exist${cards.length === 1 ? 's' : ''}: do not mention the others or their prices. ` : '') +
      (outside
        ? 'Cuna cannot send a tour request for these. Each card has a "Message agent" button the person can tap themselves; you cannot send anything, and never state an agent\'s email address.'
        : 'Cuna cannot send a tour request or a question for these: the person contacts the advertiser on the other site.'),
    cards: [{ type: 'web', items: cards }],
    facts: cards.map(c => c.price).join(' '),
  }
}

// ---------------------------------------------------------------- posters
function childCtx(ctx) { return { ...ctx, requestId: newRequestId(), startedAt: Date.now() } }

async function fillFromNotes(ctx) {
  const r = await fillNotes(childCtx(ctx), { notes: ctx.lastUserText })
  if (!r.ok) return { text: r.message || 'The notes could not be read just now.', cards: [] }
  if (r.output.kind === 'message') return { text: r.output.message + ' Ask the poster to paste their notes about the home.', cards: [] }
  const o = r.output
  const count = o.fields.length + o.amenities.length + o.other_fees.length
  if (count === 0) return { text: 'The notes did not state anything the form can use. ' + (o.remarks || []).join(' '), cards: [] }
  return {
    text: `Found ${count} form value${count === 1 ? '' : 's'} in the notes, shown on a card: ` +
      o.fields.map(f => `${f.field} = ${f.value}`).join('; ') + (o.amenities.length ? '; amenities: ' + o.amenities.map(a => a.key).join(', ') : '') +
      `. ${(o.remarks || []).join(' ')} The card has a button that opens Post a listing with these filled in for review. Nothing is posted or saved. Fields the notes do not state stay empty.`,
    cards: [{ type: 'fill', fields: o.fields, amenities: o.amenities, other_fees: o.other_fees, remarks: o.remarks || [] }],
  }
}

async function draftDescription(ctx, input) {
  const r = await draft(childCtx(ctx), { fields: input })
  if (!r.ok) return { text: r.message || 'The draft could not be written just now.', cards: [] }
  if (r.output.kind === 'message') return { text: r.output.message, cards: [] }
  return {
    text: 'A draft is shown on a card with a copy button. Do not repeat it. The poster pastes it into the listing form, where the fair housing check runs again.',
    cards: [{ type: 'draft', text: r.output.text }],
  }
}

async function listingCheckup(ctx, input) {
  const db = ctx.actor?.token ? userClient(ctx.actor.token, ctx.env) : null
  if (!db) return { text: 'Listing checkup needs a signed-in poster. Say so.', cards: [] }
  if (!UUID.test(String(input.listing_id || ''))) {
    const { data } = await db.from('listings').select('id, address, status, listing_type, price').eq('poster_id', ctx.actor.userId).order('created_at', { ascending: false }).limit(20)
    if (!data?.length) return { text: 'This poster has no listings yet. The checkup also runs on the Review step of Post a listing.', cards: [] }
    return { text: 'The poster\'s listings (ask which one to check, then call again with its id):\n' + data.map(l => `- ${l.address} | ${l.status} | ${l.listing_type} | ${money(l.price)} | id ${l.id}`).join('\n'), cards: [] }
  }
  const { data: l, error } = await db.from('listings').select('*').eq('id', input.listing_id).eq('poster_id', ctx.actor.userId).maybeSingle()
  if (error || !l) return { text: 'That listing was not found among this poster\'s listings.', cards: [] }
  const str = (v) => (v === null || v === undefined ? '' : String(v))
  const form = { ...l }
  for (const k of ['price', 'security_deposit', 'application_fee', 'move_in_fee', 'sqft', 'bedrooms', 'bathrooms', 'description', 'common_charges', 'maintenance', 'monthly_taxes']) form[k] = str(l[k])
  const items = checkupItems({ form, photoCount: Array.isArray(l.photos) ? l.photos.length : 0, neighborhoodName: l.neighborhood || '' })
    .map(i => ({ level: i.level, title: clean(i.title, 120), detail: clean(i.detail, 400) }))
  return {
    text: items.length
      ? `Checkup of ${l.address}, shown on a card with a link to edit the listing:\n` + items.map(i => `- [${i.level}] ${i.title}: ${i.detail}`).join('\n')
      : `Checkup of ${l.address}: nothing missing or weak was found by Cuna's rules.`,
    cards: [{ type: 'checkup', listing: { id: l.id, address: clean(l.address, 120) }, items }],
  }
}

const RUN = {
  search_cuna_listings: searchListings, neighborhood_facts: neighborhoodFacts, set_search: setSearch, propose_action: proposeAction,
  show_web_listings: showWebListings,
  posting_help: async () => ({ text: HELP_TEXT + `\n\nAnswer only from the text above. If it does not hold the answer, say so and give ${CONTACT}.`, cards: [] }),
  fill_from_notes: fillFromNotes, draft_description: draftDescription, listing_checkup: listingCheckup,
}

// Runs one tool call. Never throws: a failure is something the model is told.
export async function runTool(ctx, name, input) {
  const fn = RUN[name]
  const allowed = toolsFor({ role: ctx.role, webSearch: ctx.webSearch }).some(t => t.name === name)
  if (!fn || !allowed) return { text: 'That tool is not available here.', cards: [], error: true }
  try {
    const r = await fn(ctx, input && typeof input === 'object' ? input : {})
    return { text: String(r.text || '').slice(0, 9000), cards: r.cards || [], facts: r.facts || '' }
  } catch (err) {
    console.error('Chat tool failed:', name, err?.code || err?.name || 'error', String(err?.message || '').slice(0, 120))
    return { text: 'That could not be read just now. Say so and offer to try again.', cards: [], error: true }
  }
}

// The listing the person is looking at (the floating panel on a listing
// page), as fact lines for the system prompt.
export async function listingContext(ctx, id) {
  if (!UUID.test(String(id || ''))) return null
  const db = ctx.db || publicClient(ctx.env)
  const { data: l, error } = await db.rpc('get_listing_public', { p_id: id })
  if (error || !l) return null
  let hood = null
  if (l.neighborhood_id) hood = (await db.from('neighborhoods').select('name, borough').eq('id', l.neighborhood_id).maybeSingle()).data || null
  let stations = null
  if (Number.isFinite(l.lat) && Number.isFinite(l.lng)) {
    const s = await db.rpc('nearby_subway_stations', { p_lng: l.lng, p_lat: l.lat, p_limit: 5, p_max_m: 1600 })
    stations = s.error ? null : (s.data || [])
  }
  return { id, address: clean(l.address, 120), active: l.status === 'active', facts: listingFacts(l, hood, stations) }
}

// One line per card, kept with the answer so a follow-up ("the second
// one", "save that search") can be understood on the next turn.
export function contextNote(cards) {
  const out = []
  for (const c of cards) {
    if (c.type === 'listings') out.push('Cuna listing cards shown: ' + c.items.map((l, i) => `(${i + 1}) ${l.address}, ${l.neighborhood || 'no neighborhood'}, ${money(l.price)}${l.listing_type === 'sale' ? '' : '/mo'}, ${l.bedrooms} bed, id ${l.id}`).join(' | '))
    else if (c.type === 'neighborhoods') out.push('Neighborhood cards shown: ' + c.items.map(n => `${n.name} (${n.figures.map(f => f.label + ' ' + f.value).join('; ') || 'no price figure'})`).join(' | '))
    else if (c.type === 'web') out.push('Web link cards shown (not Cuna listings; cannot be saved or toured): ' + c.items.map(w => `${w.price} ${w.beds} ${w.area} on ${w.source}`).join(' | '))
    else if (c.type === 'search') out.push('A search card was offered (applied only if they tapped it).')
    else if (c.type === 'action') out.push(`A confirmation card was offered: ${c.action}${c.listing ? ' for ' + c.listing.address + ', id ' + c.listing.id : ''} (done only if they tapped Confirm).`)
    else if (c.type === 'fill') out.push('A fill-from-notes card was shown with the form values found.')
    else if (c.type === 'draft') out.push('A description draft card was shown: ' + clean(c.text, 400))
    else if (c.type === 'checkup') out.push(`A checkup card was shown for ${c.listing.address}, id ${c.listing.id}.`)
  }
  return out.join('\n').slice(0, 2400)
}
