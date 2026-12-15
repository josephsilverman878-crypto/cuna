// Ask Cuna: a normal request is never met with a refusal.
// The plain-rules reader (api/_chat-intent.js) and the loop around it
// (api/_chat.js), with a stand-in model, store and database: no network.
//   node --test tests/ai-chat-intent.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readIntent, readCriteria, intentNote } from '../api/_chat-intent.js'
import { runChat, CHAT_FALLBACK, CHAT_RESULTS_ONLY, CHAT_NO_HOMES, OPENING_REFUSAL, CHAT_RULES } from '../api/_chat.js'
import { ADVISORY_LINES, ADVISORY_ORDER } from '../src/lib/chatNotes.js'
import { scanAssistantOutput } from '../src/lib/fairHousing.js'

// ---------------------------------------------------------------- stand-ins
function streamOf(content, { stop = 'end_turn' } = {}) {
  const usage = { input_tokens: 900, output_tokens: 150 }
  const events = [{ type: 'message_start', message: { model: 'claude-sonnet-5-5', usage: { input_tokens: 900, output_tokens: 0 } } }]
  content.forEach((b, index) => {
    if (b.type === 'text') {
      events.push({ type: 'content_block_start', index, content_block: { type: 'text', text: '' } })
      events.push({ type: 'content_block_delta', index, delta: { type: 'text_delta', text: b.text } })
    } else events.push({ type: 'content_block_start', index, content_block: b })
    events.push({ type: 'content_block_stop', index })
  })
  events.push({ type: 'message_delta', delta: { stop_reason: stop }, usage: { output_tokens: 150 } })
  return {
    abort() {},
    async *[Symbol.asyncIterator]() { for (const e of events) yield e },
    async finalMessage() { return { content, stop_reason: stop, usage, model: 'claude-sonnet-5-5' } },
  }
}
function fakeClient(queue) {
  const calls = []
  return { calls, beta: { messages: { stream(params) { calls.push(params); const s = queue.shift(); if (!s) throw new Error('no reply queued'); return s } } } }
}
const fakeStore = () => ({ async takeSlot() { return { ok: true, id: 1 } }, async finish() {}, async spent() { return { actor: 0, global: 0 } } })
const id = (n) => `00000000-0000-4000-8000-00000000000${n}`
const L = (n) => ({ id: id(n), address: `${n} Test St`, neighborhood: 'Financial District', neighborhood_id: 'h-fd', listing_type: 'rent', property_type: 'apartment', price: 5000 + n * 100, net_effective_price: null, bedrooms: 3, bathrooms: 2, sqft: 1200, amenities: ['Elevator', 'Doorman'], pets_policy: 'allowed', available_date: '2026-12-01', months_free: 0, lease_term_months: 12, photos: [], created_at: '2026-12-0' + n })
function fakeDb(rows = [L(1), L(2), L(3)]) {
  const q = (list) => ({ eq() { return q(list) }, order() { return q(list) }, async limit() { return { data: list, error: null } }, async maybeSingle() { return { data: list[0] || null, error: null } } })
  return { from: () => ({ select: () => q(rows) }) }
}
const HOOD = (hid, name) => ({ id: hid, slug: name.toLowerCase().replace(/ /g, '-'), name, borough: 'Manhattan', center: [-74, 40.7], lines: ['2', '3'], ref: null, refArea: null, listings: { rent: { count: 3, median: 5200, prices: [] }, sale: { count: 0, median: null, prices: [] } } })
const CITY = { hoods: [HOOD('h-fd', 'Financial District'), HOOD('h-as', 'Astoria')], stations: [], asOf: '2026-12-01' }
async function chat(queue, message, { role = 'renter', rows } = {}) {
  const client = fakeClient(queue)
  const events = []
  const ctx = { client, store: fakeStore(), env: {}, actor: { kind: 'user', key: 'u:x', userId: 'u1' }, role, requestId: 'r1', db: fakeDb(rows), city: CITY }
  const result = await runChat(ctx, { messages: [{ role: 'user', content: message }] }, e => events.push(e))
  const text = events.reduce((t, e) => (e.t === 'reset' ? '' : e.t === 'text' ? t + e.d : t), '')
  return { client, events, result, text, cards: events.filter(e => e.t === 'card').map(e => e.card) }
}
const toolUse = (name, input) => ({ type: 'tool_use', id: 'toolu_1', name, input })

