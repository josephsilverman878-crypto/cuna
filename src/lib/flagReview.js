// How /admin → Flags orders and names what the database flagged. Pure, no
// imports, runs under plain Node (tests/listings-scam-words.test.mjs).
//
// The rows come from admin_listing_flags() (46-wave4-broker-tools.sql), one
// row per open flag: { id, listing_id, address, listing_status, poster_email,
// kind, detail, created_at, ... }. A later script may add a numeric `weight`
// (or `risk`) per row; when present it wins over the defaults here, so the
// database stays the place that decides how much a reason counts.
//
// This only ORDERS the list for a person to read. It decides nothing about
// the listing, writes nothing, and does not touch the Verified badge (that
// is listings_verified() in the database, and nothing else).

// The words an admin reads for each reason code. Unknown codes still show,
// spelled out from the code itself, so a new kind from the database is
// never hidden.
export const FLAG_REASONS = {
  owner_report:         { label: 'Owner says they did not list it', weight: 6 },
  scam_report:          { label: 'Reported as a scam', weight: 5 },
  reused_photos:        { label: 'Photo matches another listing', weight: 4 },
  photo_match:          { label: 'Photo matches another listing', weight: 4 },
  duplicate_address:    { label: 'Same address live under another poster', weight: 4 },
  money_before_viewing: { label: 'Asks for money before a viewing', weight: 4 },
  payment_method:       { label: 'Zelle, Venmo, money transfer app or gift card', weight: 4 },
  wire_or_crypto:       { label: 'Wire transfer or crypto', weight: 3 },
  owner_away:           { label: 'Says the owner is away', weight: 2 },
  low_price:            { label: 'Price far below the area', weight: 3 },
  price_comparables:    { label: 'Price far below similar Cuna listings', weight: 3 },
  price_floor:          { label: 'Price below the floor for its size', weight: 3 },
  cannot_show:          { label: 'Owner away or keys by mail', weight: 3 },
  personal_data:        { label: 'Asks for an SSN or a code', weight: 3 },
  off_platform:         { label: 'Asks to move off Cuna', weight: 2 },
  email:                { label: 'Email address in the description', weight: 2 },
  phone:                { label: 'Phone number in the description', weight: 2 },
  link:                 { label: 'Link in the description', weight: 1 },
  // The two kinds 68-no-fake-listings.sql writes for wording it only looks
  // at. Its `detail` names the rule ('listing risk check: owner_away'), and
  // reasonLabel() uses that rule's words when it can.
  contact_details:      { label: 'Link in the description', weight: 1 },
  scam_wording:         { label: 'Wording to check in the description', weight: 2 },
  posting_burst:        { label: 'Many new listings at once', weight: 2 },
  new_poster:           { label: "A new poster's first listing", weight: 1 },
}

const DEFAULT_WEIGHT = 2

// 'reused_description' -> 'Reused description' for a code with no words yet.
function spellOut(code) {
  const s = String(code || '').replace(/[_-]+/g, ' ').trim()
  return s ? s[0].toUpperCase() + s.slice(1) : 'Unknown reason'
}

// The rule a 68 flag was raised for, from its detail: 'listing risk check: <id>'.
export function detailRule(detail) {
  const m = /^listing risk check: ([a-z_]+)$/.exec(String(detail || ''))
  return m ? m[1] : null
}

// kind: the flag's kind. detail (optional): its detail, which may name the
// exact rule behind a broad kind such as scam_wording.
export function reasonLabel(kind, detail) {
  const rule = detailRule(detail)
  if (rule && FLAG_REASONS[rule]) return FLAG_REASONS[rule].label
  return FLAG_REASONS[kind]?.label || spellOut(kind)
}

export function reasonWeight(row) {
  const raw = row?.weight ?? row?.risk
  if (raw !== null && raw !== undefined && raw !== '' && Number.isFinite(Number(raw))) return Number(raw)
  return FLAG_REASONS[row?.kind]?.weight ?? DEFAULT_WEIGHT
}

// 'high' at 6 or more, 'medium' at 3 or more, else 'low'.
export function riskLevel(score) {
  if (score >= 6) return 'high'
  if (score >= 3) return 'medium'
  return 'low'
}

const time = (iso) => {
  const t = new Date(iso).getTime()
  return Number.isFinite(t) ? t : 0
}

// One entry per listing, most risk first:
//   [{ listing_id, address, listing_status, poster_email, score, level,
//      newest, flags: [row, ...] }]
// score adds the weights of the listing's rows (each kind counted once).
// Ties go to the listing flagged most recently. Inside a listing the
// heaviest reason comes first, then the newest.
export function groupFlagsByRisk(rows) {
  const by = new Map()
  for (const r of rows || []) {
    if (!r) continue
    const key = r.listing_id ?? 'row:' + r.id
    let g = by.get(key)
    if (!g) {
      g = { listing_id: r.listing_id, address: r.address, listing_status: r.listing_status, poster_email: r.poster_email, flags: [], newest: 0 }
      by.set(key, g)
    }
    g.flags.push(r)
    g.newest = Math.max(g.newest, time(r.created_at))
  }
  const out = []
  for (const g of by.values()) {
    const seen = new Map()
    for (const f of g.flags) seen.set(f.kind, Math.max(seen.get(f.kind) ?? -Infinity, reasonWeight(f)))
    const score = [...seen.values()].reduce((a, b) => a + b, 0)
    g.flags.sort((a, b) => (reasonWeight(b) - reasonWeight(a)) || (time(b.created_at) - time(a.created_at)))
    out.push({ ...g, score, level: riskLevel(score) })
  }
  out.sort((a, b) => (b.score - a.score) || (b.newest - a.newest))
  return out
}
