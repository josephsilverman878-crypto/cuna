// Listing risk: is this listing likely to be fake, bait or a scam?
// Pure. No network, no database, no browser. Post listing, Edit listing and
// the CSV upload all call assessListing() before anything is saved, and
// 68-no-fake-listings.sql runs the same wording, contact and price-floor
// rules again in a database trigger, so a poster who skips the browser is
// checked all the same. KEEP THE TWO IN STEP: a rule added here is added to
// listing_risk_wording() in that script (tests/listings-risk.test.mjs names
// every rule id the script must carry).
//
// Every rule is about the LISTING and how it asks to be answered: wording
// that asks for money before a viewing, contact details that move the renter
// off Cuna, a price far below what such a home rents for, the same home or
// photos under another poster, a burst of new listings. Never about the
// people who might rent it, and never about who the poster is.
//
// Two levels:
//   high    the listing is not saved. The poster is told what to change.
//   medium  the listing can be saved, and Cuna looks at it: with 68 applied a
//           listing from a poster with no listing live for 14 days (and no
//           approved one) waits for an admin, any other one is flagged for
//           an admin (no Verified badge until it is cleared).
// A rule may be high for a rental and medium for a sale (saleLevel).
//
// assessListing(facts) -> { level: 'ok' | 'medium' | 'high', reasons, high, medium }
// where each reason is { id, level, title, fix, match? }.

