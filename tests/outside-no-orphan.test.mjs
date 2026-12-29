// Messages to agents of homes found on the web: no email without a renter's
// message behind it (round 2026-12-29, Part 2 item 8).
//
// An agent who never signed up for Cuna is emailed for ONE reason: a renter
// wrote a message to them, and that message is a saved row. This file walks
// every file under api/ and pins where an email can be handed to the
// provider, which of those places can know an outside agent's address, and
// that each of them reads the renter's saved message first. The behaviour
// itself (what is sent, in which order) is tested with the fake store in
// tests/outside-send.test.mjs, "no orphan email".
// No network, no database.  Run: npm run test:outside
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const API = fileURLToPath(new URL('../api/', import.meta.url))
const files = readdirSync(API).filter(f => f.endsWith('.js')).sort()
// Code only: a comment that mentions a function is not a call.
const code = (f) => readFileSync(API + f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/([^:'"`])\/\/ .*$/gm, '$1')
const SRC = Object.fromEntries(files.map(f => [f, code(f)]))
const count = (s, re) => (s.match(re) || []).length
const having = (re) => files.filter(f => re.test(SRC[f]))

// A place where an email is handed to the provider.
const SEND_SITE = /\bmail\.send\(|\bresendEmail\(|api\.resend\.com\/emails['"`]|\bsend\(\s*(?:\{|payload)/
// A place that can learn an outside agent's address: the agents table, the
// store's read of it, the sealed address from the browser, the dry-run
// redirect, or the verified contact itself.
const AGENT_ADDRESS = /outside_agents|\boutside\.agent\(|\bopenAddress\(|\bagentAddress\(|\bcontact\.email\b|verdict\.contact/

test('an outside agent\'s address can be read in three files only, and only one of them can send email', () => {
  assert.deepEqual(having(AGENT_ADDRESS), ['_chat-contact.js', '_outside-store.js', '_outside.js'])
  // The lookup: finds a contact, sends nothing, and has no mailer at all.
  assert.equal(SEND_SITE.test(SRC['_chat-contact.js']), false)
  assert.doesNotMatch(SRC['_chat-contact.js'], /\bmail\b|resend|_outbound|_messaging-store/i)
  // The pure pieces: no network at all.
  assert.equal(SEND_SITE.test(SRC['_outside.js']), false)
  assert.doesNotMatch(SRC['_outside.js'], /\bfetch\(|createClient|_outbound|_messaging-store/)
  // So every email to an outside agent leaves through api/_outside-store.js.
  assert.equal(SEND_SITE.test(SRC['_outside-store.js']), true)
})

test('the lead email is built in one place, from saved messages, and that place is called from exactly two paths', () => {
  // The renderer: defined in _outside.js, called once in the whole of api/.
  const callers = files.filter(f => f !== '_outside.js' && /\brenderOutsideLeadEmail\(/.test(SRC[f]))
  assert.deepEqual(callers, ['_outside-store.js'])
  const store = SRC['_outside-store.js']
  assert.equal(count(store, /\brenderOutsideLeadEmail\(/g), 1)
  assert.ok(/function leadEmail\(\{[^)]*\bmessages\b[^)]*\) \{[\s\S]{0,900}?renderOutsideLeadEmail\(\{ renterName, messages, listing,/.test(store), 'leadEmail() hands the saved messages to the renderer')
  // leadEmail(): the definition and two calls. One for the first email, one for a later email.
  assert.equal(count(store, /\bleadEmail\(/g), 3)
  // Nothing else in api/ builds mail for an agent: the stop-link headers of an agent email appear only here.
  assert.deepEqual(having(/\boutsideStopUrl\(/).filter(f => f !== '_outside.js'), ['_outside-store.js'])
})

test('the first email: the renter\'s message is saved, read back, and only then sent; an empty or missing one sends nothing', () => {
  const store = SRC['_outside-store.js']
  const body = store.slice(store.indexOf('export async function sendFirstContact('), store.indexOf('export async function stopAgent('))
  // One direct send in the file, and it is this one.
  assert.equal(count(store, /\bmail\.send\(/g), 1)
  assert.equal(count(body, /\bmail\.send\(/g), 1)
  const at = (re) => { const m = re.exec(body); assert.ok(m, String(re)); return m.index }
  const empty = at(/if \(!message\) return outsideNo\('empty'\)/)
  const begin = at(/begun = await outside\.beginSend\(\{ userId, contact, card, message, limits, dryRun \}\)/)
  const saved = at(/const saved = await outside\.message\(begun\.message_id\)/)
  const built = at(/messages: \[\{ body: saved\.body, created_at: saved\.created_at \}\]/)
  const send = at(/out = await mail\.send\(\{ \.\.\.payload, to: \[to\] \}, \{ email: \{ kind: 'outside_lead', ref: begun\.conversation_id \} \}\)/)
  assert.ok(empty < begin && begin < saved && saved < built && built < send, 'empty check, save, read back, build, send: in this order')
  // The email's words come from the row, never from the request.
  assert.doesNotMatch(body.slice(begin), /body: (?:message|input\.message)\b/)
  // A row that cannot be read back ends in the abort, before the send.
  const abort = at(/await outside\.abortSend\(begun\.send_id\)[^\n]*\n\s*return outsideNo\('send_failed'\)/)
  assert.ok(saved < abort && abort < send)
})

test('a later email: it goes through the shared queue, which sends nothing when no message is waiting', () => {
  const store = SRC['_outside-store.js']
  // One way in: queueOutsideNotification -> queueNotification, with the agent's address supplied by this file alone.
  assert.equal(count(store, /\bqueueNotification\(/g), 1)
  assert.match(store, /addressFor: \(\{ recipient, toSide: seat \}\) => \(seat === 'poster' \? agentAddress\(c, recipient\?\.email, env\)/)
  assert.match(store, /compose: async \(\{ toSide: seat, sender, listing, messages, row, sent \}\) => \{[\s\S]*?return leadEmail\(\{\s*conv: c, agentId: c\.agent_id, renterName: sender\?\.name, listing, messages,/)
  // Who asks for an email to an agent: the renter's own follow-up (api/messages.js,
  // for a message row that is theirs) and the renter's reply by email (after it was saved).
  assert.deepEqual(having(/queueOutsideNotification\(\{[^}]*toSide: 'agent'/), ['_outside-store.js', 'messages.js'])
  const notify = SRC['messages.js']
  assert.match(notify, /const message = await outside\.message\(body\.messageId\)[\s\S]{0,260}message\.sender !== 'renter'\) return \{ status: 404/)
  const inbound = store.slice(store.indexOf('export async function handleOutsideInbound('))
  const delivered = inbound.indexOf("messageId = await outside.deliverReply(conv.id, 'renter', body")
  const queued = inbound.indexOf("queueOutsideNotification({ conversationId: conv.id, toSide: 'agent' }")
  assert.ok(delivered > 0 && queued > delivered, 'the reply is saved before an email is asked for')
  // The queue itself: the messages are the sender's saved rows, and none means no email.
  const queue = SRC['_messaging-store.js']
  const fn = queue.slice(queue.indexOf('export async function queueNotification('))
  const none = fn.indexOf("if (!messages.length) return { queued: false, reason: 'nothing_unsent' }")
  const read = fn.indexOf('const messages = await store.messagesAfter(conv.id, senderId,')
  const send = fn.indexOf('out = await mail.send(payload, { email })')
  assert.ok(read > 0 && none > read && send > none)
  assert.equal(count(fn, /\bmail\.send\(/g), 1)
  // For an agent the sender is always the renter: the store reads the renter's rows.
  assert.match(store, /messagesAfter\(conversationId, senderId, afterIso\) \{ return outside\.messagesAfter\(conversationId, sideOf\(senderId\), afterIso\) \}/)
})

test('nothing else writes to an agent: an agent\'s reply, a bounce, a complaint and the stop link send them nothing', () => {
  const store = SRC['_outside-store.js']
  // An agent's reply by email: the renter is told, the agent never gets a note back.
  const inbound = store.slice(store.indexOf('export async function handleOutsideInbound('), store.indexOf('export async function resolveMxDefault('))
  const agentSide = inbound.slice(inbound.indexOf('if (conv.renter_blocked_at) return { ignored: \'blocked\' }'))
  assert.ok(agentSide.length > 200)
  assert.doesNotMatch(agentSide, /\breject\(/)
  assert.doesNotMatch(agentSide, /toSide: 'agent'/)
  assert.match(agentSide, /queueOutsideNotification\(\{ conversationId: conv\.id, toSide: 'renter' \}/)
  // Stop, bounce and complaint only cancel.
  for (const name of ['stopAgent', 'recordOutsideOutcome', 'cancelOutsidePending']) {
    const start = store.indexOf('export async function ' + name + '(')
    const fn = store.slice(start, store.indexOf('\nexport ', start + 10))
    assert.ok(fn.length > 100, name)
    assert.doesNotMatch(fn, /\bmail\.send\(|queueNotification\(|queueOutsideNotification\(|leadEmail\(/, name)
  }
  // The claim link ("Add your photos") rides in the first lead email; it has no email of its own.
  assert.equal(SEND_SITE.test(SRC['_claim.js']), false)
  // The daily job, the digest and the availability check never touch an outside table.
  for (const f of ['_daily-job.js', '_freshness.js', 'alerts-digest.js', '_inquiry.js', 'send-inquiry.js', '_verify-email.js']) {
    if (SRC[f] === undefined) continue
    assert.doesNotMatch(SRC[f], /outside_agents|outside_conversations|outside_messages|_outside-store|_outside\.js/, f)
  }
})

test('the next-day send of a held email (the daily email budget) adds no way to reach an agent', () => {
  // api/_email-flush.js sends yesterday's held email with the daily job. For
  // an outside conversation it has one way in, the same shared queue as a
  // follow-up: queueOutsideNotification(), which emails only when a saved
  // renter message is waiting and applies every rule (the switch, do not
  // contact, the pause, a dry run).
  const flush = SRC['_email-flush.js']
  assert.ok(flush, 'api/_email-flush.js is there')
  assert.equal(SEND_SITE.test(flush), false, 'it hands nothing to the provider itself')
  assert.equal(AGENT_ADDRESS.test(flush), false, 'it cannot read an agent\'s address')
  assert.equal(count(flush, /\bqueueOutsideNotification\(/g), 1)
  assert.match(flush, /queueOutsideNotification\(\{ conversationId: row\.ref, toSide \}, \{ outside: outside\(\), mail: mail\(\), env, \.\.\.clock \}\)/)
  // Nothing else of the outside store is used there.
  assert.match(flush, /import \{ makeOutsideStore, queueOutsideNotification \} from '\.\/_outside-store\.js'/)
  assert.doesNotMatch(flush, /sendFirstContact|leadEmail\(|renderOutsideLeadEmail|outside\(\)\.(?!$)/)
  // A first email the budget held is not sent by a second path: its send row
  // is marked held (and stays counted) and the message waits for that queue.
  const store = SRC['_outside-store.js']
  const first = store.slice(store.indexOf('export async function sendFirstContact('), store.indexOf('export async function stopAgent('))
  assert.match(first, /if \(out\?\.held === true\) \{[\s\S]{0,700}setSend\(begun\.send_id, \{ reason: 'held' \}\)/)
  // The daily job itself still names no outside table and no outside file.
  assert.doesNotMatch(SRC['_daily-job.js'], /outside_agents|outside_conversations|outside_messages|_outside-store|_outside\.js/)
  // And the budget's own file knows nothing of agents at all.
  assert.doesNotMatch(SRC['_email-budget.js'], /outside_agents|outside_conversations|outside_messages|_outside|\bmail\b/)
})
