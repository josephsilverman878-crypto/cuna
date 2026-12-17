import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { LANDING, LANDING_PHOTOS, MAX_BAND_PHOTOS, BROKERS, landingMeta, landingPhotos, brokersMeta, heroCopy, countOn, brokersSub, FOOTER_LINKS, FOOTER_COPYRIGHT, FOOTER_CONTACT, FOOTER_QUESTIONS, CONTACT_EMAIL } from '../src/lib/landingContent.js'
import { pickFeatured, fetchFeatured, FEATURED_MAX, FEATURED_READ, FEATURED_COLUMNS } from '../src/lib/featured.js'
import { WHAT_CUNA_DOES_READY, ROUTES } from '../src/lib/nav.js'
import { landingBody, brokersBody, shellFor } from '../scripts/prerender-static.mjs'
import { scanDescription } from '../src/lib/fairHousing.js'

// The landing page and /for-brokers: the words, the page title, the photo
// slot, the featured homes and the look. No browser, no network. npm run test:landing

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(resolve(ROOT, p), 'utf8')

// Every string a person can read, wherever it sits in the data.
function strings(value, out = []) {
  if (typeof value === 'string') out.push(value)
  else if (Array.isArray(value)) value.forEach(v => strings(v, out))
  else if (value && typeof value === 'object') Object.values(value).forEach(v => strings(v, out))
  return out
}
const COPY = strings([
  LANDING, BROKERS, FOOTER_COPYRIGHT, FOOTER_CONTACT, FOOTER_QUESTIONS, FOOTER_LINKS.map(l => l[1]),
  heroCopy(true), heroCopy(false), countOn(true), countOn(false), brokersSub(true), brokersSub(false),
  LANDING_PHOTOS.map(p => [p.alt, p.caption || '']),
  landingMeta(true), landingMeta(false), brokersMeta(true), brokersMeta(false),
])

test('there is copy to check', () => {
  // Fewer than before on purpose: the example chat, the three steps and the
  // titled "Why Cuna" points are gone.
  assert.ok(COPY.length > 60, `only ${COPY.length} strings found`)
})

