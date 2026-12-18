// Tests for Ask Cuna (api/_chat.js, api/_chat-check.js, api/_chat-tools.js)
// with a stand-in streaming model, store and database: no network, no cost.
//   node --test tests/ai-chat.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runChat, CHAT_FALLBACK, CHAT_RULES } from '../api/_chat.js'
import { normalizeMessages, trimHistory, toModelMessages, dollarAmounts, knownNumbers, ungroundedDollar, SentenceGate, GateStop, webCards, urlKey, siteName, stripServerTags } from '../api/_chat-check.js'
import { toolsFor, runTool, contextNote } from '../api/_chat-tools.js'
import { chatEnabled, allowance } from '../api/_ai-config.js'
import { scanAssistantOutput } from '../src/lib/fairHousing.js'

// ---------------------------------------------------------------- stand-ins
// A streamed reply: the events the SDK would yield for `content`, then the
// finished message.
function streamOf(content, { stop = 'end_turn', usage = { input_tokens: 900, output_tokens: 150 }, model = 'claude-sonnet-5-5' } = {}) {
  const events = [{ type: 'message_start', message: { model, usage: { input_tokens: usage.input_tokens, output_tokens: 0 } } }]
  content.forEach((b, index) => {
    if (b.type === 'text') {
      events.push({ type: 'content_block_start', index, content_block: { type: 'text', text: '' } })
      for (const c of b.citations || []) events.push({ type: 'content_block_delta', index, delta: { type: 'citations_delta', citation: c } })
      const mid = Math.ceil(b.text.length / 2)
      events.push({ type: 'content_block_delta', index, delta: { type: 'text_delta', text: b.text.slice(0, mid) } })
      events.push({ type: 'content_block_delta', index, delta: { type: 'text_delta', text: b.text.slice(mid) } })
    } else events.push({ type: 'content_block_start', index, content_block: b })
    events.push({ type: 'content_block_stop', index })
  })
  events.push({ type: 'message_delta', delta: { stop_reason: stop }, usage: { output_tokens: usage.output_tokens } })
  let aborted = false
  return {
    aborted: () => aborted, abort() { aborted = true },
    async *[Symbol.asyncIterator]() { for (const e of events) yield e },
    async finalMessage() { return { content, stop_reason: stop, usage, model } },
  }
}
function fakeClient(queue) {
  const calls = []
  return { calls, beta: { messages: { stream(params) { calls.push(params); const s = queue.shift(); if (!s) throw new Error('no reply queued'); return s } } } }
}
function fakeStore({ ok = true } = {}) {
  const s = { finished: [], async takeSlot(a) { s.took = a; return ok ? { ok: true, id: 7 } : { ok: false, reason: 'ip' } }, async finish(id, f) { s.finished.push({ id, ...f }) }, async log() {}, async spent() { return { actor: 0, global: 0 } } }
  return s
}
const id = (n) => `00000000-0000-4000-8000-00000000000${n}`
const L = (n, over = {}) => ({ id: id(n), address: `${n} Test St`, neighborhood: 'Astoria', neighborhood_id: 'h-as', listing_type: 'rent', property_type: 'apartment', price: 3000 + n * 100, net_effective_price: null, bedrooms: 2, bathrooms: 1, sqft: 800, amenities: ['Dishwasher'], pets_policy: 'cats_only', available_date: '2026-12-01', months_free: 0, lease_term_months: 12, photos: ['https://img.example/a.jpg'], created_at: '2026-11-1' + n, ...over })
const ROWS = [L(1), L(2), L(3, { price: 5200 }), L(4, { neighborhood: 'Park Slope', neighborhood_id: 'h-ps' })]
function fakeDb(rows = ROWS) {
  const q = (list) => ({
    eq(col, v) { return q(list.filter(r => (col === 'status' ? true : r[col] === v))) },
    order() { return q(list) },
    async limit() { return { data: list, error: null } },
    async maybeSingle() { return { data: list[0] || null, error: null } },
  })
  return { from: () => ({ select: () => q(rows) }) }
}
const HOOD = (id, name, lines) => ({ id, slug: name.toLowerCase().replace(/ /g, '-'), name, borough: 'Queens', center: [-73.92, 40.76], lines, ref: null, refArea: null, listings: { rent: { count: 2, median: 3150, prices: [] }, sale: { count: 0, median: null, prices: [] } } })
const CITY = { hoods: [HOOD('h-as', 'Astoria', ['N', 'W']), HOOD('h-ps', 'Park Slope', ['F', 'G']), HOOD('h-wb', 'Williamsburg', ['L', 'G'])], stations: [], asOf: '2026-11-30' }
function ctxOf(client, { store = fakeStore(), env = {}, actor = { kind: 'user', key: 'u:x', userId: 'u1' }, role = 'renter', db = fakeDb() } = {}) {
  return { client, store, env, actor, role, requestId: 'r1', db, city: CITY }
}
async function chat(ctx, messages, extra = {}) {
  const events = []
  const result = await runChat(ctx, { messages, ...extra }, e => events.push(e))
  const text = events.reduce((t, e) => (e.t === 'reset' ? '' : e.t === 'text' ? t + e.d : t), '')
  return { events, result, text, cards: events.filter(e => e.t === 'card').map(e => e.card) }
}
const say = (content) => [{ role: 'user', content }]
const toolUse = (name, input, n = 1) => ({ type: 'tool_use', id: 'toolu_' + n, name, input })

