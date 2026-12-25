// "Add your photos": an agent who is not on Cuna turns a lead into a Cuna
// listing they control (api/_claim.js, src/lib/claim.js, src/pages/Claim.jsx,
// 69-claim-listing.sql). The link's token, the two server actions, what the
// browser keeps, what the post form may be filled with, and the rule that
// matters most: the claim path never publishes and never verifies.
// A fake store that keeps the same rules as script 69, in plain JavaScript.
// No network, no database, no email.
// (The first email itself, with the switch on and off, is pinned in
// tests/outside-send.test.mjs.)   Run: node --test tests/claim-listing.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import {
  CLAIM_DAYS, CLAIM_MESSAGES, CLAIM_PATH, claimCheck, claimFinish, claimHash, claimLinkFor, claimOn, claimUrl, makeClaimToken, notApplied, readClaimToken,
} from '../api/_claim.js'
import handler, { claimAction } from '../api/messages.js'
import {
  AUTHORIZED_LABEL, CLAIM_KEEP_DAYS, CLAIM_KEY, CLAIM_ON, NOW_ON_CUNA, POST_NOTE, attachListing, bedsToField, checkClaim, claimPrefill, cleanHome,
  finishClaim, forgetClaim, homeLine, pendingClaim, rememberClaim,
} from '../src/lib/claim.js'
import { PUBLIC_PATHS, ROUTES, isPublicPath, isQuietPath } from '../src/lib/nav.js'
import { groupFor } from '../src/lib/chunkLoad.js'
import { FREE_MAIL } from '../src/lib/emailDomainCheck.js'
import { mailButton, mailButtonQuiet, mailCard, mailtoUrl } from '../api/_messaging.js'

const read = (p) => readFileSync(fileURLToPath(new URL('../' + p, import.meta.url)), 'utf8')
const ENV = {
  OUTSIDE_CLAIM_ENABLED: 'true',
  SUPABASE_SERVICE_ROLE_KEY: 'service-role-test-key', LINK_SIGNING_SECRET: 'test-secret-test-secret-test-secret',
  VERCEL_ENV: 'production', PUBLIC_BASE_URL: 'https://hellocuna.com',
}
const DAY = 86400000
const NOW = Date.parse('2026-12-25T15:00:00Z')
const AGENT = 'a0000000-0000-4000-8000-000000000001'
const AGENT2 = 'a0000000-0000-4000-8000-000000000002'   // asked not to be contacted
const AGENT3 = 'a0000000-0000-4000-8000-000000000003'   // a gmail address
const CONV3 = 'c0000000-0000-4000-8000-000000000003'
const GMAIL_SAME = 'b0000000-0000-4000-8000-000000000005'   // verified poster, the gmail agent's own address
const GMAIL_OTHER = 'b0000000-0000-4000-8000-000000000006'  // verified poster, another gmail address
const UNCONFIRMED = 'b0000000-0000-4000-8000-000000000007'  // verified poster, address not confirmed
const GLIVE = 'd0000000-0000-4000-8000-000000000006'
const GOTHER = 'd0000000-0000-4000-8000-000000000007'
const ULIVE = 'd0000000-0000-4000-8000-000000000008'
const CONV = 'c0000000-0000-4000-8000-000000000001'
const CONV2 = 'c0000000-0000-4000-8000-000000000002'
const POSTER = 'b0000000-0000-4000-8000-000000000001'      // a poster, verified
const UNVERIFIED = 'b0000000-0000-4000-8000-000000000002'  // a poster, not verified
const RENTER = 'b0000000-0000-4000-8000-000000000003'
const OTHER = 'b0000000-0000-4000-8000-000000000004'       // another verified poster
const LIVE = 'd0000000-0000-4000-8000-000000000001'        // POSTER's, active, posted after the lead
const OFF = 'd0000000-0000-4000-8000-000000000002'         // POSTER's, off market
const THEIRS = 'd0000000-0000-4000-8000-000000000003'      // OTHER's, active
const OLD = 'd0000000-0000-4000-8000-000000000004'         // POSTER's, active, posted before the lead
const DRAFT = 'd0000000-0000-4000-8000-000000000005'       // UNVERIFIED's

// The database side (69-claim-listing.sql) in plain JavaScript, with the
// same answers in the same order.
function fakeDb({ applied = true } = {}) {
  const db = {
    t: NOW, rows: [], writes: [],
    // email: the account's CONFIRMED sign-in address (null: not confirmed)
    profiles: new Map([
      [POSTER, { role: 'poster', verified: true, email: 'pat@firm.example' }], [UNVERIFIED, { role: 'poster', verified: false, email: 'una@firm.example' }],
      [RENTER, { role: 'renter', verified: false, email: 'rita@firm.example' }], [OTHER, { role: 'poster', verified: true, email: 'otto@other.example' }],
      [GMAIL_SAME, { role: 'poster', verified: true, email: 'jane.roe@gmail.com' }], [GMAIL_OTHER, { role: 'poster', verified: true, email: 'someone.else@gmail.com' }],
      [UNCONFIRMED, { role: 'poster', verified: true, email: null }],
    ]),
    agents: new Map([
      [AGENT, { email: 'jane@firm.example', domain: 'firm.example', stopped: false }],
      [AGENT2, { email: 'bob@stopped.example', domain: 'stopped.example', stopped: true }],
      [AGENT3, { email: 'jane.roe@gmail.com', domain: 'gmail.com', stopped: false }],
    ]),
    listings: new Map([
      [LIVE, { poster_id: POSTER, status: 'active', created_at: NOW + 3600000 }],
      [OFF, { poster_id: POSTER, status: 'off_market', created_at: NOW + 3600000 }],
      [THEIRS, { poster_id: OTHER, status: 'active', created_at: NOW + 3600000 }],
      [OLD, { poster_id: POSTER, status: 'active', created_at: NOW - 3600000 }],
      [DRAFT, { poster_id: UNVERIFIED, status: 'off_market', created_at: NOW + 3600000 }],
      [GLIVE, { poster_id: GMAIL_SAME, status: 'active', created_at: NOW + 3600000 }],
      [GOTHER, { poster_id: GMAIL_OTHER, status: 'active', created_at: NOW + 3600000 }],
      [ULIVE, { poster_id: UNCONFIRMED, status: 'active', created_at: NOW + 3600000 }],
    ]),
    convs: new Map([
      [CONV, { agent_id: AGENT, beds: '2 bed', area: 'Astoria' }],
      [CONV2, { agent_id: AGENT2, beds: 'Studio', area: 'Chelsea' }],
      [CONV3, { agent_id: AGENT3, beds: '1 bed', area: 'Bushwick' }],
    ]),
    users: new Map([['token-poster', POSTER], ['token-unverified', UNVERIFIED], ['token-renter', RENTER], ['token-other', OTHER]]),
    lookups: 0,
    async userFromToken(t) { db.lookups++; return db.users.get(t) || null },
    async create({ conversationId, tokenHash, kind, days }) {
      if (!applied) return null
      const c = db.convs.get(conversationId)
      if (!c) return { ok: false, reason: 'no_conversation' }
      if (db.agents.get(c.agent_id).stopped) return { ok: false, reason: 'do_not_contact' }
      if (db.rows.some(r => r.conversation_id === conversationId || r.token_hash === tokenHash)) return { ok: false, reason: 'exists' }
      db.rows.push({ agent_id: c.agent_id, conversation_id: conversationId, token_hash: tokenHash, listing_kind: kind, created_at: db.t, expires_at: db.t + Math.min(days, 14) * DAY, used_at: null })
      return { ok: true }
    },
    async check(tokenHash) {
      if (!applied) return null
      const k = db.rows.find(r => r.token_hash === tokenHash)
      if (!k) return { ok: false, reason: 'unknown' }
      if (k.used_at) return { ok: false, reason: 'used' }
      if (k.expires_at <= db.t) return { ok: false, reason: 'expired' }
      if (db.agents.get(k.agent_id).stopped) return { ok: false, reason: 'stopped' }
      const c = db.convs.get(k.conversation_id)
      // More than the page needs, to prove the server passes on three things only.
      return { ok: true, agent_id: k.agent_id, conversation_id: k.conversation_id, beds: c.beds, area: c.area, kind: k.listing_kind, expires_at: k.expires_at, agent_name: 'Jane Roe', email: 'jane@firm.example', price: '$3,900/mo', description: 'Sunny' }
    },
    async finish({ tokenHash, userId, listingId, authorized }) {
      if (!applied) return null
      const k = db.rows.find(r => r.token_hash === tokenHash)
      if (!k) return { ok: false, reason: 'unknown' }
      if (k.used_at) return { ok: false, reason: 'used' }
      if (k.expires_at <= db.t) return { ok: false, reason: 'expired' }
      if (db.agents.get(k.agent_id).stopped) return { ok: false, reason: 'stopped' }
      if (authorized !== true) return { ok: false, reason: 'not_authorized' }
      const p = db.profiles.get(userId)
      if (!p || p.role !== 'poster') return { ok: false, reason: 'not_poster' }
      if (p.verified !== true) return { ok: false, reason: 'not_verified' }
      // The caller is the agent: the same confirmed address, or the same domain unless it is a free-mail one.
      const a = db.agents.get(k.agent_id); const mine = p.email; const myDomain = String(mine || '').split('@')[1] || ''
      if (!mine || !(mine === a.email || (myDomain === a.domain && !FREE_MAIL.has(myDomain)))) return { ok: false, reason: 'not_yours' }
      const l = db.listings.get(listingId)
      if (!l || l.poster_id !== userId) return { ok: false, reason: 'not_yours' }
      if (l.status !== 'active') return { ok: false, reason: 'not_live' }
      if (l.created_at < k.created_at) return { ok: false, reason: 'too_old' }
      Object.assign(k, { used_at: db.t, used_by: userId, listing_id: listingId, authorized_at: db.t })
      db.writes.push('claim:' + listingId)
      return { ok: true, conversation_id: k.conversation_id }
    },
  }
  return db
}
const deps = (db, over = {}) => ({ claims: db, env: ENV, now: () => db.t, ...over })
// A link as the first email carries it: made by the server, saved as a hash.
async function linkFor(db, { agentId = AGENT, conversationId = CONV, kind = 'rent' } = {}) {
  const url = await claimLinkFor({ agentId, conversationId, kind }, deps(db))
  return url.split('#t=')[1] || ''
}
const flip = (s, i) => s.slice(0, i) + (s[i] === '0' ? '1' : '0') + s.slice(i + 1)

