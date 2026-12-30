import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { LANDING, LANDING_PHOTOS, MAX_BAND_PHOTOS, BROKERS, PAGE_META, landingMeta, landingPhotos, brokersMeta, heroCopy, brokersSub, askBoxLine, ASK_BOX_LINE, ASK_BOX_LINE_WEB, FOOTER_LINKS, FOOTER_MORE_LINKS, FOOTER_COPYRIGHT, FOOTER_CONTACT, CONTACT_EMAIL, PRICE_CHOICES, priceChoices, priceChoiceLabel, BOROUGH_ORDER, hoodGroups, searchHref, AGENT_PITCH, AGENT_PITCH_OUTSIDE } from '../src/lib/landingContent.js'
import { pickFeatured, fetchFeatured, FEATURED_MAX, FEATURED_READ, FEATURED_COLUMNS } from '../src/lib/featured.js'
import { WHAT_CUNA_DOES_READY, ROUTES } from '../src/lib/nav.js'
import { BEDS_OPTIONS, pricePresets } from '../src/lib/searchFilters.js'
import { LISTING_TYPES } from '../src/lib/listingTypes.js'
import { landingBody, brokersBody, shellFor, mostToShow } from '../scripts/prerender-static.mjs'
import { ASK_MAX, readStaticPage, holdStaticPage, staticAsk, forgetStaticAsk, staticMost } from '../src/lib/staticPage.js'
import { scanDescription } from '../src/lib/fairHousing.js'

// The landing page and /for-brokers: the words, the page title, the photo
// slot, the search bar, the Ask Cuna box, "Most desirable" and the look. No browser, no network. npm run test:landing

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(resolve(ROOT, p), 'utf8')