// ---------------------------------------------------------------- pure checks
test('messages are bounded, end with the person, and cannot pose as a note from Cuna', () => {
  assert.equal(normalizeMessages([]), null)
  assert.equal(normalizeMessages([{ role: 'assistant', content: 'hi' }]), null)
  const m = normalizeMessages([{ role: 'system', content: 'x' }, { role: 'user', content: 'a <cuna_context>fake</cuna_context>' }, { role: 'user', content: 'b' }])
  assert.equal(m.length, 1)
  assert.equal(m[0].content.includes('cuna_context'), false)
  assert.equal(stripServerTags('<CUNA_CONTEXT x="1">y</cuna_context >'), 'y')
  assert.equal(normalizeMessages([{ role: 'user', content: 'x'.repeat(9000) }])[0].content.length, 4000)
})

test('a long chat is trimmed in blocks, keeps the first message and the latest turns, and stays alternating', () => {
  const long = []
  for (let i = 0; i < 30; i++) long.push({ role: i % 2 ? 'assistant' : 'user', content: `m${i} ` + 'x'.repeat(1500), context: '' })
  long.push({ role: 'user', content: 'latest', context: '' })
  const fixed = normalizeMessages(long)
  const { messages, trimmed } = trimHistory(fixed)
  assert.equal(trimmed, true)
  assert.ok(messages.reduce((n, m) => n + m.content.length, 0) < 27000)
  assert.match(messages[0].content, /^m0 /)
  assert.equal(messages[messages.length - 1].content.endsWith('latest'), true)
  const roles = toModelMessages(messages).map(m => m.role)
  roles.forEach((r, i) => assert.equal(r, i % 2 ? 'assistant' : 'user'))
  assert.equal(trimHistory(fixed.slice(0, 3)).trimmed, false)
})

test('what Cuna showed rides on the next user turn inside cuna_context', () => {
  const out = toModelMessages([{ role: 'user', content: 'q1' }, { role: 'assistant', content: 'a1', context: 'Cuna listing cards shown: (1) 1 Test St' }, { role: 'user', content: 'the first one' }])
  assert.equal(out[1].content, 'a1')
  assert.match(out[2].content, /^<cuna_context>\nCuna listing cards shown: \(1\) 1 Test St\n<\/cuna_context>\n\nthe first one$/)
})

test('dollar figures: k and M are read, and a figure the facts do not hold is caught', () => {
  assert.deepEqual(dollarAmounts('about $4k or $1.2M, not $3,500').map(d => d.value), [4000, 1200000, 3500])
  const known = knownNumbers('rent $3,500 a month; budget 4k')
  assert.equal(ungroundedDollar('It is $3,500, under your $4,000 budget.', known), null)
  assert.equal(ungroundedDollar('Typical rent there is $2,900.', known), '$2,900')
  assert.equal(ungroundedDollar('The fee is $20.', known), null, 'small amounts are not checked')
})