// ---------------------------------------------------------------- the switch
test('the switch: OUTSIDE_CLAIM_ENABLED must be exactly "true", with the service-role key and a signing key', () => {
  assert.equal(claimOn(ENV), true)
  for (const v of [undefined, '', 'false', 'TRUE', '1', 'yes']) assert.equal(claimOn({ ...ENV, OUTSIDE_CLAIM_ENABLED: v }), false, String(v))
  assert.equal(claimOn({ ...ENV, SUPABASE_SERVICE_ROLE_KEY: '' }), false)
  assert.equal(claimOn({ OUTSIDE_CLAIM_ENABLED: 'true' }), false)
  assert.equal(claimOn({}), false)
  // the browser's twin reads as off under plain Node (and in every build that does not set it)
  assert.equal(CLAIM_ON, false)
  assert.match(read('src/lib/claim.js'), /export const CLAIM_ON = String\(ENV\.VITE_OUTSIDE_CLAIM_ENABLED \|\| ''\) === 'true'/)
})

// ---------------------------------------------------------------- the token
test('token: valid for its agent and conversation, for 14 days', () => {
  const made = makeClaimToken({ agentId: AGENT, conversationId: CONV }, ENV, NOW)
  assert.match(made.token, /^c1\.[0-9a-f]{32}\.[0-9a-f]{32}\.[0-9a-z]+\.[0-9a-f]{32}$/)
  assert.deepEqual(readClaimToken(made.token, ENV, NOW), { ok: true, agentId: AGENT, conversationId: CONV })
  assert.equal(CLAIM_DAYS, 14)
  assert.equal(readClaimToken(made.token, ENV, NOW + 14 * DAY).ok, true)
  assert.equal(made.hash, claimHash(made.token)); assert.match(made.hash, /^[0-9a-f]{64}$/)
  assert.ok(!made.hash.includes(made.token.split('.')[4]), 'the hash is not the token')
  assert.equal(claimUrl(made.token, ENV), 'https://hellocuna.com/claim#t=' + made.token); assert.equal(CLAIM_PATH, '/claim')
  assert.equal(claimUrl('', ENV), '')
  // no ids, or no signing key: no token
  assert.equal(makeClaimToken({ agentId: 'x', conversationId: CONV }, ENV, NOW), null)
  assert.equal(makeClaimToken({ agentId: AGENT, conversationId: CONV }, {}, NOW), null)
})

test('token: expired after its last day, and the database says the same about its own clock', async () => {
  const made = makeClaimToken({ agentId: AGENT, conversationId: CONV }, ENV, NOW)
  assert.deepEqual(readClaimToken(made.token, ENV, NOW + 15 * DAY), { ok: false, reason: 'expired' })
  assert.deepEqual(readClaimToken(made.token, ENV, NOW + 400 * DAY), { ok: false, reason: 'expired' })
  const db = fakeDb(); const token = await linkFor(db)
  assert.equal((await claimCheck({ token }, deps(db))).json.ok, true)
  db.t = NOW + 15 * DAY
  const late = await claimCheck({ token }, deps(db))
  assert.deepEqual([late.status, late.json.ok, late.json.reason], [200, false, 'expired'])
  assert.equal(late.json.message, 'This link is more than 14 days old, so it cannot be used. You can still create an agent account and post your listing.')
  assert.equal((await claimFinish({ token, listingId: LIVE, userId: POSTER, authorized: true }, deps(db))).json.reason, 'expired')
  // the server's day check passes but the row has run out: still expired
  db.t = NOW; db.rows[0].expires_at = NOW - 1
  assert.equal((await claimCheck({ token }, deps(db))).json.reason, 'expired')
  assert.equal(db.writes.length, 0)
})

