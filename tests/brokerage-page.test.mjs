// The public page of a State-verified brokerage (/brokerage/:id): what is
// drawn for each answer of the database, the exact words, where the page
// is routed, and what its source may never hold. Pure rules and source
// files only. No network, no database.
// Run: npm run test:brokerage
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { NOT_APPLIED } from '../src/lib/teamRules.js'
import { createBrokerageApi } from '../src/lib/brokerages.js'
import {
  HOMES_SHOWN, BROKERAGE_PAGE, brokerageView, brokerageTitle, sinceLine, initialsOf,
  brokerTile, agentTiles, homesOf, brokeragePageModel,
} from '../src/lib/brokeragePage.js'
import { groupFor } from '../src/lib/chunkLoad.js'
import { isPublicPath, isActive, DEST } from '../src/lib/nav.js'
import { cardPhotos, locationLine } from '../src/lib/listingChips.js'

const root = new URL('../', import.meta.url).pathname
const read = p => readFileSync(join(root, p), 'utf8')
const uid = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0')
const home = (n, poster = 1) => ({
  id: 'h' + n, address: n + ' Main St', neighborhood: 'Astoria', city: 'Queens', price: 3000 + n,
  listing_type: 'rental', bedrooms: 1, bathrooms: 1, photo: null, status: 'active', poster_id: uid(poster),
})
const homes = (n) => Array.from({ length: n }, (_, i) => home(i + 1))
const brokerage = (over = {}) => ({
  id: uid(900), name: 'HARBOR REALTY LLC', on_cuna_since: '2026-12-20T15:00:00Z', checked_on: '2026-12-22',
  broker: { id: uid(1), name: 'Ana Ruiz', state_name: null, avatar_url: null, license_type: 'REAL ESTATE BROKER' },
  agents: [
    { id: uid(2), name: 'Ben Cole', state_name: null, avatar_url: 'https://x.test/b.jpg', license_type: 'REAL ESTATE SALESPERSON' },
    { id: uid(3), name: 'Cy Diaz', state_name: 'DIAZ CYRUS', avatar_url: null, license_type: 'ASSOCIATE BROKER' },
  ],
  listing_count: 2, listings: homes(2),
  ...over,
})
const ok = (data) => ({ data, error: null, missing: false })

// ------------------------------------------------------------ which screen
test('no answer yet is loading; a live brokerage is ready', () => {
  assert.equal(brokerageView(undefined), 'loading')
  assert.equal(brokerageView(ok(brokerage())), 'ready')
})

test('a null answer (not live, or a made-up id) is "This page is not available."', () => {
  assert.equal(brokerageView(ok(null)), 'unavailable')
  assert.equal(brokerageView(null), 'unavailable')
  assert.equal(brokerageView(ok({})), 'unavailable', 'an answer with no name is not a page')
  assert.equal(brokerageView(ok('yes')), 'unavailable')
  assert.equal(BROKERAGE_PAGE.notAvailable, 'This page is not available.')
})

test('before the script is applied the page is not available, never an error', () => {
  assert.equal(brokerageView({ data: null, error: NOT_APPLIED, missing: true }), 'unavailable')
})

test('a request that failed is the error screen with a way to try again', () => {
  assert.equal(brokerageView({ data: null, error: { message: 'Failed to fetch' }, missing: false }), 'failed')
})

test('through the real lib: a missing function, a made-up id and a dropped connection', async () => {
  const gone = createBrokerageApi(async () => ({ data: null, error: { code: 'PGRST202', message: 'Could not find the function public.x(p_id) in the schema cache' } }))
  assert.equal(brokerageView(await gone.getBrokeragePublic(uid(900))), 'unavailable')

  let asked = 0
  const live = createBrokerageApi(async () => { asked += 1; return { data: brokerage(), error: null } })
  assert.equal(brokerageView(await live.getBrokeragePublic('made-up')), 'unavailable')
  assert.equal(asked, 0, 'a made-up id asks the database nothing')
  assert.equal(brokerageView(await live.getBrokeragePublic(uid(900))), 'ready')

  const none = createBrokerageApi(async () => ({ data: null, error: null }))
  assert.equal(brokerageView(await none.getBrokeragePublic(uid(900))), 'unavailable')

  const down = createBrokerageApi(async () => { throw new TypeError('Failed to fetch') })
  assert.equal(brokerageView(await down.getBrokeragePublic(uid(900))), 'failed')
})