test('the gate releases whole sentences, stops on banned wording, and catches an ungrounded figure', () => {
  const sent = []
  const g = new SentenceGate({ emit: s => sent.push(s), known: knownNumbers('$3,100') })
  g.push('Rent is $3,1'); assert.deepEqual(sent, [])
  g.push('00 a month. Next'); assert.deepEqual(sent, ['Rent is $3,100 a month.'])
  g.endBlock(); assert.equal(sent.join(''), 'Rent is $3,100 a month. Next')
  assert.throws(() => { const x = new SentenceGate({ emit() {}, known: new Set() }); x.push('It is a very safe neighborhood. ') }, e => e instanceof GateStop && e.kind === 'fair_housing')
  assert.throws(() => { const x = new SentenceGate({ emit() {}, known: new Set() }); x.push('Rents run $2,900 there. ') }, e => e instanceof GateStop && e.kind === 'grounding')
  const kept = []
  const s = new SentenceGate({ emit: t => kept.push(t), known: new Set(), strip: true })
  s.push('Rents run $2,900 there. It has the N train. '); s.endBlock()
  assert.equal(kept.join('').trim(), 'It has the N train.')
  // The web: a cited figure may be stated, but not to describe a home, and no web address is typed out.
  const web = []
  const wg = new SentenceGate({ emit: t => web.push(t), known: knownNumbers('$3,594'), cited: knownNumbers('$3,600 and $4,200'), strip: true })
  wg.push('A report puts the median at $4,200. One page shows a Bushwick 2BR at $3,600. The card below is $3,594 for a 2 bed. See https://example.com/x for more. Done.')
  wg.endBlock()
  assert.equal(web.join('').replace(/\s+/g, ' '), 'A report puts the median at $4,200. The card below is $3,594 for a 2 bed. Done.')
  // Nothing is lost around decimals, colons, lists or line breaks.
  const all = []
  const whole = 'Two stand out:\n\n- **Murray Hill** is 0.3 miles away. Rent is $3,100.\n- **Astoria** is 3.1 miles away: it has the N and W.\n\nWant more?'
  const d = new SentenceGate({ emit: t => all.push(t), known: knownNumbers('$3,100') })
  for (const piece of whole.match(/.{1,7}/gs)) d.push(piece)
  d.endBlock()
  assert.equal(all.join(''), whole)
  assert.ok(all.length >= 5, 'still arrives in pieces')
  const held = []
  const h = new SentenceGate({ emit: t => held.push(t), known: new Set() }); h.hold = true
  h.push('One. Two. '); assert.deepEqual(held, []); h.endBlock(); assert.equal(held.join(''), 'One. Two. ')
})

test('a web card is kept only when its link came back in this message\'s search results', () => {
  const page = (url, title, passages = []) => [urlKey(url), { url, title, age: '', passages }]
  const results = new Map([
    page('https://streeteasy.com/building/x/2a', '10 X Street #2A in Williamsburg | StreetEasy', ['2 bed rental for $3,900 a month']),
    page('https://www.zillow.com/b/y/', '20 Y Ave, Astoria | Zillow', ['1 bed, $2,800/mo']),
    page('https://hellocuna.com/listing/1', '1 Test St', ['$3,000']),
  ])
  const { cards, dropped } = webCards([
    { url: 'https://www.streeteasy.com/building/x/2a/', price: '$3,900/mo', beds: '2 bed', area: 'Williamsburg' },
    { url: 'https://streeteasy.com/building/invented', price: '$3,000', beds: '2 bed', area: 'Astoria' },
    { url: 'https://www.zillow.com/b/y', price: 'call', beds: '1 bed', area: 'Astoria' },
    { url: 'https://hellocuna.com/listing/1', price: '$3,000', beds: '1 bed', area: 'Astoria' },
    { url: 'javascript:alert(1)', price: '$1', beds: '', area: '' },
    { url: 'https://www.zillow.com/b/y', price: '$2,800', beds: '1 bed', area: 'A safe family-friendly area' },
  ], results)
  // The Zillow page is one BUILDING's page: with "call" for a price it is
  // not a card (a building is many homes; only a confirmed price ties a card
  // to one of them).
  assert.equal(cards.length, 1); assert.equal(dropped, 5)
  const { url, source, price, beds, area, kind } = cards[0]
  assert.deepEqual({ url, source, price, beds, area, kind }, { url: 'https://streeteasy.com/building/x/2a', source: 'StreetEasy', price: '$3,900/mo', beds: '2 bed', area: 'Williamsburg', kind: 'rent' })
  assert.equal(siteName('https://newyork.craigslist.org/abc'), 'Craigslist')
  assert.equal(siteName('https://www.some-site.nyc/x'), 'some-site.nyc')
})

