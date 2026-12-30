// The wording round, server and emails: a place for rent or sale on Cuna is
// "a Cuna" in what the server writes for a person to read (emails, the pages
// behind email links, link previews, the assistant's own fixed sentences).
// What the AI model is TOLD stays as it was, apart from one added sentence.
// A home on another website is never a Cuna, so api/_outside.js is untouched.
// Code, table names and web addresses are never renamed. No network, no
// database, no model call.  Run: node --test tests/words-api.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'

import { renderDigest, linesForListing } from '../api/_alerts-email.js'
import { bedsLabel, messageSubject, renderMessageEmail } from '../api/_messaging.js'
import { agentPreview, agentJsonLd, listingPreview, renderGoneHtml, SHARE_IMAGE } from '../api/_share.js'
import { CUNA_WORD_RULE, HOUSE_RULES, LIMIT_MESSAGES, NEUTRAL_FALLBACK } from '../api/_ai-config.js'
import { CHAT_RULES, CHAT_FALLBACK, CHAT_NO_HOMES } from '../api/_chat.js'
import { CLAIM_MESSAGES } from '../api/_claim.js'
import { scanAssistantOutput } from '../src/lib/fairHousing.js'

const DIR = new URL('../api/', import.meta.url)
const read = (f) => readFileSync(new URL(f, DIR), 'utf8')
const noComments = (s) => s.replace(/^\s*\/\/.*$/gm, '')
const count = (s, part) => s.split(part).length - 1
const FILES = readdirSync(DIR).filter(f => f.endsWith('.js'))

// file, the new words (in the file), the old words (gone from it)
const CHANGED = [
  ['_alerts-email.js', "? 'New Cunas for your saved searches'", 'New homes for your saved searches'],
  ['_alerts-email.js', ": 'Updates on Cunas you saved'", 'Updates on homes you saved'],
  ['_alerts-email.js', '>View Cuna</a>', 'View home'],
  ['_alerts-email.js', "'You get these updates because you saved these Cunas.'", 'saved these homes on Cuna'],
  ['_inquiry.js', '`Cuna: ${address}${factsPart}`', '`Home: ${address}'],
  ['_inquiry.js', '`The Cuna: ${listingUrl}`', 'The listing: '],
  ['_inquiry.js', "mailLink(listingUrl, 'See it on Cuna')", 'See the listing on Cuna'],
  ['_inquiry.js', "'This Cuna can no longer be contacted'", 'This listing can no longer be contacted'],
  ['_messaging.js', "|| 'your Cuna'", "'your listing'"],
  ['_messaging.js', '`Cuna: ${home}`', '`Home: ${home}`'],
  ['_freshness.js', '`Your Cuna is now Off-market: ${address}`', 'Your listing is now Off-market'],
  ['_freshness.js', "listing.address || 'your Cuna'", "'your listing'"],
  ['listing-freshness.js', "taken_down: ['Your Cuna is now Off-market'", 'Your listing'],
  ['listing-freshness.js', "confirmed: ['Thanks, your Cuna stays up'", 'This listing'],
  ['listing-freshness.js', 'set the status of your Cuna from your dashboard.', 'the listing status'],
  ['_verify-email.js', "button(url, 'Post your Cuna')", 'Post a listing'],
  ['_claim.js', "'You can still create an agent account and post your Cuna.'", 'post your listing'],
  ['_claim.js', "not_live: 'The Cuna has to be live first.'", 'The listing has to be live'],
  ['recorded-sales.js', "{ error: 'No Cuna on this lot' }", 'No Cuna listing on this lot'],
  ['_share.js', "alt: 'Cuna. Find your Cuna in New York City.'", 'Find your home'],
  ['_share.js', "|| 'A Cuna'", 'Home on Cuna'],
  ['_share.js', '/feed">Browse Cunas</a>', 'Browse homes on Cuna'],
  ['_share.js', '<h1>This Cuna is not available</h1>', 'not listed on Cuna'],
  ['_share.js', ": 'Posts Cunas'", 'Lists homes on Cuna'],
  ['_ai-config.js', 'Browse, saved Cunas and tour requests still work.', 'saved homes'],
  ['_ai-config.js', 'I will suggest neighborhoods and Cunas.', 'listings from Cuna'],
  ['_chat.js', "I'll suggest neighborhoods and Cunas that fit.", 'neighborhoods and homes that fit'],
  ['_chat.js', "I didn't find Cunas to show for that.", "didn't find homes to show"],
  ['_chat-tools.js', "search_cuna_listings: 'Looking through Cunas',", 'Looking through Cuna listings'],
  ['_chat-tools.js', "listing_checkup: 'Checking the Cuna',", 'Checking the listing'],
  ['_ai-fill.js', "'Paste a few lines of notes about the Cuna first.'", 'notes about the home first'],
  ['_ai-listing-qa.js', 'I can answer from the details of this Cuna: price, fees,', "this listing's details"],
  ['_ai-listing-qa.js', "message: 'That Cuna could not be found.'", 'That listing could not be found'],
  ['_ai-recommend.js', "'No active Cunas match that right now.", 'No active listings on Cuna match'],
  ['_ai-recommend.js', ".replace(/\\bL\\d+\\b/g, 'this Cuna')", "'this listing'"],
  ['_ai-city.js', "label: 'Cunas for rent now',", 'Rentals on Cuna now'],
  ['_ai-city.js', "source: 'Cunas marked Active', as_of: asOf,", "'Cuna listings'"],
]