// ---------------------------------------------------------------------------
// Wording in the description.
// `match` is a short piece of what was found, so the poster sees what to take
// out. Patterns are case-insensitive unless a rule says `cs: true` for one.
//
// Honest listings say "no holding fee", "never send money before you see the
// home", "send proof of funds before a showing" or "BBL 3012340056". Those
// phrases are taken out first (NEUTRAL) so they never count; the same list,
// in the same order, runs first in listing_risk_wording() in the database.
//
// The patterns are written so the database can run them unchanged except for
// the word boundary (\b becomes \y): see sqlPattern(). Keep to \s \d \w,
// (?: ), (?= ), (?! ) and bracket classes; no \b inside brackets, and no
// bracket class that starts with : . or = (Postgres reads [: [. [= as
// the start of a named class).
export const NEUTRAL = [
  // "No holding fee, no application fee" (FARE Act style "no fee" lines).
  /\b(?:no|never|without|zero|not)\s+(?:holding|hold|reservation|reserve|application|broker|brokers|amenity|move-?in)\s+fees?\b/gi,
  // "Amenity reservation fee $50": a building fee, not a hold on the home.
  /\b(?:amenity|gym|roof|roof deck|party room|elevator|move-?in|moving)\s+(?:reservation|reserve)\s+fees?\b/gi,
  // Advice, not a request: "Never send money before you see it."
  /\b(?:never|don't|dont|do not|no need to|not)\s+(?:\w+\s+){0,2}(?:send|pay|wire|transfer)\b[^.,;!?\n]*/gi,
  // Buyers are asked for proof of funds or a pre-approval before a showing.
  /\b(?:send|provide|show|submit|bring)\s+(?:a\s+|your\s+)?(?:proof of funds|(?:mortgage\s+)?pre-?approval(?:\s+letter)?)/gi,
  // "No SSN required."
  /\bno\s+(?:ssn|social security number)\b/gi,
  // Numbers with a label are not phone numbers: BBL, BIN, listing or licence ids.
  /\b(?:bbl|bin|block and lot|listing id|listing|id|mls|rls|license|licence|lic)\s*(?:#|no\.?|number)?\s*[#:.-]?\s*\d[\d-]{5,14}/gi,
]

export function neutralise(text) {
  let s = typeof text === 'string' ? text : ''
  for (const re of NEUTRAL) s = s.replace(re, ' ')
  return s
}

export const WORDING_RULES = [
  {
    id: 'payment_method', level: 'high',
    title: 'It names a way to send money',
    fix: 'Take out Zelle, Venmo, Cash App, Western Union, MoneyGram or paying by gift card. How a renter pays is agreed after they have seen the home.',
    patterns: [
      /\b(?:zelle|venmo|cash ?app|western union|money ?gram|paypal friends)\b/i,
      // A gift card as a way to pay; "a $500 gift card when you sign" is a perk.
      /\b(?:pay|paid|paying|send|buy|purchase|accept|accepts|accepted|in|with|by|via)\s+(?:\S+\s+){0,2}gift ?cards?\b/i,
    ],
  },
  {
    // A wire or crypto is a scam sign for a rental. A sale's contract deposit
    // or closing often goes by wire, so for a sale it is only looked at.
    id: 'wire_or_crypto', level: 'high', saleLevel: 'medium',
    title: 'It asks for a wire transfer or crypto',
    fix: 'Take out wire transfers and crypto. How the money moves is agreed after a viewing, with the brokerage or the closing attorney.',
    patterns: [
      /\bwire (?:transfer|the (?:money|deposit|rent|funds|payment)|your (?:money|deposit|rent|funds|payment)|money|funds|payment)\b/i,
      /\b(?:bitcoin|crypto|cryptocurrency|usdt)\b/i,
    ],
  },
  {
    id: 'money_before_viewing', level: 'high',
    title: 'It asks for money before a viewing',
    fix: 'Take out any deposit, hold fee or payment asked for before the renter has seen the home. No money changes hands on Cuna before a viewing.',
    patterns: [
      /\b(?:send|pay|wire|transfer|deposit)\b[^.!?\n]{0,40}\bbefore\s+(?:the\s+|a\s+|any\s+|you\s+|we\s+|i\s+)?(?:view|viewing|see|seeing|showing|tour|visit)/i,
      /\b(?:hold|holding|reserve|reservation) fee\b/i,
      /\bdeposit to (?:secure|hold|reserve)\b[^.!?\n]{0,40}\b(?:before|today|now|asap|immediately|sight unseen)\b/i,
    ],
  },
  {
    // "Landlord is overseas; the super shows it daily" is honest, so an owner
    // who is away is a reason to look, never a refusal.
    id: 'owner_away', level: 'medium',
    title: 'It says the owner is away',
    fix: 'Every home on Cuna can be shown, in person or by live video. If someone else shows it, say who, such as the super.',
    patterns: [
      /\bout of the country\b/i,
      /\b(?:i am|i'm|we are|we're|owner is|landlord is|currently)\s+(?:overseas|abroad|out of town|out of state)\b/i,
    ],
  },
  {
    id: 'cannot_show', level: 'high',
    title: 'It says the home cannot be seen',
    fix: 'Every home on Cuna can be shown, in person or by live video. Take out "keys by mail", "no viewings" or "drive by only", and offer a viewing.',
    patterns: [
      /\b(?:mail|ship|send|post|fedex|courier)(?:ed|ing)?\s+you\s+(?:the\s+)?keys?\b/i,
      /\b(?:mail|ship|fedex|courier)(?:ed|ing)?\s+the\s+keys?\b/i,
      /\bkeys?\s+(?:by|via|through)\s+(?:mail|post|fedex|ups|courier)\b/i,
      // "No viewings." on its own; "No showings Sundays" or "without an appointment" is fine.
      /\bno (?:viewings?|showings?|tours?)(?:\s*(?:[!.;]|$)|\s+(?:at all|possible|available|allowed|needed|necessary)\b)/i,
      /\b(?:can ?not|can't|cannot|unable to) (?:show (?:it|the (?:apartment|unit|home|place|house))|be shown)\b(?!\s+(?:until|before|after|starting|this|on|today|tomorrow|next|yet|during|right now|at the moment)\b)/i,
      /\bdrive by only\b/i,
    ],
  },
  {
    id: 'off_platform', level: 'high',
    title: 'It asks renters to write somewhere else',
    fix: 'Take out WhatsApp, Telegram, "text only" or "contact me at". Renters reach you through Request a tour and messages on Cuna.',
    patterns: [
      /\b(?:whats ?app|telegram|wechat|kik)\b/i,
      /\bon signal\b/i,
      /\b(?:text|call|email) (?:me )?only\b/i,
      /\bcontact me (?:directly )?(?:at|on|via)\b(?!\s+(?:cuna|here)\b)/i,
    ],
  },
  {
    id: 'email', level: 'high',
    title: 'It has an email address',
    fix: 'Take out the email address. Renters reach you through Request a tour and messages on Cuna, which keep both addresses private.',
    patterns: [
      /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i,
      /\b(?:at|@)\s*(?:gmail|yahoo|hotmail|outlook|icloud|aol|protonmail|proton)\b/i,
      /\b(?:gmail|yahoo|hotmail|outlook|icloud|aol|protonmail)\s*(?:dot|\.)\s*com\b/i,
    ],
  },
  {
    id: 'phone', level: 'high',
    title: 'It has a phone number',
    fix: 'Take out the phone number. Renters reach you through Request a tour and messages on Cuna.',
    patterns: [
      /(?<![\d$,.])(?:\+?1[\s.-]?)?\(?[2-9]\d{2}\)?[\s.-]?[2-9]\d{2}[\s.-]?\d{4}(?![\d,])/,
    ],
  },
  {
    id: 'link', level: 'medium',
    title: 'It has a link',
    fix: 'Take out the web link. Photos, a video and a 3D tour have their own places on the form.',
    patterns: [
      /\b(?:https?:\/\/|www\.)\S+/i,
      // Lower-case ending only, then a space, a slash or the end: "unit.Co-op"
      // and "building.Me" (a missing space after a full stop) are not links.
      { re: /\b[A-Za-z0-9-]+\.(?:com|net|org|io|co|us|info|biz|ly|me|xyz|site)(?=[\s/)]|[,.;:!?](?:\s|$)|$)/, cs: true },
    ],
  },
  {
    id: 'personal_data', level: 'medium',
    title: 'It asks for private details up front',
    fix: 'Take out requests for a social security number or a credit report link. Screening happens after a viewing, through the brokerage.',
    patterns: [
      // A request, not a mention: "Social Security income welcome" is fine.
      /\b(?:send|provide|share|give|need|require|requires|required|text|email)\s+(?:me\s+|us\s+)?(?:your\s+|a\s+|the\s+)?(?:ssn|social security number|social security card)\b/i,
      /\b(?:ssn|social security number)\s+(?:is\s+)?(?:required|needed|up ?front)\b/i,
      /\bcredit (?:report|check|score)\b[^.!?\n]{0,40}(?:\b(?:this|the following|below) link\b|https?:\/\/|www\.|\b[a-z0-9-]+\.(?:com|net|org)\b)/i,
    ],
  },
]

// A pattern entry is a RegExp or { re, cs }.
const patternOf = (p) => (p instanceof RegExp ? p : p.re)
const caseSensitive = (p) => !(p instanceof RegExp) && Boolean(p.cs)

// The level of a rule for this kind of listing.
export function ruleLevel(rule, listingType) {
  return listingType === 'sale' && rule.saleLevel ? rule.saleLevel : rule.level
}

// The rule ids that are medium for a rental and for a sale. The database
// keeps the same two lists in listing_risk_reasons().
export const MEDIUM_RULE_IDS = WORDING_RULES.filter(r => r.level === 'medium').map(r => r.id)
export const SALE_MEDIUM_RULE_IDS = WORDING_RULES.filter(r => ruleLevel(r, 'sale') === 'medium').map(r => r.id)

// The rule ids 68-no-fake-listings.sql must also know.
export const SERVER_RULE_IDS = WORDING_RULES.map(r => r.id).concat(['price_floor', 'price_band'])

// One JavaScript pattern as the database writes it: \b is \y in Postgres,
// a slash needs no escape, and a quote is doubled inside the SQL string.
export function sqlPattern(re) {
  return patternOf(re).source.replace(/\\b/g, '\\y').replace(/\\\//g, '/').replace(/'/g, "''")
}

// The lines of listing_risk_wording() in the database, generated from the
// rules above. tests/listings-risk.test.mjs checks the script carries them.
export function sqlWordingRows() {
  const rows = []
  for (const rule of WORDING_RULES) {
    for (const p of rule.patterns) rows.push(`('${rule.id}', '${sqlPattern(p)}', ${caseSensitive(p)})`)
  }
  return rows
}
export function sqlNeutralSteps() {
  return NEUTRAL.map(re => `'${sqlPattern(re)}'`)
}

// What was found in a description. [{ id, level, title, fix, match }]
export function scanWording(text, listingType) {
  const raw = typeof text === 'string' ? text : ''
  if (!raw.trim()) return []
  const s = neutralise(raw)
  const out = []
  for (const rule of WORDING_RULES) {
    for (const p of rule.patterns) {
      const m = s.match(patternOf(p))
      if (m) {
        out.push({ id: rule.id, level: ruleLevel(rule, listingType), title: rule.title, fix: rule.fix, match: m[0].trim().slice(0, 60) })
        break
      }
    }
  }
  return out
}

// ---------------------------------------------------------------------------
// Price.
// Cuna has too few live listings for a reliable typical price in most areas,
// and the city's open data (DOF Rolling Sales, /api/market) covers sales by
// building type, not rents by bedroom count. So the check is a FIXED floor
// per bedroom count for New York City, set low on purpose: a real rent under
// it is rare but possible (rent stabilised, a room in an outer borough), so
// it is a medium reason (Cuna looks), never a block. When the page does have
// 8 or more comparable live Cuna listings (same neighborhood, type and
// bedroom count), a price under 60% of their median is also a medium reason.
// The same floors are in 68-no-fake-listings.sql (listing_risk_price_floor).
export const RENT_FLOORS = { 0: 1000, 1: 1200, 2: 1500, 3: 1800, 4: 2100 }
// Sales under $100,000 in the DOF file are mostly transfers inside a family
// or into a company, not market sales (api/market.js leaves them out too).
export const SALE_FLOOR = 100000
export const MIN_COMPARABLES = 8
export const COMPARABLE_SHARE = 0.6

export function priceFloor(listingType, bedrooms) {
  if (listingType === 'sale') return SALE_FLOOR
  const b = Math.floor(Number(bedrooms))
  if (!Number.isFinite(b) || b < 0) return RENT_FLOORS[0]
  return RENT_FLOORS[Math.min(b, 4)]
}

export function median(nums) {
  const a = (Array.isArray(nums) ? nums : []).map(Number).filter(n => Number.isFinite(n) && n > 0).sort((x, y) => x - y)
  if (!a.length) return null
  const mid = Math.floor(a.length / 2)
  return a.length % 2 ? a[mid] : (a[mid - 1] + a[mid]) / 2
}

const money = (n) => '$' + Math.round(n).toLocaleString('en-US')
// "A studio", "A 1-bedroom rental", "A rental with 4 or more bedrooms".
function rentalWord(bedrooms) {
  const b = Math.floor(Number(bedrooms))
  if (!Number.isFinite(b) || b < 1) return 'A studio'
  if (b >= 4) return 'A rental with 4 or more bedrooms'
  return `A ${b}-bedroom rental`
}

export function priceReasons({ listingType, price, bedrooms, comparables }) {
  const p = Number(price)
  if (!Number.isFinite(p) || p <= 0) return []
  const out = []
  const floor = priceFloor(listingType, bedrooms)
  const isSale = listingType === 'sale'
  if (p < floor) {
    out.push({
      id: 'price_floor', level: 'medium',
      title: 'The price is far below what such a home goes for in New York',
      fix: `Check the price. ${isSale ? 'A sale' : rentalWord(bedrooms)} under ${money(floor)}${isSale ? '' : ' a month'} is very rare, so Cuna looks at it before trusting it.`,
    })
  }
  const list = Array.isArray(comparables) ? comparables : []
  const mid = list.length >= MIN_COMPARABLES ? median(list) : null
  if (mid && p < mid * COMPARABLE_SHARE && !out.length) {
    out.push({
      id: 'price_comparables', level: 'medium',
      title: 'The price is far below similar homes on Cuna',
      fix: `Similar homes nearby on Cuna ask about ${money(mid)}. Check the price, or say in the description why it is lower.`,
    })
  }
  return out
}

// ---------------------------------------------------------------------------
// Addresses. Two spellings of one home ("123 East 4th Street Apt 5" and
// "123 E 4th St #5") should be one key. The database index only folds case
// and spaces, so this key is what the risk check compares.
const WORDS = [
  [/\b(?:apartment|apt|unit|suite|ste|no|number|#)\s*\.?\s*#?\s*/g, '#'],
  [/\beast\b/g, 'e'], [/\bwest\b/g, 'w'], [/\bnorth\b/g, 'n'], [/\bsouth\b/g, 's'],
  [/\bstreet\b/g, 'st'], [/\bavenue\b/g, 'ave'], [/\bav\b/g, 'ave'], [/\bplace\b/g, 'pl'],
  [/\broad\b/g, 'rd'], [/\bboulevard\b/g, 'blvd'], [/\bparkway\b/g, 'pkwy'], [/\bdrive\b/g, 'dr'],
  [/\blane\b/g, 'ln'], [/\bterrace\b/g, 'ter'], [/\bcourt\b/g, 'ct'], [/\bsquare\b/g, 'sq'],
  [/\b(\d+)(?:st|nd|rd|th)\b/g, '$1'],
]
export function addressKey(address) {
  let s = String(address || '').toLowerCase().replace(/[.,]/g, ' ')
  for (const [re, to] of WORDS) s = s.replace(re, to)
  return s.replace(/\s*#\s*/g, ' #').replace(/\s+/g, ' ').trim()
}

// ---------------------------------------------------------------------------
// Photos: a 64-bit difference hash (dHash). The browser shrinks a photo to
// 9 x 8 grey pixels (src/lib/photoHash.js); each bit says whether a pixel is
// brighter than the one to its right. Crops, re-saves and resizes change few
// bits, so two hashes within PHOTO_MATCH_BITS of each other are taken to be
// the same picture. A hash can be fooled on purpose, so a match is one
// reason for a look, never a ban.
export const PHOTO_MATCH_BITS = 6

// grey: 72 numbers (9 wide, 8 high, row by row). -> 16 hex characters, or null.
export function dHash(grey) {
  if (!grey || grey.length !== 72) return null
  let hex = ''
  for (let y = 0; y < 8; y++) {
    let byte = 0
    for (let x = 0; x < 8; x++) {
      byte = (byte << 1) | (grey[y * 9 + x] > grey[y * 9 + x + 1] ? 1 : 0)
    }
    hex += byte.toString(16).padStart(2, '0')
  }
  return hex
}

export function hammingHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== 16 || b.length !== 16) return 64
  let d = 0
  for (let i = 0; i < 16; i += 4) {
    let x = parseInt(a.slice(i, i + 4), 16) ^ parseInt(b.slice(i, i + 4), 16)
    while (x) { d += x & 1; x >>= 1 }
  }
  return d
}

// A blank, one-colour or nearly flat picture hashes to almost all zeros and
// would "match" every other flat picture. Those are not compared.
export function usefulHash(hex) {
  if (typeof hex !== 'string' || !/^[0-9a-f]{16}$/.test(hex)) return false
  const ones = 64 - hammingHex(hex, '0000000000000000')
  return ones >= 6 && ones <= 58
}

// Signed 64-bit integer text for the database's bigint column.
export function hashToBigintText(hex) {
  if (!usefulHash(hex)) return null
  const n = BigInt('0x' + hex)
  return (n >= (1n << 63n) ? n - (1n << 64n) : n).toString()
}

// newHashes: hex strings of this listing's photos.
// known: [{ hash, listingId, address }] of the poster's OTHER listings.
// A picture seen on one of them at a different address is a reason; the same
// address (a relisting) is not.
export function photoReasons({ newHashes, known, address }) {
  const mine = (newHashes || []).filter(usefulHash)
  if (!mine.length || !Array.isArray(known) || !known.length) return []
  const key = addressKey(address)
  const hit = known.find(k => usefulHash(k.hash) && addressKey(k.address) !== key && mine.some(h => hammingHex(h, k.hash) <= PHOTO_MATCH_BITS))
  if (!hit) return []
  return [{
    id: 'photo_match', level: 'medium',
    title: 'A photo matches one of your other listings at another address',
    fix: 'Use photos of this home only. If it is the same home, edit that listing instead of posting it again.',
  }]
}

// ---------------------------------------------------------------------------
// Posting pace. A brand-new poster who posts many listings at once, or anyone
// posting a great many in one day, is looked at.
// own: [{ created_at }] of the poster's listings already saved (not this one).
export const NEW_POSTER_DAYS = 7
// Every poster is already approved by a person, and a newly approved agent
// often uploads their whole inventory at once, so the new-poster limit is 10.
export const NEW_POSTER_PER_DAY = 10
export const ANY_POSTER_PER_DAY = 25

export function paceReasons({ own, adding = 1, now = Date.now() }) {
  const times = (own || []).map(r => Date.parse(r?.created_at)).filter(Number.isFinite)
  const day = times.filter(t => now - t < 864e5).length + Math.max(1, adding)
  const first = times.length ? Math.min(...times) : now
  const isNew = now - first < NEW_POSTER_DAYS * 864e5
  if ((isNew && day > NEW_POSTER_PER_DAY) || day > ANY_POSTER_PER_DAY) {
    return [{
      id: 'posting_burst', level: 'medium',
      title: 'Many new listings in one day',
      fix: 'Cuna looks at a burst of new listings before trusting them. Nothing to change if each one is a real home you may advertise.',
    }]
  }
  return []
}

// ---------------------------------------------------------------------------
// The same address and unit, live under another poster.
export function duplicateReasons({ address, live, posterId }) {
  const key = addressKey(address)
  if (!key) return []
  const other = (live || []).find(l => l && l.poster_id !== posterId && addressKey(l.address) === key)
  if (!other) return []
  return [{
    id: 'duplicate_address', level: 'medium',
    title: 'Another account already has this address and unit live',
    fix: 'If this is a different unit, add the unit to the address. If it is the same home, only one listing can be live for it.',
  }]
}

// ---------------------------------------------------------------------------
// Everything together. Every fact is optional: what the page could not find
// out is simply not judged.
//   description, listingType, price, bedrooms, address, posterId
//   comparables  prices of similar live Cuna listings
//   live         [{ poster_id, address }] live listings that may share the address
//   own          [{ created_at }] the poster's other listings
//   adding       how many listings this action creates (CSV: the rows)
//   newHashes, known   see photoReasons
export function assessListing(facts = {}) {
  const reasons = [
    ...scanWording(facts.description, facts.listingType),
    ...priceReasons(facts),
    ...duplicateReasons(facts),
    ...photoReasons(facts),
    ...(facts.own ? paceReasons(facts) : []),
  ]
  const high = reasons.filter(r => r.level === 'high')
  const medium = reasons.filter(r => r.level === 'medium')
  return { level: high.length ? 'high' : medium.length ? 'medium' : 'ok', reasons, high, medium }
}

// One sentence for a toast or a CSV row: the first thing to change.
export function blockMessage(risk) {
  const r = risk?.high?.[0]
  if (!r) return ''
  return `Not posted: ${r.title.charAt(0).toLowerCase() + r.title.slice(1)}${r.match ? ` ("${r.match}")` : ''}. ${r.fix}`
}

// ---------------------------------------------------------------------------
// What the database says when 68-no-fake-listings.sql refuses a listing.
// The trigger raises SQLSTATE P0001 with the hint 'cuna_listing_risk:<id>'.
export const SERVER_HINT = 'cuna_listing_risk'
export function serverRiskId(error) {
  const hint = String(error?.hint || '')
  if (!hint.startsWith(SERVER_HINT + ':')) return null
  return hint.slice(SERVER_HINT.length + 1) || null
}
export function serverRiskMessage(error) {
  const id = serverRiskId(error)
  if (!id) return null
  const rule = WORDING_RULES.find(r => r.id === id)
  if (rule) return `Not saved: ${rule.title.charAt(0).toLowerCase() + rule.title.slice(1)}. ${rule.fix}`
  if (id === 'price_band') return 'Not saved: the price is outside what Cuna accepts for this kind of listing. Check the price.'
  if (id === 'refused') return 'Not saved: Cuna did not approve this listing, so it cannot go live. Write to hello@hellocuna.com if you think that is wrong.'
  return 'Not saved: Cuna could not accept this listing as it is. Check the description and the price.'
}

// What the poster reads when a listing is waiting for Cuna to look at it.
export const REVIEW_MESSAGE =
  'Your listing is saved and waiting for a quick check by Cuna before it goes live. Nothing for you to do. You can still edit it.'