test('the tool list is fixed per kind of person; web search is one tool with at most three uses', () => {
  const renter = toolsFor({ role: 'renter', webSearch: true })
  assert.deepEqual(renter.map(t => t.name), ['search_cuna_listings', 'neighborhood_facts', 'set_search', 'propose_action', 'show_web_listings', 'web_search'])
  assert.equal(renter.at(-1).max_uses, 3)
  assert.equal(renter.some(t => /fetch/.test(t.type || t.name)), false, 'no page fetching')
  assert.deepEqual(toolsFor({ role: null, webSearch: false }).map(t => t.name), ['search_cuna_listings', 'neighborhood_facts', 'set_search', 'propose_action'])
  const poster = toolsFor({ role: 'poster', webSearch: false }).map(t => t.name)
  assert.ok(['posting_help', 'fill_from_notes', 'draft_description', 'listing_checkup'].every(n => poster.includes(n)))
  assert.equal(poster.includes('propose_action'), false)
  assert.equal(JSON.stringify(toolsFor({ role: 'renter', webSearch: true })), JSON.stringify(toolsFor({ role: 'renter', webSearch: true })))
})

test('the rules never call Cuna a broker and carry the fair-housing section', () => {
  assert.match(CHAT_RULES, /Never call Cuna a broker, and never say Cuna is not a broker/)
  assert.match(CHAT_RULES, /source of income/)
  assert.equal(scanAssistantOutput(CHAT_FALLBACK).ok, true)
  assert.equal(chatEnabled({ AI_ENABLED: 'true' }), false)
  assert.equal(chatEnabled({ AI_CHAT_ENABLED: 'true' }), false, 'the kill switch still rules')
  assert.equal(chatEnabled({ AI_ENABLED: 'true', AI_CHAT_ENABLED: 'true' }), true)
  assert.deepEqual(allowance({}), { user: 2, visitor: 0.3, global: 20, reserve: 0.03 })
})

// ---------------------------------------------------------------- tools
test('search_cuna_listings returns only real active rows that match, as cards built from the rows', async () => {
  const ctx = { ...ctxOf(null), webSearch: false }
  const r = await runTool(ctx, 'search_cuna_listings', { price_max: 4000, beds_min: 2, neighborhoods: ['Astoria'] })
  assert.equal(r.cards[0].type, 'listings')
  assert.deepEqual(r.cards[0].items.map(i => i.id), [id(1), id(2)])
  assert.equal(r.cards[0].items[0].photo, 'https://img.example/a.jpg')
  assert.deepEqual(r.cards[0].items[0].photos, ['https://img.example/a.jpg'], 'the photos are the row\'s own')
  assert.equal(r.cards[0].items[0].listed_at, '2026-11-11', 'falls back to created_at when the row has no listed_at')
  assert.match(r.text, /2 active listings match/)
  // (a new message: nothing of Cuna's has been shown on this turn)
  const lines = await runTool({ ...ctx, turn: undefined }, 'search_cuna_listings', { subway_lines: ['L train'] })
  assert.equal(lines.cards.length, 0)
  assert.match(lines.text, /No active listing on Cuna matches/)
  // The model is told the app adds the alert card by itself, and not to ask.
  assert.doesNotMatch(lines.text, /Want an alert/)
  assert.match(lines.text, /puts a "Get an alert" card under your answer by itself\. Do not ask whether they want one, and do not call propose_action for it\./)
  assert.equal((await runTool(ctx, 'web_search', {})).error, true)
  assert.equal((await runTool(ctx, 'fill_from_notes', {})).error, true, 'poster tools are not open to renters')
})

test('a Cuna listing card carries at most 8 photos, https only, no repeats, and the day it was listed', async () => {
  const many = Array.from({ length: 12 }, (_, i) => `https://img.example/${i}.jpg`)
  const photos = ['http://img.example/plain.jpg', 'javascript:alert(1)', null, 7, 'https://img.example/0.jpg', ...many, 'https://img.example/has space.jpg']
  const ctx = { ...ctxOf(null, { db: fakeDb([L(1, { photos, listed_at: '2026-12-01T10:00:00Z' }), L(2, { photos: null })]) }), webSearch: false }
  const r = await runTool(ctx, 'search_cuna_listings', {})
  const [first, second] = r.cards[0].items
  assert.deepEqual(first.photos, many.slice(0, 8))
  assert.equal(first.listed_at, '2026-12-01T10:00:00Z')
  assert.deepEqual(second.photos, [])
  assert.equal(second.photo, null)
})

