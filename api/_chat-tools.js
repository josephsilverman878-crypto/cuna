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
import { webCards, homeCandidates, WEB_AVAILABILITY, PRICE_ON_SITE, urlKey, siteName, bedCounts, addressStands, pageEvidence } from './_chat-check.js'
import { pageKind, hasStreetAddress, knownListingSite } from './_chat-pages.js'
import { readIntent } from './_chat-intent.js'
import { cardToken, outsideOn, typedHomeUrl, isTypedUrl, nameTokens, TYPED_SITE } from './_outside.js'
import { scanAssistantOutput } from '../src/lib/fairHousing.js'
import { STREETEASY_LABEL, ASK_AVAILABLE_LABEL } from '../src/lib/chatNotes.js'
import { PREFS_NOTE, prefsFromSearch, prefsLine } from '../src/lib/searchPrefs.js'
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
  description: 'Show homes you found with web_search as link cards. Call it after searching, with only homes that appeared in the search results of this message. One card is ONE home and links to that home\'s own page: never a search page, a page of results or a neighborhood page. Cuna checks every card against the page it links to: the bedrooms and street address you give must stand in that search result\'s title or in a passage you cited from that same page. A price is shown only when it stands there too. A home whose price you cannot show that way may still be a card: leave `price` out and give its street address. That card shows no price, only "See the price on [site]", and it is dropped when no street address stands on the page. First write one plain line per home with its address, price, bedrooms and any date, exactly as its page gives them (the person does not see those lines), then call this. Choose only homes that fit what the person asked as far as the search result shows, and never a page that says rented, leased, sold, in contract, off market or no longer available. When the same home is on a listing portal and on the brokerage\'s own site, use the brokerage\'s page. If all you have for a site is a page of many homes, put it under `browse`: it is shown as a "Browse ... on [site]" link with no price or address. Do not describe these homes in your reply beyond a sentence: the cards carry the details and the link.',
  input_schema: {
    type: 'object',
    properties: {
      listings: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            url: { type: 'string', description: 'The search result\'s URL for this one home, copied exactly.' },
            price: { type: 'string', description: 'As that page states it, for example "$3,900/mo". Leave out when the title and the passage you cite from that page do not state it: never guess one. A price that does not stand on the page is not shown.' },
            beds: { type: 'string', description: 'As that page states it, for example "2 bed, 1 bath".' },
            address: { type: 'string', description: 'The street address as that page states it, for example "53 Park Pl #4E". Leave out if the page gives none. Needed for a card with no price.' },
            area: { type: 'string', description: 'Neighborhood or area as that page states it.' },
            kind: { type: 'string', enum: ['rent', 'sale'] },
            listed: { type: 'string', description: 'The date that page says it was listed or last updated, as it states it: "Listed December 3, 2026", "Updated 2 days ago". Leave out if the page gives none. Never guess. It is shown only when the passage you cite from that page holds the same words together ("Listed December 3, 2026").' },
            available: { type: 'string', description: 'When that page says the home is available, as it states it: "January 1, 2027", "now". Leave out if the page gives none. It is shown only when the passage you cite holds the same words together ("Available January 1, 2027", "Available now").' },
          },
          required: ['url'],
          additionalProperties: false,
        },
      },
      browse: {
        type: 'array',
        description: 'Pages of many homes (a search or category page from this message\'s search results), at most one per site. Shown as a plain "Browse ..." link.',
        items: {
          type: 'object',
          properties: {
            url: { type: 'string', description: 'The search result\'s URL, copied exactly.' },
            beds: { type: 'integer', description: 'The bedroom count the person asked for; 0 for a studio. Leave out if they gave none.' },
            area: { type: 'string', description: 'The borough or the neighborhood the person asked for, by its name only ("Manhattan", "Astoria"). Anything else is left off the label.' },
            kind: { type: 'string', enum: ['rent', 'sale'] },
          },
          required: ['url'],
          additionalProperties: false,
        },
      },
    },
    required: ['listings'],
    additionalProperties: false,
  },
}

