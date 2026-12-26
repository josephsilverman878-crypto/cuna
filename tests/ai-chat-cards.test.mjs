import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import {
  ADVISORY_LINES, WEB_AVAILABILITY, DATE_NOT_SHOWN, ASK_AVAILABLE_LABEL, ASK_AVAILABLE_MESSAGE, STREETEASY_LABEL,
} from '../src/lib/chatNotes.js'
import { CITY_FACTS_HEADING, cardsForSaving, webBaths, webBrokerLine, webSourceLabel } from '../src/lib/webCards.js'
import { TYPED_PREFIX, agentStatusLine, agoWords, firstMessage, isStockMessage, isTypedUrl, safeHref, typedLines, webDateLine, webDateShown, webFacts, webFeeLines, webFeesNote, webPriceLine } from '../src/lib/webCards.js'
import { PRICE_ON_SITE } from '../src/lib/chatNotes.js'
import { streetEasyUrl } from '../src/lib/streetEasyLink.js'
import { scanDescription } from '../src/lib/fairHousing.js'
import { isTypedUrl as serverIsTypedUrl } from '../api/_outside.js'

// The browser half of the Ask Cuna fixes: the one quiet line, web link
// cards with their dates, the "browse" card for a page of many homes, the
// card for a home found elsewhere, and "Search this on StreetEasy".
// The cards are rendered for real (server-side, no browser), with the
// sign-in, the chat and the switches replaced by stand-ins.
// What this cannot show: taps, the confirmation sheet opening, layout.
// npm run test:ai

const read = (p) => readFileSync(fileURLToPath(new URL('../' + p, import.meta.url)), 'utf8')
const CARDS_SRC = read('src/components/chat/ChatCards.jsx')
const CONTACT_SRC = read('src/components/chat/AgentContact.jsx')
const OUTSIDE_SRC = read('src/lib/outside.js')
const STORE_SRC = read('src/lib/chatStore.js')
const THREAD_SRC = read('src/components/OutsideThread.jsx')
const CSS = read('src/styles/chat.css')

// ---------------------------------------------------------------- the cards, as the server sends them
const NOTE = { type: 'note', text: ADVISORY_LINES.safety, topics: ['safety'] }
const HOME = {
  url: 'https://www.zumper.com/apartments-for-rent/56412345/3-bedroom-financial-district-new-york-ny',
  source: 'Zumper', price: '$5,895/mo', beds: '3 bed, 2 bath', area: 'Financial District', kind: 'rent',
  address: '233 Broadway #12A', listed: 'Listed December 3, 2026', available: 'Available January 1, 2027',
  page_date: 'December 3, 2026', date_line: 'Listed December 3, 2026 · Available January 1, 2027',
  date_shown: true, portal: true, msg: 'k3f.0123456789abcdef01234567',
}
const UNDATED = {
  url: 'https://www.examplerealty.com/listing/88213', source: 'Example Realty', price: '$4,200/mo', beds: '', area: '', kind: 'rent',
  address: '', listed: '', available: '', page_date: '', date_line: 'Date not shown', date_shown: false, portal: false,
}
const WEB = { type: 'web', note: WEB_AVAILABILITY, items: [HOME, UNDATED] }
const BROWSE = {
  type: 'web_browse',
  items: [{ url: 'https://www.zumper.com/apartments-for-rent/new-york-ny/financial-district/3-beds', source: 'Zumper', label: 'Browse 3-bedrooms in Manhattan on Zumper', kind: 'rent' }],
}
const TYPED = {
  type: 'found_home', has_link: false,
  item: {
    url: 'https://hellocuna.com/found/0123456789abcdef01234567', source: 'another site', price: '', beds: '2 bed',
    area: '350 West 42nd Street Apt 12B', kind: 'rent',
    typed: { address: '350 West 42nd Street Apt 12B', agent: 'Jane Roe', brokerage: 'Example Realty' },
    msg: 'k3f.0123456789abcdef01234567',
  },
}
const STREETEASY = {
  type: 'streeteasy', label: 'Search this on StreetEasy',
  criteria: { kind: 'rent', beds_min: 2, price_min: null, price_max: 4000, areas: ['Astoria'], other_areas: [] },
}

// ---------------------------------------------------------------- rendering
const STUBS = {
  'context/AuthContext': `export const useAuth = () => globalThis.__cards.auth`,
  'context/ChatContext': `export const useChat = () => globalThis.__cards.chat`,
  'lib/supabase': `export const supabase = {}`,
  'lib/ai': `export const CHAT_ENABLED = true
    export const AI_LABEL = ''
    export const reportUsage = () => {}`,
  'lib/outside': `export const OUTSIDE_ON = globalThis.__cards.outside
    export const MAX_FIRST_MESSAGE = 1500
    export const findAgentContact = async () => ({ ok: false })
    export const sendOutsideFirst = async () => ({ ok: false })`,
  'lib/listingExtras': `export const useListingExtras = () => ({})`,
  'lib/posterContacts': `export const attachPosterContacts = async (x) => x`,
  'lib/swipes': `export const setLiked = async () => ({})`,
  'lib/savedSearches': `export const createSavedSearch = async () => ({})`,
  'lib/aiActions': `export const logAiAction = async () => {}`,
  'components/listing/ListingCard': `export default () => null`,
  'components/listing/ListingChips': `export const SubwayRoutes = () => null`,
  'components/RequestTour': `export default () => null`,
  // What a web card adds for its address is worked out in the browser after
  // the first paint; here the map and its loaders are stand-ins.
  'lib/mapbox': `export const MAPBOX_TOKEN = globalThis.__cards.token || ''
    export const MAP_COLORS = { terracotta: '#C4714A' }`,
  'lib/geocode': `export const geocodeAddress = async () => { throw new Error('not here') }
    export const neighborhoodForPoint = async () => null`,
  'lib/subway': `export const nearbyStations = async () => []`,
  'lib/building': `export const buildingFacts = async () => null`,
}
const ENTRY = `
  import { createElement as h } from 'react'
  import { renderToStaticMarkup } from 'react-dom/server'
  import { MemoryRouter } from 'react-router-dom'
  import ChatCard from './src/components/chat/ChatCards.jsx'
  import { WebCardFacts, WebCardMap } from './src/components/chat/WebCardExtras.jsx'
  export const card = (c) => renderToStaticMarkup(h(MemoryRouter, null, h(ChatCard, { card: c, onChange() {} })))
  export const extras = (x) => renderToStaticMarkup(h(MemoryRouter, null, h(WebCardMap, { extras: x }), h(WebCardFacts, { extras: x })))
`
let built = null
async function bundle() {
  const { build } = await import('esbuild')
  const root = fileURLToPath(new URL('..', import.meta.url))
  const dir = mkdtempSync(join(tmpdir(), 'cards-'))
  const out = join(dir, 'cards.mjs')
  const names = Object.keys(STUBS)
  await build({
    stdin: { contents: ENTRY, resolveDir: root, loader: 'jsx', sourcefile: 'entry.jsx' },
    bundle: true, format: 'esm', platform: 'node', outfile: out, jsx: 'automatic', logLevel: 'silent',
    loader: { '.css': 'empty' }, define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env.DEV': 'false' },
    banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
    plugins: [{
      name: 'stand-ins',
      setup(b) {
        b.onResolve({ filter: /^\.\.?\// }, (args) => {
          if (args.namespace === 'stub') return null
          const full = resolve(args.resolveDir, args.path).replace(/\.jsx?$/, '')
          const hit = names.find(n => full.endsWith('/src/' + n))
          return hit ? { path: hit, namespace: 'stub' } : null
        })
        b.onLoad({ filter: /.*/, namespace: 'stub' }, (args) => ({ contents: STUBS[args.path], loader: 'js', resolveDir: root }))
      },
    }],
  })
  return { dir, out }
}
let seq = 0
const RENTER = { user: { id: 'u1' }, profile: { role: 'renter', name: 'Sam' } }
const POSTER = { user: { id: 'u2' }, profile: { role: 'poster' } }
// The outside-messaging switch is read once, when the file loads: load it
// again for each case.
async function render(card, { outside = true, auth = RENTER } = {}) {
  built ||= await bundle()
  const role = auth.profile?.role === 'poster' ? 'poster' : auth.profile?.role === 'renter' ? 'renter' : 'visitor'
  globalThis.__cards = { outside, auth, chat: { role, panelOpen: false, addLocalCard() {}, closePanel() {} } }
  const m = await import(pathToFileURL(built.out).href + '?n=' + (++seq))
  return m.card(card)
}
async function renderExtras(x, { token = '' } = {}) {
  built ||= await bundle()
  globalThis.__cards = { token, outside: false, auth: RENTER, chat: { role: 'renter', panelOpen: false, addLocalCard() {}, closePanel() {} } }
  const m = await import(pathToFileURL(built.out).href + '?n=' + (++seq))
  return m.extras(x)
}
test.after(() => { if (built) rmSync(built.dir, { recursive: true, force: true }) })