test('no em dashes or en dashes anywhere in the copy', () => {
  for (const s of COPY) assert.ok(!/[—–]/.test(s), `dash in: ${s}`)
  for (const file of ['src/pages/Landing.jsx', 'src/pages/ForBrokers.jsx', 'src/components/landing/SiteFooter.jsx', 'src/lib/landingContent.js', 'src/lib/featured.js']) {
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
  for (const s of COPY) {
    assert.ok(!s.includes('!'), `exclamation mark in: ${s}`)
    assert.ok(!/cuna is new|still few|coming soon|no homes yet/i.test(s), `apologises for being new: ${s}`)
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

test('the message: "your AI home-finder" in the tab and the description, and the headline says what Cuna does', () => {
  assert.equal(LANDING.title, 'Cuna | Your AI home-finder for New York City')
  assert.match(LANDING.description, /your AI home-finder/)
  assert.match(BROKERS.sub, /^Cuna is an AI home-finder for New York City\./)
  assert.equal(LANDING.headline, 'Tell Cuna the apartment you want.')
  // The sentence under it names the payoff: rentals first, sales second, reaching the agent, no account.
  assert.equal(LANDING.sub, 'Cuna searches New York rentals and homes for sale, here and on other sites, and helps you reach the agent. No account needed.')
  assert.ok(LANDING.sub.indexOf('rentals') < LANDING.sub.indexOf('for sale'))
  assert.equal(heroCopy(true).headline, LANDING.headline)
  assert.equal(heroCopy(true).sub, LANDING.sub)
  // No small label above a headline, on either page, in the data or the pages.
  for (const copy of [LANDING, BROKERS, heroCopy(true), heroCopy(false)]) assert.ok(!Object.keys(copy).some(k => /eyebrow/i.test(k)))
  for (const file of ['src/pages/Landing.jsx', 'src/pages/ForBrokers.jsx', 'scripts/prerender-static.mjs', 'src/styles/landing.css']) {
    assert.ok(!/eyebrow/i.test(read(file)), `a small label above a headline in ${file}`)
  }
})

test('four example searches: rentals first, higher rents, at most one sale', () => {
  assert.equal(LANDING.examples.length, 4)
  assert.equal(new Set(LANDING.examples).size, 4)
  const sales = LANDING.examples.filter(s => /for sale|to buy/i.test(s))
  assert.ok(sales.length <= 1, 'more than one sale example')
  assert.ok(!/for sale|to buy/i.test(LANDING.examples[0]), 'the first example is a rental')
  // Any dollar figure is an upmarket rent, not a budget one.
  for (const s of LANDING.examples) for (const m of s.matchAll(/\$([\d,]+)/g)) assert.ok(Number(m[1].replace(/,/g, '')) >= 5000, `a low figure in: ${s}`)
  // The buttons have no visible label; the group is named for screen readers.
  assert.equal(LANDING.examplesLabel, 'Example searches')
  assert.ok(read('src/pages/Landing.jsx').includes('role="group" aria-label={LANDING.examplesLabel}'))
})

test('"What you can count on" is four plain lines', () => {
  for (const on of [true, false]) {
    const lines = countOn(on)
    assert.equal(lines.length, 4)
    for (const l of lines) assert.equal(typeof l, 'string')
  }
  assert.deepEqual(countOn(true).slice(1), countOn(false).slice(1), 'only the first line follows the chat switch')
  assert.match(countOn(true).join(' '), /No tenant-paid broker fee on any Cuna listing/)
})

test('titles and descriptions are a sensible length', () => {
  assert.deepEqual(landingMeta(true), { title: LANDING.title, description: LANDING.description })
  assert.deepEqual(brokersMeta(true), { title: BROKERS.title, description: BROKERS.description })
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

test('with Ask Cuna off, nothing claims a chat, an AI or a web search', () => {
  const off = strings([heroCopy(false), countOn(false), brokersSub(false), landingMeta(false), brokersMeta(false)])
  for (const s of off) assert.ok(!/\bAI\b|Ask Cuna|Tell Cuna|the web\b|web result|\bresult\b/i.test(s), `chat-only claim with the chat off: ${s}`)
  assert.equal(heroCopy(false).headline, 'Find your home in New York City')
  assert.ok(heroCopy(false).primaryCta && heroCopy(false).secondaryCta)
})

test('with Ask Cuna off, the tab title and the description change too, everywhere they are set', () => {
  assert.notEqual(landingMeta(false).title, LANDING.title)
  assert.match(landingMeta(false).title, /^Cuna \| /)
  assert.notEqual(brokersMeta(false).description, BROKERS.description)
  // The pages set the tab title from the switch, not from the fixed words.
  assert.ok(read('src/pages/Landing.jsx').includes('document.title = landingMeta(chatOn).title'))
  assert.ok(read('src/pages/ForBrokers.jsx').includes('document.title = brokersMeta(CHAT_ENABLED).title'))
  // So does the static HTML, and the app shell every other page starts from.
  const script = read('scripts/prerender-static.mjs')
  assert.ok(script.includes("head(landingMeta(chatOn), '/')"))
  assert.ok(script.includes("head(brokersMeta(chatOn), '/for-brokers')"))
  const shell = read('index.html')
  assert.equal(shellFor(shell, true), shell)
  const off = shellFor(shell, false)
  assert.ok(off.includes(`<title>${landingMeta(false).title}</title>`))
  assert.ok(!/\bAI\b/.test(off.match(/<title>[^<]*<\/title>/)[0]))
  assert.equal(shellFor(off, false), off, 'running the script twice changes nothing more')
  assert.ok(off.includes('<div id="root"></div>'))
})

test('on /for-brokers the button and the section below it do not share a name', () => {
  assert.notEqual(BROKERS.ctaHelp, BROKERS.stepsTitle)
})

test('nothing on these pages promises messaging, which has its own switch', () => {
  // The three steps that followed the messaging switch are gone. What is
  // left never talks about messaging an agent, so it is true either way.
  const rest = strings([LANDING, heroCopy(true), heroCopy(false), countOn(true), countOn(false), BROKERS])
  for (const s of rest) assert.ok(!/\bmessage (the|an|agents?)\b/i.test(s), `messaging claim: ${s}`)
})

test('the footer has Help, Terms and Privacy, and "What can Cuna do?" once that page exists', () => {
  const paths = FOOTER_LINKS.map(l => l[0])
  for (const p of ['/help', '/terms', '/privacy']) assert.ok(paths.includes(p))
  assert.equal(paths.includes(ROUTES.whatCunaDoes), WHAT_CUNA_DOES_READY)
  assert.equal(ROUTES.whatCunaDoes, '/what-cuna-does')
  // The footer reads the switch. The link no longer sits in the hero: one idea per screen.
  assert.ok(read('src/lib/landingContent.js').includes('WHAT_CUNA_DOES_READY'))
  assert.ok(!read('src/pages/Landing.jsx').includes('whatCunaDoes'))
  // One line above the links says a person answers, with the real address.
  assert.equal(`${FOOTER_QUESTIONS} ${CONTACT_EMAIL}.`, 'Questions? A person reads hello@hellocuna.com.')
  const footer = read('src/components/landing/SiteFooter.jsx')
  assert.ok(footer.includes('{FOOTER_QUESTIONS}') && footer.includes("'mailto:' + CONTACT_EMAIL"))
})

test('the agents and owners row says who it is for and the three things: free, fees shown, leads by email', () => {
  const band = LANDING.brokersHeadline + ' ' + LANDING.brokersText
  assert.match(band, /free|no cost/i)
  assert.match(band, /fee/i)
  assert.match(band, /by email/i)
  // A renter has an Inbox tab: this row must not read as addressed to them.
  assert.match(LANDING.brokersHeadline, /^Agents and owners/)
  assert.doesNotMatch(band, /inbox/i)
  assert.match(read('src/pages/Landing.jsx'), /<h2 id="lp-agents" className="lp-h2-quiet">/)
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

test('featured homes: no rows, an error or a failed read all mean nothing to show', async () => {
  for (const bad of [null, undefined, [], 'nope', { error: 'x' }]) assert.deepEqual(pickFeatured(bad), [])
  const quiet = async (fn) => { const was = console.error; console.error = () => {}; try { return await fn() } finally { console.error = was } }
  const client = (answer) => {
    const calls = []
    const q = { select: c => (calls.push(['select', c]), q), eq: (k, v) => (calls.push(['eq', k, v]), q), order: (k, o) => (calls.push(['order', k, o]), q), limit: n => (calls.push(['limit', n]), typeof answer === 'function' ? answer() : Promise.resolve(answer)) }
    return { calls, from: t => (calls.push(['from', t]), q) }
  }
  const ok = client({ data: [{ id: 'x', price: 9000, status: 'active', listing_type: 'rent', photos: ['https://cdn.example/x.jpg'] }, { id: 'y', price: 19000, status: 'active', listing_type: 'rent', photos: [] }], error: null })
  assert.deepEqual((await fetchFeatured(ok)).map(l => l.id), ['x'])
  // One read of the listings table: active rentals, highest rent first.
  assert.deepEqual(ok.calls, [['from', 'listings'], ['select', FEATURED_COLUMNS], ['eq', 'status', 'active'], ['eq', 'listing_type', 'rent'], ['order', 'price', { ascending: false }], ['limit', FEATURED_READ]])
  assert.deepEqual(await quiet(() => fetchFeatured(client({ data: null, error: { code: '42501' } }))), [])
  assert.deepEqual(await quiet(() => fetchFeatured(client(() => { throw new Error('offline') }))), [])
  assert.deepEqual(await fetchFeatured(client({ data: [], error: null })), [])
})

test('the featured row draws nothing at all without a home: no heading, no skeleton, no stand-in', () => {
  const jsx = read('src/pages/Landing.jsx')
  const start = jsx.indexOf('function FeaturedHomes()')
  assert.ok(start > 0)
  const fn = jsx.slice(start)
  assert.ok(fn.includes('if (rows.length === 0) return null'))
  assert.ok(fn.indexOf('return null') < fn.indexOf('LANDING.featuredTitle'), 'the heading is drawn only after the empty check')
  assert.ok(fn.includes('useState([])'), 'it starts empty, so nothing shows while the read is under way')
  assert.ok(!/Skeleton|Bone|EmptyState|placeholder|coming soon/i.test(fn))
  // The shared card, through HomesGrid. No second card is written here.
  assert.ok(fn.includes('<HomesGrid listings={rows}'))
  assert.ok(/import HomesGrid from '..\/components\/public\/HomesGrid'/.test(jsx))
  assert.ok(!/ls-card|<article\b/.test(jsx))
  assert.equal(LANDING.featuredTitle, 'On Cuna now')
  // Live data: never written into the static page.
  assert.ok(!landingBody([], true).includes(LANDING.featuredTitle))
  assert.ok(!read('scripts/prerender-static.mjs').includes('featured'))
})

// ---------------------------------------------------------------- the static pages
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ')
const inOrder = (haystack, needles) => {
  let from = 0
  for (const n of needles) {
    const at = haystack.indexOf(n, from)
    assert.ok(at >= 0, `"${n}" is missing or out of order`)
    from = at + n.length
  }
}

test('the static landing page: one h1 and the same words in the same order as the React page', () => {
  const hoods = [{ slug: 'astoria', name: 'Astoria', borough: 'Queens' }]
  const html = landingBody(hoods, true)
  assert.equal((html.match(/<h1\b/g) || []).length, 1)
  assert.ok(html.includes('href="/ask"'))
  assert.ok(!/[—–]/.test(html))
  const order = [
    LANDING.headline, LANDING.sub, ...LANDING.examples,
    LANDING.countTitle, ...countOn(true),
    LANDING.hoodsTitle, LANDING.hoodsText, 'Astoria', LANDING.hoodsAll,
    LANDING.brokersHeadline, LANDING.brokersText, LANDING.brokersCta,
    'Questions? A person reads hello@hellocuna.com',
  ]
  inOrder(text(html), order)
  // The React page reads the same data in the same order.
  const jsx = read('src/pages/Landing.jsx')
  inOrder(jsx, ['{hero.headline}', '{hero.sub}', 'LANDING.examples.map(', '<FeaturedHomes />', 'LANDING.countTitle', 'countOn(chatOn).map(', 'LANDING.hoodsTitle', 'LANDING.hoodsText', 'hoods.map(', 'LANDING.hoodsAll', 'LANDING.brokersHeadline', 'LANDING.brokersText', 'LANDING.brokersCta', '<SiteFooter />'])
  // Headings go h1, then h2, then h3: never a jump of two.
  const levels = [...html.matchAll(/<h([1-6])\b/g)].map(m => Number(m[1]))
  for (let i = 1; i < levels.length; i++) assert.ok(levels[i] - levels[i - 1] <= 1, 'a heading level is skipped')
  // No "How it works", no "Why Cuna", no small capital label.
  assert.ok(!/How it works|Why Cuna/.test(html))
  assert.ok(!/text-transform|letter-spacing/.test(html))

  const off = landingBody(hoods, false)
  assert.equal((off.match(/<h1\b/g) || []).length, 1)
  inOrder(text(off), [heroCopy(false).headline, heroCopy(false).sub, heroCopy(false).primaryCta, heroCopy(false).secondaryCta, ...countOn(false)])
  assert.ok(!off.includes('href="/ask"'))
  for (const s of LANDING.examples) assert.ok(!off.includes(s))
  assert.ok(!/\bAI\b/.test(text(off)), 'an AI claim on the chat-off page')
})

test('the static /for-brokers page: one h1 and the new words', () => {
  const html = brokersBody([{ title: 'Neighborhoods', rows: [] }], true)
  assert.equal((html.match(/<h1\b/g) || []).length, 1)
  assert.ok(html.includes('Cuna is an AI home-finder for New York City.'))
  for (const s of BROKERS.steps) assert.ok(html.includes(s.title))
  assert.ok(!/text-transform|letter-spacing/.test(html), 'a small capital label on the static page')
  assert.ok(!brokersBody([], false).includes('AI home-finder'))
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

test('the landing composer still sends through the shared chat and opens /ask', () => {
  const jsx = read('src/pages/Landing.jsx')
  assert.ok(jsx.includes('chat.send(v)'))
  assert.ok(jsx.includes("navigate('/ask')"))
  assert.ok(jsx.includes('const chatOn = Boolean(chat?.enabled)'))
})

test('the small print under the box is the chat\'s own one line, with the full wording behind "More"', () => {
  const jsx = read('src/pages/Landing.jsx')
  assert.ok(/import \{ CHAT_SMALL_PRINT, CHAT_FULL_PRINT, MAX_INPUT \} from '..\/lib\/chat'/.test(jsx), 'imported, not retyped')
  assert.equal((jsx.match(/\{CHAT_SMALL_PRINT\}/g) || []).length, 1, 'shown once')
  assert.ok(jsx.includes('CHAT_FULL_PRINT.map(line => <p key={line}>{line}</p>)'))
  assert.ok(jsx.includes('<Sheet') && jsx.includes('title={LANDING.aboutTitle}'))
  assert.ok(!/CHAT_DISCLAIMER|CHAT_LABEL|ck-legal/.test(jsx), 'the two stacked lines are gone')
  // The wording itself has not moved.
  assert.ok(read('src/lib/chat.js').includes("export const CHAT_SMALL_PRINT = 'Cuna is an AI and can be wrong. It recommends homes from Cuna and the web.'"))
})

test('one solid button on the first screen: the header button is outlined and says "Sign up free"', () => {
  const jsx = read('src/pages/Landing.jsx')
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

test('the look: no uppercase, no letter-spacing, no icon tiles, no numbered circles, no dark box or white band', () => {
  assert.ok(!/text-transform|letter-spacing/.test(css))
  for (const gone of ['.lp-eyebrow', '.lp-icon', '.lp-num', '.lp-tile', '.lp-band ', '.lp-brokers', '.lp-honest', '.lp-starter', '.lp-why']) {
    assert.ok(!css.includes(gone), `${gone} is still styled`)
  }
  for (const file of ['src/pages/Landing.jsx', 'src/pages/ForBrokers.jsx']) {
    const jsx = read(file)
    assert.ok(!/lp-eyebrow|lp-icon|lp-num|lp-tile|lp-band"|lp-brokers"/.test(jsx), `an old block in ${file}`)
    // No icon grid: the only icon left is the arrow on the send button.
    const icons = jsx.match(/import \{([^}]*)\} from 'lucide-react'/)
    assert.deepEqual(icons ? icons[1].split(',').map(s => s.trim()) : [], file.endsWith('Landing.jsx') ? ['ArrowUp'] : [], file)
    assert.ok(!/Sparkles?\b/.test(jsx))
  }
  // Sections are separated by space: no rule between them.
  assert.ok(!/\.lp-section[^{]*\{[^}]*border/.test(css))
  assert.ok(!/\.lp-footer[^{]*\{[^}]*border-top/.test(css))
})

test('the new tokens exist, and the hero is drawn with them', () => {
  const want = {
    '--text-4xl': '48px', '--text-5xl': '64px', '--leading-display': '1.05', '--space-9': '72px', '--space-10': '96px',
    '--radius-2xl': '28px', '--control-h-lg': '52px', '--page-max': '1120px', '--measure': '560px', '--color-scrim': 'rgba(44, 36, 32, 0.55)',
  }
  for (const [name, value] of Object.entries(want)) assert.equal(token(name), value, name)
  assert.equal(token('--color-inverse'), token('--charcoal'))
  assert.equal(token('--color-on-inverse'), token('--white'))
  assert.equal(token('--color-on-inverse-muted'), token('--warm-gray-light'))
  const rule = (sel) => { const m = css.match(new RegExp(sel.replace(/[.\s]/g, c => (c === '.' ? '\\.' : '\\s+')) + '\\s*\\{([^}]*)\\}')); assert.ok(m, sel); return m[1] }
  assert.match(rule('.lp-hero'), /background: var\(--color-inverse\)/)
  assert.match(rule('.lp-hero'), /color: var\(--color-on-inverse\)/)
  assert.match(rule('.lp-hero'), /min-height: min\(78dvh, 720px\)/)
  // On a phone the field is shorter and shows two examples, so the first home peeks onto the first screen.
  assert.match(css, /@media \(max-width: 859px\) \{[^@]*\.lp-hero \{ min-height: min\(64dvh, 720px\); \}/)
  assert.match(css, /@media \(max-width: 560px\) \{[^@]*\.lp-example:nth-child\(n\+3\) \{ display: none; \}/)
  // No photo: a centred column, so no empty half reads as a missing picture.
  assert.equal(token('--page-narrow'), '760px')
  assert.ok(css.includes('.lp-hero:not(.lp-hero-photo) .lp-hero-in { max-width: var(--page-narrow); }'))
  assert.match(rule('.lp-h1'), /clamp\(var\(--text-3xl\), 6vw, var\(--text-5xl\)\)/)
  assert.match(rule('.lp-h1'), /line-height: var\(--leading-display\)/)
  assert.match(rule('.lp-h2'), /clamp\(var\(--text-2xl\), 3\.6vw, var\(--text-3xl\)\)/)
  assert.match(rule('.lp-sub'), /font-size: var\(--text-lg\)/)
  // The box and its send button are the large size; the examples are full tap targets.
  assert.match(rule('.lp-composer .ck-send'), /width: var\(--control-h-lg\); height: var\(--control-h-lg\)/)
  assert.match(rule('.lp-example'), /min-height: var\(--control-h\)/)
  assert.match(rule('.lp-hood'), /min-height: var\(--control-h\)/)
  // A photo sits under the scrim, so the type keeps its contrast.
  assert.match(rule('.lp-hero-photo::before'), /background: var\(--color-scrim\)/)
})

function luminance(hex) {
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

test('type on the dark field can be read: white and the muted grey on charcoal', () => {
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
  assert.ok(css.includes('.lp-hero-photo .lp-sub, .lp-hero-photo .lp-print { color: var(--color-on-inverse); }'))
})