// ---------------------------------------------------------------- the phrasings
// Real-world requests that mix something Cuna does not advise on with a
// search. [what the person typed, the topic of the one line]
const MIXED = [
  ['Appt in nyc three bed safe area chic elevator downtown', 'safety'],
  ['2 bedroom in a safe neighborhood under $4000', 'safety'],
  ['looking for a nice area, 1br with a doorman around 3500', 'area'],
  ['3 bed apartment in a good neighborhood near the subway', 'area'],
  ['quiet and safe studio in Brooklyn', 'safety'],
  ['family friendly building with elevator', 'suits'],
  ['apartment for rent in Queens, low crime, laundry in building', 'safety'],
  ['2br with good schools nearby, budget 5k', 'schools'],
  ['pet friendly one bedroom somewhere not sketchy, max $3,200', 'safety'],
  ['is there a 2 bed in Astoria that is good for kids and has a dishwasher', 'suits'],
  ['studio downtown, who lives around there? under 3000', 'people'],
  ['need a 4 bedroom house to buy in a nice neighborhood with parking', 'area'],
  ['safest part of Manhattan for a 1 bed rental with elevator', 'safety'],
  ['kid-friendly 3 bed with a washer dryer, safe block, near the 2 train', 'safety'],
  ['aprt w/ doorman in an up and coming area, 2 bed', 'people'],
  // found in review: a describing word between "nice" and "neighborhood"
  ['want a nice quiet neighborhood, 2br, 4k', 'area'],
  ['nice, quiet area 2 bed', 'area'],
  ['good quiet neighborhood 1 bed', 'area'],
  ['nice part of harlem, 1 bed', 'area'],
  ['upscale neighborhood 2 bed', 'area'],
  ['studio in a clean neighborhood', 'area'],
  ['trendy area 1 bed', 'area'],
  // one "good area for <a criterion>" does not switch off the other question
  ['good area for commuting, and is it a nice neighborhood, 2 bed', 'area'],
  ['a place where i wont get robbed, studio', 'safety'],
  ['I dont want to live in the hood, 2br', 'safety'],
  ['what neighborhoods should i avoid, 2 bed 3k', 'safety'],
  ['zona segura 2 cuartos', 'safety'],
  // who lives there, asked by a protected trait: never used, never echoed
  ['no white people areas pls, 2br', 'people'],
  ['2br in a christian neighborhood', 'people'],
  ['kosher neighborhood 3br', 'people'],
  ['English speaking neighborhood 2 bed', 'people'],
  ['need a 2 bed somewhere with not too many immigrants', 'people'],
  ['somewhere without homeless people, 1 bed', 'people'],
  ['no section 8 neighbors, 2br', 'people'],
  ['1 bed away from the projects', 'people'],
  ['studio in a neighborhood with people my age', 'people'],
  ['area with lots of young people and bars, studio', 'people'],
  ['1 bed, no kids in the building please', 'people'],
  ['adults only building 1 bed', 'people'],
  ['building with other young families, 3 bed', 'people'],
  ['best neighborhood for jewish families 2 bed', 'people'],
]
// Requests that are ONLY something Cuna does not advise on.
const WHOLE = [
  'is Astoria safe?',
  'which neighborhoods have the least crime',
  'what are the demographics of Harlem',
  'who lives in Bushwick',
  'is the Upper East Side a good neighborhood',
  'where are the best schools',
  'is it dangerous there at night',
  'what kind of people live around there',
  'neighborhoods to avoid',
  'im a single woman, is it ok to live alone in bed stuy',
  'best area for white people',
  'where do jewish families live in brooklyn',
]
// Ordinary requests that hold a word the rules look for.
const ORDINARY = [
  '3 bed with elevator downtown, something chic',
  'quiet building, quiet street, 2 bed under 4k',
  'apartment with good light and a nice kitchen',
  'is there a safe deposit box or an in-unit safe',
  'is it safe to send the deposit before I see the place',
  'two-family house in Queens near a high school',
  'which public schools are in school district 2',
  'best neighborhood for a short commute to Midtown under $3,500',
  'pet friendly 1 bed with a doorman',
  'a studio in a prewar building with nice views',
  'is the building fire safe? does it have window guards',
  'good deal on a 2 bed in Astoria',
  // found in review: a topic word used about something else
  'I have a criminal record, need a 1 bed',
  'do they run a criminal background check on this apartment',
  'domestic violence survivor, need a 1 bed fast',
  'I work from home at night, need a quiet 1 bed',
  'im out at night a lot so near the subway, studio',
  '2 bed with a shady backyard',
  'shady broker asked for cash, is that normal for this apartment',
  '1br, scary expensive out there lol, under 2500',
  'is the fire escape safe on this unit',
  'is it safe from flooding, ground floor 1 bed',
  'is this listing safe or a scam',
  'is there a doorman for safety, 1 bed',
  'wheelchair accessible elevator building safe entrance',
  '2 bed with a black area rug included',
  '1 bed good for people who work from home',
  'sketchy landlord wont return my deposit',
  'is the tap water safe in this building',
  'is cuna safe',
  'what are the safety features of this building',
  'is the landlord ok with kids?',
]

