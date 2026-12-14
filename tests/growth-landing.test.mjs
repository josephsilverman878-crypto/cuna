import test from 'node:test'
import assert from 'node:assert/strict'
import { LANDING, BROKERS, howSteps, pickGrid, demandSections, FOOTER_LINKS } from '../src/lib/landingContent.js'
import { landingBody, brokersBody, page, esc } from '../scripts/prerender-static.mjs'
import { scanDescription } from '../src/lib/fairHousing.js'

const TEMPLATE = '<html><head><title>Cuna</title></head><body><div id="root"></div><script type="module" src="/assets/x.js"></script></body></html>'

test('landing copy passes the fair-housing scan', () => {
  const words = [
    LANDING.headline, LANDING.sub, LANDING.honest, LANDING.brokersHeadline, LANDING.brokersText, LANDING.hoodsText,
    ...LANDING.why.flatMap(w => [w.title, w.text]),
    ...howSteps(true).flatMap(s => [s.title, s.text]), ...howSteps(false).flatMap(s => [s.title, s.text]),
    BROKERS.headline, BROKERS.sub, BROKERS.demandNote, BROKERS.demandEmpty, ...BROKERS.points.flatMap(p => [p.title, p.text]),
  ]
  for (const w of words) {
    const found = scanDescription(w)
    const hits = [...found.blocked, ...found.flagged]
    assert.equal(hits.length, 0, `flagged "${hits.map(h => h.phrase).join(', ')}" in: ${w}`)
  }
})

test('the scan itself is live (a known phrase is caught)', () => {
  const found = scanDescription('perfect for young professionals, no children')
  assert.ok(found.blocked.length + found.flagged.length > 0)
})

test('three starters, three steps, and step three follows the messaging flag', () => {
  assert.equal(LANDING.starters.length, 3)
  assert.equal(howSteps(false).length, 3)
  assert.match(howSteps(true)[2].title, /Message the agent/)
  assert.doesNotMatch(howSteps(false)[2].title + howSteps(false)[2].text, /Message the agent/)
})

test('the footer has Help, Terms and Privacy', () => {
  const paths = FOOTER_LINKS.map(l => l[0])
  for (const p of ['/help', '/terms', '/privacy']) assert.ok(paths.includes(p))
})

test('the grid keeps only neighborhoods that exist, in the chosen order', () => {
  const picked = pickGrid([{ slug: 'astoria', name: 'Astoria', borough: 'Queens' }, { slug: 'nowhere', name: 'X', borough: 'Y' }, { slug: 'williamsburg', name: 'Williamsburg', borough: 'Brooklyn' }])
  assert.deepEqual(picked.map(n => n.slug), ['williamsburg', 'astoria'])
  assert.deepEqual(pickGrid(null), [])
})

test('demand: buckets under 3 never show, and an error shows nothing', () => {
  const s = demandSections({ neighborhoods: [{ name: 'Astoria', borough: 'Queens', count: 4 }, { name: 'Harlem', borough: 'Manhattan', count: 2 }], bedrooms: [{ beds_min: 1, count: 3 }], price_bands: [] })
  assert.deepEqual(s[0].rows.map(r => r.label), ['Astoria'])
  assert.equal(s[1].rows[0].label, '1+ bedroom')
  assert.equal(s[2].rows.length, 0)
  for (const bad of [null, undefined, { error: 'x' }, 'nope']) assert.ok(demandSections(bad).every(x => x.rows.length === 0))
})

test('the static pages carry the words, escape data, and keep the app script', () => {
  const html = page(TEMPLATE, '<title>t</title>', landingBody([{ slug: 'astoria', name: 'Astoria <b>', borough: 'Queens' }], false))
  assert.ok(html.includes(esc(LANDING.headline)))
  assert.ok(html.includes('/neighborhoods/astoria'))
  assert.ok(html.includes('Astoria &lt;b&gt;'))
  assert.ok(html.includes('src="/assets/x.js"'))
  const empty = brokersBody(demandSections(null))
  assert.ok(empty.includes(esc(BROKERS.demandEmpty)))
  const full = brokersBody(demandSections({ neighborhoods: [{ name: 'Astoria', borough: 'Queens', count: 5 }] }))
  assert.ok(full.includes('Astoria (Queens): 5 saved searches'))
  assert.ok(!full.includes(esc(BROKERS.demandEmpty)))
  assert.throws(() => page('<html></html>', '', ''))
})
