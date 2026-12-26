// Scam wording (src/lib/scamWords.js), the risk order on /admin → Flags
// (src/lib/flagReview.js), and where the safety words appear. No browser,
// no network.  Run: npm run test:listings
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  SCAM_RULES, scamCodes, hasScamWords, scamLabel, messageWarning, norm, SAFETY_LINE, MESSAGE_ADVICE,
} from '../src/lib/scamWords.js'
import { groupFlagsByRisk, reasonLabel, reasonWeight, riskLevel, FLAG_REASONS } from '../src/lib/flagReview.js'

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')

// ---------------------------------------------------------------- words
test('scam shapes are caught', () => {
  const cases = [
    ['Please send a $300 hold deposit by Zelle to secure it', ['money_before_viewing', 'payment_method']],
    ['I need a holding fee today', ['money_before_viewing']],
    ['You can pay the deposit before the viewing so nobody else takes it', ['money_before_viewing']],
    ['Before the showing, please send the deposit', ['money_before_viewing']],
    ['Wire transfer only', ['payment_method']],
    ['We accept Venmo or Cash App', ['payment_method']],
    ['Buy two Apple gift cards', ['payment_method']],
    ['Payment in bitcoin is fine', ['payment_method']],
    ['Western Union works', ['payment_method']],
    ['Text me on WhatsApp', ['off_platform']],
    ['Email me at my personal email', ['off_platform']],
    ["Let's talk outside of Cuna", ['off_platform']],
    ['I am out of the country on a mission trip', ['cannot_show']],
    ["I'll mail you the keys", ['cannot_show']],
    ["Just drive by but don't go in", ['cannot_show']],
    ['Send me your SSN', ['personal_data']],
    ['Read me back the 6-digit code you got', ['personal_data']],
    ['Get your credit report from this link: cheapreports.com', ['personal_data']],
  ]
  for (const [text, want] of cases) {
    for (const code of want) assert.ok(scamCodes(text).includes(code), `${text} -> ${code} (got ${scamCodes(text)})`)
  }
})

test('ordinary agent messages are left alone', () => {
  const fine = [
    'Hi! The apartment is available March 1. Would Saturday at 11 work for a showing?',
    'The building has wireless internet and is wired for cable.',
    'Please send me a few times before Friday so we can see it together.',
    'The application fee is $20, paid to the management company after you tour.',
    "I can't show it Tuesday, but Wednesday works.",
    'The super can let you in at 5.',
    'Security deposit is one month, due at lease signing.',
    'It is a quiet block, close to the subway.',
    'Thanks, see you at the open house!',
    // Honest lines the reviews found flagged before.
    "I'm out of town this weekend, my colleague can show it Monday.",
    'Are you relocating from out of state?',
    'Many tenants move here from abroad.',
    'Feel free to text me when you arrive.',
    'We accept Social Security income and vouchers.',
    'The credit check is done on our application website after the viewing.',
    'You get a $300 Amazon gift card when you sign.',
    'Deposit at lease signing by bank wire or certified check.',
    'The lock box code will be sent by the super.',
    '',
    null,
  ]
  for (const text of fine) assert.deepEqual(scamCodes(text), [], String(text))
  assert.equal(hasScamWords('See you Saturday'), false)
  assert.equal(messageWarning('See you Saturday'), null)
})

test('text is normalised: case, curly quotes, spacing', () => {
  assert.equal(norm('  Don’t   WIRE\nmoney '), "don't wire money")
  assert.deepEqual(scamCodes('ZELLE'), ['payment_method'])
  assert.deepEqual(scamCodes('I can’t show it in person, I am away'), ['cannot_show'])
})

test('the warning leads with money and is calm plain English', () => {
  const w = messageWarning('Text me on WhatsApp and send the hold deposit by Zelle')
  assert.deepEqual(w.codes, ['money_before_viewing', 'payment_method', 'off_platform'])
  assert.equal(w.text, MESSAGE_ADVICE.money_before_viewing)
  assert.equal(messageWarning('Text me on WhatsApp').text, MESSAGE_ADVICE.off_platform)
  for (const r of SCAM_RULES) {
    assert.ok(MESSAGE_ADVICE[r.code], r.code + ' has advice')
    assert.equal(scamLabel(r.code), r.label)
    assert.ok(r.patterns.length > 0)
  }
  assert.equal(scamLabel('nope'), 'nope')
  for (const s of [SAFETY_LINE, ...Object.values(MESSAGE_ADVICE), ...SCAM_RULES.map(r => r.label)]) {
    assert.doesNotMatch(s, /—/, 'no em dashes: ' + s)
    assert.doesNotMatch(s, /\b(broker|scammer|fraudster)\b/i, s)
  }
  assert.match(SAFETY_LINE, /^No one on Cuna should ask you to pay before a viewing\./)
  // Fits a sale as well as a rental: no lease, no rent.
  assert.doesNotMatch(SAFETY_LINE, /\b(lease|rent)\b/i)
  assert.match(SAFETY_LINE, /wire, Zelle or gift card/)
})

test('rules are about behaviour, never about people', () => {
  const src = read('src/lib/scamWords.js')
  const body = src.slice(src.indexOf('export const SCAM_RULES'))
  for (const word of ['famil(y|ies)\\s+with', 'children', 'religio', 'disab', 'section 8', 'voucher', 'nationality', 'immigra', 'gender', 'race']) {
    assert.doesNotMatch(body, new RegExp(word, 'i'), word)
  }
})

