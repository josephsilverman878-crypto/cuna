// Messages to agents of homes found on the web: sending, limits, replies,
// bounces, complaints, the pause and the "Don't email me again" link.
// A fake store (it keeps the same rules as 57-outside-messaging.sql, in
// plain JavaScript), a fake mailer and a fake clock. No network, no database,
// no email.  Run: npm run test:outside
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import {
  OUTSIDE_POSTAL_ADDRESS, REPLY_LINE, STOP_LABEL, cardToken, checkOutsideStop, cleanCard, makeProof, outsideLimits, outsideReplyAddress, sealAddress,
  outsideStopUrl, outsideSubject, parseOutsideReplyAddress, passedOnLine, pauseDecision, renderOutsideLeadEmail, renderOutsideReplyEmail, typedHomeUrl,
} from '../api/_outside.js'
import { queueOutsideNotification, sendFirstContact, stopAgent } from '../api/_outside-store.js'
import { QUEUE_CHANGES_PER_HOUR } from '../api/_messaging-store.js'
import { handleInbound } from '../api/inbound-email.js'
import handler, { outsideAction, outsideStop } from '../api/messages.js'
import { COMPANY_FOOTER } from '../api/_links.js'
import { CLAIM_DAYS, claimHash, readClaimToken } from '../api/_claim.js'
import { CLAIM_BUTTON, CLAIM_PITCH } from '../api/_outside.js'
import { urlKey } from '../api/_chat-check.js'

const ENV = {
  OUTSIDE_MESSAGING_ENABLED: 'true',
  MESSAGING_ENABLED: 'true', MESSAGING_REPLY_BY_EMAIL: 'true', MESSAGING_INBOUND_DOMAIN: 'leads.hellocuna.com',
  RESEND_WEBHOOK_SECRET: 'whsec_dGVzdA==', RESEND_API_KEY: 're_test',
  AI_ENABLED: 'true', AI_CHAT_ENABLED: 'true', AI_WEB_SEARCH_ENABLED: 'true',
  SUPABASE_SERVICE_ROLE_KEY: 'service-role-test-key', LINK_SIGNING_SECRET: 'test-secret-test-secret-test-secret',
  VERCEL_ENV: 'production', PUBLIC_BASE_URL: 'https://hellocuna.com',
}
const R1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'
const R2 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2'
const R3 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3'   // email not confirmed
const ADMIN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa9'
const START = Date.parse('2026-12-14T15:00:00Z')    // 10:00 in New York
const MIN = 60000
const DAY = 86400000
const nyDay = (ms) => new Date(ms).toLocaleDateString('en-CA', { timeZone: 'America/New_York' })
const hex = (n) => n.toString(16).padStart(12, '0')

class Refusal extends Error { constructor(m) { super(m); this.refusal = true } }

// ---------------------------------------------------------------- the fake world
function world(envOver = {}) {
  const env = { ...ENV, ...envOver }
  const w = { env, t: START, seq: 0 }
  const now = () => w.t
  const iso = () => new Date(w.t).toISOString()
  const id = (kind) => `${kind}0000000-0000-4000-8000-${hex(++w.seq)}`
  w.now = now
  w.profiles = new Map([
    [R1, { id: R1, name: 'Sam Renter', email: 'sam@renter.example', role: 'renter', confirmed: true }],
    [R2, { id: R2, name: 'Ana Other', email: 'ana@renter.example', role: 'renter', confirmed: true }],
    [R3, { id: R3, name: 'New Person', email: 'new@renter.example', role: 'renter', confirmed: false }],
    [ADMIN, { id: ADMIN, name: 'Admin', email: 'admin@hellocuna.com', role: 'renter', confirmed: true, is_admin: true }],
  ])
  w.agents = []; w.convs = []; w.messages = []; w.sends = []
  w.dnc = { emails: new Set(), domains: new Set() }
  w.state = { paused_at: null, paused_reason: null, resumed_at: null }
  w.optOuts = new Set()
  w.mail = {
    sent: [], cancelled: [], keys: [], fail: false, noAnswer: false,
    // fail: the provider answered "no". noAnswer: no answer at all (a timeout).
    // keys: the do-not-send-twice key each call was handed, or null.
    async send(p, opts) { w.mail.keys.push(opts?.idempotencyKey || null); if (w.mail.noAnswer) throw new Error('timeout'); if (w.mail.fail) return { ok: false, id: null }; const mid = 'em_' + (w.mail.sent.length + 1); w.mail.sent.push({ ...p, id: mid }); return { ok: true, id: mid } },
    async cancel(mid) { w.mail.cancelled.push(mid); return true },
  }
  const isBlocked = (email) => w.dnc.emails.has(email) || w.dnc.domains.has(email.split('@')[1])
  // An email to an outside agent that counts toward a limit. The renter's 5 a
  // day counts every one; the site cap and the weekly cap count first ones.
  const emailed = (s) => s.to_side === 'agent' && !s.dry_run && (s.status === 'pending' || s.status === 'sent')
  const counted = (s) => emailed(s) && s.kind === 'first'
  const renterToday = (rid) => w.sends.filter(s => emailed(s) && s.renter_id === rid && nyDay(Date.parse(s.created_at)) === nyDay(w.t)).length
  const o = w.outside = {
    calls: [],
    async profile(pid) { const p = w.profiles.get(pid); return p ? { id: p.id, name: p.name, email: p.email } : null },
    async isAdmin(pid) { return w.profiles.get(pid)?.is_admin === true },
    async renterOptedOut(pid) { return w.optOuts.has(pid) },
    async paused() { return !!w.state.paused_at },
    async blocked(email) { return isBlocked(String(email).toLowerCase()) },
    async beginSend({ userId, contact, card, message, limits, dryRun }) {
      o.calls.push({ userId, contact, card, message, limits, dryRun })
      if (w.state.paused_at) throw new Refusal('Messages to agents outside Cuna are paused right now. Please try again later.')
      const p = w.profiles.get(userId)
      if (!p) throw new Refusal('Sign in to send a message.')
      if (p.role !== 'renter') throw new Refusal('Messages to an agent start from a renter account.')
      if (!p.confirmed) throw new Refusal('Confirm your email address before sending a message. Check your inbox for the link from Cuna.')
      if (isBlocked(contact.email)) throw new Refusal('This agent has asked not to be contacted through Cuna.')
      let agent = w.agents.find(a => a.email === contact.email)
      if (agent?.status === 'bounced') throw new Refusal('That address did not work, so Cuna will not email it again.')
      if (agent?.status === 'do_not_contact') throw new Refusal('This agent has asked not to be contacted through Cuna.')
      const key = urlKey(card.url)
      if (agent && w.convs.some(c => c.renter_id === userId && c.agent_id === agent.id && c.listing_key === key)) {
        throw new Refusal('You have already written to this agent about this home. The reply will show up in Messages.')
      }
      if (!dryRun) {
        const today = nyDay(w.t)
        if (renterToday(userId) >= limits.renterDaily) {
          throw new Refusal('You have reached the limit for today on messages to agents outside Cuna. Please try again tomorrow.')
        }
        if (w.sends.filter(s => counted(s) && nyDay(Date.parse(s.created_at)) === today).length >= limits.siteDaily) {
          throw new Refusal('Cuna has reached the limit for today on messages to agents outside Cuna. Please try again tomorrow.')
        }
        if (agent
          && w.sends.filter(s => counted(s) && s.agent_id === agent.id && Date.parse(s.created_at) > w.t - 7 * DAY).length >= limits.agentWeekly) {
          throw new Refusal('This agent has already had several messages through Cuna this week. Please try again in a few days.')
        }
      }
      let madeAgent = false
      if (!agent) {
        agent = { id: id('a'), name: contact.name, brokerage: contact.brokerage, email: contact.email, email_domain: contact.email.split('@')[1], source_url: contact.source_url, source_site: contact.source_site, status: 'found' }
        w.agents.push(agent); madeAgent = true
      }
      const conv = {
        id: id('c'), renter_id: userId, agent_id: agent.id, listing_url: card.url, listing_key: key, listing_site: card.source,
        listing_beds: card.beds || null, listing_area: card.area || null, dry_run: !!dryRun, agent_confirmed_at: null, renter_blocked_at: null, renter_last_read_at: iso(),
        created_at: iso(),
      }
      const msg = { id: id('m'), conversation_id: conv.id, sender: 'renter', body: message, via: 'app', held: false, created_at: iso() }
      const send = {
        id: id('5'), conversation_id: conv.id, renter_id: userId, agent_id: agent.id, to_side: 'agent', kind: 'first', first_message_at: msg.created_at,
        through_message_at: msg.created_at, message_count: 1, scheduled_for: iso(), provider_email_id: null, status: 'pending', dry_run: !!dryRun, created_at: iso(), madeAgent,
      }
      w.convs.push(conv); w.messages.push(msg); w.sends.push(send)
      return { conversation_id: conv.id, message_id: msg.id, send_id: send.id, agent_id: agent.id }
    },
    async abortSend(sendId) {
      const s = w.sends.find(x => x.id === sendId && x.kind === 'first' && x.status === 'pending')
      if (!s) return false
      // The conversation and its message go. The send row stays as failed,
      // and the agent's row is never deleted.
      w.messages = w.messages.filter(m => m.conversation_id !== s.conversation_id)
      w.convs = w.convs.filter(c => c.id !== s.conversation_id)
      s.status = 'failed'; s.reason = 'refused'; s.conversation_id = null
      return true
    },
    async stop({ agentId, email, domain, reason }) {
      const hit = []
      if (agentId) {
        const a = w.agents.find(x => x.id === agentId)
        if (!a) return { listed: false, agents: 0, provider_ids: [] }
        w.dnc.emails.add(a.email); hit.push(a)
      } else if (email) { w.dnc.emails.add(email); hit.push(...w.agents.filter(a => a.email === email)) }
      else if (domain) { w.dnc.domains.add(domain); hit.push(...w.agents.filter(a => a.email_domain === domain)) }
      else throw new Refusal('Give an agent, an address or a domain.')
      const ids = []
      for (const a of hit) {
        a.status = reason === 'bounced' ? 'bounced' : 'do_not_contact'
        for (const s of w.sends.filter(x => x.agent_id === a.id && x.to_side === 'agent' && x.status === 'pending')) {
          s.status = 'cancelled'; if (s.provider_email_id) ids.push(s.provider_email_id)
        }
      }
      return { listed: true, agents: hit.length, provider_ids: ids }
    },
    async recordOutcome(providerId, outcome, limits) {
      const s = w.sends.find(x => x.provider_email_id === providerId && x.to_side === 'agent')
      if (!s) return { matched: false }
      if (s.dry_run) return { matched: true, dry_run: true, paused: false, provider_ids: [] }
      if (s.outcome) return { matched: true, dry_run: false, paused: !!w.state.paused_at, provider_ids: [], repeat: true }
      s.outcome = outcome
      const a = w.agents.find(x => x.id === s.agent_id)
      const out = await o.stop({ agentId: a.id, reason: outcome === 'bounced' ? 'bounced' : 'complaint' })
      const since = w.state.resumed_at ? Date.parse(w.state.resumed_at) : 0
      const win = w.sends.filter(x => x.to_side === 'agent' && !x.dry_run && x.status === 'sent' && Date.parse(x.created_at) >= since).slice(-100)
      const why = pauseDecision({ sends: win.length, bounces: win.filter(x => x.outcome === 'bounced').length, complaints: win.filter(x => x.outcome === 'complained').length },
        { bounceRate: limits.bounceRate, complaintRate: limits.complaintRate, minSends: limits.minSends })
      if (why && !w.state.paused_at) { w.state.paused_at = iso(); w.state.paused_reason = why }
      return { matched: true, dry_run: false, paused: !!w.state.paused_at, provider_ids: out.provider_ids }
    },
    async deliverReply(conversationId, side, body, emailId, held, confirm) {
      const c = w.convs.find(x => x.id === conversationId)
      if (!c) throw new Refusal('This conversation could not be found.')
      if (c.renter_blocked_at) throw new Refusal('This conversation is closed.')
      const dup = w.messages.find(m => m.email_id === emailId)
      if (dup) return dup.id
      const m = { id: id('m'), conversation_id: c.id, sender: side, body, via: 'email', held: !!held, email_id: emailId, created_at: iso() }
      w.messages.push(m)
      if (side === 'agent' && confirm) {
        c.agent_confirmed_at = c.agent_confirmed_at || iso()
        const a = w.agents.find(x => x.id === c.agent_id)
        if (a.status === 'found') a.status = 'confirmed'
      }
      return m.id
    },
    async conversation(cid) { const c = w.convs.find(x => x.id === cid); return c ? { ...c } : null },
    async agent(aid) { const a = w.agents.find(x => x.id === aid); return a ? { ...a } : null },
    async message(mid) { const m = w.messages.find(x => x.id === mid); return m ? { ...m } : null },
    async messagesAfter(cid, sender, after) {
      return w.messages.filter(m => m.conversation_id === cid && m.sender === sender && !m.held && (!after || Date.parse(m.created_at) > Date.parse(after)))
    },
    async pendingSend(cid, side) { return w.sends.find(s => s.conversation_id === cid && s.to_side === side && s.status === 'pending') || null },
    async pendingSendsToRenter(rid) { return w.sends.filter(s => s.renter_id === rid && s.to_side === 'renter' && s.status === 'pending') },
    async sentSends(cid, side) {
      return w.sends.filter(s => s.conversation_id === cid && s.to_side === side && s.status === 'sent').sort((a, b) => Date.parse(b.scheduled_for) - Date.parse(a.scheduled_for))
    },
    async insertSend(row) {
      if (w.sends.some(s => s.conversation_id === row.conversation_id && s.to_side === row.to_side && s.status === 'pending')) return null
      const s = { id: id('5'), provider_email_id: null, status: 'pending', created_at: iso(), ...row }
      w.sends.push(s); return s
    },
    async sendsSince(cid, side, since) { return w.sends.filter(s => s.conversation_id === cid && s.to_side === side && Date.parse(s.created_at) > Date.parse(since)).length },
    async closeSend(sid, status, reason) { const s = w.sends.find(x => x.id === sid && x.status === 'pending'); if (!s) return null; s.status = status; s.reason = reason; return { id: sid } },
    failSetSend: 0,
    async setSend(sid, fields) { if (o.failSetSend > 0) { o.failSetSend--; throw new Error('db down') } const s = w.sends.find(x => x.id === sid); if (!s) return null; Object.assign(s, fields); return { id: sid } },
  }
  // A renter's follow-up, as outside_send_message() allows it.
  w.followUp = (cid, body) => {
    const c = w.convs.find(x => x.id === cid)
    if (!c.agent_confirmed_at && !w.messages.some(m => m.conversation_id === cid && m.sender === 'agent' && !m.held)) {
      throw new Refusal('Your message was sent. You can write again once the agent replies.')
    }
    const waiting = w.sends.some(s => s.conversation_id === cid && s.to_side === 'agent' && s.status === 'pending')
    if (!c.dry_run && !waiting && renterToday(c.renter_id) >= 5) {
      throw new Refusal('You have reached the limit for today on messages to agents outside Cuna. Please try again tomorrow.')
    }
    const m = { id: id('m'), conversation_id: cid, sender: 'renter', body, via: 'app', held: false, created_at: iso() }
    w.messages.push(m); return m.id
  }
  w.deps = (over = {}) => ({ outside: o, mail: w.mail, env, now, resolveMx: async () => true, ...over })
  return w
}

const listingUrl = (n) => `https://streeteasy.com/building/${n}-example-street/3a`
const contactFor = (email = 'jane.roe@examplerealty.com', name = 'Jane Roe') => ({
  name, brokerage: 'Example Realty', email, source_url: 'https://www.examplerealty.com/agents/' + email.split('@')[0], source_site: 'examplerealty.com',
})
// card: labels the server made (signed). tamper: changes made in the browser
// after the server signed the card.
function request(w, { userId = R1, n = 1, contact = contactFor(), message = 'Hi, is this still available? I could see it on Saturday.', card: cardOver = {}, tamper = {} } = {}) {
  const url = listingUrl(n)
  // The token covers the link and the labels, as the server made them.
  const made = { url, source: 'StreetEasy', price: '$3,900/mo', beds: '2 bed', area: 'Astoria', kind: 'rent', ...cardOver }
  const card = { ...made, msg: cardToken(made, w.env, w.now()), ...tamper }
  const { proof, expiresAt } = makeProof({ userId, contact, cardUrl: url }, w.env, w.now())
  // The browser never holds the address: it comes back sealed, as `ref`
  // (contactForBrowser in api/_outside.js). The plain `email` is left on
  // this object for the tests to read; the server ignores it.
  return { userId, card, contact: { ...contact, ref: sealAddress(contact.email, w.env) }, proof, expiresAt, message }
}
const send = (w, opts, depsOver) => sendFirstContact(request(w, opts), w.deps(depsOver))
const receivedBy = (w, conv, side, { from, text = 'Yes, it is available. Saturday at 11 works.', headers = {}, attachments = [], emailId } = {}) => {
  const eid = emailId || 'in_' + (++w.seq) + '_abcdef'
  return handleInbound(
    { type: 'email.received', data: { email_id: eid, from, to: [outsideReplyAddress(conv, side, w.env)], attachments } },
    { store: {}, mail: w.mail, fetchEmail: async () => ({ text, html: '', headers }), env: w.env, now: w.now, outside: w.outside },
  )
}

