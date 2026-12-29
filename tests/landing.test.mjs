import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { LANDING, LANDING_PHOTOS, MAX_BAND_PHOTOS, BROKERS, PAGE_META, landingMeta, landingPhotos, brokersMeta, heroCopy, brokersSub, FOOTER_LINKS, FOOTER_MORE_LINKS, FOOTER_COPYRIGHT, FOOTER_CONTACT, CONTACT_EMAIL, GRID_MAX, pickGrid, PRICE_CHOICES, priceChoices, priceChoiceLabel, BOROUGH_ORDER, hoodGroups, searchHref, AGENT_PITCH, AGENT_PITCH_OUTSIDE } from '../src/lib/landingContent.js'
import { pickFeatured, fetchFeatured, FEATURED_MAX, FEATURED_READ, FEATURED_COLUMNS } from '../src/lib/featured.js'
import { WHAT_CUNA_DOES_READY, ROUTES } from '../src/lib/nav.js'
import { BEDS_OPTIONS, pricePresets } from '../src/lib/searchFilters.js'
import { LISTING_TYPES } from '../src/lib/listingTypes.js'
import { signUpDoor } from '../src/lib/keepPlace.js'
import { landingBody, brokersBody, shellFor } from '../scripts/prerender-static.mjs'
import { scanDescription } from '../src/lib/fairHousing.js'

// The landing page and /for-brokers: the words, the page title, the photo
// slot, the search bar, the featured homes and the look. No browser, no network. npm run test:landing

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
  LANDING_PHOTOS.map(p => [p.alt, p.caption || '']),
  landingMeta(true), landingMeta(false), brokersMeta(true), brokersMeta(false),
  // The search bar's choices, as a person reads them.
  BOROUGH_ORDER, PRICE_CHOICES.rent.map(priceChoiceLabel), PRICE_CHOICES.sale.map(priceChoiceLabel),
  BEDS_OPTIONS.map(o => o.label), LISTING_TYPES.map(t => t.label),
])

test('there is copy to check', () => {
  // Fewer than before on purpose: the example chat, the steps, the example
  // searches and the Ask Cuna box are gone.
  assert.ok(COPY.length > 50, `only ${COPY.length} strings found`)
})