// ------------------------------------------------------------ the hero
test('the title is "FIRM | Cuna" and the since line names the month and year', () => {
  assert.equal(brokerageTitle(brokerage()), 'HARBOR REALTY LLC | Cuna')
  assert.equal(brokerageTitle(null), 'Cuna')
  assert.equal(sinceLine(brokerage()), 'On Cuna since December 2026')
  assert.equal(sinceLine(brokerage({ on_cuna_since: null })), '')
  assert.equal(sinceLine(brokerage({ on_cuna_since: 'soon' })), '')
})

test('the hero never carries the count of homes', () => {
  const m = brokeragePageModel(brokerage({ listing_count: 75, listings: homes(60) }))
  assert.ok(!/\d/.test(m.name))
  assert.ok(!m.since.includes('75') && !m.title.includes('75'))
  assert.equal(m.checkedOn, '2026-12-22')
})

// ------------------------------------------------------------ people
test('the broker tile says "Broker" and opens the agent page', () => {
  const t = brokerTile(brokerage())
  assert.deepEqual(t, { id: uid(1), to: '/agent/' + uid(1), name: 'Ana Ruiz', initials: 'AR', avatarUrl: null, label: 'Broker', stateLine: '' })
  assert.equal(brokerTile({}), null)
  assert.equal(brokerTile(null), null)
})

test('agent tiles: the short license word, and the State line only when a State name came', () => {
  const [ben, cy] = agentTiles(brokerage())
  assert.equal(ben.label, 'Salesperson')
  assert.equal(ben.avatarUrl, 'https://x.test/b.jpg')
  assert.equal(ben.stateLine, '')
  assert.equal(cy.label, 'Associate broker')
  assert.equal(cy.stateLine, 'State record: DIAZ CYRUS')
  assert.equal(cy.to, '/agent/' + uid(3))
  const second = agentTiles(brokerage({ agents: [{ id: uid(4), name: 'Di Eng', license_type: 'REAL ESTATE BROKER' }, { id: uid(5), name: 'Ed Fox', license_type: '' }] }))
  assert.deepEqual(second.map(t => t.label), ['Broker', 'Licensed'])
  assert.deepEqual(agentTiles(brokerage({ agents: [null, {}, { name: 'No Id' }] })), [], 'a row with no id is not drawn')
  assert.equal(initialsOf('  mary  ann  smith '), 'MA')
  assert.equal(initialsOf(''), '?')
})

test('a broker on their own: no Agents section', () => {
  const solo = brokeragePageModel(brokerage({ agents: [] }))
  assert.equal(solo.showAgents, false)
  assert.equal(solo.broker.label, 'Broker')
  assert.equal(brokeragePageModel(brokerage({ agents: null })).showAgents, false)
  const two = brokeragePageModel(brokerage())
  assert.equal(two.showAgents, true)
  assert.equal(two.agentsHeading, 'Agents (2)')
})

// ------------------------------------------------------------ homes
test('no homes: "No homes listed right now."', () => {
  const h = homesOf(brokerage({ listing_count: 0, listings: [] }))
  assert.equal(h.empty, true)
  assert.equal(h.heading, 'Homes (0)')
  assert.equal(h.emptyText, 'No homes listed right now.')
  assert.equal(h.newestLine, '')
  assert.equal(homesOf(brokerage({ listing_count: null, listings: null })).empty, true)
})

test('a few homes: the count, no "newest" line', () => {
  const h = homesOf(brokerage())
  assert.equal(h.empty, false)
  assert.equal(h.heading, 'Homes (2)')
  assert.equal(h.rows.length, 2)
  assert.equal(h.newestLine, '')
  assert.equal(homesOf(brokerage({ listing_count: 60, listings: homes(60) })).newestLine, '', 'exactly 60 is all of them')
})

