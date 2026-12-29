// "Found it somewhere else?" and "Ask if it's still available": two more ways
// into the SAME outside-agent path (lookup, confirmation card, limits,
// do-not-contact, send). A fake searcher, usage store, outside store and
// mailer: no network, no database, no cost.   Run: npm run test:outside
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  cardToken, checkCardToken, checkProof, cleanCard, isTypedUrl, openAddress, typedHomeUrl, outsideSubject, renderOutsideLeadEmail, renderOutsideReplyEmail, verifyContact, TYPED_SITE,
} from '../api/_outside.js'
import { findAgentContact } from '../api/_chat-contact.js'
import { sendFirstContact } from '../api/_outside-store.js'
import { runTool, toolsFor } from '../api/_chat-tools.js'
import { runChat } from '../api/_chat.js'
import { urlKey } from '../api/_chat-check.js'
import { ASK_AVAILABLE_MESSAGE, ASK_AVAILABLE_LABEL, FOUND_ELSEWHERE_LINE, FOUND_ELSEWHERE_OFF } from '../src/lib/chatNotes.js'

const ENV = {
  OUTSIDE_MESSAGING_ENABLED: 'true',
  MESSAGING_ENABLED: 'true', MESSAGING_REPLY_BY_EMAIL: 'true', MESSAGING_INBOUND_DOMAIN: 'leads.hellocuna.com',
  RESEND_WEBHOOK_SECRET: 'whsec_dGVzdA==', RESEND_API_KEY: 're_test',
  AI_ENABLED: 'true', AI_CHAT_ENABLED: 'true', AI_WEB_SEARCH_ENABLED: 'true',
  SUPABASE_SERVICE_ROLE_KEY: 'service-role-test-key', LINK_SIGNING_SECRET: 'test-secret-test-secret-test-secret',
  VERCEL_ENV: 'production', PUBLIC_BASE_URL: 'https://hellocuna.com',
}
const OFF = { ...ENV, OUTSIDE_MESSAGING_ENABLED: 'false' }
const RENTER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
// The clock the lookup and the send are given below. It is a fixed moment on
// purpose, and nothing in this file depends on what today's date is: a card
// the tool makes is signed with the real clock (the tool has no other), so
// cardFor() checks that signature against the real clock and then signs the
// same card again for this moment. Every check after that runs at NOW.
const NOW = Date.parse('2026-12-15T15:00:00Z')

// What the browser gets for a found contact: no address, only `ref`, the
// address sealed by the server. `shown` is the part a person can read;
// `opened` is the contact as the server reads it back (for the proof).
const shown = ({ ref, ...rest }) => rest
const opened = ({ ref, rule, ...rest }) => ({ ...rest, email: openAddress(ref, ENV) })
const SAID = 'I found a place on another site: 350 West 42nd Street Apt 12B, a 2 bed. The agent is Jane Roe at Example Realty. Can you reach her?'
const AGENT_PAGE = 'https://www.examplerealty.com/agents/jane-roe'
const EMAIL = 'jane.roe@examplerealty.com'
const tool = (input, over = {}) => runTool({ env: ENV, role: 'renter', webSearch: true, webResults: new Map(), personText: SAID, lastUserText: SAID, ...over }, 'found_elsewhere', input)

// ---------------------------------------------------------------- the tool
test('found_elsewhere is offered only with outside messaging fully on, and never to a poster', async () => {
  const names = (o) => toolsFor(o).map(t => t.name)
  assert.ok(names({ role: 'renter', webSearch: true, outside: true }).includes('found_elsewhere'))
  assert.ok(names({ role: null, webSearch: true, outside: true }).includes('found_elsewhere'), 'a signed-out person gets the card; the lookup then asks them to sign in')
  assert.equal(names({ role: 'renter', webSearch: true, outside: false }).includes('found_elsewhere'), false)
  assert.equal(names({ role: 'poster', webSearch: true, outside: true }).includes('found_elsewhere'), false)
  // the flag is read again when the tool runs
  assert.equal((await tool({ address: '350 West 42nd Street Apt 12B' }, { env: OFF })).error, true)
  assert.equal((await tool({ address: '350 West 42nd Street Apt 12B' }, { role: 'poster' })).error, true)
})

