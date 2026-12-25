// The public agent page: the pure rules (src/lib/agentPage.js), its link
// preview and its sitemap lines (api/_share.js), and the crawler rewrite in
// vercel.json. Fake database. No network.  Run: npm run test:growth
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  licenseFacts, brokerageName, contactListing, trackRecordLine, memberSince, firstName, isOwner,
  NY_LICENSE_LOOKUP_URL, LICENSE_TYPE_LABELS,
} from '../src/lib/agentPage.js'
import {
  shareRequest, handleShare, forgetKept, agentPreview, renderAgentHtml, renderAgentGoneHtml, agentJsonLd, listingsSitemap, BOT_UA, DEFAULT_SITE, SHARE_IMAGE,
} from '../api/_share.js'
import { locsOf } from '../scripts/prerender-sitemap.mjs'

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8')
const ID = '0b9f1c5e-3d2a-4c1b-9e8f-1a2b3c4d5e6f'
const L1 = '7c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f'
const L2 = '22222222-2222-4222-8222-222222222222'

const AGENT = {
  id: ID, name: 'Dana Lee', brokerage_name: 'Typed Realty', license_type: 'salesperson', license_number: '10401234567',
  avatar_url: null, bio: 'Call me at 212-555-0100 or dana@typed.example', verified: true, member_since: '2026-11-03T15:00:00Z',
  active_listings: [
    { id: L1, address: '1 Main St #2', price: 3200, listing_type: 'rent', status: 'in_contract', photo: 'https://photos.example/1.jpg' },
    { id: L2, address: '9 Oak St', price: 850000, listing_type: 'sale', status: 'active', photo: null },
  ],
  past_listings: [{ status: 'rented' }, { status: 'rented' }, { status: 'sold' }],
}
const BADGE = { profile_id: ID, license_type: 'REAL ESTATE SALESPERSON', license_tail: '4567', brokerage_name: 'STATE REALTY LLC' }