test('over 60 homes: the full count and "Showing the newest 60."', () => {
  assert.equal(HOMES_SHOWN, 60)
  const h = homesOf(brokerage({ listing_count: 75, listings: homes(60) }))
  assert.equal(h.heading, 'Homes (75)')
  assert.equal(h.rows.length, 60)
  assert.equal(h.newestLine, 'Showing the newest 60.')
  // More rows than promised are cut, and a count that is too small never hides a row.
  assert.equal(homesOf(brokerage({ listing_count: 75, listings: homes(70) })).rows.length, 60)
  assert.equal(homesOf(brokerage({ listing_count: 1, listings: homes(3) })).heading, 'Homes (3)')
  assert.equal(homesOf(brokerage({ listing_count: 'many', listings: homes(3) })).heading, 'Homes (3)')
})

test('a home reaches the shared card with the keys the card reads', () => {
  // The keys the database sends for a home: agent_public()'s (script 46) plus poster_id.
  const KEYS = ['id', 'address', 'neighborhood', 'city', 'price', 'listing_type', 'bedrooms', 'bathrooms', 'photo', 'status', 'poster_id']
  const sent = { ...home(1), photo: 'https://x.test/a.jpg' }
  assert.deepEqual(Object.keys(sent).sort(), [...KEYS].sort())
  const [row] = homesOf(brokerage({ listings: [sent] })).rows
  // Nothing is renamed or dropped on the way.
  assert.deepEqual(row, sent)
  // The card's own readers find the photo and the place under those names.
  assert.deepEqual(cardPhotos(row), ['https://x.test/a.jpg'])
  assert.equal(locationLine(row), 'Astoria, Queens')
  const card = read('src/components/listing/ListingCard.jsx')
  assert.ok(card.includes('photos={cardPhotos(listing)}'), 'the card reads its photos through cardPhotos')
})

// ------------------------------------------------------------ the words
test('copy: plain words, no dash, Cuna is never called a broker or an agent, nothing promised', () => {
  const m = brokeragePageModel(brokerage({ listing_count: 75, listings: homes(60) }))
  const words = [...Object.values(BROKERAGE_PAGE), m.since, m.agentsHeading, m.homes.heading, m.homes.newestLine]
  for (const w of words) {
    assert.equal(typeof w, 'string')
    assert.ok(!/[\u2013\u2014]/.test(w), w)
    assert.ok(!/cuna (is|as) (a|an|your) (broker|agent)/i.test(w), w)
    assert.ok(!/will (reply|answer|respond)|free|\$/i.test(w), w)
  }
})

// ------------------------------------------------------------ the page's source
const page = read('src/pages/BrokeragePage.jsx')
const rules = read('src/lib/brokeragePage.js')