test('no em dashes or en dashes anywhere in the copy', () => {
  for (const s of COPY) assert.ok(!/[—–]/.test(s), `dash in: ${s}`)
  for (const file of ['src/pages/Landing.jsx', 'src/pages/ForBrokers.jsx', 'src/components/landing/SiteFooter.jsx', 'src/components/landing/SearchBar.jsx', 'src/lib/landingContent.js', 'src/lib/featured.js', 'scripts/prerender-static.mjs']) {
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
  // One line may say Cuna is new: the one shown when Cuna has no home to
  // show, where it is the plain fact. Its words are fixed, and nothing else
  // on either page may say it.
  assert.equal(LANDING.featuredEmpty, 'Cuna is new. The first Cunas are being posted now.')
  assert.equal(COPY.filter(s => /cuna is new/i.test(s)).length, 1, 'only the empty featured line says Cuna is new')
  for (const s of COPY) {
    assert.ok(!s.includes('!'), `exclamation mark in: ${s}`)
    if (s !== LANDING.featuredEmpty) assert.ok(!/cuna is new/i.test(s), `apologises for being new: ${s}`)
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
  // Ask Cuna is a helper lower down: ONE line with one link, and nothing more.
  assert.equal(LANDING.askLine, 'Not sure where to start?')
  assert.equal(LANDING.askCta, 'Ask Cuna')
  for (const gone of ['askTitle', 'askText', 'askTextReach', 'askTextHere', 'askPrint', 'bridgeText', 'bridgeTextReach', 'placeholder', 'examples', 'examplesLabel', 'continueChat', 'aboutTitle']) {
    assert.equal(LANDING[gone], undefined, gone)
  }
  // No small label above a headline, on either page, in the data or the pages.
  for (const copy of [LANDING, BROKERS, heroCopy(true), heroCopy(false)]) assert.ok(!Object.keys(copy).some(k => /eyebrow/i.test(k)))
  for (const file of ['src/pages/Landing.jsx', 'src/pages/ForBrokers.jsx', 'scripts/prerender-static.mjs', 'src/styles/landing.css']) {
    assert.ok(!/eyebrow/i.test(read(file)), `a small label above a headline in ${file}`)
  }
})

test('the cut: no "How Cuna helps" steps, no example searches and no chat box on the front page', () => {
  const jsx = read('src/pages/Landing.jsx')
  const data = read('src/lib/landingContent.js')
  const script = read('scripts/prerender-static.mjs')
  const css = read('src/styles/landing.css')
  for (const [name, src] of [['Landing.jsx', jsx], ['landingContent.js', data], ['prerender-static.mjs', script], ['landing.css', css]]) {
    assert.doesNotMatch(src, /landingSteps|LANDING\.stepsTitle|lp-steps?\b|lp-step-|How Cuna helps/, `the steps are still in ${name}`)
    assert.doesNotMatch(src, /LANDING\.examples|lp-examples?\b|lp-composer|lp-print|lp-continue|lp-ask\b|lp-ask-/, `the chat box is still in ${name}`)
  }
  assert.equal(LANDING.stepsTitle, undefined)
  // The page no longer holds a message box, a sheet or any icon.
  assert.doesNotMatch(jsx, /<textarea|<form|<Sheet|lucide-react|chat\.messages/)
  // Top to bottom: the hero with the search bar, the homes, one row of neighborhoods, the two lines, the footer.
  // (Changed on purpose: the two lines now sit at the foot of the neighborhoods box, so they are no longer a block of their own.)
  inOrder(jsx, ['<section className={\'lp-hero\'', '<SearchBar hoods={allHoods} />', '<FeaturedHomes ', 'aria-labelledby="lp-hoods"', '<ul className="lp-hoods">', '<div className="lp-lines">', '</section>', '<SiteFooter />'])
  assert.ok(!jsx.includes('lp-section lp-lines'), 'the two lines are a third block again')
  assert.equal((jsx.slice(jsx.indexOf('<main>'), jsx.indexOf('</main>')).match(/<section/g) || []).length, 2, 'the hero and the neighborhoods (the homes are their own component; the two lines are inside the neighborhoods section)')
  // The static page has the same parts in the same order, and nothing else.
  const html = landingBody([{ slug: 'astoria', name: 'Astoria', borough: 'Queens' }], true, landingPhotos([]), [])
  inOrder(text(html), [LANDING.headline, LANDING.sub, LANDING.searchCta, LANDING.searchNote, LANDING.featuredTitle, LANDING.featuredLead, LANDING.hoodsTitle, LANDING.hoodsAll, 'Astoria', LANDING.askLine, LANDING.askCta, LANDING.brokersLine, LANDING.brokersCta, FOOTER_COPYRIGHT])
  assert.equal((html.match(/<h2/g) || []).length, 2, 'two headings under the headline: the homes and the neighborhoods')
  assert.equal(landingBody.length <= 4, true, 'the static page no longer takes the messaging switch')
})

test('one row of neighborhoods: six names at most, a row that scrolls and never wraps', () => {
  assert.equal(GRID_MAX, 6)
  const css = read('src/styles/landing.css').replace(/\/\*[\s\S]*?\*\//g, '')
  const row = css.match(/\.lp-hoods \{([^}]*)\}/)[1]
  assert.match(row, /display: flex/)
  assert.match(row, /flex-wrap: nowrap/)
  assert.match(row, /overflow-x: auto/)
  assert.doesNotMatch(css, /\.lp-hoods[^{]*\{[^}]*grid-template-columns/)
  const jsx = read('src/pages/Landing.jsx')
  assert.ok(jsx.includes('const hoods = useMemo(() => pickGrid(allHoods), [allHoods])'))
  assert.equal(pickGrid([]).length, 0)
  // "All neighborhoods" is beside the heading, outside the row that scrolls, so it is never cut off.
  const head = jsx.slice(jsx.indexOf('<div className="lp-hoods-head">'), jsx.indexOf('<ul className="lp-hoods">'))
  assert.ok(head.includes('<Link to="/neighborhoods" className="lp-link">{LANDING.hoodsAll}</Link>'))
  const list = jsx.slice(jsx.indexOf('<ul className="lp-hoods">'), jsx.indexOf('</ul>', jsx.indexOf('<ul className="lp-hoods">')))
  assert.doesNotMatch(list, /hoodsAll|to="\/neighborhoods"/)
  // With a mouse there is no scrollbar to drag: from 860px the names may wrap.
  assert.match(css, /@media \(min-width: 860px\) \{ \.lp-hoods \{ flex-wrap: wrap;[^}]*overflow-x: visible; \} \}/)
  const stat = landingBody([{ slug: 'astoria', name: 'Astoria', borough: 'Queens' }], true, landingPhotos([]), [])
  assert.ok(stat.indexOf('>' + LANDING.hoodsAll + '</a>') < stat.indexOf('/neighborhoods/astoria'))
  // No second sentence under the heading: the names are the section.
  assert.equal(LANDING.hoodsText, undefined)
  assert.equal(LANDING.hoodsTitle, 'Explore by neighborhood')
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
  const first = strings([heroCopy(true), landingMeta(true), brokersMeta(true), brokersSub(true), LANDING.searchNote, LANDING.featuredTitle, LANDING.featuredLead, LANDING.featuredAll, LANDING.featuredSales, LANDING.hoodsTitle, LANDING.hoodsAll])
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
  assert.ok(/useLayoutEffect\(\(\) => \{\n\s+if \(firstPage\.current\) \{ firstPage\.current = false; return \}\n\s+document\.title = landingMeta\(CHAT_ENABLED\)\.title\n\s+\}, \[pathname\]\)/.test(appShell))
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
  assert.equal(CONTACT_EMAIL, 'team@hellocuna.com')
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
  for (const html of [landingBody([], true, landingPhotos([]), []), brokersBody([])]) {
    const foot = html.slice(html.indexOf('<footer'))
    inOrder(foot, ['href="/help"', 'href="/terms"', 'href="/privacy"', 'href="mailto:team@hellocuna.com"', 'href="/for-brokers"', 'href="/market"', 'href="/neighborhoods"'])
    assert.equal((foot.match(/<a /g) || []).length, 7)
  }
  // The other public pages (Help, neighborhoods, market, legal, agent, building) end on the same links.
  const pub = read('src/components/public/PublicPage.jsx')
  inOrder(pub, ['<nav className="pp-foot"', 'FOOTER_LINKS.filter(', "<a href={'mailto:' + CONTACT_EMAIL}>{FOOTER_CONTACT}</a>", 'FOOTER_MORE_LINKS.filter('])
  assert.doesNotMatch(pub, /const FOOT = \[/)
  // Market left the top bar for the footer.
  assert.doesNotMatch(read('src/lib/nav.js'), /pick\('browse', 'neighborhoods', 'market'\)/)
})

test('the agents and owners line: one line, one link to /for-brokers, with the agent pitch and no other word about money', () => {
  const line = LANDING.brokersLine + ' ' + LANDING.brokersCta
  // The pitch is stated positively ("free of charge"); no competitor, no price, nothing else about money.
  assert.equal(LANDING.brokersCta, 'Post your Cunas free of charge')
  assert.doesNotMatch(line.replace('free of charge', ''), /\bfree\b|no cost|\bcharges?\b|\$|\d/i)
  // A renter has an Inbox tab: this line must not read as addressed to them.
  assert.match(LANDING.brokersLine, /^Agent or owner/)
  assert.doesNotMatch(line, /inbox/i)
  const jsx = read('src/pages/Landing.jsx')
  assert.ok(jsx.includes('<p className="lp-line">{LANDING.brokersLine} <Link className="lp-link" to={ROUTES.forBrokers}>{LANDING.brokersCta}</Link></p>'))
  // No heading, sentence and button of its own any more.
  assert.doesNotMatch(jsx, /lp-agents|lp-h2-quiet|brokersHeadline|brokersText/)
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
  const none = landingBody([], true, landingPhotos([]))
  assert.ok(!/<img\b|<figure\b|placeholder/i.test(none))
  const some = landingBody([], true, picked)
  assert.equal((some.match(/<img\b/g) || []).length, 4)
  assert.ok(some.includes('alt="A living room with a wall of windows"'))
  assert.ok(some.includes('A terrace on the top floor'))
  // The page draws them from the same list, and only from it.
  const jsx = read('src/pages/Landing.jsx')
  assert.ok(jsx.includes('const PHOTOS = landingPhotos()'))
  assert.ok(jsx.includes('{PHOTOS.hero && <img') && jsx.includes('PHOTOS.bands.map('))
  // One wide photo under the featured homes, the others under the neighborhoods.
  // (Changed on purpose: the two lines are inside the neighborhoods box now, so the other photos follow them.)
  inOrder(jsx.slice(jsx.indexOf('<main>')), ['<FeaturedHomes ', '{bands[0]}', 'LANDING.hoodsAll', 'lp-lines', '{bands.slice(1)}'])
  inOrder(some, ['<h1', '<figure', LANDING.hoodsTitle, LANDING.brokersLine, '<figure', '<figure'])
  // The page as it ships: one picture, the hero's, and no wide photo.
  const shipped = landingBody([], true)
  assert.equal((shipped.match(/<img\b/g) || []).length, LANDING_PHOTOS.length ? 1 : 0)
  assert.ok(!/<figure\b|placeholder/i.test(shipped))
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

test('the featured section: a heading always, then homes, one honest line, or one plain line and the way into Browse', () => {
  const jsx = read('src/pages/Landing.jsx')
  const start = jsx.indexOf('function FeaturedHomes('), emptyAt = jsx.indexOf('function FeaturedEmpty(')
  assert.ok(start > 0 && emptyAt > start)
  const fn = jsx.slice(start, emptyAt), empty = jsx.slice(emptyAt)
  // Three answers from fetchFeatured, plus "still reading".
  assert.ok(fn.includes('useState(undefined)'), 'it starts as "still reading", not as "no homes"')
  assert.ok(fn.includes('const reading = rows === undefined'))
  assert.ok(fn.includes('const none = Array.isArray(rows) && rows.length === 0'))
  assert.ok(fn.includes('const some = Array.isArray(rows) && rows.length > 0'))
  assert.ok(fn.includes("aria-busy={reading ? 'true' : undefined}"))
  // The heading is there in every state. While reading, and when the read
  // cannot say what Cuna has, one plain line and the way into Browse follow
  // it: the same thing the pre-rendered page shows, so nothing moves when
  // the app takes over. That line is never the one that says Cuna is new.
  assert.equal(LANDING.featuredTitle, 'On Cuna now')
  assert.equal(LANDING.featuredLead, "See what's on Cuna today.")
  inOrder(fn, ['{LANDING.featuredTitle}', '{some && <HomesGrid listings={rows}', '{none && <FeaturedEmpty onOtherSites={onOtherSites} />}', '{!some && !none && <p className="lp-lead">{LANDING.featuredLead}</p>}', '{!none && (', 'LANDING.featuredAll', 'LANDING.featuredSales'])
  assert.ok(!fn.includes('LANDING.featuredEmpty'), 'only FeaturedEmpty says Cuna is new, and only for "none"')
  assert.equal((jsx.match(/<FeaturedEmpty\b/g) || []).length, 1)
  assert.equal((jsx.match(/LANDING\.featuredEmpty/g) || []).length, 1)
  assert.ok(!/Skeleton|Bone|EmptyState|placeholder|coming soon/i.test(fn))
  // Homes: the shared card, through HomesGrid. No second card is written here.
  assert.ok(/import HomesGrid from '..\/components\/public\/HomesGrid'/.test(jsx))
  assert.ok(!/ls-card|<article\b/.test(jsx))
  assert.equal((jsx.match(/<HomesGrid\b/g) || []).length, 1)
  // The way into Browse: for rent as the button, for sale as a link, through the search bar's own address.
  assert.equal(LANDING.featuredAll, 'See all Cunas for rent')
  assert.equal(LANDING.featuredSales, 'Cunas for sale')
  assert.ok(fn.includes("<Link className=\"btn-secondary\" to={searchHref({ type: 'rent' })}>{LANDING.featuredAll}</Link>"))
  assert.ok(fn.includes("<Link className=\"lp-link\" to={searchHref({ type: 'sale' })}>{LANDING.featuredSales}</Link>"))
  assert.equal(searchHref({ type: 'rent' }), '/feed?type=rent')
  assert.equal(searchHref({ type: 'sale' }), '/feed?type=sale')
  assert.equal(LANDING.featuredMore, undefined, 'the old "More homes by neighborhood" link is gone')
  // No homes at all: one line and two outlined buttons. Nothing that looks
  // like a home, no picture, no number, and never the "see all" buttons
  // (there is nothing to see).
  assert.ok(empty.includes('{LANDING.featuredEmpty}'))
  assert.equal(LANDING.alertCta, 'Get an alert when Cunas are posted')
  assert.equal(LANDING.postCta, 'Post your Cuna')
  assert.ok(empty.includes("<Link className=\"btn-secondary\" to={signUpDoor('/feed')}>{LANDING.alertCta}</Link>"))
  assert.ok(empty.includes('<Link className="btn-secondary" to={ROUTES.registerPro}>{LANDING.postCta}</Link>'))
  assert.equal(signUpDoor('/feed'), '/register?next=%2Ffeed')
  assert.equal(ROUTES.registerPro, '/register/pro')
  assert.ok(!/HomesGrid|ListingCard|<img\b|Skeleton|Bone|EmptyState|btn-primary|placeholder|featuredAll|featuredSales|\d/.test(empty), 'the empty state is words and two outlined buttons only')
  for (const s of [LANDING.featuredEmpty, LANDING.alertCta, LANDING.postCta]) assert.ok(!/\d/.test(s), `a number in: ${s}`)
  // The static page carries the same first look: the heading, the plain
  // line and the two links, as fixed words and real links. Live data never
  // goes into it: no home, no picture, no number, and never the line that
  // says Cuna is new or its two buttons (the build cannot know that).
  for (const on of [true, false]) {
    const stat = landingBody([], on)
    const at = stat.indexOf(LANDING.featuredTitle), end = stat.indexOf(LANDING.hoodsTitle)
    assert.ok(at > stat.indexOf('</form>') && end > at, 'the section sits between the search bar and the neighborhoods')
    const section = stat.slice(stat.lastIndexOf('<div', at), end)
    assert.equal(text(section).trim().replace(/\s+/g, ' '), [LANDING.featuredTitle, LANDING.featuredLead, LANDING.featuredAll, LANDING.featuredSales].join(' '))
    assert.deepEqual([...section.matchAll(/href="([^"]+)"/g)].map(m => m[1]), ['/feed?type=rent', '/feed?type=sale'])
    assert.ok(!/<img\b|<figure\b|<article\b|ls-card|\d+ (homes?|Cunas?)\b/.test(section))
    for (const s of [LANDING.featuredEmpty, LANDING.alertCta]) assert.ok(!stat.includes(s), `"${s}" is in the static page`)
    assert.ok(!section.includes('/register'), 'a sign-up button in the static featured section')
    assert.equal((stat.match(new RegExp(LANDING.featuredTitle, 'g')) || []).length, 1)
  }
  // The build script reads no listing: nothing here comes from the listings table.
  const script = read('scripts/prerender-static.mjs')
  assert.ok(!/fetchFeatured|featured\.js|from\('listings'\)|search_listings/.test(script))
})

// ---------------------------------------------------------------- the static pages
test('the static landing page: one h1 and the same words in the same order as the React page', () => {
  const hoods = [{ slug: 'astoria', name: 'Astoria', borough: 'Queens' }]
  const html = landingBody(hoods, true)
  assert.equal((html.match(/<h1\b/g) || []).length, 1)
  assert.equal((html.match(/href="\/ask"/g) || []).length, 1)
  assert.ok(!/[—–]/.test(html))
  const order = [
    LANDING.headline, LANDING.sub,
    LANDING.hoodLabel, LANDING.hoodAny, LANDING.priceLabel, LANDING.priceAny, LANDING.bedroomsLabel, LANDING.searchCta, LANDING.searchNote,
    LANDING.featuredTitle, LANDING.featuredLead, LANDING.featuredAll, LANDING.featuredSales,
    LANDING.hoodsTitle, LANDING.hoodsAll, 'Astoria',
    LANDING.askLine, LANDING.askCta,
    LANDING.brokersLine, LANDING.brokersCta,
    FOOTER_COPYRIGHT, 'Help', 'Terms', 'Privacy', 'Contact', 'For agents and owners', 'Market', 'Neighborhoods',
  ]
  inOrder(text(html), order)
  // The React page reads the same data in the same order.
  const jsx = read('src/pages/Landing.jsx')
  inOrder(jsx.slice(jsx.indexOf('<main>')), [
    '{hero.headline}', '{hero.sub}', '<SearchBar hoods={allHoods} />', '{LANDING.searchNote}',
    '<FeaturedHomes ', 'LANDING.hoodsTitle', 'LANDING.hoodsAll', 'hoods.map(',
    '{chatOn && <p className="lp-line">{LANDING.askLine} <Link className="lp-link" to={ROUTES.ask}>{LANDING.askCta}</Link></p>}',
    'LANDING.brokersLine', 'LANDING.brokersCta', '<SiteFooter />',
  ])
  // Headings go h1, then h2, then h3: never a jump of two.
  const levels = [...html.matchAll(/<h([1-6])\b/g)].map(m => Number(m[1]))
  for (let i = 1; i < levels.length; i++) assert.ok(levels[i] - levels[i - 1] <= 1, 'a heading level is skipped')
  // No "How it works", no "Why Cuna", no small capital label.
  assert.ok(!/How it works|Why Cuna/.test(html))
  assert.ok(!/text-transform|letter-spacing/.test(html))
  // Ask Cuna is one line lower down, not the first thing: nothing above the neighborhoods names it.
  assert.ok(!/Ask Cuna|\bAI\b/.test(text(html).slice(0, text(html).indexOf(LANDING.hoodsTitle))))
  // The one solid button on the whole page is Search; Ask Cuna and the agents' door are text links.
  assert.equal((html.match(/background:#9F4527/g) || []).length, 1)

  const off = landingBody(hoods, false)
  assert.equal((off.match(/<h1\b/g) || []).length, 1)
  inOrder(text(off), [LANDING.headline, LANDING.sub, LANDING.searchCta, LANDING.searchNote, LANDING.featuredTitle, LANDING.featuredAll, LANDING.hoodsTitle, LANDING.brokersLine])
  assert.ok(!off.includes('href="/ask"'))
  assert.ok(!off.includes(LANDING.askLine))
  // No small print about AI on the front page any more: the one line only opens the chat, which carries its own.
  assert.doesNotMatch(text(html), /Cuna is an AI/)
  assert.ok(!/\bAI\b|Ask Cuna/.test(text(off)), 'a chat claim on the chat-off page')
  // The hero is the same with the chat on or off.
  const upToRules = (h) => h.slice(0, h.indexOf(LANDING.hoodsTitle))
  assert.equal(upToRules(off), upToRules(html))
})

test('the static search bar is a real form that opens /feed with the four agreed names', () => {
  const all = [
    { slug: 'astoria', name: 'Astoria', borough: 'Queens' }, { slug: 'tribeca', name: 'Tribeca', borough: 'Manhattan' },
    { slug: 'park-slope', name: 'Park Slope', borough: 'Brooklyn' }, { slug: 'soho', name: 'SoHo <b>', borough: 'Manhattan' },
  ]
  const html = landingBody([], true, landingPhotos([]), all)
  assert.equal((html.match(/<form\b/g) || []).length, 1)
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
  // The script hands the page every neighborhood for the picker and the chosen few for the grid.
  const script = read('scripts/prerender-static.mjs')
  assert.ok(script.includes('landingBody(hoods, chatOn, landingPhotos(), allHoods)'))
  assert.ok(script.includes('hoods = pickGrid(allHoods)'))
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

test('Ask Cuna on the front page is one line with one link, after the neighborhoods, and only with the chat on', () => {
  const jsx = read('src/pages/Landing.jsx')
  assert.ok(jsx.includes('const chatOn = Boolean(chat?.enabled)'))
  // The floating Ask Cuna button stays off this page: the line is the way in.
  assert.ok(jsx.includes('showInline(); return hideInline'))
  const line = '{chatOn && <p className="lp-line">{LANDING.askLine} <Link className="lp-link" to={ROUTES.ask}>{LANDING.askCta}</Link></p>}'
  assert.equal(jsx.split(line).length, 2, 'exactly one Ask Cuna line, word for word')
  assert.ok(jsx.indexOf(line) > jsx.indexOf('LANDING.hoodsAll'), 'it comes after the neighborhoods')
  // Nothing else on the page names the chat: no box, no examples, no small print, nothing in the hero.
  assert.equal((jsx.match(/LANDING\.ask[A-Z]\w*/g) || []).length, 2)
  assert.equal((jsx.match(/ROUTES\.ask\b/g) || []).length, 2, 'the line, and the tap under an empty "On Cuna now"')
  assert.doesNotMatch(jsx, /ck-composer|CHAT_SMALL_PRINT|CHAT_FULL_PRINT|MAX_INPUT|askCopy|bridgeLine|chat\.send\(v\)/)
  const hero = jsx.slice(jsx.indexOf("<section className={'lp-hero'"), jsx.indexOf('<FeaturedHomes '))
  assert.ok(!/chatOn|webOn|Ask|textarea/.test(hero), 'the chat is in the hero')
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
  // At the end of the row: Save search, then Search.
  inOrder(bar, ['<div className="sb-end lp-search-end">', '<Button variant="text" size="sm" onClick={saveSearch}>Save search</Button>', '<Button type="submit" className="lp-search-go">{LANDING.searchCta}</Button>'])
  // A visitor cannot keep a search yet: one line, then the sign-up page, and back to Browse with this search.
  inOrder(bar, ["toast('Sign up to save searches and get alerts.')", 'navigate(signUpDoor(browsePath(criteria, hoods)))'])
  assert.deepEqual([LANDING.hoodLabel, LANDING.hoodAny, LANDING.priceLabel, LANDING.priceAny, LANDING.bedroomsLabel, LANDING.searchCta], ['Neighborhood', 'Any neighborhood', 'Max price', 'No max', 'Bedrooms', 'Search Cunas'])
  // It reads and writes nothing itself: the page hands it the list it already loaded.
  assert.ok(!/supabase|fetch\(|localStorage|sessionStorage|lucide-react/.test(bar))
  const jsx = read('src/pages/Landing.jsx')
  assert.ok(jsx.includes('listNeighborhoods().then(all => setAllHoods(all || []))'))
  assert.ok(jsx.includes('const hoods = useMemo(() => pickGrid(allHoods), [allHoods])'))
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

test('one solid button on the first screen: Search. The header button is outlined and says "Sign up free"', () => {
  const jsx = read('src/pages/Landing.jsx')
  // The hero holds the headline, the sentence, the search bar and one note. No other button or link.
  const hero = jsx.slice(jsx.indexOf("<section className={'lp-hero'"), jsx.indexOf('<FeaturedHomes '))
  inOrder(hero, ['<h1 id="lp-title" className="lp-h1">{hero.headline}</h1>', '<p className="lp-sub">{hero.sub}</p>', '<SearchBar hoods={allHoods} />', '<p className="lp-note">{LANDING.searchNote}</p>'])
  assert.ok(!/btn-|<Link\b|<Button\b|<button\b/.test(hero), 'a second button or a link in the hero')
  // In the search bar the one solid button is the shared Button at its default; "Save search" beside it is plain text.
  const bar = read('src/components/landing/SearchBar.jsx')
  assert.equal((bar.match(/<Button\b/g) || []).length, 2)
  assert.deepEqual([...bar.matchAll(/variant="([^"]+)"/g)].map(m => m[1]), ['text'])
  assert.equal((bar.match(/<Button type="submit"/g) || []).length, 1)
  assert.ok(!/btn-primary|btn-secondary|<button\b|<Link\b/.test(bar))
  // The shared bar itself has no solid button in its row: Done lives inside a panel.
  assert.ok(!/btn-primary|variant="primary"/.test(read('src/components/search/SearchBar.jsx')))
  assert.ok(/variant = 'primary'/.test(read('src/components/ui/Button.jsx')))
  // Nothing else on the page is solid: the featured buttons and the agents row are outlined.
  assert.ok(!jsx.includes('btn-primary'))
  assert.equal(LANDING.signUp, 'Sign up free')
  assert.ok(jsx.includes('<Link className="btn-secondary ck-top-cta" to={ROUTES.register}>{LANDING.signUp}</Link>'))
  assert.ok(!jsx.includes('Get started'))
  const header = jsx.slice(jsx.indexOf('<PublicHeader>'), jsx.indexOf('</PublicHeader>'))
  assert.ok(!header.includes('btn-primary'))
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

test('the tokens exist, and the hero is a light band with type only', () => {
  const want = {
    '--text-4xl': '48px', '--text-5xl': '64px', '--leading-display': '1.05', '--space-9': '72px', '--space-10': '96px',
    '--radius-2xl': '28px', '--control-h-lg': '52px', '--page-max': '1120px', '--measure': '560px', '--color-scrim': 'rgba(44, 36, 32, 0.55)',
    '--text-md': '16px', '--radius-lg': '16px',
  }
  for (const [name, value] of Object.entries(want)) assert.equal(token(name), value, name)
  assert.equal(token('--color-inverse'), token('--charcoal'))
  assert.equal(token('--color-on-inverse'), token('--white'))
  assert.equal(token('--color-on-inverse-muted'), token('--warm-gray-light'))
  // Light, on the page background, and no minimum height: the homes under
  // it start on the first screen. The dark field has left the hero.
  assert.match(rule('.lp-hero'), /background: var\(--color-bg\)/)
  assert.ok(!/min-height|--color-inverse|--color-on-inverse/.test(rule('.lp-hero')), 'the hero is tall or dark again')
  assert.ok(!/min-height/.test(rule('.lp-hero-in')))
  for (const m of css.matchAll(/([^{}]*\.lp-hero[^{}]*)\{([^}]*)\}/g)) {
    if (m[1].includes('.lp-hero-photo')) continue
    assert.ok(!/min-height|var\(--color-inverse\)|on-inverse/.test(m[2]), `${m[1].trim()} makes the plain hero tall or dark`)
  }
  assert.ok(!/78dvh|64dvh/.test(css))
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
  assert.match(rule('.lp-hood'), /min-height: var\(--control-h\)/)
  // With the owner's photo: a set height, the picture under the scrim, white type.
  assert.match(rule('.lp-hero-photo'), /min-height: min\(56dvh, 520px\)/)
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
  assert.match(rule('.lp-search .seg, .lp-search .pop-btn, .lp-search .sb > .btn-secondary, .lp-search .sb > .btn-text, .lp-search-end .btn-text, .lp-search-go'), /min-height: var\(--control-h\)/)
  // Save search and Search sit together at the end; under 1024px they take a row and Search fills it.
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
  // A phone: the hero and the card are a little tighter, so the homes under them start on the first screen.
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

test('no dark band any more: Ask Cuna and the agents\' door are one plain line each', () => {
  assert.doesNotMatch(css, /--color-inverse\b|--color-on-inverse-muted/, 'nothing in landing.css is dark')
  assert.doesNotMatch(css, /\.lp-ask|\.lp-composer|\.lp-example|\.lp-print|\.lp-step/)
  assert.match(rule('.lp-line'), /font-size: var\(--text-md\)/)
  assert.match(rule('.lp-line'), /color: var\(--color-text-soft\)/)
  assert.match(rule('.lp-lines'), /flex-direction: column/)
  // (Added on purpose: the two lines sit under a hairline at the foot of the neighborhoods box.)
  assert.match(rule('.lp-lines'), /margin-top: var\(--space-5\); padding-top: var\(--space-4\); border-top: 1px solid var\(--color-border\)/)
  // The link in each line is a full tap target.
  assert.match(rule('.lp-link'), /min-height: var\(--control-h\)/)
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

test('homes from other sites show only when someone asks: no line about them on the page, one tap under an empty "On Cuna now"', () => {
  const jsx = read('src/pages/Landing.jsx')
  // Nothing on the page says Cuna looks on other sites, with any switch on.
  assert.doesNotMatch(jsx, /bridgeLine|OUTSIDE_ON|askCopy/)
  for (const s of strings(LANDING)) assert.ok(!/other sites|the web\b/i.test(s), `a promise about other sites: ${s}`)
  for (const on of [true, false]) assert.doesNotMatch(text(landingBody([{ slug: 'astoria', name: 'Astoria', borough: 'Queens' }], on)), /other sites|the web\b/i)
  // An empty "On Cuna now" offers it only with the chat and its web search on, as a tap.
  assert.ok(jsx.includes("import { WEB_SEARCH_ENABLED } from '../lib/ai'"))
  assert.ok(jsx.includes('const webOn = chatOn && WEB_SEARCH_ENABLED'))
  assert.ok(jsx.includes('<FeaturedHomes onOtherSites={webOn ? askOtherSites : null} />'))
  assert.ok(jsx.includes('{onOtherSites && <Button variant="secondary" onClick={onOtherSites}>{OTHER_SITES_EMPTY_LABEL}</Button>}'))
  // A tap while Cuna is still answering says so; it is never silently dropped.
  assert.ok(/if \(chat\.busy\) toast\(OTHER_SITES_BUSY\)\n\s+else chat\.send\(otherSitesAsk\(\{\}\)\)\n\s+navigate\(ROUTES\.ask\)/.test(jsx))
})

// ---------------------------------------------------------------- money for Cuna itself
// People do not want to hear about what Cuna costs. Dollar amounts and fees
// are for listings only; the one wording about Cuna's own price that may
// stay are the plain "Sign up free" button label and the agent pitch ("Post
// your Cunas free of charge", on three agent-facing surfaces only). The legal pages keep their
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
      if (MONEY.test(allowed.replace(/Sign up free/g, ''))) hits.push(`${f}:${i + 1}: ${code.slice(0, 120)}`)
    })
  }
  assert.deepEqual(hits, [])
  // The exception is exact: the front page's agent link, the /for-brokers hero
  // and Help's agent section say "Post your Cunas free of charge", and nowhere else does.
  const said = files.filter(f => !skip.test(f) && read(f).split('\n').some(l => !/^\s*(\/\/|\*|\/\*)/.test(l) && /free of charge/i.test(l)))
  assert.deepEqual(said.sort(), [...PITCH_FILES].sort())
  assert.equal(LANDING.brokersCta, 'Post your Cunas free of charge')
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
  for (const s of [AGENT_PITCH.headline, AGENT_PITCH.text, LANDING.brokersCta]) assert.doesNotMatch(s, /\$|\d|StreetEasy|Zillow|per day|[—–]/i, s)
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
