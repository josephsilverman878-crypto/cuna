// Brokerage invitations, the principal broker role and listing agents
// (70-brokerage-invites-colisting.sql): the pure rules, the invitation
// link's token, what happens while script 70 is not applied, and what the
// listing page may show. No network, no database.  Run: npm run test:team
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import {
  MAX_LISTING_AGENTS, MISSING_KEY, NOT_APPLIED,
  isMissingFunction, createTeamCaller,
  isPrincipal, roleLabel, canInvite, inviteEmailProblem, canAcceptInvite, holdsBrokerLicense, canOfferPrincipal,
  canRemoveMember, canLeave, memberLicenseLine, stateBrokerageCheck, stateBrokerageNote,
  canBeListingAgent, listingAgentsFull, shownListingAgents, withCoListings, ownerWord,
  cleanRequests, requestCount, attentionItems, inviteNoteText,
  INVITE_KEY, cleanInviteToken, inviteLink, inviteTokenFromHash, takeInviteFromLocation, keepInvite, keptInvite, forgetInvite, forgetAfterClaim,
} from '../src/lib/teamRules.js'
import * as tokenFile from '../src/lib/inviteToken.js'

const root = new URL('../', import.meta.url).pathname
const read = p => readFileSync(join(root, p), 'utf8')
function walk(dir, out = []) {
  for (const name of readdirSync(join(root, dir))) {
    const p = dir + '/' + name
    if (statSync(join(root, p)).isDirectory()) walk(p, out)
    else if (/\.(jsx?|mjs)$/.test(name)) out.push(p)
  }
  return out
}
function fakeStorage(initial = {}) {
  const m = new Map(Object.entries(initial))
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), size: () => m.size }
}

const TOKEN = 'a'.repeat(32) + '0123456789abcdef'.repeat(2)
const VERIFIED = { id: 'u1', role: 'poster', verified: true }
const UNVERIFIED = { id: 'u2', role: 'poster', verified: false }
const RENTER = { id: 'u3', role: 'renter', verified: false }
const PRINCIPAL = { user_id: 'u1', role: 'owner', verified: true }
const BROKER = { user_id: 'b', role: 'agent', verified: true, license_source: 'state', license_type: 'LIMITED LIABILITY BROKER', state_business_name: 'SILVER LINE REALTY GROUP NY LLC' }
const SALES = { user_id: 's', role: 'agent', verified: true, license_source: 'state', license_type: 'REAL ESTATE SALESPERSON', state_business_name: 'OTHER FIRM INC' }
const ASSOCIATE = { user_id: 'a', role: 'agent', verified: true, license_source: 'state', license_type: 'ASSOCIATE BROKER' }

// The 19 functions of script 70 the browser may call.
const FUNCTIONS_70 = [
  'brokerage_team_v2', 'brokerage_invite', 'brokerage_invite_relink', 'brokerage_invite_cancel', 'brokerage_invite_respond',
  'brokerage_invite_peek', 'brokerage_invite_claim', 'brokerage_invite_confirm', 'brokerage_leave',
  'brokerage_principal_offer', 'brokerage_principal_cancel', 'brokerage_principal_respond',
  'my_team_requests', 'listing_agents_manage', 'listing_agent_add', 'listing_agent_remove', 'listing_agent_respond',
  'listing_agents_public', 'agent_colistings',
]

// ---------------------------------------------------------------- script 70 not applied
test('"script 70 is missing" means PGRST202, or the called function itself named as not found; nothing else', () => {
  assert.equal(isMissingFunction({ code: 'PGRST202', message: 'Could not find the function public.brokerage_team_v2 without parameters in the schema cache' }, 'brokerage_team_v2'), true)
  assert.equal(isMissingFunction({ code: 'PGRST202' }), true)
  // No code, but the message names the function that was called.
  assert.equal(isMissingFunction({ message: 'Could not find the function public.my_team_requests in the schema cache' }, 'my_team_requests'), true)
  assert.equal(isMissingFunction({ code: '42883', message: 'function public.my_team_requests() does not exist' }, 'my_team_requests'), true)
  // A helper INSIDE a function that exists is gone: a real failure, never "missing".
  assert.equal(isMissingFunction({ code: '42883', message: 'function public.team_my_email() does not exist' }, 'my_team_requests'), false)
  assert.equal(isMissingFunction({ code: '42883', message: 'operator does not exist: uuid = text' }, 'brokerage_invite'), false)
  assert.equal(isMissingFunction({ code: '42883', message: 'function public.my_team_requests() does not exist' }), false, 'without the called name, 42883 says nothing')
  assert.equal(isMissingFunction({ message: 'Could not find the function public.other_thing in the schema cache' }, 'my_team_requests'), false)
  // A longer name that starts with the called one is another function.
  assert.equal(isMissingFunction({ code: '42883', message: 'function public.brokerage_invite_claim(text) does not exist' }, 'brokerage_invite'), false)
  // Anything else is a real answer: a refusal, a network failure, nothing.
  assert.equal(isMissingFunction({ code: 'P0001', message: 'Only the team owner can invite.' }, 'brokerage_invite'), false)
  assert.equal(isMissingFunction({ code: '42501', message: 'permission denied for function brokerage_invite' }, 'brokerage_invite'), false)
  assert.equal(isMissingFunction({ message: 'Failed to fetch' }, 'brokerage_invite'), false)
  assert.equal(isMissingFunction(null, 'x'), false)
  assert.equal(isMissingFunction({ message: 'function .* does not exist' }, '.*'), false, 'the name is never used as a pattern')
})