// ---------------------------------------------------------------- admin order
test('flags are grouped per listing and the riskiest listing comes first', () => {
  const rows = [
    { id: 'a1', listing_id: 'A', address: '1 A St', kind: 'low_price', created_at: '2026-12-10T10:00:00Z' },
    { id: 'b1', listing_id: 'B', address: '2 B St', kind: 'reused_photos', created_at: '2026-12-01T10:00:00Z' },
    { id: 'b2', listing_id: 'B', address: '2 B St', kind: 'low_price', created_at: '2026-12-02T10:00:00Z' },
    { id: 'c1', listing_id: 'C', address: '3 C St', kind: 'brand_new_kind', created_at: '2026-12-12T10:00:00Z' },
    { id: 'd1', listing_id: 'D', address: '4 D St', kind: 'low_price', created_at: '2026-12-11T10:00:00Z' },
  ]
  const g = groupFlagsByRisk(rows)
  assert.deepEqual(g.map(x => x.listing_id), ['B', 'D', 'A', 'C'])
  assert.equal(g[0].score, FLAG_REASONS.reused_photos.weight + FLAG_REASONS.low_price.weight)
  assert.deepEqual(g[0].flags.map(f => f.id), ['b1', 'b2'])   // heaviest reason first
  assert.equal(g[0].level, 'high')
  assert.equal(g[3].score, 2)                                 // unknown kind: the default weight
  assert.deepEqual(groupFlagsByRisk(null), [])
})

test('a weight from the database wins; one kind counts once', () => {
  assert.equal(reasonWeight({ kind: 'low_price', weight: 9 }), 9)
  assert.equal(reasonWeight({ kind: 'low_price', risk: '1' }), 1)
  assert.equal(reasonWeight({ kind: 'low_price', weight: null }), FLAG_REASONS.low_price.weight)
  const g = groupFlagsByRisk([
    { id: 1, listing_id: 'X', kind: 'low_price', created_at: '2026-12-01' },
    { id: 2, listing_id: 'X', kind: 'low_price', created_at: '2026-12-02' },
  ])
  assert.equal(g[0].score, FLAG_REASONS.low_price.weight)
  assert.deepEqual([riskLevel(0), riskLevel(3), riskLevel(6)], ['low', 'medium', 'high'])
})

test('every reason code has words, and unknown codes are spelled out', () => {
  assert.equal(reasonLabel('low_price'), 'Price far below the area')
  assert.equal(reasonLabel('reused_photos'), 'Photo matches another listing')
  // 68 writes broad kinds; the rule in the detail gives the exact words.
  assert.equal(reasonLabel('scam_wording', 'listing risk check: owner_away'), 'Says the owner is away')
  assert.equal(reasonLabel('scam_wording', 'listing risk check: wire_or_crypto'), 'Wire transfer or crypto')
  assert.equal(reasonLabel('contact_details', 'listing risk check: link'), 'Link in the description')
  assert.equal(reasonLabel('scam_wording', 'something else'), 'Wording to check in the description')
  for (const k of ['scam_wording', 'contact_details', 'duplicate_address', 'posting_burst', 'owner_away', 'wire_or_crypto']) assert.ok(FLAG_REASONS[k], k)
  assert.equal(reasonLabel('some_new_reason'), 'Some new reason')
  assert.equal(reasonLabel(''), 'Unknown reason')
  for (const r of SCAM_RULES) assert.ok(FLAG_REASONS[r.code], r.code + ' has admin words')
  for (const v of Object.values(FLAG_REASONS)) assert.doesNotMatch(v.label, /—/)
})

// ---------------------------------------------------------------- placement
test('the safety line and the message note are where they should be', () => {
  const detail = read('src/pages/ListingDetail.jsx')
  // Once, in the page's foot, at every width. The bar along the bottom has none.
  assert.match(detail, /<SafetyNote onReport=\{handleReport\} \/>/)
  assert.equal((detail.match(/<SafetyNote /g) || []).length, 1)
  assert.doesNotMatch(read('src/components/listing/detail/StickyActionBar.jsx'), /SafetyNote/)
  assert.match(read('src/components/listing/detail/SafetyNote.jsx'), /Report this listing/)
  const tour = read('src/components/RequestTour.jsx')
  assert.equal((tour.match(/SAFETY_LINE/g) || []).length, 2)   // the import and one line
  assert.equal((tour.match(/fetch\(/g) || []).length, 1)          // still exactly one fetch
  const thread = read('src/components/inbox/Thread.jsx')
  assert.match(thread, /messageWarning\(m\.body\)/)
  assert.match(thread, /if \(!conv\.other_is_poster \|\| !messages\) return out/)   // renters only
  assert.doesNotMatch(thread, /supabase|rpc\(/)                                      // nothing leaves the browser
  const admin = read('src/components/admin/AdminFlags.jsx')
  assert.match(admin, /groupFlagsByRisk\(rows \|\| \[\]\)/)
  assert.match(admin, /<code className="ad-code">\{f\.kind\}<\/code>/)
  assert.doesNotMatch(admin, /supabase\.(rpc|from)/)   // only the existing admin_resolve_flag path
})