test('token: altered in any part, signed with another key, or made up, it is refused before the database is asked', async () => {
  const db = fakeDb(); const token = await linkFor(db)
  let asked = 0
  const watched = { ...db, check: async (h) => { asked++; return db.check(h) }, finish: async (a) => { asked++; return db.finish(a) } }
  const parts = token.split('.')
  const altered = [
    flip(token, 5), flip(token, 40), flip(token, token.length - 1),               // agent, conversation, signature
    [parts[0], parts[1], parts[2], (Number.parseInt(parts[3], 36) + 30).toString(36), parts[4]].join('.'), // a later day
    token.toUpperCase(), token + '0', token.slice(0, -1), 'c2' + token.slice(2), '', 'x', null, undefined, '../../etc', 'c1.' + 'a'.repeat(32),
  ]
  for (const bad of altered) {
    assert.deepEqual(readClaimToken(bad, ENV, NOW), { ok: false, reason: 'bad' }, String(bad))
    const out = await claimCheck({ token: bad }, deps(watched))
    assert.deepEqual([out.json.ok, out.json.reason], [false, 'bad'])
    assert.equal(out.json.message, 'This link cannot be used. You can still create an agent account and post your listing.')
    assert.equal((await claimFinish({ token: bad, listingId: LIVE, userId: POSTER, authorized: true }, deps(watched))).json.reason, 'bad')
  }
  assert.equal(asked, 0, 'a token Cuna did not sign never reaches the database')
  // signed with another key
  const foreign = makeClaimToken({ agentId: AGENT, conversationId: CONV }, { ...ENV, LINK_SIGNING_SECRET: 'another-secret-another-secret-12345' }, NOW)
  assert.equal(readClaimToken(foreign.token, ENV, NOW).ok, false)
  assert.equal(db.writes.length, 0)
})

test('token: wrong agent. A link is tied to one agent and one conversation, in the signature and in the row', async () => {
  const db = fakeDb(); const token = await linkFor(db)
  // Another agent's id pasted into a real link: the signature no longer fits.
  const parts = token.split('.')
  const swapped = [parts[0], AGENT2.replace(/-/g, ''), parts[2], parts[3], parts[4]].join('.')
  assert.equal(readClaimToken(swapped, ENV, NOW).ok, false)
  assert.equal((await claimCheck({ token: swapped }, deps(db))).json.reason, 'bad')
  // A correctly signed link for another agent that the database never made: unknown.
  const stray = makeClaimToken({ agentId: AGENT2, conversationId: CONV }, ENV, NOW)
  assert.equal(readClaimToken(stray.token, ENV, NOW).ok, true)
  assert.equal((await claimCheck({ token: stray.token }, deps(db))).json.reason, 'unknown')
  assert.equal((await claimFinish({ token: stray.token, listingId: LIVE, userId: POSTER, authorized: true }, deps(db))).json.reason, 'unknown')
  // Even if a row with that hash existed but named another agent or conversation, it is refused.
  for (const wrong of [{ agent_id: AGENT2 }, { conversation_id: CONV2 }]) {
    const lying = { ...db, check: async (h) => ({ ...(await db.check(h)), ...wrong }) }
    assert.equal((await claimCheck({ token }, deps(lying))).json.reason, 'unknown')
    assert.equal((await claimFinish({ token, listingId: LIVE, userId: POSTER, authorized: true }, deps(lying))).json.reason, 'unknown')
  }
  assert.equal(db.writes.length, 0)
})

test('token: used twice. Looking uses nothing up; finishing works once, for anyone', async () => {
  const db = fakeDb(); const token = await linkFor(db)
  for (let i = 0; i < 5; i++) assert.equal((await claimCheck({ token }, deps(db))).json.ok, true)
  assert.equal(db.rows[0].used_at, null, 'looking at the page uses nothing up')
  const first = await claimFinish({ token, listingId: LIVE, userId: POSTER, authorized: true }, deps(db))
  assert.deepEqual([first.status, first.json], [200, { ok: true }])
  assert.deepEqual(db.writes, ['claim:' + LIVE])
  const second = await claimFinish({ token, listingId: LIVE, userId: POSTER, authorized: true }, deps(db))
  assert.deepEqual([second.json.ok, second.json.reason, second.json.message], [false, 'used', 'This link has already been used.'])
  assert.equal((await claimFinish({ token, listingId: THEIRS, userId: OTHER, authorized: true }, deps(db))).json.reason, 'used')
  assert.equal((await claimCheck({ token }, deps(db))).json.reason, 'used')
  assert.deepEqual(db.writes, ['claim:' + LIVE], 'one write, ever')
  // one link per conversation: a second one is not made
  assert.equal(await claimLinkFor({ agentId: AGENT, conversationId: CONV, kind: 'rent' }, deps(db)), '')
  assert.equal(db.rows.length, 1)
})