test('the fixed strings: the new words are in the file and the old ones are gone', () => {
  assert.ok(CHANGED.length >= 12)
  for (const [file, now, old] of CHANGED) {
    const src = noComments(read(file))
    assert.ok(src.includes(now), `${file} should say: ${now}`)
    assert.ok(!src.includes(old), `${file} still says: ${old}`)
  }
})

test('the company and the place never meet badly, and it is always "a Cuna" with a capital C', () => {
  for (const f of FILES) {
    if (f === '_outside.js') continue
    const src = noComments(read(f))
    for (const bad of ['Cunas on Cuna', 'Cuna on Cuna', 'Cuna Cunas', "Cuna's Cunas", 'Ask Cuna about this Cuna']) {
      assert.ok(!src.includes(bad), `${f} says: ${bad}`)
    }
    assert.doesNotMatch(src, /\b[Aa]n Cunas?\b/, f)
    assert.doesNotMatch(src, /\b(a|this|your|the|every|these|active) cunas?\b/, f)
  }
})

test('the saved-home email: Cunas in the subject and the footer, and a database line is put right without touching a saved search\'s name', () => {
  const listing = { id: 'l1', address: '1 Elm <b>St</b>', neighborhood: 'Astoria', city: 'Queens', status: 'active' }
  assert.deepEqual(
    linesForListing([{ kind: 'status', message: 'This listing is back on the market' }, { kind: 'price', line: 'Price dropped on "Sunny listing"' }]),
    ['This Cuna is back on the market', 'Price dropped on "Sunny listing"'])
  const both = renderDigest({
    name: 'Ana Lee', base: 'https://x.test',
    groups: [{ listing, rows: [{ kind: 'price', line: 'The listing agent lowered the price of this listing' }] }],
    matches: [{ listing: { ...listing, id: 'l2' }, line: 'New listing matches your saved search "Best listings"' }],
  })
  assert.equal(both.subject, 'Updates on Cunas you saved')
  assert.ok(both.text.includes('A Cuna you saved has changed.'))
  // "listing agent" is a term of the trade and stays; the noun changes.
  assert.ok(both.text.includes('  - The listing agent lowered the price of this Cuna'))
  assert.ok(both.text.includes('New Cunas for your saved searches:'))
  assert.ok(both.text.includes('  - New Cuna matches your saved search "Best listings"'))
  assert.ok(both.text.includes('To stop updates for a Cuna, unsave it in Saved: '))
  // The word is put right BEFORE the escape, so the quotation marks that
  // protect a person's own words are still there to be seen.
  assert.ok(both.html.includes('New Cuna matches your saved search &quot;Best listings&quot;'))
  assert.ok(both.html.includes('1 Elm &lt;b&gt;St&lt;/b&gt;') && !both.html.includes('<b>St</b>'))
  assert.equal(count(both.html, '>View Cuna</a>'), 2)
  // The web address of a Cuna is not renamed.
  assert.ok(both.text.includes('https://x.test/listing/l1'))
  const only = renderDigest({ name: '', groups: [], matches: [{ listing, line: 'New' }, { listing, line: 'New' }], base: 'https://x.test' })
  assert.equal(only.subject, 'New Cunas for your saved searches')
  assert.ok(only.text.includes('2 new Cunas match your saved searches.'))
  const src = read('_alerts-email.js')
  assert.ok(src.includes("import { cunaWords } from '../src/lib/cunaWords.js'"))
  assert.ok(src.includes('lines.push(cunaWords(r.line || r.message))'))
  // The status name the legal pages quote stays.
  assert.ok(src.includes("delisted: 'De-listed'"))
})