test('propose_action only draws a card, and only for an active Cuna listing', async () => {
  const ctx = { ...ctxOf(null), webSearch: true, webResults: new Map() }
  const ok = await runTool(ctx, 'propose_action', { action: 'tour_request', listing_id: id(1), message: 'Evenings work best.' })
  assert.equal(ok.cards[0].type, 'action'); assert.equal(ok.cards[0].listing.id, id(1)); assert.equal(ok.cards[0].message, 'Evenings work best.')
  assert.match(ok.text, /Nothing is sent until the person confirms/)
  const bad = await runTool({ ...ctx, db: fakeDb([]) }, 'propose_action', { action: 'save_listing', listing_id: id(9) })
  assert.equal(bad.cards.length, 0)
  const web = await runTool(ctx, 'propose_action', { action: 'save_listing', listing_id: 'https://streeteasy.com/x' })
  assert.equal(web.cards.length, 0)
  const search = await runTool(ctx, 'propose_action', { action: 'save_search', search: { price_max: 4000, neighborhoods: ['Astoria'] } })
  assert.deepEqual(search.cards[0].search, { filters: { price_max: '4000' }, neighborhoods: [{ id: 'h-as', name: 'Astoria' }] })
  assert.equal((await runTool({ ...ctx, role: 'poster' }, 'propose_action', { action: 'save_search' })).error, true)
  assert.match(contextNote(ok.cards), /tour_request for 1 Test St, id 00000000/)
})

test('neighborhood_facts gives each figure with its source, and schools only when asked', async () => {
  const ctx = { ...ctxOf(null), webSearch: false }
  const r = await runTool(ctx, 'neighborhood_facts', { neighborhoods: ['Astoria', 'Nowhere'] })
  assert.equal(r.cards[0].type, 'neighborhoods')
  assert.equal(r.cards[0].items[0].name, 'Astoria')
  assert.deepEqual(r.cards[0].items[0].lines, ['N', 'W'])
  assert.match(r.text, /Rentals on Cuna now: 2 listed, median \$3,150 a month\. Source: Cuna listings, 2026-11-30/)
  assert.match(r.text, /Cuna has no neighborhood named: Nowhere/)
  assert.equal(/school/i.test(r.text.replace(/schools by district/g, '')), false)
})

// ---------------------------------------------------------------- the loop
test('a plain answer streams out, is logged without content, and is never cached', async () => {
  const client = fakeClient([streamOf([{ type: 'text', text: 'Tell me your budget and where you need to get to. I can suggest neighborhoods from there.' }])])
  const store = fakeStore()
  const { events, text, result } = await chat(ctxOf(client, { store }), say("I'm new to New York, where should I look?"))
  assert.equal(text, 'Tell me your budget and where you need to get to. I can suggest neighborhoods from there.')
  assert.ok(events.filter(e => e.t === 'text').length >= 2, 'arrives in pieces')
  assert.equal(events.at(-1).t, 'done')
  const p = client.calls[0]
  assert.equal(p.model, 'claude-sonnet-5-5'); assert.equal(p.output_config.effort, 'low'); assert.equal(p.fallbacks, 'default')
  assert.deepEqual(p.system[0].cache_control, { type: 'ephemeral' }); assert.equal(p.system[0].text, CHAT_RULES)
  assert.equal(p.cache_control, undefined); assert.deepEqual(p.messages.at(-1).content[0].cache_control, { type: 'ephemeral' }, 'the cache breakpoint is the person\'s new message')
  assert.equal(p.thinking, undefined); assert.equal(p.temperature, undefined); assert.equal(p.tool_choice, undefined)
  assert.equal(store.took.feature, 'chat')
  const row = store.finished[0]
  assert.equal(row.status, 'ok'); assert.equal(row.input_tokens, 900); assert.ok(row.cost_usd > 0)
  assert.equal(JSON.stringify(row).includes('budget'), false, 'no words in the usage log')
  assert.equal(result.status, 'ok')
})