test('with script 70 missing: one request, then every call answers "not there" without asking', async () => {
  let asked = 0
  const storage = fakeStorage()
  const call = createTeamCaller(async () => { asked += 1; return { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } } }, { storage, now: () => 1_000_000 })
  const first = await call('brokerage_team_v2')
  assert.deepEqual(first, { data: null, error: NOT_APPLIED, missing: true })
  for (const fn of FUNCTIONS_70) assert.equal((await call(fn, {})).missing, true, fn)
  assert.equal(asked, 1, 'only the first call reached the database')
  assert.equal(storage.getItem(MISSING_KEY), '1000000')

  // Another page load in the same tab within ten minutes does not ask either.
  let again = 0
  const soon = createTeamCaller(async () => { again += 1; return { data: 1, error: null } }, { storage, now: () => 1_000_000 + 9 * 60 * 1000 })
  assert.equal((await soon('my_team_requests')).missing, true)
  assert.equal(again, 0)
  // After ten minutes it asks again, finds the script applied, and forgets.
  const later = createTeamCaller(async () => { again += 1; return { data: { invites: [] }, error: null } }, { storage, now: () => 1_000_000 + 11 * 60 * 1000 })
  assert.deepEqual(await later('my_team_requests'), { data: { invites: [] }, error: null, missing: false })
  assert.equal(again, 1)
  assert.equal(storage.getItem(MISSING_KEY), null)
})

test('a refusal or a dropped connection is passed on, and is never remembered as "missing"', async () => {
  const refusal = { code: 'P0001', message: 'That agent already belongs to a team.' }
  const answers = [{ data: null, error: refusal }, null, { data: 'ok', error: null }]
  const call = createTeamCaller(async () => { const a = answers.shift(); if (a === null) throw new TypeError('Failed to fetch'); return a }, { storage: fakeStorage() })
  assert.deepEqual(await call('brokerage_invite', {}), { data: null, error: refusal, missing: false })
  const dropped = await call('brokerage_invite', {})
  assert.equal(dropped.missing, false)
  assert.match(dropped.error.message, /Failed to fetch/)
  assert.deepEqual(await call('brokerage_invite_claim', {}), { data: 'ok', error: null, missing: false })
  // A 42883 from inside a function that exists is passed on as a failure, and nothing is remembered.
  let asked = 0
  const inner = { code: '42883', message: 'function public.team_my_email() does not exist' }
  const store = fakeStorage()
  const broken = createTeamCaller(async () => { asked += 1; return { data: null, error: inner } }, { storage: store })
  assert.deepEqual(await broken('my_team_requests'), { data: null, error: inner, missing: false })
  assert.equal((await broken('brokerage_team_v2')).missing, false)
  assert.equal(asked, 2)
  assert.equal(store.getItem(MISSING_KEY), null)
  // No storage at all (private mode) still works.
  const bare = createTeamCaller(async () => ({ data: 2, error: null }))
  assert.equal((await bare('x')).data, 2)
})

