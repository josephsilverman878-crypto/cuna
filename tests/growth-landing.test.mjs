import test from 'node:test'
import assert from 'node:assert/strict'
import { LANDING, BROKERS, heroCopy, brokersSub, brokersMeta, askBoxLine, demandSections, FOOTER_LINKS, FOOTER_MORE_LINKS } from '../src/lib/landingContent.js'
import { landingBody, brokersBody, page, esc } from '../scripts/prerender-static.mjs'
import { scanDescription } from '../src/lib/fairHousing.js'

const TEMPLATE = '<html><head><title>Cuna</title></head><body><div id="root"></div><script type="module" src="/assets/x.js"></script></body></html>'

test('landing copy passes the fair-housing scan', () => {
  const words = [
    LANDING.headline, LANDING.sub, LANDING.searchNote, LANDING.mostTitle, LANDING.mostLead, LANDING.story,
    LANDING.askLabel, LANDING.askPlaceholder, LANDING.askSend, askBoxLine(true), askBoxLine(false),
    heroCopy(true).headline, heroCopy(true).sub, heroCopy(false).headline, heroCopy(false).sub,
    BROKERS.headline, BROKERS.sub, BROKERS.description, brokersSub(false), brokersMeta(false).description, BROKERS.demandNote, BROKERS.demandEmpty, ...BROKERS.points.flatMap(p => [p.title, p.text]),
  ]
  for (const w of words) {
    assert.ok(typeof w === 'string' && w.length > 0, 'a word that is no longer in the data')
    const found = scanDescription(w)
    const hits = [...found.blocked, ...found.flagged]
    assert.equal(hits.length, 0, `flagged "${hits.map(h => h.phrase).join(', ')}" in: ${w}`)
  }
})

test('the scan itself is live (a known phrase is caught)', () => {
  const found = scanDescription('perfect for young professionals, no children')
  assert.ok(found.blocked.length + found.flagged.length > 0)
})

test('the front page is short: no steps, no example searches, no neighborhood row, no lines for Ask Cuna or for agents; one Ask Cuna box', () => {
  for (const gone of ['examples', 'stepsTitle', 'askTitle', 'askText', 'askPrint', 'placeholder', 'bridgeText', 'hoodsText', 'brokersHeadline', 'brokersText', 'askLine', 'askCta', 'brokersLine', 'brokersCta', 'hoodsTitle', 'hoodsAll', 'featuredTitle', 'featuredEmpty']) {
    assert.equal(LANDING[gone], undefined, gone)
  }
  assert.equal(askBoxLine(false), "Tell me what you're looking for. Cuna searches its homes to find places that fit you.")
  assert.equal(askBoxLine(true), "Tell me what you're looking for. Cuna searches its own homes and the wider web to find places that fit you.")
})

test('the front page leads with finding a home, and the words for agents and owners name no AI', () => {
  assert.equal(LANDING.headline, 'Find your Cuna in New York City')
  assert.equal(LANDING.sub, 'A Cuna is a home for rent or for sale. Reach the agent yourself, with no broker to hire.')
  assert.deepEqual(heroCopy(true), heroCopy(false))
  // The agent pitch, stated positively: the one place Cuna's own price is named.
  assert.equal(BROKERS.headline, 'Post your Cunas free of charge.')
  assert.equal(BROKERS.sub, 'Cuna markets them, sends you the leads and keeps your pipeline organized in one Inbox.')
  assert.equal(BROKERS.description, 'Post Cunas (apartments and homes for rent and for sale) in New York City. Leads reach you by email, and you can see what people are searching for.')
  for (const on of [true, false]) {
    assert.equal(brokersSub(on), BROKERS.sub)
    assert.equal(brokersMeta(on).description, BROKERS.description)
  }
  for (const s of [LANDING.title, LANDING.description, LANDING.headline, LANDING.sub, BROKERS.title, BROKERS.description, BROKERS.sub]) assert.doesNotMatch(s, /\bAI\b|home-finder/i)
})

test('the footer: Help, Terms, Privacy, then (after Contact) For agents and owners, Market, Neighborhoods', () => {
  assert.deepEqual(FOOTER_LINKS, [['/help', 'Help'], ['/terms', 'Terms'], ['/privacy', 'Privacy']])
  assert.deepEqual(FOOTER_MORE_LINKS, [['/for-brokers', 'For agents and owners'], ['/market', 'Market'], ['/neighborhoods', 'Neighborhoods']])
})

test('demand: buckets under 3 never show, and an error shows nothing', () => {
  const s = demandSections({ neighborhoods: [{ name: 'Astoria', borough: 'Queens', count: 4 }, { name: 'Harlem', borough: 'Manhattan', count: 2 }], bedrooms: [{ beds_min: 1, count: 3 }], price_bands: [] })
  assert.deepEqual(s[0].rows.map(r => r.label), ['Astoria'])
  assert.equal(s[1].rows[0].label, '1+ bedroom')
  assert.equal(s[2].rows.length, 0)
  for (const bad of [null, undefined, { error: 'x' }, 'nope']) assert.ok(demandSections(bad).every(x => x.rows.length === 0))
})

test('the static pages carry the words, escape data, and keep the app script', () => {
  const html = page(TEMPLATE, '<title>t</title>', landingBody([{ slug: 'astoria', name: 'Astoria <b>', borough: 'Queens' }], true, undefined, true))
  assert.ok(html.includes(esc(LANDING.headline)))
  // The order: the headline, the search form, the Ask Cuna box, "Most desirable" (its heading and one line only), the line about Cuna.
  const at = (needle) => { const i = html.indexOf(needle); assert.ok(i >= 0, needle); return i }
  const order = [at(esc(LANDING.headline)), at('<form action="/feed" method="get"'), at(esc(askBoxLine(true))), at('<form action="/ask" method="get"'), at(esc(LANDING.mostTitle)), at(esc(LANDING.story))]
  assert.deepEqual([...order].sort((a, b) => a - b), order)
  // The apostrophe in the Ask Cuna sentence is plain text, not a way out of anything.
  assert.ok(html.includes("Tell me what you're looking for."))
  // A neighborhood's name is escaped in the search bar's picker.
  assert.ok(html.includes('<option value="astoria">Astoria &lt;b&gt;</option>'))
  assert.ok(!html.includes('Astoria <b>'))
  assert.ok(html.includes('src="/assets/x.js"'))
  const empty = brokersBody(demandSections(null))
  assert.ok(empty.includes(esc(BROKERS.sub)))
  assert.ok(empty.includes(esc(BROKERS.demandEmpty)))
  const full = brokersBody(demandSections({ neighborhoods: [{ name: 'Astoria', borough: 'Queens', count: 5 }] }))
  assert.ok(full.includes('Astoria (Queens): 5 saved searches'))
  assert.ok(!full.includes(esc(BROKERS.demandEmpty)))
  assert.throws(() => page('<html></html>', '', ''))
})