// ---------------------------------------------------------------- the link for the email
test('the link is made only with the switch on, script 69 applied and an agent who may be written to; it never throws', async () => {
  const db = fakeDb()
  const url = await claimLinkFor({ agentId: AGENT, conversationId: CONV, kind: 'sale' }, deps(db))
  assert.match(url, /^https:\/\/hellocuna\.com\/claim#t=c1\./)
  assert.equal(db.rows[0].listing_kind, 'sale'); assert.equal(db.rows[0].token_hash, claimHash(url.split('#t=')[1]))
  assert.ok(!JSON.stringify(db.rows).includes(url.split('#t=')[1]), 'the token is never stored')
  // switch off: the database is not even asked
  const off = fakeDb()
  assert.equal(await claimLinkFor({ agentId: AGENT, conversationId: CONV, kind: 'rent' }, deps(off, { env: { ...ENV, OUTSIDE_CLAIM_ENABLED: 'false' } })), '')
  assert.equal(off.rows.length, 0)
  // 69 not applied, no store, a store that throws, an agent on the do-not-contact list
  assert.equal(await claimLinkFor({ agentId: AGENT, conversationId: CONV, kind: 'rent' }, deps(fakeDb({ applied: false }))), '')
  assert.equal(await claimLinkFor({ agentId: AGENT, conversationId: CONV, kind: 'rent' }, { claims: null, env: ENV }), '')
  assert.equal(await claimLinkFor({ agentId: AGENT, conversationId: CONV, kind: 'rent' }, { claims: { create: async () => { throw new Error('db down') } }, env: ENV }), '')
  const stopped = fakeDb()
  assert.equal(await claimLinkFor({ agentId: AGENT2, conversationId: CONV2, kind: 'rent' }, deps(stopped)), '')
  assert.equal(stopped.rows.length, 0)
  // "not applied" is the missing function or table, and nothing else
  for (const code of ['PGRST202', '42883', '42P01', 'PGRST205']) assert.equal(notApplied({ code }), true)
  for (const code of ['P0001', '42501', '23505', undefined]) assert.equal(notApplied({ code }), false)
})

// ---------------------------------------------------------------- claim_check
test('claim_check shows only what Cuna holds: bedrooms, area, rent or sale. Never a name, an address, a price or text', async () => {
  const db = fakeDb(); const token = await linkFor(db, { kind: 'sale' })
  const out = await claimCheck({ token }, deps(db))
  assert.deepEqual(out, { status: 200, json: { ok: true, home: { beds: '2 bed', area: 'Astoria', kind: 'sale' } } })
  assert.doesNotMatch(JSON.stringify(out), /Jane|firm\.example|3,900|Sunny|agent_id|conversation_id|expires/)
  // labels are cleaned on the way out
  const odd = { ...db, check: async (h) => ({ ...(await db.check(h)), beds: '<b>2 bed</b>\r\n', area: 'A'.repeat(200), kind: 'lease' }) }
  const cleaned = (await claimCheck({ token }, deps(odd))).json.home
  assert.equal(cleaned.beds, 'b 2 bed /b'); assert.equal(cleaned.area.length, 60); assert.equal(cleaned.kind, 'rent')
})

test('degrades cleanly: with the switch off both actions are 404; before script 69 the page is told the link cannot be used', async () => {
  const db = fakeDb(); const token = await linkFor(db)
  const offEnv = { ...ENV, OUTSIDE_CLAIM_ENABLED: 'false' }
  assert.deepEqual(await claimCheck({ token }, deps(db, { env: offEnv })), { status: 404, json: { error: 'Not found' } })
  assert.deepEqual(await claimFinish({ token, listingId: LIVE, userId: POSTER, authorized: true }, deps(db, { env: offEnv })), { status: 404, json: { error: 'Not found' } })
  assert.deepEqual(await claimAction('claim_check', { token }, null, deps(db, { env: offEnv })), { status: 404, json: { error: 'Not found' } })
  assert.equal(db.writes.length, 0)
  // 69 not applied (the function is missing) and no store at all
  for (const claims of [fakeDb({ applied: false }), null]) {
    const real = makeClaimToken({ agentId: AGENT, conversationId: CONV }, ENV, NOW).token
    const out = await claimCheck({ token: real }, { claims, env: ENV, now: () => NOW })
    assert.deepEqual([out.status, out.json.ok, out.json.reason], [200, false, 'not_applied'])
    assert.equal(out.json.message, 'This link cannot be used. You can still create an agent account and post your listing.')
    if (claims) assert.equal((await claimFinish({ token: real, listingId: LIVE, userId: POSTER, authorized: true }, { claims, env: ENV, now: () => NOW })).json.reason, 'not_applied')
  }
  // every "no" is one plain sentence, with no dash and no shouting
  for (const [reason, line] of Object.entries(CLAIM_MESSAGES)) {
    assert.ok(line.length > 10 && !/[—–!]/.test(line), reason)
    assert.doesNotMatch(line, /Cuna(?:'s)? (?:is|as) (?:a|your) (?:broker|agent)/i)
  }
})

// ---------------------------------------------------------------- claim_finish and verification
test('the claim NEVER bypasses verification: an unverified poster, a renter, somebody else\'s or a not-live listing are all refused, and nothing is written', async () => {
  const db = fakeDb(); const token = await linkFor(db)
  const tryIt = async (over) => (await claimFinish({ token, listingId: LIVE, userId: POSTER, authorized: true, ...over }, deps(db))).json
  assert.equal((await tryIt({ userId: UNVERIFIED, listingId: DRAFT })).reason, 'not_verified')
  assert.equal((await tryIt({ userId: UNVERIFIED, listingId: LIVE })).reason, 'not_verified')
  assert.equal((await tryIt({ userId: UNVERIFIED })).message, 'Your account has to be verified before a listing can go live.')
  assert.equal((await tryIt({ userId: RENTER })).reason, 'not_poster')
  assert.equal((await tryIt({ userId: 'b0000000-0000-4000-8000-00000000ffff' })).reason, 'not_poster')
  assert.equal((await tryIt({ listingId: THEIRS })).reason, 'not_yours')
  assert.equal((await tryIt({ listingId: 'd0000000-0000-4000-8000-00000000ffff' })).reason, 'not_yours')
  assert.equal((await tryIt({ listingId: OFF })).reason, 'not_live')
  assert.equal((await tryIt({ listingId: OLD })).reason, 'too_old')
  assert.equal((await tryIt({ listingId: 'not-an-id' })).reason, 'error')
  // the tick is required, by the server before the database and by the database again
  for (const authorized of [false, undefined, 'true', 1]) assert.equal((await tryIt({ authorized })).reason, 'not_authorized')
  assert.equal((await claimFinish({ token, listingId: LIVE, userId: '', authorized: true }, deps(db))).status, 401)
  // none of that used the link up or changed anything
  assert.equal(db.rows[0].used_at, null); assert.deepEqual(db.writes, [])
  assert.deepEqual([...db.profiles.get(UNVERIFIED) ? [db.profiles.get(UNVERIFIED).verified] : []], [false])
  assert.equal(db.listings.get(DRAFT).status, 'off_market'); assert.equal(db.listings.get(OFF).status, 'off_market')
  // and the good one still works afterwards
  assert.deepEqual(await tryIt({}), { ok: true })
})

test('the link is tied to its agent: only an account whose confirmed address is the agent\'s, or one at the same firm, can finish it', async () => {
  const db = fakeDb(); const token = await linkFor(db)            // sent to jane@firm.example
  const tryIt = async (userId, listingId) => (await claimFinish({ token, listingId, userId, authorized: true }, deps(db))).json
  // A forwarded email is not enough: a verified poster at another firm, with their own live listing.
  const stranger = await tryIt(OTHER, THEIRS)
  assert.deepEqual([stranger.ok, stranger.reason], [false, 'not_yours'])
  assert.equal(stranger.message, 'This link was sent to a different email address, or that listing is not yours. Sign in with the address the lead came to.')
  // An address that was never confirmed proves nothing.
  assert.equal((await tryIt(UNCONFIRMED, ULIVE)).reason, 'not_yours')
  assert.equal(db.rows[0].used_at, null)
  // A colleague at the same firm (not a free-mail domain) may.
  assert.deepEqual(await tryIt(POSTER, LIVE), { ok: true })
  // A link sent to a gmail address: gmail.com is not a firm. Only that same address works.
  const g = fakeDb(); const gToken = await linkFor(g, { agentId: AGENT3, conversationId: CONV3 })
  const gTry = async (userId, listingId) => (await claimFinish({ token: gToken, listingId, userId, authorized: true }, deps(g))).json
  assert.equal((await gTry(GMAIL_OTHER, GOTHER)).reason, 'not_yours')
  assert.equal((await gTry(POSTER, LIVE)).reason, 'not_yours')
  assert.equal(g.rows[0].used_at, null)
  assert.deepEqual(await gTry(GMAIL_SAME, GLIVE), { ok: true })
  assert.ok(FREE_MAIL.has('gmail.com') && !FREE_MAIL.has('firm.example'))
  // The server passes the account from the sign-in token and adds no rule of its own: the database decides.
  assert.match(read('api/_claim.js'), /claims\.finish\(\{ tokenHash: claimHash\(String\(token\)\.trim\(\)\), userId, listingId, authorized: true \}\)/)
})

test('do-not-contact makes an old link inert: it no longer opens and cannot be finished', async () => {
  const db = fakeDb(); const token = await linkFor(db)
  assert.equal((await claimCheck({ token }, deps(db))).json.ok, true)
  db.agents.get(AGENT).stopped = true                              // "Don't email me again", a bounce, or the firm on the list
  const look = await claimCheck({ token }, deps(db))
  assert.deepEqual([look.status, look.json.ok, look.json.reason, look.json.message], [200, false, 'stopped', 'This link cannot be used.'])
  const done = await claimFinish({ token, listingId: LIVE, userId: POSTER, authorized: true }, deps(db))
  assert.deepEqual([done.json.ok, done.json.reason], [false, 'stopped'])
  assert.equal(db.rows[0].used_at, null); assert.deepEqual(db.writes, [])
  assert.equal(await claimLinkFor({ agentId: AGENT2, conversationId: CONV2, kind: 'rent' }, deps(db)), '', 'and no new link is made for a stopped agent')
  // the browser forgets a link that can never work again
  assert.match(read('src/lib/claim.js'), /const FINAL = \[[^\]]*'stopped'[^\]]*\]/)
})

test('the route checks the signature before it looks anyone up: a made-up or old token costs no sign-in lookup and no database read', async () => {
  const db = fakeDb(); const token = await linkFor(db)
  let asked = 0
  const watched = { ...db, userFromToken: async (t) => { asked++; return db.userFromToken(t) }, check: async (h) => { asked++; return db.check(h) }, finish: async (a) => { asked++; return db.finish(a) } }
  for (const bad of ['c1.' + 'a'.repeat(32) + '.' + 'b'.repeat(32) + '.zz.' + 'c'.repeat(32), token.slice(0, -1) + (token.endsWith('0') ? '1' : '0'), 'x']) {
    for (const action of ['claim_check', 'claim_finish']) {
      const out = await claimAction(action, { token: bad, listing_id: LIVE, authorized: true }, 'token-poster', deps(watched))
      assert.deepEqual([out.status, out.json.ok, out.json.reason], [200, false, 'bad'], action)
    }
  }
  const late = await claimAction('claim_finish', { token, listing_id: LIVE, authorized: true }, 'token-poster', deps(watched, { now: () => NOW + 20 * DAY }))
  assert.equal(late.json.reason, 'expired')
  assert.equal(asked, 0)
  // a real token goes on to the sign-in lookup
  assert.deepEqual((await claimAction('claim_finish', { token, listing_id: LIVE, authorized: true }, 'token-poster', deps(watched))).json, { ok: true })
  assert.ok(asked >= 3)
  const route = read('api/messages.js')
  assert.ok(route.indexOf('const read = readClaimToken(token, env') < route.indexOf('await claims.userFromToken(bearer)'))
})

test('email pieces: buttons and the card are tables Outlook can draw, and a mailto: address is encoded', () => {
  assert.equal(mailButton('https://x.example/a?b=1&c=2', 'Go <now>'),
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 14px"><tr><td bgcolor="#C4714A" style="background:#C4714A;border-radius:10px;padding:12px 24px">'
    + '<a href="https://x.example/a?b=1&amp;c=2" style="display:inline-block;color:#ffffff;font-family:Arial,Helvetica,sans-serif;font-size:15px;font-weight:bold;text-decoration:none">Go &lt;now&gt;</a></td></tr></table>')
  assert.equal(mailButtonQuiet('https://x.example/', 'Quiet'),
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 14px"><tr><td bgcolor="#ffffff" style="background:#ffffff;border:1px solid #C4714A;border-radius:10px;padding:10px 20px">'
    + '<a href="https://x.example/" style="display:inline-block;color:#B0603A;font-family:Arial,Helvetica,sans-serif;font-size:15px;font-weight:bold;text-decoration:none">Quiet</a></td></tr></table>')
  // the padding is on the cell, never on the link
  for (const b of [mailButton('https://x.example/', 'A'), mailButtonQuiet('https://x.example/', 'A')]) assert.doesNotMatch(/<a [^>]*>/.exec(b)[0], /padding|background/)
  const card = mailCard([['From', 'Jane'], ['Empty', ''], ['Home', '2 bed']])
  assert.match(card, /^<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="[^"]*"><tr><td bgcolor="#FBF8F3" style="padding:16px 18px;font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#2C2420">/)
  assert.ok(!card.includes('Empty'))
  // mailto: the part before the @ is encoded, the domain is kept
  assert.equal(mailtoUrl('jane@example.com', 'Re: Hi & bye'), 'mailto:jane@example.com?subject=Re%3A%20Hi%20%26%20bye')
  assert.equal(mailtoUrl('jane+leads@Example.com', 'S'), 'mailto:jane%2Bleads@example.com?subject=S')
  assert.equal(mailtoUrl('50%off@example.com', 'S'), 'mailto:50%25off@example.com?subject=S')
  assert.equal(mailtoUrl('a&b?c=d@example.com', 'S'), 'mailto:a%26b%3Fc%3Dd@example.com?subject=S')
  assert.equal(mailtoUrl('o.' + 'a'.repeat(32) + '.a.' + 'b'.repeat(24) + '@leads.hellocuna.com', 'S'), 'mailto:o.' + 'a'.repeat(32) + '.a.' + 'b'.repeat(24) + '@leads.hellocuna.com?subject=S')
  for (const bad of ['', 'x', '@example.com', 'a b@example.com', 'a@b', 'a@exa mple.com', 'a<b>@example.com', 'a@example.com?cc=x@y.z', 'a"@example.com', null]) assert.equal(mailtoUrl(bad, 'S'), '', String(bad))
})

test('the claim code has no way to publish or verify: it never touches a listing or a profile, and the post form\'s gate is untouched', () => {
  const server = read('api/_claim.js')
  // Three database calls, all functions of 69. No table is read or written directly.
  assert.deepEqual([...server.matchAll(/rpc\('([a-z_]+)'/g)].map(m => m[1]).sort(), ['outside_claim_check', 'outside_claim_create', 'outside_claim_finish'])
  assert.doesNotMatch(server, /db\.from\(|\.insert\(|\.upsert\(|\.delete\(|\.storage\b/)
  assert.doesNotMatch(server.replace(/^\s*\/\/.*$/gm, ''), /status\s*[:=]\s*'active'|verified\s*[:=]\s*true|is_admin/)
  // The browser side asks the server and keeps a token; it holds no database client at all.
  const lib = read('src/lib/claim.js')
  assert.doesNotMatch(lib, /supabase|\.from\(|\.rpc\(/)
  const page = read('src/pages/Claim.jsx')
  assert.doesNotMatch(page, /supabase|\.from\(|\.rpc\(|signUp|fetch\(/)
  // The page's only ways on are the ordinary agent sign-up, sign-in and the post form.
  assert.deepEqual([...new Set([...page.matchAll(/to=\{(ROUTES\.[a-zA-Z]+)/g)].map(m => m[1]))].sort(), ['ROUTES.forBrokers', 'ROUTES.login', 'ROUTES.post', 'ROUTES.registerPro'])
  assert.ok(page.includes('Create your agent account'))
  assert.equal(ROUTES.registerPro, '/register/pro')
  // Sign-up is not changed by a claim: no claim word in either sign-up form or in the verification code.
  for (const f of ['src/pages/RegisterPro.jsx', 'src/components/verify/RegisterProVerify.jsx', 'src/pages/GetVerified.jsx', 'src/lib/verify.js', 'api/_verify.js', 'api/verify.js', 'api/_verify-store.js']) {
    if (existsSync(fileURLToPath(new URL('../' + f, import.meta.url)))) assert.doesNotMatch(read(f), /lib\/claim|_claim\.js|pendingClaim|claimStorage|claim_check|claim_finish|outside_claim|OUTSIDE_CLAIM/, f)
  }
  // The post form: an account that cannot publish still stops at the gate, first, claim or no claim.
  const post = read('src/pages/PostListing.jsx')
  assert.match(post, /async function handleSubmit\(\) \{\n(?:\s*\/\/.*\n)*\s*if \(gate\) return\n/)
  assert.match(post, /const gate = draftGate\(profile, verification, \{ verifyOn: VERIFY_ON, workEmailOn: WORK_EMAIL_ON \}\)/)
  assert.doesNotMatch(post, /gate\s*=\s*claim|claim\s*\?\s*null\s*:\s*gate|!claim\s*&&\s*gate/)
  // The row still starts off market and goes Active only in the write that attaches photos, as before.
  assert.match(post, /status: 'off_market',\n\s*photos: \[\],/)
  assert.match(post, /\.\.\.\(photoUrls\.length > 0 \? \{ status: 'active' \} : \{\}\)/)
  // The claim is told only AFTER the listing is live, and the risk check still runs first.
  assert.ok(post.indexOf('risk = assessListing({') < post.indexOf('await publish(ctx)'))
  assert.equal((post.match(/await tellClaim\(\)/g) || []).length, 2)
  const live = post.indexOf("if (attached[0].status && attached[0].status !== 'active')")
  assert.ok(live > 0 && live < post.indexOf('// Live: tell the renter'))
  // Fill from notes and every other card are still on the page.
  for (const piece of ['<FillFromNotes', '<FairHousingCard', '<RiskNotice', '<ListingCheckup', 'validateListing({ form, photoCount: photos.length })']) assert.ok(post.includes(piece), piece)
})

// ---------------------------------------------------------------- the route
test('the route: claim_check needs no sign-in, claim_finish does; the real handler answers 404 with the switch off', async () => {
  const db = fakeDb(); const token = await linkFor(db)
  assert.equal((await claimAction('claim_check', { token }, null, deps(db))).json.ok, true)
  assert.deepEqual((await claimAction('claim_check', {}, null, deps(db))).status, 400)
  assert.deepEqual((await claimAction('claim_check', { token: { a: 1 } }, null, deps(db))).status, 400)
  const anon = await claimAction('claim_finish', { token, listing_id: LIVE, authorized: true }, null, deps(db))
  assert.deepEqual([anon.status, anon.json.reason], [401, 'sign_in'])
  assert.equal((await claimAction('claim_finish', { token, listing_id: LIVE, authorized: true }, 'made-up', deps(db))).status, 401)
  // The account comes from the sign-in token, never from the request.
  const unverified = await claimAction('claim_finish', { token, listing_id: LIVE, authorized: true, userId: POSTER, user_id: POSTER }, 'token-unverified', deps(db))
  assert.equal(unverified.json.reason, 'not_verified')
  assert.equal((await claimAction('claim_finish', { token, listing_id: LIVE }, 'token-poster', deps(db))).json.reason, 'not_authorized')
  assert.deepEqual((await claimAction('claim_finish', { token, listing_id: LIVE, authorized: true }, 'token-poster', deps(db))).json, { ok: true })
  // The handler itself, with nothing switched on (the test environment sets no flag).
  assert.notEqual(process.env.OUTSIDE_CLAIM_ENABLED, 'true')
  for (const action of ['claim_check', 'claim_finish']) {
    const out = {}
    const res = { setHeader() {}, status(c) { out.status = c; return this }, json(j) { out.json = j; return this }, end() { return this } }
    await handler({ method: 'POST', query: {}, headers: {}, body: { action, token, listing_id: LIVE, authorized: true } }, res)
    assert.deepEqual(out, { status: 404, json: { error: 'Not found' } }, action)
  }
  // No new route file: the two actions live on /api/messages.
  const routes = readdirSync(fileURLToPath(new URL('../api/', import.meta.url))).filter(f => f.endsWith('.js') && !f.startsWith('_'))
  assert.equal(routes.length, 12, routes.join(', '))
  assert.ok(readdirSync(fileURLToPath(new URL('../api/', import.meta.url))).includes('_claim.js'))
  const route = read('api/messages.js')
  assert.ok(route.indexOf("if (req.query?.oa)") < route.indexOf('CLAIM_ACTIONS.includes('), 'the stop link is still answered first, before any flag')
  assert.ok(route.indexOf('CLAIM_ACTIONS.includes(') < route.indexOf("if (!messagingOn()) return res.status(404)"))
  // The secret-looking names stay on the server.
  const client = ['src/lib/claim.js', 'src/pages/Claim.jsx'].map(read).join('\n')
  assert.deepEqual([...new Set(client.match(/VITE_[A-Z_]+/g))], ['VITE_OUTSIDE_CLAIM_ENABLED'])
  assert.ok(!/SECRET|SERVICE_ROLE|API_KEY/.test(client))
})

// ---------------------------------------------------------------- /claim
test('/claim is a public page inside the existing routes, in no menu, not indexed, and "Page not found" with the switch off', () => {
  assert.equal(ROUTES.claim, '/claim')
  assert.ok(PUBLIC_PATHS.includes('/claim')); assert.equal(isPublicPath('/claim'), true); assert.equal(isQuietPath('/claim'), false)
  assert.equal(groupFor('/claim'), 'guides')
  const main = read('src/main.jsx')
  assert.match(main, /<Route path=\{ROUTES\.claim\} element=\{<Claim \/>\} \/>/)
  assert.ok(read('src/routes/guides.js').includes("export { default as Claim } from '../pages/Claim'"))
  assert.ok(read('src/routes/index.js').includes("export const Claim = page('guides', 'Claim')"))
  // not indexed: the X-Robots-Tag rule covers /claim and whatever follows it
  const rule = JSON.parse(read('vercel.json')).headers.find(h => h.headers.some(x => x.key === 'X-Robots-Tag' && x.value === 'noindex'))
  const noindex = new RegExp('^' + rule.source.replace('(/.*)?', '(/.*)?') + '$')
  for (const p of ['/claim', '/claim/']) assert.ok(noindex.test(p), p)
  for (const p of ['/', '/feed', '/for-brokers', '/claims-desk', '/listing/1', '/register/pro']) assert.ok(!noindex.test(p), p)
  // every existing API route still has its entry, and no rewrite was added for the page
  const vercel = JSON.parse(read('vercel.json'))
  assert.equal(Object.keys(vercel.functions).length, 12); assert.equal(vercel.rewrites.length, 4)
  // not in any menu, footer or the sitemap
  const nav = read('src/lib/nav.js')
  assert.equal((nav.match(/ROUTES\.claim/g) || []).length, 0)
  for (const f of ['src/lib/landingContent.js', 'scripts/prerender-static.mjs', 'scripts/prerender-sitemap.mjs', 'public/sitemap.xml', 'public/robots.txt']) {
    if (existsSync(fileURLToPath(new URL('../' + f, import.meta.url)))) assert.doesNotMatch(read(f), /\/claim\b/, f)
  }
  const page = read('src/pages/Claim.jsx')
  assert.match(page, /export default function Claim\(\) \{\n\s*if \(!CLAIM_ON\) return <NotFound \/>\n/)
  // the token leaves the address bar once it has been read
  assert.match(page, /window\.history\.replaceState\(window\.history\.state, '', ROUTES\.claim\)/)
  assert.ok(page.indexOf('replaceState') < page.indexOf('checkClaim(token)'))
  // the token is read from the fragment, never from the query string
  assert.ok(page.includes("new URLSearchParams(window.location.hash.replace(/^#/, '')).get('t')"))
  assert.doesNotMatch(page, /location\.search/)
  assert.match(read('api/_claim.js'), /`\$\{baseUrl\(env\)\}\$\{CLAIM_PATH\}#t=\$\{token\}`/)
  assert.equal((page.match(/\{POST_NOTE\}/g) || []).length, 1, 'said once, as the third step')
  assert.ok(page.includes('Create your agent account with the email address this lead came to.'))
  assert.match(read('docs/OPERATIONS.md'), /click tracking/i)
  // it shows the three things Cuna holds and nothing from another site
  assert.ok(page.includes('{homeLine(state.home)}'))
  assert.doesNotMatch(page, /listing_url|<img|photos\s*[:=[]|description\s*[:=]|source_url/i)
  assert.ok(!page.includes('—') && !/Cuna(?:'s)? (?:is|as) (?:a|your) (?:broker|agent)/i.test(page))
})

// ---------------------------------------------------------------- what the browser keeps
function fakeStorage() {
  const m = new Map()
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)) }, removeItem: k => { m.delete(k) }, keys: () => [...m.keys()], raw: m }
}
const blocked = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') }, removeItem() { throw new Error('blocked') } }
const TOKEN = makeClaimToken({ agentId: AGENT, conversationId: CONV }, ENV, NOW).token

test('the token rides through sign-up in this browser only: one key, forgotten after 14 days, at sign-out and when it is finished', () => {
  const s = fakeStorage()
  assert.equal(rememberClaim(s, { token: TOKEN, home: { beds: '2 bed', area: 'Astoria', kind: 'rent', price: '$3,900/mo', description: 'Sunny', photos: ['x'] } }, NOW), true)
  assert.deepEqual(s.keys(), [CLAIM_KEY]); assert.equal(CLAIM_KEY, 'cuna_claim')
  assert.deepEqual(pendingClaim(s, NOW + DAY), { token: TOKEN, home: { beds: '2 bed', area: 'Astoria', kind: 'rent' }, listingId: '', authorized: false })
  assert.doesNotMatch(s.raw.get(CLAIM_KEY), /3,900|Sunny|photos/, 'only the three things Cuna holds are kept')
  assert.equal(CLAIM_KEEP_DAYS, 14)
  assert.equal(pendingClaim(s, NOW + 15 * DAY), null); assert.deepEqual(s.keys(), [], 'an old one is removed')
  // not a token: nothing is kept
  for (const bad of ['', 'x', null, TOKEN + '!', '<script>']) assert.equal(rememberClaim(s, { token: bad, home: {} }, NOW), false)
  assert.deepEqual(s.keys(), [])
  // the listing posted for it, and the tick
  rememberClaim(s, { token: TOKEN, home: { beds: 'Studio', kind: 'sale' } }, NOW)
  assert.equal(attachListing(s, 'not-an-id'), false)
  assert.equal(attachListing(s, LIVE), true)
  assert.deepEqual(pendingClaim(s, NOW), { token: TOKEN, home: { beds: 'Studio', area: '', kind: 'sale' }, listingId: LIVE, authorized: true })
  // opening the same link again keeps that
  rememberClaim(s, { token: TOKEN, home: { beds: 'Studio', kind: 'sale' } }, NOW + DAY)
  assert.equal(pendingClaim(s, NOW + DAY).listingId, LIVE)
  // another link never takes the place of a claim whose listing is already posted
  const other = makeClaimToken({ agentId: AGENT2, conversationId: CONV2 }, ENV, NOW).token
  assert.equal(rememberClaim(s, { token: other, home: { beds: '5 bed' } }, NOW + DAY), false)
  assert.deepEqual(pendingClaim(s, NOW + DAY), { token: TOKEN, home: { beds: 'Studio', area: '', kind: 'sale' }, listingId: LIVE, authorized: true })
  // ...but it does replace one that has no listing yet, and one that has run out
  forgetClaim(s); rememberClaim(s, { token: TOKEN, home: {} }, NOW)
  assert.equal(rememberClaim(s, { token: other, home: {} }, NOW + DAY), true)
  assert.equal(pendingClaim(s, NOW + DAY).token, other)
  attachListing(s, LIVE)
  assert.equal(rememberClaim(s, { token: TOKEN, home: {} }, NOW + 20 * DAY), true, 'the kept one is older than 14 days')
  assert.equal(pendingClaim(s, NOW + 20 * DAY).listingId, '')
  forgetClaim(s); assert.deepEqual(s.keys(), [])
  // blocked storage breaks nothing
  assert.doesNotThrow(() => { rememberClaim(blocked, { token: TOKEN, home: {} }); pendingClaim(blocked); attachListing(blocked, LIVE); forgetClaim(blocked); forgetClaim(null) })
  assert.equal(pendingClaim(null), null)
  // sign-out forgets it; it is never put in the database
  assert.match(read('src/context/AuthContext.jsx'), /if \(event === 'SIGNED_OUT'\) \{ forgetPlace\(browserStorage\(\)\); forgetClaim\(browserStorage\(\)\) \}/)
  assert.doesNotMatch(read('src/lib/claim.js'), /sessionStorage|supabase/)
})

test('the post form is filled with bedrooms and rent or sale only; the area is a hint, never a field', () => {
  assert.deepEqual(claimPrefill({ beds: '2 bed', area: 'Astoria', kind: 'rent' }), { listing_type: 'rent', bedrooms: '2' })
  assert.deepEqual(claimPrefill({ beds: 'Studio', area: 'Chelsea', kind: 'sale' }), { listing_type: 'sale', bedrooms: '0' })
  assert.deepEqual(claimPrefill({ beds: '', area: 'Harlem', kind: 'rent' }), { listing_type: 'rent' })
  assert.deepEqual(claimPrefill({}), { listing_type: 'rent' })
  // whatever else is handed in, nothing more comes out
  const loaded = { beds: '3 bed', area: '350 W 42nd St Apt 12B', kind: 'sale', address: '350 W 42nd St', price: '850000', description: 'Sunny', photos: ['https://other.example/1.jpg'], neighborhood: 'Midtown', source_url: 'https://other.example/1' }
  const patch = claimPrefill(loaded)
  assert.deepEqual(Object.keys(patch).sort(), ['bedrooms', 'listing_type'])
  assert.deepEqual(Object.keys(cleanHome(loaded)).sort(), ['area', 'beds', 'kind'])
  for (const [beds, field] of [['1 bed', '1'], ['10 bed', '10'], ['2 BR', '2'], ['4 bd', '4'], ['studio', '0'], ['2', ''], ['Loft', ''], ['99 bed', ''], ['two bed', ''], ['<b>2 bed', '']]) assert.equal(bedsToField(beds), field, beds)
  assert.equal(homeLine({ beds: '2 bed', area: 'Astoria', kind: 'rent' }), '2 bed in Astoria, for rent')
  assert.equal(homeLine({ beds: 'Studio', area: '', kind: 'sale' }), 'Studio, for sale')
  assert.equal(homeLine({}), 'A home for rent')
  // In the form: applied to a NEW form only, shown as a note, and the tick is required.
  const post = read('src/pages/PostListing.jsx')
  assert.match(post, /useState\(draft0 \|\| \(claim \? \{ \.\.\.EMPTY_FORM, \.\.\.claimPrefill\(claim\.home\) \} : EMPTY_FORM\)\)/)
  assert.match(post, /if \(!CLAIM_ON\) return null\n/)
  assert.ok(post.includes('The lead was about: {homeLine(claim.home)}. {POST_NOTE}'))
  // A draft that was already under way is never tied to the lead silently: the note asks.
  assert.match(post, /const \[claimUsed, setClaimUsed\] = useState\(!draft0\)\n\s*const leadClaim = claim && claimUsed \? claim : null/)
  assert.match(post, /\{claim && !claimUsed && !savedId && !posted && \(\n\s*<Notice tone="brand" role="status" title="Is this draft the home from your lead\?">/)
  assert.ok(post.includes('<Button variant="secondary" size="sm" onClick={() => setClaimUsed(true)}>Use this for the lead</Button>'))
  assert.ok(post.includes('<Button variant="text" size="sm" onClick={() => setClaim(null)}>This is a different home</Button>'))
  // Until then nothing of the claim applies: no tick, no attach, no finish.
  assert.match(post, /if \(leadClaim\) attachListing\(claimStorage\(\), listing\.id\)/)
  assert.match(post, /async function tellClaim\(\) \{\n\s*if \(!leadClaim\) return/)
  assert.match(post, /\{!gate && leadClaim && \(\n\s*<FormCard title="Your right to advertise this home">/)
  assert.doesNotMatch(post, /if \(claim\) attachListing|if \(!claim\) return|if \(claim && !claimAuth\)/)
  assert.equal(POST_NOTE, 'Add the address, your photos and your description.')
  assert.equal(AUTHORIZED_LABEL, 'I am authorized to advertise this home')
  assert.match(post, /if \(leadClaim && !claimAuth\) \{\n\s*toast\.error\(`Tick "\$\{AUTHORIZED_LABEL\}" first\.`\)\n\s*return\n/)
  assert.match(post, /<input type="checkbox" required checked=\{claimAuth\} onChange=\{e => setClaimAuth\(e\.target\.checked\)\} \/>\n\s*<span>\{AUTHORIZED_LABEL\}<\/span>/)
  // neither the area nor anything else of the claim is written into a listing column
  assert.doesNotMatch(post, /neighborhood:\s*claim|address:\s*claim|description:\s*claim|photos:\s*claim|source_url:\s*claim/)
  assert.doesNotMatch(read('src/components/post/listingColumns.js'), /claim/i)
})

test('finishing from the browser: only with a listing and the tick, signed in; a link that can never work is forgotten, one that may is kept', async () => {
  // The flag is off under plain Node, so the real functions do nothing here...
  const s = fakeStorage()
  rememberClaim(s, { token: TOKEN, home: {} }, Date.now()); attachListing(s, LIVE)
  let called = 0
  const fetcher = async () => { called++; return { status: 200, json: async () => ({ ok: true }) } }
  assert.deepEqual(await finishClaim(s, { accessToken: 't', fetcher }), { ok: false, reason: 'off' })
  assert.deepEqual(await checkClaim(TOKEN, { fetcher }), { ok: false, reason: 'off', message: 'This link cannot be used.' })
  assert.equal(called, 0, 'with the switch off the browser asks the server nothing')
  assert.ok(pendingClaim(s), 'and forgets nothing')
  // ...and the rules are read from the file.
  const lib = read('src/lib/claim.js')
  assert.match(lib, /if \(!claim \|\| !claim\.listingId \|\| !claim\.authorized\) return \{ ok: false, reason: 'nothing' \}/)
  assert.match(lib, /if \(!accessToken\) return \{ ok: false, reason: 'sign_in' \}/)
  assert.match(lib, /const FINAL = \['used', 'expired', 'unknown', 'bad', 'stopped', 'not_applied', 'too_old', 'not_yours', 'not_poster'\]/)
  assert.doesNotMatch(/const FINAL = \[[^\]]*\]/.exec(lib)[0], /not_live|not_verified|error|sign_in/, 'not live yet, not verified yet or a network failure keeps the claim for later')
  assert.match(lib, /if \(out\.ok \|\| FINAL\.includes\(out\.reason\)\) forgetClaim\(storage\)/)
  // The Dashboard asks again for a listing that was not live when it was posted.
  assert.match(read('src/pages/PosterDashboard.jsx'), /if \(!CLAIM_ON \|\| !pendingClaim\(claimStorage\(\)\)\?\.listingId\) return/)
})

// ---------------------------------------------------------------- the renter's line, the admin's counts
test('"This home is now on Cuna": one line with a link to /listing/:id, only with the switch on and only when the database says so', () => {
  assert.equal(NOW_ON_CUNA, 'This home is now on Cuna')
  const lib = read('src/lib/outside.js')
  assert.match(lib, /export async function outsideListingLink\(conversationId\) \{\n\s*if \(!OUTSIDE_ON \|\| !CLAIM_ON \|\| !conversationId\) return ''/)
  assert.match(lib, /supabase\.rpc\('my_outside_listing_links'\)/)
  assert.match(lib, /if \(error \|\| !Array\.isArray\(data\)\) return ''/, 'before script 69 the function is missing: no line')
  const thread = read('src/components/OutsideThread.jsx')
  assert.ok(thread.includes('{cunaListing && <p className="ms-day"><Link to={`/listing/${cunaListing}`} className="ms-on-cuna">{NOW_ON_CUNA}</Link></p>}'))
  // a new read function: nothing that script 57 created is called differently
  assert.match(lib, /supabase\.rpc\('my_outside_conversations'\)/)
  // /admin: three counts, and only if the stats function answers
  assert.match(lib, /export async function adminOutsideClaimStats\(\) \{\n\s*if \(!CLAIM_ON\) return null/)
  const admin = read('src/components/admin/AdminOutside.jsx')
  assert.match(admin, /\{claims && \(\n\s*<Card padding="sm" className="ad-section">\n\s*<h2 className="ad-section-title">Add your photos<\/h2>/)
  for (const label of ['Links made', 'Used (home now on Cuna)', 'Ran out unused']) assert.ok(admin.includes(`label="${label}"`), label)
  // the card reads three numbers and nothing else
  assert.deepEqual([.../\{claims && \([\s\S]*?\n {6}\)\}/.exec(admin)[0].matchAll(/claims\.([a-z_]+)/g)].map(m => m[1]), ['created', 'used', 'expired'])
})

// ---------------------------------------------------------------- the words
test('policy text: section 5C is drawn only with the claim switch on, and the two pages say what docs/claim-listing-policy.md says', () => {
  const doc = read('docs/claim-listing-policy.md')
  const flat = (t) => t.replace(/\s+/g, ' ')
  for (const f of ['src/pages/Privacy.jsx', 'src/pages/Terms.jsx']) {
    const page = read(f)
    assert.ok(page.includes("import { CLAIM_ON } from '../lib/claim'"), f)
    const section = /\{OUTSIDE_ON && CLAIM_ON && \(\n([\s\S]*?)\n {10}\)\}/.exec(page)
    assert.ok(section, f + ': 5C sits behind both switches')
    assert.equal((page.match(/5C\./g) || []).length, 1, f)
    assert.ok(page.indexOf('5B. Messages to agents who are not on Cuna') < page.indexOf('5C.'), f)
    // every sentence of the page's 5C is in the doc, word for word
    const words = flat(section[1].replace(/<\/?(strong|P|UL|li|H|>)[^>]*>|<>|<\/>/g, ' '))
    for (const sentence of words.split(/(?<=[.:]) (?=[A-Z"])/).map(x => x.trim()).filter(x => x.length > 25)) {
      assert.ok(flat(doc.replace(/^> ?-? ?/gm, '').replace(/\*\*/g, '')).includes(sentence), f + ' is not in the doc: ' + sentence)
    }
    assert.ok(!section[1].includes('—'))
    assert.doesNotMatch(section[1], /Cuna(?:'s)? (?:is|as) (?:a|your) (?:broker|agent)\b/i)
  }
  assert.ok(doc.includes('**Status: a draft for a lawyer\'s read. Not reviewed.**'))
  // 5B and the one line about Cuna in the email were not reworded.
  assert.ok(read('api/_outside.js').includes('`Cuna, an AI home-finder for New York City, passed this on for ${name} at no cost to either of you. Cuna is not ${name === \'them\' ? \'their\' : name + "\'s"} agent or broker.`'))
  assert.ok(read('docs/outside-messaging-policy.md').includes('> **What the agent receives.** Your name, your message, and a link to the'))
})

test('CLAUDE.md and the docs name the switch, the script and the rules', () => {
  const claude = read('CLAUDE.md')
  assert.match(claude, /\| Add your photos \(an outside agent claims a listing\) \| OUTSIDE_CLAIM_ENABLED \| VITE_OUTSIDE_CLAIM_ENABLED \|/)
  assert.ok(claude.includes('69-claim-listing.sql'))
  for (const f of ['docs/messaging-web-listings.md', 'docs/OPERATIONS.md', 'docs/launch-build-progress.md']) {
    const text = read(f)
    assert.ok(text.includes('OUTSIDE_CLAIM_ENABLED'), f); assert.ok(text.includes('69-claim-listing'), f)
  }
})