// ---------------------------------------------------------------- the first email
test('first email: every required element, and neither the renter\'s address nor anything else of theirs', async () => {
  const w = world()
  const out = await send(w)
  assert.equal(out.ok, true)
  assert.equal(w.mail.sent.length, 1)
  const m = w.mail.sent[0]
  const conv = w.convs[0]; const agent = w.agents[0]
  assert.deepEqual(m.to, ['jane.roe@examplerealty.com'])
  assert.equal(m.from, 'Sam Renter via Cuna <messages@leads.hellocuna.com>')
  assert.equal(m.subject, 'New lead: 2 bed in Astoria from Sam')
  assert.equal(m.reply_to, outsideReplyAddress(conv.id, 'agent', w.env))
  assert.deepEqual(parseOutsideReplyAddress(m.reply_to, w.env), { conversationId: conv.id, side: 'agent' })
  const stop = outsideStopUrl(agent.id, w.env)
  assert.equal(m.headers['List-Unsubscribe'], `<${stop}>`)
  assert.equal(m.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click')
  assert.ok(m.headers['Message-ID'] && m.headers['In-Reply-To'] && m.headers.References)
  const stopLink = outsideStopUrl(agent.id, w.env)
  // The whole email, word for word, with the claim switch OFF (the default):
  // the lead card (who, which listing and where it was seen, the link, the
  // question), how to answer, one line about Cuna, the stop link, the postal
  // address. No pitch and no second button.
  assert.equal(m.text, [
    'New lead through Cuna',
    '',
    'From: Sam Renter',
    'Home: Your 2 bed listing in Astoria, seen on StreetEasy',
    'The listing on StreetEasy: ' + listingUrl(1),
    '',
    'Message:',
    'Hi, is this still available? I could see it on Saturday.',
    '',
    'Or just reply to this email. It reaches Sam through Cuna, without attachments.',
    '',
    "Cuna, an AI home-finder for New York City, passed this on for Sam at no cost to either of you. Cuna is not Sam's agent or broker.",
    "Don't email me again: " + stopLink,
    'Cuna LLC, 433 Broadway, New York, NY 10013',
  ].join('\n'))
  // The HTML opens with the small label and the card: who, which listing, the question.
  assert.match(m.html, /^<div[^>]*><p[^>]*>New lead through Cuna<\/p><table role="presentation"[^>]*><tr><td[^>]*><p[^>]*>From<\/p><div[^>]*>Sam Renter<\/div><p[^>]*>Home<\/p><div[^>]*>Your 2 bed listing in Astoria, seen on StreetEasy<br\/><a href="[^"]+"[^>]*>The listing on StreetEasy<\/a><\/div><p[^>]*>Message<\/p><div[^>]*><span[^>]*>Hi, is this still available\?/)
  for (const body of [m.html, m.text]) {
    assert.ok(body.includes('Hi, is this still available? I could see it on Saturday.'))
    assert.ok(body.includes(REPLY_LINE + ' It reaches Sam through Cuna, without attachments.')); assert.equal(REPLY_LINE, 'Or just reply to this email.')
    assert.ok(body.includes(listingUrl(1)))
    assert.ok(body.includes(STOP_LABEL) || body.includes('Don&#39;t email me again')); assert.equal(STOP_LABEL, "Don't email me again")
    assert.ok(body.includes('Cuna LLC, 433 Broadway, New York, NY 10013')); assert.ok(COMPANY_FOOTER.includes('433 Broadway'))
    assert.equal(OUTSIDE_POSTAL_ADDRESS, COMPANY_FOOTER, 'the postal address is the one every Cuna email carries')
    assert.ok(body.includes('AI home-finder'))
    assert.ok(body.includes('at no cost to either of you'))
    assert.ok(body.includes("Cuna is not Sam's agent or broker.") || body.includes('Cuna is not Sam&#39;s agent or broker.'))
    // with the claim switch off: no pitch, no sign-up link, no shouting
    assert.doesNotMatch(body, /register|sign up|post (?:them|your)|free of charge|free on Cuna|Add your photos|\/claim/i)
    assert.ok(!body.includes('!'))
    assert.ok(!body.includes('—'))                       // no em dashes
    assert.ok(!/Cuna(?:'s)? (?:is|as) (?:a|your) (?:broker|agent)/i.test(body))
    // rent or sale is not saved with the conversation, so the email never guesses the word
    assert.doesNotMatch(body.replace(/Sam Renter/g, ''), /\brenter\b|\bbuyer\b|\/mo/i)
  }
  assert.doesNotMatch(m.html, /<h[1-6]|<img/, 'no banner, no picture')
  // ONE button, the Reply button, and it opens a new email to the agent's own relay address.
  assert.equal((m.html.match(/display:inline-block/g) || []).length, 1)
  assert.ok(m.html.includes(`<a href="mailto:${m.reply_to}?subject=${encodeURIComponent('Re: ' + m.subject)}"`))
  assert.match(m.html, />Reply to Sam<\/a>/)
  assert.equal((m.html.match(/<a /g) || []).length, 3, 'three links only: the listing, the Reply button and the stop link')
  // The stop link is a real, readable link (underlined), in the small print at the foot, with the postal address.
  assert.match(m.html, /<a href="[^"]+" style="color:#6B5E57;text-decoration:underline">Don&#39;t email me again<\/a><\/p><p[^>]*>Cuna LLC, 433 Broadway, New York, NY 10013<\/p><\/div><\/div>$/)
  assert.equal(passedOnLine('them'), 'Cuna, an AI home-finder for New York City, passed this on for them at no cost to either of you. Cuna is not their agent or broker.')
  assert.ok(m.html.includes(stop.replace(/&/g, '&amp;'))); assert.ok(m.text.includes(stop))
  const all = JSON.stringify(m)
  assert.ok(!all.includes('sam@renter.example'))
  assert.ok(!all.includes('$3,900'))                          // the other site's price is not repeated
  assert.equal(m.scheduled_at, undefined)                     // the first email goes at once
  assert.equal(w.sends[0].status, 'sent'); assert.equal(w.sends[0].provider_email_id, m.id)
})

test('first email: built from the saved message, and every value from outside is escaped', async () => {
  const w = world()
  w.profiles.get(R1).name = 'Sam <b>R</b> "Q"'
  const out = await send(w, { message: 'Is <script>alert(1)</script> & "this" available?', card: { beds: '<i>2 bed</i>', area: 'Astoria <img src=x>' } })
  assert.equal(out.ok, true)
  const m = w.mail.sent[0]
  assert.ok(!m.html.includes('<script>')); assert.ok(m.html.includes('&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;this&quot;'))
  assert.ok(!m.html.includes('<img src=x>')); assert.ok(!m.html.includes('<i>2 bed</i>')); assert.ok(!m.html.includes('<b>R</b>'))
  assert.ok(!/[<>"\r\n]/.test(m.from.replace(/ <messages@leads\.hellocuna\.com>$/, '')))
  assert.ok(!/[\r\n]/.test(m.subject))
  // A listing link that is not http(s) is never put into the email.
  const mail = renderOutsideLeadEmail({ renterName: 'Sam', messages: [{ body: 'Hi', created_at: new Date(START).toISOString() }], listing: { url: 'javascript:alert(1)', site: 'x"y', beds: '', area: '' }, stopUrl: 'https://hellocuna.com/api/messages?oa=1&t=2' })
  assert.ok(!mail.html.includes('javascript:')); assert.ok(mail.html.includes('x&quot;y'))
  assert.equal(outsideSubject({ beds: '', area: '', site: 'StreetEasy' }), 'New lead: your listing')
  assert.equal(outsideSubject({ beds: '1 bed\r\nBcc: x@y.z', area: 'Harlem' }, 'Sam\r\nBcc: z@y.x Renter'), 'New lead: 1 bed Bcc: x@y.z in Harlem from Sam')
  assert.ok(outsideSubject({ beds: 'b'.repeat(500), area: 'a'.repeat(500), site: 's'.repeat(500) }).length <= 200)
  assert.ok(!/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(outsideSubject({ beds: '1\u0000bed', area: 'Har\u2028lem\u0085', site: 'Street\u2029Easy', url: listingUrl(1) })))
})

test('the subject says which listing and who, the card says where it was seen: a StreetEasy card, a brokerage site, a typed-in home', () => {
  const said = [{ body: 'Is it still available?', created_at: new Date(START).toISOString() }]
  const mail = (listing, renterName = 'Sam Renter') => renderOutsideLeadEmail({ renterName, messages: said, listing, stopUrl: 'https://hellocuna.com/api/messages?oa=1&t=2' })
  // A card from a web search: bedrooms, the area, the site's name.
  const se = mail({ url: listingUrl(1), site: 'StreetEasy', beds: '2 bed', area: 'Astoria' })
  assert.equal(se.subject, 'New lead: 2 bed in Astoria from Sam')
  assert.match(se.text, /^New lead through Cuna\n\nFrom: Sam Renter\nHome: Your 2 bed listing in Astoria, seen on StreetEasy\nThe listing on StreetEasy: https:\/\/streeteasy\.com\/building\/1-example-street\/3a\n\nMessage:\nIs it still available\?\n/)
  // A brokerage's own site, with fewer labels.
  const brokerage = 'https://www.corcoran.com/listing/for-rent/88-greenwich-street-1201/22891234'
  const co = mail({ url: brokerage, site: 'Corcoran', beds: 'Studio', area: '' })
  assert.equal(co.subject, 'New lead: Studio from Sam')
  assert.ok(co.text.includes('\nHome: Your studio listing, seen on Corcoran\n'))
  // An area with a number in it ("East 70s", a zip code) is still an area:
  // only a label that starts with a house number is read as a street address.
  const e70 = mail({ url: listingUrl(1), site: 'StreetEasy', beds: '2 bed', area: 'East 70s' })
  assert.equal(e70.subject, 'New lead: 2 bed in East 70s from Sam')
  assert.ok(e70.text.includes('\nHome: Your 2 bed listing in East 70s, seen on StreetEasy\n'))
  assert.equal(outsideSubject({ url: listingUrl(1), site: 'StreetEasy', beds: '', area: '10013' }), 'New lead: your listing in 10013')
  assert.equal(outsideSubject({ url: listingUrl(1), site: 'StreetEasy', beds: '1 bed', area: '21-45 31st St' }, 'Sam Renter'), 'New lead: 1 bed at 21-45 31st St from Sam')
  // The link is printed without a search result's tracking tags; what the page needs stays.
  const tagged = mail({ url: 'https://streeteasy.com/rental/1?utm_source=x&unit=3a&gclid=abc&utm_campaign=y', site: 'StreetEasy', beds: '', area: '' })
  assert.ok(tagged.text.includes('The listing on StreetEasy: https://streeteasy.com/rental/1?unit=3a\n'))
  assert.ok(tagged.html.includes('<a href="https://streeteasy.com/rental/1?unit=3a"'))
  assert.ok(!/utm_|gclid/.test(tagged.text + tagged.html))
  assert.ok(co.text.includes('The listing on Corcoran: ' + brokerage))
  assert.ok(co.html.includes(`<a href="${brokerage}" style="color:#B0603A">The listing on Corcoran</a>`))
  const bare = mail({ url: brokerage, site: 'Corcoran', beds: '', area: '' })
  assert.equal(bare.subject, 'New lead: your listing from Sam')
  // A site Cuna has no name for is called by its address.
  assert.equal(mail({ url: 'https://www.examplerealty.com/l/1', site: 'examplerealty.com', beds: '1 bed', area: 'Harlem' }).subject, 'New lead: 1 bed in Harlem from Sam')
  // A home the person typed in: the address they typed, no site, no link.
  const typedUrl = typedHomeUrl({ address: '350 West 42nd Street Apt 12B' }, ENV)
  const ty = mail({ url: typedUrl, site: 'another site', beds: '2 bed', area: '350 West 42nd Street Apt 12B' })
  assert.equal(ty.subject, 'New lead: 2 bed at 350 West 42nd Street Apt 12B from Sam')
  assert.equal(ty.text, [
    'New lead through Cuna',
    '',
    'From: Sam Renter',
    'Home: A home at 350 West 42nd Street Apt 12B (2 bed)',
    '',
    'Message:',
    'Is it still available?',
    '',
    'Or just reply to this email. It reaches Sam through Cuna, without attachments.',
    '',
    "Cuna, an AI home-finder for New York City, passed this on for Sam at no cost to either of you. Cuna is not Sam's agent or broker.",
    "Don't email me again: https://hellocuna.com/api/messages?oa=1&t=2",
    'Cuna LLC, 433 Broadway, New York, NY 10013',
  ].join('\n'))
  assert.doesNotMatch(ty.subject + ty.html + ty.text, /seen on|another site|hellocuna\.com\/found|The listing on/)
  assert.equal((ty.html.match(/<a /g) || []).length, 1, 'the stop link is the only link')
  // ... and with only an agent's name typed, there is no address to give
  const agentOnly = mail({ url: typedHomeUrl({ agent: 'Jane Roe', brokerage: 'Example Realty' }, ENV), site: 'another site', beds: '', area: '' })
  assert.equal(agentOnly.subject, 'New lead: one of your listings from Sam')
  assert.ok(agentOnly.text.includes('\nHome: One of your listings\n'))
  // A typed-in address that a search result's own page backs carries that page's link and site.
  const backed = mail({ url: 'https://www.examplerealty.com/listings/350-west-42nd-street-12b', site: 'examplerealty.com', beds: '', area: '350 West 42nd Street Apt 12B' })
  assert.equal(backed.subject, 'New lead: 350 West 42nd Street Apt 12B from Sam')
  assert.ok(backed.text.includes('\nHome: 350 West 42nd Street Apt 12B, seen on examplerealty.com\n'))
  // No name on the profile: the email still reads like a sentence.
  const anon = mail({ url: listingUrl(1), site: 'StreetEasy', beds: '2 bed', area: 'Astoria' }, '')
  assert.match(anon.text, /^New lead through Cuna\n\nFrom: Someone on Cuna\nHome: Your 2 bed listing in Astoria, seen on StreetEasy\n/)
  assert.equal(anon.subject, 'New lead: 2 bed in Astoria')
  assert.doesNotMatch(anon.html, /display:inline-block/, 'no reply address handed in: no button, the line does the work')
  assert.ok(anon.text.includes('Or just reply to this email. It reaches them through Cuna, without attachments.'))
  assert.ok(anon.text.includes('passed this on for them at no cost to either of you. Cuna is not their agent or broker.'))
  // Every email in one conversation gets the same subject: it reads only the saved labels.
  const later = renderOutsideLeadEmail({ renterName: 'Sam Renter', messages: [{ body: 'Saturday at 11?', created_at: new Date(START + 3600000).toISOString() }, { body: 'Or Sunday.', created_at: new Date(START + 3660000).toISOString() }], listing: { url: listingUrl(1), site: 'StreetEasy', beds: '2 bed', area: 'Astoria' }, stopUrl: 'https://hellocuna.com/api/messages?oa=1&t=2' })
  assert.equal(later.subject, se.subject)
  for (const m of [se, co, bare, ty, agentOnly, backed, anon, later]) {
    assert.ok(typeof m.text === 'string' && m.text.length > 80)
    assert.doesNotMatch(m.text, /<[a-z/][^>]*>|&amp;|&#39;|undefined|null/)
    assert.doesNotMatch(m.html, /undefined|null/)
    assert.ok(m.text.includes("Don't email me again: https://hellocuna.com/api/messages?oa=1&t=2"))
    assert.ok(m.text.endsWith(COMPANY_FOOTER))
  }
})

// ---------------------------------------------------------------- "Add your photos" in the first email
// The database side of a claim (69-claim-listing.sql), in plain JavaScript:
// one link per conversation, none for an agent who may not be written to.
// applied: false stands for "script 69 is not applied" (the function is
// missing, so the store answers null).
function fakeClaims(w, { applied = true, broken = false } = {}) {
  const c = {
    rows: [], calls: 0,
    async create({ conversationId, tokenHash, kind, days }) {
      c.calls++
      if (broken) throw new Error('db down')
      if (!applied) return null
      const conv = w.convs.find(x => x.id === conversationId)
      if (!conv) return { ok: false, reason: 'no_conversation' }
      const agent = w.agents.find(a => a.id === conv.agent_id)
      if (!agent?.email || ['bounced', 'do_not_contact'].includes(agent.status) || w.dnc.emails.has(agent.email) || w.dnc.domains.has(agent.email_domain)) return { ok: false, reason: 'do_not_contact' }
      if (c.rows.some(r => r.conversation_id === conversationId || r.token_hash === tokenHash)) return { ok: false, reason: 'exists' }
      c.rows.push({ agent_id: agent.id, conversation_id: conversationId, token_hash: tokenHash, listing_kind: kind, days })
      return { ok: true }
    },
  }
  return c
}
const CLAIM_ON_ENV = { OUTSIDE_CLAIM_ENABLED: 'true' }

test('the claim switch ON: the first email is the same email plus one pitch line and one button, and nothing else changes', async () => {
  const off = world()
  await send(off)
  const w = world(CLAIM_ON_ENV)
  const claims = fakeClaims(w)
  const out = await send(w, {}, { claims })
  assert.equal(out.ok, true)
  assert.equal(w.mail.sent.length, 1)
  const m = w.mail.sent[0]; const base = off.mail.sent[0]
  const conv = w.convs[0]; const agent = w.agents[0]
  // Who gets it, who it is from, where a reply goes, the subject and every header: as with the switch off.
  for (const k of ['to', 'from', 'reply_to', 'subject', 'headers']) assert.deepEqual(m[k], base[k], k)
  assert.equal(m.subject, 'New lead: 2 bed in Astoria from Sam')
  // The link: signed, about this agent and this conversation, good for 14 days.
  const link = /Add your photos to this listing on Cuna: (\S+)/.exec(m.text)[1]
  assert.match(link, /^https:\/\/hellocuna\.com\/claim#t=c1\.[0-9a-f]{32}\.[0-9a-f]{32}\.[0-9a-z]+\.[0-9a-f]{32}$/)
  const token = link.split('#t=')[1]
  assert.ok(!link.includes('?'), 'the token is in the fragment, which is never sent to a server')
  assert.deepEqual(readClaimToken(token, w.env, w.now()), { ok: true, agentId: agent.id, conversationId: conv.id })
  assert.equal(CLAIM_DAYS, 14)
  assert.equal(readClaimToken(token, w.env, w.now() + 13 * DAY).ok, true)
  assert.deepEqual(readClaimToken(token, w.env, w.now() + 15 * DAY), { ok: false, reason: 'expired' })
  // The database holds the hash, rent or sale and the days. Never the token.
  assert.deepEqual(claims.rows, [{ agent_id: agent.id, conversation_id: conv.id, token_hash: claimHash(token), listing_kind: 'rent', days: 14 }])
  assert.ok(!JSON.stringify(claims.rows).includes(token))
  // The whole email, word for word.
  const stopLink = outsideStopUrl(agent.id, w.env)
  assert.equal(m.text, [
    'New lead through Cuna',
    '',
    'From: Sam Renter',
    'Home: Your 2 bed listing in Astoria, seen on StreetEasy',
    'The listing on StreetEasy: ' + listingUrl(1),
    '',
    'Message:',
    'Hi, is this still available? I could see it on Saturday.',
    '',
    'Or just reply to this email. It reaches Sam through Cuna, without attachments.',
    '',
    'Want more leads like this? Post your listings free of charge. Cuna markets them, sends you the leads and keeps your pipeline organized in one Inbox.',
    'Add your photos to this listing on Cuna: ' + link,
    '',
    "Cuna, an AI home-finder for New York City, passed this on for Sam at no cost to either of you. Cuna is not Sam's agent or broker.",
    "Don't email me again: " + stopLink,
    'Cuna LLC, 433 Broadway, New York, NY 10013',
  ].join('\n'))
  assert.equal(CLAIM_PITCH, 'Want more leads like this? Post your listings free of charge. Cuna markets them, sends you the leads and keeps your pipeline organized in one Inbox.')
  assert.equal(CLAIM_BUTTON, 'Add your photos to this listing on Cuna')
  // Take the pitch and the button out and it is, byte for byte, the email with the switch off.
  assert.equal(m.text.replace(`${CLAIM_PITCH}\n${CLAIM_BUTTON}: ${link}\n\n`, ''), base.text)
  const block = /<div style="border-top:1px solid #E0D4C4;margin:18px 0 14px"><\/div><p[^>]*>Want more leads like this\? Post your listings free of charge\. Cuna markets them, sends you the leads and keeps your pipeline organized in one Inbox\.<\/p><table role="presentation"[^>]*><tr><td bgcolor="#ffffff" style="background:#ffffff;border:1px solid #C4714A;border-radius:10px;padding:10px 20px"><a href="([^"]+)" style="display:inline-block;color:#B0603A;[^"]*">Add your photos to this listing on Cuna<\/a><\/td><\/tr><\/table>/
  assert.equal(block.exec(m.html)[1], link)
  assert.equal(m.html.replace(block, ''), base.html)
  // Order: the lead card, the ONE filled button (Reply), the pitch, the outlined button, the small print.
  const at = (needle) => { const i = m.html.indexOf(needle); assert.ok(i >= 0, needle); return i }
  assert.ok(at('<table') < at('>Reply to Sam</a>') && at('>Reply to Sam</a>') < at('Post your listings free of charge') && at('Post your listings free of charge') < at('>Add your photos to this listing on Cuna</a>'))
  assert.ok(at('>Add your photos to this listing on Cuna</a>') < at('passed this on for Sam') && at('passed this on for Sam') < at('Don&#39;t email me again') && at('Don&#39;t email me again') < at('Cuna LLC, 433 Broadway'))
  assert.equal((m.html.match(/background:#C4714A/g) || []).length, 1, 'one primary button')
  // Outlook-safe: each button is a one-cell table with the colour and the padding on the cell.
  assert.match(m.html, /<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 14px"><tr><td bgcolor="#C4714A" style="background:#C4714A;border-radius:10px;padding:12px 24px"><a href="mailto:[^"]+" style="display:inline-block;color:#ffffff;font-family:Arial,Helvetica,sans-serif;font-size:15px;font-weight:bold;text-decoration:none">Reply to Sam<\/a><\/td><\/tr><\/table>/)
  assert.match(m.html, /<td bgcolor="#FBF8F3" style="padding:16px 18px;font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#2C2420">/)
  assert.equal((m.html.match(/<a /g) || []).length, 4, 'the listing, Reply, Add your photos, the stop link')
  for (const body of [m.html, m.text]) {
    assert.ok(!body.includes('!') && !body.includes('—'))
    assert.ok(!/Cuna(?:'s)? (?:is|as) (?:a|your) (?:broker|agent)/i.test(body))
    assert.doesNotMatch(body.replace(/Sam Renter/g, ''), /\brenter\b|\bbuyer\b|\/mo|\$/i)
    assert.ok(!body.includes('sam@renter.example'))
  }
  // A home for sale is remembered as one: the card says which, and the token covers it.
  const s = world(CLAIM_ON_ENV); const saleClaims = fakeClaims(s)
  assert.equal((await send(s, { card: { kind: 'sale', price: '$850,000' } }, { claims: saleClaims })).ok, true)
  assert.equal(saleClaims.rows[0].listing_kind, 'sale')
})

test('no button unless everything says yes: switch off, script 69 not applied, the database down, an agent who may not be written to', async () => {
  const plain = world(); await send(plain)
  const base = plain.mail.sent[0]
  const same = (m) => { assert.equal(m.text, base.text); assert.equal(m.html, base.html); assert.doesNotMatch(m.html + m.text, /Add your photos|free of charge|\/claim/) }
  // The switch is off: no claim is even asked for, whatever store is handed in.
  const off = world(); const offClaims = fakeClaims(off)
  assert.equal((await send(off, {}, { claims: offClaims })).ok, true)
  assert.equal(offClaims.calls, 0); assert.equal(offClaims.rows.length, 0); same(off.mail.sent[0])
  for (const flag of ['false', 'TRUE', '1', '']) {
    const w = world({ OUTSIDE_CLAIM_ENABLED: flag }); const c = fakeClaims(w)
    await send(w, {}, { claims: c }); assert.equal(c.calls, 0); same(w.mail.sent[0])
  }
  // The switch is on but script 69 is not applied: the lead still goes out, as today.
  const early = world(CLAIM_ON_ENV); const earlyClaims = fakeClaims(early, { applied: false })
  assert.equal((await send(early, {}, { claims: earlyClaims })).ok, true)
  assert.equal(earlyClaims.calls, 1); same(early.mail.sent[0])
  // No store at all (no service-role key), or a database that throws: the same.
  const none = world(CLAIM_ON_ENV); assert.equal((await send(none)).ok, true); same(none.mail.sent[0])
  const down = world(CLAIM_ON_ENV); const downClaims = fakeClaims(down, { broken: true })
  assert.equal((await send(down, {}, { claims: downClaims })).ok, true); same(down.mail.sent[0])
  assert.equal(down.sends[0].status, 'sent')
  // No signing key: no link can be made, so there is no button.
  const nokey = world({ ...CLAIM_ON_ENV, LINK_SIGNING_SECRET: '', SUPABASE_SERVICE_ROLE_KEY: '' }); const nokeyClaims = fakeClaims(nokey)
  await send(nokey, {}, { claims: nokeyClaims }); assert.equal(nokeyClaims.rows.length, 0)
})

test('do-not-contact with the claim switch on: no send, no claim, no button, exactly as today', async () => {
  // An agent who asked not to be emailed: the database refuses the send before a claim is thought of.
  const w = world(CLAIM_ON_ENV); const claims = fakeClaims(w)
  assert.equal((await send(w, {}, { claims })).ok, true)
  await stopAgent({ agentId: w.agents[0].id, reason: 'asked' }, { outside: w.outside, mail: w.mail })
  const again = await send(w, { userId: R2, n: 2 }, { claims })
  assert.equal(again.ok, false); assert.equal(again.message, 'This agent has asked not to be contacted through Cuna.')
  assert.equal(w.mail.sent.length, 1, 'nothing more was sent')
  assert.equal(claims.rows.length, 1, 'and no second claim was made')
  // A whole firm on the list: the same.
  const d = world(CLAIM_ON_ENV); const dClaims = fakeClaims(d)
  d.dnc.domains.add('examplerealty.com')
  assert.equal((await send(d, {}, { claims: dClaims })).ok, false)
  assert.equal(d.mail.sent.length, 0); assert.equal(dClaims.calls, 0)
  // If the database's own check says "do not contact" when the claim is asked for
  // (the agent stopped a moment ago), the email carries no button.
  const late = world(CLAIM_ON_ENV)
  const lateClaims = { calls: 0, rows: [], async create() { lateClaims.calls++; return { ok: false, reason: 'do_not_contact' } } }
  assert.equal((await send(late, {}, { claims: lateClaims })).ok, true)
  assert.doesNotMatch(late.mail.sent[0].html + late.mail.sent[0].text, /Add your photos|free of charge|\/claim/)
  // The pause stops the send, and with it the claim.
  const p = world(CLAIM_ON_ENV); const pClaims = fakeClaims(p)
  p.state.paused_at = new Date(p.t).toISOString()
  assert.equal((await send(p, {}, { claims: pClaims })).ok, false)
  assert.equal(p.mail.sent.length, 0); assert.equal(pClaims.calls, 0)
})

test('only the FIRST email carries the button: a follow-up never does, and one conversation gets one link', async () => {
  const w = world(CLAIM_ON_ENV); const claims = fakeClaims(w)
  await send(w, {}, { claims })
  const conv = w.convs[0]
  await receivedBy(w, conv.id, 'agent', { from: 'jane.roe@examplerealty.com' })
  w.t += 10 * MIN
  w.followUp(conv.id, 'Saturday at 11 works for me.')
  const out = await queueOutsideNotification({ conversationId: conv.id, toSide: 'agent' }, { outside: w.outside, mail: w.mail, env: w.env, now: w.now, claims })
  assert.equal(out.queued, true)
  const later = w.mail.sent.filter(m => m.to[0] === 'jane.roe@examplerealty.com').at(-1)
  assert.ok(later.text.includes('Saturday at 11 works for me.'))
  assert.equal(later.subject, w.mail.sent[0].subject, 'the same subject, so the emails thread')
  assert.doesNotMatch(later.html + later.text, /Add your photos|free of charge|\/claim/)
  assert.ok(later.html.includes('>Reply to Sam</a>'))
  assert.equal(claims.rows.length, 1); assert.equal(claims.calls, 1)
})

test('refused before anything is saved or sent: feature off, bad card, bad or old proof, changed contact, empty, too long, no mail server', async () => {
  const cases = [
    ['off', (w, r) => [r, w.deps({ env: { ...w.env, OUTSIDE_MESSAGING_ENABLED: 'false' } })]],
    ['off', (w, r) => [r, w.deps({ env: { ...w.env, MESSAGING_REPLY_BY_EMAIL: 'false' } })]],
    ['sign_in', (w, r) => [{ ...r, userId: null }, w.deps()]],
    ['card', (w, r) => [{ ...r, card: { ...r.card, msg: 'f'.repeat(24) } }, w.deps()]],
    ['card', (w, r) => [{ ...r, card: { ...r.card, url: listingUrl(77) } }, w.deps()]],
    ['proof', (w, r) => [{ ...r, contact: { ...r.contact, ref: sealAddress('someone.else@examplerealty.com', w.env) } }, w.deps()]],
    // No sealed address at all: a plain one is never read, even the right one.
    ['proof', (w, r) => [{ ...r, contact: { ...r.contact, ref: '' } }, w.deps()]],
    ['proof', (w, r) => [{ ...r, userId: R2 }, w.deps()]],
    ['proof', (w, r) => { w.t += 31 * MIN; return [r, w.deps()] }],
    ['empty', (w, r) => [{ ...r, message: '   ' }, w.deps()]],
    ['too_long', (w, r) => [{ ...r, message: 'x'.repeat(1501) }, w.deps()]],
    ['no_mail_server', (w, r) => [r, w.deps({ resolveMx: async () => false })]],
    ['no_mail_server', (w, r) => [r, w.deps({ resolveMx: async () => { throw new Error('ENOTFOUND') } })]],
  ]
  for (const [reason, make] of cases) {
    const w = world()
    const [input, deps] = make(w, request(w))
    const out = await sendFirstContact(input, deps)
    assert.equal(out.ok, false); assert.equal(out.reason, reason, reason)
    assert.ok(out.message.length > 8)
    assert.equal(w.mail.sent.length, 0); assert.equal(w.outside.calls.length, 0); assert.equal(w.convs.length, 0)
  }
})

test('a sender needs a confirmed email address', async () => {
  const w = world()
  const out = await send(w, { userId: R3 })
  assert.equal(out.ok, false); assert.equal(out.reason, 'refused')
  assert.match(out.message, /^Confirm your email address/)
  assert.equal(w.mail.sent.length, 0)
})

// ---------------------------------------------------------------- limits
test('limit: one first message per renter per agent per listing', async () => {
  const w = world()
  assert.equal((await send(w)).ok, true)
  const again = await send(w)
  assert.equal(again.ok, false); assert.match(again.message, /already written to this agent about this home/); assert.match(again.message, /show up in your Inbox\./)
  assert.equal(w.mail.sent.length, 1)
  // Another renter may write about the same home; the same renter may write about another home.
  assert.equal((await send(w, { userId: R2 })).ok, true)
  assert.equal((await send(w, { n: 2 })).ok, true)
  assert.equal(w.mail.sent.length, 3)
})

test('limit: 5 emails per renter per New York day, and the count starts again the next day', async () => {
  const w = world()
  for (let i = 1; i <= 5; i++) assert.equal((await send(w, { n: i, contact: contactFor(`agent${i}.one@firm${i}.com`, 'Agent One') })).ok, true, 'send ' + i)
  const sixth = await send(w, { n: 6, contact: contactFor('agent6.one@firm6.com', 'Agent One') })
  assert.equal(sixth.ok, false); assert.match(sixth.message, /You have reached the limit for today/)
  assert.equal(w.mail.sent.length, 5)
  assert.equal((await send(w, { userId: R2, n: 6, contact: contactFor('agent6.one@firm6.com', 'Agent One') })).ok, true)   // another renter is not affected
  w.t = Date.parse('2026-12-15T04:30:00Z')     // 23:30 in New York, still the same day
  assert.equal((await send(w, { n: 7, contact: contactFor('agent7.one@firm7.com', 'Agent One') })).ok, false)
  w.t = Date.parse('2026-12-15T05:30:00Z')     // 00:30 in New York, the next day
  assert.equal((await send(w, { n: 7, contact: contactFor('agent7.one@firm7.com', 'Agent One') })).ok, true)
  // OUTSIDE_RENTER_DAILY can lower the number but never raise it past 5.
  assert.equal(outsideLimits({ OUTSIDE_RENTER_DAILY: '40' }).renterDaily, 5)
  assert.equal(outsideLimits({ OUTSIDE_RENTER_DAILY: '2' }).renterDaily, 2)
})

test('limit: the site-wide daily cap comes from OUTSIDE_DAILY_CAP (default 50) and is passed to the database', async () => {
  const w = world({ OUTSIDE_DAILY_CAP: '3' })
  for (let i = 1; i <= 3; i++) assert.equal((await send(w, { userId: i % 2 ? R1 : R2, n: i, contact: contactFor(`a${i}.b@firm${i}.com`, 'A B') })).ok, true)
  const fourth = await send(w, { userId: R2, n: 4, contact: contactFor('a4.b@firm4.com', 'A B') })
  assert.equal(fourth.ok, false); assert.match(fourth.message, /Cuna has reached the limit for today/)
  assert.equal(w.outside.calls[0].limits.siteDaily, 3)
  const d = world(); await send(d)
  assert.equal(d.outside.calls[0].limits.siteDaily, 50); assert.equal(d.outside.calls[0].limits.renterDaily, 5)
})

test('limit: one agent gets at most 3 first messages a week, across all renters', async () => {
  const w = world()
  w.profiles.set('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4', { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4', name: 'Fourth', email: 'f@renter.example', role: 'renter', confirmed: true })
  assert.equal((await send(w, { userId: R1, n: 1 })).ok, true)
  assert.equal((await send(w, { userId: R2, n: 1 })).ok, true)
  assert.equal((await send(w, { userId: R1, n: 2 })).ok, true)
  const fourth = await send(w, { userId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4', n: 3 })
  assert.equal(fourth.ok, false); assert.match(fourth.message, /several messages through Cuna this week/)
})

test('a send the provider refused: the conversation goes, it counts toward no limit, and the agent row is never deleted', async () => {
  const w = world({ OUTSIDE_RENTER_DAILY: '1' })
  w.mail.fail = true
  const out = await send(w)
  assert.equal(out.ok, false); assert.equal(out.reason, 'send_failed')
  assert.equal(w.convs.length, 0); assert.equal(w.messages.length, 0)
  assert.deepEqual(w.sends.map(s => [s.status, s.reason, s.conversation_id]), [['failed', 'refused', null]])
  assert.equal(w.agents.length, 1)            // kept: a stop link must always find its agent
  w.mail.fail = false
  assert.equal((await send(w)).ok, true)      // the renter can simply try again, even at a limit of 1 a day
  assert.equal(w.agents.length, 1)
})

test('no answer from the provider is not a "no": everything is kept, the renter is told the truth, and no second email can go', async () => {
  const w = world()
  w.mail.noAnswer = true
  const out = await send(w)
  assert.equal(out.ok, false); assert.equal(out.reason, 'unconfirmed')
  assert.match(out.message, /could not confirm that your message went out/)
  assert.equal(out.conversation_id, w.convs[0].id)
  assert.equal(w.convs.length, 1); assert.equal(w.messages.length, 1); assert.equal(w.agents.length, 1)
  assert.deepEqual(w.sends.map(s => [s.status, s.reason]), [['failed', 'unconfirmed']])
  // If the email did go out after all, its links must work: the stop link finds the agent...
  const url = new URL(outsideStopUrl(w.agents[0].id, w.env))
  const res = { headers: {}, setHeader() {}, end(b) { this.body = b } }
  await outsideStop({ method: 'POST', query: { oa: url.searchParams.get('oa'), t: url.searchParams.get('t') } }, res, { outside: w.outside, mail: w.mail, env: {LINK_SIGNING_SECRET: ENV.LINK_SIGNING_SECRET} })
  assert.equal(res.statusCode, 200); assert.match(res.body, /will not email this address again/)
  // ...and trying again cannot send the agent the same thing twice.
  const w2 = world()
  w2.mail.noAnswer = true
  await send(w2)
  w2.mail.noAnswer = false
  const again = await send(w2)
  assert.equal(again.ok, false); assert.match(again.message, /already written to this agent about this home/)
  assert.equal(w2.mail.sent.length, 0)
  // The reply address of that conversation still works.
  const reply = await receivedBy(w2, w2.convs[0].id, 'agent', { from: 'jane.roe@examplerealty.com' })
  assert.equal(reply.delivered, true)
})

test('an email that went out is "sent" even when its provider id could not be written down', async () => {
  const w = world()
  w.outside.failSetSend = 1                    // the first write fails, the second works
  const out = await send(w)
  assert.equal(out.ok, true); assert.equal(w.mail.sent.length, 1)
  assert.equal(w.sends[0].status, 'sent'); assert.equal(w.sends[0].provider_email_id, w.mail.sent[0].id)
  const w2 = world()
  w2.outside.failSetSend = 5                   // it never works
  const out2 = await send(w2)
  assert.equal(out2.ok, true)                  // never "it did not work" after the email left
  assert.equal(w2.convs.length, 1); assert.equal(w2.mail.sent.length, 1)
})

test('the card\'s labels are covered by its token: words swapped in after the server made the card are refused', async () => {
  const w = world()
  const swapped = await send(w, { tamper: { beds: 'ACTION REQUIRED', area: 'your account is suspended, reply now' } })
  assert.equal(swapped.ok, false); assert.equal(swapped.reason, 'card')
  assert.equal((await send(w, { tamper: { price: '$1/mo' } })).reason, 'card')
  assert.equal((await send(w, { tamper: { kind: 'sale' } })).reason, 'card')
  assert.equal(w.mail.sent.length, 0); assert.equal(w.convs.length, 0)
  // The site name is always worked out from the link, never taken from the request.
  const ok = await send(w, { tamper: { source: 'Your Bank' } })
  assert.equal(ok.ok, true)
  assert.equal(w.convs[0].listing_site, 'StreetEasy')
  assert.ok(!JSON.stringify(w.mail.sent[0]).includes('Your Bank'))
  assert.equal(w.mail.sent[0].subject, 'New lead: 2 bed in Astoria from Sam')
})

test('a card stops working after 7 days', async () => {
  const w = world()
  const made = { url: listingUrl(1), source: 'StreetEasy', price: '$3,900/mo', beds: '2 bed', area: 'Astoria', kind: 'rent' }
  const msg = cardToken(made, w.env, w.now() - 8 * DAY)
  const r = request(w)
  const old = await sendFirstContact({ ...r, card: { ...made, msg } }, w.deps())
  assert.equal(old.ok, false); assert.equal(old.reason, 'card')
  const fresh = await sendFirstContact({ ...r, card: { ...made, msg: cardToken(made, w.env, w.now() - 6 * DAY) } }, w.deps())
  assert.equal(fresh.ok, true)
})

test('the name of the page an address came from is worked out by the server, so a renter cannot plant a label other renters see', async () => {
  const w = world()
  const contact = contactFor()
  const r = request(w, { contact })
  // The proof does not need to cover source_site: whatever the request says is ignored.
  const out = await sendFirstContact({ ...r, contact: { ...r.contact, source_site: 'The Official NYC Agent Registry' } }, w.deps())
  assert.equal(out.ok, true)
  assert.equal(w.agents[0].source_site, 'examplerealty.com')
  assert.equal(w.outside.calls[0].contact.source_site, 'examplerealty.com')
  // A page link that is not http(s) is refused outright.
  const bad = { ...contact, source_url: 'javascript:alert(1)' }
  const r2 = request(w, { n: 2, contact: bad })
  assert.equal((await sendFirstContact(r2, w.deps())).ok, false)
})

test('outside Production, or with a test inbox set, mail goes only to the test inbox and is marked a dry run', async () => {
  const preview = world({ VERCEL_ENV: 'preview', INQUIRY_TEST_RECIPIENT: 'owner@example.test' })
  assert.equal((await send(preview)).ok, true)
  assert.deepEqual(preview.mail.sent[0].to, ['owner@example.test'])
  assert.equal(preview.convs[0].dry_run, true); assert.equal(preview.sends[0].dry_run, true)
  const none = world({ VERCEL_ENV: 'preview' })
  const out = await send(none)
  assert.equal(out.reason, 'no_recipient'); assert.equal(none.mail.sent.length, 0); assert.equal(none.convs.length, 0)
  // OUTSIDE_DRY_RUN_TO does the same in Production, for the owner's own test.
  const dry = world({ OUTSIDE_DRY_RUN_TO: 'owner@example.test' })
  assert.equal((await send(dry)).ok, true)
  assert.deepEqual(dry.mail.sent[0].to, ['owner@example.test']); assert.equal(dry.sends[0].dry_run, true)
  // A dry run's later emails stay in the test inbox too, and a bounce of one changes nothing.
  await receivedBy(dry, dry.convs[0].id, 'agent', { from: 'owner@example.test' })
  dry.t += 10 * MIN
  dry.followUp(dry.convs[0].id, 'Thanks!')
  await queueOutsideNotification({ conversationId: dry.convs[0].id, toSide: 'agent' }, dry.deps())
  assert.ok(dry.mail.sent.every(m => !JSON.stringify(m.to).includes('examplerealty')))
  const bounced = await handleInbound({ type: 'email.bounced', data: { email_id: dry.mail.sent[0].id, to: ['owner@example.test'] } }, { store: { profileIdByEmail: async () => null }, mail: dry.mail, fetchEmail: async () => null, env: dry.env, now: dry.now, outside: dry.outside })
  assert.equal(bounced.outside, true)
  assert.equal(dry.agents[0].status, 'confirmed'); assert.equal(dry.dnc.emails.size, 0); assert.equal(dry.state.paused_at, null)
})

// ---------------------------------------------------------------- do not contact
test('"Don\'t email me again": the link works with every flag off, is permanent, and is honored at once', async () => {
  const w = world()
  await send(w)
  const agent = w.agents[0]
  const url = new URL(outsideStopUrl(agent.id, w.env))
  const query = { oa: url.searchParams.get('oa'), t: url.searchParams.get('t') }
  assert.equal(url.pathname, '/api/messages')
  const OFF = { LINK_SIGNING_SECRET: ENV.LINK_SIGNING_SECRET }       // no feature flag of any kind
  const res = () => ({ headers: {}, setHeader(k, v) { this.headers[k] = v }, end(b) { this.body = b }, status(c) { this.statusCode = c; return this }, json(j) { this.body = j } })

  // Opening the link (a person, or a mail scanner) shows one button and changes nothing.
  const get = res()
  await outsideStop({ method: 'GET', query }, get, { outside: w.outside, mail: w.mail, env: OFF })
  assert.equal(get.statusCode, 200); assert.match(get.body, /Don&#39;t email me again/); assert.match(get.body, /method="POST"/)
  assert.equal(w.dnc.emails.size, 0)

  // The button, and a mail app's one-click POST, do it.
  const post = res()
  await outsideStop({ method: 'POST', query, body: 'List-Unsubscribe=One-Click' }, post, { outside: w.outside, mail: w.mail, env: OFF })
  assert.equal(post.statusCode, 200); assert.match(post.body, /will not email this address again/)
  assert.ok(w.dnc.emails.has('jane.roe@examplerealty.com')); assert.equal(agent.status, 'do_not_contact')

  // At once: nobody can write to that address again, about any home.
  const next = await send(w, { userId: R2, n: 9 })
  assert.equal(next.ok, false); assert.equal(next.message, 'This agent has asked not to be contacted through Cuna.')
  assert.equal(w.mail.sent.length, 1)

  // A signed link for an agent Cuna has no row for never says "Done".
  const ghost = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
  const gurl = new URL(outsideStopUrl(ghost, w.env))
  const none = res()
  await outsideStop({ method: 'POST', query: { oa: ghost, t: gurl.searchParams.get('t') } }, none, { outside: w.outside, mail: w.mail, env: OFF })
  assert.equal(none.statusCode, 404); assert.ok(!/will not email this address again/.test(none.body)); assert.match(none.body, /support@hellocuna\.com/)

  // A changed link does nothing.
  const bad = res()
  await outsideStop({ method: 'POST', query: { oa: query.oa, t: query.t.replace(/.$/, c => (c === '0' ? '1' : '0')) } }, bad, { outside: w.outside, mail: w.mail, env: OFF })
  assert.equal(bad.statusCode, 400)
  assert.equal(checkOutsideStop(agent.id, query.t, OFF), true); assert.equal(checkOutsideStop(R1, query.t, OFF), false)
})

test('the route answers the stop link before it looks at any flag', async () => {
  // process.env holds no messaging flag in the tests, so anything else on this route is a 404.
  assert.notEqual(process.env.MESSAGING_ENABLED, 'true')
  const res = () => ({ headers: {}, setHeader(k, v) { this.headers[k] = v }, end(b) { this.body = b; return this }, status(c) { this.statusCode = c; return this }, json(j) { this.body = j; return this } })
  const stop = res()
  await handler({ method: 'GET', query: { oa: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', t: 'nope' }, headers: {} }, stop)
  assert.equal(stop.statusCode, 400); assert.match(String(stop.body), /This link did not work/)
  const other = res()
  await handler({ method: 'POST', query: {}, headers: {}, body: { action: 'outside_send' } }, other)
  assert.equal(other.statusCode, 404)
})

test('do-not-contact covers a whole domain, and withdraws an email that was still waiting', async () => {
  const w = world()
  await send(w)
  const conv = w.convs[0].id
  await receivedBy(w, conv, 'agent', { from: 'jane.roe@examplerealty.com' })
  w.t += 10 * MIN
  w.followUp(conv, 'Great, see you then.')
  const q = await queueOutsideNotification({ conversationId: conv, toSide: 'agent' }, w.deps())
  assert.equal(q.queued, true); assert.equal(q.immediate, false)
  const waiting = w.sends.find(s => s.status === 'pending')
  assert.ok(waiting.provider_email_id)

  // An admin adds the domain; a non-admin cannot.
  const denied = await outsideAction('outside_admin_stop', { domain: 'examplerealty.com' }, R1, w.deps())
  assert.equal(denied.status, 403); assert.equal(w.dnc.domains.size, 0)
  const both = await outsideAction('outside_admin_stop', { domain: 'examplerealty.com', email: 'x@examplerealty.com' }, ADMIN, w.deps())
  assert.equal(both.status, 400)
  const done = await outsideAction('outside_admin_stop', { domain: '@ExampleRealty.com' }, ADMIN, w.deps({ env: {} }))   // works with the feature off
  assert.equal(done.status, 200); assert.equal(done.json.agents, 1)
  assert.deepEqual(w.mail.cancelled, [waiting.provider_email_id]); assert.equal(waiting.status, 'cancelled')

  // A colleague at the same firm, never written to before, is covered too.
  const other = await send(w, { userId: R2, n: 4, contact: contactFor('bob.poe@examplerealty.com', 'Bob Poe') })
  assert.equal(other.ok, false); assert.equal(other.message, 'This agent has asked not to be contacted through Cuna.')
  // And nothing more is queued for the agent who was already in a conversation.
  w.t += 10 * MIN
  w.messages.push({ id: 'm-x', conversation_id: conv, sender: 'renter', body: 'Hello?', via: 'app', held: false, created_at: new Date(w.t).toISOString() })
  const after = await queueOutsideNotification({ conversationId: conv, toSide: 'agent' }, w.deps())
  assert.equal(after.queued, false); assert.equal(after.reason, 'opted_out')
  const count = w.mail.sent.length
  const viaHelper = await stopAgent({ email: 'solo@other.com', reason: 'admin' }, { outside: w.outside, mail: w.mail })
  assert.deepEqual(viaHelper, { listed: true, agents: 0, cancelled: 0 }); assert.equal(w.mail.sent.length, count)
})

// ---------------------------------------------------------------- bounces, complaints, the pause
const outcome = (w, type, emailId, extra = {}) => handleInbound(
  { type, data: { email_id: emailId, to: ['whoever@example.com'], ...extra } },
  { store: { profileIdByEmail: async () => null, optOut: async () => {} }, mail: w.mail, fetchEmail: async () => null, env: w.env, now: w.now, outside: w.outside },
)

test('a bounced address is never emailed again; a temporary bounce changes nothing', async () => {
  const w = world()
  await send(w)
  const soft = await outcome(w, 'email.bounced', w.mail.sent[0].id, { bounce: { type: 'Transient' } })
  assert.notEqual(soft.outside, true); assert.equal(w.agents[0].status, 'found')
  const hard = await outcome(w, 'email.bounced', w.mail.sent[0].id, { bounce: { type: 'Permanent' } })
  assert.deepEqual(hard, { outside: true, outcome: 'bounced', paused: false })
  assert.equal(w.agents[0].status, 'bounced')
  const again = await send(w, { userId: R2, n: 2 })
  assert.equal(again.ok, false)
  assert.equal(w.mail.sent.length, 1)
  // The same event delivered twice is counted once.
  await outcome(w, 'email.bounced', w.mail.sent[0].id)
  assert.equal(w.sends.filter(s => s.outcome === 'bounced').length, 1)
  // A bounce of an email that was not to an outside agent falls through to stage 1.
  const stage1 = await outcome(w, 'email.bounced', 'em_unknown')
  assert.deepEqual(stage1, { ignored: 'unknown_address' })
})

test('a bounce or complaint that cannot be recorded is thrown, so the provider delivers it again; it is never answered with "ok"', async () => {
  const w = world()
  await send(w)
  const real = w.outside.recordOutcome
  w.outside.recordOutcome = async () => { throw new Error('database unreachable') }
  await assert.rejects(() => outcome(w, 'email.bounced', w.mail.sent[0].id), /database unreachable/)
  await assert.rejects(() => outcome(w, 'email.complained', w.mail.sent[0].id), /database unreachable/)
  assert.equal(w.agents[0].status, 'found')
  // Delivered again once the database is back: recorded.
  w.outside.recordOutcome = real
  assert.deepEqual(await outcome(w, 'email.bounced', w.mail.sent[0].id), { outside: true, outcome: 'bounced', paused: false })
  // The real store treats "57 is not applied" as "not an outside email", and nothing else.
  const src = readFileSync(fileURLToPath(new URL('../api/_outside-store.js', import.meta.url)), 'utf8')
  assert.match(src, /PGRST202/)
})

test('bounces and complaints for outside agents are still recorded after messaging or replies by email were switched off', async () => {
  for (const off of [{ MESSAGING_ENABLED: '' }, { MESSAGING_REPLY_BY_EMAIL: '' }, { OUTSIDE_MESSAGING_ENABLED: '' }]) {
    const w = world()
    await send(w)
    w.env = { ...w.env, ...off }
    const hard = await outcome(w, 'email.bounced', w.mail.sent[0].id)
    assert.deepEqual(hard, { outside: true, outcome: 'bounced', paused: false })
    assert.equal(w.agents[0].status, 'bounced')
  }
  // With replies by email off, nothing else on that route does anything.
  const w = world()
  w.env = { ...w.env, MESSAGING_REPLY_BY_EMAIL: '' }
  assert.deepEqual(await outcome(w, 'email.bounced', 'em_unknown'), { ignored: 'off' })
})

test('switched off means off: no email goes to an outside agent by any path, and an agent\'s answer is kept, not lost', async () => {
  const w = world()
  await send(w)
  const conv = w.convs[0].id
  w.t += 20 * MIN
  await receivedBy(w, conv, 'agent', { from: 'jane.roe@examplerealty.com' })
  w.t += 20 * MIN
  const before = w.mail.sent.length
  // Only the outside flag goes off; messaging and replies by email stay on.
  w.env = { ...w.env, OUTSIDE_MESSAGING_ENABLED: 'false' }
  // The renter answers by email: not taken, nothing goes to the agent.
  const fromRenter = await receivedBy(w, conv, 'renter', { from: 'sam@renter.example', text: 'Saturday works for me.' })
  assert.equal(fromRenter.rejected, 'off')
  assert.ok(!w.messages.some(m => m.body === 'Saturday works for me.'))
  assert.ok(!w.mail.sent.slice(before).some(m => m.to.includes('jane.roe@examplerealty.com')))
  // From the app: the queue itself says no.
  w.followUp(conv, 'Are you there?')
  const q = await queueOutsideNotification({ conversationId: conv, toSide: 'agent' }, { outside: w.outside, mail: w.mail, env: w.env, now: w.now })
  assert.deepEqual(q, { queued: false, reason: 'off' })
  const viaRoute = await outsideAction('outside_notify', { messageId: w.messages.at(-1).id }, R1, { outside: w.outside, mail: w.mail, env: w.env, now: w.now })
  assert.equal(viaRoute.status, 404)
  assert.ok(!w.mail.sent.slice(before).some(m => m.to.includes('jane.roe@examplerealty.com')))
  // The agent writes again: kept for the renter, and no email until it is back on.
  const sentNow = w.mail.sent.length
  const fromAgent = await receivedBy(w, conv, 'agent', { from: 'jane.roe@examplerealty.com', text: 'Sunday also works.' })
  assert.equal(fromAgent.delivered, true); assert.equal(fromAgent.queued, false)
  assert.ok(w.messages.some(m => m.body === 'Sunday also works.'))
  assert.equal(w.mail.sent.length, sentNow)
})

test('a follow-up that no email carries is reported, not passed off as sent', async () => {
  const w = world()
  await send(w)
  const conv = w.convs[0].id
  w.t += 20 * MIN
  await receivedBy(w, conv, 'agent', { from: 'jane.roe@examplerealty.com' })
  w.t += 20 * MIN
  const m1 = w.followUp(conv, 'Great. Saturday at 11?')
  w.mail.fail = true
  const failed = await outsideAction('outside_notify', { messageId: m1 }, R1, w.deps())
  assert.equal(failed.status, 200)
  assert.deepEqual([failed.json.queued, failed.json.delivered, failed.json.reason], [false, false, 'send_failed'])
  w.mail.fail = false
  // Asking again sends it; asking a third time finds nothing left and still says delivered.
  const retry = await outsideAction('outside_notify', { messageId: m1 }, R1, w.deps())
  assert.deepEqual([retry.json.queued, retry.json.delivered], [true, true])
  w.t += 10 * MIN
  const third = await outsideAction('outside_notify', { messageId: m1 }, R1, w.deps())
  assert.equal(third.json.delivered, true)
  // The browser waits for this answer before it calls the message sent.
  const lib = readFileSync(fileURLToPath(new URL('../src/lib/outside.js', import.meta.url)), 'utf8')
  const fn = lib.slice(lib.indexOf('export async function sendOutsideMessage'), lib.indexOf('export async function retryOutsideEmail'))
  assert.match(fn, /await post\('\/api\/messages', \{ action: 'outside_notify'/); assert.match(fn, /notEmailed: !emailed/)
})

test('limit: 5 emails to outside agents per renter per day counts later emails too, not only first ones', async () => {
  const w = world()
  for (let i = 1; i <= 4; i++) assert.equal((await send(w, { n: i, contact: contactFor(`agent${i}.one@firm${i}.com`, 'Agent One') })).ok, true)
  const conv = w.convs[0].id
  w.t += 20 * MIN
  await receivedBy(w, conv, 'agent', { from: 'agent1.one@firm1.com' })
  w.t += 20 * MIN
  w.followUp(conv, 'Great, thank you.')
  const q = await queueOutsideNotification({ conversationId: conv, toSide: 'agent' }, w.deps())
  assert.equal(q.queued, true)                 // the fifth email of the day
  const fifth = w.sends.find(s => s.kind === 'followup' && s.to_side === 'agent')
  // A sixth email is refused, whether it would start a conversation...
  const sixth = await send(w, { n: 5, contact: contactFor('agent5.one@firm5.com', 'Agent One') })
  assert.equal(sixth.ok, false); assert.match(sixth.message, /You have reached the limit for today/)
  // ...or continue one. (A message that joins the email still waiting adds no email, so it is fine.)
  assert.ok(w.followUp(conv, 'One more thing.'))
  fifth.status = 'sent'
  assert.throws(() => w.followUp(conv, 'And another.'), /You have reached the limit for today/)
  assert.equal(w.mail.sent.filter(m => !m.to.includes('sam@renter.example')).length, 5)
  // The next New York day it starts again.
  w.t = Date.parse('2026-12-15T05:30:00Z')
  assert.ok(w.followUp(conv, 'Good morning.'))
})

test('a spam complaint puts the address on the do-not-contact list; three complaints pause everything', async () => {
  const w = world({ OUTSIDE_DAILY_CAP: '500' })
  const renters = [R1, R2]
  for (let i = 1; i <= 3; i++) assert.equal((await send(w, { userId: renters[i % 2], n: i, contact: contactFor(`c${i}.d@firm${i}.com`, 'C D') })).ok, true)
  const first = await outcome(w, 'email.complained', w.mail.sent[0].id)
  assert.deepEqual(first, { outside: true, outcome: 'complained', paused: false })
  assert.ok(w.dnc.emails.has('c1.d@firm1.com')); assert.equal(w.agents[0].status, 'do_not_contact')
  await outcome(w, 'email.complained', w.mail.sent[1].id)
  assert.equal(w.state.paused_at, null)
  const third = await outcome(w, 'email.complained', w.mail.sent[2].id)
  assert.equal(third.paused, true); assert.equal(w.state.paused_reason, 'complaints')

  // Paused: no first message, and no follow-up email to an agent, until an admin clears it.
  const blocked = await send(w, { n: 8, contact: contactFor('e.f@firm8.com', 'E F') })
  assert.equal(blocked.ok, false); assert.match(blocked.message, /paused right now/)
  assert.equal(w.mail.sent.length, 3)
  w.state.paused_at = null; w.state.resumed_at = new Date(w.t).toISOString()        // admin_outside_resume()
  assert.equal((await send(w, { n: 8, contact: contactFor('e.f@firm8.com', 'E F') })).ok, true)
})

test('the pause: more than 4% bounces over the last 100 sends, once 20 have gone out', async () => {
  const w = world({ OUTSIDE_DAILY_CAP: '500' })
  for (let i = 1; i <= 25; i++) {
    const uid = `bbbbbbbb-bbbb-4bbb-8bbb-${hex(i)}`
    w.profiles.set(uid, { id: uid, name: 'R ' + i, email: `r${i}@renter.example`, role: 'renter', confirmed: true })
    assert.equal((await send(w, { userId: uid, n: i, contact: contactFor(`g${i}.h@firm${i}.com`, 'G H') })).ok, true)
  }
  const first = await outcome(w, 'email.bounced', w.mail.sent[0].id)       // 1 of 25 = 4%: not above
  assert.equal(first.paused, false)
  const second = await outcome(w, 'email.bounced', w.mail.sent[1].id)      // 2 of 25 = 8%
  assert.equal(second.paused, true); assert.equal(w.state.paused_reason, 'bounces')
  // While paused, a follow-up to an agent who already answered is not emailed either.
  const conv = w.convs[5].id
  w.state.paused_at = null
  await receivedBy(w, conv, 'agent', { from: 'g6.h@firm6.com' })
  w.state.paused_at = new Date(w.t).toISOString()
  w.t += 10 * MIN
  w.followUp(conv, 'Thanks')
  const q = await queueOutsideNotification({ conversationId: conv, toSide: 'agent' }, w.deps())
  // Nothing is emailed, and the answer says it was the pause (the daily job keeps a held lead through one).
  assert.equal(q.queued, false); assert.equal(q.reason, 'paused')
  assert.equal(w.mail.sent.filter(m => m.to.includes('g6.h@firm6.com')).length, 1, 'only the first email ever went to that agent')
})

test('auto-pause maths: the rates, the 20-send floor, the 3-complaint rule and the settings', () => {
  const L = outsideLimits({})
  assert.equal(pauseDecision({ sends: 100, bounces: 4, complaints: 0 }, L), null)          // exactly 4% is not above 4%
  assert.equal(pauseDecision({ sends: 100, bounces: 5, complaints: 0 }, L), 'bounces')
  assert.equal(pauseDecision({ sends: 19, bounces: 19, complaints: 0 }, L), null)          // under 20 sends, a rate cannot trip
  assert.equal(pauseDecision({ sends: 20, bounces: 1, complaints: 0 }, L), 'bounces')      // 5%
  assert.equal(pauseDecision({ sends: 50, bounces: 2, complaints: 0 }, L), null)           // 4%
  assert.equal(pauseDecision({ sends: 100, bounces: 0, complaints: 1 }, L), 'complaints')  // 1% is above 0.08%
  assert.equal(pauseDecision({ sends: 20, bounces: 0, complaints: 1 }, L), 'complaints')
  assert.equal(pauseDecision({ sends: 19, bounces: 0, complaints: 1 }, L), null)
  assert.equal(pauseDecision({ sends: 19, bounces: 0, complaints: 2 }, L), null)
  assert.equal(pauseDecision({ sends: 3, bounces: 0, complaints: 3 }, L), 'complaints')    // 3 complaints trip at any count
  assert.equal(pauseDecision({ sends: 0, bounces: 0, complaints: 0 }, L), null)
  assert.equal(pauseDecision({ sends: 5000, bounces: 5, complaints: 0 }, L), 'bounces')    // the window is 100 at most
  const loose = outsideLimits({ OUTSIDE_PAUSE_BOUNCE_RATE: '0.10', OUTSIDE_PAUSE_COMPLAINT_RATE: '0.02' })
  assert.equal(pauseDecision({ sends: 100, bounces: 10, complaints: 0 }, loose), null)
  assert.equal(pauseDecision({ sends: 100, bounces: 11, complaints: 0 }, loose), 'bounces')
  assert.equal(pauseDecision({ sends: 100, bounces: 0, complaints: 2 }, loose), null)
  assert.equal(pauseDecision({ sends: 100, bounces: 0, complaints: 3 }, loose), 'complaints')
})

// ---------------------------------------------------------------- replies
test('an agent\'s reply confirms the address, lands in the conversation, and the renter is emailed without seeing the address', async () => {
  const w = world()
  await send(w)
  const conv = w.convs[0]
  assert.throws(() => w.followUp(conv.id, 'Hello again'), /write again once the agent replies/)   // no second message before an answer
  w.t += 30 * MIN
  const out = await receivedBy(w, conv.id, 'agent', { from: 'Jane Roe <Jane.Roe@ExampleRealty.com>', text: 'Yes, it is available.\n\nOn Mon, Sam Renter via Cuna wrote:\n> Hi, is this still available?' })
  assert.equal(out.delivered, true); assert.equal(out.confirmed, true); assert.equal(out.held, false)
  assert.equal(w.agents[0].status, 'confirmed'); assert.ok(w.convs[0].agent_confirmed_at)
  const saved = w.messages.at(-1)
  assert.equal(saved.sender, 'agent'); assert.equal(saved.body, 'Yes, it is available.'); assert.equal(saved.via, 'email')
  const m = w.mail.sent.at(-1)
  assert.deepEqual(m.to, ['sam@renter.example'])
  assert.equal(m.from, 'Jane Roe via Cuna <messages@leads.hellocuna.com>')
  assert.equal(m.subject, 'Jane Roe replied about 2 bed at Astoria')
  assert.deepEqual(parseOutsideReplyAddress(m.reply_to, w.env), { conversationId: conv.id, side: 'renter' })
  assert.ok(m.html.includes('Yes, it is available.')); assert.ok(m.html.includes(`https://hellocuna.com/inbox/${conv.id}`))
  assert.ok(m.text.includes('Never send money'))
  assert.ok(!JSON.stringify(m).toLowerCase().includes('examplerealty'))       // the agent's address is not passed on
  assert.ok(m.headers['List-Unsubscribe'])
  // Now the renter may write again, and a confirmed address has no weekly limit.
  w.t += 5 * MIN
  assert.ok(w.followUp(conv.id, 'Great. Saturday at 11?'))
})

test('a follow-up is batched like every Cuna message: one scheduled email, threaded under the first', async () => {
  const w = world()
  await send(w)
  const conv = w.convs[0].id
  w.t += 30 * MIN
  await receivedBy(w, conv, 'agent', { from: 'jane.roe@examplerealty.com' })
  w.t += 5 * MIN
  const m1 = w.followUp(conv, 'Great. Saturday at 11?')
  const first = await outsideAction('outside_notify', { messageId: m1 }, R1, w.deps())
  assert.equal(first.status, 200); assert.equal(first.json.queued, true)
  w.t += 30000
  const m2 = w.followUp(conv, 'I can also do Sunday.')
  await outsideAction('outside_notify', { messageId: m2 }, R1, w.deps())
  const toAgent = w.mail.sent.filter(m => m.to[0] === 'jane.roe@examplerealty.com')
  assert.equal(toAgent.length, 3)                       // the first email, a scheduled one, and its replacement
  assert.deepEqual(w.mail.cancelled, [toAgent[1].id])   // the earlier scheduled email was withdrawn
  const last = toAgent[2]
  assert.ok(last.scheduled_at)                          // two quiet minutes, as in stage 1
  assert.equal(Date.parse(last.scheduled_at), w.t + 2 * MIN)
  assert.ok(last.html.includes('Great. Saturday at 11?')); assert.ok(last.html.includes('I can also do Sunday.'))
  assert.equal(last.subject, toAgent[0].subject)        // same subject, so it threads
  assert.equal(last.headers['In-Reply-To'], toAgent[0].headers['Message-ID'])
  assert.ok(last.headers['List-Unsubscribe-Post']); assert.ok(last.html.includes('Don&#39;t email me again'))
  assert.ok(!JSON.stringify(last).includes('sam@renter.example'))
  // Someone else cannot queue an email for a conversation that is not theirs.
  assert.equal((await outsideAction('outside_notify', { messageId: m2 }, R2, w.deps())).status, 404)
  assert.equal((await outsideAction('outside_read', { conversationId: conv }, R2, w.deps())).status, 404)
  assert.equal((await outsideAction('outside_send', {}, R1, w.deps({ env: {} }))).status, 404)     // feature off
})

test('asking again for a follow-up whose email is already waiting costs the email provider nothing, and a loop stops at the hourly limit', async () => {
  const w = world()
  await send(w)
  const conv = w.convs[0].id
  w.t += 30 * MIN
  await receivedBy(w, conv, 'agent', { from: 'jane.roe@examplerealty.com' })
  w.t += 5 * MIN
  const m1 = w.followUp(conv, 'Great. Saturday at 11?')
  const first = await outsideAction('outside_notify', { messageId: m1 }, R1, w.deps())
  assert.deepEqual([first.json.queued, first.json.delivered], [true, true])
  const sent = w.mail.sent.length
  const rows = w.sends.length
  // The same call, fifty more times: the renter is still told it is on its
  // way, and nothing is sent, withdrawn or written.
  for (let i = 0; i < 50; i++) {
    const again = await outsideAction('outside_notify', { messageId: m1 }, R1, w.deps())
    assert.deepEqual([again.status, again.json.queued, again.json.delivered, again.json.reason], [200, true, true, null])
  }
  assert.equal(w.mail.sent.length, sent)
  assert.deepEqual(w.mail.cancelled, [])
  assert.equal(w.sends.length, rows)

  // Withdraw and queue again, over and over: it ends at the hourly limit, and
  // the renter is told plainly that no email is going out.
  const real = console.error
  console.error = () => {}
  let last
  try {
    for (let i = 0; i < 200; i++) {
      await outsideAction('outside_closed', { conversationId: conv }, R1, w.deps())
      last = await outsideAction('outside_notify', { messageId: m1 }, R1, w.deps())
    }
  } finally { console.error = real }
  assert.deepEqual([last.json.queued, last.json.delivered, last.json.reason], [false, false, 'too_many'])
  // Every email queued for the agent this hour counts, the first one included.
  assert.equal(w.sends.filter(x => x.to_side === 'agent').length, QUEUE_CHANGES_PER_HOUR)
  assert.equal(w.mail.sent.filter(m => m.to[0] === 'jane.roe@examplerealty.com').length, QUEUE_CHANGES_PER_HOUR)
})

test('an out-of-office or other automatic reply is not a message and confirms nothing', async () => {
  const w = world()
  await send(w)
  for (const headers of [{ 'Auto-Submitted': 'auto-replied' }, { Precedence: 'auto_reply' }, { 'X-Autoreply': 'yes' }]) {
    const out = await receivedBy(w, w.convs[0].id, 'agent', { from: 'jane.roe@examplerealty.com', text: 'I am out of the office until Monday.', headers })
    assert.deepEqual(out, { ignored: 'automatic' })
  }
  assert.equal(w.agents[0].status, 'found'); assert.equal(w.messages.length, 1); assert.equal(w.mail.sent.length, 1)
})

test('a reply from another address: a colleague at the same firm is delivered, anyone else is kept back, and neither confirms', async () => {
  const w = world()
  await send(w)
  const conv = w.convs[0].id
  w.t += 20 * MIN
  const stranger = await receivedBy(w, conv, 'agent', { from: 'someone@elsewhere.com', text: 'Call me about this.' })
  assert.equal(stranger.held, true); assert.equal(stranger.queued, false)
  assert.equal(w.messages.at(-1).held, true)
  assert.equal(w.mail.sent.length, 1)                            // the renter is not emailed about a held reply
  const colleague = await receivedBy(w, conv, 'agent', { from: 'team@examplerealty.com', text: 'Jane is away, I can show it.' })
  assert.equal(colleague.held, false); assert.equal(colleague.confirmed, false)
  assert.equal(w.agents[0].status, 'found')
  assert.equal(w.mail.sent.length, 2)

  // A shared free-mail domain is not "the same firm".
  const g = world()
  await send(g, { contact: contactFor('jane.roe.homes@gmail.com') })
  const other = await receivedBy(g, g.convs[0].id, 'agent', { from: 'somebody.else@gmail.com' })
  assert.equal(other.held, true)
})

test('replies: attachments are dropped, a blocked conversation takes nothing, a changed address is dropped without a note', async () => {
  const w = world()
  await send(w)
  const conv = w.convs[0].id
  const withFile = await receivedBy(w, conv, 'agent', { from: 'jane.roe@examplerealty.com', text: 'Floor plan attached.', attachments: [{ filename: 'plan.pdf' }] })
  assert.equal(withFile.attachment, true)
  assert.match(w.messages.at(-1).body, /^Floor plan attached\.\n\n/)
  assert.ok(!JSON.stringify(w.messages).includes('plan.pdf'))
  // An outside agent's signature and its logo do not reach the renter's thread.
  const signed = await receivedBy(w, conv, 'agent', {
    from: 'jane.roe@examplerealty.com', emailId: 'em_signed',
    text: 'Sunday at 1 also works.\n\nBest,\nJane Roe\n[image001.png]\nCell: (212) 555-0100\nEmail: jane.roe@examplerealty.com<mailto:jane.roe@examplerealty.com>',
    attachments: [{ filename: 'image001.png', content_type: 'image/png', size: 5200 }],
  })
  assert.equal(signed.attachment, false)
  assert.equal(w.messages.at(-1).body, 'Sunday at 1 also works.')

  w.convs[0].renter_blocked_at = new Date(w.t).toISOString()
  const count = w.mail.sent.length; const msgs = w.messages.length
  assert.deepEqual(await receivedBy(w, conv, 'agent', { from: 'jane.roe@examplerealty.com' }), { ignored: 'blocked' })
  assert.equal(w.messages.length, msgs); assert.equal(w.mail.sent.length, count)       // and no note goes to the agent

  const forged = outsideReplyAddress(conv, 'agent', w.env).replace(/\.a\./, '.r.')
  const out = await handleInbound({ type: 'email.received', data: { email_id: 'in_forged_1', from: 'jane.roe@examplerealty.com', to: [forged] } },
    { store: {}, mail: w.mail, fetchEmail: async () => ({ text: 'x', headers: {} }), env: w.env, now: w.now, outside: w.outside })
  assert.deepEqual(out, { rejected: 'token', noted: false })
  assert.equal(w.mail.sent.length, count)
})

test('the renter can answer by email from their own address only', async () => {
  const w = world()
  await send(w)
  const conv = w.convs[0].id
  w.t += 20 * MIN
  await receivedBy(w, conv, 'agent', { from: 'jane.roe@examplerealty.com' })
  w.t += 20 * MIN
  const wrong = await receivedBy(w, conv, 'renter', { from: 'jane.roe@examplerealty.com', text: 'pretending' })
  assert.equal(wrong.rejected, 'sender')
  assert.ok(!w.messages.some(m => m.body === 'pretending'))
  // The "your reply was not added" note is held to one a day per reply
  // address: each one is handed over with the same key (the conversation,
  // the side, the day), whoever the From line names, so the email provider
  // sends it once. Without the key, whoever holds this address could have
  // note after note sent to an address of their choosing.
  const before = w.mail.keys.length
  const again = await receivedBy(w, conv, 'renter', { from: 'victim@elsewhere.example', text: 'pretending again' })
  assert.deepEqual([again.rejected, again.noted], ['sender', true])
  const today = `reply-note/outside/${conv}/renter/2026-12-14`
  assert.equal(w.mail.keys[before], today)
  assert.deepEqual(w.mail.keys.filter(k => k && k.startsWith('reply-note/')), [today, today])
  w.t += DAY
  await receivedBy(w, conv, 'renter', { from: 'victim@elsewhere.example', text: 'the next day' })
  assert.equal(w.mail.keys.at(-1), `reply-note/outside/${conv}/renter/2026-12-15`)
  w.t -= DAY
  // An ordinary email to the agent or the renter carries no such key.
  assert.ok(w.mail.keys.slice(0, before - 1).every(k => k === null))
  const ok = await receivedBy(w, conv, 'renter', { from: 'sam@renter.example', text: 'Saturday works for me.' })
  assert.equal(ok.delivered, true)
  assert.equal(w.messages.at(-1).sender, 'renter')
  const toAgent = w.mail.sent.at(-1)
  assert.deepEqual(toAgent.to, ['jane.roe@examplerealty.com']); assert.ok(toAgent.html.includes('Saturday works for me.'))
  assert.ok(!JSON.stringify(toAgent).includes('sam@renter.example'))
})

test('the reply email to the renter escapes what the agent wrote', () => {
  const mail = renderOutsideReplyEmail({
    agentName: 'Jane <Roe>', messages: [{ body: '<a href="https://evil.example">click</a>', created_at: new Date(START).toISOString() }],
    listing: { url: listingUrl(1), site: 'StreetEasy', beds: '2 bed', area: 'Astoria' }, threadUrl: 'https://hellocuna.com/inbox/x', unsubscribe: 'https://hellocuna.com/api/messages?u=1&t=2',
  })
  assert.ok(!mail.html.includes('<a href="https://evil.example">')); assert.ok(mail.html.includes('&lt;a href='))
  assert.ok(!/[<>]/.test(mail.subject))
  assert.ok(!mail.html.includes('—')); assert.ok(mail.html.includes(COMPANY_FOOTER))
})

// ---------------------------------------------------------------- what is kept, and how many routes
test('nothing from the other site is stored beyond the link and short labels: no description, no photo', async () => {
  const w = world()
  const extra = { description: 'Sun-drenched two bedroom with exposed brick...', photo: 'https://photos.zillowstatic.com/x.jpg', image: 'https://x/y.jpg', title: 'Stunning 2BR', address: '12 Example Street #3A' }
  assert.deepEqual(Object.keys(cleanCard({ url: listingUrl(1), ...extra })).sort(), ['area', 'beds', 'kind', 'msg', 'price', 'source', 'url'])
  assert.equal(cleanCard({ url: 'ftp://x/y' }), null)
  assert.equal(cleanCard({ url: listingUrl(1), beds: 'x'.repeat(500) }).beds.length, 30)
  await send(w, { card: extra })
  const kept = JSON.stringify([w.convs, w.agents, w.sends, w.outside.calls.map(c => c.card)])
  for (const v of Object.values(extra)) assert.ok(!kept.includes(v), v)
  assert.deepEqual(Object.keys(w.outside.calls[0].contact).sort(), ['brokerage', 'email', 'name', 'source_site', 'source_url'])
  // The server-side store writes these columns and no others for a first contact.
  const src = readFileSync(fileURLToPath(new URL('../api/_outside-store.js', import.meta.url)), 'utf8')
  const args = [...src.slice(src.indexOf("rpc('outside_begin_send'"), src.indexOf('abortSend(')).matchAll(/\bp_[a-z_]+/g)].map(m => m[0])
  assert.deepEqual(args.sort(), ['p_agent_weekly', 'p_area', 'p_beds', 'p_body', 'p_brokerage', 'p_dry_run', 'p_email', 'p_listing_key', 'p_listing_site', 'p_listing_url', 'p_name', 'p_renter', 'p_renter_daily', 'p_site_daily', 'p_source_site', 'p_source_url'])
  for (const file of ['_outside.js', '_outside-store.js', '_chat-contact.js']) {
    const text = readFileSync(fileURLToPath(new URL('../api/' + file, import.meta.url)), 'utf8')
    assert.ok(!/web_fetch|\bfetch\(/.test(text), file + ' must not fetch pages')
  }
})

test('Vercel Hobby: api/ still holds exactly 12 route files, and no secret has a VITE_ name', () => {
  const dir = fileURLToPath(new URL('../api/', import.meta.url))
  const routes = readdirSync(dir).filter(f => f.endsWith('.js') && !f.startsWith('_'))
  assert.equal(routes.length, 12, routes.join(', '))
  for (const f of ['_outside.js', '_outside-store.js', '_chat-contact.js']) assert.ok(readdirSync(dir).includes(f))
  const client = ['../src/lib/outside.js', '../src/components/chat/AgentContact.jsx', '../src/components/OutsideThread.jsx', '../src/components/admin/AdminOutside.jsx']
    .map(p => readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8')).join('\n')
  assert.deepEqual([...new Set(client.match(/VITE_[A-Z_]+/g))], ['VITE_OUTSIDE_MESSAGING_ENABLED'])
  assert.ok(!/SECRET|SERVICE_ROLE|API_KEY/.test(client))
  assert.ok(!client.includes('—')); assert.ok(!/Cuna's assistant/.test(client))
})

// ---------------------------------------------------------------- LEAD_EMAIL_V2 (the second design)
// The new subject starts with LEAD_EMAIL_V2_SINCE (a conversation keeps the
// subject it began with); here it began long before every test's clock.
const LEAD_V2 = { LEAD_EMAIL_V2: 'true', LEAD_EMAIL_V2_SINCE: '2026-01-01T00:00:00Z' }
// The world, with the two reads the new design may make: the page the
// agent's address was read on, and the renter's own move-in switch.
function worldV2(envOver = {}, row = { show_move_in: true, move_in_date: '2027-02-01' }) {
  const w = world(envOver)
  w.extraReads = []
  w.outside.agentSourceUrl = async (aid) => { w.extraReads.push('agent source'); return w.agents.find(a => a.id === aid)?.source_url || '' }
  w.outside.renterMoveIn = async (rid) => { w.extraReads.push('renter_profiles ' + rid); return row }
  return w
}

test('LEAD_EMAIL_V2 unset: the first email and a later one are exactly the old ones, and nothing more is read', async () => {
  for (const over of [{}, { LEAD_EMAIL_V2: 'false' }, { LEAD_EMAIL_SHARE: 'true' }, { ...CLAIM_ON_ENV }]) {
    const base = world(over)
    const w = worldV2(over)
    const claims = over.OUTSIDE_CLAIM_ENABLED ? [fakeClaims(base), fakeClaims(w)] : [undefined, undefined]
    await send(base, {}, { claims: claims[0] })
    await send(w, {}, { claims: claims[1] })
    await receivedBy(base, base.convs[0].id, 'agent', { from: 'jane.roe@examplerealty.com' })
    await receivedBy(w, w.convs[0].id, 'agent', { from: 'jane.roe@examplerealty.com' })
    base.t += 10 * MIN; w.t += 10 * MIN
    base.followUp(base.convs[0].id, 'Saturday at 11 works for me.')
    w.followUp(w.convs[0].id, 'Saturday at 11 works for me.')
    await queueOutsideNotification({ conversationId: base.convs[0].id, toSide: 'agent' }, base.deps())
    await queueOutsideNotification({ conversationId: w.convs[0].id, toSide: 'agent' }, w.deps())
    const agentMail = (x) => x.mail.sent.filter(m => /^New lead/.test(m.subject))
    assert.equal(agentMail(w).length, 2, JSON.stringify(over))
    // The claim link is signed per conversation; everything else is the same text.
    const same = (s) => s.replace(/claim#t=\S+?(?=["\s])/g, 'claim#t=X')
    agentMail(w).forEach((m, i) => {
      assert.equal(m.subject, 'New lead: 2 bed in Astoria from Sam')
      assert.equal(same(m.html), same(agentMail(base)[i].html))
      assert.equal(same(m.text), same(agentMail(base)[i].text))
      assert.ok(!m.html.includes('<html') && m.html.includes('New lead through Cuna'))
    })
    assert.deepEqual(w.extraReads, [], 'no extra read with the flag off')
  }
})

test('LEAD_EMAIL_V2 on: the first email in the new design; the address, the From, the Reply-To and every header are as before', async () => {
  const off = world()
  await send(off)
  const w = worldV2(LEAD_V2)
  const out = await send(w)
  assert.equal(out.ok, true)
  assert.equal(w.mail.sent.length, 1)
  const m = w.mail.sent[0]; const base = off.mail.sent[0]
  const conv = w.convs[0]; const agent = w.agents[0]
  for (const k of ['to', 'from', 'reply_to', 'headers']) assert.deepEqual(m[k], base[k], k)
  assert.equal(m.headers['List-Unsubscribe'], `<${outsideStopUrl(agent.id, w.env)}>`)
  assert.equal(m.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click')
  assert.equal(m.subject, 'New lead from Cuna: 2 bed in Astoria')
  // The whole email, word for word. The claim feature is off here, so the
  // button opens the page for agents.
  assert.equal(m.text, [
    'Sam is interested in your 2 bed listing in Astoria',
    'Seen on StreetEasy.',
    `The listing on StreetEasy: ${listingUrl(1)}`,
    '',
    'Hi, is this still available? I could see it on Saturday.',
    '',
    // The text part has no button above this line, so it does not start with "Or".
    'Just hit reply. Your answer goes straight to them. It reaches Sam through Cuna, without attachments.',
    '',
    'This renter found you through Cuna. Post your listings free and get leads like this.',
    'Post your Cuna free: https://hellocuna.com/for-brokers',
    '',
    'You got this because your email address is published on examplerealty.com for inquiries about this home, and Sam asked Cuna to pass their message on.',
    "Cuna, an AI home-finder for New York City, passed this on for Sam at no cost to either of you. Cuna is not Sam's agent or broker.",
    `Don't email me again: ${outsideStopUrl(agent.id, w.env)}`,
    COMPANY_FOOTER,
  ].join('\n'))
  assert.ok(m.html.startsWith('<html lang="en">') && !m.html.includes('<img') && !m.html.includes('!'))
  assert.equal(m.html.split('class="btn-primary"').length - 1, 1)
  // The button is a new email to the agent's own relay address.
  assert.ok(m.html.includes(`<a href="mailto:${outsideReplyAddress(conv.id, 'agent', w.env)}?subject=Re%3A%20New%20lead%20from%20Cuna%3A%202%20bed%20in%20Astoria"`))
  // The renter's address is nowhere, and neither is the agent's own.
  assert.ok(!(m.html + m.text).includes('sam@renter.example') && !(m.html + m.text).includes('jane.roe@examplerealty.com'))
  // Sharing is its own switch.
  assert.deepEqual(w.extraReads, ['agent source'])
  assert.ok(!m.text.includes('move-in'))
})

test('LEAD_EMAIL_V2 on: "Post your Cuna free" is the claim link when there is one, and a home for sale has a buyer', async () => {
  const w = worldV2({ ...LEAD_V2, ...CLAIM_ON_ENV })
  const claims = fakeClaims(w)
  await send(w, { card: { kind: 'sale', price: '$850,000' } }, { claims })
  const m = w.mail.sent[0]
  const link = /Post your Cuna free: (\S+)/.exec(m.text)[1]
  assert.match(link, /^https:\/\/hellocuna\.com\/claim#t=c1\.[0-9a-f]{32}\.[0-9a-f]{32}\.[0-9a-z]+\.[0-9a-f]{32}$/)
  assert.deepEqual(readClaimToken(link.split('#t=')[1], w.env, w.now()), { ok: true, agentId: w.agents[0].id, conversationId: w.convs[0].id })
  assert.equal(claims.rows.length, 1)
  assert.ok(m.html.includes(`<a href="${link}"`) && m.html.includes('>Post your Cuna free</a>'))
  assert.ok(m.text.includes('This buyer found you through Cuna. Post your listings free and get leads like this.'))
  assert.doesNotMatch(m.html + m.text, /renter|Add your photos|Want more leads like this/)
  assert.doesNotMatch(m.html + m.text, /\$\s?\d/, 'no dollar amount')
  // Script 69 not applied, or the database said no: the page for agents.
  for (const broken of [{ applied: false }, { broken: true }]) {
    const x = worldV2({ ...LEAD_V2, ...CLAIM_ON_ENV })
    await send(x, {}, { claims: fakeClaims(x, broken) })
    assert.ok(x.mail.sent[0].text.includes('Post your Cuna free: https://hellocuna.com/for-brokers'), JSON.stringify(broken))
  }
})

test('LEAD_EMAIL_V2 on: a later email keeps the subject and the thread, and carries the stop link and the why line again', async () => {
  const w = worldV2(LEAD_V2)
  await send(w)
  const conv = w.convs[0]; const agent = w.agents[0]
  w.t += 30 * MIN
  await receivedBy(w, conv.id, 'agent', { from: 'jane.roe@examplerealty.com' })
  w.t += 10 * MIN
  w.followUp(conv.id, 'Saturday at 11 works for me.')
  const out = await queueOutsideNotification({ conversationId: conv.id, toSide: 'agent' }, w.deps())
  assert.equal(out.queued, true)
  const [first, later] = w.mail.sent.filter(m => /^New lead/.test(m.subject))
  assert.equal(later.subject, first.subject)
  assert.equal(later.headers['In-Reply-To'], first.headers['Message-ID'])
  assert.equal(later.headers['List-Unsubscribe'], `<${outsideStopUrl(agent.id, w.env)}>`)
  assert.ok(later.text.startsWith('Sam is interested in your 2 bed listing in Astoria\nSeen on StreetEasy.\n'))
  assert.ok(later.text.includes('\nSaturday at 11 works for me.\n'))
  // The conversation does not say rent or sale, so the name stands in. No
  // new claim link is made for a later email.
  assert.ok(later.text.includes('Sam found you through Cuna. Post your listings free and get leads like this.\nPost your Cuna free: https://hellocuna.com/for-brokers\n'))
  assert.ok(later.text.includes('You got this because your email address is published on examplerealty.com'))
  assert.ok(later.text.includes(`Don't email me again: ${outsideStopUrl(agent.id, w.env)}`) && later.text.includes(COMPANY_FOOTER))
  assert.ok(!(later.html + later.text).includes('sam@renter.example'))
  // The email to the renter (the agent answered) is the old one, untouched.
  const off = world()
  await send(off)
  off.t += 30 * MIN
  await receivedBy(off, off.convs[0].id, 'agent', { from: 'jane.roe@examplerealty.com' })
  const backOf = (x) => x.mail.sent.find(m => / replied about /.test(m.subject))
  assert.ok(backOf(off), 'the renter is told the agent answered')
  assert.equal(backOf(w).text.replace(/[0-9a-f]{32}/g, 'X'), backOf(off).text.replace(/[0-9a-f]{32}/g, 'X'))
  assert.equal(backOf(w).html.replace(/[0-9a-f]{32}/g, 'X'), backOf(off).html.replace(/[0-9a-f]{32}/g, 'X'))
  assert.ok(!backOf(w).html.includes('<html'))
})

test('LEAD_EMAIL_SHARE on: the move-in date reaches an outside agent only when the renter shares it; a failed read never holds the lead', async () => {
  const SHARE_ON = { ...LEAD_V2, LEAD_EMAIL_SHARE: 'true' }
  const w = worldV2(SHARE_ON)
  await send(w)
  assert.deepEqual(w.extraReads, ['agent source', 'renter_profiles ' + R1])
  assert.ok(w.mail.sent[0].text.startsWith('Sam is interested in your 2 bed listing in Astoria\nLooking for: move-in Feb 1, 2027\nSeen on StreetEasy.\n'))
  for (const row of [{ show_move_in: false, move_in_date: '2027-02-01' }, { show_move_in: true, move_in_date: '' }, null]) {
    const x = worldV2(SHARE_ON, row)
    await send(x)
    assert.doesNotMatch(x.mail.sent[0].html + x.mail.sent[0].text, /move-in|2027|Looking for/, JSON.stringify(row))
  }
  const broken = worldV2(SHARE_ON)
  broken.outside.renterMoveIn = async () => { throw new Error('db down') }
  broken.outside.agentSourceUrl = async () => { throw new Error('db down') }
  const out = await send(broken)
  assert.equal(out.ok, true)
  assert.equal(broken.mail.sent.length, 1)
  assert.ok(broken.mail.sent[0].text.includes('You got this because your email address is published for inquiries about this home, and Sam asked'))
  assert.doesNotMatch(broken.mail.sent[0].text, /move-in/)
  // A store with neither read (an older one) still sends.
  const older = world(SHARE_ON)
  assert.equal((await send(older)).ok, true)
  assert.ok(older.mail.sent[0].text.startsWith('Sam is interested in your 2 bed listing in Astoria\nSeen on StreetEasy.\n'))
})

// ---------------------------------------------------------------- no orphan email (round 2026-12-29, item 8)
// The static half of this (where email can be sent from at all) is
// tests/outside-no-orphan.test.mjs.
test('no orphan email: every email to an outside agent holds a renter\'s saved message, one email per message or burst, and nothing else writes to one', async () => {
  const AGENT = 'jane.roe@examplerealty.com'
  const w = world()
  const toAgent = () => w.mail.sent.filter(m => m.to.includes(AGENT))
  const renterRows = () => w.messages.filter(m => m.sender === 'renter')
  // Each email to the agent quotes at least one saved renter row, and no row is emailed twice.
  const sound = (label) => {
    const rows = renterRows()
    const used = new Set()
    for (const m of toAgent()) {
      const held = rows.filter(r => m.text.includes(r.body))
      assert.ok(held.length >= 1, label + ': an email to the agent with no saved renter message in it')
      for (const r of held) { assert.ok(!used.has(r.id), label + ': a message emailed twice'); used.add(r.id) }
    }
    assert.ok(toAgent().length <= rows.length, label + ': more emails than messages')
  }
  // Before anything was written: asking for an email does nothing.
  assert.deepEqual(await queueOutsideNotification({ conversationId: 'c0000000-0000-4000-8000-000000000999', toSide: 'agent' }, w.deps()), { queued: false, reason: 'no_conversation' })
  assert.equal(w.mail.sent.length, 0)
  // A message that is empty never becomes a row or an email.
  assert.equal((await send(w, { message: '   ' })).reason, 'empty')
  assert.equal(w.mail.sent.length, 0); assert.equal(w.messages.length, 0); assert.equal(w.convs.length, 0)

  // The first message: one row, one email.
  assert.equal((await send(w)).ok, true)
  const conv = w.convs[0].id
  assert.equal(renterRows().length, 1); assert.equal(toAgent().length, 1); sound('first')
  // Asking again with nothing new: no second email, however often.
  for (let i = 0; i < 3; i++) {
    const again = await queueOutsideNotification({ conversationId: conv, toSide: 'agent' }, w.deps())
    assert.equal(again.queued, false); assert.equal(again.reason, 'nothing_unsent')
  }
  assert.equal(toAgent().length, 1)

  // The agent answers: the renter is emailed, the agent gets nothing back.
  w.t += 10 * MIN
  await receivedBy(w, conv, 'agent', { from: AGENT })
  assert.equal(toAgent().length, 1); sound('after the agent answered')
  assert.equal((await queueOutsideNotification({ conversationId: conv, toSide: 'agent' }, w.deps())).reason, 'nothing_unsent')
  assert.equal(toAgent().length, 1)

  // The renter writes again: one more row, one more email, and it holds that row.
  w.t += 10 * MIN
  w.followUp(conv, 'Great. Could I see it on Saturday at 11?')
  const q = await queueOutsideNotification({ conversationId: conv, toSide: 'agent' }, w.deps())
  assert.equal(q.queued, true)
  assert.equal(toAgent().length, 2); assert.equal(renterRows().length, 2); sound('follow-up')
  assert.ok(toAgent()[1].text.includes('Great. Could I see it on Saturday at 11?'))

  // The renter reads the thread, the conversation is closed, the agent stops: none of these writes to the agent.
  const before = toAgent().length
  await stopAgent({ agentId: w.agents[0].id, reason: 'agent' }, { outside: w.outside, mail: w.mail })
  assert.equal(toAgent().length, before)
  // And once stopped, a new message is saved for the renter's own record but emails no one.
  w.t += 10 * MIN
  const more = await queueOutsideNotification({ conversationId: conv, toSide: 'agent' }, w.deps())
  assert.equal(more.queued, false); assert.equal(toAgent().length, before); sound('after stop')
})

test('no orphan email: a first message whose saved row cannot be read back is undone, and no email leaves', async () => {
  const w = world()
  w.outside.message = async () => null
  const out = await send(w)
  assert.equal(out.ok, false); assert.equal(out.reason, 'send_failed')
  assert.equal(w.mail.sent.length, 0)
  // Thrown instead of missing: the same.
  const w2 = world()
  w2.outside.message = async () => { throw new Error('db down') }
  assert.equal((await send(w2)).reason, 'send_failed'); assert.equal(w2.mail.sent.length, 0)
  // The database refused the message (a limit): no row, no email.
  const w3 = world()
  w3.outside.beginSend = async () => { throw new Refusal('You have reached the limit for today.') }
  const refusedOut = await send(w3)
  assert.equal(refusedOut.ok, false); assert.equal(w3.mail.sent.length, 0); assert.equal(w3.messages.length, 0)
})

test('an agent\'s own address at send time: a proof whose page is a directory, a social network or a portal sends nothing', async () => {
  const own = { name: 'Jane Roe', brokerage: 'Example Realty', email: 'jane.roe@examplerealty.com', source_url: 'https://www.examplerealty.com/agents/jane-roe', source_site: 'examplerealty.com' }
  const w = world()
  assert.equal((await send(w, { contact: own })).ok, true)
  let n = 1
  for (const source_url of ['https://www.linkedin.com/in/jane-roe', 'https://www.linkedin.com./in/jane-roe', 'https://www.propertyshark.com/agents/jane-roe', 'https://www.zoominfo.com/p/Jane-Roe/1', 'https://janeroe.wixsite.com/home', 'https://streeteasy.com/agent/jane-roe']) {
    const x = world()
    const out = await send(x, { n: ++n, contact: { ...own, source_url } })
    assert.equal(out.reason, 'not_found', source_url)
    assert.equal(x.mail.sent.length, 0); assert.equal(x.agents.length, 0)
  }
})

test('the brokerage inbox rule at send time, in the full world: an inquiries inbox of the page it was read on is written to; any other shared mailbox is not', async () => {
  const inbox = { name: 'Jane Roe', brokerage: 'Example Realty', email: 'leasing@examplerealty.com', source_url: 'https://www.examplerealty.com/contact', source_site: 'examplerealty.com' }
  const w = world()
  assert.equal((await send(w, { contact: inbox })).ok, true)
  assert.deepEqual(w.mail.sent[0].to, ['leasing@examplerealty.com'])
  assert.equal(w.agents[0].source_url, 'https://www.examplerealty.com/contact')
  // The same email as any lead: the stop link, the reply address, no renter address.
  assert.equal(w.mail.sent[0].headers['List-Unsubscribe'], `<${outsideStopUrl(w.agents[0].id, w.env)}>`)
  assert.ok(!JSON.stringify(w.mail.sent[0]).includes('sam@renter.example'))
  let n = 1
  for (const bad of [
    { ...inbox, source_url: 'https://www.nycbrokerdirectory.com/example-realty' },
    { ...inbox, source_url: 'https://streeteasy.com/brokerage/example-realty' },
    { ...inbox, email: 'noreply@examplerealty.com' },
    { ...inbox, email: 'info@gmail.com', source_url: 'https://gmail.com/x' },
    { ...inbox, email: 'leasing@mail.examplerealty.com' },
  ]) {
    const x = world()
    const out = await send(x, { n: ++n, contact: bad })
    assert.equal(out.reason, 'not_found', bad.email + ' ' + bad.source_url)
    assert.equal(x.mail.sent.length, 0); assert.equal(x.agents.length, 0)
  }
})

// ---------------------------------------------------------------- the daily email budget
// (api/_email-budget.js.) A first message on a day that is already full is
// HELD, which is not a refusal by the provider: nothing is undone.
test('the day\'s email limit is reached: a first message is held, the conversation stays, the renter is told, and the agent is emailed the next day', async () => {
  const { budgetedSend, flushHeld, makeBudget } = await import('../api/_email-budget.js')
  const { makeFlushHandlers } = await import('../api/_email-flush.js')
  const { fakeEmailDb } = await import('./email-budget-fakes.mjs')
  const w = world({ EMAIL_BUDGET_ENABLED: 'true', EMAIL_DAILY_LIMIT: '1', EMAIL_LEAD_LIMIT: '1', EMAIL_OTHER_LIMIT: '1' })
  const db = fakeEmailDb({ now: w.now })
  const budget = makeBudget(w.env, { client: db, now: w.now })
  // The mailer of this world, behind the budget as the real one is.
  const plain = w.mail.send
  w.mail.send = (p, opts) => budgetedSend(budget, opts?.email, () => plain(p, opts))
  // Today's one place is taken.
  assert.equal((await budget.reserve({ kind: 'note' })).decision, 'send')

  const out = await send(w)
  assert.equal(out.ok, true)
  assert.equal(out.tomorrow, true)
  assert.equal(out.message, 'Your message is saved. Cuna emails it to the agent tomorrow morning, and a reply shows up in your Inbox.')
  assert.equal(w.mail.sent.length, 0, 'nothing was handed to the provider')
  // NOT the abort path: the conversation and the message are kept.
  assert.equal(w.convs.length, 1); assert.equal(w.messages.length, 1)
  assert.equal(out.conversationId, w.convs[0].id)
  // The send row stays pending, marked held: it still counts toward every limit (see the next test).
  assert.deepEqual(w.sends.map(s => [s.kind, s.status, s.reason, s.conversation_id]), [['first', 'pending', 'held', w.convs[0].id]])
  assert.deepEqual(db.rows.filter(r => r.status === 'held').map(r => [r.kind, r.priority, r.ref_id]), [['outside_lead', 1, w.convs[0].id]])
  // The renter cannot send the same thing twice meanwhile.
  assert.equal((await send(w)).ok, false)
  assert.equal(w.convs.length, 1)

  // The next morning's flush: the agent gets the lead, built from the saved message.
  w.t += DAY
  const flushed = await flushHeld({ budget, now: w.now, handlers: makeFlushHandlers(w.env, { outside: w.outside, mail: w.mail, now: w.now }) })
  assert.deepEqual(flushed, { due: 1, sent: 1, held: 0, nothing: 0, failed: 0, deferred: 0 })
  assert.equal(w.mail.sent.length, 1)
  const m = w.mail.sent[0]
  assert.deepEqual(m.to, ['jane.roe@examplerealty.com'])
  assert.match(m.text, /Hi, is this still available\? I could see it on Saturday\./)
  assert.equal(m.reply_to, outsideReplyAddress(w.convs[0].id, 'agent', w.env))
  assert.equal(m.headers['List-Unsubscribe'], `<${outsideStopUrl(w.agents[0].id, w.env)}>`)
  assert.equal(db.rows.filter(r => r.status === 'held').length, 0)
  assert.deepEqual(db.rows.filter(r => r.kind === 'outside_lead').map(r => [r.status, r.provider_id]), [['cancelled', null], ['sent', 'em_1']])
  // It went out on the SAME send row, still a first message, so it is counted as one.
  assert.deepEqual(w.sends.map(s => [s.kind, s.status, s.reason, s.provider_email_id]), [['first', 'sent', null, 'em_1']])

  // An agent who asked not to be contacted in between gets nothing, and the held row is closed.
  const w2 = world({ EMAIL_BUDGET_ENABLED: 'true', EMAIL_DAILY_LIMIT: '1', EMAIL_LEAD_LIMIT: '1', EMAIL_OTHER_LIMIT: '1' })
  const db2 = fakeEmailDb({ now: w2.now })
  const budget2 = makeBudget(w2.env, { client: db2, now: w2.now })
  const plain2 = w2.mail.send
  w2.mail.send = (p, opts) => budgetedSend(budget2, opts?.email, () => plain2(p, opts))
  await budget2.reserve({ kind: 'note' })
  assert.equal((await send(w2)).tomorrow, true)
  await stopAgent({ agentId: w2.agents[0].id, reason: 'asked' }, { outside: w2.outside, mail: w2.mail })
  w2.t += DAY
  const none = await flushHeld({ budget: budget2, now: w2.now, handlers: makeFlushHandlers(w2.env, { outside: w2.outside, mail: w2.mail, now: w2.now }) })
  assert.deepEqual([none.sent, none.nothing], [0, 1])
  assert.equal(w2.mail.sent.length, 0)
  assert.equal(w2.sends.filter(s => s.status === 'pending').length, 0, 'the held send row is closed with it')
})

// A full day must not become a way around the limits of script 57: they
// count send rows that are 'pending' or 'sent', so a held first email has to
// stay one of those.
function fullDay(envOver = {}) {
  return (async () => {
    const { budgetedSend, flushHeld, makeBudget } = await import('../api/_email-budget.js')
    const { makeFlushHandlers } = await import('../api/_email-flush.js')
    const { fakeEmailDb } = await import('./email-budget-fakes.mjs')
    const w = world({ EMAIL_BUDGET_ENABLED: 'true', EMAIL_DAILY_LIMIT: '1', EMAIL_LEAD_LIMIT: '1', EMAIL_OTHER_LIMIT: '1', ...envOver })
    const db = fakeEmailDb({ now: w.now })
    const budget = makeBudget(w.env, { client: db, now: w.now })
    const plain = w.mail.send
    w.mail.send = (p, opts) => budgetedSend(budget, opts?.email, () => plain(p, opts))
    await budget.reserve({ kind: 'note' })
    const flush = (limits = {}) => {
      // The next day has room again unless the test says otherwise.
      const b = makeBudget({ ...w.env, EMAIL_DAILY_LIMIT: '100', EMAIL_LEAD_LIMIT: '90', EMAIL_OTHER_LIMIT: '70', ...limits }, { client: db, now: w.now })
      w.mail.send = (p, opts) => budgetedSend(b, opts?.email, () => plain(p, opts))
      return flushHeld({ budget: b, now: w.now, handlers: makeFlushHandlers(w.env, { outside: w.outside, mail: w.mail, now: w.now }) })
    }
    return { w, db, budget, flush }
  })()
}

test('a full day is no way around the limits: held first messages count like sent ones, per renter, site-wide and per agent', async () => {
  // 5 a day per renter: the sixth is refused although nothing was emailed yet.
  const { w, flush } = await fullDay()
  for (let i = 1; i <= 5; i++) {
    const out = await send(w, { n: i, contact: contactFor(`agent${i}.one@firm${i}.com`, 'Agent One') })
    assert.equal(out.tomorrow, true, 'held ' + i)
  }
  assert.equal(w.mail.sent.length, 0)
  const sixth = await send(w, { n: 6, contact: contactFor('agent6.one@firm6.com', 'Agent One') })
  assert.equal(sixth.ok, false); assert.equal(sixth.reason, 'refused')
  assert.match(sixth.message, /reached the limit for today/)
  assert.equal(w.convs.length, 5)
  // The next morning exactly those five go out, each as a FIRST message on its own row.
  w.t += DAY
  const out = await flush()
  assert.deepEqual([out.due, out.sent], [5, 5])
  assert.equal(w.mail.sent.length, 5)
  assert.deepEqual(w.sends.map(s => [s.kind, s.status]), Array(5).fill(['first', 'sent']))

  // The site-wide cap on first messages.
  const site = await fullDay({ OUTSIDE_DAILY_CAP: '2' })
  for (let i = 1; i <= 2; i++) assert.equal((await send(site.w, { userId: i % 2 ? R1 : R2, n: i, contact: contactFor(`s${i}.t@firm${i}.com`, 'S T') })).tomorrow, true)
  const third = await send(site.w, { userId: R2, n: 3, contact: contactFor('s3.t@firm3.com', 'S T') })
  assert.equal(third.ok, false); assert.match(third.message, /Cuna has reached the limit for today/)

  // One agent: 3 first messages a week, held or sent.
  const one = await fullDay()
  const renters = [R1, R2]
  for (let i = 1; i <= 3; i++) {
    const uid = i === 3 ? 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaab' + i : renters[i - 1]
    if (i === 3) one.w.profiles.set(uid, { id: uid, name: 'Rex Renter', email: 'rex@renter.example', role: 'renter', confirmed: true })
    assert.equal((await send(one.w, { userId: uid, n: i })).tomorrow, true, 'to one agent ' + i)
  }
  const uid4 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaab4'
  one.w.profiles.set(uid4, { id: uid4, name: 'Ria Renter', email: 'ria@renter.example', role: 'renter', confirmed: true })
  const fourth = await send(one.w, { userId: uid4, n: 4 })
  assert.equal(fourth.ok, false); assert.match(fourth.message, /several messages through Cuna this week/)
})

test('a held first message that is held again, or refused by the provider, stays held and counted; a pause keeps it; it is never sent twice', async () => {
  const { w, db, flush } = await fullDay()
  assert.equal((await send(w)).tomorrow, true)
  const row = () => w.sends.map(s => [s.kind, s.status, s.reason])
  // The next day is full again.
  w.t += DAY
  await makeFull(w, db)
  assert.deepEqual((({ sent, held }) => [sent, held])(await flush({ EMAIL_DAILY_LIMIT: '1', EMAIL_LEAD_LIMIT: '1', EMAIL_OTHER_LIMIT: '1' })), [0, 1])
  assert.deepEqual(row(), [['first', 'pending', 'held']]); assert.equal(w.mail.sent.length, 0)
  // The provider says no.
  w.t += DAY
  w.mail.fail = true
  assert.deepEqual((({ sent, failed }) => [sent, failed])(await flush()), [0, 1])
  assert.deepEqual(row(), [['first', 'pending', 'held']])
  w.mail.fail = false
  // The feature pauses itself: the renter was told the email goes out, so it is kept, not dropped.
  w.t += DAY
  w.state.paused_at = new Date(w.t).toISOString()
  assert.deepEqual((({ sent, held, nothing }) => [sent, held, nothing])(await flush()), [0, 1, 0])
  assert.deepEqual(row(), [['first', 'pending', 'held']])
  assert.equal(db.rows.filter(r => r.status === 'held' && r.kind === 'outside_lead').length, 1)
  // An admin clears the pause: it goes out, once.
  w.state.paused_at = null
  w.t += DAY
  assert.equal((await flush()).sent, 1)
  assert.deepEqual(row(), [['first', 'sent', null]])
  assert.equal(w.mail.sent.length, 1)
  w.t += DAY
  assert.equal((await flush()).due, 0)
  assert.equal(w.mail.sent.length, 1)
})
// Takes today's one place, as another email would have.
async function makeFull(w, db) {
  const { makeBudget } = await import('../api/_email-budget.js')
  await makeBudget({ ...w.env, EMAIL_DAILY_LIMIT: '1', EMAIL_LEAD_LIMIT: '1', EMAIL_OTHER_LIMIT: '1' }, { client: db, now: w.now }).reserve({ kind: 'note' })
}

test('a held first message goes out the next day with the claim link made for it, and a home for sale still has a buyer', async () => {
  const { w, flush } = await fullDay({ ...LEAD_V2, ...CLAIM_ON_ENV })
  w.outside.agentSourceUrl = async (aid) => w.agents.find(a => a.id === aid)?.source_url || ''
  const claims = fakeClaims(w)
  // What the database keeps of a claim (script 69): the hash, rent or sale, times. Never the token.
  w.outside.claimRow = async (cid) => {
    const r = claims.rows.find(x => x.conversation_id === cid)
    return r ? { agent_id: r.agent_id, token_hash: r.token_hash, listing_kind: r.listing_kind, created_at: r.created_at, expires_at: r.expires_at, used_at: r.used_at || null } : null
  }
  const made = w.t
  assert.equal((await send(w, { card: { kind: 'sale', price: '$850,000' } }, { claims })).tomorrow, true)
  assert.equal(claims.rows.length, 1)
  Object.assign(claims.rows[0], { created_at: new Date(made).toISOString(), expires_at: new Date(made + 14 * DAY).toISOString() })
  w.t += DAY
  assert.equal((await flush()).sent, 1)
  const m = w.mail.sent[0]
  const link = /Post your Cuna free: (\S+)/.exec(m.text)[1]
  assert.match(link, /^https:\/\/hellocuna\.com\/claim#t=c1\./)
  const token = link.split('#t=')[1]
  assert.deepEqual(readClaimToken(token, w.env, w.now()), { ok: true, agentId: w.agents[0].id, conversationId: w.convs[0].id })
  const { claimHash } = await import('../api/_claim.js')
  assert.equal(claimHash(token), claims.rows[0].token_hash, 'the very link the claim was made for')
  assert.equal(claims.calls, 1, 'no second claim is made')
  assert.ok(m.text.includes('This buyer found you through Cuna. Post your listings free and get leads like this.'))
  assert.equal(m.subject, 'New lead from Cuna: 2 bed in Astoria')

  // A claim that was used, has run out, or belongs to another agent: no link, the page for agents instead.
  for (const [label, change] of [['used', { used_at: '2026-12-14T16:00:00Z' }], ['expired', { expires_at: '2026-12-14T16:00:00Z' }], ['other agent', { agent_id: 'someone-else' }], ['other hash', { token_hash: 'a'.repeat(64) }]]) {
    const x = await fullDay({ ...LEAD_V2, ...CLAIM_ON_ENV })
    const c = fakeClaims(x.w)
    x.w.outside.claimRow = async () => ({ ...c.rows[0], used_at: null, created_at: new Date(START).toISOString(), expires_at: new Date(START + 14 * DAY).toISOString(), ...change })
    await send(x.w, {}, { claims: c })
    x.w.t += DAY
    assert.equal((await x.flush()).sent, 1, label)
    assert.ok(x.w.mail.sent[0].text.includes('Post your Cuna free: https://hellocuna.com/'), label)
    assert.ok(!x.w.mail.sent[0].text.includes('/claim#t='), label)
  }
  // The read fails: the lead still goes out.
  const down = await fullDay({ ...LEAD_V2, ...CLAIM_ON_ENV })
  down.w.outside.claimRow = async () => { throw new Error('db down') }
  await send(down.w, {}, { claims: fakeClaims(down.w) })
  down.w.t += DAY
  assert.equal((await down.flush()).sent, 1)
})

// Review finding: the subject followed the flag on the day an email went out.
test('an outside conversation keeps the subject it began with when LEAD_EMAIL_V2 is switched on or off', async () => {
  const later = async (w, envOver) => {
    const conv = w.convs[0]
    if (!conv.agent_confirmed_at) { w.t += 30 * MIN; await receivedBy(w, conv.id, 'agent', { from: 'jane.roe@examplerealty.com' }) }
    w.t += 30 * MIN
    w.followUp(conv.id, 'Another question.')
    const out = await queueOutsideNotification({ conversationId: conv.id, toSide: 'agent' }, w.deps({ env: { ...w.env, ...envOver } }))
    assert.equal(out.queued, true)
    w.t += 30 * MIN
  }
  const since = new Date(START + 10 * MIN).toISOString()
  // Begun with the flag unset; then on (with the date, and with the date forgotten); then off.
  const w = worldV2()
  await send(w)
  await later(w, { LEAD_EMAIL_V2: 'true', LEAD_EMAIL_V2_SINCE: since })
  await later(w, { LEAD_EMAIL_V2: 'true' })
  await later(w, {})
  const toAgent = w.mail.sent.filter(m => /^New lead/.test(m.subject))
  assert.deepEqual(toAgent.map(m => m.subject), Array(4).fill('New lead: 2 bed in Astoria from Sam'))
  assert.ok(toAgent[1].text.startsWith('Sam is interested in'), 'the new design, under the old subject')
  assert.ok(toAgent[3].headers.References.includes(toAgent[0].headers['Message-ID']))
  assert.equal(toAgent[1].headers['In-Reply-To'], toAgent[0].headers['Message-ID'])
  // Begun after the date: the new subject, kept when the design is switched off.
  const n = worldV2(LEAD_V2)
  await send(n)
  await later(n, { LEAD_EMAIL_V2: 'false' })
  assert.deepEqual(n.mail.sent.filter(m => /^New lead/.test(m.subject)).map(m => m.subject), Array(2).fill('New lead from Cuna: 2 bed in Astoria'))
})