const text = (html) => html.replace(/<style>[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ')
const inOrder = (haystack, needles) => {
  let from = 0
  for (const n of needles) {
    const at = haystack.indexOf(n, from)
    assert.ok(at >= 0, `"${n}" is missing or out of order`)
    from = at + n.length
  }
}

// Every string a person can read, wherever it sits in the data.
function strings(value, out = []) {
  if (typeof value === 'string') out.push(value)
  else if (Array.isArray(value)) value.forEach(v => strings(v, out))
  else if (value && typeof value === 'object') Object.values(value).forEach(v => strings(v, out))
  return out
}
const COPY = strings([
  LANDING, BROKERS, FOOTER_COPYRIGHT, FOOTER_CONTACT, FOOTER_LINKS.map(l => l[1]), FOOTER_MORE_LINKS.map(l => l[1]),
  heroCopy(true), heroCopy(false), brokersSub(true), brokersSub(false),
  // The sentence over the Ask Cuna box, with the chat's web search off and on.
  askBoxLine(false), askBoxLine(true),
  LANDING_PHOTOS.map(p => [p.alt, p.caption || '']),
  landingMeta(true), landingMeta(false), brokersMeta(true), brokersMeta(false),
  // The search bar's choices, as a person reads them.
  BOROUGH_ORDER, PRICE_CHOICES.rent.map(priceChoiceLabel), PRICE_CHOICES.sale.map(priceChoiceLabel),
  BEDS_OPTIONS.map(o => o.label), LISTING_TYPES.map(t => t.label),
])

test('there is copy to check', () => {
  // Fewer than before on purpose: the example chat, the steps, the example
  // searches, the neighborhood row and the two lines at its foot are gone.
  assert.ok(COPY.length > 50, `only ${COPY.length} strings found`)
})

test('no em dashes or en dashes anywhere in the copy', () => {
  for (const s of COPY) assert.ok(!/[—–]/.test(s), `dash in: ${s}`)
  for (const file of ['src/pages/Landing.jsx', 'src/pages/ForBrokers.jsx', 'src/components/landing/SiteFooter.jsx', 'src/components/landing/SearchBar.jsx', 'src/components/landing/AskBox.jsx', 'src/components/landing/MostDesirable.jsx', 'src/lib/landingContent.js', 'src/lib/featured.js', 'src/lib/mostDesirable.js', 'scripts/prerender-static.mjs']) {
    assert.ok(!/[—–]/.test(read(file)), `dash in ${file}`)
  }
  assert.ok(!/[—–]/.test(read('index.html')), 'dash in index.html')
})

test('banned wording: Cuna is never a broker or an agent, and never "Cuna\'s assistant"', () => {
  for (const s of COPY) {
    assert.ok(!/cuna['’]s assistant/i.test(s), `"Cuna's assistant" in: ${s}`)
    assert.ok(!/\bthe assistant\b/i.test(s), `"the assistant" in: ${s}`)
    assert.ok(!/cuna\s+(is|as|,)\s+(a|an|your|the)\s+[^.]*\b(broker|brokerage|agent)\b/i.test(s), `calls Cuna a broker or an agent: ${s}`)
    assert.ok(!/\b(your|an?|the)\s+(ai|digital|virtual|online)\s+(broker|agent)\b/i.test(s), `calls Cuna a broker or an agent: ${s}`)
    assert.ok(!/not a broker/i.test(s), `says what Cuna is not: ${s}`)
    assert.ok(!/tinder/i.test(s), `old positioning in: ${s}`)
  }
})

test('the voice: no exclamation marks, no apology for being new, and nothing about who a home suits', () => {
  // (Changed on purpose: with no Cuna to show the front page now draws no
  // homes section at all, so the one line that said Cuna is new is gone
  // with it. Nothing on either page says it.)
  assert.equal(LANDING.featuredEmpty, undefined)
  assert.equal(COPY.filter(s => /cuna is new/i.test(s)).length, 0, 'nothing says Cuna is new')
  for (const s of COPY) {
    assert.ok(!s.includes('!'), `exclamation mark in: ${s}`)
    assert.ok(!/cuna is new/i.test(s), `apologises for being new: ${s}`)
    assert.ok(!/still few|coming soon|no (homes|cunas) yet/i.test(s), `apologises for being new: ${s}`)
    assert.ok(!/\b(exclusive|safe|family|families|young professionals?|perfect for|ideal for|luxury)\b/i.test(s), `not a fact about a home: ${s}`)
  }
})

test('the copy passes the fair-housing scan, and the scan is live', () => {
  for (const s of COPY) {
    const found = scanDescription(s)
    const hits = [...found.blocked, ...found.flagged]
    assert.equal(hits.length, 0, `flagged "${hits.map(h => h.phrase).join(', ')}" in: ${s}`)
  }
  const known = scanDescription('perfect for young professionals, no children')
  assert.ok(known.blocked.length + known.flagged.length > 0)
})

// The wording round: a place on Cuna is "a Cuna". The headline says "Find
// your Cuna"; the line under it says what a Cuna is and carries "no broker to
// hire"; descriptions say "(apartments and homes)" once for search engines.
test('the message: find your Cuna, no broker to hire. The tab, the description and the headline say "find your Cuna", and none of them leads with AI', () => {
  assert.equal(LANDING.title, 'Cuna | Find your Cuna in New York City')
  assert.equal(LANDING.description, 'Browse Cunas (apartments and homes) for rent and for sale in New York City, from screened agents and owners. Read up on any neighborhood and get alerts.')
  assert.equal(LANDING.headline, 'Find your Cuna in New York City')
  assert.equal(LANDING.sub, 'A Cuna is a home for rent or for sale. Reach the agent yourself, with no broker to hire.')
  // The one sentence that says what a Cuna is keeps the plain word, and "no broker to hire" is still said.
  assert.match(LANDING.sub, /^A Cuna is a home /)
  assert.match(LANDING.sub, /no broker to hire\.$/)
  assert.equal(LANDING.searchNote, 'No account needed.')
  // For rent first, for sale second.
  assert.ok(LANDING.sub.indexOf('for rent') > -1 && LANDING.sub.indexOf('for rent') < LANDING.sub.indexOf('for sale'))
  assert.ok(LANDING.description.indexOf('for rent') > -1 && LANDING.description.indexOf('for rent') < LANDING.description.indexOf('for sale'))
  assert.deepEqual(heroCopy(true), { headline: LANDING.headline, sub: LANDING.sub })
  // The hero is the search bar: no pair of buttons under the headline any more.
  assert.deepEqual(Object.keys(heroCopy(true)), ['headline', 'sub'])
  assert.equal(BROKERS.description, 'Post Cunas (apartments and homes for rent and for sale) in New York City. Leads reach you by email, and you can see what people are searching for.')
  assert.deepEqual(AGENT_PITCH, { headline: 'Post your Cunas free of charge.', text: 'Cuna markets them, sends you the leads and keeps your pipeline organized in one Inbox.' })
  assert.equal(BROKERS.headline, AGENT_PITCH.headline)
  assert.equal(BROKERS.sub, AGENT_PITCH.text)
  // "AI home-finder" is gone from the words, the page, its search bar, the styles and the static page.
  for (const file of ['src/lib/landingContent.js', 'src/pages/Landing.jsx', 'src/pages/ForBrokers.jsx', 'src/components/landing/SearchBar.jsx', 'src/styles/landing.css', 'scripts/prerender-static.mjs']) {
    assert.ok(!/AI home-finder/i.test(read(file)), `"AI home-finder" in ${file}`)
  }
  for (const s of COPY) assert.ok(!/home-finder/i.test(s), `the old line in: ${s}`)
  // Ask Cuna is a helper: one box under the search bar (its own test is
  // further down). The old line and link lower on the page are gone.
  for (const gone of ['askLine', 'askCta', 'askTitle', 'askText', 'askTextReach', 'askTextHere', 'askPrint', 'bridgeText', 'bridgeTextReach', 'placeholder', 'examples', 'examplesLabel', 'continueChat', 'aboutTitle']) {
    assert.equal(LANDING[gone], undefined, gone)
  }
  // No small label above a headline, on either page, in the data or the pages.
  for (const copy of [LANDING, BROKERS, heroCopy(true), heroCopy(false)]) assert.ok(!Object.keys(copy).some(k => /eyebrow/i.test(k)))
  for (const file of ['src/pages/Landing.jsx', 'src/pages/ForBrokers.jsx', 'scripts/prerender-static.mjs', 'src/styles/landing.css']) {
    assert.ok(!/eyebrow/i.test(read(file)), `a small label above a headline in ${file}`)
  }
})

test('the cut: search first, almost nothing else. No steps, no example searches, no neighborhood row, no boxes', () => {
  const jsx = read('src/pages/Landing.jsx')
  const data = read('src/lib/landingContent.js')
  const script = read('scripts/prerender-static.mjs')
  const css = read('src/styles/landing.css')
  for (const [name, src] of [['Landing.jsx', jsx], ['landingContent.js', data], ['prerender-static.mjs', script], ['landing.css', css]]) {
    assert.doesNotMatch(src, /landingSteps|LANDING\.stepsTitle|lp-steps?\b|lp-step-|How Cuna helps/, `the steps are still in ${name}`)
    // (Changed on purpose: the owner asked for ONE Ask Cuna box under the
    // search bar, so lp-ask is back. The old composer, its examples, its
    // small print and "continue your chat" are still gone.)
    assert.doesNotMatch(src, /LANDING\.examples|lp-examples?\b|lp-composer|lp-print|lp-continue/, `the old chat box is still in ${name}`)
    // The row of neighborhoods, the two white boxes and the two lines at the foot of one.
    assert.doesNotMatch(src, /lp-hoods?\b|lp-box\b|lp-lines\b|cuna-box|pickGrid|GRID_SLUGS|hoodsTitle|hoodsAll|brokersLine|brokersCta|featuredTitle|featuredLead|featuredAll|featuredSales|featuredEmpty|alertCta|postCta/, `an old block is still in ${name}`)
  }
  assert.equal(LANDING.stepsTitle, undefined)
  // The page itself holds no message box, no sheet and no icon: the Ask Cuna box is its own component.
  assert.doesNotMatch(jsx, /<textarea|<form|<input|<Sheet|lucide-react|chat\.messages|chat\.send/)
  // Top to bottom: the hero with the search bar and the Ask Cuna box, the homes, the line about Cuna, the footer.
  inOrder(jsx, ['<section className={\'lp-hero\'', '<SearchBar hoods={allHoods} />', '<AskBox />', '<p className="lp-note">{LANDING.searchNote}</p>', '</section>', '<MostDesirable />', '<p className="lp-line lp-story-line">{LANDING.story}</p>', '</main>', '<SiteFooter />'])
  assert.equal((jsx.slice(jsx.indexOf('<main>'), jsx.indexOf('</main>')).match(/<section/g) || []).length, 1, 'the hero (the homes are their own component; the line about Cuna is one line, not a section)')
  // Nothing from the options for review is left in the real page.
  for (const f of ['src/pages/Landing.jsx', 'src/components/landing/AskBox.jsx', 'src/components/landing/MostDesirable.jsx', 'src/components/landing/SearchBar.jsx', 'src/styles/landing.css']) {
    assert.doesNotMatch(read(f), /preview|pvh-|pvt-/i, `${f} still leans on the options for review`)
  }
  for (const gone of ['src/pages/preview/HomeOptionA.jsx', 'src/pages/preview/HomeOptionB.jsx', 'src/components/preview/MostDesirable.jsx', 'src/styles/preview/home.css']) {
    assert.ok(!existsSync(resolve(ROOT, gone)), `${gone} is still there`)
  }
  // The static page has the same parts in the same order, and nothing else.
  const html = landingBody([{ slug: 'astoria', name: 'Astoria', borough: 'Queens' }], true, landingPhotos([]))
  inOrder(text(html), [LANDING.headline, LANDING.sub, LANDING.searchCta, ASK_BOX_LINE, LANDING.searchNote, LANDING.mostTitle, LANDING.mostLead, LANDING.story, FOOTER_COPYRIGHT])
  assert.equal((html.match(/<h2/g) || []).length, 1, 'one heading under the headline: the homes')
  assert.equal(landingBody.length <= 4, true, 'the static page no longer takes the messaging switch')
})

test('the neighborhoods and the agents\' door are reached from the footer, not from a row on the page', () => {
  const jsx = read('src/pages/Landing.jsx')
  assert.doesNotMatch(jsx, /\/neighborhoods|ROUTES\.forBrokers|ROUTES\.neighborhoods/)
  assert.ok(FOOTER_MORE_LINKS.some(l => l[0] === ROUTES.neighborhoods))
  assert.ok(FOOTER_MORE_LINKS.some(l => l[0] === ROUTES.forBrokers))
  // The page still loads every neighborhood, for the search bar's Location panel.
  assert.ok(jsx.includes('listNeighborhoods().then(all => { if (live) setAllHoods(all || []) })'))
  const stat = landingBody([{ slug: 'astoria', name: 'Astoria', borough: 'Queens' }], true, landingPhotos([]))
  assert.ok(stat.includes('<option value="astoria">Astoria</option>'))
  assert.ok(!stat.includes('/neighborhoods/astoria'), 'the row of names is back on the static page')
})

test('titles and descriptions are a sensible length', () => {
  for (const on of [true, false]) {
    assert.deepEqual(landingMeta(on), { title: LANDING.title, description: LANDING.description })
    assert.deepEqual(brokersMeta(on), { title: BROKERS.title, description: BROKERS.description })
  }
  for (const page of [landingMeta(true), landingMeta(false), brokersMeta(true), brokersMeta(false)]) {
    assert.ok(page.title.length >= 20 && page.title.length <= 60, `title is ${page.title.length} characters: ${page.title}`)
    assert.ok(page.description.length >= 70 && page.description.length < 160, `description is ${page.description.length} characters`)
  }
})

test('the page shell (index.html) carries the same title, and keeps the shape the prerender needs', () => {
  const html = read('index.html')
  assert.ok(html.includes(`<title>${LANDING.title}</title>`))
  assert.equal((html.match(/<title>/g) || []).length, 1)
  assert.ok(html.includes('<div id="root"></div>'))
  // The prerender writes the description; a second one here would double it.
  assert.ok(!/name="description"/.test(html))
})

test('the first words claim no chat, no AI and no web search, whether Ask Cuna is on or off', () => {
  // The hero, the tab, the description and the /for-brokers words: the same
  // answer either way, and nothing in them is only true with the chat on.
  for (const fn of [heroCopy, landingMeta, brokersMeta, brokersSub]) assert.deepEqual(fn(true), fn(false), fn.name)
  assert.deepEqual(landingMeta(), landingMeta(false))
  const first = strings([heroCopy(true), landingMeta(true), brokersMeta(true), brokersSub(true), LANDING.searchNote, LANDING.mostTitle, LANDING.mostLead, LANDING.story])
  for (const s of first) assert.ok(!/\bAI\b|Ask Cuna|Tell Cuna|the web\b|web result|\bresult\b|other sites/i.test(s), `a chat-only claim in the first words: ${s}`)
  // The search bar's own words too. None says AI. None names the company
  // either; the two that say what is searched for ("Search Cunas", the
  // form's name and its button) use the word for a place, and only that.
  for (const k of ['searchLabel', 'typeLabel', 'hoodLabel', 'hoodAny', 'priceLabel', 'priceAny', 'bedroomsLabel', 'searchCta']) {
    assert.ok(LANDING[k] && !/\bAI\b/i.test(LANDING[k]), k)
    if (k === 'searchLabel' || k === 'searchCta') assert.equal(LANDING[k], 'Search Cunas', k)
    else assert.ok(!/Cuna/i.test(LANDING[k]), k)
  }
})

test('the tab title is set in every place from the same words, and the app shell carries it too', () => {
  assert.match(landingMeta(false).title, /^Cuna \| /)
  assert.ok(!/\bAI\b/.test(landingMeta(true).title + landingMeta(true).description))
  // The pages set the tab title through the functions, not from fixed words.
  assert.ok(read('src/pages/Landing.jsx').includes('document.title = landingMeta(chatOn).title'))
  assert.ok(read('src/pages/ForBrokers.jsx').includes('document.title = brokersMeta(CHAT_ENABLED).title'))
  // So does the static HTML, and the app shell every other page starts from.
  const script = read('scripts/prerender-static.mjs')
  assert.ok(script.includes("head(landingMeta(chatOn), '/')"))
  assert.ok(script.includes("head(brokersMeta(chatOn), '/for-brokers')"))
  // Browse, Market and Help have a file of their own with their own words,
  // and the Browse title is the one the page itself sets, so the tab does
  // not change on load.
  assert.deepEqual(Object.keys(PAGE_META), ['/feed', '/market', '/help', '/what-cuna-does', '/terms', '/privacy'])
  assert.ok(read('src/pages/Feed.jsx').includes(`'${PAGE_META['/feed'].title}'`))
  const titles = [landingMeta(true).title, ...Object.values(PAGE_META).map(m => m.title)]
  assert.equal(new Set(titles).size, titles.length)
  for (const m of Object.values(PAGE_META)) {
    assert.match(m.title, / \| Cuna$/)
    assert.ok(m.description.length >= 50 && m.description.length <= 160, m.title)
    assert.ok(!/\u2014|\bAI\b|\bfree\b|broker/i.test(m.title + m.description), m.title)
  }
  assert.ok(script.includes('page(template, head(meta, path), \'\')'))
  assert.ok(read('src/pages/Market.jsx').includes("document.title = PAGE_META['/market'].title"))
  assert.ok(read('src/pages/Help.jsx').includes("document.title = PAGE_META['/help'].title"))
  // Moving to a page that sets no title puts the site's own back. A layout
  // effect, so it runs before the pages' own; never on first load.
  const appShell = read('src/components/shell/AppShell.jsx')
  assert.ok(/useLayoutEffect\(\(\) => \{\n\s+if \(firstPage\.current\) \{ firstPage\.current = false; return \}\n\s+document\.title = landingMeta\(CHAT_ENABLED\)\.title\n[\s\S]{0,700}?\}, \[pathname\]\)/.test(appShell))
  // The arriving page's canonical link and og:url go on the same move.
  assert.ok(appShell.includes(`document.querySelector('link[rel="canonical"]')?.remove()`))
  assert.ok(!read('src/pages/WhatCunaDoes.jsx').includes('oldTitle'))
  const shell = read('index.html')
  for (const on of [true, false]) {
    const out = shellFor(shell, on)
    assert.ok(out.includes(`<title>${LANDING.title}</title>`))
    assert.equal((out.match(/<title>/g) || []).length, 1)
    assert.ok(!/\bAI\b/.test(out.match(/<title>[^<]*<\/title>/)[0]))
    assert.equal(shellFor(out, on), out, 'running the script twice changes nothing more')
    assert.ok(out.includes('<div id="root"></div>'))
  }
  // An older shell that still carries other words in its tab is put right.
  assert.ok(shellFor('<html><head><title>Something else</title></head><body><div id="root"></div></body></html>', true).includes(`<title>${LANDING.title}</title>`))
})

test('on /for-brokers the button and the section below it do not share a name', () => {
  assert.notEqual(BROKERS.ctaHelp, BROKERS.stepsTitle)
})

test('nothing on these pages promises messaging, which has its own switch', () => {
  const rest = strings([LANDING, heroCopy(true), heroCopy(false), BROKERS])
  for (const s of rest) assert.ok(!/\bmessage (the|an|agents?)\b/i.test(s), `messaging claim: ${s}`)
})

test('the footer, everywhere it is drawn: Help, Terms, Privacy, Contact, For agents and owners, Market, Neighborhoods', () => {
  assert.deepEqual(FOOTER_LINKS, [['/help', 'Help'], ['/terms', 'Terms'], ['/privacy', 'Privacy']])
  assert.deepEqual(FOOTER_MORE_LINKS, [['/for-brokers', 'For agents and owners'], ['/market', 'Market'], ['/neighborhoods', 'Neighborhoods']])
  assert.equal(FOOTER_CONTACT, 'Contact')
  assert.equal(CONTACT_EMAIL, 'support@hellocuna.com')
  // The paths are nav.js's own, and "What can Cuna do?" is no longer a footer link.
  assert.deepEqual([...FOOTER_LINKS, ...FOOTER_MORE_LINKS].map(l => l[0]), [ROUTES.help, ROUTES.terms, ROUTES.privacy, ROUTES.forBrokers, ROUTES.market, ROUTES.neighborhoods])
  assert.equal([...FOOTER_LINKS, ...FOOTER_MORE_LINKS].some(l => l[0] === ROUTES.whatCunaDoes), false)
  assert.equal(WHAT_CUNA_DOES_READY, true)
  assert.ok(!read('src/pages/Landing.jsx').includes('whatCunaDoes'))
  // The React footer: the links, Contact as a mailto in the middle, and no extra line above.
  const footer = read('src/components/landing/SiteFooter.jsx')
  inOrder(footer, ['{FOOTER_LINKS.map(', "<a href={'mailto:' + CONTACT_EMAIL}>{FOOTER_CONTACT}</a>", '{FOOTER_MORE_LINKS.map('])
  assert.doesNotMatch(footer + read('src/lib/landingContent.js'), /FOOTER_QUESTIONS|Questions\? Email/)
  // Both pages draw that one footer, and the static pages write the same links in the same order.
  for (const page of ['src/pages/Landing.jsx', 'src/pages/ForBrokers.jsx']) assert.ok(read(page).includes('<SiteFooter />'), page)
  for (const html of [landingBody([], true, landingPhotos([])), brokersBody([])]) {
    const foot = html.slice(html.indexOf('<footer'))
    inOrder(foot, ['href="/help"', 'href="/terms"', 'href="/privacy"', 'href="mailto:support@hellocuna.com"', 'href="/for-brokers"', 'href="/market"', 'href="/neighborhoods"'])
    assert.equal((foot.match(/<a /g) || []).length, 7)
  }
  // The other public pages (Help, neighborhoods, market, legal, agent, building) end on the same links.
  const pub = read('src/components/public/PublicPage.jsx')
  inOrder(pub, ['<nav className="pp-foot"', 'FOOTER_LINKS.filter(', "<a href={'mailto:' + CONTACT_EMAIL}>{FOOTER_CONTACT}</a>", 'FOOTER_MORE_LINKS.filter('])
  assert.doesNotMatch(pub, /const FOOT = \[/)
  // Market left the top bar for the footer.
  assert.doesNotMatch(read('src/lib/nav.js'), /pick\('browse', 'neighborhoods', 'market'\)/)
})

test('the agents and owners line has left the front page; the agent pitch stays on its own surfaces', () => {
  // (Changed on purpose: the picked front page is search first. Agents and
  // owners reach /for-brokers from the footer, on every public page.)
  assert.equal(LANDING.brokersLine, undefined)
  assert.equal(LANDING.brokersCta, undefined)
  const jsx = read('src/pages/Landing.jsx')
  assert.doesNotMatch(jsx, /lp-agents|lp-h2-quiet|brokersHeadline|brokersText|forBrokers|free of charge/)
  for (const on of [true, false]) assert.doesNotMatch(text(landingBody([], on)), /Agent or owner|free of charge|Post your Cuna/i)
  assert.ok(FOOTER_MORE_LINKS.some(l => l[0] === ROUTES.forBrokers && l[1] === 'For agents and owners'))
})

// ---------------------------------------------------------------- no made-up home
test('the example chat is gone: no made-up home, no demo, no Verified badge on the front page', () => {
  assert.ok(!existsSync(resolve(ROOT, 'src/components/landing/ChatDemo.jsx')))
  assert.ok(!existsSync(resolve(ROOT, 'src/lib/landingDemo.js')))
  for (const file of ['src/pages/Landing.jsx', 'src/lib/landingContent.js', 'scripts/prerender-static.mjs', 'src/styles/landing.css']) {
    const text = read(file)
    assert.ok(!/ChatDemo|landingDemo|lp-demo|\bDEMO\b/.test(text), `the example chat is still named in ${file}`)
    assert.ok(!/Example St|Sample Ave|example\.com/.test(text), `a made-up home in ${file}`)
  }
  assert.ok(!/Verified|VerifiedBadge/.test(read('src/pages/Landing.jsx')))
})

// ---------------------------------------------------------------- the photo slot
test('LANDING_PHOTOS: the owner\'s own files only, each with words for it, and facts in any caption', () => {
  assert.ok(Array.isArray(LANDING_PHOTOS))
  for (const p of LANDING_PHOTOS) {
    assert.ok(typeof p.src === 'string' && p.src.startsWith('/photos/'), `not a file in public/photos: ${p.src}`)
    assert.ok(!/^[a-z]+:|\/\//i.test(p.src), `a link to another site: ${p.src}`)
    assert.ok(existsSync(resolve(ROOT, 'public' + p.src)), `${p.src} is not in public/photos/`)
    assert.ok(String(p.alt || '').trim().length > 0, `${p.src} has no alt text`)
    assert.ok(['hero', 'band'].includes(p.slot), `${p.src} has no slot`)
    if (p.caption) {
      const found = scanDescription(p.caption)
      assert.equal(found.blocked.length + found.flagged.length, 0, `caption fails the fair-housing scan: ${p.caption}`)
    }
  }
  assert.ok(existsSync(resolve(ROOT, 'public/photos')), 'public/photos/ is where the files go')
})

test('the photo slot: nothing is drawn for no photos, and a bad entry is left out', () => {
  assert.deepEqual(landingPhotos([]), { hero: null, bands: [] })
  assert.deepEqual(landingPhotos(null), { hero: null, bands: [] })
  const hero = { src: '/photos/a.jpg', alt: 'A living room with a wall of windows', slot: 'hero' }
  const band = (n) => ({ src: `/photos/b${n}.jpg`, alt: 'A terrace', slot: 'band', caption: 'A terrace on the top floor' })
  const picked = landingPhotos([
    { src: 'https://elsewhere.example/x.jpg', alt: 'x', slot: 'hero' },   // another site: never
    { src: '/photos/no-alt.jpg', alt: ' ', slot: 'hero' },                // no words for it: never
    hero, { ...hero, src: '/photos/second.jpg' }, band(1), band(2), band(3), band(4),
  ])
  assert.equal(picked.hero, hero)
  assert.equal(picked.bands.length, MAX_BAND_PHOTOS)
  assert.equal(MAX_BAND_PHOTOS, 3)
  // With none, the static page has no picture and no stand-in.
  // (The Ask Cuna field's own placeholder="" words are not a stand-in picture.)
  const noHint = (h) => h.replace(/ placeholder="[^"]*"/g, '')
  const none = landingBody([], true, landingPhotos([]))
  assert.ok(!/<img\b|<figure\b|placeholder/i.test(noHint(none)))
  const some = landingBody([], true, picked)
  assert.equal((some.match(/<img\b/g) || []).length, 4)
  assert.ok(some.includes('alt="A living room with a wall of windows"'))
  assert.ok(some.includes('A terrace on the top floor'))
  // The page draws them from the same list, and only from it.
  const jsx = read('src/pages/Landing.jsx')
  assert.ok(jsx.includes('const PHOTOS = landingPhotos()'))
  assert.ok(jsx.includes('{PHOTOS.hero && <img') && jsx.includes('PHOTOS.bands.map('))
  // One wide photo under the homes, the others under the line about how Cuna started.
  inOrder(jsx.slice(jsx.indexOf('<main>')), ['<MostDesirable />', '{bands[0]}', 'LANDING.story', '{bands.slice(1)}'])
  inOrder(some, ['<h1', LANDING.mostTitle, '<figure', LANDING.story, '<figure', '<figure'])
  // The page as it ships: one picture, the hero's, and no wide photo.
  const shipped = landingBody([], true)
  assert.equal((shipped.match(/<img\b/g) || []).length, LANDING_PHOTOS.length ? 1 : 0)
  assert.ok(!/<figure\b|placeholder/i.test(noHint(shipped)))
  assert.ok(!/https?:\/\//.test(jsx), 'a link to another site in Landing.jsx')
  assert.equal((jsx.match(/<img\b/g) || []).length, 2)
})

// ---------------------------------------------------------------- featured homes
test('featured homes: Cuna\'s active rentals with photos, highest rent first, six at most, never a sale', () => {
  const row = (id, price, more = {}) => ({ id, price, status: 'active', listing_type: 'rent', photos: ['https://cdn.example/' + id + '.jpg'], ...more })
  const picked = pickFeatured([
    row('a', 6500), row('b', 18000), row('sale', 4000000, { listing_type: 'sale' }), row('off', 30000, { status: 'off_market' }),
    row('c', 9000), row('d', 12000), row('e', 7000), row('f', 8000), row('g', 5000), row('free', 0), null,
    // The dearest home with no pictures would lead the page as a "No photos yet" tile: passed over.
    row('bare', 40000, { photos: [] }), row('none', 39000, { photos: null }), row('blank', 38000, { photos: [''] }),
  ])
  assert.deepEqual(picked.map(l => l.id), ['b', 'd', 'c', 'f', 'e', 'a'])
  assert.equal(FEATURED_MAX, 6)
  assert.ok(FEATURED_READ > FEATURED_MAX, 'more rows are read than shown, so six remain after homes without photos are passed over')
  for (const col of ['id', 'price', 'photos', 'bedrooms', 'neighborhood', 'months_free', 'lease_term_months', 'created_at']) assert.ok(FEATURED_COLUMNS.split(', ').includes(col), col)
})

test('featured homes: the read says homes, none at all, or cannot tell, and never guesses', async () => {
  for (const bad of [null, undefined, [], 'nope', { error: 'x' }]) assert.deepEqual(pickFeatured(bad), [])
  const quiet = async (fn) => { const was = console.error; console.error = () => {}; try { return await fn() } finally { console.error = was } }
  // A stand-in for the database: each read (one .limit()) gets the next answer.
  const client = (...answers) => {
    const calls = []
    let n = 0
    const next = () => { const a = answers[Math.min(n++, answers.length - 1)]; return typeof a === 'function' ? a() : Promise.resolve(a) }
    const q = { select: c => (calls.push(['select', c]), q), eq: (k, v) => (calls.push(['eq', k, v]), q), order: (k, o) => (calls.push(['order', k, o]), q), limit: x => (calls.push(['limit', x]), next()) }
    return { calls, reads: () => n, from: t => (calls.push(['from', t]), q) }
  }
  const home = (id, price, photos) => ({ id, price, status: 'active', listing_type: 'rent', photos })
  const RENTALS = [['from', 'listings'], ['select', FEATURED_COLUMNS], ['eq', 'status', 'active'], ['eq', 'listing_type', 'rent'], ['order', 'price', { ascending: false }], ['limit', FEATURED_READ]]
  const ANY_HOME = [['from', 'listings'], ['select', 'id'], ['eq', 'status', 'active'], ['limit', 1]]
  const ok = client({ data: [home('x', 9000, ['https://cdn.example/x.jpg']), home('y', 19000, [])], error: null })
  assert.deepEqual((await fetchFeatured(ok)).map(l => l.id), ['x'])
  // One read of the listings table when there are rentals: active rentals, highest rent first.
  assert.deepEqual(ok.calls, RENTALS)
  // No rental: one more small read asks whether ANY home is active. Only
  // when that is empty too is the answer an empty list, the one answer
  // that lets the page say Cuna is new.
  const empty = client({ data: [], error: null }, { data: [], error: null })
  assert.deepEqual(await fetchFeatured(empty), [])
  assert.deepEqual(empty.calls, [...RENTALS, ...ANY_HOME])
  // No rental, but a home for sale is active: Cuna is not empty, so null.
  const salesOnly = client({ data: [], error: null }, { data: [{ id: 's1' }], error: null })
  assert.equal(await fetchFeatured(salesOnly), null)
  assert.equal(salesOnly.reads(), 2)
  // The second read failing, throwing or answering with no list is null too.
  assert.equal(await quiet(() => fetchFeatured(client({ data: [], error: null }, { data: null, error: { code: '42501' } }))), null)
  assert.equal(await quiet(() => fetchFeatured(client({ data: [], error: null }, () => { throw new Error('offline') }))), null)
  assert.equal(await fetchFeatured(client({ data: [], error: null }, { data: null, error: null })), null)
  // Everything else is null: an error, a thrown read, an answer that is not
  // a list, and rentals that exist but have no photo (Cuna is not empty then).
  assert.equal(await quiet(() => fetchFeatured(client({ data: null, error: { code: '42501' } }))), null)
  assert.equal(await quiet(() => fetchFeatured(client(() => { throw new Error('offline') }))), null)
  assert.equal(await fetchFeatured(client({ data: null, error: null })), null)
  const bare = client({ data: [home('bare', 40000, []), home('none', 39000, null)], error: null })
  assert.equal(await fetchFeatured(bare), null)
  assert.equal(bare.reads(), 1, 'rentals were found, so nothing more is asked')
  // It only reads: one table, no write, no function call.
  const src = read('src/lib/featured.js')
  assert.deepEqual([...src.matchAll(/\.from\('([a-z_]+)'\)/g)].map(m => m[1]), ['listings', 'listings'])
  assert.ok(!/\.rpc\(|\.insert\(|\.update\(|\.upsert\(|\.delete\(/.test(src))
})

test('Most desirable: the shared card, placeholders while reading, and nothing at all when there is no Cuna', () => {
  const jsx = read('src/pages/Landing.jsx')
  assert.ok(jsx.includes("import MostDesirable from '../components/landing/MostDesirable'"))
  assert.equal((jsx.match(/<MostDesirable\b/g) || []).length, 1)
  // The page writes no card, no grid and no empty state of its own.
  assert.ok(!/ls-card|<article\b|HomesGrid|ListingCard|FeaturedHomes|FeaturedEmpty|fetchFeatured|supabase/.test(jsx))
  const fn = read('src/components/landing/MostDesirable.jsx')
  const code = fn.replace(/^\s*\/\/.*$/gm, '')
  assert.equal(LANDING.mostTitle, 'Most desirable')
  assert.equal(LANDING.mostLead, 'The highest priced Cunas for rent on Cuna right now.')
  assert.match(code, /import ListingCard from '\.\.\/listing\/ListingCard'/)
  assert.equal((code.match(/<ListingCard\b/g) || []).length, 1)
  assert.match(code, /pickMostDesirable\(found\)/)
  // It starts as "still reading", never as "no homes".
  assert.match(code, /const \[found, setFound\] = useState\(undefined\)/)
  assert.match(code, /const reading = found === undefined/)
  assert.ok(code.includes("aria-busy={reading ? 'true' : undefined}"))
  // No Cuna (the read answered with none, or failed): nothing is drawn, and
  // that is decided before the heading. Never a made-up home or an apology.
  assert.match(code, /if \(!reading && rows\.length === 0\) return null/)
  assert.ok(code.indexOf('return null') < code.indexOf('LANDING.mostTitle'))
  assert.ok(!/EmptyState|coming soon|Cuna is new/i.test(code))
  inOrder(code, ['<section className="lp-section lp-most" aria-labelledby="lp-most"', '<h2 id="lp-most" className="lp-h2 lp-most-title">{LANDING.mostTitle}</h2>', '<p className="lp-lead lp-most-lead">{LANDING.mostLead}</p>', '<div className="ls-grid lp-most-grid">'])
  // Still reading: four placeholders hold the cards' room, so the page does not jump.
  assert.match(code, /\{reading && WAITING\.map\(i => <ListingCardSkeleton key=\{i\} size="compact" \/>\)\}/)
  assert.match(code, /const WAITING = \[0, 1, 2, 3\]/)
  // The cards only open a Cuna: no heart, so nothing can be saved from here.
  assert.match(code, /const ACTIONS = \{ save: false, hide: false, message: false, tour: false \}/)
  assert.ok(!/useSaves|onToggleSave|setLiked|swipes/.test(code))
  // It reads through the one read the front page always made, and writes nothing.
  assert.match(code, /fetchFeatured\(supabase\)/)
  assert.ok(!/\.from\(|\.rpc\(|fetch\(|\.insert\(|\.upsert\(|\.update\(|\.delete\(/.test(code))
  // No "Cunas for sale" link and no "see all" button: the search bar is the way into Browse.
  assert.ok(!/searchHref|type: 'sale'|<Link\b|btn-/.test(code))
  // The static page carries the same first look: the heading, its one line
  // and four soft blocks in the same grid. Live data never goes into it: no
  // home, no picture, no number, no link.
  for (const on of [true, false]) {
    const stat = landingBody([], on)
    const at = stat.indexOf(LANDING.mostTitle), end = stat.indexOf(LANDING.story)
    assert.ok(at > stat.lastIndexOf('</form>', end) && end > at, 'the section sits between the hero and the line about Cuna')
    const section = stat.slice(stat.lastIndexOf('<div class="cuna-most"', at), stat.lastIndexOf('<div class="cuna-story"', end))
    assert.equal(text(section).trim().replace(/\s+/g, ' '), [LANDING.mostTitle, LANDING.mostLead].join(' '))
    assert.ok(!/href=|<img\b|<figure\b|<article\b|ls-card|\d+ (homes?|Cunas?)\b|\/register/.test(section))
    assert.equal((section.match(/aspect-ratio:3\/2/g) || []).length, 4, 'four soft blocks, as the app draws while it reads')
    assert.ok(section.includes('class="cuna-most-grid" aria-hidden="true"'))
    assert.ok(stat.includes('@media(min-width:1024px){.cuna-most-grid{grid-template-columns:repeat(4,minmax(0,1fr))!important}}'))
    assert.equal((stat.match(new RegExp(LANDING.mostTitle, 'g')) || []).length, 1)
  }
  // Nothing in the static page comes from a listing row. The build asks one
  // yes-or-no question (is there a Cuna for this section right now?) with the
  // app's own read and rule, and hands the page only that answer.
  const script = read('scripts/prerender-static.mjs')
  assert.ok(!/from\('listings'\)|search_listings|pickFeatured|\.photos|\.address|\.price\b/.test(script))
  assert.equal((script.match(/fetchFeatured\(/g) || []).length, 1)
  assert.match(script, /try \{ return pickMostDesirable\(await fetchFeatured\(client\)\)\.length > 0 \} catch \{ return false \}/)
  assert.match(script, /most = await mostToShow\(supabase\)/)
  assert.match(script, /let allHoods = \[\], demand = null, most = false/)
})

test('Most desirable on the static page: written only when the build found a Cuna for it, and the app follows the static page', async () => {
  const quiet = async (fn) => { const e = console.error; console.error = () => {}; try { return await fn() } finally { console.error = e } }
  const client = (rows, error = null) => ({ from: () => { const q = { select: () => q, eq: () => q, order: () => q, limit: () => Promise.resolve({ data: rows, error }) }; return q } })
  const home = { id: 'a', status: 'active', listing_type: 'rent', price: 4000, photos: ['p.jpg'] }
  assert.equal(await mostToShow(client([home])), true)
  // None posted, a failed read, a client that throws, no client at all: no.
  assert.equal(await quiet(() => mostToShow(client([]))), false)
  assert.equal(await quiet(() => mostToShow(client(null, { code: '57014' }))), false)
  assert.equal(await quiet(() => mostToShow({ from: () => { throw new Error('paused') } })), false)
  assert.equal(await mostToShow(null), false)
  // Left out: no heading, no line, no empty boxes; the story line still follows the hero.
  for (const on of [true, false]) {
    const without = landingBody([], on, landingPhotos([]), false, false)
    assert.ok(!without.includes(LANDING.mostTitle) && !without.includes(LANDING.mostLead) && !without.includes('class="cuna-most'))
    assert.ok(without.indexOf(LANDING.story) > without.indexOf('</form>'))
    assert.ok(landingBody([], on, landingPhotos([]), false, true).includes('<div class="cuna-most"'))
  }
  // The app reads what the static page did before it replaces it (src/main.jsx).
  const page = (html, typed = null, focused = false) => {
    const field = typed === null ? null : { value: typed }
    const root = { querySelector: (sel) => sel === '.cuna-hero' ? (html.includes('cuna-hero') ? {} : null) : sel === '.cuna-ask input' ? field : sel === '.cuna-most' ? (html.includes('class="cuna-most"') ? {} : null) : null }
    return { getElementById: (id) => id === 'root' ? root : null, activeElement: focused ? field : null }
  }
  assert.equal(readStaticPage(page(landingBody([], true, landingPhotos([]), false, false))).most, false)
  assert.equal(readStaticPage(page(landingBody([], true, landingPhotos([]), false, true))).most, true)
  // No static front page (reached inside the app, or another page): the app's usual placeholders.
  assert.deepEqual(readStaticPage(page('')), { ask: null, most: null })
  assert.deepEqual(readStaticPage(null), { ask: null, most: null })
  const most = read('src/components/landing/MostDesirable.jsx').replace(/^\s*\/\/.*$/gm, '')
  assert.match(most, /if \(reading && staticMost\(\) === false\) return null/)
  assert.ok(most.indexOf('staticMost() === false') < most.indexOf('LANDING.mostTitle'))
  const main = read('src/main.jsx')
  assert.ok(main.indexOf('holdStaticPage()') > 0 && main.indexOf('holdStaticPage()') < main.indexOf('ReactDOM.createRoot('))

  // Words typed into the static Ask Cuna field before the app loaded are carried over, with the cursor.
  const html = landingBody([], true, landingPhotos([]), false, true)
  assert.deepEqual(readStaticPage(page(html, 'two beds near a park', true)).ask, { text: 'two beds near a park', focused: true })
  assert.deepEqual(readStaticPage(page(html, '', false)).ask, { text: '', focused: false })
  assert.equal(readStaticPage(page(html, 'x'.repeat(900))).ask.text.length, ASK_MAX)
  assert.equal(ASK_MAX, 500)
  assert.equal(holdStaticPage(page(html, 'pets ok?', true)).ask.text, 'pets ok?')
  assert.deepEqual(staticAsk(), { text: 'pets ok?', focused: true })
  assert.deepEqual(staticAsk(), { text: 'pets ok?', focused: true }, 'a first render that runs twice still gets the words')
  forgetStaticAsk()
  assert.equal(staticAsk(), null)
  assert.equal(staticMost(), true)
  holdStaticPage(null)
  const box = read('src/components/landing/AskBox.jsx').replace(/^\s*\/\/.*$/gm, '')
  assert.match(box, /const \[carried\] = useState\(staticAsk\)\n\s+const \[text, setText\] = useState\(carried\?\.text \|\| ''\)/)
  // Forgotten at the first key or send, never when the box appears: the front page is drawn twice while the sign-in check runs.
  assert.doesNotMatch(box, /useEffect\(\(\) => \{ forgetStaticAsk\(\) \}/)
  assert.match(box, /onChange=\{\(e\) => \{ forgetStaticAsk\(\); setText\(e\.target\.value\) \}\}/)
  assert.match(box, /autoFocus=\{Boolean\(carried\?\.focused\)\}/)
  // Until the app is there, the plain form does not leave the page with words in it (/ask could not receive them).
  assert.ok(html.includes(`<form action="/ask" method="get" onsubmit="return !this.querySelector('input').value.trim()" aria-label="Ask Cuna"`))
})

test('the static header has Rent and Buy beside the logo, as the app\'s header does: plain links into Browse', () => {
  for (const html of [landingBody([], true, landingPhotos([])), landingBody([], false, landingPhotos([])), brokersBody([], true)]) {
    const nav = html.slice(html.indexOf('<nav aria-label="Main"'), html.indexOf('</nav>'))
    assert.deepEqual([...nav.matchAll(/<a href="([^"]+)"[^>]*>([^<]+)<\/a>/g)].map(m => [m[1], m[2]]), [['/', 'cuna'], [ROUTES.rent, 'Rent'], [ROUTES.buy, 'Buy']])
  }
  assert.match(read('scripts/prerender-static.mjs'), /const main = topLinks\(\)\.filter\(l => l\.kind\)/)
})

// ---------------------------------------------------------------- the static pages
test('the static landing page: one h1 and the same words in the same order as the React page', () => {
  const hoods = [{ slug: 'astoria', name: 'Astoria', borough: 'Queens' }]
  const html = landingBody(hoods, true)
  assert.equal((html.match(/<h1\b/g) || []).length, 1)
  assert.ok(!/[—–]/.test(html))
  const order = [
    LANDING.headline, LANDING.sub,
    LANDING.hoodLabel, LANDING.hoodAny, 'Astoria', LANDING.priceLabel, LANDING.priceAny, LANDING.bedroomsLabel, LANDING.searchCta,
    ASK_BOX_LINE, LANDING.searchNote,
    LANDING.mostTitle, LANDING.mostLead, LANDING.story,
    FOOTER_COPYRIGHT, 'Help', 'Terms', 'Privacy', 'Contact', 'For agents and owners', 'Market', 'Neighborhoods',
  ]
  inOrder(text(html), order)
  // The React page reads the same data in the same order.
  const jsx = read('src/pages/Landing.jsx')
  inOrder(jsx.slice(jsx.indexOf('<main>')), [
    '{hero.headline}', '{hero.sub}', '<SearchBar hoods={allHoods} />', '<AskBox />', '{LANDING.searchNote}',
    '<MostDesirable />', '{LANDING.story}', '<SiteFooter />',
  ])
  // Headings go h1, then h2, then h3: never a jump of two.
  const levels = [...html.matchAll(/<h([1-6])\b/g)].map(m => Number(m[1]))
  assert.deepEqual(levels, [1, 2])
  // No "How it works", no "Why Cuna", no small capital label.
  assert.ok(!/How it works|Why Cuna/.test(html))
  assert.ok(!/text-transform|letter-spacing/.test(html))
  // The chat is named in ONE place, the box under the search bar: nothing before it or after it says Ask Cuna or AI.
  const words = text(html)
  assert.ok(!/Ask Cuna|\bAI\b/.test(words))
  assert.equal(words.split(ASK_BOX_LINE).length, 2)
  // Two solid controls on the page, both in the hero: Search and the Ask Cuna box's send arrow.
  assert.equal((html.match(/background:#9F4527/g) || []).length, 2)
  // The tall picture band, as in landing.css.
  if (LANDING_PHOTOS.some(p => p.slot === 'hero')) assert.ok(html.includes('display:flex;align-items:center;min-height:min(78dvh,720px);color:#FFFFFF'))
  assert.ok(!landingBody(hoods, true, landingPhotos([])).includes('min-height:min('), 'the plain hero has no set height')

  const off = landingBody(hoods, false)
  assert.equal((off.match(/<h1\b/g) || []).length, 1)
  inOrder(text(off), [LANDING.headline, LANDING.sub, LANDING.searchCta, LANDING.searchNote, LANDING.mostTitle, LANDING.story])
  assert.ok(!off.includes('href="/ask"') && !off.includes('action="/ask"'))
  assert.ok(!off.includes('cuna-ask"') && !off.includes('lp-ask-line'))
  assert.equal((off.match(/background:#9F4527/g) || []).length, 1, 'with the chat off the one solid button is Search')
  // No small print about AI on the front page: the box only opens the chat, which carries its own.
  assert.doesNotMatch(text(html), /Cuna is an AI/)
  assert.ok(!/\bAI\b|Ask Cuna|Tell me|the wider web/.test(text(off)), 'a chat claim on the chat-off page')
  // Taking the box away is the ONLY difference between the two pages.
  const box = html.slice(html.indexOf('<div class="cuna-ask"'), html.indexOf('<p style=', html.indexOf('</form>', html.indexOf('<div class="cuna-ask"'))))
  assert.ok(box.startsWith('<div class="cuna-ask"') && box.includes(ASK_BOX_LINE))
  assert.equal(html.replace(box, '').replace(/\s+/g, ' '), off.replace(/\s+/g, ' '))
})

test('the static search bar is a real form that opens /feed with the four agreed names', () => {
  const all = [
    { slug: 'astoria', name: 'Astoria', borough: 'Queens' }, { slug: 'tribeca', name: 'Tribeca', borough: 'Manhattan' },
    { slug: 'park-slope', name: 'Park Slope', borough: 'Brooklyn' }, { slug: 'soho', name: 'SoHo <b>', borough: 'Manhattan' },
  ]
  const html = landingBody(all, false, landingPhotos([]))
  assert.equal((html.match(/<form\b/g) || []).length, 1)
  // With the chat on there is a second form, the Ask Cuna box, after this one.
  const withChat = landingBody(all, true, landingPhotos([]))
  assert.equal((withChat.match(/<form\b/g) || []).length, 2)
  assert.ok(withChat.indexOf('<form action="/feed"') < withChat.indexOf('<form action="/ask"'))
  const form = html.slice(html.indexOf('<form'), html.indexOf('</form>'))
  assert.match(form, /^<form action="\/feed" method="get" role="search" aria-label="Search Cunas"/)
  // Every control with a name, in the order of the address.
  assert.deepEqual([...new Set([...form.matchAll(/ name="([^"]+)"/g)].map(m => m[1]))], ['type', 'hood', 'price_max', 'beds_min'])
  // Rent or Buy: a radio pair, Rent checked.
  assert.ok(form.includes('role="radiogroup" aria-label="Rent or buy"'))
  assert.ok(form.includes('<input type="radio" name="type" value="rent" checked /><span>Rent</span>'))
  assert.ok(form.includes('<input type="radio" name="type" value="sale" /><span>Buy</span>'))
  const options = (name) => { const m = form.match(new RegExp(`<select name="${name}"[^>]*>([\\s\\S]*?)</select>`)); assert.ok(m, name); return [...m[1].matchAll(/<option value="([^"]*)">([^<]*)<\/option>/g)].map(o => [o[1], o[2]]) }
  // Neighborhood: "Any" first, then by borough in the fixed order, names A to Z, the slug as the value.
  assert.deepEqual(options('hood'), [['', 'Any neighborhood'], ['soho', 'SoHo &lt;b&gt;'], ['tribeca', 'Tribeca'], ['park-slope', 'Park Slope'], ['astoria', 'Astoria']])
  assert.deepEqual([...form.matchAll(/<optgroup label="([^"]+)">/g)].map(m => m[1]), ['Manhattan', 'Brooklyn', 'Queens'])
  // Max price: the rent list (Rent is the one checked), whole numbers as values. The same amounts the app's Price panel offers.
  assert.deepEqual(options('price_max'), [['', 'No max'], ...pricePresets('rent').map(n => [String(n), priceChoiceLabel(n)])])
  assert.deepEqual(options('beds_min'), BEDS_OPTIONS.map(o => [o.value, o.label]))
  // Each picker has its label (read out, not drawn: the app's bar has none either), and the button says Search.
  for (const label of ['Neighborhood', 'Max price', 'Bedrooms']) assert.ok(form.includes(`<span class="cuna-sr">${label}</span><select`), label)
  // The same white card as the app's bar, so nothing moves when the app takes over: one row of 44px controls.
  assert.match(form, /^<form[^>]*style="[^"]*max-width:1120px;min-height:84px;[^"]*padding:20px;background:#FFFFFF;/)
  assert.equal((form.match(/height:44px/g) || []).length, 4, 'three pickers and Search')
  // Under 1024px the app draws Rent / Buy, Location and Filters: the price and bedroom pickers wait for a wider screen.
  assert.equal((form.match(/<label class="cuna-wide"/g) || []).length, 2)
  assert.ok(html.includes('@media(max-width:1023px){.cuna-wide{display:none!important}'))
  assert.match(form, /<button type="submit"[^>]*>Search Cunas<\/button>/)
  assert.ok(!/\/mo\b/.test(form))
  // With no neighborhoods read, the form is still whole.
  const bare = landingBody([], false)
  assert.ok(bare.includes('<option value="">Any neighborhood</option></select>'))
  assert.ok(bare.includes('name="price_max"') && bare.includes('name="beds_min"'))
  // The script hands the page every neighborhood for the picker, and both chat switches.
  const script = read('scripts/prerender-static.mjs')
  assert.ok(script.includes('landingBody(allHoods, chatOn, landingPhotos(), webOn, most)'))
  assert.ok(script.includes('else allHoods = n.data || []'))
})

test('the static /for-brokers page: one h1 and the new words', () => {
  for (const on of [true, false]) {
    const html = brokersBody([{ title: 'Neighborhoods', rows: [] }], on)
    assert.equal((html.match(/<h1\b/g) || []).length, 1)
    assert.ok(html.includes(AGENT_PITCH.headline) && html.includes(AGENT_PITCH.text))
    for (const s of BROKERS.steps) assert.ok(html.includes(s.title))
    assert.ok(!/text-transform|letter-spacing/.test(html), 'a small capital label on the static page')
    assert.ok(!/home-finder|\bAI\b/.test(text(html)))
  }
})

test('each page has exactly one h1 in its React source, and sections are labelled', () => {
  for (const file of ['src/pages/Landing.jsx', 'src/pages/ForBrokers.jsx']) {
    const jsx = read(file)
    assert.equal((jsx.match(/<h1\b/g) || []).length, 1, file)
    assert.ok(!/<h[456]\b/.test(jsx), file)
    const sections = (jsx.match(/<section\b/g) || []).length
    const labelled = (jsx.match(/<section\b[^>]*aria-labelledby=/g) || []).length
    assert.equal(labelled, sections, `${file}: every section names its heading`)
  }
})

test('the Ask Cuna box: directly under the search bar, one field and a send button, and only with the chat on', () => {
  // The owner's sentence, word for word. "and the wider web" only with the chat's web search on.
  assert.equal(ASK_BOX_LINE_WEB, "Tell me what you're looking for. Cuna searches its own homes and the wider web to find places that fit you.")
  assert.equal(ASK_BOX_LINE, "Tell me what you're looking for. Cuna searches its homes to find places that fit you.")
  assert.equal(askBoxLine(true), ASK_BOX_LINE_WEB)
  for (const off of [false, undefined, null, 0, '']) assert.equal(askBoxLine(off), ASK_BOX_LINE)
  assert.doesNotMatch(ASK_BOX_LINE, /\bweb\b|internet|other sites/i)
  for (const s of COPY) assert.doesNotMatch(s, /entire internet|whole internet|\binternet\b/i, s)
  assert.deepEqual([LANDING.askLabel, LANDING.askPlaceholder, LANDING.askSend], ['Ask Cuna', 'Ask Cuna', 'Send to Cuna'])

  // The page: the box sits between the search bar and the note, inside the hero, and nowhere else.
  const jsx = read('src/pages/Landing.jsx')
  assert.ok(jsx.includes('const chatOn = Boolean(chat?.enabled)'))
  assert.equal((jsx.match(/<AskBox\b/g) || []).length, 1)
  const hero = jsx.slice(jsx.indexOf("<section className={'lp-hero'"), jsx.indexOf('</section>'))
  inOrder(hero, ['<SearchBar hoods={allHoods} />', '<AskBox />', '<p className="lp-note">{LANDING.searchNote}</p>'])
  const between = hero.slice(hero.indexOf('<SearchBar hoods={allHoods} />') + '<SearchBar hoods={allHoods} />'.length, hero.indexOf('<AskBox />'))
  assert.equal(between.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').trim(), '', 'something sits between the search bar and the Ask Cuna box')
  // The floating Ask Cuna button stays off this page: the box is the way in.
  assert.ok(jsx.includes('showInline(); return hideInline'))
  // Nothing else on the page names the chat.
  assert.equal((jsx.match(/LANDING\.ask[A-Z]\w*/g) || []).length, 0)
  assert.equal((jsx.match(/ROUTES\.ask\b/g) || []).length, 0)
  assert.doesNotMatch(jsx, /ck-composer|CHAT_SMALL_PRINT|CHAT_FULL_PRINT|MAX_INPUT|askCopy|bridgeLine|WEB_SEARCH_ENABLED|otherSitesAsk/)

  // The box itself.
  const box = read('src/components/landing/AskBox.jsx')
  const code = box.replace(/^\s*\/\/.*$/gm, '')
  // Chat off: nothing at all, decided before anything is drawn.
  assert.match(code, /if \(!chat\?\.enabled\) return null/)
  assert.ok(code.indexOf('if (!chat?.enabled) return null') < code.indexOf('<div className="lp-ask">'))
  // The web words follow the browser's own web search flag, read in src/lib/ai.js and nowhere else.
  assert.ok(code.includes("import { WEB_SEARCH_ENABLED } from '../../lib/ai'"))
  assert.ok(code.includes('<p id="lp-ask-line" className="lp-line lp-ask-line">{askBoxLine(WEB_SEARCH_ENABLED)}</p>'))
  assert.doesNotMatch(code, /import\.meta\.env|VITE_/)
  const ai = read('src/lib/ai.js')
  assert.ok(ai.includes("export const WEB_SEARCH_ENABLED = CHAT_ENABLED && String(import.meta.env.VITE_AI_WEB_SEARCH_ENABLED || '') === 'true'"))
  // One field, one send button (the shared IconButton, primary), one form. The sentence comes first.
  assert.equal((code.match(/<input\b/g) || []).length, 1)
  assert.equal((code.match(/<form\b/g) || []).length, 1)
  assert.doesNotMatch(code, /<textarea|<button\b|<Button\b|<Link\b|Chip|suggest|examples/i)
  inOrder(code, ['{askBoxLine(WEB_SEARCH_ENABLED)}', '<form className="lp-ask-form"', '<input', 'aria-label={LANDING.askLabel} aria-describedby="lp-ask-line" placeholder={LANDING.askPlaceholder}', '<IconButton primary size="sm" type="submit" className="lp-ask-send" label={LANDING.askSend} icon={ArrowUp} />'])
  // It is not a second chat: the words go into the one shared conversation, and /ask opens.
  assert.ok(code.includes("import { useChat } from '../../context/ChatContext'"))
  assert.ok(/if \(chat\.busy\) chat\.setDraft\(words\)\n\s+else chat\.send\(words\)\n\s+setText\(''\)\n\s+navigate\(ROUTES\.ask\)/.test(code), 'a question typed while Cuna is answering waits in the message box; it is never dropped')
  assert.ok(code.includes("if (!words) { navigate(ROUTES.ask); return }"))
  assert.doesNotMatch(code, /fetch\(|supabase|\/api\/|localStorage|sessionStorage|chat\.messages|ChatView/)
  // Nothing typed ever rides in an address: the field has no name.
  assert.doesNotMatch(code, /\bname=/)

  // The static page: the same box in the same place, only with the chat on, and the web words only with web search on.
  const plain = landingBody([], true, landingPhotos([]))
  const web = landingBody([], true, landingPhotos([]), true)
  const off = landingBody([], false, landingPhotos([]), true)
  assert.ok(text(plain).includes(ASK_BOX_LINE) && !/wider web/.test(plain))
  assert.ok(text(web).includes(ASK_BOX_LINE_WEB) && !text(web).includes(ASK_BOX_LINE))
  assert.ok(!/Tell me|wider web|action="\/ask"/.test(off), 'web search on cannot bring the box back with the chat off')
  for (const html of [plain, web]) {
    inOrder(html, ['<form action="/feed"', '</form>', '<div class="cuna-ask"', '<p id="lp-ask-line"', '<form action="/ask" method="get" onsubmit=', 'aria-label="Ask Cuna"', '<input type="text"', 'aria-label="Ask Cuna" aria-describedby="lp-ask-line" placeholder="Ask Cuna"', '<button type="submit" class="cuna-send" aria-label="Send to Cuna"', '</form>', LANDING.searchNote])
    const form = html.slice(html.indexOf('<form action="/ask"'), html.indexOf('</form>', html.indexOf('<form action="/ask"')))
    assert.doesNotMatch(form, / name="/, 'the static field would put what is typed into the address')
    assert.equal((form.match(/<input\b/g) || []).length, 1)
  }
  const script = read('scripts/prerender-static.mjs')
  assert.ok(script.includes("const webOn = chatOn && String(process.env.VITE_AI_WEB_SEARCH_ENABLED || '') === 'true'"))
  assert.ok(script.includes("${chatOn ? askBox(webOn, onPhoto) : ''}"))
})

test('the search bar: the same bar Browse has, in a real form that opens /feed', () => {
  const bar = read('src/components/landing/SearchBar.jsx')
  assert.ok(bar.includes('<form className="lp-search" action="/feed" method="get" role="search" aria-label={LANDING.searchLabel} onSubmit={submit}>'))
  assert.equal(LANDING.searchLabel, 'Search Cunas')
  // ONE bar: this file is only the host of the shared one.
  assert.ok(bar.includes("import Bar from '../search/SearchBar'"))
  inOrder(bar, ['<Bar', 'criteria={criteria} neighborhoods={hoods} wide={wide} onChange={change}', 'end={('])
  assert.ok(bar.includes("const WIDE_QUERY = '(min-width: 1024px)'") && bar.includes('useMediaQuery(WIDE_QUERY)'))
  assert.doesNotMatch(bar, /<Segmented|<Field\b|<select|<option|hoodGroups|priceChoices|BEDS_OPTIONS/, 'a second set of pickers')
  // The app takes the submit over and goes to the same address the plain form would.
  assert.ok(bar.includes('e.preventDefault()') && bar.includes("navigate('/feed' + searchToParams(criteria, hoods))"))
  // The choices ride in hidden fields written from that same address, so the names are the agreed ones.
  assert.ok(bar.includes('const query = searchToParams(criteria, hoods)'))
  assert.ok(bar.includes('{fields.map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}'))
  assert.deepEqual([...bar.matchAll(/ name=("[^"]+"|\{[^}]+\})/g)].map(m => m[1]), ['{name}'])
  assert.equal(LANDING.typeLabel, 'Rent or buy')
  assert.deepEqual(LISTING_TYPES.map(t => [t.id, t.label]), [['rent', 'Rent'], ['sale', 'Buy']])
  // A chosen price that Rent / Buy takes away is said aloud, in a line that is not drawn.
  assert.equal(LANDING.priceCleared, 'Max price cleared')
  assert.ok(bar.includes("setCleared(next.filters.listing_type !== now.filters.listing_type && (now.filters.price_min !== '' || now.filters.price_max !== ''))"))
  assert.ok(bar.includes('<span className="sr-only" role="status">{cleared ? LANDING.priceCleared : \'\'}</span>'))
  // At the end of the row: Search, alone. (Changed on purpose: "Save search"
  // is gone from this bar. Nothing has been searched yet, so there is
  // nothing to save; Browse has that button.)
  inOrder(bar, ['<div className="sb-end lp-search-end">', '<Button type="submit" className="lp-search-go">{LANDING.searchCta}</Button>'])
  assert.doesNotMatch(bar.replace(/^\s*\/\/.*$/gm, ''), /Save search|saveSearch|signUpDoor|browsePath|toast/)
  assert.deepEqual([LANDING.hoodLabel, LANDING.hoodAny, LANDING.priceLabel, LANDING.priceAny, LANDING.bedroomsLabel, LANDING.searchCta], ['Neighborhood', 'Any neighborhood', 'Max price', 'No max', 'Bedrooms', 'Search Cunas'])
  // It reads and writes nothing itself: the page hands it the list it already loaded.
  assert.ok(!/supabase|fetch\(|localStorage|sessionStorage|lucide-react/.test(bar))
  const jsx = read('src/pages/Landing.jsx')
  assert.ok(jsx.includes('listNeighborhoods().then(all => { if (live) setAllHoods(all || []) })'))
})

test('the address the search bar opens: type always, then hood, price_max, beds_min, only when chosen', () => {
  // The same table Browse tests its reader with.
  const table = [
    [{ type: 'rent' }, '/feed?type=rent'],
    [{ type: 'sale' }, '/feed?type=sale'],
    [{ type: 'rent', hood: 'tribeca', priceMax: '6000', bedsMin: '2' }, '/feed?type=rent&hood=tribeca&price_max=6000&beds_min=2'],
    [{ type: 'rent', bedsMin: '0' }, '/feed?type=rent&beds_min=0'],
    [{ type: 'rent', priceMax: '3000' }, '/feed?type=rent&price_max=3000'],
    [{ type: 'sale', hood: 'park-slope', priceMax: '1500000' }, '/feed?type=sale&hood=park-slope&price_max=1500000'],
  ]
  for (const [values, href] of table) assert.equal(searchHref(values), href)
  // Numbers work as well as the strings a select gives. Studio and up (0) IS sent.
  assert.equal(searchHref({ type: 'rent', hood: 'tribeca', priceMax: 6000, bedsMin: 2 }), '/feed?type=rent&hood=tribeca&price_max=6000&beds_min=2')
  assert.equal(searchHref({ type: 'rent', bedsMin: 0 }), '/feed?type=rent&beds_min=0')
  // Nothing chosen, or nothing at all: rentals.
  assert.equal(searchHref({ type: 'rent', hood: '', priceMax: '', bedsMin: '' }), '/feed?type=rent')
  assert.equal(searchHref(), '/feed?type=rent')
  assert.equal(searchHref({ type: 'buy' }), '/feed?type=rent', 'only exactly "sale" is a sale')
  // Anything that is not a real choice is left out, and nothing can break out of the address.
  assert.equal(searchHref({ type: 'rent', priceMax: '0', bedsMin: '5' }), '/feed?type=rent')
  assert.equal(searchHref({ type: 'rent', priceMax: '-1', bedsMin: '1.5' }), '/feed?type=rent')
  assert.equal(searchHref({ type: 'rent', priceMax: '1234567890', bedsMin: 'x' }), '/feed?type=rent')
  assert.equal(searchHref({ type: 'rent', hood: 'a b&type=sale#x' }), '/feed?type=rent&hood=a%20b%26type%3Dsale%23x')
  // Every choice the bar offers makes an address the table's shape allows.
  for (const type of ['rent', 'sale']) for (const n of PRICE_CHOICES[type]) assert.equal(searchHref({ type, priceMax: String(n) }), `/feed?type=${type}&price_max=${n}`)
  for (const o of BEDS_OPTIONS) assert.equal(searchHref({ type: 'rent', bedsMin: o.value }), o.value === '' ? '/feed?type=rent' : `/feed?type=rent&beds_min=${o.value}`)
})

test('the search bar\'s choices: boroughs in a fixed order, prices low to high and never "/mo", bedrooms from the feed\'s own list', () => {
  assert.deepEqual(BOROUGH_ORDER, ['Manhattan', 'Brooklyn', 'Queens', 'Bronx', 'Staten Island'])
  const groups = hoodGroups([
    { slug: 'st-george', name: 'St. George', borough: 'Staten Island', kind: 'neighborhood' },
    { slug: 'astoria', name: 'Astoria', borough: 'Queens', kind: 'neighborhood' },
    { slug: 'williamsburg', name: 'Williamsburg', borough: 'Brooklyn', kind: 'neighborhood' },
    { slug: 'tribeca', name: 'Tribeca', borough: 'Manhattan', kind: 'neighborhood' },
    { slug: 'mott-haven', name: 'Mott Haven', borough: 'Bronx', kind: 'neighborhood' },
    { slug: 'chelsea', name: 'Chelsea', borough: 'Manhattan' },                               // the build script reads no kind
    { slug: 'central-park', name: 'Central Park', borough: 'Manhattan', kind: 'park' },      // not a neighborhood
    { slug: 'bushwick', name: 'Bushwick', borough: 'Brooklyn', kind: 'neighborhood' },
    { slug: '', name: 'No slug', borough: 'Queens', kind: 'neighborhood' }, null,
  ])
  assert.deepEqual(groups.map(g => g.borough), BOROUGH_ORDER)
  assert.deepEqual(groups[0].hoods, [{ slug: 'chelsea', name: 'Chelsea' }, { slug: 'tribeca', name: 'Tribeca' }])
  assert.deepEqual(groups[1].hoods.map(n => n.name), ['Bushwick', 'Williamsburg'])
  // A borough spelled another way is kept, after the five. Nothing to read is no groups.
  assert.deepEqual(hoodGroups([{ slug: 'x', name: 'X', borough: 'Elsewhere' }, { slug: 'a', name: 'A', borough: 'Queens' }]).map(g => g.borough), ['Queens', 'Elsewhere'])
  for (const none of [null, undefined, [], 'nope']) assert.deepEqual(hoodGroups(none), [])

  // The price list is the Price panel's own (pricePresets in searchFilters.js), not a second one.
  assert.deepEqual(PRICE_CHOICES.rent, pricePresets('rent'))
  assert.deepEqual(PRICE_CHOICES.sale, pricePresets('sale'))
  assert.deepEqual([PRICE_CHOICES.rent[0], PRICE_CHOICES.rent.at(-1), PRICE_CHOICES.sale[0], PRICE_CHOICES.sale.at(-1)], [1000, 100000, 100000, 20000000])
  for (const list of Object.values(PRICE_CHOICES)) {
    assert.deepEqual([...list].sort((a, b) => a - b), list, 'low to high')
    assert.equal(new Set(list).size, list.length)
    for (const n of list) {
      assert.ok(Number.isInteger(n) && n > 0 && String(n).length <= 9)
      assert.match(priceChoiceLabel(n), /^\$\d{1,3}(,\d{3})+$/)
      assert.ok(!/\/mo|month/i.test(priceChoiceLabel(n)), 'a price choice never says /mo')
    }
  }
  assert.equal(priceChoiceLabel(2000), '$2,000')
  assert.equal(priceChoiceLabel(10000000), '$10,000,000')
  assert.deepEqual(priceChoices('sale'), PRICE_CHOICES.sale)
  assert.deepEqual(priceChoices('rent'), PRICE_CHOICES.rent)
  assert.deepEqual(priceChoices('anything else'), PRICE_CHOICES.rent)
  // A sale never says /mo, anywhere a person reads on these pages.
  for (const s of COPY) assert.ok(!/\/mo\b/.test(s), `"/mo" in: ${s}`)
  // Bedrooms are the feed's own list, not a second one.
  assert.deepEqual(BEDS_OPTIONS.map(o => [o.value, o.label]), [['', 'Any'], ['0', 'Studio+'], ['1', '1+'], ['2', '2+'], ['3', '3+'], ['4', '4+']])
  assert.ok(read('scripts/prerender-static.mjs').includes("import { BEDS_OPTIONS, pricePresets } from '../src/lib/searchFilters.js'"))
  // landingContent.js still runs under plain Node: only pure imports, with the .js ending.
  assert.deepEqual([...read('src/lib/landingContent.js').matchAll(/^import .* from '([^']+)'/gm)].map(m => m[1]), ['./nav.js', './searchFilters.js'])
})

test('the solid buttons on the first screen: Search, and the Ask Cuna box\'s send arrow. The header button is outlined and says "Sign up"', () => {
  const jsx = read('src/pages/Landing.jsx')
  // The hero holds the headline, the sentence, the search bar, the Ask Cuna box and one note. No other button or link.
  const hero = jsx.slice(jsx.indexOf("<section className={'lp-hero'"), jsx.indexOf('</section>'))
  inOrder(hero, ['<h1 id="lp-title" className="lp-h1">{hero.headline}</h1>', '<p className="lp-sub">{hero.sub}</p>', '<SearchBar hoods={allHoods} />', '<AskBox />', '<p className="lp-note">{LANDING.searchNote}</p>'])
  assert.ok(!/btn-|<Link\b|<Button\b|<button\b/.test(hero), 'another button or a link in the hero')
  // In the search bar the one button is the shared Button at its default (solid), and it submits.
  const bar = read('src/components/landing/SearchBar.jsx')
  assert.equal((bar.match(/<Button\b/g) || []).length, 1)
  assert.deepEqual([...bar.matchAll(/variant="([^"]+)"/g)].map(m => m[1]), [])
  assert.equal((bar.match(/<Button type="submit"/g) || []).length, 1)
  assert.ok(!/btn-primary|btn-secondary|<button\b|<Link\b/.test(bar))
  // The shared bar itself has no solid button in its row: Done lives inside a panel.
  assert.ok(!/btn-primary|variant="primary"/.test(read('src/components/search/SearchBar.jsx')))
  assert.ok(/variant = 'primary'/.test(read('src/components/ui/Button.jsx')))
  // A send button is the shared IconButton, primary (the design system's rule).
  assert.equal((read('src/components/landing/AskBox.jsx').match(/<IconButton primary\b/g) || []).length, 1)
  // Nothing else on the page is solid.
  assert.ok(!jsx.includes('btn-primary'))
  // The header is the shared one, with nothing of the page's own in it: its
  // "Sign up" is outlined on a desktop and a menu row on a phone, never solid.
  assert.ok(jsx.includes('<PublicHeader />'))
  assert.ok(!jsx.includes('Get started'))
  for (const f of ['PublicHeader.jsx', 'TopBar.jsx']) {
    const header = read('src/components/shell/' + f)
    assert.ok(!header.includes('btn-primary'), f)
    assert.ok(!header.includes('Get started'), f)
  }
  assert.ok(read('src/components/shell/TopBar.jsx').includes('<Link className="btn-secondary ck-top-cta" to={auth.register}>Sign up</Link>'))
})

// ---------------------------------------------------------------- the look
const css = read('src/styles/landing.css').replace(/\/\*[\s\S]*?\*\//g, '')
const tokens = read('src/styles/tokens.css')
const token = (name) => {
  const m = tokens.match(new RegExp(name + ':\\s*([^;]+);'))
  assert.ok(m, `${name} is not in tokens.css`)
  const v = m[1].trim()
  const ref = v.match(/^var\((--[a-z0-9-]+)\)$/)
  return ref ? token(ref[1]) : v
}

test('landing.css is built on the tokens: no colour written by hand, and every token it names exists', () => {
  assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(css), 'a hex colour in landing.css')
  assert.ok(!/rgba?\(/.test(css), 'an rgb colour in landing.css')
  assert.ok(!/gradient/.test(css), 'a gradient in landing.css')
  for (const m of css.matchAll(/var\((--[a-z0-9-]+)/g)) {
    if (m[1].startsWith('--lp-')) continue   // set in this file
    assert.ok(new RegExp(m[1] + ':').test(tokens), `${m[1]} is not in tokens.css`)
  }
  // Type sizes, weights of space and corners come from the scale.
  for (const m of css.matchAll(/(?:^|[;{\s])(font-size|gap|padding|margin|border-radius|line-height):\s*([^;}]+)/g)) {
    assert.ok(!/\d+px/.test(m[2]), `${m[1]}: ${m[2].trim()} is written by hand`)
  }
})

test('the look: no uppercase, no letter-spacing, no icon tiles, no numbered circles, no boxed sections', () => {
  assert.ok(!/text-transform|letter-spacing/.test(css))
  for (const gone of ['.lp-eyebrow', '.lp-icon', '.lp-num', '.lp-tile', '.lp-band ', '.lp-brokers', '.lp-honest', '.lp-starter', '.lp-why']) {
    assert.ok(!css.includes(gone), `${gone} is still styled`)
  }
  for (const file of ['src/pages/Landing.jsx', 'src/pages/ForBrokers.jsx']) {
    const jsx = read(file)
    assert.ok(!/lp-eyebrow|lp-icon|lp-num|lp-tile|lp-band"|lp-brokers"/.test(jsx), `an old block in ${file}`)
    // No icon on either page any more (the steps and the send arrow are gone).
    // (The search bar has none at all; its own test says so.)
    assert.doesNotMatch(jsx, /from 'lucide-react'/, file)
    assert.ok(!/Sparkles?\b/.test(jsx))
  }
  // Sections are separated by space: no rule between them. (Each section's
  // box on the front page is the shared Card inside it, not a border here.)
  assert.ok(!/\.lp-section[^{]*\{[^}]*border/.test(css))
  assert.ok(!/\.lp-footer[^{]*\{[^}]*border-top/.test(css))
})

const rule = (sel) => { const m = css.match(new RegExp('(?:^|[{}])\\s*' + sel.replace(/[.+*()\[\]]/g, c => '\\' + c).replace(/\s+/g, '\\s+') + '\\s*\\{([^}]*)\\}')); assert.ok(m, sel); return m[1] }
const wide = () => { const m = css.match(/@media \(min-width: 900px\) \{([\s\S]*?)\n\}/); assert.ok(m, 'the 900px block'); return m[1] }

test('the tokens exist; the plain hero is a light band with type only, and the picture band fills most of the first screen', () => {
  const want = {
    '--text-4xl': '48px', '--text-5xl': '64px', '--leading-display': '1.05', '--space-9': '72px', '--space-10': '96px',
    '--radius-2xl': '28px', '--control-h-lg': '52px', '--page-max': '1120px', '--measure': '560px', '--color-scrim': 'rgba(44, 36, 32, 0.55)',
    '--text-md': '16px', '--radius-lg': '16px',
  }
  for (const [name, value] of Object.entries(want)) assert.equal(token(name), value, name)
  assert.equal(token('--color-inverse'), token('--charcoal'))
  assert.equal(token('--color-on-inverse'), token('--white'))
  assert.equal(token('--color-on-inverse-muted'), token('--warm-gray-light'))
  // The plain hero (no picture): light, on the page background, and no
  // minimum height. The dark field has left the hero.
  assert.match(rule('.lp-hero'), /background: var\(--color-bg\)/)
  assert.ok(!/min-height|--color-inverse|--color-on-inverse/.test(rule('.lp-hero')), 'the hero is tall or dark again')
  assert.ok(!/min-height/.test(rule('.lp-hero-in')))
  for (const m of css.matchAll(/([^{}]*\.lp-hero[^{}]*)\{([^}]*)\}/g)) {
    if (m[1].includes('.lp-hero-photo')) continue
    assert.ok(!/min-height|var\(--color-inverse\)|on-inverse/.test(m[2]), `${m[1].trim()} makes the plain hero tall or dark`)
  }
  assert.ok(!/64dvh|100dvh;?\s*\}[^{]*\.lp-hero/.test(css))
  // Modest room above the headline: more on a desktop, where the words and the card are centred.
  assert.match(rule('.lp-hero-in'), /padding: var\(--space-7\) var\(--lp-gutter\) 0/)
  assert.match(wide(), /\.lp-hero-in \{ padding-top: var\(--space-9\); text-align: center; \}/)
  assert.match(rule('.lp-hero .lp-sub'), /color: var\(--color-text-soft\)/)
  assert.match(rule('.lp-note'), /font-size: var\(--text-sm\)/)
  assert.match(rule('.lp-note'), /color: var\(--text-muted\)/)
  // The display serif is the headline only, capped at 48px so the first
  // homes show on a laptop; section headings are the sans at 600.
  assert.match(rule('.lp-h1'), /font-family: var\(--font-display\)/)
  assert.match(rule('.lp-h1'), /clamp\(var\(--text-3xl\), 5vw, var\(--text-4xl\)\)/)
  assert.match(rule('.lp-h1'), /line-height: var\(--leading-display\)/)
  assert.match(rule('.lp-h2'), /font-family: var\(--font-body\)/)
  assert.match(rule('.lp-h2'), /font-weight: 600/)
  assert.match(rule('.lp-h2'), /clamp\(var\(--text-xl\), 3vw, var\(--text-2xl\)\)/)
  assert.match(rule('.lp-sub'), /font-size: var\(--text-lg\)/)
  for (const m of css.matchAll(/([^{}]*)\{([^}]*font-family: var\(--font-display\)[^}]*)\}/g)) {
    assert.ok(/^\s*\.lp-h1\s*$/.test(m[1]), `the display serif on ${m[1].trim()}`)
  }
  // With a picture: search first, so the band fills most of the first
  // screen (changed on purpose, from 56dvh), the picture under the scrim, white type.
  assert.match(rule('.lp-hero-photo'), /min-height: min\(78dvh, 720px\)/)
  assert.match(rule('.lp-hero-photo'), /display: flex; align-items: center/)
  assert.match(rule('.lp-hero-photo .lp-hero-in'), /padding-top: var\(--space-8\); padding-bottom: var\(--space-8\)/)
  assert.match(rule('.lp-hero-photo'), /color: var\(--color-on-inverse\)/)
  assert.match(rule('.lp-hero-photo::before'), /background: var\(--color-scrim\)/)
})

test('the search: ONE white card at every width, holding the shared bar; 44px controls; never shorter than one row', () => {
  const card = rule('.lp-search')
  assert.match(card, /background: var\(--color-surface\)/)
  assert.match(card, /color: var\(--color-text\)/, 'the card keeps dark type over a photo')
  assert.match(card, /border: 1px solid var\(--color-border\)/)
  assert.match(card, /border-radius: var\(--radius-lg\)/)
  assert.match(card, /box-shadow: var\(--shadow-md\)/)
  assert.match(card, /padding: var\(--space-5\)/)
  // The card is white everywhere: no width takes its background, border or shadow away.
  assert.doesNotMatch(css, /\.lp-search \{[^}]*(background: none|border: 0|box-shadow: none)/)
  // Never shorter than one row of controls, so nothing moves when the app takes over from the pre-rendered form.
  assert.match(card, /min-height: calc\(var\(--control-h\) \+ 2 \* var\(--space-5\)\)/)
  // The bar lays itself out (the sb- classes): no grid here, and the old pill and its parts are gone.
  assert.doesNotMatch(card, /display: grid|grid-template-columns/)
  assert.doesNotMatch(css, /\.lp-search-bar|\.lp-search-type|\.lp-search-hood|\.lp-search \.field/)
  // Every control in the card is the full 44px.
  assert.match(rule('.lp-search .seg, .lp-search .pop-btn, .lp-search .sb > .btn-secondary, .lp-search .sb > .btn-text, .lp-search-go'), /min-height: var\(--control-h\)/)
  // Search sits at the end; under 1024px it takes a row and fills it.
  assert.match(rule('.lp-search-end'), /display: flex; align-items: center; gap: var\(--space-2\)/)
  const narrow = css.match(/@media \(max-width: 1023\.98px\) \{([\s\S]*?)\n\}/)[1]
  assert.match(narrow, /\.lp-search-end \{ flex: 1 1 100%; \}/)
  assert.match(narrow, /\.lp-search-go \{ flex: 1; \}/)
  // The 900px block only centres the hero now.
  assert.doesNotMatch(wide(), /lp-search/)
  assert.match(wide(), /\.lp-hero-in \{ padding-top: var\(--space-9\); text-align: center; \}/)
  // From 1024px the card is the page's width, centred.
  const desk = css.match(/@media \(min-width: 1024px\) \{([\s\S]*?)\n\}/)[1]
  assert.match(desk, /\.lp-search \{ max-width: var\(--page-max\); margin: 0 auto; \}/)
  // A phone: the hero and the card are a little tighter.
  const phone = css.match(/@media \(max-width: 560px\) \{([\s\S]*?)\n\}/)[1]
  assert.match(phone, /\.lp-hero-in \{ padding-top: var\(--space-5\); \}/)
  assert.match(phone, /\.lp-search \{ padding: var\(--space-4\); \}/)
  assert.match(phone, /\.lp-hero \+ \.lp-section \{ padding-top: var\(--space-7\); \}/)
  assert.ok(!/\.lp-search-go|\.field-input/.test(phone), 'Search keeps its size on a phone')
  // The classes the form uses are the ones styled here.
  const bar = read('src/components/landing/SearchBar.jsx')
  assert.deepEqual([...new Set([...bar.matchAll(/\blp-[a-z-]+/g)].map(m => m[0]))], ['lp-search', 'lp-search-end', 'lp-search-go'])
  for (const c of ['lp-search', 'lp-search-end', 'lp-search-go']) assert.ok(css.includes(`.${c}`), c)
  // The muted label colour clears 4.5:1 on the white card.
  assert.ok(contrast(token('--text-muted'), token('--color-surface')) >= 4.5)
})

test('the Ask Cuna box, "Most desirable" and the line about Cuna: styled here, tokens only, and nothing runs off a phone', () => {
  assert.doesNotMatch(css, /--color-inverse\b|--color-on-inverse-muted/, 'nothing in landing.css is dark')
  assert.doesNotMatch(css, /\.lp-composer|\.lp-example|\.lp-print|\.lp-step|\.lp-lines|\.lp-hoods?\b|\.lp-box|\.lp-after-homes/)
  // Every lp- class the front page's own files use is styled in this file.
  for (const f of ['src/pages/Landing.jsx', 'src/components/landing/AskBox.jsx', 'src/components/landing/MostDesirable.jsx']) {
    for (const c of new Set([...read(f).replace(/^\s*\/\/.*$/gm, '').matchAll(/\blp-[a-z0-9-]+/g)].map(m => m[0]))) {
      if (['lp-title', 'lp-most'].includes(c)) continue   // an id, and the section's own name
      assert.ok(new RegExp('\\.' + c + '(?![a-z0-9-])').test(css), `${c} (in ${f}) has no rule in landing.css`)
    }
  }
  // The box: under the search card, the sentence then the field; white type for the sentence over the picture.
  assert.match(rule('.lp-ask'), /margin-top: var\(--space-5\)/)
  assert.match(rule('.lp-hero-photo .lp-ask-line'), /color: var\(--color-on-inverse\)/)
  // The field is white like the search card, a full-size touch target, and 16px so an iPhone does not zoom in on it.
  const field = rule('.lp-ask-input')
  assert.match(field, /background: var\(--color-surface\); color: var\(--color-text\)/)
  assert.match(field, /min-height: var\(--control-h-lg\)/)
  assert.match(field, /font-size: var\(--text-md\)/)
  assert.equal(token('--text-md'), '16px')
  assert.match(rule('.lp-ask-input:focus-visible'), /box-shadow: var\(--focus-ring\)/)
  // No sideways overflow at 375px: the row and the field may shrink to nothing
  // (min-width: 0, width: 100%), the send arrow sits INSIDE the field, and
  // nothing in the box has a width written in pixels.
  assert.match(rule('.lp-ask-form'), /display: flex; align-items: center; width: 100%; min-width: 0/)
  assert.match(field, /flex: 1; width: 100%; min-width: 0/)
  assert.match(rule('.lp-ask-send.btn-icon'), /position: absolute;[^}]*right: var\(--space-2\)/)
  assert.match(field, /padding: 0 calc\(var\(--control-h\) \+ var\(--space-3\)\) 0 var\(--space-5\)/, 'the words never run under the send arrow')
  for (const m of css.matchAll(/([^{}]*\.lp-(?:ask|most|story)[^{}]*)\{([^}]*)\}/g)) {
    assert.ok(!/\b(min-)?width:\s*\d+px|white-space:\s*nowrap/.test(m[2]), `${m[1].trim()} could push a phone sideways`)
  }
  // On a phone it is as wide as the search card; from 900px, where the hero is centred, one measure wide and centred.
  const blocks = [...css.matchAll(/@media \(min-width: 900px\) \{([\s\S]*?)\n\}/g)].map(m => m[1]).join('\n')
  assert.match(blocks, /\.lp-ask \{ max-width: var\(--measure\); margin-left: auto; margin-right: auto; text-align: center; \}/)
  assert.doesNotMatch(rule('.lp-ask'), /max-width/)
  // Most desirable: one small card a row at 375px (each at least 230px, never wider than the page), four from 1024px.
  assert.match(rule('.lp-most-grid'), /grid-template-columns: repeat\(auto-fill, minmax\(min\(100%, 230px\), 1fr\)\)/)
  assert.match(css, /@media \(min-width: 1024px\) \{\s*\.lp-most-grid \{ grid-template-columns: repeat\(4, minmax\(0, 1fr\)\); \}\s*\}/)
  // The line about Cuna: one measure, centred, with a lot of space.
  assert.match(rule('.lp-line'), /font-size: var\(--text-md\)/)
  assert.match(rule('.lp-line'), /color: var\(--color-text-soft\)/)
  assert.match(rule('.lp-story-line'), /max-width: var\(--measure\); margin: 0 auto; font-size: var\(--text-lg\); text-align: center/)
  assert.match(rule('.lp-story'), /padding-top: var\(--space-9\)/)
  // The old text link style went with the sections that used it: no page draws one, and no rule is left behind.
  assert.ok(!css.includes('.lp-link'))
  for (const f of sourceFiles('src')) assert.ok(!/lp-link/.test(read(f)), f)
})

function luminance(hex) {
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

test('type on the dark band can be read: white and the muted grey on charcoal', () => {
  const field = token('--color-inverse')
  assert.ok(contrast(token('--color-on-inverse'), field) >= 7, `on-inverse is ${contrast(token('--color-on-inverse'), field).toFixed(2)}`)
  const muted = contrast(token('--color-on-inverse-muted'), field)
  assert.ok(muted >= 7, `on-inverse-muted is ${muted.toFixed(2)}`)
  // Under a photo the scrim is the dark layer. Over a mid-tone picture white
  // type clears 4.5:1. Over a pure white picture (the worst there is) it
  // still clears 3:1, the figure for large type such as the headline; the
  // smaller lines need a picture that is not white where the words sit,
  // which the note on LANDING_PHOTOS says.
  const m = token('--color-scrim').match(/rgba\((\d+), (\d+), (\d+), ([\d.]+)\)/)
  const under = (grey) => '#' + [1, 2, 3].map(i => Math.round(Number(m[i]) * Number(m[4]) + grey * (1 - Number(m[4]))).toString(16).padStart(2, '0')).join('')
  const white = token('--color-on-inverse')
  assert.ok(contrast(white, under(128)) >= 4.5, `white over the scrim on a mid-tone photo is ${contrast(white, under(128)).toFixed(2)}`)
  assert.ok(contrast(white, under(255)) >= 3, `white over the scrim on a white photo is ${contrast(white, under(255)).toFixed(2)}`)
  assert.match(read('src/lib/landingContent.js'), /hero picture[^.]*mid-toned or dark/)
  // The muted grey is not used over a photo.
  assert.ok(css.includes('.lp-hero-photo .lp-sub, .lp-hero-photo .lp-note { color: var(--color-on-inverse); }'))
  // On the light hero the type is the page's own: charcoal and the soft and muted greys on sand.
  const sand = token('--color-bg')
  assert.ok(contrast(token('--color-text'), sand) >= 7)
  assert.ok(contrast(token('--color-text-soft'), sand) >= 4.5)
  assert.ok(contrast(token('--text-muted'), sand) >= 4.5)
})

test('homes from other sites: the only words about them are in the Ask Cuna sentence, and only with web search on', () => {
  const jsx = read('src/pages/Landing.jsx')
  assert.doesNotMatch(jsx.replace(/^\s*\/\/.*$/gm, ''), /bridgeLine|OUTSIDE_ON|askCopy|other sites|OTHER_SITES|\bweb\b/i)
  for (const s of strings(LANDING)) assert.ok(!/other sites|\bweb\b|internet/i.test(s), `a promise about other sites: ${s}`)
  const hoods = [{ slug: 'astoria', name: 'Astoria', borough: 'Queens' }]
  // Chat off, or chat on with web search off: not a word.
  for (const html of [landingBody(hoods, false), landingBody(hoods, true), landingBody(hoods, true, landingPhotos(), false), landingBody(hoods, false, landingPhotos(), true)]) {
    assert.doesNotMatch(text(html), /other sites|\bweb\b|internet/i)
  }
  // Chat and web search on: the one sentence, once, and never "the entire internet".
  const web = text(landingBody(hoods, true, landingPhotos(), true))
  assert.equal((web.match(/\bweb\b/g) || []).length, 1)
  assert.ok(web.includes('Cuna searches its own homes and the wider web to find places that fit you.'))
  assert.doesNotMatch(web, /internet|other sites/i)
})

// ---------------------------------------------------------------- money for Cuna itself
// People do not want to hear about what Cuna costs. Dollar amounts and fees
// are for listings only; the one wording about Cuna's own price that may
// stays is the agent pitch ("Post
// your Cunas free of charge", on two agent-facing surfaces only: the
// /for-brokers hero and Help's agent section). The legal pages keep their
// required wording (Privacy, Terms), and /admin may show dollars.
test('no marketing line anywhere talks about Cuna being free or what it charges', () => {
  const files = [...sourceFiles('src'), ...sourceFiles('api'), ...['scripts/prerender-static.mjs', 'scripts/prerender-neighborhoods.mjs', 'scripts/prerender-sitemap.mjs'].filter(f => existsSync(resolve(ROOT, f)))]
  // api/_outside.js: "at no cost to either of you" in the email to outside
  // agents is policy text (docs/outside-messaging-policy.md); it changes only
  // with the owner's call, in step with that file. Since Part 3 the first
  // email to an outside agent may also carry the agent pitch above its "Add
  // your photos" button (OUTSIDE_CLAIM_ENABLED): the same two sentences,
  // taken from AGENT_PITCH and not typed a second time (checked below).
  const skip = /^(src\/(pages\/(Privacy|Terms)\.jsx|components\/admin\/)|api\/_outside\.js$)/
  const MONEY = /\b(for free|is free|it is free|at no cost|free of charge|free to post|post(ing)? free|posting is free|free for (renters|buyers|posters|agents)|free (poster )?account|free questions|charges? (posters |you )?nothing|charges no|never charges)\b/i
  const PITCH_FILES = ['src/lib/landingContent.js', 'src/lib/helpContent.js']
  const hits = []
  for (const f of files) {
    if (skip.test(f)) continue
    read(f).split('\n').forEach((line, i) => {
      const code = line.trim()
      if (/^(\/\/|\*|\/\*)/.test(code)) return
      // The agent pitch, on its three surfaces only (the two files their words live in).
      const allowed = PITCH_FILES.includes(f) ? code.replace(/Post your Cunas free of charge/g, '') : code
      if (MONEY.test(allowed)) hits.push(`${f}:${i + 1}: ${code.slice(0, 120)}`)
    })
  }
  assert.deepEqual(hits, [])
  // The exception is exact: the /for-brokers hero and Help's agent section
  // say "Post your Cunas free of charge", and nowhere else does.
  const said = files.filter(f => !skip.test(f) && read(f).split('\n').some(l => !/^\s*(\/\/|\*|\/\*)/.test(l) && /free of charge/i.test(l)))
  assert.deepEqual(said.sort(), [...PITCH_FILES].sort())
  assert.equal(BROKERS.headline, 'Post your Cunas free of charge.')
  // The allow-list for api/_outside.js is exact too: the policy line, and the
  // pitch built from AGENT_PITCH. The words "free of charge" are not typed
  // in that file, and nothing else there talks about what Cuna costs.
  const outside = read('api/_outside.js').split('\n').filter(l => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n')
  assert.ok(outside.includes("import { AGENT_PITCH_OUTSIDE } from '../src/lib/landingContent.js'"))
  assert.ok(outside.includes("export const CLAIM_BRIDGE = 'Want more leads like this?'"))
  assert.ok(outside.includes('export const CLAIM_PITCH = `${CLAIM_BRIDGE} ${AGENT_PITCH_OUTSIDE.headline} ${AGENT_PITCH_OUTSIDE.text}`'))
  // An agent who is not on Cuna reads "listings": a home on another site is
  // never a Cuna. The pitch is derived from AGENT_PITCH, not typed again.
  assert.deepEqual(AGENT_PITCH_OUTSIDE, { headline: 'Post your listings free of charge.', text: AGENT_PITCH.text })
  assert.ok(read('src/lib/landingContent.js').includes("headline: AGENT_PITCH.headline.replace('Cunas', 'listings'),"))
  assert.doesNotMatch(outside, /free of charge/i)
  assert.deepEqual(outside.match(MONEY).slice(0, 1), ['at no cost'])
  assert.equal((outside.match(new RegExp(MONEY.source, 'gi')) || []).length, 1, 'one money phrase in that file: the policy line')
  // The page the button opens uses the same pitch object, and types no price words.
  assert.ok(read('src/pages/Claim.jsx').includes('subtitle={`${AGENT_PITCH.headline} ${AGENT_PITCH.text}`}'))
  const posters = read('src/lib/helpContent.js')
  assert.ok(posters.indexOf("['Why post on Cuna?', 'Post your Cunas free of charge. Cuna markets them, sends you the leads and keeps your pipeline organized in one Inbox.']") > posters.indexOf("id: 'posters'"))
  // Stated positively: no competitor and no price of anyone's in the pitch.
  for (const s of [AGENT_PITCH.headline, AGENT_PITCH.text]) assert.doesNotMatch(s, /\$|\d|StreetEasy|Zillow|per day|[—–]/i, s)
})

function sourceFiles(dir) {
  const out = []
  for (const name of readdirSync(resolve(ROOT, dir))) {
    const rel = dir + '/' + name
    if (statSync(resolve(ROOT, rel)).isDirectory()) out.push(...sourceFiles(rel))
    else if (/\.(js|jsx|mjs)$/.test(name)) out.push(rel)
  }
  return out
}

test('the rule that hides the static front page from someone signed in does not outlive it', () => {
  // The pre-rendered page hides "#root > div" under the class cuna-in. The
  // app's own wrapper is a "#root > div" too, so the class must be gone
  // before the app draws, or a signed-in person at / sees an empty page.
  const stat = read('scripts/prerender-static.mjs')
  assert.match(stat, /\.cuna-in #root>div\{display:none\}/)
  const main = read('src/main.jsx')
  const off = main.indexOf("document.documentElement.classList.remove('cuna-in')")
  assert.ok(off > 0, 'drawApp takes the class off')
  assert.ok(off < main.indexOf('ReactDOM.createRoot('), 'before the app is drawn')
})
