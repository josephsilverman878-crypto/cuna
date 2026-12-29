// What a search engine reads: the static title, description and canonical
// link of the public pages, which pages say noindex, the schema.org data on
// a listing's page for crawlers, the tab titles of the agent and building
// pages, and what the listings sitemap names.
// Fake database. No network.  Run: npm run test:growth
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PAGE_META } from '../src/lib/landingContent.js'
import { PAGE as WHAT_PAGE, pageCopy } from '../src/lib/capabilities.js'
import { agentPageTitle, buildingPageTitle } from '../src/lib/pageTitles.js'
import { page } from '../scripts/prerender-static.mjs'
import { STATIC_PATHS, locsOf } from '../scripts/prerender-sitemap.mjs'
import {
  listingPreview, listingJsonLd, renderListingHtml, renderGoneHtml, agentPreview, listingsSitemap, handleShare, forgetKept, DEFAULT_SITE,
} from '../api/_share.js'

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8')
const ID = '0b9f1c5e-3d2a-4c1b-9e8f-1a2b3c4d5e6f'
const OTHER = '7c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f'
const RENTAL = {
  id: ID, status: 'active', address: '31-12 30th Ave #4B', price: 3200, listing_type: 'rent', bedrooms: 2, bathrooms: 1, sqft: 800,
  neighborhood: 'Astoria', city: 'Queens', state: 'NY', photos: ['https://example.supabase.co/1.jpg'],
}
const SALE = { ...RENTAL, id: OTHER, listing_type: 'sale', property_type: 'townhouse', price: 850000 }

// The data inside the page's ld+json script tag, parsed.
function ldOf(html) {
  const found = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
  assert.equal(found.length, 1, 'exactly one ld+json block')
  return JSON.parse(found[0][1])
}

// ---------------------------------------------------------------- 1. static titles
test('Terms, Privacy and What can Cuna do each get a file with their own title, description and canonical link', () => {
  for (const path of ['/terms', '/privacy', '/what-cuna-does']) {
    const meta = PAGE_META[path]
    assert.ok(meta, path)
    assert.match(meta.title, / \| Cuna$/)
    assert.ok(meta.description.length >= 70 && meta.description.length <= 159, `${path}: ${meta.description.length}`)
    assert.ok(!/[\u2014\u2013]/.test(meta.title + meta.description), 'no em or en dash')
    // Every page with a file of its own is in the pages sitemap.
    assert.ok(STATIC_PATHS.includes(path), `${path} is not in sitemap-pages.xml`)
  }
  assert.equal(PAGE_META['/terms'].title, 'Terms of Service | Cuna')
  assert.equal(PAGE_META['/privacy'].title, 'Privacy Policy | Cuna')
  for (const path of Object.keys(PAGE_META)) assert.ok(STATIC_PATHS.includes(path), path)
  // The build's loop writes one file per PAGE_META entry, with head(meta, path).
  const script = read('scripts/prerender-static.mjs')
  assert.ok(script.includes('for (const [path, meta] of Object.entries(PAGE_META))'))
  assert.ok(script.includes("page(template, head(meta, path), '')"))
  assert.ok(script.includes('<link rel="canonical" href="${url}" />') && script.includes('<meta name="description" content="${esc(page.description)}" />'))
  // page() puts the head where the shell's title was and leaves the root for the app.
  const html = page('<html><head><title>x</title></head><body><div id="root"></div></body></html>', '<title>Terms of Service | Cuna</title>', '')
  assert.ok(html.includes('<title>Terms of Service | Cuna</title>') && html.includes('<div id="root"></div>') && !html.includes('<title>x</title>'))
})

test('the tab says the same title the static file does', () => {
  assert.ok(read('src/pages/Terms.jsx').includes("document.title = PAGE_META['/terms'].title"))
  assert.ok(read('src/pages/Privacy.jsx').includes("document.title = PAGE_META['/privacy'].title"))
  // The headings on the two pages are the titles' first words.
  assert.ok(read('src/pages/Terms.jsx').includes('<LegalPage title="Terms of Service"'))
  assert.ok(read('src/pages/Privacy.jsx').includes('<LegalPage title="Privacy Policy"'))
  // What can Cuna do: one source for the words, and the static description
  // never says "AI", whatever the switches are.
  assert.equal(PAGE_META['/what-cuna-does'].title, WHAT_PAGE.title)
  assert.equal(PAGE_META['/what-cuna-does'].description, WHAT_PAGE.descriptionPlain)
  for (const flags of [{}, { aiOn: true }, { aiOn: true, chatOn: true }]) assert.equal(pageCopy(flags).title, PAGE_META['/what-cuna-does'].title)
  assert.doesNotMatch(PAGE_META['/what-cuna-does'].description, /\bAI\b/)
})