test('a message email: the card says Cuna, the fallback is "your Cuna", and the placeholder word is still only compared', () => {
  // 'Home' is what bedsLabel() answers for "no bedrooms saved". It is code:
  // six places compare with it and none prints it (four before the second
  // design of the lead email, LEAD_EMAIL_V2, which added two).
  assert.equal(bedsLabel(null), 'Home')
  assert.equal(count(read('_messaging.js'), "=== 'Home'"), 6)
  assert.equal(count(read('_messaging.js'), "'Home'"), 7, 'the one that is not a comparison is bedsLabel() answering it')
  assert.equal(count(read('_inquiry.js'), "'Home'"), 1)
  assert.ok(read('_inquiry.js').includes("const bedsPart = beds === 'Home' ? '' : beds"))
  const mail = renderMessageEmail({ to: 'poster', listing: { address: '', bedrooms: null, price: 3200 }, senderName: '<i>Rae</i>', messages: [{ body: '<script>1</script>', created_at: '2026-12-08T15:00:00Z' }], threadUrl: 'https://x/inbox/1', unsubscribe: 'https://x/u', replyMode: 'direct' })
  assert.ok(mail.text.includes('\nCuna: your Cuna ($3,200/mo)\n'))
  assert.doesNotMatch(mail.subject + mail.text + mail.html, /\bHome\b|your listing/)
  assert.ok(!mail.html.includes('<script>') && !mail.html.includes('<i>Rae</i>'))
  assert.equal(messageSubject({ to: 'poster', listing: { address: '', bedrooms: 2 }, senderName: 'Rae Renter' }), 'New lead: 2 bed at your Cuna from Rae')
})