// ---------------------------------------------------------------- the page's rules
test('license facts: the full number only when it agrees with the State, the lookup only for licensed people', () => {
  // Verification off: the typed number, and the link.
  assert.deepEqual(licenseFacts(AGENT, null), { label: 'Licensed real estate salesperson', number: '10401234567', lookup: true })
  // On, with a badge: never the full number (renters see only the badge's
  // last four characters), even when the typed number matches it.
  assert.deepEqual(licenseFacts(AGENT, BADGE, { verifyOn: true }), { label: 'Licensed Real Estate Salesperson', number: null, lookup: true })
  assert.equal(licenseFacts(AGENT, { ...BADGE, license_tail: '9999' }, { verifyOn: true }).number, null)
  const page = read('src/pages/AgentPage.jsx')
  assert.ok(page.includes('? badgeLicenseLine(badge)\n'), 'with a badge the line is the badge line only')
  // On, without a badge: no number and no link.
  assert.deepEqual(licenseFacts(AGENT, null, { verifyOn: true }), { label: 'Licensed real estate salesperson', number: null, lookup: false })
  // An owner has no license to check.
  const owner = { ...AGENT, license_type: 'owner', license_number: '123456' }
  assert.ok(isOwner(owner))
  assert.deepEqual(licenseFacts(owner, null), { label: 'Owner', number: null, lookup: false })
  assert.deepEqual(licenseFacts(owner, null, { verifyOn: true }), { label: 'Owner', number: null, lookup: false })
  // Anything that is not a plain license number is not shown.
  assert.equal(licenseFacts({ ...AGENT, license_number: '<b>1</b>' }, null).number, null)
  assert.equal(licenseFacts(null, null), null)
  assert.match(NY_LICENSE_LOOKUP_URL, /^https:\/\/dos\.ny\.gov\//)
  assert.equal(NY_LICENSE_LOOKUP_URL, read('src/pages/Admin.jsx').match(/const DOS_SEARCH = '([^']+)'/)[1])
  assert.equal(read('src/lib/agents.js').includes("export { LICENSE_TYPE_LABELS } from './agentPage.js'"), true)
  assert.equal(LICENSE_TYPE_LABELS.owner, 'Owner')
})

test('the brokerage: the State name when there is one; a typed name only with verification off', () => {
  assert.equal(brokerageName(AGENT, BADGE, { verifyOn: true }), 'STATE REALTY LLC')
  assert.equal(brokerageName(AGENT, null, { verifyOn: true }), '')
  assert.equal(brokerageName(AGENT, null, { verifyOn: false }), 'Typed Realty')
})

test('contact is about one live home: the newest Active one, else the newest in contract, else none', () => {
  assert.equal(contactListing(AGENT).id, L2)
  assert.equal(contactListing({ active_listings: [AGENT.active_listings[0]] }).id, L1)
  assert.equal(contactListing({ active_listings: [] }), null)
  assert.equal(contactListing(null), null)
})

test('the track record leaves zeros out', () => {
  assert.equal(trackRecordLine(AGENT), '2 homes listed now · 2 rented · 1 sold on Cuna')
  assert.equal(trackRecordLine({ active_listings: [{}], past_listings: [] }), '1 home listed now on Cuna')
  assert.equal(trackRecordLine({ active_listings: [], past_listings: [] }), '')
  assert.equal(memberSince('2026-11-03T15:00:00Z'), 'November 2026')
  assert.equal(memberSince('2026-12-01T02:00:00Z'), 'November 2026', 'New York time')
  assert.equal(memberSince(null), '')
  assert.equal(firstName('  Dana  Lee '), 'Dana')
})

test('the agent page shows no email address or phone number, and contacts only through existing paths', () => {
  const src = read('src/pages/AgentPage.jsx')
  assert.ok(!/mailto:|tel:|\.email\b|\.phone\b/.test(src))
  assert.ok(src.includes('<MessageButton listing={about}'))
  assert.ok(src.includes("to={'/listing/' + about.id}"))
  assert.ok(!/supabase\.from|\.insert\(|\.rpc\(|fetch\(/.test(src), 'the page writes or fetches something new')
  assert.ok(src.includes('NY_LICENSE_LOOKUP_URL') && src.includes('rel="noopener noreferrer"'))
  assert.ok(!/[—–]/.test(src.replace(/\/\/.*$/gm, '')), 'an em or en dash in the copy')
  assert.ok(!/\bCuna (is|as) (a|an|your) (broker|agent)\b/i.test(src))
})

// ---------------------------------------------------------------- the preview
test('shareRequest reads an agent address the same two ways as a listing', () => {
  assert.deepEqual(shareRequest({ url: `/agent/${ID}`, query: {} }), { kind: 'agent', id: ID })
  assert.deepEqual(shareRequest({ url: `/api/recorded-sales?share=agent&id=${ID}`, query: { share: 'agent', id: ID } }), { kind: 'agent', id: ID })
  assert.deepEqual(shareRequest({ url: '/agent/nope', query: {} }), { kind: 'bad' })
  assert.deepEqual(shareRequest({ query: { share: 'agent', id: 'x' } }), { kind: 'bad' })
  assert.equal(shareRequest({ url: '/agent/../admin', query: {} }), null)
})

test('the agent preview: facts only, the State brokerage only, never contact details or the bio', () => {
  const p = agentPreview(AGENT, BADGE)
  assert.equal(p.title, 'Dana Lee | Cuna')
  assert.equal(p.url, `${DEFAULT_SITE}/agent/${ID}`)
  assert.equal(p.description, 'Licensed real estate salesperson at STATE REALTY LLC. 2 homes listed on Cuna now. On Cuna since November 2026. See their homes on Cuna.')
  assert.equal(p.image, 'https://photos.example/1.jpg')
  const html = renderAgentHtml(p)
  for (const s of ['212-555', '@typed', 'Typed Realty', '10401234567', '4567', 'Call me']) assert.ok(!html.includes(s), s)
  assert.ok(!/noindex/.test(html), 'a State-badged agent page may be indexed')
  // Without a badge no brokerage and no license type is named, typed or
  // not; the role is neutral and search engines are told not to index it.
  const plain = agentPreview(AGENT, null)
  assert.ok(!plain.description.includes('Typed Realty'))
  assert.match(plain.description, /^Lists homes on Cuna\. /)
  assert.ok(!/licensed|salesperson/i.test(plain.description))
  assert.equal(plain.licensed, false)
  assert.match(renderAgentHtml(plain), /<meta name="robots" content="noindex" \/>/)
  assert.equal(JSON.parse(agentJsonLd(plain))['@type'], 'Person')
  // An owner (never indexed), a photo of their own, and nothing to show.
  const owner = agentPreview({ ...AGENT, license_type: 'owner' }, null)
  assert.match(owner.description, /^Lists homes on Cuna\./)
  assert.match(renderAgentHtml(owner), /content="noindex"/)
  const own = agentPreview({ ...AGENT, avatar_url: 'https://cdn.example/me.jpg' }, null)
  assert.equal(own.image, 'https://cdn.example/me.jpg')
  assert.ok(renderAgentHtml(own).includes('content="summary"'))
  const none = agentPreview({ ...AGENT, active_listings: [], past_listings: [] }, null)
  assert.equal(none.image, DEFAULT_SITE + SHARE_IMAGE.path)
  assert.equal(agentPreview({ ...AGENT, avatar_url: 'javascript:alert(1)', active_listings: [] }, null).ownPhoto, false)
  assert.equal(agentPreview(null, null), null)
  assert.ok(!/[—–]/.test(renderAgentHtml(p) + renderAgentGoneHtml()))
})

test('every value is escaped, and the JSON-LD cannot close its script tag', () => {
  const p = agentPreview({ ...AGENT, name: '"><script>alert(1)</script>' }, { ...BADGE, brokerage_name: '</script><b>' })
  const html = renderAgentHtml(p)
  assert.ok(!html.includes('<script>alert'))
  assert.equal((html.match(/<\/script>/g) || []).length, 1, 'only the JSON-LD tag closes')
  const ld = JSON.parse(agentJsonLd(p))
  assert.equal(ld['@type'], 'RealEstateAgent')
  assert.equal(ld.parentOrganization.name, '</script><b>')
  assert.equal(JSON.parse(agentJsonLd(agentPreview({ ...AGENT, license_type: 'owner' }, null)))['@type'], 'Person')
})

function agentDb(agent, badge, { error = null, badgeError = null } = {}) {
  const db = { calls: [] }
  db.rpc = async (name, args) => {
    db.calls.push({ name, args })
    if (name === 'agent_public') return error ? { data: null, error } : { data: agent && agent.id === args.p_id ? agent : null, error: null }
    if (name === 'poster_badge') return badgeError ? { data: null, error: badgeError } : { data: badge ? [badge] : [], error: null }
    throw new Error('unexpected rpc ' + name)
  }
  db.from = () => { throw new Error('agent previews read no table') }
  return db
}
function fakeRes() {
  return { statusCode: 0, body: null, headers: {}, setHeader(k, v) { this.headers[k] = v }, end(b) { this.body = b } }
}
const share = async (req, deps) => { const res = fakeRes(); await handleShare(req, res, shareRequest(req), { env: {}, ...deps }); return res }

test('a public agent answers 200; anyone else a 404 that says nothing; a database error a 503', async () => {
  forgetKept()
  const db = agentDb(AGENT, BADGE)
  const ok = await share({ method: 'GET', url: `/agent/${ID}`, query: {} }, { supabase: db })
  assert.equal(ok.statusCode, 200)
  assert.ok(ok.body.includes('STATE REALTY LLC'))
  assert.ok(ok.body.includes('application/ld+json'))
  assert.equal(ok.headers.Vary, 'User-Agent')
  assert.deepEqual(db.calls.map(c => c.name), ['agent_public', 'poster_badge'])
  // Kept for five minutes, like a listing.
  await share({ method: 'GET', url: `/agent/${ID}`, query: {} }, { supabase: db })
  assert.equal(db.calls.length, 2)

  forgetKept()
  const gone = await share({ method: 'GET', url: `/agent/${L1}`, query: {} }, { supabase: agentDb(AGENT, BADGE) })
  assert.equal(gone.statusCode, 404)
  assert.equal(gone.body, renderAgentGoneHtml())

  forgetKept()
  const real = console.error; console.error = () => {}
  try {
    const down = await share({ method: 'GET', url: `/agent/${ID}`, query: {} }, { supabase: agentDb(AGENT, BADGE, { error: { code: 'X' } }) })
    assert.equal(down.statusCode, 503)
    // A badge that cannot be read only drops the brokerage.
    forgetKept()
    const noBadge = await share({ method: 'GET', url: `/agent/${ID}`, query: {} }, { supabase: agentDb(AGENT, BADGE, { badgeError: { code: 'Y' } }) })
    assert.equal(noBadge.statusCode, 200)
    assert.ok(!noBadge.body.includes('STATE REALTY'))
  } finally { console.error = real }
  forgetKept()
})

test('the sitemap names listings only, never an agent page (most say noindex)', () => {
  const xml = listingsSitemap([
    { id: L1, poster_id: ID }, { id: L2, poster_id: ID.toUpperCase() }, { id: '33333333-3333-4333-8333-333333333333', poster_id: 'junk' },
  ])
  assert.deepEqual(locsOf(xml), [
    `${DEFAULT_SITE}/listing/${L1}`, `${DEFAULT_SITE}/listing/${L2}`, `${DEFAULT_SITE}/listing/33333333-3333-4333-8333-333333333333`,
  ])
  assert.ok(!xml.includes('/agent/'))
})

test('vercel.json: fetchers get the agent preview, people get the app, through the same route', () => {
  const vercel = JSON.parse(read('vercel.json'))
  const agent = vercel.rewrites.find(r => r.source === '/agent/:id')
  assert.equal(agent.destination, '/api/recorded-sales?share=agent&id=:id')
  assert.deepEqual(agent.has, [{ type: 'header', key: 'user-agent', value: BOT_UA }])
  const sources = vercel.rewrites.map(r => r.source)
  assert.ok(sources.indexOf('/agent/:id') < sources.length - 1, 'the catch-all must stay last')
})