const count = (html, re) => (html.match(re) || []).length
const hrefs = (html) => [...html.matchAll(/href="([^"]+)"/g)].map(m => m[1].replace(/&amp;/g, '&'))
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ')

// ---------------------------------------------------------------- item 1: the one quiet line
test('the note is one plain line of text: the server\'s words, untouched, not a box, a warning or an error', async () => {
  for (const line of Object.values(ADVISORY_LINES)) {
    const html = await render({ type: 'note', text: line, topics: [] })
    assert.equal(html, `<p class="ck-note">${line.replace(/'/g, '&#x27;')}</p>`)
  }
  assert.equal(await render({ type: 'note', text: '' }), '')
  assert.equal(await render({ type: 'note' }), '')
  assert.equal(await render({ type: 'note', text: 42 }), '')
  // Quiet: muted small text, no warning or danger colour, no border or fill.
  const rule = CSS.match(/\.ck-note \{([^}]+)\}/)[1]
  assert.match(rule, /color: var\(--text-muted\)/)
  assert.doesNotMatch(rule, /warning|danger|background|border/)
  // It needs no sign-in and no switch.
  assert.equal(await render(NOTE, { outside: false, auth: { user: null, profile: null } }), await render(NOTE))
})

test('the note survives saving and reopening a chat: it is a card like any other', async () => {
  // Saved with the message's cards, as they are, and read back with them.
  assert.equal(count(STORE_SRC, /cards: cardsForSaving\(m\.cards\)/g), 2)
  // A note is not a web card: saving leaves it exactly as it is.
  assert.deepEqual(cardsForSaving([NOTE]), [NOTE])
  assert.match(STORE_SRC, /columns: 'id, role, content, context, cards, sources, created_at'/)
  const context = read('src/context/ChatContext.jsx')
  // (Only a second "Sign up to save this search." line in one chat is left out.)
  assert.match(context, /else if \(e\.t === 'card'\) \{\n[^}]*\n\s+if \(!again\) patch\(m => \(\{ \.\.\.m, cards: \[\.\.\.m\.cards, e\.card\] \}\)\)\n\s+\}/)
  assert.match(context, /const again = e\.card\?\.type === 'prefs' && e\.card\.visitor === true\n/)
  // Every card comes back but a confirmation (it would ask again for something already done).
  assert.match(context, /cards: \(m\.cards \|\| \[\]\)\.filter\(c => c\?\.type !== 'action'\)/)
  // What comes back from the database (JSON) draws the same line.
  const back = JSON.parse(JSON.stringify(NOTE))
  assert.equal(await render(back), await render(NOTE))
  assert.match(await render(back), /I can&#x27;t rate how safe an area is/)
  // The line comes after the results: the server sends it after the cards,
  // and the answer draws its cards in the order they arrived.
  assert.match(read('src/components/chat/ChatView.jsx'), /\{m\.cards\.map\(\(card, i\) => <div key=\{i\} className="ck-card-slot">/)
})

// ---------------------------------------------------------------- items 2 and 3: one home per card, straight about dates
test('a web card: one home, one link to that home, what the source says about dates', async () => {
  const html = await render(WEB, { outside: false })
  assert.equal(count(html, /<article class="ck-web">/g), 2)
  // The only links are the two homes' own pages, opened in a new tab.
  assert.deepEqual(hrefs(html), [HOME.url, UNDATED.url])
  assert.equal(count(html, /target="_blank" rel="noopener noreferrer nofollow"/g), 2)
  const t = text(html)
  assert.match(t, /Zumper \$5,895\/mo as listed on Zumper See all fees on Zumper\. 3 bed, 2 bath · 233 Broadway #12A Listed December 3, 2026 · Available January 1, 2027 See photos on Zumper/)
  // No date on the source: it says so.
  assert.match(t, /Example Realty \$4,200\/mo as listed on Example Realty See all fees on Example Realty\. For rent Date not shown See photos on Example Realty/)
  assert.equal(count(html, /<div class="ck-web-date ck-web-nodate">Date not shown<\/div>/g), 1)
  assert.equal(count(html, /<div class="ck-web-date">/g), 1)
  // Still nothing a Cuna has: no photo, no Verified, no tour, no save (the save card now says "Save this Cuna?").
  assert.doesNotMatch(html, /<img|Verified<|Request a tour|Save this home|Save this Cuna/)
  // The same words and the same Badge as the inbox row (OutsideRowTag).
  assert.match(html, /Found on the web/)
})

// A home whose price Cuna could not confirm: no price, and where to see it.
const NO_PRICE = {
  url: 'https://www.corcoran.com/listing/for-rent/88-greenwich-street-1201-manhattan-ny-10006/22891234/regionId/1',
  source: 'Corcoran', price: '', beds: '', area: '', kind: 'rent', address: '88 Greenwich Street #1201',
  listed: '', available: '', page_date: '', date_line: 'Date not shown', date_shown: false, portal: false,
  price_on_site: true, msg: 'k3f.0123456789abcdef01234567',
}
test('the price line: a confirmed price, "See the price on [site]" for a card marked so, nothing for anything else', () => {
  assert.equal(PRICE_ON_SITE('Corcoran'), 'See the price on Corcoran')
  assert.equal(PRICE_ON_SITE(''), 'See the price on the other site')
  assert.deepEqual(webPriceLine(HOME), { text: '$5,895/mo', onSite: false, listedOn: 'Zumper' })
  assert.deepEqual(webPriceLine(NO_PRICE), { text: 'See the price on Corcoran', onSite: true })
  // a price always wins over the mark, and the mark must be the server's own true
  assert.deepEqual(webPriceLine({ ...NO_PRICE, price: '$4,000' }), { text: '$4,000', onSite: false, listedOn: 'Corcoran' })
  assert.equal(webPriceLine({ ...NO_PRICE, price_on_site: 'yes' }), null)
  // a card saved before this existed: its price as before, or no line at all
  assert.deepEqual(webPriceLine({ url: HOME.url, source: 'Zumper', price: '$5,895/mo', beds: '3 bed', kind: 'rent' }), { text: '$5,895/mo', onSite: false, listedOn: 'Zumper' })
  for (const none of [{}, null, undefined, { price: '' }, { price: '  ' }, { price: 4000 }, TYPED.item]) assert.equal(webPriceLine(none), null)
  assert.equal(webFacts(NO_PRICE), '88 Greenwich Street #1201')
  const found = scanDescription(PRICE_ON_SITE('Corcoran'))
  assert.equal(found.blocked.length + found.flagged.length, 0)
})

test('a web card with no confirmed price: "See the price on [site]" where the price would be, quieter, and the same link button', async () => {
  const html = await render({ type: 'web', note: WEB_AVAILABILITY, items: [HOME, NO_PRICE] }, { outside: false })
  assert.equal(count(html, /<article class="ck-web">/g), 2)
  assert.equal(count(html, /<div class="ck-web-price">\$5,895\/mo <span class="ck-web-asof">as listed on Zumper<\/span><\/div>/g), 1)
  assert.equal(count(html, /<div class="ck-web-onsite">See the price on Corcoran<\/div>/g), 1)
  assert.equal(count(html, /class="ck-web-price"/g), 1, 'the line without a price is not drawn as a price')
  // In the price's place: after the site's name, before the facts.
  assert.match(text(html), /Corcoran See the price on Corcoran 88 Greenwich Street #1201 Date not shown See photos on Corcoran/)
  assert.doesNotMatch(text(html).split('Found on the web').at(-1).split('See photos on Corcoran')[0], /\$/)
  // The link button is the same one.
  assert.deepEqual(hrefs(html), [HOME.url, NO_PRICE.url])
  assert.equal(count(html, /<a class="btn-secondary btn-sm ck-web-link" href="[^"]+" target="_blank" rel="noopener noreferrer nofollow">/g), 2)
  // "Ask if it's still available" is there as on any signed card.
  const on = await render({ type: 'web', items: [NO_PRICE] })
  assert.deepEqual([...on.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map(m => text(m[1]).trim()), ["Ask if it's still available"])
  // Quieter than a price, from tokens, and it wraps on a narrow phone.
  const rule = /\.ck-web-onsite \{([^}]*)\}/.exec(CSS)[1]
  assert.match(rule, /font-size: var\(--text-sm\)/); assert.match(rule, /color: var\(--text-muted\)/); assert.match(rule, /overflow-wrap: anywhere/); assert.match(rule, /max-width: 100%/)
  assert.match(/\.ck-web-price \{([^}]*)\}/.exec(CSS)[1], /font-size: var\(--text-lg\)/)
  assert.match(/\.ck-web \{([^}]*)\}/.exec(CSS)[1], /min\(240px, 78vw\)/, 'a card is never wider than a 375px screen')
  // An old saved card (a price, no mark) is drawn as it always was.
  const old = await render({ type: 'web', items: [{ url: HOME.url, source: 'Zumper', price: '$5,895/mo', beds: '3 bed', area: 'Financial District', kind: 'rent' }] }, { outside: false })
  assert.match(old, /<div class="ck-web-price">\$5,895\/mo <span class="ck-web-asof">as listed on Zumper<\/span><\/div>/)
  assert.doesNotMatch(old, /See the price/)
})

test('under the web cards: Cuna cannot confirm they are still available', async () => {
  assert.equal(WEB_AVAILABILITY, "Cuna found these on other sites and can't confirm they're still available.")
  const html = await render(WEB, { outside: false })
  assert.equal(count(html, /Cuna found these on other sites and can&#x27;t confirm they&#x27;re still available\./g), 1)
  // After the row of cards: ONE quiet paragraph, the three fixed sentences word for word and in order.
  assert.ok(html.indexOf('ck-web-note') > html.lastIndexOf('</article>'))
  assert.equal(count(html, /<p class="ck-web-note">/g), 1)
  assert.match(text(html), /Cuna found these on other sites and can't confirm they're still available\. Found on the web, not verified by Cuna\. Confirm a home is real and available, and never send money before you've seen it\./)
  // Not a yellow box: small and muted, no fill and no border, and the old box is gone.
  assert.doesNotMatch(html, /ck-warning/); assert.doesNotMatch(CSS, /\.ck-warning/); assert.doesNotMatch(CARDS_SRC, /ck-warning/)
  const note = /\.ck-web-note \{([^}]*)\}/.exec(CSS)[1]
  assert.match(note, /font-size: var\(--text-xs\)/); assert.match(note, /color: var\(--text-muted\)/)
  assert.doesNotMatch(note, /background|border/)
  // A chat saved before the server sent the line still gets it: the rule is "under web cards".
  const old = await render({ type: 'web', items: [{ url: HOME.url, source: 'Zumper', price: '$5,895/mo', beds: '3 bed', area: 'Financial District', kind: 'rent' }] }, { outside: false })
  assert.equal(count(old, /Cuna found these on other sites and can&#x27;t confirm they&#x27;re still available\./g), 1)
  assert.match(old, /not verified by Cuna/)
  // And such a card has no date to show, so it says that.
  assert.match(old, /Date not shown/)
})

test('"Ask if it\'s still available" is the one button on a web card, only with outside messaging on and a signed card', async () => {
  assert.equal(ASK_AVAILABLE_LABEL, "Ask if it's still available")
  const buttons = (html) => [...html.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map(m => text(m[1]).trim())
  // On, and the first card carries the server's token; the second does not.
  assert.deepEqual(buttons(await render(WEB)), ["Ask if it's still available"])
  // It is the solid one on the card (the shared Button at its default); "See photos on [site]" stays outlined.
  assert.match(CONTACT_SRC, /<Button size="sm" icon=\{HelpCircle\} className="ck-web-act" onClick=\{\(\) => start\('availability'\)\}>\{ASK_AVAILABLE_LABEL\}<\/Button>/)
  assert.doesNotMatch(CONTACT_SRC, />Message agent<\/Button>/)
  // Signed out: the button is there (a tap sends the person to sign in).
  assert.deepEqual(buttons(await render(WEB, { auth: { user: null, profile: null } })), ["Ask if it's still available"])
  // Off: nothing, and the footer is empty so it takes no room.
  const off = await render(WEB, { outside: false })
  assert.deepEqual(buttons(off), [])
  assert.equal(count(off, /<div class="ck-web-foot"><\/div>/g), 2)
  assert.match(CSS, /\.ck-web-foot:empty \{ display: none; \}/)
  // A poster: nothing.
  assert.deepEqual(buttons(await render(WEB, { auth: POSTER })), [])
  // No token: nothing, even with the switch on.
  assert.deepEqual(buttons(await render({ type: 'web', items: [UNDATED] })), [])
})

test('one flow, one way to send: the availability button is the same lookup with a different opening message', () => {
  // The component: one lookup call, one send call, no fetch of its own.
  assert.equal(count(CONTACT_SRC, /findAgentContact\(/g), 1)
  assert.equal(count(CONTACT_SRC, /sendOutsideFirst\(/g), 1)
  assert.doesNotMatch(CONTACT_SRC, /\bfetch\(/)
  assert.doesNotMatch(CARDS_SRC, /\bfetch\(/)
  assert.match(CONTACT_SRC, /if \(!OUTSIDE_ON \|\| !web\?\.msg \|\| !web\?\.url\) return null/)
  assert.match(CONTACT_SRC, /onClick=\{\(\) => start\('availability'\)\}>\{ASK_AVAILABLE_LABEL\}/)
  assert.match(CONTACT_SRC, /findAgentContact\(web, \{ intent: why \}\)/)
  // A second button pressed while the lookup runs decides the opening message.
  assert.match(CONTACT_SRC, /latestIntent\.current = why\s+\/\/[^\n]*\n[^\n]*\n\s+if \(phase === 'finding'\) return/)
  assert.match(CONTACT_SRC, /firstMessage\(web, \{ intent: now, draft: now === why \? out\.draft : '' \}\)/)
  // The card goes back to the server whole, and the send is the old one.
  assert.match(CONTACT_SRC, /sendOutsideFirst\(\{ card: web, found: result, message: body \}\)/)
  // The lookup: the same action, `intent` added only for this button.
  assert.match(OUTSIDE_SRC, /post\('\/api\/chat', \{ action: 'agent_contact', card, \.\.\.\(intent === 'availability' \? \{ intent \} : \{\}\) \}\)/)
  assert.equal(count(OUTSIDE_SRC, /action: 'outside_send'/g), 1)
  // The message box opens with the server's draft, which the person can edit.
  assert.equal(firstMessage(HOME, { intent: 'availability', draft: 'From the server.' }), 'From the server.')
  assert.equal(firstMessage(HOME, { intent: 'availability' }), ASK_AVAILABLE_MESSAGE)
  assert.equal(firstMessage(HOME, { intent: 'availability', draft: '  ' }), ASK_AVAILABLE_MESSAGE)
  assert.equal(firstMessage(HOME), 'Hi, I found your listing in Financial District on Zumper. Is it still available, and when could I see it?')
  assert.match(CONTACT_SRC, /label="Your message, as it will be sent"/)
  // Pressing the other button swaps the opening message, never the person's own words.
  assert.equal(isStockMessage('', HOME), true)
  assert.equal(isStockMessage(ASK_AVAILABLE_MESSAGE, HOME), true)
  assert.equal(isStockMessage(firstMessage(HOME), HOME), true)
  assert.equal(isStockMessage('Hello, is the kitchen new?', HOME), false)
  // "Write your own": offered on the confirmation card only
  // while the box holds the opening question; it empties the box and puts
  // the cursor there. Nothing is sent.
  assert.match(CONTACT_SRC, /\{!typed && text\.trim\(\) && isStockMessage\(text, web\) && \(\s*<Button variant="text" size="sm" onClick=\{writeOwn\} disabled=\{sending\}>Write your own<\/Button>/)
  assert.match(CONTACT_SRC, /function writeOwn\(\) \{\n\s+setText\(''\); setIntent\(''\); latestIntent\.current = ''; setError\(''\)\n\s+requestAnimationFrame\(\(\) => field\.current\?\.focus\(\)\)/)
  assert.match(CONTACT_SRC, /ref=\{field\} as="textarea" id="oc-text"/)
})

test('the date line: what the source states, the page date, or "Date not shown"', () => {
  assert.equal(DATE_NOT_SHOWN, 'Date not shown')
  assert.equal(webDateLine(HOME), 'Listed December 3, 2026 · Available January 1, 2027')
  assert.equal(webDateLine({ date_line: 'Updated November 30, 2026' }), 'Updated November 30, 2026')
  assert.equal(webDateLine({ date_line: 'Page dated December 1, 2026' }), 'Page dated December 1, 2026')
  assert.equal(webDateLine(UNDATED), 'Date not shown')
  // Without the ready line, the same from the parts.
  assert.equal(webDateLine({ listed: 'Listed December 3, 2026', available: '' }), 'Listed December 3, 2026')
  assert.equal(webDateLine({ available: 'Available now' }), 'Available now')
  assert.equal(webDateLine({ page_date: 'December 3, 2026' }), 'Page dated December 3, 2026')
  for (const none of [{}, null, undefined, { date_line: '  ' }, { date_line: 7 }]) assert.equal(webDateLine(none), 'Date not shown')
  // A listing date the server read as a day: its age on the day the card is
  // read, so a card in a chat saved weeks ago looks its age.
  const now = Date.UTC(2026, 11, 18, 15)
  assert.equal(webDateLine({ ...HOME, listed_on: '2026-12-03' }, now), 'Listed 2 weeks ago · Available January 1, 2027')
  assert.equal(webDateLine({ listed_on: '2026-12-18' }, now), 'Listed today')
  assert.equal(webDateLine({ listed_on: '2026-12-17' }, now), 'Listed yesterday')
  assert.equal(webDateLine({ listed_on: '2026-12-15' }, now), 'Listed 3 days ago')
  assert.equal(webDateLine({ listed_on: '2026-12-03' }, Date.UTC(2027, 1, 20)), 'Listed 2 months ago')
  assert.equal(webDateLine({ page_on: '2026-12-01', date_line: 'Page dated December 1, 2026' }, now), 'Page dated December 1, 2026 (2 weeks ago)')
  // A page day never relabels a listing or "Updated" line, and a day that is not a day changes nothing.
  assert.equal(webDateLine({ page_on: '2026-12-01', date_line: 'Updated November 30, 2026' }, now), 'Updated November 30, 2026')
  for (const bad of ['', 'soon', '2026-13-40x', '2027-01-01', 7, null]) {
    assert.equal(webDateLine({ listed_on: bad, date_line: 'Listed December 3, 2026' }, now), 'Listed December 3, 2026')
  }
  assert.equal(agoWords('2025-12-01', now), 'over a year ago')
  assert.equal(webDateShown(HOME), true)
  assert.equal(webDateShown(UNDATED), false)
  // Beds, then the street address when the page states one, else the area.
  assert.equal(webFacts(HOME), '3 bed, 2 bath · 233 Broadway #12A')
  assert.equal(webFacts({ beds: '1 bed', area: 'Astoria' }), '1 bed · Astoria')
  assert.equal(webFacts({ beds: '', area: '', kind: 'sale' }), 'For sale')
  assert.equal(webFacts({}), 'For rent')
})

test('a page of many homes is a "browse" card: a labelled link, never a home', async () => {
  const html = await render(BROWSE)
  assert.deepEqual(hrefs(html), [BROWSE.items[0].url])
  assert.match(html, /target="_blank" rel="noopener noreferrer nofollow"/)
  assert.match(html, /<span class="ck-browse-label">Browse 3-bedrooms in Manhattan on Zumper<\/span>/)
  assert.match(html, /\(opens in a new tab\)/)
  assert.match(text(html), /More to look through on other sites\. Cuna has not checked these pages\./)
  // Clearly not a home: none of a home card's parts, no price, no address, no agent button.
  assert.doesNotMatch(html, /ck-web\b|ck-web-price|ck-web-date|<article|<button|\$\d|Message agent|still available|From the web|Found on the web/)
  // The server's label is shown as it is; extra fields are never drawn.
  const sneaky = await render({ type: 'web_browse', items: [{ ...BROWSE.items[0], price: '$5,895/mo', address: '233 Broadway' }] })
  assert.doesNotMatch(sneaky, /5,895|233 Broadway/)
  // Up to three, one row each; a row with no label or no plain web address is left out.
  const three = await render({ type: 'web_browse', items: [
    BROWSE.items[0],
    { url: 'https://www.apartments.com/new-york-ny/3-bedrooms/', source: 'Apartments.com', label: 'Browse 3-bedrooms in New York on Apartments.com', kind: 'rent' },
    { url: 'javascript:alert(1)', source: 'X', label: 'Browse homes on X' },
    { url: 'https://example.com/list', source: 'Y', label: '' },
  ] })
  assert.equal(count(three, /<a class="ck-browse-link"/g), 2)
  assert.doesNotMatch(three, /javascript:/)
  assert.equal(await render({ type: 'web_browse', items: [] }), '')
})

test('a web card is never drawn for something that is not a plain web address', async () => {
  assert.equal(await render({ type: 'web', note: WEB_AVAILABILITY, items: [{ ...HOME, url: 'javascript:alert(1)' }] }), '')
  assert.equal(safeHref('https://example.com/a?b=1'), 'https://example.com/a?b=1')
  assert.equal(safeHref(' http://example.com '), 'http://example.com')
  for (const bad of ['javascript:alert(1)', 'data:text/html,x', '//example.com', '/found/abc', 'https://exa mple.com', 'https://x.com/"onclick', '', null, 7, {}]) assert.equal(safeHref(bad), '', String(bad))
})

// ---------------------------------------------------------------- item 5: found it somewhere else
test('a home found elsewhere: what the person typed, one "Find the agent" button, and no link to a page that does not exist', async () => {
  const html = await render(TYPED)
  const t = text(html)
  assert.match(t, /A home you found somewhere else/)
  assert.match(t, /Address 350 West 42nd Street Apt 12B Agent Jane Roe Brokerage Example Realty/)
  assert.match(t, /Cuna has not opened the other site or checked the home\. Nothing is sent until you see the message and tap Send\./)
  assert.equal(count(html, /<button/g), 1)
  assert.match(html, /<button type="button" class="btn-primary btn-sm"[^>]*>.*?Find the agent<\/button>/)
  // The stand-in address is on Cuna's own domain and is not a page: never a link.
  assert.deepEqual(hrefs(html), [])
  assert.doesNotMatch(html, /hellocuna\.com\/found/)
  // The same flow as "Message agent": the item goes back whole (with `typed`).
  assert.match(CARDS_SRC, /<AgentContact web=\{item\} typed linked=\{Boolean\(pageUrl\)\} \/>/)
  // Only what was typed is shown.
  const some = text(await render({ ...TYPED, item: { ...TYPED.item, typed: { address: '', agent: 'Jane Roe', brokerage: 'Example Realty' } } }))
  assert.match(some, /Agent Jane Roe Brokerage Example Realty/)
  assert.doesNotMatch(some, /Address/)
})

test('a home found elsewhere: gone when Cuna cannot do it (no token, a poster); with the browser switch off, one plain line and no button', async () => {
  const off = await render(TYPED, { outside: false })
  assert.equal(off, '<p class="ck-note">Cuna can&#x27;t reach agents on other sites yet.</p>')
  assert.equal(await render({ ...TYPED, item: { ...TYPED.item, msg: undefined } }, { outside: false }), '')
  assert.equal(await render({ ...TYPED, item: { ...TYPED.item, msg: undefined } }), '')
  assert.equal(await render(TYPED, { auth: POSTER }), '')
  assert.equal(await render({ type: 'found_home', has_link: false }), '')
  // Signed out: the card shows; the button sends the person to sign in first.
  assert.match(await render(TYPED, { auth: { user: null, profile: null } }), /Find the agent/)
})

test('a home found elsewhere WITH a real page (a pasted link) may link to it; a stand-in never does, whatever the card says', async () => {
  const real = { ...TYPED, has_link: true, item: { ...TYPED.item, url: 'https://www.examplerealty.com/listing/88213', source: 'Example Realty' } }
  const html = await render(real)
  assert.deepEqual(hrefs(html), ['https://www.examplerealty.com/listing/88213'])
  assert.match(html, /View on Example Realty/)
  // has_link must be exactly true.
  assert.deepEqual(hrefs(await render({ ...real, has_link: 'yes' })), [])
  // Inside the confirmation sheet a stand-in is refused too, even if has_link were wrong.
  assert.match(CONTACT_SRC, /const pageUrl = linked && !isTypedUrl\(web\.url\) \? safeHref\(web\.url\) : ''/)
  assert.equal(count(CONTACT_SRC, /href=\{web\.url\}/g), 0)
  assert.equal(TYPED_PREFIX, 'https://hellocuna.com/found/')
  assert.equal(isTypedUrl(TYPED.item.url), true)
  assert.equal(isTypedUrl(HOME.url), false)
  // The same answer as the server's test, case by case.
  for (const x of [
    null, undefined, '', 7, 'not a url', TYPED.item.url, HOME.url, 'http://hellocuna.com/found/abc', 'https://www.hellocuna.com/found/abc',
    'https://HELLOCUNA.com/found/abc', 'https://hellocuna.com/listing/1', 'https://hellocuna.com/found', 'https://nothellocuna.com/found/abc',
    'https://hellocuna.com.evil.example/found/abc', 'https://evil.example/found/abc', 'https://app.hellocuna.com/found/abc',
  ]) assert.equal(isTypedUrl(x), serverIsTypedUrl(x), String(x))
  assert.equal(isTypedUrl('https://hellocuna.com/listing/1'), false)
  assert.equal(isTypedUrl('https://www.hellocuna.com/found/abc'), true)
  // The inbox: such a conversation's header is not a link.
  assert.match(THREAD_SRC, /isTypedUrl\(conv\.listing_url\) \|\| !safeHref\(conv\.listing_url\) \? \(\s*<div className="ms-listing ms-listing-plain">/)
  assert.equal(count(THREAD_SRC, /href=\{conv\.listing_url\}/g), 1)
  // Its notices never say "reach them on another site" (the stored stand-in name).
  assert.match(THREAD_SRC, /const reachOn = typedHome \? 'the site where you found the home' : site/)
  assert.equal(count(THREAD_SRC, /reach them on \{site\}|reach them on ' \+ site/g), 0)
  assert.equal(count(THREAD_SRC, /reach them on \{reachOn\}|reach them on ' \+ reachOn/g), 2)
  // And its header does not print the same sentence twice when only an agent was typed.
  assert.match(THREAD_SRC, /conv\.address !== TYPED_TITLE && <span className="ms-listing-facts">/)
})

test('a home found elsewhere: the opening message names the typed address, and nothing the person did not type', () => {
  assert.equal(firstMessage(TYPED.item), 'Hi, I am interested in the home at 350 West 42nd Street Apt 12B. Is it still available, and when could I see it?')
  assert.equal(firstMessage({ ...TYPED.item, typed: { agent: 'Jane Roe', brokerage: 'Example Realty' } }), 'Hi, I am interested in one of your listings. Is it still available, and when could I see it?')
  assert.deepEqual(typedLines(TYPED.item.typed), [
    { label: 'Address', value: '350 West 42nd Street Apt 12B' }, { label: 'Agent', value: 'Jane Roe' }, { label: 'Brokerage', value: 'Example Realty' },
  ])
  assert.deepEqual(typedLines({ address: ' ', agent: 7, other: 'x' }), [])
  assert.deepEqual(typedLines(null), [])
})

// ---------------------------------------------------------------- item 6: the last resort
test('"Search this on StreetEasy" is only a link, built in the browser from the criteria', async () => {
  assert.equal(STREETEASY_LABEL, 'Search this on StreetEasy')
  const html = await render(STREETEASY)
  assert.deepEqual(hrefs(html), [streetEasyUrl(STREETEASY.criteria)])
  assert.deepEqual(hrefs(html), ['https://streeteasy.com/for-rent/astoria/price:-4000%7Cbeds%3E=2'])
  assert.match(html, /<a class="btn-secondary btn-sm" href="[^"]+" target="_blank" rel="noopener noreferrer">Search this on StreetEasy/)
  assert.match(html, /\(opens in a new tab\)/)
  const t = text(html)
  assert.match(t, /Run the same search on StreetEasy: Rentals in Astoria, 2 or more bedrooms, up to \$4,000\./)
  assert.match(t, /It opens StreetEasy in your browser\. Cuna does not read or copy anything from StreetEasy\./)
  assert.doesNotMatch(t, /wider area/)
  // An area StreetEasy has no single page for: the link is wider, and says so.
  const wide = await render({ ...STREETEASY, criteria: { kind: null, beds_min: 3, price_min: null, price_max: null, areas: [], other_areas: ['Downtown'] } })
  assert.deepEqual(hrefs(wide), ['https://streeteasy.com/for-rent/manhattan/beds%3E=3'])
  assert.match(text(wide), /Rentals in Manhattan, 3 or more bedrooms\. StreetEasy searches one area at a time, so this link covers the wider area\./)
  // A card with no criteria still gives a working link, and a URL in the card is ignored.
  assert.deepEqual(hrefs(await render({ type: 'streeteasy', url: 'https://evil.example/x', criteria: { url: 'https://evil.example/y' } })), ['https://streeteasy.com/for-rent/nyc'])
  // Not for a poster. No switch: it is a plain link.
  assert.equal(await render(STREETEASY, { auth: POSTER }), '')
  assert.equal(await render(STREETEASY, { outside: false }), html)
  // Nothing in src/ ever requests a StreetEasy page.
  for (const src of [CARDS_SRC, read('src/lib/streetEasyLink.js')]) assert.doesNotMatch(src, /fetch\(|XMLHttpRequest|<iframe|<img/)
})

// ---------------------------------------------------------------- the "Get an alert" card
const ALERT = { type: 'action', action: 'save_search', auto: true, search: { filters: { listing_type: 'rent', beds_min: '2', price_max: '9000' }, neighborhoods: [{ id: 'h1', name: 'Tribeca' }] } }

test('"Get an alert": what it covers in plain words, one Confirm, and nothing saved until it is tapped', async () => {
  const html = await render(ALERT)
  const words = text(html)
  assert.match(html, /<span class="ck-confirm-name">Get an alert<\/span>/)
  // The company and the place are each said once (wording round: a place on Cuna is "a Cuna").
  assert.match(words, /You hear when a Cuna like this is posted: .*Tribeca.*\. It does not cover other sites\. Agents do not see it\./)
  // Terms says "only after you tap Confirm on a card": the button keeps that word.
  assert.deepEqual([...html.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map(m => text(m[1]).trim()), ['Confirm', 'Cancel'])
  assert.doesNotMatch(words, /What will happen|What is shared|saved search is added to your profile/)
  // The save happens only inside confirm(), behind the button.
  assert.match(CARDS_SRC, /async function confirm\(\) \{[\s\S]*createSavedSearch\(user\.id/)
  assert.match(CARDS_SRC, /onChange\(\{ done: 'Alert on for new matches on Cuna\.' \}\)/)
  // Once confirmed the card is one line.
  assert.match(text(await render({ ...ALERT, done: 'Alert on for new matches on Cuna.' })), /Alert on for new matches on Cuna\./)
  // A poster never sees it.
  assert.equal(await render(ALERT, { auth: POSTER }), '')
})

test('a visitor\'s confirmation card: "Sign up" first, "Sign in" beside it, and the chat is kept', async () => {
  const html = await render(ALERT, { auth: { user: null, profile: null } })
  assert.deepEqual([...html.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map(m => text(m[1]).trim()), ['Sign up', 'Sign in', 'Cancel'])
  assert.match(text(html), /This chat will still be here\./)
  assert.doesNotMatch(html, />Confirm</)
  // New people land on Create account; the plain link goes to Sign in. Both come back to this page.
  // (The hook is in its own small file, so the sidebar can use it without the cards.)
  assert.match(read('src/components/chat/useSignIn.js'), /navigate\(\(door === 'login' \? '\/login' : '\/register'\) \+ '\?next=' \+ encodeURIComponent\(location\.pathname \+ location\.search\)\)/)
  assert.match(CARDS_SRC, /const join = useSignIn\(\)\n  const signIn = useSignIn\('login'\)/)
  // A card that still waits is marked, so the chat can scroll to it after sign-up.
  assert.match(html, /data-ck-pending=""/)
  assert.doesNotMatch(await render({ ...ALERT, done: 'Alert on.' }), /data-ck-pending/)
})

// ---------------------------------------------------------------- the rest
test('a card type the browser does not know draws nothing', async () => {
  assert.equal(await render({ type: 'something_new', text: 'x' }), '')
})

test('copy and style rules: plain words, no em dash, tokens only, no inline styles', () => {
  for (const src of [CARDS_SRC, CONTACT_SRC, read('src/lib/webCards.js'), read('src/lib/streetEasyLink.js')]) {
    assert.doesNotMatch(src, /[—–]/)
    assert.doesNotMatch(src, /cuna['’]s assistant/i)
    assert.doesNotMatch(src, /\sstyle=\{/)
  }
  assert.doesNotMatch(CSS, /#[0-9a-fA-F]{3,8}\b/)
  assert.doesNotMatch(CSS, /rgba?\(/)
  // The fixed sentences on the new cards pass the fair-housing scan.
  const words = [
    'More to look through on other sites. Cuna has not checked these pages.',
    'Get an alert', 'It does not cover other sites. Agents do not see it.', 'Alert on for new matches on Cuna.',
    'Sign up', 'This chat will still be here.',
    'A home you found somewhere else',
    'This is what you told Cuna. Cuna has not opened the other site or checked the home. Nothing is sent until you see the message and tap Send.',
    'Want to look further?',
    'It opens StreetEasy in your browser. Cuna does not read or copy anything from StreetEasy.',
    'StreetEasy searches one area at a time, so this link covers the wider area.',
    firstMessage(TYPED.item), firstMessage(HOME), ASK_AVAILABLE_MESSAGE,
  ]
  for (const w of words) {
    assert.ok(CARDS_SRC.includes(w) || w === ASK_AVAILABLE_MESSAGE || w.startsWith('Hi, '), w)
    const found = scanDescription(w)
    assert.equal(found.blocked.length + found.flagged.length, 0, w)
  }
})

test('the conversation with an agent on another site says who wrote last, from the messages, never "Verified"', () => {
  assert.equal(agentStatusLine([]), '')
  assert.equal(agentStatusLine(null), '')
  const sent = { sender: 'renter', created_at: '2026-12-17T15:00:00Z' }
  const answered = { sender: 'agent', created_at: '2026-12-18T16:00:00Z' }
  assert.equal(agentStatusLine([sent]), 'Waiting for the agent')
  assert.equal(agentStatusLine([sent, answered]), 'Agent answered Dec 18')
  // The renter wrote again after the answer: waiting again, whatever the order read.
  assert.equal(agentStatusLine([{ sender: 'renter', created_at: '2026-12-19T10:00:00Z' }, sent, answered]), 'Waiting for the agent')
  // New York's day, not the server's: 11pm on the 18th in New York is the 19th in UTC.
  assert.equal(agentStatusLine([{ sender: 'agent', created_at: '2026-12-19T04:00:00Z' }]), 'Agent answered Dec 18')
  // Rows that are not a message from one of the two are not counted.
  assert.equal(agentStatusLine([{ sender: 'system', created_at: '2026-12-20T00:00:00Z' }, { sender: 'agent', created_at: 'nope' }]), '')
  for (const line of [agentStatusLine([sent]), agentStatusLine([answered])]) assert.doesNotMatch(line, /verif/i)
  assert.match(THREAD_SRC, /const status = agentStatusLine\(messages\)/)
  assert.match(THREAD_SRC, /\{status && <p className="ms-day">\{status\}<\/p>\}/)
  assert.doesNotMatch(THREAD_SRC, /Verified/)
})

// ---------------------------------------------------------------- fees as the page lists them
test('a web card: the fees its page states under the price, and a note that the site has all of them', async () => {
  const FEES = { ...HOME, fees: ['No broker fee', 'Amenity fee: $150/mo'] }
  assert.deepEqual(webFeeLines(FEES), ['No broker fee', 'Amenity fee: $150/mo'])
  // only lines of the server's own shapes, never anything else
  assert.deepEqual(webFeeLines({ fees: ['Broker fee: $4,200', 'Call me at 555', 42, '<b>x</b>', 'Application fee: $20'] }), ['Broker fee: $4,200', 'Application fee: $20'])
  for (const none of [{}, null, { fees: 'No broker fee' }, HOME]) assert.deepEqual(webFeeLines(none), [])
  // the note: under a price or a fee, never under "See the price on [site]" alone
  assert.equal(webFeesNote(FEES), 'See all fees on Zumper.')
  assert.equal(webFeesNote(NO_PRICE), '')
  // a sale card has no fee lines, so its note says "costs"
  assert.equal(webFeesNote({ ...FEES, kind: 'sale', fees: [] }), 'See all costs on Zumper.')
  assert.equal(webFeesNote({ ...NO_PRICE, fees: ['No broker fee'] }), 'See all fees on Corcoran.')
  const html = await render({ type: 'web', items: [FEES] }, { outside: false })
  assert.match(html, /<ul class="ck-web-fees" aria-label="Fees"><li>No broker fee<\/li><li>Amenity fee: \$150\/mo<\/li><\/ul>/)
  assert.match(text(html), /Zumper \$5,895\/mo as listed on Zumper No broker fee Amenity fee: \$150\/mo See all fees on Zumper\. 3 bed/)
  // tokens only
  for (const cls of ['ck-web-asof', 'ck-web-fees', 'ck-web-feenote']) {
    const rule = new RegExp('\\.' + cls + ' \\{([^}]*)\\}').exec(CSS)[1]
    assert.doesNotMatch(rule, /#[0-9a-f]{3}|rgb\(|\d+px/i, cls)
  }
  for (const line of [...webFeeLines(FEES), webFeesNote(FEES)]) {
    const found = scanDescription(line)
    assert.equal(found.blocked.length + found.flagged.length, 0, line)
  }
})

// ---------------------------------------------------------------- Part 2: richer web cards
test('a web card ends with ONE link to the source, worded "See photos on [site]"', async () => {
  const html = await render(WEB, { outside: false })
  assert.equal(webSourceLabel(HOME), 'See photos on Zumper')
  assert.equal(webSourceLabel({}), 'See photos on the other site')
  assert.equal(count(html, /See photos on /g), 2)
  assert.equal(count(html, /View on /g), 0)
  // One link a card, and it is the home's own page.
  assert.equal(count(html, /<a /g), 2)
  assert.match(html, /<a class="btn-secondary btn-sm ck-web-link" href="[^"]+" target="_blank" rel="noopener noreferrer nofollow">See photos on Zumper/)
  assert.match(CARDS_SRC, /\{webSourceLabel\(w\)\} <ExternalLink/)
})

test('a web card shows the listing broker and baths the server read, in plain words, and never "Verified"', async () => {
  const rich = { ...HOME, beds: '3 bed', baths: '2 bath', broker: 'Jane Roe of Example Realty' }
  const html = await render({ type: 'web', note: WEB_AVAILABILITY, items: [rich, { ...UNDATED, broker: 'Verified Homes Realty' }] }, { outside: false })
  const t = text(html)
  assert.match(t, /3 bed · 2 bath · 233 Broadway #12A Listed by Jane Roe of Example Realty Listed December 3, 2026/)
  assert.equal(count(html, /Listed by /g), 1, 'a name with that word in it is not drawn')
  // The word is on no card. (The line UNDER the group says "not verified by
  // Cuna", which is the opposite claim and stays.)
  const articles = html.match(/<article[\s\S]*?<\/article>/g)
  assert.equal(articles.length, 2)
  for (const a of articles) assert.doesNotMatch(a, /verified/i)
  // Baths are not said twice, and only in the server's shape.
  assert.equal(webBaths({ beds: '3 bed, 2 bath', baths: '2 bath' }), '')
  assert.equal(webBaths({ beds: '3 bed', baths: 'two lovely baths' }), '')
  assert.equal(webBaths({ beds: '', baths: '1.5 bath' }), '1.5 bath')
  // The broker line: short, plain, or nothing.
  assert.equal(webBrokerLine({ broker: 'Compass' }), 'Listed by Compass')
  for (const bad of ['', 'x', 'A'.repeat(61), 'Jane <b>Roe</b>', 'jane@example.com', 'Verified Broker LLC', 'see www.example.com', 42, null]) assert.equal(webBrokerLine({ broker: bad }), '', String(bad))
  // Still no Request a tour and no Cuna Message button on a web card.
  assert.doesNotMatch(html, /Request a tour|>Message</)
})

test('a card with a full street address keeps a box for the map from the first paint; a card with only an area has none', async () => {
  const html = await render({ type: 'web', note: WEB_AVAILABILITY, items: [HOME, { ...UNDATED, area: 'Astoria' }] }, { outside: false })
  // HOME has "233 Broadway #12A": the map's box and the facts' box are there, empty, before anything is looked up.
  assert.equal(count(html, /<div class="ck-web-map">/g), 1)
  assert.equal(count(html, /<div class="ck-web-city" aria-hidden="true"><\/div>/g), 1)
  assert.doesNotMatch(html, new RegExp(CITY_FACTS_HEADING))
  // The box sits first in the card, where a photo would be.
  assert.match(html, /<article class="ck-web"><div class="ck-web-map">/)
  assert.match(CSS, /\.ck-web-map \{[^}]*aspect-ratio: 16 \/ 9/)
  assert.match(CSS, /\.ck-web-city \{[^}]*min-height:/)
})

test('what Cuna adds is under its own heading, links to the building page, and falls back quietly', async () => {
  const found = { state: 'found', line: '233 Broadway', data: { lat: 40.71, lng: -74.0, neighborhood: 'Financial District', routes: ['R', 'W'], building: { bbl: '1001230001', line: 'Built 1913 · 57 floors · 34 homes · Office building' } } }
  const html = await renderExtras(found)
  const t = text(html)
  assert.equal(CITY_FACTS_HEADING, 'From city records and Cuna')
  assert.match(t, /From city records and Cuna Financial District Built 1913 · 57 floors · 34 homes · Office building See the building on Cuna/)
  assert.deepEqual(hrefs(html), ['/building/1001230001'])
  // The building line is one line; its full text is the title.
  assert.match(html, /<div class="ck-web-cityline ck-web-cityfacts" title="Built 1913 · 57 floors · 34 homes · Office building">/)
  assert.match(CSS, /\.ck-web-cityname, \.ck-web-cityfacts \{[^}]*text-overflow: ellipsis; white-space: nowrap;/)
  // No map token here: the quiet placeholder, not an error.
  assert.match(html, /<div class="ck-web-map"><div class="ck-web-mapwait" aria-hidden="true">/)
  assert.doesNotMatch(html, /not available|error|verified|<img/i)
  // No building in city records: the card goes without building facts.
  const bare = await renderExtras({ ...found, data: { ...found.data, building: null } })
  assert.deepEqual(hrefs(bare), [])
  assert.match(text(bare), /From city records and Cuna Financial District\s*$/)
  // An area-only card: nothing at all.
  assert.equal(await renderExtras({ state: 'none', data: null, line: '' }), '')
})

test('the map is one still picture with a pin, not a live map per card', async () => {
  const found = { state: 'found', line: '233 Broadway', data: { lat: 40.71274, lng: -74.00831, neighborhood: '', routes: [], building: null } }
  const html = await renderExtras(found, { token: 'pk.test-token' })
  assert.equal(count(html, /<img /g), 1)
  assert.match(html, /<img class="ck-web-mapimg" src="https:\/\/api\.mapbox\.com\/styles\/v1\/mapbox\/light-v11\/static\/pin-s\+C4714A\(-74\.00831,40\.71274\)\/-74\.00831,40\.71274,15,0\/480x270@2x\?access_token=pk\.test-token" loading="lazy"[^>]* alt="Map of the area around 233 Broadway"/)
  // No live map, and no landmark region per card.
  const UI = read('src/components/chat/WebCardExtras.jsx')
  assert.doesNotMatch(UI.replace(/\/\/.*$/gm, ''), /MapView|loadMapbox|mapboxgl|role="region"/)
  assert.doesNotMatch(html, /role="region"/)
  assert.match(UI, /onError=\{\(\) => setBroken\(src\)\}/)
  assert.match(CSS, /\.ck-web-mapimg \{[^}]*pointer-events: none;/)
})

test('a lookup that failed draws the plain boxes with no sentence; a confirmed no-match takes both boxes away', async () => {
  const wait = await renderExtras({ state: 'wait', data: null, line: '233 Broadway' })
  const failed = await renderExtras({ state: 'failed', data: null, line: '233 Broadway' })
  assert.equal(failed, wait)
  assert.equal(text(failed).trim(), '', 'no words at all')
  assert.match(failed, /<div class="ck-web-map">.*<div class="ck-web-city" aria-hidden="true"><\/div>/)
  assert.equal(await renderExtras({ state: 'nomatch', data: null, line: '233 Broadway' }), '')
  const UI = read('src/components/chat/WebCardExtras.jsx')
  assert.doesNotMatch(UI, /No city records/)
  // A failure puts the "asked" flag back, so the next time the card nears the screen asks again.
  assert.match(UI, /\.catch\(\(\) => \{ if \(alive\) \{ setAnswer\(\{ key, state: 'failed', data: null \}\); setAsked\(false\) \} \}\)/)
  // The answer belongs to one address: another key reads as waiting.
  assert.match(UI, /const mine = answer\.key === key/)
})

test('a signed-out chat kept in the browser never holds the broker or the baths', async () => {
  const CHAT_SRC = read('src/lib/chat.js')
  assert.match(CHAT_SRC, /const forKeeping = \(messages\) => messages\.map\(m => \(Array\.isArray\(m\?\.cards\) \? \{ \.\.\.m, cards: cardsForSaving\(m\.cards\) \} : m\)\)/)
  assert.match(CHAT_SRC, /sessionStorage\.setItem\(TAB_KEY, JSON\.stringify\(\{ messages: forKeeping\(messages\.slice\(-60\)\) \}\)\)/)
  assert.match(CHAT_SRC, /writeCarry\(local\(\), forKeeping\(messages\), \{ id, panel, email \}\)/)
  assert.equal(count(CHAT_SRC, /sessionStorage\.setItem\(TAB_KEY/g), 1)
  // What that does to a message's cards.
  const rich = { ...HOME, broker: 'Jane Roe', baths: '2 bath' }
  const kept = cardsForSaving([{ type: 'web', note: WEB_AVAILABILITY, items: [rich] }, NOTE])
  assert.deepEqual(kept, [{ type: 'web', note: WEB_AVAILABILITY, items: [HOME] }, NOTE])
  assert.doesNotMatch(JSON.stringify(kept), /Jane Roe|"baths"|"broker"/)
})