test('every value in an email still goes through the one escaper', () => {
  // api/send-inquiry.js holds no HTML of its own: the email is built in
  // api/_inquiry.js, and the one escaper is esc() in api/_links.js.
  assert.match(read('_links.js'), /export const esc = \(v\) => String\(v \?\? ''\)\.replace\(\/\[&<>"'\]\/g/)
  assert.ok(read('send-inquiry.js').includes("import { sendInquiryEmails } from './_inquiry.js'"))
  assert.doesNotMatch(noComments(read('send-inquiry.js')), /<\/?(p|div|a|table|td|h\d|span|strong|br)[ >/]/, 'send-inquiry.js writes HTML of its own')
  assert.ok(read('_inquiry.js').includes('export { esc }'))
  // The wording round removed no escape: the counts are the ones from before
  // it, plus the escapes the second design of the lead email (LEAD_EMAIL_V2)
  // added in its own renderers: 9 in _inquiry.js, 6 in _messaging.js. The
  // old renderers kept every one of theirs (tests/fixtures/lead-email-v1.json
  // is compared byte for byte in tests/lead-email.test.mjs).
  const ESCAPES = { '_inquiry.js': 37, '_messaging.js': 27, '_alerts-email.js': 8, '_freshness.js': 3, '_share.js': 39, '_verify-email.js': 8, 'listing-freshness.js': 7 }
  for (const [f, n] of Object.entries(ESCAPES)) assert.equal(count(read(f), 'esc('), n, f)
})

test('link previews: titles say Cunas alone, descriptions carry the plain words once, in brackets', () => {
  assert.equal(SHARE_IMAGE.alt, 'Cuna. Find your Cuna in New York City.')
  const bare = listingPreview({ id: 'x', status: 'active', address: '' })
  assert.equal(bare.title, 'A Cuna | Cuna')
  assert.doesNotMatch(bare.title, /apartments|homes/)
  const ID = '11111111-1111-4111-8111-111111111111'
  const two = agentPreview({ id: ID, name: 'Dana Lee', active_listings: [{}, {}] }, null)
  assert.equal(two.description, 'Posts Cunas. 2 Cunas (apartments and homes) posted now. See their Cunas.')
  const one = agentPreview({ id: ID, name: 'Dana Lee', active_listings: [{ photo: 'https://p.example/1.jpg' }] }, null)
  assert.equal(one.description, 'Posts Cunas. 1 Cuna (apartments and homes) posted now. See their Cunas.')
  assert.equal(one.imageAlt, 'A Cuna posted by Dana Lee')
  const none = agentPreview({ id: ID, name: 'Dana Lee', active_listings: [] }, null)
  assert.equal(none.description, 'Posts Cunas. See their Cunas (apartments and homes).')
  for (const p of [two, one, none]) {
    assert.equal(count(p.description, '(apartments and homes)'), 1)
    assert.equal(p.title, 'Dana Lee | Cuna')
    // The same words reach the search engine's data.
    assert.equal(JSON.parse(agentJsonLd(p)).description, p.description)
  }
  const gone = renderGoneHtml()
  assert.ok(gone.includes('<title>This Cuna is not available | Cuna</title>') && gone.includes('/feed">Browse Cunas</a>'))
})

test('the assistant: ONE added sentence, defined once and used by the two rule blocks; nothing else it is told has changed', () => {
  assert.equal(CUNA_WORD_RULE, 'A home posted on Cuna is called "a Cuna" (plural "Cunas"); a home on any other website is "a home" or "a listing", never a Cuna.')
  const using = FILES.filter(f => read(f).includes('CUNA_WORD_RULE'))
  assert.deepEqual(using.sort(), ['_ai-config.js', '_chat.js'])
  assert.equal(count(read('_ai-config.js'), 'export const CUNA_WORD_RULE = '), 1)
  assert.equal(count(read('_ai-config.js'), 'CUNA_WORD_RULE'), 2, 'defined once, used once in HOUSE_RULES')
  assert.equal(count(read('_chat.js'), 'CUNA_WORD_RULE'), 2, 'imported once, used once in CHAT_RULES')
  // The last bullet of "Grounding" and the last bullet of "How to help".
  assert.equal(count(HOUSE_RULES, CUNA_WORD_RULE), 1)
  assert.ok(HOUSE_RULES.includes(`exactly as given with the data.\n- ${CUNA_WORD_RULE}\n\nFair housing`))
  assert.equal(count(CHAT_RULES, CUNA_WORD_RULE), 1)
  assert.ok(CHAT_RULES.includes(`Do not re-list the cards.\n- ${CUNA_WORD_RULE}\n\nCuna's data first, then the web`))
  // The rest of what the model is told is as it was: tool names, the table
  // header, the "this listing" instruction, the tool results.
  assert.ok(read('_ai-listing-qa.js').includes('- Speak to the person about "this listing" ("The listing does not say...", "The listing shows...").'))
  assert.ok(read('_ai-recommend.js').includes('Use ONLY the LISTINGS table in the message; each line is one real, active listing.'))
  assert.ok(read('_chat-tools.js').includes("name: 'search_cuna_listings'"))
  assert.ok(read('_chat-tools.js').includes('No active listing on Cuna matches.'))
  assert.ok(CHAT_RULES.includes('- When the person wants homes, call search_cuna_listings.'))
  // The sentence and the server's own fixed lines pass the fair-housing scan.
  for (const s of [CUNA_WORD_RULE, CHAT_FALLBACK, CHAT_NO_HOMES, NEUTRAL_FALLBACK, ...Object.values(LIMIT_MESSAGES)]) {
    assert.equal(scanAssistantOutput(s).ok, true, s)
    assert.doesNotMatch(s, /[—–!]/, s)
  }
})

test('kept on purpose: a home on another site, listing agent, the words the legal pages quote, the word lists that read other people\'s text', () => {
  // A home on another website is never a Cuna: the emails to agents who
  // never signed up are word for word what they were.
  const outside = read('_outside.js')
  for (const bad of ['a Cuna', 'this Cuna', 'Cunas']) assert.ok(!outside.includes(bad), `api/_outside.js says: ${bad}`)
  assert.equal(count(outside, "=== 'Home'"), 1)
  assert.ok(outside.includes("'Add your photos to this listing on Cuna'"))
  assert.ok(outside.includes('`Home: ${home}`'))
  const KEPT = [
    ['_inquiry.js', "|| 'the listing agent'"],
    ['_claim.js', "not_authorized: 'Tick \"I am authorized to advertise this home\" first.'"],
    ['_alerts-email.js', "off_market: 'Off-market', delisted: 'De-listed',"],
    ['_chat-check.js', "'homes for sale'"],
    ['_chat-check.js', 'apartment|apt|unit|listing|listed|for rent|for sale'],
    ['_reply-clean.js', "'listing', 'open', 'house', 'home'"],
    ['_ai-listing-qa.js', "'your', 'listing', 'listed', 'lists'"],
    // A description of the physical place is still written with "home".
    ['_ai-draft.js', "f.property_type ? TYPES[f.property_type] : 'home'"],
  ]
  for (const [file, text] of KEPT) assert.ok(read(file).includes(text), `${file} lost: ${text}`)
  assert.equal(CLAIM_MESSAGES.not_authorized, 'Tick "I am authorized to advertise this home" first.')
})

test('only words changed: no new route, and tables, columns, routes and flags are as they were', () => {
  const routes = FILES.filter(f => !f.startsWith('_'))
  assert.equal(routes.length, 12, routes.join(', '))
  assert.ok(read('_freshness.js').includes("env.LISTING_FRESHNESS_ENABLED === 'true'"))
  assert.ok(read('_freshness.js').includes('/api/listing-freshness?l=${listingId}'))
  assert.ok(read('_freshness.js').includes(".from('listings').update({ status: 'off_market' })"))
  assert.ok(read('_verify-email.js').includes("baseUrl(env) + '/post-listing'"))
  assert.ok(read('_inquiry.js').includes("siteUrl + '/listing/' + listing.id"))
  assert.ok(read('_share.js').includes('url: `${site}/listing/${listing.id}`'))
  assert.ok(read('_ai-listing-qa.js').includes("db.rpc('get_listing_public', { p_id: id })"))
  assert.ok(read('_ai-recommend.js').includes("output: { kind: 'listings',"))
  assert.ok(read('_chat-tools.js').includes("cards: [{ type: 'listings', items: shown.map(listingCard), total: fit.length }]"))
  // No sign-up wall was added on the way: the lot check and the previews
  // still answer anyone.
  assert.ok(read('recorded-sales.js').includes('res.status(404).json({ error:'))
})