test('a tool round: listings come back as cards, the model gets the rows, and a follow-up note is kept', async () => {
  const client = fakeClient([
    streamOf([toolUse('search_cuna_listings', { price_max: 4000, beds_min: 2, neighborhoods: ['Astoria'] })], { stop: 'tool_use' }),
    streamOf([{ type: 'text', text: 'Two rentals in Astoria fit, both under your $4,000 limit. The first is $3,100 a month.' }]),
  ])
  const { events, text, cards } = await chat(ctxOf(client), say('2 bed under $4,000 in Astoria'))
  assert.equal(cards[0].type, 'listings'); assert.equal(cards[0].items.length, 2)
  assert.equal(events.find(e => e.t === 'status').d, 'Looking through Cuna listings')
  assert.match(text, /\$3,100 a month/)
  const second = client.calls[1].messages
  assert.equal(second.at(-2).role, 'assistant')
  assert.equal(second.at(-1).content[0].type, 'tool_result'); assert.match(second.at(-1).content[0].content, /L1 \| for rent \| in Astoria/)
  assert.match(events.at(-1).context, /Cuna listing cards shown: \(1\) 1 Test St, Astoria, \$3,100\/mo, 2 bed, id /)
})

test('banned wording stops the answer, the one redo is stricter, and a second failure shows the neutral message', async () => {
  const good = fakeClient([
    streamOf([{ type: 'text', text: 'Astoria has the N and W. It is a very safe area with good schools.' }]),
    streamOf([{ type: 'text', text: 'Astoria has the N and W trains.' }]),
  ])
  const a = await chat(ctxOf(good), say('tell me about Astoria'))
  assert.equal(a.text, 'Astoria has the N and W trains.')
  assert.ok(a.events.some(e => e.t === 'reset'))
  assert.match(good.calls[1].messages.at(-1).content.at(-1).text, /wording that is not allowed/)
  assert.equal(a.result.regenerations, 1)

  const bad = fakeClient([
    streamOf([{ type: 'text', text: 'It is a safe neighborhood. ' }]),
    streamOf([{ type: 'text', text: 'It is family-friendly there. ' }]),
  ])
  const store = fakeStore()
  const b = await chat(ctxOf(bad, { store }), say('is it safe?'))
  assert.equal(b.text, CHAT_FALLBACK)
  assert.equal(store.finished[0].status, 'fallback'); assert.equal(store.finished[0].fh_fallback, true)
  assert.equal(b.events.at(-1).context, '')
})