// ---------------------------------------------------------------- 2. noindex
test('the sign-in doors say noindex; every page a search result should show does not', () => {
  const vercel = JSON.parse(read('vercel.json'))
  const rules = vercel.headers.filter(h => h.headers.some(x => x.key === 'X-Robots-Tag'))
  assert.equal(rules.length, 1, 'one noindex rule')
  const re = new RegExp('^' + rules[0].source + '$')
  const main = read('src/main.jsx')
  for (const p of ['/login', '/register', '/register/pro', '/forgot-password']) {
    assert.ok(re.test(p), p)
    assert.ok(re.test(p + '/'), p + '/')
    assert.ok(main.includes(`path="${p}"`), `${p} is no longer a route; take it out of the noindex rule`)
    assert.ok(!STATIC_PATHS.includes(p), `${p} says noindex, so it must not be in a sitemap`)
  }
  // What the rule matched before still matches.
  for (const p of ['/admin', '/dashboard', '/profile', '/inbox/abc', '/reset-password', '/auth/callback', '/claim', '/offline.html']) assert.ok(re.test(p), p)
  // Nothing in either sitemap, and no public page, says noindex.
  for (const p of [...STATIC_PATHS, ...Object.keys(PAGE_META), `/listing/${ID}`, `/agent/${ID}`, `/brokerage/${ID}`, '/building/3010110023', '/neighborhoods/astoria', '/ask', '/app.html', '/registered', '/login-help']) assert.ok(!re.test(p), p)
})

// ---------------------------------------------------------------- 3. listing schema.org
test('a rental for crawlers: an Offer per month about an Apartment, with the address, beds, baths and size the page shows', () => {
  const p = listingPreview(RENTAL)
  const html = renderListingHtml(p)
  const ld = ldOf(html)
  assert.deepEqual(ld, {
    '@context': 'https://schema.org',
    '@type': 'Offer',
    url: `${DEFAULT_SITE}/listing/${ID}`,
    price: 3200,
    priceCurrency: 'USD',
    businessFunction: 'http://purl.org/goodrelations/v1#LeaseOut',
    priceSpecification: { '@type': 'UnitPriceSpecification', price: 3200, priceCurrency: 'USD', unitCode: 'MON' },
    itemOffered: {
      '@type': 'Apartment',
      name: '31-12 30th Ave #4B',
      url: `${DEFAULT_SITE}/listing/${ID}`,
      address: { '@type': 'PostalAddress', streetAddress: '31-12 30th Ave #4B', addressLocality: 'Queens' },
      numberOfBedrooms: 2,
      numberOfBathroomsTotal: 1,
      floorSize: { '@type': 'QuantitativeValue', value: 800, unitCode: 'FTK' },
      image: RENTAL.photos[0],
    },
  })
  // The block sits in the head.
  assert.ok(html.indexOf('application/ld+json') < html.indexOf('</head>'))
})

test('a sale: one price, never per month; a house of some kind is a Residence, a co-op or condo an Apartment', () => {
  const ld = JSON.parse(listingJsonLd(listingPreview(SALE)))
  assert.equal(ld['@type'], 'Offer')
  assert.equal(ld.price, 850000)
  assert.equal(ld.businessFunction, 'http://purl.org/goodrelations/v1#Sell')
  assert.ok(!('priceSpecification' in ld))
  assert.ok(!/MON/.test(JSON.stringify(ld)))
  assert.equal(ld.itemOffered['@type'], 'Residence')
  for (const t of ['house', 'multi_family']) assert.equal(JSON.parse(listingJsonLd(listingPreview({ ...SALE, property_type: t }))).itemOffered['@type'], 'Residence')
  for (const t of ['coop', 'condo', null]) assert.equal(JSON.parse(listingJsonLd(listingPreview({ ...SALE, property_type: t }))).itemOffered['@type'], 'Apartment')
  // A rental is an Apartment whatever is in property_type (the page never names it for a rental).
  assert.equal(JSON.parse(listingJsonLd(listingPreview({ ...RENTAL, property_type: 'house' }))).itemOffered['@type'], 'Apartment')
})