test('the page asks through the one lib and draws the shared pieces', () => {
  assert.match(page, /import \{ getBrokeragePublic \} from '\.\.\/lib\/brokerages'/)
  assert.ok(!/\.rpc\(|fetch\(|supabase/.test(page), 'no database client and no request of its own')
  assert.match(page, /import HomesGrid from '\.\.\/components\/public\/HomesGrid'/)
  assert.match(page, /<HomesGrid listings=\{homes\.rows\}/)
  assert.ok(!page.includes('ListingCard'), 'the card comes through HomesGrid, never a second one')
  assert.match(page, /import BrokerageMark from '\.\.\/components\/BrokerageMark'/)
  assert.match(page, /<BrokerageMark checkedOn=\{page\.checkedOn\} \/>/)
  assert.match(page, /import PublicPage, \{ PageError, useNextStep \} from '\.\.\/components\/public\/PublicPage'/)
  assert.match(page, /<PageError title=\{BROKERAGE_PAGE\.failedTitle\} onRetry=/)
  assert.match(rules, /import \{ licenseShortLabel \} from '\.\/verifyRules\.js'/)
})

test('a page that is not there tells search engines not to keep it, and takes the note away again', () => {
  assert.match(page, /if \(view !== 'unavailable'\) return undefined/)
  assert.match(page, /tag\.setAttribute\('name', 'robots'\)/)
  assert.match(page, /tag\.setAttribute\('content', 'noindex'\)/)
  assert.match(page, /return \(\) => tag\.remove\(\)/)
  assert.match(page, /title=\{BROKERAGE_PAGE\.notAvailable\}/)
  assert.match(page, /document\.title = title/)
})

test('nothing about reaching a person: no address, number or contact button in the source', () => {
  for (const [name, text] of [['page', page], ['rules', rules]]) {
    for (const word of ['email', 'phone', 'license_number', 'mailto', 'bio', 'MessageButton', 'RequestTour', 'Request a tour']) {
      assert.ok(!new RegExp(word.includes('_') || /[A-Z]/.test(word) ? word : `\\b${word}\\b`, 'i').test(text), `${name}: ${word}`)
    }
    assert.ok(!/[\u2013\u2014]/.test(text), name + ': no dash')
  }
})

test('one heading for the name: h1 signed out, h2 inside the app', () => {
  assert.match(page, /const Name = chrome \? 'h2' : 'h1'/)
  assert.match(page, /<PublicPage title=\{page\.name\} heading=\{false\} width="wide">/)
  assert.equal((page.match(/<h1/g) || []).length, 0)
})

// ------------------------------------------------------------ the route
test('/brokerage/:id is a public page in the guides group, and lights Browse', () => {
  const main = read('src/main.jsx')
  assert.equal(main.split('<Route path="/brokerage/:id" element={<BrokeragePage />} />').length, 2)
  assert.ok(!/import BrokeragePage from/.test(main), 'not in the first download')
  assert.ok(read('src/routes/guides.js').includes("export { default as BrokeragePage } from '../pages/BrokeragePage'"))
  assert.ok(read('src/routes/index.js').includes("export const BrokeragePage = page('guides', 'BrokeragePage')"))
  assert.equal(groupFor('/brokerage/' + uid(900)), 'guides')
  assert.equal(groupFor('/brokerages'), null)
  assert.equal(isPublicPath('/brokerage/' + uid(900)), true)
  assert.equal(isActive(DEST.browse, '/brokerage/' + uid(900), ''), true)
})

// ------------------------------------------------------------ the styles
test('the tiles are pp- classes: no colour by hand, every var() a token, two known raw sizes', () => {
  const css = read('src/styles/pages/public.css')
  const at = css.indexOf('/* ---------- Brokerage page')
  assert.ok(at > 0, 'the block is in public.css')
  const block = css.slice(at)
  assert.ok(!/#[0-9a-f]{3,8}\b/i.test(block), 'no hex')
  assert.ok(!/rgba?\(|hsla?\(/i.test(block), 'no rgb()')
  // The only hand-written sizes are the two public.css already uses for .pp-tile and .pp-homes.
  assert.deepEqual((block.match(/\d+px/g) || []).sort(), ['230px', '2px'])
  for (const sel of block.match(/^\.[^{]+\{/gm) || []) assert.match(sel, /^(\.pp-[a-z-]+)+ \{$/, sel)
  for (const m of block.matchAll(/var\((--[a-z0-9-]+)\)/g)) assert.ok(read('src/styles/tokens.css').includes(m[1] + ':'), m[1] + ' is a token')
  for (const cls of ['pp-people', 'pp-person', 'pp-person-body', 'pp-person-photo']) {
    assert.ok(block.includes('.' + cls), cls + ' is styled')
    assert.ok(page.includes(cls), cls + ' is used')
  }
  for (const m of page.matchAll(/className="([^"]+)"/g)) {
    for (const cls of m[1].split(/\s+/)) assert.ok(/^(pp-|btn-)/.test(cls), cls + ' is a shared class')
    for (const cls of m[1].split(/\s+/).filter(c => c.startsWith('pp-'))) assert.ok(css.includes('.' + cls), cls + ' exists in public.css')
  }
})