const FOUND_ELSEWHERE = {
  name: 'found_elsewhere',
  description: 'The person found a home on another site and wants Cuna to reach its agent. Call this with what the person TYPED in this chat: the home\'s street address, or the agent\'s full name and brokerage (both are best). Copy their words exactly; anything they did not type is refused. It shows a card with a "Find the agent" button. Cuna looks for the agent\'s published work email only when the person taps it, then shows them the agent and the exact message; nothing is sent until they tap Send. Never fetch or open the other site\'s page, and never state an email address yourself. If they gave neither an address nor an agent with a brokerage, ask for the address first.',
  input_schema: {
    type: 'object',
    properties: {
      address: { type: 'string', description: 'The street address exactly as the person typed it, with the unit if they gave one: "350 W 42nd St Apt 12B".' },
      agent_name: { type: 'string', description: 'The agent\'s full name exactly as the person typed it.' },
      brokerage: { type: 'string', description: 'The brokerage exactly as the person typed it.' },
      beds: { type: 'string', description: 'Only if the person said it: "2 bed".' },
      kind: { type: 'string', enum: ['rent', 'sale'] },
      url: { type: 'string', description: 'Optional. A link the person pasted for this home, or a search result of this message that is this home\'s own page. Copied exactly.' },
    },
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

// With the saved search switched on (AI_CHAT_PROFILE_ENABLED), the three
// tools that take filters also take a top on bedrooms, so "exactly 2" from
// Browse can be searched as exactly 2. These are COPIES, made once: the
// tools above are never changed, and with the switch off the list holds the
// very same objects as before.
const BEDS_MAX = { type: 'number', description: 'Most bedrooms. Set it equal to beds_min for exactly that many. A studio is 0.' }
function withBedsMax(props) {
  const out = {}
  for (const [k, v] of Object.entries(props)) { out[k] = v; if (k === 'beds_min') out.beds_max = BEDS_MAX }
  return out
}
const filterPropsTop = withBedsMax(filterProps)
const SEARCH_LISTINGS_TOP = { ...SEARCH_LISTINGS, input_schema: { ...SEARCH_LISTINGS.input_schema, properties: withBedsMax(SEARCH_LISTINGS.input_schema.properties) } }
const SET_SEARCH_TOP = { ...SET_SEARCH, input_schema: { ...SET_SEARCH.input_schema, properties: withBedsMax(SET_SEARCH.input_schema.properties) } }
const PROPOSE_ACTION_TOP = {
  ...PROPOSE_ACTION,
  input_schema: {
    ...PROPOSE_ACTION.input_schema,
    properties: { ...PROPOSE_ACTION.input_schema.properties, search: { ...PROPOSE_ACTION.input_schema.properties.search, properties: filterPropsTop } },
  },
}
const WITH_BEDS_MAX = new Map([[SEARCH_LISTINGS, SEARCH_LISTINGS_TOP], [SET_SEARCH, SET_SEARCH_TOP], [PROPOSE_ACTION, PROPOSE_ACTION_TOP]])

// The tool list for one kind of person. It is the same on every request of
// that kind, in the same order, so the prompt cache holds.
// `outside` (messaging agents on other sites is fully switched on, and the
// person is not a poster) adds found_elsewhere.
// `bedsMax` (the saved search is switched on) swaps in the copies above.
export function toolsFor({ role, webSearch, outside = false, bedsMax = false }) {
  const base = role === 'poster'
    ? [POSTING_HELP, FILL_FROM_NOTES, DRAFT_DESCRIPTION, LISTING_CHECKUP, NEIGHBORHOOD_FACTS, SEARCH_LISTINGS]
    : [SEARCH_LISTINGS, NEIGHBORHOOD_FACTS, SET_SEARCH, PROPOSE_ACTION]
  const tools = bedsMax ? base.map(t => WITH_BEDS_MAX.get(t) || t) : base
  if (outside && role !== 'poster') tools.push(FOUND_ELSEWHERE)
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
  search_cuna_listings: 'Looking through Cunas',
  neighborhood_facts: "Checking Cuna's neighborhood data",
  set_search: 'Setting up your search',
  propose_action: 'Preparing a confirmation',
  show_web_listings: 'Checking the links',
  found_elsewhere: 'Getting ready to reach the agent',
  web_search: 'Searching the web',
  posting_help: 'Reading the posting rules',
  fill_from_notes: 'Reading your notes',
  draft_description: 'Drafting a description',
  listing_checkup: 'Checking the Cuna',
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
  ctx.city = city   // kept for this message: the Browse label checks an area against it
  // A top on bedrooms is read only with the saved search switched on
  // (ctx.profileOn); otherwise it is taken out, whatever the model sent.
  const filters = toFilters({ ...input, beds_max: ctx.profileOn ? input.beds_max : undefined, amenities: input.amenities || [], pets: input.pets || [] })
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
  if (f.beds_max !== undefined) {
    // Only with the saved search switched on (readCriteria).
    const top = Number(f.beds_max)
    const rooms = (k) => `${k} bedroom${k === 1 ? '' : 's'}`
    if (f.beds_min === undefined) out.push(top === 0 ? 'studio' : `up to ${rooms(top)}`)
    else if (Number(f.beds_min) === top) out.push(top === 0 ? 'studio' : `exactly ${rooms(top)}`)
    else out.push(`${f.beds_min === '0' ? 'studio' : f.beds_min} to ${rooms(top)}`)
  } else if (f.beds_min !== undefined) out.push(f.beds_min === '0' ? 'studio or larger' : `${f.beds_min}+ bedrooms`)
  if (f.baths_min) out.push(`${f.baths_min}+ baths`)
  if (f.sqft_min) out.push(`${f.sqft_min}+ square feet`)
  if (f.amenities?.length) out.push(f.amenities.join(', '))
  if (f.pets?.length) out.push('pets: ' + f.pets.join(', '))
  if (c.matched.length) out.push('in ' + c.matched.map(m => m.name).join(', '))
  if (c.lines.length) out.push('near the ' + c.lines.join(', ') + ' line' + (c.lines.length > 1 ? 's' : ''))
  return out.join('; ') || 'no filters'
}

// ---------------------------------------------------------------- renters
// What this message's tools found, kept for the "Search this on StreetEasy"
// card (lastResortCard). ctx.turn is set fresh for every message by runChat.
function turnOf(ctx) {
  if (!ctx.turn) ctx.turn = { asked: false, cuna: 0, web: 0, criteria: null }
  return ctx.turn
}
function noteCriteria(ctx, c) {
  const f = c.filters
  const num = (v) => (v === undefined || v === null || v === '' ? null : Number(v))
  turnOf(ctx).criteria = {
    kind: f.listing_type || null, beds_min: num(f.beds_min), price_min: num(f.price_min), price_max: num(f.price_max),
    areas: c.matched.map(m => m.name).slice(0, 6), other_areas: c.unmatched.slice(0, 3),
  }
}

async function searchListings(ctx, input) {
  const c = await readCriteria(ctx, input)
  const turn = turnOf(ctx)
  turn.asked = true
  noteCriteria(ctx, c)
  // What Cuna read for this search, kept for the "Save this to your
  // profile?" card (api/_chat-profile.js). The matched names only, never the
  // widening by subway line.
  turn.last = { filters: c.filters, neighborhoods: c.matched }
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
    // What Cuna read, kept for the "Get an alert" card the server adds under
    // the answer (alertCard). The same shape propose_action builds.
    const hoods = [...c.matched]
    for (const h of c.lineHoods.slice(0, 40)) if (!hoods.some(m => m.id === h.id)) hoods.push({ id: h.id, name: h.name })
    turn.search = { filters: c.filters, neighborhoods: hoods.slice(0, 40) }
    return {
      text: `Searched Cuna for: ${criteriaWords(c)}.\nNo active listing on Cuna matches. ${notes.join(' ')}\nSay so plainly. Do not suggest any Cuna listing.` +
        (ctx.webSearch ? ' You may search the web for homes on other sites and show them with show_web_listings.' : '') +
        (alertCard(ctx) ? ' Cuna\'s app puts a "Get an alert" card under your answer by itself. Do not ask whether they want one, and do not call propose_action for it.' : ''),
      cards: [],
    }
  }
  const limit = Math.min(6, Math.max(1, Math.round(Number(input.limit)) || 4))
  const shown = fit.slice(0, limit)
  turn.cuna += shown.length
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
    text: `A search card is shown: ${criteriaWords(c)}. The feed changes when the person taps "Show these Cunas". ${c.unmatched.length ? 'Not a Cuna neighborhood name, left out: ' + c.unmatched.join(', ') + '.' : ''}`,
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
    turnOf(ctx).proposedSave = true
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
  const turn = turnOf(ctx)
  turn.asked = true
  const { cards, browse, dropped, reasons } = webCards(input.listings, ctx.webResults, { browse: input.browse, personText: ctx.personText || ctx.lastUserText || '', areas: (ctx.city?.hoods || []).map(h => h.name), now: Date.now() })
  // A card without a price is still one home on its own page, so it counts
  // here like any other (lastResortCard).
  turn.web += cards.length
  const unpriced = cards.filter(c => !c.price)
  const priced = cards.length - unpriced.length
  const one = unpriced.length === 1
  // Counts only, for the web_stats event: how many cards were asked for,
  // how many stood (and how many of those show no price), and why the rest
  // did not.
  const st = ctx.webStats || (ctx.webStats = { asked: 0, homes: 0, no_price: 0, browse: 0, dropped: 0, reasons: {} })
  st.asked += Array.isArray(input.listings) ? input.listings.length : 0
  st.homes += cards.length; st.no_price = (st.no_price || 0) + unpriced.length; st.browse += browse.length; st.dropped += dropped
  for (const [k, v] of Object.entries(reasons || {})) st.reasons[k] = (st.reasons[k] || 0) + v
  // With messaging to outside agents on, each card carries a signature over
  // its own link and labels. "Ask if it's still available" works only for a card that has
  // it, so the lookup cannot be pointed at a link Cuna's search did not
  // return, and the labels cannot be swapped for other words.
  const outside = ctx.role !== 'poster' && outsideOn(ctx.env)
  if (outside) for (const c of cards) c.msg = cardToken(c, ctx.env)
  const out = []
  if (cards.length) out.push({ type: 'web', items: cards, note: WEB_AVAILABILITY })
  if (browse.length) out.push({ type: 'web_browse', items: browse })
  // Why cards were left out, as counts only: never their details.
  const why = []
  if (reasons.list) why.push(`${reasons.list} linked to a page of many homes or a page Cuna could not tell was one home`)
  if (reasons.unchecked) why.push(`${reasons.unchecked} had bedrooms or an address that is not in that page's own title or a passage cited from it, or had neither a price nor a street address that stands there`)
  if (reasons.gone) why.push(`${reasons.gone} linked to a page that says the home is rented, leased, sold, in contract or off the market`)
  if (reasons.stale) why.push(`${reasons.stale} had a listing date too old for the home to still be likely available (the page did not say it was gone)`)
  if (reasons.link) why.push(`${reasons.link} had a link that is not in this message's search results, or repeated another card`)
  if (reasons.wording) why.push(`${reasons.wording} used wording that is not allowed`)
  const left = dropped ? `${dropped} ${dropped === 1 ? 'was' : 'were'} not shown (${why.join('; ')}). ` : ''
  // Every link asked for in this message, kept or dropped: a page that was
  // dropped is not offered again.
  const askedFor = turn.webAsked || (turn.webAsked = new Set())
  for (const it of Array.isArray(input.listings) ? input.listings : []) { const k = urlKey(it?.url); if (k) askedFor.add(k) }
  for (const c of cards) { const k = urlKey(c.url); if (k) askedFor.add(k) }
  // The single-home results the model left off, handed back to it ONCE. It
  // reads the list and calls this tool again for the ones that fit; those
  // cards pass through webCards() like any other. Never on the last round.
  // It is returned apart from `text` (as `more`): the titles in it are
  // search results the model did not cite, so a figure in one of them must
  // not count as known to the dollar check (runTool keeps the two apart).
  let more = ''
  if (!turn.offered && !turn.noOffer) {
    const rest = homeCandidates(ctx.webResults, { shown: [...askedFor] })
    if (rest.length) {
      turn.offered = rest.length
      st.offered = (st.offered || 0) + rest.length
      more = `\nCuna's search also returned ${rest.length} more page${rest.length === 1 ? '' : 's'} that ${rest.length === 1 ? 'is one home' : 'are one home each'} and ${rest.length === 1 ? 'is' : 'are'} not on a card yet:\n` +
        rest.map(r => `- ${r.title || 'One home'}: ${r.url}`).join('\n') +
        '\nFor each one that fits what the person asked (size, area, rent or sale, and budget as far as the result shows), call show_web_listings once more with its details exactly as that result states them. Leave out any that do not fit. Do not search again for this.'
    }
  }
  const browseText = browse.length ? `${browse.length} "Browse" link${browse.length === 1 ? ' is' : 's are'} shown for pages of many homes (${browse.map(b => b.source).join(', ')}), with no price or address. ` : ''
  if (cards.length === 0) {
    return {
      text: `No listing card was shown. ${left}${browseText}Do not describe those homes or state their prices. Say plainly what you could and could not find` +
        (browse.length ? ', and that the Browse link opens the other site\'s own list.' : '.') +
        ' Cuna also shows a "Search this on StreetEasy" button under your answer; do not write a link yourself.',
      more,
      cards: out,
    }
  }
  return {
    text: `${cards.length} link card${cards.length === 1 ? ' is' : 's are'} shown, marked "Found on the web, not verified by Cuna." and "${WEB_AVAILABILITY}": ` +
      cards.map(c => `${[c.price || 'no price shown', c.beds, c.address || c.area].filter(Boolean).join(', ')} on ${c.source} (${c.date_line})`).join(' | ') + '. ' +
      (unpriced.length
        ? (priced === 0
          ? `${cards.length === 1 ? 'This card shows' : 'None of these shows a price: each shows'} no price and says "${PRICE_ON_SITE('[site]')}" instead`
          : `${priced} of these ${priced === 1 ? 'shows' : 'show'} a price. ${unpriced.length} ${one ? 'shows' : 'show'} no price and ${one ? 'says' : 'say'} "${PRICE_ON_SITE('[site]')}" instead`) +
          ` (${[...new Set(unpriced.map(c => c.source))].join(', ')}): Cuna could not confirm ${one ? 'its price' : 'their prices'}, so Cuna has not confirmed ${one ? 'it fits' : 'they fit'} any budget the person gave. Never state or guess a price for ${one ? 'it' : 'them'}. In your one sentence, say ` +
          (priced === 0
            ? `that the price is on the other site`
            : `how many cards show a price and that for the ${one ? 'other' : 'others'} the price is on the other site`) +
          `, and, only if the person gave a budget, that ${one ? 'it' : 'they'} may be over it. `
        : '') +
      (left ? left + `Write as if only the ${cards.length} shown exist${cards.length === 1 ? 's' : ''}: do not mention the others or their prices. ` : '') + browseText +
      'Cuna cannot confirm any of these is still available; each card shows the date its page states, or "Date not shown". ' +
      (outside
        ? `Cuna cannot send a tour request for these. Each card has an "${ASK_AVAILABLE_LABEL}" button the person can tap themselves, and they can write their own message instead before anything is sent; you cannot send anything, and never state an agent's email address.`
        : 'Cuna cannot send a tour request or a question for these: the person contacts the advertiser on the other site.'),
    more,
    cards: out,
    facts: cards.map(c => c.price).join(' '),
  }
}

// "Found it somewhere else?": a card for a home the person told Cuna about.
// Every word on it must be the person's own (the model cannot invent an
// address or an agent), and the card is signed like a web link card, so the
// same lookup, confirmation card, limits, do-not-contact list and sending
// path apply. Nothing is looked up here and no page is fetched.
const plain = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
function foundElsewhere(ctx, input) {
  if (ctx.role === 'poster' || !outsideOn(ctx.env)) return { text: 'Reaching agents on other sites is not available. Say so.', cards: [] }
  const said = ' ' + plain(ctx.personText || ctx.lastUserText) + ' '
  const typedIn = (v) => { const n = plain(v); return n.length >= 3 && said.includes(' ' + n + ' ') }
  const address = clean(String(input.address ?? '').replace(/[\u0000-\u001f<>]/g, ' '), 80)
  const agent = clean(String(input.agent_name ?? '').replace(/[\u0000-\u001f<>]/g, ' '), 80)
  const brokerage = clean(String(input.brokerage ?? '').replace(/[\u0000-\u001f<>]/g, ' '), 120)
  for (const [label, v] of [['address', address], ['agent name', agent], ['brokerage', brokerage]]) {
    if (v && !typedIn(v)) return { text: `No card was shown: the ${label} must be copied exactly from what the person typed in this chat. Ask them for it; do not fill it in yourself.`, cards: [] }
  }
  if (address && !hasStreetAddress(address)) return { text: 'No card was shown: that is not a street address. Ask for the street address with its number, or for the agent\'s name and brokerage.', cards: [] }
  if (agent && nameTokens(agent).length < 2) return { text: 'No card was shown: the agent needs a first and last name. Ask for it, or for the home\'s street address.', cards: [] }
  if (!address && !(agent && brokerage)) return { text: 'No card was shown: Cuna needs the home\'s street address, or the agent\'s full name and brokerage. Ask for one of those.', cards: [] }
  if (!scanAssistantOutput([address, agent, brokerage].join(' . ')).ok) return { text: 'No card was shown: that wording cannot be used. Ask for the plain street address.', cards: [] }

  // A link is used only when it is the person's own (to a listing site Cuna
  // knows) or this message's search result for that very address.
  let url = ''
  const key = urlKey(input.url)
  if (key) {
    const page = ctx.webResults?.get(key)
    const typedLinks = String(ctx.personText || ctx.lastUserText || '').match(/https?:\/\/[^\s<>"')]+/gi) || []
    const pasted = typedLinks.find(l => urlKey(l.replace(/[.,;!?]+$/, '')) === key)
    if (page && typeof page === 'object' && address && pageKind(page.url, page.title) === 'home') {
      let path = ''
      try { path = decodeURIComponent(new URL(page.url).pathname) } catch { path = '' }
      if (addressStands(address, pageEvidence(page) + ' \n ' + path.replace(/[-_/+.]/g, ' '))) url = page.url
    } else if (pasted && knownListingSite(pasted) && siteName(pasted) !== 'hellocuna.com' && pageKind(pasted.replace(/[.,;!?]+$/, ''), '') === 'home') {
      // only the page of ONE home: a pasted search or neighborhood page is not the home's link
      url = pasted.replace(/[.,;!?]+$/, '').slice(0, 600)
    }
  }
  const typed = { address, agent, brokerage }
  if (!url) url = typedHomeUrl(typed, ctx.env)
  if (!url) return { text: 'That could not be set up just now. Say so.', cards: [], error: true }
  const asked = [...bedCounts(input.beds)]
  const beds = asked.length && asked.every(n => bedCounts(ctx.personText || ctx.lastUserText).has(n)) ? clean(String(input.beds).replace(/[\u0000-\u001f<>]/g, ' '), 30) : ''
  const standIn = isTypedUrl(url)
  const item = {
    url, source: standIn ? TYPED_SITE : siteName(url), price: '', beds, area: address.slice(0, 60).trim(),
    kind: input.kind === 'sale' ? 'sale' : 'rent', typed,
  }
  item.msg = cardToken(item, ctx.env)
  const what = address || `${agent} at ${brokerage}`
  return {
    text: `A card is shown for ${what} with a "Find the agent" button. Nothing has been looked up or sent. When the person taps it, Cuna looks for the agent's published work email, shows them who it found and the exact message, and sends only when they tap Send. Tell them to tap the button on the card. Do not state or guess an email address, and do not say anything was sent.`,
    cards: [{ type: 'found_home', item, has_link: !standIn }],
  }
}

// The last resort. When a message that asked for homes ended with fewer
// than two single homes to show (Cuna's and the web's together), the app
// offers "Search this on StreetEasy": a link the browser builds from these
// few fields and opens in the person's own tab. Cuna fetches nothing from
// StreetEasy, and no web address comes from the model.
export function lastResortCard(ctx) {
  const turn = ctx.turn
  if (!turn?.asked || ctx.role === 'poster' || turn.cuna + turn.web >= 2) return null
  const read = readIntent(ctx.lastUserText || '').criteria
  const c = turn.criteria || {}
  return {
    type: 'streeteasy', label: STREETEASY_LABEL,
    criteria: {
      kind: c.kind || read.listing_type || null,
      beds_min: c.beds_min ?? read.beds_min ?? null,
      price_min: c.price_min ?? read.price_min ?? null,
      price_max: c.price_max ?? read.price_max ?? null,
      areas: c.areas || [], other_areas: c.other_areas || [],
    },
  }
}

// "Get an alert", by itself. When a Cuna search in this message found no
// home, the app puts the save-search confirmation card under the answer
// without the model asking. Built from the server's own reading of the
// criteria (turn.search), never from the model's words. Not for a poster,
// not when a Cuna home was shown, not without a criterion, not when the
// model already made the card, and once per chat (ctx.alertShown: an
// earlier answer's note already carries one). Nothing is saved until the
// person taps Confirm.
export const ALERT_NOTE = 'A "Get an alert" card was shown'
export function alertCard(ctx) {
  const turn = ctx.turn
  const s = turn?.search
  if (!s || ctx.role === 'poster' || turn.cuna > 0 || turn.proposedSave || ctx.alertShown) return null
  if (Object.keys(s.filters || {}).length === 0 && (s.neighborhoods || []).length === 0) return null
  return { type: 'action', action: 'save_search', search: s, auto: true }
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
      `. ${(o.remarks || []).join(' ')} The card has a button that opens Post your Cuna with these filled in for review. Nothing is posted or saved. Fields the notes do not state stay empty.`,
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
    if (!data?.length) return { text: 'This poster has no listings yet. The checkup is also on the Post your Cuna page, under the four parts.', cards: [] }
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
  show_web_listings: showWebListings, found_elsewhere: foundElsewhere,
  posting_help: async () => ({ text: HELP_TEXT + `\n\nAnswer only from the text above. If it does not hold the answer, say so and give ${CONTACT}.`, cards: [] }),
  fill_from_notes: fillFromNotes, draft_description: draftDescription, listing_checkup: listingCheckup,
}

// Runs one tool call. Never throws: a failure is something the model is told.
export async function runTool(ctx, name, input) {
  const fn = RUN[name]
  const allowed = toolsFor({ role: ctx.role, webSearch: ctx.webSearch, outside: ctx.role !== 'poster' && outsideOn(ctx.env) }).some(t => t.name === name)
  if (!fn || !allowed) return { text: 'That tool is not available here.', cards: [], error: true }
  try {
    const r = await fn(ctx, input && typeof input === 'object' ? input : {})
    // `text` is what the model reads. `checked` is the part of it the dollar
    // check may take figures from: everything except a tool's `more` block
    // (titles of search results nobody cited).
    const checked = String(r.text || '').slice(0, 14000)
    return { text: (checked + String(r.more || '')).slice(0, 14000), checked, cards: r.cards || [], facts: r.facts || '' }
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
    else if (c.type === 'web') out.push('Web link cards shown (not Cuna listings; cannot be saved or toured; Cuna cannot confirm they are still available): ' + c.items.map(w => `${[w.price || 'no price shown (Cuna could not confirm it; the card says "' + PRICE_ON_SITE(w.source) + '")', w.beds, w.address || w.area].filter(Boolean).join(' ')} on ${w.source} (${w.date_line || 'Date not shown'})`).join(' | '))
    else if (c.type === 'web_browse') out.push('Browse links shown to pages of many homes on: ' + c.items.map(b => b.source).join(', ') + '.')
    else if (c.type === 'found_home') out.push(`A "Find the agent" card was shown for a home the person found elsewhere (${c.item.typed.address || c.item.typed.agent}). Nothing is looked up or sent unless they tap it and then tap Send.`)
    else if (c.type === 'streeteasy') out.push('A "Search this on StreetEasy" button was shown (a link only; Cuna reads nothing from StreetEasy).')
    else if (c.type === 'search') out.push('A search card was offered (applied only if they tapped it).')
    else if (c.type === 'prefs' && !c.visitor) out.push(`${PREFS_NOTE}${prefsLine(prefsFromSearch(c.search), { lead: false })} (saved only if they tapped Save).`)
    else if (c.type === 'action' && c.action === 'save_search') out.push(`${ALERT_NOTE} for a search (an alert is set only if they tapped Confirm).`)
    else if (c.type === 'action') out.push(`A confirmation card was offered: ${c.action}${c.listing ? ' for ' + c.listing.address + ', id ' + c.listing.id : ''} (done only if they tapped Confirm).`)
    else if (c.type === 'fill') out.push('A fill-from-notes card was shown with the form values found.')
    else if (c.type === 'draft') out.push('A description draft card was shown: ' + clean(c.text, 400))
    else if (c.type === 'checkup') out.push(`A checkup card was shown for ${c.listing.address}, id ${c.listing.id}.`)
  }
  return out.join('\n').slice(0, 2400)
}