test('only facts the page shows: nothing invented, nothing about people, and what is missing is left out', () => {
  // No price: the home alone, no Offer and no amount.
  for (const price of [null, '', 0, -5, 'abc']) {
    const ld = JSON.parse(listingJsonLd(listingPreview({ ...RENTAL, price })))
    assert.equal(ld['@type'], 'Apartment')
    assert.equal(ld['@context'], 'https://schema.org')
    assert.ok(!/price|Offer/.test(JSON.stringify(ld)), String(price))
  }
  // A studio is zero bedrooms, as the page says "Studio"; no baths, size or photo means none in the data.
  const bare = JSON.parse(listingJsonLd(listingPreview({ ...RENTAL, bedrooms: 0, bathrooms: null, sqft: null, photos: [] })))
  assert.equal(bare.itemOffered.numberOfBedrooms, 0)
  for (const k of ['numberOfBathroomsTotal', 'floorSize', 'image']) assert.ok(!(k in bare.itemOffered), k)
  const none = JSON.parse(listingJsonLd(listingPreview({ id: ID, status: 'active', listing_type: 'rent', price: null })))
  assert.deepEqual(none, { '@context': 'https://schema.org', '@type': 'Apartment', name: 'A Cuna', url: `${DEFAULT_SITE}/listing/${ID}` })
  // The place follows the line the page prints: "Astoria, Queens" names the
  // city; "Astoria" alone names the area; with no area, "New York, NY".
  const place = (row) => JSON.parse(listingJsonLd(listingPreview({ ...RENTAL, ...row }))).itemOffered.address
  assert.deepEqual(place({}), { '@type': 'PostalAddress', streetAddress: RENTAL.address, addressLocality: 'Queens' })
  assert.deepEqual(place({ city: '' }), { '@type': 'PostalAddress', streetAddress: RENTAL.address, addressLocality: 'Astoria' })
  assert.deepEqual(place({ neighborhood: '', city: 'New York' }), { '@type': 'PostalAddress', streetAddress: RENTAL.address, addressLocality: 'New York', addressRegion: 'NY' })
  // The row has more than the page shows. None of it reaches the data.
  const rich = { ...RENTAL, poster_id: OTHER, description: 'Call Dana at 212-555-0100', poster_name: 'Dana Reyes', brokerage: 'ACME REALTY', contact_email: 'dana@example.com', bbl: '3010110023', latitude: 40.7, longitude: -73.9 }
  const text = listingJsonLd(listingPreview(rich))
  assert.ok(!/Dana|212-555|ACME|example\.com|3010110023|40\.7|73\.9|description|geo|seller|broker|agent/i.test(text), text)
  assert.ok(!/[\u2014\u2013]/.test(text))
})

test('the data is escaped the way the agent page does it: nothing in a value can close the script tag', () => {
  const nasty = { ...RENTAL, address: '</script><script>alert(1)</script> & "co"', neighborhood: '<b>X</b>', city: '<i>Y</i>' }
  const text = listingJsonLd(listingPreview(nasty))
  assert.ok(!/[<>&]/.test(text), text)
  assert.ok(text.includes('\\u003c/script\\u003e') && text.includes('\\u0026'))
  // It still reads back as the same words.
  assert.equal(JSON.parse(text).itemOffered.name, nasty.address)
  const html = renderListingHtml(listingPreview(nasty))
  assert.equal(ldOf(html).itemOffered.address.addressLocality, '<i>Y</i>')
  assert.ok(!html.includes('<script>alert') && !html.includes('<b>X</b>'))
  // One escaper for both kinds of page.
  const share = read('api/_share.js')
  const tail = ".replace(/</g, '\\\\u003c').replace(/>/g, '\\\\u003e').replace(/&/g, '\\\\u0026')"
  assert.equal(share.split('return JSON.stringify(data)' + tail).length, 3, 'listingJsonLd and agentJsonLd end the same way')
})