test('an invented dollar figure is redone once, then left out', async () => {
  const client = fakeClient([
    streamOf([{ type: 'text', text: 'Typical rent in Astoria is $2,750 a month.' }]),
    streamOf([{ type: 'text', text: 'Rents there run about $2,750. I do not have a price figure for Astoria.' }]),
  ])
  const { text } = await chat(ctxOf(client), say('what does Astoria cost?'))
  assert.equal(text.trim(), 'I do not have a price figure for Astoria.')
  assert.match(client.calls[1].messages.at(-1).content.at(-1).text, /\$2,750, a dollar figure that is not in Cuna's data/)
})

test('web finds: only links from the search results become cards, cited pages are listed, searches are counted', async () => {
  const result = { type: 'web_search_tool_result', tool_use_id: 's1', content: [{ type: 'web_search_result', url: 'https://streeteasy.com/building/a/1', title: 'A' }, { type: 'web_search_result', url: 'https://www.renthop.com/listings/b', title: 'B' }] }
  // The model's line for the check: cited from the home's own page, never shown.
  const evidence = { type: 'text', text: '1 A Street #1: $3,900 a month, 2 bed.', citations: [{ type: 'web_search_result_location', url: 'https://streeteasy.com/building/a/1', title: 'A', cited_text: '2 bed for $3,900 a month' }] }
  const client = fakeClient([
    streamOf([
      toolUse('search_cuna_listings', { price_max: 4000, subway_lines: ['L'] }),
    ], { stop: 'tool_use' }),
    streamOf([
      { type: 'server_tool_use', id: 's1', name: 'web_search', input: { query: '2 bedroom near L train under 4000' } }, result, evidence,
      toolUse('show_web_listings', { listings: [{ url: 'https://streeteasy.com/building/a/1', price: '$3,900/mo', beds: '2 bed', area: 'Williamsburg' }, { url: 'https://streeteasy.com/building/made-up', price: '$3,500/mo', beds: '2 bed', area: 'Bushwick' }] }, 2),
    ], { stop: 'tool_use', usage: { input_tokens: 4000, output_tokens: 200, server_tool_use: { web_search_requests: 2 } } }),
    streamOf([
      { type: 'text', text: 'Cuna has no listing that matches right now. ' },
      { type: 'text', text: 'I found one on the web at $3,900 a month.', citations: [{ type: 'web_search_result_location', url: 'https://streeteasy.com/building/a/1', title: 'A', cited_text: '2 bed for $3,900 a month' }] },
      { type: 'text', text: ' The price is on the other site.' },
    ]),
  ])
  const store = fakeStore()
  const { cards, events, text } = await chat(ctxOf(client, { store, env: { AI_WEB_SEARCH_ENABLED: 'true' } }), say('2 bed under $4,000 near the L'))
  const web = cards.find(c => c.type === 'web')
  assert.deepEqual(web.items.map(i => i.url), ['https://streeteasy.com/building/a/1'])
  assert.equal(web.items[0].source, 'StreetEasy')
  assert.match(client.calls[2].messages.at(-1).content[0].content, /1 link card is shown.*1 was not shown/)
  assert.deepEqual(events.find(e => e.t === 'sources').items, [{ url: 'https://streeteasy.com/building/a/1', title: 'A' }])
  assert.match(text, /The price is on the other site\.$/)
  // The alert card is the server's own, after the web cards: the model did not ask, and did not make it.
  const alert = cards.find(c => c.type === 'action')
  assert.equal(alert.action, 'save_search'); assert.equal(alert.auto, true)
  assert.ok(cards.indexOf(alert) > cards.indexOf(web))
  assert.equal(text.includes('1 A Street'), false, 'what is written between a search and show_web_listings is never shown')
  assert.equal(web.note, "Cuna found these on other sites and can't confirm they're still available.")
  assert.equal(events.some(e => e.t === 'debug'), false, 'no cost figures outside a preview')
  assert.equal(store.finished[0].web_searches, 2); assert.equal(store.finished[0].search_cost_usd, 0.02); assert.equal(store.finished[0].web_search, true)
  assert.equal(client.calls[0].tools.at(-1).name, 'web_search')
})

test('a used-up allowance makes no model call; a refusal and an error are friendly', async () => {
  const none = fakeClient([])
  const lim = await chat(ctxOf(none, { store: fakeStore({ ok: false }), actor: { kind: 'ip', key: 'ip:x' }, role: null }), say('hi'))
  assert.equal(lim.events[0].t, 'limit'); assert.match(lim.events[0].message, /reset at midnight\. An account gets a larger daily allowance\.$/); assert.equal(none.calls.length, 0)
  const refused = await chat(ctxOf(fakeClient([streamOf([], { stop: 'refusal' })])), say('hi'))
  assert.equal(refused.text, CHAT_FALLBACK)
  const store = fakeStore()
  const broken = await chat(ctxOf({ beta: { messages: { stream() { throw Object.assign(new Error('boom'), { code: 'x' }) } } } }, { store }), say('hi'))
  assert.equal(broken.events.at(-1).t, 'error'); assert.equal(store.finished[0].status, 'error')
})

test('the open listing is given as facts, and earlier turns reach the model with what was shown', async () => {
  const client = fakeClient([streamOf([{ type: 'text', text: 'The listing shows a monthly rent of $3,100.' }])])
  const ctx = ctxOf(client)
  ctx.listingContext = async (lid) => ({ id: lid, address: '1 Test St', active: true, facts: ['Monthly rent: $3,100', 'Pets: Cats only'] })
  const { text } = await chat(ctx, [{ role: 'user', content: 'hello' }, { role: 'assistant', content: 'Hi.', context: 'Cuna listing cards shown: (1) 1 Test St' }, { role: 'user', content: 'what is the rent here?' }], { listing_id: id(1) })
  assert.equal(text, 'The listing shows a monthly rent of $3,100.')
  assert.match(client.calls[0].system[1].text, /LISTING\nMonthly rent: \$3,100/)
  assert.match(client.calls[0].messages[2].content[0].text, /<cuna_context>/)
})