test('teamInvites.js is the only file in src/ that names a function of script 70, and it reads no table', () => {
  const lib = read('src/lib/teamInvites.js')
  for (const fn of FUNCTIONS_70) assert.ok(lib.includes(`'${fn}'`), 'teamInvites.js does not call ' + fn)
  assert.ok(!lib.includes('.from('), 'every read and write is a function, never a table')
  assert.match(lib, /const call = createTeamCaller\(/)
  for (const f of walk('src')) {
    if (f === 'src/lib/teamInvites.js') continue
    const code = read(f)
    for (const fn of FUNCTIONS_70) {
      if (fn === 'brokerage_invite') continue   // a prefix of the others
      assert.ok(!new RegExp(`['"\`]${fn}['"\`]`).test(code), `${f} names ${fn}`)
    }
    for (const table of ['brokerage_invites', 'brokerage_principal_offers', 'listing_agents']) {
      assert.ok(!code.includes(`from('${table}')`), `${f} reads ${table} directly`)
    }
  }
})

test('before script 70 the pages are the old ones', () => {
  const team = read('src/pages/Team.jsx')
  // The old roster and the old "Add an agent" are still there, used when 70 is missing.
  assert.match(team, /if \(v2\.missing\) \{\s*\(\{ data, error \} = await myTeam\(\)\)\s*setHas70\(false\); setExt\(null\)/)
  assert.match(team, /\{has70 && isOwner \? \(\s*<TeamInvites [^\n]*\/>\s*\) : isOwner \? \(\s*<form className="pd-form-row" onSubmit=\{add\} noValidate>/)
  assert.ok(team.includes("await addMember(email)"), 'the old add path is kept for a database without script 70')
  assert.ok(team.includes('{roleLabel(m, { has70 })}'))
  // Every new control on the page is behind has70.
  for (const control of ['setHanding(m)', 'setLeaving(true)', 'removeMyName(row)', 'takeBackOffer']) {
    const at = team.lastIndexOf(control)
    assert.ok(at > 0, control)
    assert.ok(team.lastIndexOf('{has70 &&', at) > 0 && at - team.lastIndexOf('{has70 &&', at) < 900, control + ' is not behind has70')
  }
  // The help text is true before and after scripts 70 and 72: the broker invites, nobody is "added".
  assert.ok(read('src/lib/helpContent.js').includes("A brokerage’s broker invites verified agents, then sees and updates every team listing in Team (Dashboard, then More). Leads still go to the agent who posted."))
  assert.ok(!read('src/lib/helpContent.js').includes('adds verified agents by email'))
  // The old lib file still calls the old function; nothing was taken out of it.
  assert.match(read('src/lib/teams.js'), /supabase\.rpc\('brokerage_add_member', \{ p_email: email\.trim\(\) \}\)/)

  // The Dashboard list, the Edit listing card and the sign-up note draw nothing without data.
  assert.match(read('src/components/team/TeamRequests.jsx'), /if \(!items\?\.length\) return null/)
  assert.match(read('src/components/team/ListingAgentsSection.jsx'), /if \(!data \|\| !data\.on_team\) return null/)
  assert.match(read('src/components/team/InviteNote.jsx'), /if \(!text\) return null/)
  assert.deepEqual(attentionItems(null, { profile: VERIFIED }), [])
  assert.deepEqual(cleanRequests(undefined), { invites: [], principal_offers: [], listing_requests: [], listed_on: [] })
  assert.equal(requestCount(null), 0)
  // The listing page and the agent page fall back to "nobody" and "nothing".
  const lib = read('src/lib/teamInvites.js')
  assert.match(lib, /export async function listingAgentsShown\(listingId, posterId\) \{\s*if \(!listingId\) return \[\]\s*const \{ data, error \} = await call\('listing_agents_public', \{ p_ids: \[listingId\] \}\)\s*if \(error\) return \[\]/)
  assert.match(lib, /return error \|\| !Array\.isArray\(data\) \? \[\] : data/)
})

// ---------------------------------------------------------------- who may invite and accept
test('only a verified principal broker invites', () => {
  assert.equal(canInvite({ me: PRINCIPAL, profile: VERIFIED }), true)
  assert.equal(canInvite({ me: { ...PRINCIPAL, role: 'agent' }, profile: VERIFIED }), false)
  assert.equal(canInvite({ me: PRINCIPAL, profile: UNVERIFIED }), false)
  assert.equal(canInvite({ me: null, profile: VERIFIED }), false)
  assert.equal(canInvite({ me: PRINCIPAL, profile: RENTER }), false)
  assert.equal(isPrincipal({ role: 'owner' }), true)
  assert.equal(isPrincipal({ role: 'agent' }), false)
  // "Owner" until script 70 answers; then "Principal broker" only with a
  // broker license on the State's record, otherwise "Team owner".
  assert.equal(roleLabel({ role: 'owner' }), 'Owner')
  assert.equal(roleLabel({ ...BROKER, role: 'owner' }), 'Owner', 'before script 70 nobody is called principal broker')
  assert.equal(roleLabel({ ...BROKER, role: 'owner' }, { has70: true }), 'Principal broker')
  assert.equal(roleLabel({ ...SALES, role: 'owner' }, { has70: true }), 'Team owner')
  assert.equal(roleLabel({ role: 'owner', license_source: 'typed', license_type: 'broker' }, { has70: true }), 'Team owner', 'a typed type is not a license on record')
  assert.equal(roleLabel({ ...BROKER, role: 'owner', broker_license: false }, { has70: true }), 'Team owner', 'the database decides')
  assert.equal(roleLabel({ role: 'agent' }), 'Agent')
  assert.equal(roleLabel({ ...BROKER }, { has70: true }), 'Agent')
  assert.equal(ownerWord({ ...BROKER, role: 'owner' }, { has70: true }), 'principal broker')
  assert.equal(ownerWord({ ...SALES, role: 'owner' }, { has70: true }), 'team owner')
  assert.equal(ownerWord({ ...BROKER, role: 'owner' }), 'team owner')
  assert.equal(ownerWord(undefined, { has70: true }), 'team owner')

  assert.equal(inviteEmailProblem('', 'me@x.com'), 'Enter their email address.')
  assert.equal(inviteEmailProblem('sam', 'me@x.com'), 'Enter a full email address.')
  assert.equal(inviteEmailProblem('sam@firm', 'me@x.com'), 'Enter a full email address.')
  assert.equal(inviteEmailProblem(' ME@x.com ', 'me@x.com'), 'That is your own email.')
  assert.equal(inviteEmailProblem('sam@silverline.example', 'me@x.com'), '')
})

test('an invitation is accepted only by a verified agent or owner account on no team; unverified never', () => {
  assert.deepEqual(canAcceptInvite({ profile: VERIFIED, invite: { blocker: null } }), { ok: true, reason: '' })
  assert.equal(canAcceptInvite({ profile: UNVERIFIED, invite: {} }).ok, false)
  assert.match(canAcceptInvite({ profile: UNVERIFIED, invite: {} }).reason, /Get verified first/)
  // The database's word wins even when the browser's copy of the profile is stale.
  assert.equal(canAcceptInvite({ profile: VERIFIED, invite: { blocker: 'unverified' } }).ok, false)
  assert.equal(canAcceptInvite({ profile: VERIFIED, invite: { blocker: 'on_team' } }).ok, false)
  assert.equal(canAcceptInvite({ profile: VERIFIED, onTeam: true, invite: {} }).ok, false)
  // A link made for another address: not until the team owner confirms.
  assert.equal(canAcceptInvite({ profile: VERIFIED, invite: { blocker: 'needs_confirm' } }).ok, false)
  assert.match(canAcceptInvite({ profile: VERIFIED, invite: { blocker: 'needs_confirm' } }).reason, /another email address\. The team owner must confirm it is you/)
  assert.equal(canAcceptInvite({ profile: RENTER, invite: {} }).ok, false)
  assert.match(canAcceptInvite({ profile: RENTER, invite: {} }).reason, /agent or owner account/)
  assert.equal(canAcceptInvite({}).ok, false)
})

// ---------------------------------------------------------------- the principal broker role
test('the role is offered only by the principal broker, only to a verified member with a broker license', () => {
  assert.equal(holdsBrokerLicense(BROKER), true)
  assert.equal(holdsBrokerLicense({ license_source: 'state', license_type: 'INDIVIDUAL BROKER' }), true)
  assert.equal(holdsBrokerLicense({ license_source: 'state', license_type: 'CORPORATE BROKER' }), true)
  assert.equal(holdsBrokerLicense(SALES), false)
  assert.equal(holdsBrokerLicense(ASSOCIATE), false, 'an associate broker works under a broker')
  // Typed at sign-up (no State record): never, not even the "broker" choice.
  assert.equal(holdsBrokerLicense({ license_source: 'typed', license_type: 'broker' }), false)
  assert.equal(holdsBrokerLicense({ license_type: 'broker' }), false)
  assert.equal(holdsBrokerLicense({ license_source: 'typed', license_type: 'associate_broker' }), false)
  assert.equal(holdsBrokerLicense({ license_source: 'typed', license_type: 'salesperson' }), false)
  assert.equal(holdsBrokerLicense({ license_source: 'typed', license_type: 'owner' }), false)
  assert.equal(holdsBrokerLicense({}), false)
  assert.equal(holdsBrokerLicense(null), false)
  // The database's own answer wins over anything read from the type.
  assert.equal(holdsBrokerLicense({ ...BROKER, broker_license: false }), false)
  assert.equal(holdsBrokerLicense({ ...SALES, broker_license: true }), true)

  assert.deepEqual(canOfferPrincipal({ me: PRINCIPAL, member: BROKER }), { ok: true, reason: '' })
  assert.equal(canOfferPrincipal({ me: PRINCIPAL, member: SALES }).ok, false)
  assert.match(canOfferPrincipal({ me: PRINCIPAL, member: SALES }).reason, /broker license/)
  assert.equal(canOfferPrincipal({ me: PRINCIPAL, member: ASSOCIATE }).ok, false)
  assert.equal(canOfferPrincipal({ me: PRINCIPAL, member: { ...BROKER, verified: false } }).ok, false)
  assert.equal(canOfferPrincipal({ me: PRINCIPAL, member: PRINCIPAL }).ok, false, 'not to themself')
  assert.equal(canOfferPrincipal({ me: { ...BROKER }, member: SALES }).ok, false, 'an agent cannot offer it')
  assert.equal(canOfferPrincipal({ me: PRINCIPAL, member: null }).ok, false)

  assert.equal(canRemoveMember({ me: PRINCIPAL, member: SALES }), true)
  assert.equal(canRemoveMember({ me: PRINCIPAL, member: PRINCIPAL }), false)
  assert.equal(canRemoveMember({ me: SALES, member: BROKER }), false)
  assert.equal(canLeave({ me: SALES }), true)
  assert.equal(canLeave({ me: PRINCIPAL }), false, 'the principal broker hands the role over first')
  assert.equal(canLeave({ me: null }), false)
})

// ---------------------------------------------------------------- New York, for information
test('license type and the State\'s brokerage name are shown as information and block nothing', () => {
  assert.equal(memberLicenseLine(BROKER), 'Broker (State record)')
  assert.equal(memberLicenseLine(SALES), 'Salesperson (State record)')
  assert.equal(memberLicenseLine(ASSOCIATE), 'Associate broker (State record)')
  assert.equal(memberLicenseLine({ license_source: 'typed', license_type: 'salesperson' }), 'Salesperson (as entered)')
  assert.equal(memberLicenseLine({ license_source: 'typed', license_type: 'owner' }), 'Owner (as entered)')
  assert.equal(memberLicenseLine({}), '')

  // Company endings and "NY" do not make two names different.
  assert.equal(stateBrokerageCheck(BROKER, 'Silver Line Realty Group'), 'match')
  assert.equal(stateBrokerageCheck(BROKER, 'Silver Line Realty Group NY LLC'), 'match')
  assert.equal(stateBrokerageCheck(BROKER, 'silver line realty group, inc.'), 'match')
  assert.equal(stateBrokerageCheck(SALES, 'Silver Line Realty Group'), 'differs')
  assert.equal(stateBrokerageCheck({ ...BROKER, state_business_name: 'SILVER SPOON REALTY LLC' }, 'Silver Line Realty Group'), 'differs')
  // Nothing from the State (not checked, or the type was only typed): no verdict.
  assert.equal(stateBrokerageCheck(ASSOCIATE, 'Silver Line Realty Group'), 'unknown')
  assert.equal(stateBrokerageCheck({ license_source: 'typed', state_business_name: 'OTHER FIRM INC' }, 'Silver Line'), 'unknown')
  assert.equal(stateBrokerageCheck(BROKER, ''), 'unknown')

  // Only the principal broker is told, and the words never accuse.
  assert.equal(stateBrokerageNote(SALES, 'Silver Line Realty Group', { principal: false }), '')
  assert.equal(stateBrokerageNote(BROKER, 'Silver Line Realty Group', { principal: true }), 'The State record names this brokerage.')
  assert.equal(stateBrokerageNote(SALES, 'Silver Line Realty Group', { principal: true }), 'The State record names OTHER FIRM INC. For your information.')
  assert.equal(stateBrokerageNote(ASSOCIATE, 'Silver Line Realty Group', { principal: true }), '')
  // The verdict never reaches a rule that allows or refuses anything.
  const rules = read('src/lib/teamRules.js')
  for (const fn of ['canInvite', 'canAcceptInvite', 'canOfferPrincipal', 'canBeListingAgent', 'canRemoveMember']) {
    const body = rules.slice(rules.indexOf('export function ' + fn) >= 0 ? rules.indexOf('export function ' + fn) : rules.indexOf('export const ' + fn)).split('\n}\n')[0]
    assert.ok(!body.includes('stateBrokerage'), fn + ' must not read the State brokerage check')
  }
})

// ---------------------------------------------------------------- listing agents
test('a listing agent is a verified member of the poster\'s own brokerage; three at most; unverified never', () => {
  const base = { posterId: 'p', posterBrokerageId: 'B1', agents: [] }
  const mate = { user_id: 'x', brokerage_id: 'B1', verified: true }
  assert.equal(MAX_LISTING_AGENTS, 3)
  assert.deepEqual(canBeListingAgent({ ...base, candidate: mate }), { ok: true, reason: '' })
  // Same brokerage only.
  assert.equal(canBeListingAgent({ ...base, candidate: { ...mate, brokerage_id: 'B2' } }).ok, false)
  assert.match(canBeListingAgent({ ...base, candidate: { ...mate, brokerage_id: 'B2' } }).reason, /in your brokerage/)
  assert.equal(canBeListingAgent({ ...base, posterBrokerageId: null, candidate: { ...mate, brokerage_id: null } }).ok, false, 'a poster on no team names nobody')
  // Unverified never.
  assert.equal(canBeListingAgent({ ...base, candidate: { ...mate, verified: false } }).ok, false)
  assert.equal(canBeListingAgent({ ...base, candidate: { ...mate, verified: undefined } }).ok, false)
  // Never the poster, never twice.
  assert.equal(canBeListingAgent({ ...base, candidate: { ...mate, user_id: 'p' } }).ok, false)
  assert.equal(canBeListingAgent({ ...base, agents: [{ agent_id: 'x', status: 'pending' }], candidate: mate }).ok, false)
  // Three at most, counting the ones still waiting; a declined one frees a place.
  const three = [{ agent_id: 'a', status: 'accepted' }, { agent_id: 'b', status: 'pending' }, { agent_id: 'c', status: 'accepted' }]
  assert.equal(canBeListingAgent({ ...base, agents: three, candidate: mate }).ok, false)
  assert.match(canBeListingAgent({ ...base, agents: three, candidate: mate }).reason, /up to 3/)
  assert.equal(listingAgentsFull(three), true)
  const withNo = [{ agent_id: 'a', status: 'accepted' }, { agent_id: 'b', status: 'declined' }, { agent_id: 'c', status: 'accepted' }]
  assert.equal(listingAgentsFull(withNo), false)
  assert.equal(canBeListingAgent({ ...base, agents: withNo, candidate: mate }).ok, true)
  assert.equal(canBeListingAgent({}).ok, false)
})

test('the listing page shows only ACCEPTED listing agents, never the poster twice, three at most', () => {
  const L = 'L1'
  const rows = [
    { listing_id: L, agent_id: 'a', name: 'Sam Silverman', status: 'accepted' },
    { listing_id: L, agent_id: 'b', name: 'Pending Pat', status: 'pending' },
    { listing_id: L, agent_id: 'c', name: 'Declined Dee', status: 'declined' },
    { listing_id: L, agent_id: 'poster', name: 'The Poster', status: 'accepted' },
    { listing_id: L, agent_id: 'a', name: 'Sam Silverman', status: 'accepted' },
    { listing_id: 'OTHER', agent_id: 'z', name: 'Other Listing', status: 'accepted' },
    { listing_id: L, agent_id: 'n', name: '', status: 'accepted' },
    null,
  ]
  assert.deepEqual(shownListingAgents(rows, { listingId: L, posterId: 'poster' }), [{ agent_id: 'a', name: 'Sam Silverman' }])
  // The database function returns no status column (it only returns accepted rows): those pass.
  const fromDb = ['a', 'b', 'c', 'd', 'e'].map(id => ({ listing_id: L, agent_id: id, name: 'Agent ' + id }))
  assert.equal(shownListingAgents(fromDb, { listingId: L, posterId: 'poster' }).length, 3)
  assert.deepEqual(shownListingAgents(null), [])
  assert.deepEqual(shownListingAgents('nope'), [])

  // The page: one card, the public function, the same row (and badge rules) for each person.
  const card = read('src/components/listing/detail/AgentCard.jsx')
  assert.match(card, /listingAgentsShown\(listingId, posterId\)\.then\(rows => \{ if \(!cancelled\) setOthers\(rows\) \}\)/)
  // One heading that never changes, so nothing shifts when the other names arrive.
  assert.equal((card.match(/<h2 className="heading ld-h">Listed by<\/h2>/g) || []).length, 1)
  assert.ok(!/Listing agents/.test(card))
  assert.match(card, /<AgentRow posterId=\{posterId\} name=\{name\} \/>\s*\{others\.map\(a => <AgentRow key=\{a\.agent_id\} posterId=\{a\.agent_id\} name=\{a\.name\} \/>\)\}/)
  assert.equal((card.match(/<LicensedAgentPill /g) || []).length, 1, 'one place draws the pill, for the poster and the others alike')
  assert.ok(!card.includes('supabase'), 'the card reads through the lib')
  assert.match(read('src/pages/ListingDetail.jsx'), /<AgentCard posterId=\{listing\.poster_id\} name=\{listing\.poster\.name\} listingId=\{listing\.id\} \/>/)
  // The public read asks only for accepted rows of that one listing.
  assert.match(read('src/lib/teamInvites.js'), /return shownListingAgents\(data, \{ listingId, posterId \}\)/)
})

test('the agent page lists co-listed homes after their own, and contact stays about their own', () => {
  const own = [{ id: '1', status: 'active' }, { id: '2', status: 'in_contract' }]
  const co = [{ id: '2', status: 'active' }, { id: '3', status: 'active', poster_id: 'p' }, { id: '4', status: 'rented' }, null]
  assert.deepEqual(withCoListings(own, co).map(l => l.id), ['1', '2', '3'])
  assert.equal(withCoListings(own, []), own, 'nothing co-listed: the same array, so nothing re-renders')
  assert.equal(withCoListings(own, null), own)
  assert.deepEqual(withCoListings(null, co).map(l => l.id), ['2', '3'])
  const page = read('src/pages/AgentPage.jsx')
  assert.match(page, /const active = useMemo\(\(\) => withCoListings\(found\?\.active_listings \|\| NONE, coListed\), \[found, coListed\]\)/)
  assert.match(page, /const about = contactListing\(agent\)/, 'Message and Request a tour are still about agent.active_listings')
})

// ---------------------------------------------------------------- what is waiting
test('Needs attention: one row per invitation, offer and listing request, with honest buttons', () => {
  const requests = {
    invites: [{ id: 'i1', brokerage_name: 'Silver Line Realty Group', invited_by: 'Joseph', blocker: null }],
    principal_offers: [{ id: 'o1', brokerage_name: 'Silver Line Realty Group', from_name: 'Joseph' }],
    listing_requests: [{ listing_id: 'l1', address: '578 6th Avenue, Apt 3', poster_name: 'Joseph' }],
    listed_on: [{ listing_id: 'l9', address: '1 Main St', poster_name: 'Joseph' }],
  }
  const items = attentionItems(requests, { profile: VERIFIED })
  assert.deepEqual(items.map(i => i.kind), ['invite', 'principal', 'listing'])
  assert.equal(items[0].title, 'Silver Line Realty Group invited you. Join?')
  assert.equal(items[0].can, true)
  assert.equal(items[1].title, 'Become the principal broker of Silver Line Realty Group?')
  assert.equal(items[2].title, 'Be named as a listing agent on 578 6th Avenue, Apt 3?')
  assert.match(items[2].sub, /Requests still go to Joseph/)
  assert.equal(requestCount(requests), 3, 'homes already accepted are not "waiting"')

  // Not verified yet: the invitation shows, Accept does not.
  const waiting = attentionItems({ invites: [{ id: 'i1', brokerage_name: 'Silver Line Realty Group', blocker: 'unverified' }] }, { profile: UNVERIFIED })
  assert.equal(waiting[0].can, false)
  assert.equal(waiting[0].needsVerify, true)
  assert.equal(waiting[0].sub, 'Get verified first. Then you can join.')
  const onTeam = attentionItems({ invites: [{ id: 'i1', brokerage_name: 'X', blocker: 'on_team' }] }, { profile: VERIFIED })
  assert.equal(onTeam[0].can, false)
  assert.equal(onTeam[0].needsVerify, false)

  const held = attentionItems({ invites: [{ id: 'i1', brokerage_name: 'X', blocker: 'needs_confirm' }] }, { profile: VERIFIED })
  assert.equal(held[0].can, false)
  assert.equal(held[0].needsVerify, false)
  assert.match(held[0].sub, /team owner must confirm/)

  const ui = read('src/components/team/TeamRequests.jsx')
  assert.match(ui, /\{item\.can \? \(\s*<Button [^\n]*onClick=\{\(\) => answer\(item, true\)\}>Accept<\/Button>/)
  assert.match(ui, /onClick=\{\(\) => answer\(item, false\)\}>Decline<\/Button>/)
  // Each button names its row for a screen reader.
  assert.ok(ui.includes('aria-label={`Accept: ${item.title}`}'))
  assert.ok(ui.includes('aria-label={`Decline: ${item.title}`}'))
  const panel = read('src/components/team/TeamInvites.jsx')
  assert.ok(panel.includes('aria-label={`New link for ${who}`}'))
  assert.ok(panel.includes('aria-label={`Cancel the invitation to ${who}`}'))
  assert.ok(panel.includes('Opened by {i.name || \'someone\'} (different email). Confirm?'))
  assert.match(panel, /\{i\.needs_confirm && \(\s*<>\s*<Button size="sm" aria-label=\{`Confirm /)
  assert.ok(read('src/pages/Team.jsx').includes('aria-label={`Take my name off ${row.address}`}'))
  const dash = read('src/pages/PosterDashboard.jsx')
  assert.match(dash, /const teamWaiting = useTeamRequests\(profile\)/)
  assert.match(dash, /<TeamRequestNotices items=\{teamWaiting\.items\} onDone=\{teamWaiting\.reload\} \/>/)
  assert.match(dash, /offMarket\.length === 0 && teamWaiting\.items\.length === 0/, '"All caught up" waits for these too')
})

// ---------------------------------------------------------------- the invitation link
test('the token: 64 hex characters or nothing', () => {
  assert.equal(cleanInviteToken(TOKEN), TOKEN)
  assert.equal(cleanInviteToken(' ' + TOKEN.toUpperCase() + ' '), TOKEN)
  for (const bad of ['', null, undefined, 'abc', TOKEN + '0', TOKEN.slice(1), TOKEN.slice(0, 63) + 'g', TOKEN.slice(0, 60) + '/../', 42, {}]) {
    assert.equal(cleanInviteToken(bad), '', String(bad))
  }
  // The token rides in the fragment, which a browser never sends to a server.
  assert.equal(inviteLink('https://hellocuna.com/', TOKEN), 'https://hellocuna.com/register/pro#invite=' + TOKEN)
  assert.ok(!inviteLink('https://hellocuna.com', TOKEN).includes('?'))
  assert.equal(new URL(inviteLink('https://hellocuna.com', TOKEN)).search, '')
  assert.equal(inviteLink('https://hellocuna.com', 'javascript:alert(1)'), '')
  assert.equal(inviteTokenFromHash('#invite=' + TOKEN), TOKEN)
  assert.equal(inviteTokenFromHash('invite=' + TOKEN + '&x=1'), TOKEN)
  assert.equal(inviteTokenFromHash('#invite=nope'), '')
  assert.equal(inviteTokenFromHash('#section-2'), '')
  assert.equal(inviteTokenFromHash(''), '')
  assert.equal(inviteTokenFromHash(null), '')
  assert.equal(tokenFile.inviteTokenFromSearch, undefined, 'a token in the query string is not read')

  // Opening a link: the token is kept, and the address bar loses the fragment (path and query stay).
  const storage = fakeStorage()
  assert.deepEqual(takeInviteFromLocation(storage, { hash: '#invite=' + TOKEN, pathname: '/register/pro', search: '?next=%2Fteam' }, 5), { kept: true, url: '/register/pro?next=%2Fteam' })
  assert.deepEqual(JSON.parse(storage.getItem(INVITE_KEY)), { t: TOKEN, at: 5 })
  assert.deepEqual(takeInviteFromLocation(fakeStorage(), { hash: '#invite=' + TOKEN, pathname: '/register/pro', search: '' }), { kept: true, url: '/register/pro' })
  // No token, a bad one, a token in the query, or storage that refuses: nothing is stripped.
  for (const loc of [{ hash: '' }, { hash: '#invite=bad' }, { hash: '', search: '?invite=' + TOKEN, pathname: '/register/pro' }, {}]) {
    assert.deepEqual(takeInviteFromLocation(fakeStorage(), loc), { kept: false, url: '' })
  }
  const refuses = { getItem: () => null, setItem() { throw new Error('full') }, removeItem() {} }
  assert.deepEqual(takeInviteFromLocation(refuses, { hash: '#invite=' + TOKEN, pathname: '/register/pro' }), { kept: false, url: '' })
  assert.deepEqual(takeInviteFromLocation(null, { hash: '#invite=' + TOKEN, pathname: '/register/pro' }), { kept: false, url: '' })
  // The link carries the token and nothing about a person.
  assert.ok(!/[@]|email|name/.test(inviteLink('https://hellocuna.com', TOKEN)))
  // teamRules re-exports the import-free file main.jsx reads.
  assert.equal(tokenFile.cleanInviteToken, cleanInviteToken)
  assert.ok(!/^import /m.test(read('src/lib/inviteToken.js')), 'inviteToken.js stays import-free')
})

test('the token is kept in the browser until used, for 30 days at most, and never for the next person', () => {
  const storage = fakeStorage()
  const t0 = Date.UTC(2026, 11, 25)
  assert.equal(keepInvite(storage, 'not-a-token', t0), false)
  assert.equal(storage.size(), 0)
  assert.equal(keepInvite(storage, TOKEN, t0), true)
  assert.deepEqual(JSON.parse(storage.getItem(INVITE_KEY)), { t: TOKEN, at: t0 }, 'the token and a time, nothing else')
  assert.equal(keptInvite(storage, t0 + 29 * 86400000), TOKEN)
  assert.equal(keptInvite(storage, t0 + 31 * 86400000), '')
  assert.equal(storage.getItem(INVITE_KEY), null, 'an old one is removed when read')
  keepInvite(storage, TOKEN, t0)
  assert.equal(keptInvite(storage, t0 - 1000), '', 'a time in the future is not trusted')
  keepInvite(storage, TOKEN, t0)
  forgetInvite(storage)
  assert.equal(keptInvite(storage, t0), '')
  // Broken storage (private mode) breaks nothing.
  const broken = { getItem() { throw new Error('no') }, setItem() { throw new Error('no') }, removeItem() { throw new Error('no') } }
  assert.equal(keepInvite(broken, TOKEN), false)
  assert.equal(keptInvite(broken), '')
  forgetInvite(broken)
  assert.equal(keptInvite(fakeStorage({ [INVITE_KEY]: '{bad json' })), '')
  assert.equal(keptInvite(null), '')

  // Forgotten once the database gave a final answer; kept when the call could not be made.
  for (const final of ['ok', 'confirm', 'gone', 'taken', 'own', 'renter']) assert.equal(forgetAfterClaim(final), true, final)
  for (const again of ['', null, undefined, 'error']) assert.equal(forgetAfterClaim(again), false, String(again))

  // main.jsx keeps it on every page (a signed-in person on /register/pro is sent on at once), sign-out drops it.
  const main = read('src/main.jsx')
  assert.match(main, /const took = takeInviteFromLocation\(store, location\)\s*if \(took\.kept\) window\.history\.replaceState\(window\.history\.state, '', took\.url\)\s*\}, \[location\.hash\]\)/)
  assert.ok(!/location\.search[^\n]*invite/i.test(main), 'main.jsx reads the fragment only')
  assert.match(read('src/context/AuthContext.jsx'), /forgetInvite\(browserStorage\(\)\)/)
  const lib = read('src/lib/teamInvites.js')
  assert.match(lib, /if \(error\) return ''\s*if \(forgetAfterClaim\(data\)\) forgetInviteToken\(\)/)
})

test('the link is copied and sent by the principal broker: Cuna emails nobody, and the link verifies nobody', () => {
  const panel = read('src/components/team/TeamInvites.jsx')
  assert.ok(panel.includes('Copy this link and send it to them.'))
  assert.ok(panel.includes('Cuna does not email them.'))
  assert.ok(panel.includes('It does not verify anyone.'))
  assert.match(panel, /inviteLink\(window\.location\.origin, data\.token\)/)
  assert.ok(panel.includes('If someone with another email opens the link, you are asked to confirm them.'))
  // No file of this feature calls an /api/ route or sends anything.
  for (const f of [...walk('src/components/team'), 'src/lib/teamInvites.js', 'src/lib/teamRules.js', 'src/lib/inviteToken.js']) {
    const code = read(f)
    assert.ok(!/fetch\(|\/api\/|mailto:/.test(code), f + ' must not call a route or open a mail link')
    assert.ok(!/console\.\w+\([^)]*(token|email)/i.test(code), f + ' must not log a token or an address')
  }
  assert.equal(inviteNoteText({ brokerage_name: 'Silver Line Realty Group', invited_by: 'Joseph' }),
    'Silver Line Realty Group invited you to join on Cuna. Create your account and get verified, then accept on your Dashboard.')
  assert.equal(inviteNoteText(null), '')
  assert.equal(inviteNoteText({}), '')
  // Both sign-up forms show the note; neither changed what it sends.
  // The note reads the token even on the first paint, before main.jsx has kept it.
  assert.match(read('src/lib/teamInvites.js'), /return pendingInviteToken\(\) \|\| inviteTokenFromHash\(hash\)/)
  assert.match(read('src/components/team/InviteNote.jsx'), /const token = inviteTokenHere\(\)/)
  assert.ok(read('src/pages/RegisterPro.jsx').includes('<InviteNote />'))
  assert.ok(read('src/components/verify/RegisterProVerify.jsx').includes('<InviteNote />'))
  for (const f of ['src/pages/RegisterPro.jsx', 'src/components/verify/RegisterProVerify.jsx']) {
    assert.ok(!/invite[^N]/i.test(read(f).replace(/InviteNote/g, '').replace(/\/team\/'/g, '')), f + ' passes nothing about the invitation to sign-up')
  }
})

// ---------------------------------------------------------------- what this never touches
test('nothing here changes poster_id, publishes, verifies, or writes notifications', () => {
  const files = [...walk('src/components/team'), 'src/lib/teamInvites.js', 'src/lib/teamRules.js', 'src/lib/inviteToken.js']
  for (const f of files) {
    const code = read(f)
    assert.ok(!code.includes('poster_id'), f + ' must not name poster_id')
    assert.ok(!/from\(['"](listings|profiles|notifications|inquiries|brokerage_members|brokerages)['"]\)/.test(code), f + ' must not read or write a table')
    assert.ok(!/verified\s*[:=]\s*true/.test(code.replace(/verified !== true|verified === true|p\?\.verified === true/g, '')), f + ' must not set verified')
    assert.ok(!/status\s*:\s*['"]active['"]/.test(code), f + ' must not publish')
  }
  // The only file of the feature that imports the database client is the lib.
  for (const f of walk('src/components/team')) assert.ok(!read(f).includes("lib/supabase'"), f)
  // Edit listing: one import and one line; the saved columns are untouched.
  const edit = read('src/pages/EditListing.jsx')
  assert.equal((edit.match(/ListingAgentsSection/g) || []).length, 3, 'the import (name and path) and one use')
  assert.ok(edit.includes('<ListingAgentsSection listingId={id} />'))
  assert.ok(!read('src/components/post/listingColumns.js').includes('agent'), 'a listing is saved with the same columns as before')
  assert.ok(!read('src/pages/PostListing.jsx').includes('ListingAgents'), 'Post listing is not touched')
  // The one listing card is not touched either.
  assert.ok(!/teamRules|teamInvites|listing_agents/.test(read('src/components/listing/ListingCard.jsx')))
  assert.ok(!/teamRules|teamInvites/.test(read('src/components/VerifiedBadge.jsx')))
})

test('wording: plain, no em dashes, "agent or owner", and Cuna is never the broker', () => {
  const files = [...walk('src/components/team'), 'src/lib/teamRules.js', 'src/lib/teamInvites.js', 'src/lib/inviteToken.js', 'src/pages/Team.jsx']
  for (const f of files) {
    const code = read(f)
    assert.ok(!/[—–]/.test(code), f + ' has a dash')
    assert.ok(!/Cuna (is|as) (a |your )?(broker|agent)|Cuna's (broker|agent)s?\b|broker Cuna/i.test(code), f)
    assert.ok(!/background checked|vetted|trusted|guaranteed/i.test(code), f)
  }
  const said = [
    ...attentionItems({
      invites: [{ id: 1, brokerage_name: 'A', invited_by: 'B' }, { id: 2, brokerage_name: 'A', blocker: 'unverified' }, { id: 3, brokerage_name: 'A', blocker: 'on_team' }],
      principal_offers: [{ id: 1, brokerage_name: 'A', from_name: 'B' }],
      listing_requests: [{ listing_id: 1, address: 'C', poster_name: 'B' }],
    }, { profile: VERIFIED }).flatMap(i => [i.title, i.sub]),
    canAcceptInvite({ profile: RENTER }).reason,
    inviteNoteText({ brokerage_name: 'A' }),
  ]
  for (const line of said) {
    assert.ok(line && !/[—–!]/.test(line), line)
    assert.ok(!/promise|will reply|emailed/i.test(line), line)
  }
})

test('api/ still holds exactly 12 route files', () => {
  const routes = readdirSync(join(root, 'api')).filter(f => f.endsWith('.js') && !f.startsWith('_'))
  assert.equal(routes.length, 12, routes.join(', '))
})