test('a listing that is not live gets no data at all', async () => {
  for (const status of ['draft', 'off_market', 'rented', 'sold', 'delisted', undefined]) {
    assert.equal(listingPreview({ ...RENTAL, status }), null, String(status))
  }
  assert.equal(listingJsonLd(null), '')
  assert.equal(listingJsonLd(undefined), '')
  assert.equal(listingJsonLd({}), '')
  assert.ok(!renderGoneHtml().includes('ld+json'))
  // Through the handler: a listing that is off the market is the plain 404.
  forgetKept()
  const res = { statusCode: 0, body: null, headers: {}, setHeader(k, v) { this.headers[k] = v }, end(b) { this.body = b } }
  const rows = [{ ...RENTAL, status: 'off_market' }]
  const supabase = { from: () => ({ select: () => ({ eq: (col, value) => ({ in: (inCol, allowed) => ({ maybeSingle: async () => ({ data: rows.find(r => r[col] === value && allowed.includes(r[inCol])) || null, error: null }) }) }) }) }) }
  await handleShare({ method: 'GET', url: `/listing/${ID}`, query: {} }, res, { kind: 'listing', id: ID }, { supabase })
  assert.equal(res.statusCode, 404)
  assert.ok(!res.body.includes('ld+json') && !res.body.includes('schema.org') && !res.body.includes('3200'))
  // And a live one carries it.
  forgetKept()
  rows[0] = RENTAL
  const live = { statusCode: 0, body: null, headers: {}, setHeader(k, v) { this.headers[k] = v }, end(b) { this.body = b } }
  await handleShare({ method: 'GET', url: `/listing/${ID}`, query: {} }, live, { kind: 'listing', id: ID }, { supabase })
  assert.equal(live.statusCode, 200)
  assert.equal(ldOf(live.body).price, 3200)
  forgetKept()
})

// ---------------------------------------------------------------- 4. tab titles
test('an agent page and a building page name themselves in the tab', () => {
  assert.equal(agentPageTitle({ name: '  Dana   Reyes ' }), 'Dana Reyes | Cuna')
  // The same words a search engine gets for that page.
  assert.equal(agentPageTitle({ name: 'Dana Reyes' }), agentPreview({ id: ID, name: 'Dana Reyes' }, null).title)
  for (const nobody of [null, undefined, 'failed', {}, { name: '   ' }]) assert.equal(agentPageTitle(nobody), '')
  assert.equal(buildingPageTitle({ address: '342 9th Street', borough: 'Brooklyn' }), '342 9th Street, Brooklyn | Cuna')
  assert.equal(buildingPageTitle({ address: '342 9th Street' }), '342 9th Street | Cuna')
  for (const nothing of [null, undefined, 'failed', {}, { borough: 'Brooklyn' }]) assert.equal(buildingPageTitle(nothing), '')
  assert.ok(!/[\u2014\u2013]/.test(agentPageTitle({ name: 'A' }) + buildingPageTitle({ address: 'B', borough: 'C' })))
  // The pages use them, and only once there is something to name.
  const agent = read('src/pages/AgentPage.jsx')
  assert.ok(agent.includes('const tabTitle = agentPageTitle(found)'))
  assert.ok(agent.includes('useEffect(() => { if (tabTitle) document.title = tabTitle }, [tabTitle])'))
  const building = read('src/pages/Building.jsx')
  assert.ok(building.includes('const tabTitle = buildingPageTitle(facts && facts !== FAILED ? facts : null)'))
  assert.ok(building.includes('useEffect(() => { if (tabTitle) document.title = tabTitle }, [tabTitle])'))
  // A hook, so it stands before the page's first early return.
  for (const src of [agent, building]) assert.ok(src.indexOf('document.title = tabTitle') < src.indexOf('\n    return (\n'), 'the title effect comes before any early return')
  // The lib is plain: nothing from React, the database or the build.
  assert.ok(!/^import /m.test(read('src/lib/pageTitles.js')))
})

// ---------------------------------------------------------------- 5. brokerage pages and the sitemap
test('the listings sitemap names listings only: no brokerage page, and no new read to find one', () => {
  // brokerage_public() answers for ONE id it is handed; it does not list
  // the brokerages that are live. So the sitemap cannot name them through
  // it without new SQL, and it does not try (docs/search-console.md).
  const xml = listingsSitemap([{ id: ID, updated_at: '2026-12-20T10:00:00Z', brokerage_id: OTHER, poster_id: OTHER }])
  assert.deepEqual(locsOf(xml), [`${DEFAULT_SITE}/listing/${ID}`])
  assert.ok(!xml.includes('/brokerage/') && !xml.includes('/agent/'))
  const share = read('api/_share.js')
  assert.ok(!/brokerage_public|brokerage_of|\/brokerage\//.test(share), 'api/_share.js does not read brokerages')
  assert.ok(share.includes(".select('id, updated_at')"), 'the sitemap reads two columns of listings and nothing else')
  // src/lib/brokerages.js stays the only file in src/ that names a function of script 72.
  assert.ok(!STATIC_PATHS.some(p => p.startsWith('/brokerage')))
  // The page itself is public and indexable, and found through links.
  assert.ok(read('src/main.jsx').includes('path="/brokerage/:id"'))
})