test('with the flag off Cuna is told to say it cannot do that yet; with it on, to use the person\'s own words', async () => {
  const stream = () => {
    const content = [{ type: 'text', text: 'ok' }]
    const events = [{ type: 'message_start', message: { model: 'm', usage: { input_tokens: 1, output_tokens: 0 } } }, { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }, { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'ok' } }, { type: 'content_block_stop', index: 0 }]
    return { abort() {}, async *[Symbol.asyncIterator]() { for (const e of events) yield e }, async finalMessage() { return { content, stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 }, model: 'm' } } }
  }
  const run = async (env, role = 'renter') => {
    const calls = []
    const ctx = { client: { beta: { messages: { stream(p) { calls.push(p); return stream() } } } }, store: { async takeSlot() { return { ok: true, id: 1 } }, async finish() {} }, env, actor: { kind: 'user', key: 'u', userId: RENTER }, role, requestId: 'r' }
    await runChat(ctx, { messages: [{ role: 'user', content: SAID }] }, () => {})
    return calls[0]
  }
  const off = await run(OFF)
  assert.match(off.system[1].text, new RegExp(FOUND_ELSEWHERE_OFF.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
  assert.equal(off.tools.some(t => t.name === 'found_elsewhere'), false)
  const on = await run(ENV)
  assert.ok(on.tools.some(t => t.name === 'found_elsewhere'))
  assert.match(on.system[1].text, /call found_elsewhere with their own words\. Do not search for or open that site's page/)
  assert.equal((await run(ENV, 'poster')).tools.some(t => t.name === 'found_elsewhere'), false)
  assert.equal(FOUND_ELSEWHERE_LINE, 'Found a place somewhere else? Tell Cuna the address and it will reach the agent for you.')
})

test('the card is made only from words the person typed: an invented address, agent or firm is refused', async () => {
  const ok = await tool({ address: '350 West 42nd Street Apt 12B', agent_name: 'Jane Roe', brokerage: 'Example Realty', beds: '2 bed' })
  assert.equal(ok.cards.length, 1)
  const card = ok.cards[0]
  assert.equal(card.type, 'found_home'); assert.equal(card.has_link, false)
  assert.deepEqual(card.item.typed, { address: '350 West 42nd Street Apt 12B', agent: 'Jane Roe', brokerage: 'Example Realty' })
  assert.equal(card.item.area, '350 West 42nd Street Apt 12B'); assert.equal(card.item.beds, '2 bed'); assert.equal(card.item.price, '')
  assert.equal(card.item.source, TYPED_SITE)
  assert.match(ok.text, /Nothing has been looked up or sent/)
  for (const bad of [
    { address: '15 Park Row #3C' },                                   // not what they typed
    { address: '350 West 42nd Street Apt 12B', agent_name: 'John Poe', brokerage: 'Example Realty' },
    { agent_name: 'Jane Roe', brokerage: 'Corcoran' },
    { agent_name: 'Jane Roe' },                                       // a name alone is not enough
    { agent_name: 'Jane', brokerage: 'Example Realty' },              // first and last name
    { address: 'Example Realty' },                                    // not a street address
    {},
  ]) assert.equal((await tool(bad)).cards.length, 0, JSON.stringify(bad))
  // bedrooms the person did not say are left off
  assert.equal((await tool({ address: '350 West 42nd Street Apt 12B', beds: '3 bed' })).cards[0].item.beds, '')
  // wording that cannot go in an email subject is refused
  const unfit = 'reach the agent for 12 Main Street in a safe family-friendly area'
  assert.equal((await tool({ address: '12 Main Street in a safe family-friendly area' }, { personText: unfit })).cards.length, 0)
})

test('the card is signed: what was typed cannot be swapped, and a stand-in link is not a web address anyone opens', async () => {
  const { item } = (await tool({ address: '350 West 42nd Street Apt 12B' })).cards[0]
  assert.equal(checkCardToken(item, ENV), true)
  assert.equal(checkCardToken({ ...item, typed: { ...item.typed, address: '1 Other Street' } }, ENV), false)
  assert.equal(checkCardToken({ ...item, typed: { ...item.typed, agent: 'Someone Else', brokerage: 'Any Firm' } }, ENV), false)
  assert.equal(checkCardToken({ ...item, area: 'ACTION REQUIRED' }, ENV), false)
  assert.equal(isTypedUrl(item.url), true)
  assert.match(item.url, /^https:\/\/hellocuna\.com\/found\/[0-9a-f]{24}$/)
  assert.doesNotMatch(item.url, /42nd|350/, 'a code, never the typed words')
  // the same home typed twice gives the same link, so the same person cannot write twice about it
  assert.equal(typedHomeUrl({ address: '350 west 42nd street, apt 12B' }, ENV), typedHomeUrl({ address: '350 West 42nd Street Apt 12B', agent: 'Jane Roe' }, ENV))
  assert.notEqual(typedHomeUrl({ address: '351 West 42nd Street' }, ENV), item.url)
  // a stand-in link without what was typed is not a card
  assert.equal(cleanCard({ url: item.url }), null)
  assert.equal(isTypedUrl('https://streeteasy.com/found/x'), false)
})

test('a link is used only if the person pasted it (a listing site Cuna knows) or it is this message\'s search result for that address', async () => {
  const pasted = 'https://www.compass.com/listing/350-west-42nd-street-unit-12b-manhattan-ny-10036/123456789/'
  const said = `350 West 42nd Street Apt 12B, here is the page ${pasted}. Reach the agent please`
  const a = (await tool({ address: '350 West 42nd Street Apt 12B', url: pasted }, { personText: said })).cards[0]
  assert.equal(a.item.url, pasted); assert.equal(a.has_link, true); assert.equal(a.item.source, 'Compass')
  assert.equal(checkCardToken(a.item, ENV), true)
  // a link the person did not paste, or to a site Cuna does not know: the stand-in is used
  const b = (await tool({ address: '350 West 42nd Street Apt 12B', url: 'https://www.compass.com/listing/other/1/' }, { personText: said })).cards[0]
  assert.equal(isTypedUrl(b.item.url), true)
  const odd = 'https://evil.example/350-west-42nd'
  const c = (await tool({ address: '350 West 42nd Street Apt 12B', url: odd }, { personText: said + ' ' + odd })).cards[0]
  assert.equal(isTypedUrl(c.item.url), true)
  // a search result of this message that is that home's own page
  const hit = 'https://www.examplerealty.com/listings/350-west-42nd-street-12b'
  const webResults = new Map([[urlKey(hit), { url: hit, title: '350 West 42nd Street #12B | Example Realty', age: '', passages: [] }]])
  const d = (await tool({ address: '350 West 42nd Street Apt 12B', url: hit }, { webResults })).cards[0]
  assert.equal(d.item.url, hit)
  const other = new Map([[urlKey(hit), { url: hit, title: '9 Elm Street #2 | Example Realty', age: '', passages: [] }]])
  assert.equal(isTypedUrl((await tool({ address: '350 West 42nd Street Apt 12B', url: 'https://www.examplerealty.com/listings/9-elm' }, { webResults: other })).cards[0].item.url), true)
})

// ---------------------------------------------------------------- the lookup
const usage = (n) => ({ input_tokens: 3000, output_tokens: 120, server_tool_use: { web_search_requests: n } })
const AGENT_CITE = { url: AGENT_PAGE, title: 'Jane Roe | Example Realty', cited_text: 'Jane Roe, Licensed Real Estate Salesperson at Example Realty. Email: jane.roe@examplerealty.com' }
const CONTACT = {
  model: 'claude-haiku-5-5', stop_reason: 'end_turn', usage: usage(1),
  content: [
    { type: 'web_search_tool_result', tool_use_id: 's2', content: [{ type: 'web_search_result', url: AGENT_PAGE, title: 'Jane Roe | Example Realty' }] },
    { type: 'text', text: 'Jane Roe can be reached at jane.roe@examplerealty.com.', citations: [{ type: 'web_search_result_location', ...AGENT_CITE }] },
    { type: 'text', text: '\nEMAIL: jane.roe@examplerealty.com' },
  ],
}
const HOME_HIT = 'https://www.examplerealty.com/listings/350-west-42nd-street-12b'
const WHO = (agentLine = 'Listed by Jane Roe of Example Realty.') => ({
  model: 'claude-haiku-5-5', stop_reason: 'end_turn', usage: usage(1),
  content: [
    { type: 'web_search_tool_result', tool_use_id: 's1', content: [{ type: 'web_search_result', url: HOME_HIT, title: '350 West 42nd Street #12B | Example Realty' }] },
    { type: 'text', text: 'The listing agent is Jane Roe of Example Realty.', citations: [{ type: 'web_search_result_location', url: HOME_HIT, title: '350 West 42nd Street #12B | Example Realty', cited_text: agentLine }] },
    { type: 'text', text: '\nNAME: Jane Roe\nBROKERAGE: Example Realty' },
  ],
})
function setup(queue, { pre = { ok: true, reason: null, agent: null }, blocked = false, actor } = {}) {
  const client = { calls: [], messages: { create: async (p) => { client.calls.push(p); return queue.shift() } } }
  const store = { slots: [], finished: [], async takeSlot(a) { store.slots.push(a); return { ok: true, id: 's' } }, async finish(i, f) { store.finished.push(f) } }
  const outside = { prechecks: [], async precheck(...a) { outside.prechecks.push(a); return pre }, async blocked() { return blocked } }
  return { client, store, outside, ctx: { env: ENV, client, store, outside, role: 'renter', requestId: 'r', now: () => NOW, actor: actor === undefined ? { kind: 'user', key: 'u', userId: RENTER } : actor } }
}
const cardFor = async (input, over) => {
  const item = (await tool(input, over)).cards[0].item
  // The tool's own signature is good right now, whatever day the tests run ...
  assert.equal(checkCardToken(item, ENV), true)
  // ... and the same card, signed at the tests' own clock, is what the rest uses.
  const card = { ...item, msg: cardToken(item, ENV, NOW) }
  assert.equal(checkCardToken(card, ENV, NOW), true)
  return card
}

test('lookup, agent and firm typed: no search for who it is, the same checks on the address, and a proof', async () => {
  const card = await cardFor({ address: '350 West 42nd Street Apt 12B', agent_name: 'Jane Roe', brokerage: 'Example Realty' })
  const s = setup([CONTACT])
  const r = await findAgentContact(s.ctx, card)
  assert.equal(r.ok, true)
  assert.deepEqual(shown(r.contact), { name: 'Jane Roe', brokerage: 'Example Realty', source_url: AGENT_PAGE, source_site: 'examplerealty.com', rule: 'personal' })
  assert.equal(openAddress(r.contact.ref, ENV), EMAIL)
  assert.equal(s.client.calls.length, 1)
  assert.deepEqual(s.client.calls[0].tools.map(t => t.name), ['web_search'], 'search results only: no page is fetched')
  assert.ok(s.client.calls[0].tools[0].blocked_domains.includes('streeteasy.com'))
  assert.equal(checkProof({ userId: RENTER, contact: opened(r.contact), cardUrl: card.url, expiresAt: r.expires_at, proof: r.proof }, ENV, NOW), true)
  // the same limits first: the precheck runs on the home's own key before any search
  assert.equal(s.outside.prechecks[0][1], urlKey(card.url))
  assert.equal(JSON.stringify(s.store.finished).includes('Roe'), false, 'the usage row holds no content')
  // every "no" of the existing flow still applies
  assert.equal((await findAgentContact(setup([CONTACT], { pre: { ok: false, reason: 'renter_cap' } }).ctx, card)).reason, 'renter_cap')
  assert.equal((await findAgentContact(setup([CONTACT], { blocked: true }).ctx, card)).reason, 'do_not_contact')
  assert.equal((await findAgentContact(setup([CONTACT], { actor: { kind: 'ip', key: 'ip:x' } }).ctx, card)).reason, 'sign_in')
  assert.equal((await findAgentContact({ ...setup([CONTACT]).ctx, env: OFF }, card)).reason, 'off')
  assert.equal((await findAgentContact(setup([CONTACT]).ctx, { ...card, typed: { ...card.typed, agent: 'Someone Else' } })).reason, 'card')
})

test('lookup, agent typed: an address on a page of another firm, or of a colleague, is not used', async () => {
  const card = await cardFor({ agent_name: 'Jane Roe', brokerage: 'Example Realty' })
  // a namesake at another firm
  const elsewhere = { ...CONTACT, content: [
    { type: 'web_search_tool_result', tool_use_id: 's2', content: [{ type: 'web_search_result', url: 'https://www.otherfirm.com/jane-roe', title: 'Jane Roe | Other Firm' }] },
    { type: 'text', text: 'x', citations: [{ type: 'web_search_result_location', url: 'https://www.otherfirm.com/jane-roe', title: 'Jane Roe | Other Firm', cited_text: 'Jane Roe, Other Firm. jane.roe@otherfirm.com' }] },
    { type: 'text', text: '\nEMAIL: jane.roe@otherfirm.com' },
  ] }
  assert.equal((await findAgentContact(setup([elsewhere]).ctx, card)).reason, 'not_found')
  // an address the page does not show is never built
  const guessed = { ...CONTACT, content: [CONTACT.content[0], { type: 'text', text: 'Probably jane.roe@examplerealty.com.\nEMAIL: jane.roe@examplerealty.com' }] }
  assert.equal((await findAgentContact(setup([guessed]).ctx, card)).reason, 'not_found')
  // the pure rule, both ways
  const results = new Map([[urlKey(AGENT_PAGE), { url: AGENT_PAGE, title: 'Jane Roe | Example Realty' }]])
  const base = { claim: { name: 'Jane Roe', brokerage: 'Example Realty', email: EMAIL }, citations: [AGENT_CITE], results, cardUrl: card.url }
  assert.equal(verifyContact({ ...base, typed: card.typed }).ok, true)
  assert.equal(verifyContact(base).ok, false, 'without the person\'s words nothing ties the agent to a home')
  assert.equal(verifyContact({ ...base, typed: { address: '', agent: 'John Poe', brokerage: 'Example Realty' } }).ok, false)
})

test('lookup, address typed: Cuna searches for that address, and the agent must be named on a page that holds it', async () => {
  const card = await cardFor({ address: '350 West 42nd Street Apt 12B' })
  const s = setup([WHO(), CONTACT])
  const r = await findAgentContact(s.ctx, card)
  assert.equal(r.ok, true); assert.equal(r.contact.email, undefined); assert.equal(openAddress(r.contact.ref, ENV), EMAIL)
  assert.equal(s.client.calls.length, 2)
  assert.match(s.client.calls[0].messages[0].content, /^The home: 350 West 42nd Street Apt 12B, New York City/)
  assert.doesNotMatch(JSON.stringify(s.client.calls[0].messages), /hellocuna\.com\/found/, 'the stand-in link is never searched for')
  // the search names an agent, but on a page about another address
  const wrongHome = WHO()
  wrongHome.content[0] = { type: 'web_search_tool_result', tool_use_id: 's1', content: [{ type: 'web_search_result', url: HOME_HIT, title: '9 Elm Street #2 | Example Realty' }] }
  wrongHome.content[1].citations[0].title = '9 Elm Street #2 | Example Realty'
  assert.equal((await findAgentContact(setup([wrongHome, CONTACT]).ctx, card)).reason, 'not_found')
  // the person named one agent and the search names another
  const named = await cardFor({ address: '350 West 42nd Street Apt 12B', agent_name: 'John Poe' }, { personText: SAID + ' or maybe John Poe' })
  const t = setup([WHO(), CONTACT])
  assert.equal((await findAgentContact(t.ctx, named)).reason, 'not_found')
  assert.equal(t.client.calls.length, 1, 'no contact search for a name the search did not give')
})

// ---------------------------------------------------------------- nothing sends without the person
test('the lookup sends nothing; the send needs the card, the proof and the person\'s own tap, and saves what was typed as a short label', async () => {
  const card = await cardFor({ address: '350 West 42nd Street Apt 12B', agent_name: 'Jane Roe', brokerage: 'Example Realty' })
  const s = setup([CONTACT])
  s.outside.beginSend = () => { throw new Error('the lookup must never start a send') }
  const found = await findAgentContact(s.ctx, card, { intent: 'availability' })
  assert.equal(found.ok, true)

  const sent = []
  const begun = []
  const outside = {
    async profile() { return { id: RENTER, name: 'Riley Renter', email: 'riley@example.com' } },
    async beginSend(a) { begun.push(a); return { conversation_id: 'c1', message_id: 'm1', send_id: 's1', agent_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' } },
    async message() { return { body: begun[0].message, created_at: new Date(NOW).toISOString() } },
    async conversation() { return { id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', listing_url: begun[0].card.url, listing_site: begun[0].card.source, listing_beds: begun[0].card.beds, listing_area: begun[0].card.area } },
    async setSend() { return { id: 's1' } }, async abortSend() {}, async closeSend() {},
  }
  const mail = { async send(m) { sent.push(m); return { ok: true, id: 'e1' } } }
  const deps = { outside, mail, env: ENV, now: () => NOW, resolveMx: async () => true }
  const input = { userId: RENTER, card, contact: found.contact, proof: found.proof, expiresAt: found.expires_at, message: found.draft }
  // without the proof, or with another card, nothing happens
  assert.equal((await sendFirstContact({ ...input, proof: '' }, deps)).reason, 'proof')
  assert.equal((await sendFirstContact({ ...input, card: { ...card, typed: { ...card.typed, address: '1 Other Street' } } }, deps)).reason, 'card')
  assert.equal((await sendFirstContact({ ...input, message: '  ' }, deps)).reason, 'empty')
  assert.equal(sent.length, 0)
  const out = await sendFirstContact(input, deps)
  assert.equal(out.ok, true); assert.equal(sent.length, 1)
  assert.equal(begun[0].card.source, TYPED_SITE); assert.equal(begun[0].card.area, '350 West 42nd Street Apt 12B')
  assert.equal(begun[0].limits.renterDaily, 5, 'the same limits are passed to the database')
  // the email: the typed address as the label, no link to a page that does not exist
  assert.equal(sent[0].subject, 'New lead: 350 West 42nd Street Apt 12B from Riley')
  assert.doesNotMatch(sent[0].subject + sent[0].html + sent[0].text, /hellocuna\.com\/found|The listing on|seen on|another site/)
  assert.match(sent[0].text, /^New lead through Cuna\n\nFrom: Riley Renter\nHome: A home at 350 West 42nd Street Apt 12B\n\nMessage:\n/)
  assert.match(sent[0].text, /Or just reply to this email\. It reaches Riley through Cuna, without attachments\./)
  assert.match(sent[0].text, /passed this on for Riley at no cost to either of you\. Cuna is not Riley's agent or broker\./)
  assert.match(sent[0].text, /Don't email me again/)
  assert.doesNotMatch(sent[0].html + sent[0].text, /riley@example\.com/)
})

test('emails about a typed-in home read plainly, and an ordinary web card\'s email names its site and links to it', () => {
  const typedUrl = typedHomeUrl({ agent: 'Jane Roe', brokerage: 'Example Realty' }, ENV)
  assert.equal(outsideSubject({ url: typedUrl, site: TYPED_SITE, beds: '', area: '' }), 'New lead: one of your listings')
  const reply = renderOutsideReplyEmail({ agentName: 'Jane Roe', messages: [{ body: 'Yes, it is.', created_at: new Date(NOW).toISOString() }], listing: { url: typedUrl, site: TYPED_SITE, beds: '', area: '' }, threadUrl: 'https://hellocuna.com/inbox/x', unsubscribe: 'https://hellocuna.com/u' })
  assert.equal(reply.subject, 'Jane Roe replied to your message')
  assert.match(reply.text, /^New reply on Cuna\n\nFrom: Jane Roe\nHome: A home you found on another site\n\nMessage:\nYes, it is\.\n/)
  const web = { url: 'https://streeteasy.com/building/a/1', site: 'StreetEasy', beds: '2 bed', area: 'Astoria' }
  assert.equal(outsideSubject(web, 'Riley Renter'), 'New lead: 2 bed in Astoria from Riley')
  const lead = renderOutsideLeadEmail({ renterName: 'Riley Renter', messages: [{ body: 'Hi', created_at: new Date(NOW).toISOString() }], listing: web, stopUrl: 'https://hellocuna.com/stop' })
  assert.match(lead.text, /The listing on StreetEasy: https:\/\/streeteasy\.com\/building\/a\/1/)
  assert.match(lead.text, /^New lead through Cuna\n\nFrom: Riley Renter\nHome: Your 2 bed listing in Astoria, seen on StreetEasy\nThe listing on StreetEasy: /)
})

// ---------------------------------------------------------------- "Ask if it's still available"
test('"Ask if it\'s still available" is the same lookup with a question to start from; nothing is sent by asking', async () => {
  const listing = 'https://streeteasy.com/building/12-example-street/3a'
  const made = { url: listing, source: 'StreetEasy', price: '$3,900/mo', beds: '2 bed', area: 'Astoria', kind: 'rent' }
  const { cardToken } = await import('../api/_outside.js')
  const card = { ...made, msg: cardToken(made, ENV, NOW) }
  const who = { model: 'claude-haiku-5-5', stop_reason: 'end_turn', usage: usage(1), content: [
    { type: 'web_search_tool_result', tool_use_id: 's1', content: [{ type: 'web_search_result', url: listing, title: '12 Example Street #3A | StreetEasy' }] },
    { type: 'text', text: 'The listing agent is Jane Roe of Example Realty.', citations: [{ type: 'web_search_result_location', url: listing, title: '12 Example Street #3A | StreetEasy', cited_text: 'Listed by Jane Roe, Example Realty' }] },
    { type: 'text', text: '\nNAME: Jane Roe\nBROKERAGE: Example Realty' },
  ] }
  const asked = await findAgentContact(setup([who, CONTACT]).ctx, card, { intent: 'availability' })
  assert.equal(asked.ok, true)
  assert.equal(asked.draft, ASK_AVAILABLE_MESSAGE)
  const plain = await findAgentContact(setup([{ ...who }, CONTACT]).ctx, card)
  assert.equal(plain.ok, true); assert.equal('draft' in plain, false)
  assert.deepEqual(shown(plain.contact), shown(asked.contact), 'the same lookup, the same checks')
  assert.equal(openAddress(plain.contact.ref, ENV), openAddress(asked.contact.ref, ENV))
  // a "no" is the same "no": no draft rides on it
  const capped = await findAgentContact(setup([], { pre: { ok: false, reason: 'cap' } }).ctx, card, { intent: 'availability' })
  assert.equal(capped.ok, false); assert.equal(capped.reason, 'cap'); assert.equal('draft' in capped, false)
  assert.ok(ASK_AVAILABLE_MESSAGE.length <= 1500)
  assert.equal(ASK_AVAILABLE_LABEL, "Ask if it's still available")
  // the route passes only that one word through, and the send path is untouched
  const route = readFileSync(new URL('../api/chat.js', import.meta.url), 'utf8')
  assert.match(route, /findAgentContact\(ctx, req\.body\.card, \{ intent: req\.body\.intent === 'availability' \? 'availability' : '' \}\)/)
})

// ---------------------------------------------------------------- found in review
test('review: a pasted search page is not the home\'s link, and a search result for another home is not used for a typed address', async () => {
  const list = 'https://www.zillow.com/new-york-ny/rentals/'
  const a = (await tool({ address: '350 West 42nd Street Apt 12B', url: list }, { personText: SAID + ' ' + list })).cards[0]
  assert.equal(isTypedUrl(a.item.url), true); assert.equal(a.has_link, false); assert.equal(a.item.source, TYPED_SITE)
  // a search result whose page only holds the two numbers apart
  const other = 'https://www.compass.com/listing/loft-manhattan-ny/1234567890123456789/'
  const webResults = new Map([[urlKey(other), { url: other, title: 'Loft | Compass', age: '', passages: ['$4,350 2 bed, 42 photos'] }]])
  const b = (await tool({ address: '350 West 42nd Street Apt 12B', url: other }, { webResults })).cards[0]
  assert.equal(isTypedUrl(b.item.url), true); assert.equal(b.has_link, false)
})

test('review: an agent is not tied to a typed address by two numbers that happen to be on their page', () => {
  const page = 'https://www.bigfirm.com/people/jane-roe'
  const cite = { url: page, title: 'Jane Roe | Big Firm', cited_text: 'Jane Roe has closed 350 deals in 42 neighborhoods. jane.roe@bigfirm.com' }
  const results = new Map([[urlKey(page), { url: page, title: 'Jane Roe | Big Firm' }]])
  const typed = { address: '350 W 42nd St', agent: '', brokerage: '' }
  const base = { claim: { name: 'Jane Roe', brokerage: 'Big Firm', email: 'jane.roe@bigfirm.com' }, citations: [cite], results, cardUrl: typedHomeUrl(typed, ENV), typed }
  assert.equal(verifyContact(base).ok, false)
  // the same agent on a page that really holds the address is accepted
  const real = { ...cite, cited_text: '350 West 42nd Street #12B, listed by Jane Roe. jane.roe@bigfirm.com' }
  assert.equal(verifyContact({ ...base, citations: [real] }).ok, true)
})