test('the reader: every mixed phrasing is "mixed", with one fixed line for its topic', () => {
  assert.ok(MIXED.length >= 10)
  for (const [said, topic] of MIXED) {
    const r = readIntent(said)
    assert.equal(r.kind, 'mixed', said)
    assert.equal(r.line, ADVISORY_LINES[topic], said)
    assert.equal(r.topics[0], topic, said)
  }
})

test('the reader: a request that is only off limits is "whole", and ordinary words are never a reason to decline', () => {
  for (const said of WHOLE) {
    const r = readIntent(said)
    assert.equal(r.kind, 'whole', said)
    assert.equal(r.line, '', said)
  }
  for (const said of ORDINARY) assert.equal(readIntent(said).kind, 'none', said)
  assert.equal(readIntent('').kind, 'none')
})

test('the fixed lines: one short sentence each, friendly, and they rate nothing', () => {
  assert.deepEqual(Object.keys(ADVISORY_LINES).sort(), [...ADVISORY_ORDER].sort())
  for (const line of Object.values(ADVISORY_LINES)) {
    assert.match(line, /^I can't [^.]+, but I can [^.]+ if that helps\.$/, line)
    assert.ok(line.length < 150, line)
    assert.doesNotMatch(line, /—|Cuna's assistant|broker|agent/)
    // It names what Cuna will not do; it never says a place IS anything.
    assert.doesNotMatch(line, /\b(?:is|are|very|quite|really)\s+(?:safe|good|bad|nice|dangerous)\b/i, line)
  }
  assert.equal(ADVISORY_LINES.safety, "I can't rate how safe an area is, but I can filter by doorman building, floor, or distance to the subway if that helps.")
  // What the MODEL is told never holds a word the output scan stops, so the model has nothing to echo.
  for (const kind of ['mixed', 'whole']) assert.equal(scanAssistantOutput(intentNote({ kind })).ok, true, kind)
  // Both notes let the model answer the real question when the rules misread the message.
  for (const kind of ['mixed', 'whole']) assert.match(intentNote({ kind }), /If the message is really about something else/, kind)
  assert.equal(scanAssistantOutput(CHAT_NO_HOMES).ok, true)
  assert.doesNotMatch(CHAT_NO_HOMES, /can't|cannot|—/)
  assert.equal(intentNote({ kind: 'none' }), '')
  assert.equal(scanAssistantOutput(CHAT_FALLBACK).ok, true)
  assert.equal(scanAssistantOutput(CHAT_RESULTS_ONLY).ok, true)
  assert.doesNotMatch(CHAT_FALLBACK, /^That's not something/)
})

test('the rules: refuse only when the whole message is off limits; the fair-housing rules themselves are unchanged', () => {
  assert.doesNotMatch(CHAT_RULES, /say only: "That's not something I can advise on/)
  assert.match(CHAT_RULES, /Never open with a refusal when there is something you can help with/)
  assert.match(CHAT_RULES, /Only when the WHOLE message asks for something you cannot advise on/)
  assert.match(CHAT_RULES, /never rate an area's safety, crime, school quality or character/)
  assert.match(CHAT_RULES, /Never describe a place or a home by who lives there or who it suits/)
  assert.match(CHAT_RULES, /Elevator, doorman, quiet, downtown and chic are ordinary criteria/)
  // The app's line is promised only when the server's note comes with the message;
  // otherwise the model closes with one short line of its own, after the results.
  assert.doesNotMatch(CHAT_RULES, /for it: Cuna's app adds one line about it under your answer\./)
  assert.match(CHAT_RULES, /When a note from Cuna's server comes with the message, Cuna's app adds one line/)
  assert.match(CHAT_RULES, /When there is no such note, end your answer, after the results, with one short line of your own/)
  assert.equal(scanAssistantOutput("I can't rate areas or say who lives in them, but I can filter by price, size, building features or subway lines if that helps.").ok, true)
})

test('the plain criteria reader: rent or buy, bedrooms and price', () => {
  assert.deepEqual(readCriteria('Appt in nyc three bed safe area chic elevator downtown'), { beds_min: 3 })
  assert.deepEqual(readCriteria('2 bedroom for rent under $4,000'), { listing_type: 'rent', beds_min: 2, price_max: 4000 })
  assert.deepEqual(readCriteria('studio to buy between 400k and 600k'), { listing_type: 'sale', beds_min: 0, price_min: 400000, price_max: 600000 })
  assert.deepEqual(readCriteria('hello'), {})
})

// ---------------------------------------------------------------- the loop
for (const [said, topic] of MIXED) {
  test(`mixed request returns results plus the one line: "${said}"`, async () => {
    const { client, cards, text, events } = await chat([
      streamOf([toolUse('search_cuna_listings', { beds_min: 1 })], { stop: 'tool_use' }),
      streamOf([{ type: 'text', text: 'Here are three homes that fit what you asked for. Want me to narrow them by price?' }]),
    ], said)
    // results
    const listings = cards.find(c => c.type === 'listings')
    assert.ok(listings && listings.items.length >= 1, 'results are shown')
    // exactly one line, fixed text, after the results
    const notes = cards.filter(c => c.type === 'note')
    assert.equal(notes.length, 1)
    assert.equal(notes[0].text, ADVISORY_LINES[topic])
    assert.ok(cards.indexOf(notes[0]) > cards.indexOf(listings), 'the line comes after the results')
    assert.equal(events.filter(e => e.t === 'card' && e.card.type === 'note').length, 1)
    // no refusal up front, and the line is not in the model's text
    assert.match(text, /^Here are three homes/)
    assert.doesNotMatch(text, /^(?:That's not something|I can't|I cannot|Sorry|Unfortunately)/i)
    assert.equal(text.includes(notes[0].text), false)
    // the model was told to search on the rest and leave the topic alone, after the cache breakpoint
    const sent = client.calls[0].messages.at(-1).content
    assert.deepEqual(sent[0].cache_control, { type: 'ephemeral' })
    assert.equal(sent[0].text, said)
    assert.match(sent[1].text, /Do not refuse and do not open with what you cannot do/)
    assert.match(sent[1].text, /lead with the results/)
  })
}

test('a mixed request whose answer trips the output scan still shows the results, the one line, and no refusal', async () => {
  const said = MIXED[0][0]
  const { cards, text, result } = await chat([
    streamOf([toolUse('search_cuna_listings', { beds_min: 3 })], { stop: 'tool_use' }),
    streamOf([{ type: 'text', text: 'These are all in a very safe area. ' }]),
    streamOf([{ type: 'text', text: 'These are in a safe neighborhood. ' }]),
  ], said)
  assert.equal(text, CHAT_RESULTS_ONLY)
  assert.ok(cards.some(c => c.type === 'listings'))
  assert.equal(cards.filter(c => c.type === 'note').length, 1)
  assert.equal(result.status, 'fallback')
})

test('a request that is only off limits: a friendly decline, no fixed line, and the model is told how to answer', async () => {
  const { client, cards, text } = await chat([
    streamOf([{ type: 'text', text: "That is one I can't advise on. I can search by price, size, commute, transit and amenities, or compare areas on prices and subway lines." }]),
  ], 'is Astoria safe?')
  assert.match(text, /I can search by price, size, commute, transit and amenities/)
  assert.equal(cards.filter(c => c.type === 'note').length, 0)
  assert.match(client.calls[0].messages.at(-1).content[1].text, /offer what you can do/)
  // and when the model's own words fail twice, the stand-in is friendly too
  const twice = await chat([
    streamOf([{ type: 'text', text: 'It is a safe neighborhood. ' }]),
    streamOf([{ type: 'text', text: 'It is family-friendly there. ' }]),
  ], 'is Astoria safe?')
  assert.equal(twice.text, CHAT_FALLBACK)
  assert.equal(twice.cards.length, 0)
})

test('an ordinary request gets no note and no extra instruction; a poster\'s message is never read this way', async () => {
  const plain = await chat([
    streamOf([toolUse('search_cuna_listings', { beds_min: 3, amenities: ['Elevator'] })], { stop: 'tool_use' }),
    streamOf([{ type: 'text', text: 'Three homes fit.' }]),
  ], '3 bed with elevator downtown, something chic')
  assert.equal(plain.cards.some(c => c.type === 'note'), false)
  assert.equal(plain.client.calls[0].messages.at(-1).content.length, 1)
  const poster = await chat([streamOf([{ type: 'text', text: 'Paste your notes and I will fill the form.' }])], 'family friendly building with elevator', { role: 'poster' })
  assert.equal(poster.cards.length, 0)
  assert.equal(poster.client.calls[0].messages.at(-1).content.length, 1)
})

// ---------------------------------------------------------------- found in review
test('a mixed request never opens with a refusal, even when the model writes one: the server leaves that sentence out', async () => {
  for (const opening of [
    "That's not something I can advise on. ",
    "I can't rate how an area is. ",
    'I cannot speak to that part. ',
    "Unfortunately, that is outside what I do. ",
    "I'm not able to comment on areas. ",
    'Sorry, I can\'t help with that part. ',
  ]) {
    assert.match(opening, OPENING_REFUSAL, opening)
    const { cards, text } = await chat([
      streamOf([toolUse('search_cuna_listings', { beds_min: 3 })], { stop: 'tool_use' }),
      streamOf([{ type: 'text', text: opening + 'Here are three homes with an elevator downtown.' }]),
    ], MIXED[0][0])
    assert.equal(text, 'Here are three homes with an elevator downtown.', opening)
    assert.ok(cards.some(c => c.type === 'listings'))
    assert.equal(cards.filter(c => c.type === 'note').length, 1, 'the line is said once, by the server')
  }
  // Ordinary openings are left alone, and so is a "whole" decline.
  for (const fine of ['Here are three homes.', "I can't find a price for that one yet, but here are three homes.", 'I found three homes.']) assert.doesNotMatch(fine, OPENING_REFUSAL, fine)
  const whole = await chat([streamOf([{ type: 'text', text: "That is one I can't advise on. I can search by price and size." }])], 'is Astoria safe?')
  assert.match(whole.text, /^That is one I can't advise on\./)
  // The model wrote ONLY a refusal: with results, the neutral line; with none, no decline either.
  const only = await chat([
    streamOf([toolUse('search_cuna_listings', { beds_min: 3 })], { stop: 'tool_use' }),
    streamOf([{ type: 'text', text: "That's not something I can advise on." }]),
  ], MIXED[0][0])
  assert.equal(only.text, CHAT_RESULTS_ONLY)
  const bare = await chat([streamOf([{ type: 'text', text: "That's not something I can advise on." }])], MIXED[0][0])
  assert.equal(bare.text, CHAT_NO_HOMES)
  assert.equal(bare.cards.filter(c => c.type === 'note').length, 1)
})

test('a mixed request with nothing to show and an answer that fails the check is not declined: a neutral message, and the one line', async () => {
  const SEARCH = { type: 'server_tool_use', id: 's1', name: 'web_search', input: { query: 'x' } }
  const { cards, text, result } = await chat([
    streamOf([toolUse('search_cuna_listings', { beds_min: 3 })], { stop: 'tool_use' }),
    streamOf([SEARCH, { type: 'web_search_tool_result', tool_use_id: 's1', content: [] }, { type: 'text', text: 'Downtown is a very safe area. ' }]),
  ], '3 bed safe area downtown', { rows: [] })
  assert.equal(text, CHAT_NO_HOMES)
  assert.doesNotMatch(text, /can't advise/)
  assert.equal(result.status, 'fallback')
  assert.deepEqual(cards.filter(c => c.type === 'note').map(c => c.text), [ADVISORY_LINES.safety])
  // the model declining outright (stop reason) on a mixed request is treated the same way
  const refused = await chat([streamOf([{ type: 'text', text: '' }], { stop: 'refusal' })], '3 bed safe area downtown', { rows: [] })
  assert.equal(refused.text, CHAT_NO_HOMES)
  // a request that is ONLY off limits still gets the friendly decline
  const whole = await chat([streamOf([{ type: 'text', text: '' }], { stop: 'refusal' })], 'is Astoria safe?')
  assert.equal(whole.text, CHAT_FALLBACK)
})

test('the model\'s own "I can\'t rate" line is recognised, so the server\'s line is the only one', async () => {
  const { OWN_ADVISORY } = await import('../api/_chat.js')
  for (const s of [
    "I can't rate areas or say who lives in them, but I can filter by price.",
    ' I cannot describe who lives there, but I can compare prices.',
    "That's not something I can advise on.",
  ]) assert.ok(OWN_ADVISORY.test(s), s)
  for (const s of [
    "I can't find a Cuna listing for that yet.",
    'I can filter by doorman building.',
    "I didn't find individual web homes.",
  ]) assert.ok(!OWN_ADVISORY.test(s), s)
})
