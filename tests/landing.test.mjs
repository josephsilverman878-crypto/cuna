import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { LANDING, LANDING_PHOTOS, MAX_BAND_PHOTOS, BROKERS, landingMeta, landingPhotos, brokersMeta, heroCopy, landingSteps, brokersSub, FOOTER_LINKS, FOOTER_COPYRIGHT, FOOTER_CONTACT, FOOTER_QUESTIONS, CONTACT_EMAIL, PRICE_CHOICES, priceChoices, priceChoiceLabel, BOROUGH_ORDER, hoodGroups, searchHref, askCopy, bridgeLine } from '../src/lib/landingContent.js'
import { pickFeatured, fetchFeatured, FEATURED_MAX, FEATURED_READ, FEATURED_COLUMNS } from '../src/lib/featured.js'
import { WHAT_CUNA_DOES_READY, ROUTES } from '../src/lib/nav.js'
import { BEDS_OPTIONS } from '../src/lib/searchFilters.js'
import { LISTING_TYPES } from '../src/lib/listingTypes.js'
import { signUpDoor } from '../src/lib/keepPlace.js'
import { landingBody, brokersBody, shellFor } from '../scripts/prerender-static.mjs'
import { scanDescription } from '../src/lib/fairHousing.js'

// The landing page and /for-brokers: the words, the page title, the photo
// slot, the search bar, the featured homes and the look. No browser, no network. npm run test:landing

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(resolve(ROOT, p), 'utf8')

const text = (html) => html.replace(/<style>[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ')
// The hero, less its one chat-only line: the quiet line under the search bar
// that says Cuna can also look on other sites. It is the only thing in the
// hero that depends on the chat, and the test below checks it exactly.
const BRIDGE_LINE = '{webOn && <p className="lp-note">{bridgeLine(OUTSIDE_ON)} <Link className="lp-link" to={ROUTES.ask}>{LANDING.askCta}</Link></p>}'
const withoutBridge = (hero) => {
  assert.equal(hero.split(BRIDGE_LINE).length, 2, 'the hero has exactly one bridge line, word for word')
  return hero.replace(BRIDGE_LINE, '')
}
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
  LANDING, BROKERS, FOOTER_COPYRIGHT, FOOTER_CONTACT, FOOTER_QUESTIONS, FOOTER_LINKS.map(l => l[1]),
  heroCopy(true), heroCopy(false), brokersSub(true), brokersSub(false),
  [true, false].map(on => landingSteps({ messagingOn: on }).map(st => [st.title, st.text, st.cta])),
  LANDING_PHOTOS.map(p => [p.alt, p.caption || '']),
  landingMeta(true), landingMeta(false), brokersMeta(true), brokersMeta(false),
  // The search bar's choices, as a person reads them.
  BOROUGH_ORDER, PRICE_CHOICES.rent.map(priceChoiceLabel), PRICE_CHOICES.sale.map(priceChoiceLabel),
  BEDS_OPTIONS.map(o => o.label), LISTING_TYPES.map(t => t.label),
])

test('there is copy to check', () => {
  // Fewer than before on purpose: the example chat, the three steps and the
  // titled "Why Cuna" points are gone.
  assert.ok(COPY.length > 60, `only ${COPY.length} strings found`)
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
  assert.equal(LANDING.featuredEmpty, 'Cuna is new. The first homes are being posted now.')
  assert.equal(COPY.filter(s => /cuna is new/i.test(s)).length, 1, 'only the empty featured line says Cuna is new')
  for (const s of COPY) {
    assert.ok(!s.includes('!'), `exclamation mark in: ${s}`)
    if (s !== LANDING.featuredEmpty) assert.ok(!/cuna is new/i.test(s), `apologises for being new: ${s}`)
    assert.ok(!/still few|coming soon|no homes yet/i.test(s), `apologises for being new: ${s}`)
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

test('the message: no broker to hire. The tab, the description and the headline say "find your home", and none of them leads with AI', () => {
  assert.equal(LANDING.title, 'Cuna | Find your home in New York City')
  assert.equal(LANDING.description, 'Browse New York City rentals and homes for sale from screened agents and owners, read up on any neighborhood, and get an alert when a new match is posted.')
  assert.equal(LANDING.headline, 'Find your home. No broker to hire.')
  assert.equal(LANDING.sub, 'Search New York City rentals and homes for sale, reach the agent, request a tour and keep track of it all in one place.')
  assert.equal(LANDING.searchNote, 'No account needed to look around.')
  // Rentals first, sales second.
  assert.ok(LANDING.sub.indexOf('rentals') < LANDING.sub.indexOf('for sale'))
  assert.ok(LANDING.description.indexOf('rentals') < LANDING.description.indexOf('for sale'))
  assert.deepEqual(heroCopy(true), { headline: LANDING.headline, sub: LANDING.sub })
  // The hero is the search bar: no pair of buttons under the headline any more.
  assert.deepEqual(Object.keys(heroCopy(true)), ['headline', 'sub'])
  assert.equal(BROKERS.description, 'List New York City rentals and sales on Cuna. Leads reach you by email, and you can see what people are searching for.')
  assert.equal(BROKERS.sub, 'Cuna is a home search for New York City. Renters and buyers look for what they want. When your listing fits, they find it and you get the lead.')
  // "AI home-finder" is gone from the words, the page, its search bar, the styles and the static page.
  for (const file of ['src/lib/landingContent.js', 'src/pages/Landing.jsx', 'src/pages/ForBrokers.jsx', 'src/components/landing/SearchBar.jsx', 'src/styles/landing.css', 'scripts/prerender-static.mjs']) {
    assert.ok(!/AI home-finder/i.test(read(file)), `"AI home-finder" in ${file}`)
  }
  for (const s of COPY) assert.ok(!/home-finder/i.test(s), `the old line in: ${s}`)
  // Ask Cuna is a helper lower down: its own heading and the sentence that used to be the hero's.
  assert.equal(LANDING.askTitle, 'Not sure where to start? Ask Cuna.')
  // Two versions: "reach the agent" only while messaging agents on other
  // sites is on (askCopy(OUTSIDE_ON)). The neutral one is the default and the
  // one the static page writes.
  assert.equal(LANDING.askText, 'Cuna searches New York rentals and homes for sale, here and on other sites, and links you to each one. No account needed.')
  assert.equal(LANDING.askTextReach, 'Cuna searches New York rentals and homes for sale, here and on other sites, and helps you reach the agent. No account needed.')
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

test('"How Cuna helps": four big steps, each with an icon and a link to where it happens', () => {
  const on = landingSteps({ messagingOn: true }), off = landingSteps({ messagingOn: false })
  assert.deepEqual(landingSteps(), off, 'messaging is off unless the page says it is on')
  for (const steps of [on, off]) {
    assert.deepEqual(steps.map(st => st.key), ['find', 'message', 'tour', 'track'])
    for (const st of steps) for (const k of ['icon', 'title', 'text', 'to', 'cta']) assert.ok(typeof st[k] === 'string' && st[k].trim(), `${st.key}.${k}`)
    assert.equal(steps[0].title, 'Find a home')
    assert.equal(steps[2].title, 'Request a tour')
    assert.equal(steps[3].title, 'Keep track')
    assert.equal(steps[0].to, searchHref({ type: 'rent' }))
    // Signed-out visitors: no step links to a page behind a sign-in wall.
    assert.equal(steps[3].to, '/register?next=' + encodeURIComponent(ROUTES.saved))
    assert.equal(steps[3].cta, 'Sign up')
    for (const st of steps) assert.ok(!/^\/(inbox|history|saved|profile)\b/.test(st.to), `a step behind sign-in: ${st.to}`)
    // Plain words: nothing technical, no AI, no chat, nothing about money for Cuna itself.
    for (const st of steps) {
      assert.ok(!/\bAI\b|Ask Cuna|other sites|the web\b|\bresult\b/i.test(st.title + ' ' + st.text), `a chat claim in a step: ${st.text}`)
      assert.ok(!/\bfree\b|no cost|\bcharges?\b|\bpay (cuna|nothing)\b/i.test(st.title + ' ' + st.text + ' ' + st.cta), `money for Cuna in a step: ${st.text}`)
      // No promise that an agent answers, and a tour is a request.
      assert.ok(!/will (reply|answer|write back)|replies within|guarantee/i.test(st.text), st.text)
    }
    assert.match(steps[2].text, /Request a tour/)
    assert.match(steps[0].text, /no tenant pays a broker fee/)
  }
  // Messaging on: "Message the agent", into the one inbox, and the Inbox keeps messages.
  assert.deepEqual([on[1].icon, on[1].title, on[1].to], ['message', 'Message the agent', searchHref({ type: 'rent' })])
  assert.match(on[3].text, /Conversations with agents are in your Inbox/)
  // Saved is the one place to keep track; with messaging off it names requests and questions only.
  assert.match(off[3].text, /tour requests and questions you sent/)
  for (const st of [on[2], on[3], off[2], off[3]]) assert.match(st.text, /Saved/)
  // Messaging off: the question path that exists without it, by email, and no word about messages.
  assert.deepEqual([off[1].icon, off[1].title, off[1].to], ['question', 'Ask the agent a question', searchHref({ type: 'rent' })])
  assert.match(off[1].text, /"Ask a question"/)
  for (const st of off) assert.ok(!/\bmessages?\b|\bmessage the\b|inbox for/i.test(st.title + ' ' + st.text + ' ' + st.cta), `a messaging claim with messaging off: ${st.text}`)
  // The page reads the same switch the rest of the app does, and draws one icon per step.
  const jsx = read('src/pages/Landing.jsx')
  assert.ok(jsx.includes("import { MESSAGING_ON } from '../lib/messaging'"))
  assert.ok(jsx.includes('const STEPS = landingSteps({ messagingOn: MESSAGING_ON })'))
  const icons = [...new Set([...on, ...off].map(st => st.icon))]
  for (const k of icons) assert.match(jsx, new RegExp(`\\b${k}: [A-Z]\\w+`), `no picture for ${k}`)
  inOrder(jsx, ['<ol className="lp-steps">', '<span className="lp-step-icon" aria-hidden="true">', '<h3 className="lp-step-title">{step.title}</h3>', '<p className="lp-step-text">{step.text}</p>', '<Link className="lp-link" to={step.to}>{step.cta}</Link>'])
  // The static page follows the build's messaging switch the same way.
  assert.ok(read('scripts/prerender-static.mjs').includes("const messagingOn = String(process.env.VITE_MESSAGING_ENABLED || '') === 'true'"))
  for (const m of [true, false]) {
    const html = landingBody([], true, landingPhotos([]), [], m)
    inOrder(text(html), [LANDING.stepsTitle, ...landingSteps({ messagingOn: m }).flatMap(st => [st.title, st.text, st.cta]), LANDING.featuredTitle])
    for (const st of landingSteps({ messagingOn: m })) assert.ok(html.includes(`href="${st.to}"`), st.to)
  }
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
  const first = strings([heroCopy(true), landingMeta(true), brokersMeta(true), brokersSub(true), LANDING.searchNote, LANDING.stepsTitle, LANDING.featuredTitle, LANDING.featuredLead, LANDING.featuredAll, LANDING.featuredSales, [true, false].map(on => landingSteps({ messagingOn: on }).map(st => [st.title, st.text, st.cta]))])
  for (const s of first) assert.ok(!/\bAI\b|Ask Cuna|Tell Cuna|the web\b|web result|\bresult\b|other sites/i.test(s), `a chat-only claim in the first words: ${s}`)
  // The search bar's own words too.
  for (const k of ['searchLabel', 'typeLabel', 'hoodLabel', 'hoodAny', 'priceLabel', 'priceAny', 'bedroomsLabel', 'searchCta']) {
    assert.ok(LANDING[k] && !/\bAI\b|Cuna/i.test(LANDING[k]), k)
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

test('nothing on these pages promises messaging, which has its own switch, except the step drawn only with it on', () => {
  // The one place the front page says "message the agent" is the second
  // step with messaging on (landingSteps); everything else is true either way.
  const rest = strings([LANDING, heroCopy(true), heroCopy(false), landingSteps({ messagingOn: false }).map(st => [st.title, st.text, st.cta]), BROKERS])
  for (const s of rest) assert.ok(!/\bmessage (the|an|agents?)\b/i.test(s), `messaging claim: ${s}`)
  assert.match(landingSteps({ messagingOn: true })[1].title, /^Message the agent$/)
})

test('the footer has Help, Terms and Privacy, and "What can Cuna do?" once that page exists', () => {
  const paths = FOOTER_LINKS.map(l => l[0])
  for (const p of ['/help', '/terms', '/privacy']) assert.ok(paths.includes(p))
  assert.equal(paths.includes(ROUTES.whatCunaDoes), WHAT_CUNA_DOES_READY)
  assert.equal(ROUTES.whatCunaDoes, '/what-cuna-does')
  // The footer reads the switch. The link no longer sits in the hero: one idea per screen.
  assert.ok(read('src/lib/landingContent.js').includes('WHAT_CUNA_DOES_READY'))
  assert.ok(!read('src/pages/Landing.jsx').includes('whatCunaDoes'))
  // One line above the links gives the real address.
  assert.equal(`${FOOTER_QUESTIONS} ${CONTACT_EMAIL}.`, 'Questions? Email hello@hellocuna.com.')
  const footer = read('src/components/landing/SiteFooter.jsx')
  assert.ok(footer.includes('{FOOTER_QUESTIONS}') && footer.includes("'mailto:' + CONTACT_EMAIL"))
})

test('the agents and owners row says who it is for, fees shown and leads by email, and nothing about money for Cuna', () => {
  const band = LANDING.brokersHeadline + ' ' + LANDING.brokersText
  assert.doesNotMatch(band, /\bfree\b|no cost/i)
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
  // One wide photo under the featured homes, the others under the neighborhoods.
  inOrder(jsx.slice(jsx.indexOf('<main>')), ['<FeaturedHomes ', '{bands[0]}', 'LANDING.hoodsAll', '{bands.slice(1)}', 'lp-ask'])
  inOrder(some, ['<h1', '<figure', LANDING.hoodsTitle, '<figure', '<figure', LANDING.brokersHeadline])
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
  // The way into Browse: rentals as the button, sales as a link, through the search bar's own address.
  assert.equal(LANDING.featuredAll, 'See all rentals')
  assert.equal(LANDING.featuredSales, 'Homes for sale')
  assert.ok(fn.includes("<Link className=\"btn-secondary\" to={searchHref({ type: 'rent' })}>{LANDING.featuredAll}</Link>"))
  assert.ok(fn.includes("<Link className=\"lp-link\" to={searchHref({ type: 'sale' })}>{LANDING.featuredSales}</Link>"))
  assert.equal(searchHref({ type: 'rent' }), '/feed?type=rent')
  assert.equal(searchHref({ type: 'sale' }), '/feed?type=sale')
  assert.equal(LANDING.featuredMore, undefined, 'the old "More homes by neighborhood" link is gone')
  // No homes at all: one line and two outlined buttons. Nothing that looks
  // like a home, no picture, no number, and never the "see all" buttons
  // (there is nothing to see).
  assert.ok(empty.includes('{LANDING.featuredEmpty}'))
  assert.equal(LANDING.alertCta, 'Get an alert when homes are posted')
  assert.equal(LANDING.postCta, 'Post a listing')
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
    assert.ok(at > stat.indexOf(LANDING.stepsTitle) && at > stat.indexOf('</form>') && end > at, 'the section sits between the steps and the neighborhoods')
    const section = stat.slice(stat.lastIndexOf('<div', at), end)
    assert.equal(text(section).trim().replace(/\s+/g, ' '), [LANDING.featuredTitle, LANDING.featuredLead, LANDING.featuredAll, LANDING.featuredSales].join(' '))
    assert.deepEqual([...section.matchAll(/href="([^"]+)"/g)].map(m => m[1]), ['/feed?type=rent', '/feed?type=sale'])
    assert.ok(!/<img\b|<figure\b|<article\b|ls-card|\d+ homes?\b/.test(section))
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
    LANDING.stepsTitle, ...landingSteps().flatMap(st => [st.title, st.text, st.cta]),
    LANDING.featuredTitle, LANDING.featuredLead, LANDING.featuredAll, LANDING.featuredSales,
    LANDING.hoodsTitle, LANDING.hoodsText, 'Astoria', LANDING.hoodsAll,
    LANDING.askTitle, LANDING.askText, LANDING.askCta, LANDING.askPrint, ...LANDING.examples,
    LANDING.brokersHeadline, LANDING.brokersText, LANDING.brokersCta,
    'Questions? Email hello@hellocuna.com',
  ]
  inOrder(text(html), order)
  // The React page reads the same data in the same order.
  const jsx = read('src/pages/Landing.jsx')
  inOrder(jsx.slice(jsx.indexOf('<main>')), [
    '{hero.headline}', '{hero.sub}', '<SearchBar hoods={allHoods} />', '{LANDING.searchNote}',
    '{LANDING.stepsTitle}', 'STEPS.map(', '<FeaturedHomes ', 'LANDING.hoodsTitle', 'LANDING.hoodsText', 'hoods.map(', 'LANDING.hoodsAll',
    '{chatOn && (', '{LANDING.askTitle}', '{askCopy(OUTSIDE_ON, webOn)}', 'LANDING.examples.map(',
    'LANDING.brokersHeadline', 'LANDING.brokersText', 'LANDING.brokersCta', '<SiteFooter />',
  ])
  // Headings go h1, then h2, then h3: never a jump of two.
  const levels = [...html.matchAll(/<h([1-6])\b/g)].map(m => Number(m[1]))
  for (let i = 1; i < levels.length; i++) assert.ok(levels[i] - levels[i - 1] <= 1, 'a heading level is skipped')
  // No "How it works", no "Why Cuna", no small capital label.
  assert.ok(!/How it works|Why Cuna/.test(html))
  assert.ok(!/text-transform|letter-spacing/.test(html))
  // Ask Cuna is a section lower down, not the first thing: nothing above the neighborhoods names it.
  assert.ok(!/Ask Cuna|\bAI\b/.test(text(html).slice(0, text(html).indexOf(LANDING.hoodsTitle))))
  // The one solid button above the neighborhoods is Search; the steps are text links, the agents row's button is outlined.
  assert.equal((html.slice(0, html.indexOf(LANDING.hoodsTitle)).match(/background:#9F4527/g) || []).length, 1)

  const off = landingBody(hoods, false)
  assert.equal((off.match(/<h1\b/g) || []).length, 1)
  inOrder(text(off), [LANDING.headline, LANDING.sub, LANDING.searchCta, LANDING.searchNote, LANDING.stepsTitle, LANDING.featuredTitle, LANDING.featuredAll, LANDING.hoodsTitle, LANDING.brokersHeadline])
  assert.ok(!off.includes('href="/ask"'))
  assert.ok(!off.includes(LANDING.askTitle) && !off.includes(LANDING.askText))
  // The honest line: on the page whenever the Ask Cuna band is, once, and
  // the same words as the chat's own. Gone with the band.
  assert.equal((text(html).match(/Cuna is an AI and can be wrong\./g) || []).length, 1)
  assert.ok(!off.includes(LANDING.askPrint))
  assert.ok(read('src/lib/chat.js').includes(`export const CHAT_SMALL_PRINT = '${LANDING.askPrint}'`), 'LANDING.askPrint is the chat\'s own small print, word for word')
  for (const s of LANDING.examples) assert.ok(!off.includes(s))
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
  assert.match(form, /^<form action="\/feed" method="get" role="search" aria-label="Search homes"/)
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
  // Max price: the rent list (Rent is the one checked), whole numbers as values.
  assert.deepEqual(options('price_max'), [['', 'No max'], ...PRICE_CHOICES.rent.map(n => [String(n), priceChoiceLabel(n)])])
  assert.deepEqual(options('beds_min'), BEDS_OPTIONS.map(o => [o.value, o.label]))
  // Each picker has its visible label, and the button says Search.
  for (const label of ['Neighborhood', 'Max price', 'Bedrooms']) assert.ok(form.includes(`>${label}</span><select`), label)
  assert.match(form, /<button type="submit"[^>]*>Search<\/button>/)
  assert.ok(!/\/mo\b/.test(form))
  // With no neighborhoods read, the form is still whole.
  const bare = landingBody([], false)
  assert.ok(bare.includes('<option value="">Any neighborhood</option></select>'))
  assert.ok(bare.includes('name="price_max"') && bare.includes('name="beds_min"'))
  // The script hands the page every neighborhood for the picker and the chosen few for the grid.
  const script = read('scripts/prerender-static.mjs')
  assert.ok(script.includes('landingBody(hoods, chatOn, landingPhotos(), allHoods, messagingOn)'))
  assert.ok(script.includes('hoods = pickGrid(allHoods)'))
})

test('the static /for-brokers page: one h1 and the new words', () => {
  for (const on of [true, false]) {
    const html = brokersBody([{ title: 'Neighborhoods', rows: [] }], on)
    assert.equal((html.match(/<h1\b/g) || []).length, 1)
    assert.ok(html.includes('Cuna is a home search for New York City.'))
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

test('the landing composer still sends through the shared chat and opens /ask, from the Ask Cuna section', () => {
  const jsx = read('src/pages/Landing.jsx')
  assert.ok(jsx.includes('chat.send(v)'))
  assert.ok(jsx.includes("navigate('/ask')"))
  assert.ok(jsx.includes('const chatOn = Boolean(chat?.enabled)'))
  // The floating Ask Cuna button stays off this page.
  assert.ok(jsx.includes('showInline(); return hideInline'))
  // The box, its examples and the small print live in the Ask Cuna section,
  // which is drawn only with the chat on, and never in the hero.
  const hero = withoutBridge(jsx.slice(jsx.indexOf("<section className={'lp-hero'"), jsx.indexOf('<section className="lp-section" aria-labelledby="lp-steps">')))
  assert.ok(!/ck-composer|lp-example|CHAT_SMALL_PRINT|chatOn|Ask|textarea/.test(hero), 'the chat is in the hero')
  const at = jsx.indexOf('{chatOn && (')
  const band = jsx.slice(at, jsx.indexOf('<section className="lp-section" aria-labelledby="lp-agents">'))
  assert.ok(at > jsx.indexOf('LANDING.hoodsAll'), 'the Ask Cuna section comes after the neighborhoods')
  inOrder(band, ['<section className="lp-ask" aria-labelledby="lp-ask-title">', '<h2 id="lp-ask-title" className="lp-h2">{LANDING.askTitle}</h2>', '{askCopy(OUTSIDE_ON, webOn)}', '<form className="ck-composer lp-composer"', 'placeholder={LANDING.placeholder}', '{CHAT_SMALL_PRINT}', 'role="group" aria-label={LANDING.examplesLabel}', 'LANDING.examples.map('])
  assert.equal((jsx.match(/ck-composer/g) || []).length, 1)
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

test('the search bar: Rent or Buy, a neighborhood, a top price, bedrooms and Search, as a real form', () => {
  const bar = read('src/components/landing/SearchBar.jsx')
  assert.ok(bar.includes('<form className="lp-search" action="/feed" method="get" role="search" aria-label={LANDING.searchLabel} onSubmit={submit}>'))
  assert.equal(LANDING.searchLabel, 'Search homes')
  // The app takes the submit over and goes to the same address the plain form would.
  assert.ok(bar.includes('e.preventDefault()') && bar.includes('navigate(searchHref({ type, hood, priceMax, bedsMin }))'))
  // Rent or Buy: the shared Segmented, Rent first, with the value in a hidden field.
  assert.ok(bar.includes('<Segmented label={LANDING.typeLabel} options={TYPE_OPTIONS} value={type} onChange={pickType} block />'))
  assert.ok(bar.includes('<input type="hidden" name="type" value={type} />'))
  assert.ok(bar.includes("useState('rent')"))
  assert.equal(LANDING.typeLabel, 'Rent or buy')
  assert.deepEqual(LISTING_TYPES.map(t => [t.id, t.label]), [['rent', 'Rent'], ['sale', 'Buy']])
  // Changing it starts the price list over, so a rent figure is never sent for a sale.
  assert.match(bar, /function pickType\(next\) \{\s*setCleared\(next !== type && priceMax !== ''\)\s*setType\(next\)\s*setPriceMax\(''\)\s*\}/)
  // A chosen price that is taken away is said aloud (the list changing is only seen), in a line that is not drawn.
  assert.equal(LANDING.priceCleared, 'Max price cleared')
  assert.ok(bar.includes('<span className="sr-only" role="status">{cleared ? LANDING.priceCleared : \'\'}</span>'))
  // The three pickers: the shared Field as a select, the agreed names, visible labels.
  inOrder(bar, ['name="type"', '<Field as="select" className="lp-search-hood" name="hood" label={LANDING.hoodLabel}', '<option value="">{LANDING.hoodAny}</option>', '<optgroup key={g.borough} label={g.borough}>', '<option key={n.slug} value={n.slug}>{n.name}</option>', '<Field as="select" name="price_max" label={LANDING.priceLabel}', '<option value="">{LANDING.priceAny}</option>', 'priceChoices(type).map(n => <option key={n} value={n}>{priceChoiceLabel(n)}</option>)', '<Field as="select" name="beds_min" label={LANDING.bedroomsLabel}', 'BEDS_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)', '<Button type="submit" className="lp-search-go">{LANDING.searchCta}</Button>'])
  assert.deepEqual([LANDING.hoodLabel, LANDING.hoodAny, LANDING.priceLabel, LANDING.priceAny, LANDING.bedroomsLabel, LANDING.searchCta], ['Neighborhood', 'Any neighborhood', 'Max price', 'No max', 'Bedrooms', 'Search'])
  assert.deepEqual([...bar.matchAll(/ name="([^"]+)"/g)].map(m => m[1]), ['type', 'hood', 'price_max', 'beds_min'])
  // It reads and writes nothing itself: the page hands it the list it already loaded.
  assert.ok(!/supabase|fetch\(|localStorage|sessionStorage|lucide-react/.test(bar))
  assert.ok(bar.includes('hoodGroups(hoods)'))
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

  assert.deepEqual(PRICE_CHOICES.rent, [2000, 2500, 3000, 3500, 4000, 5000, 6000, 8000, 10000, 15000, 20000])
  assert.deepEqual(PRICE_CHOICES.sale, [500000, 750000, 1000000, 1500000, 2000000, 3000000, 5000000, 10000000])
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
  assert.equal(priceChoices('sale'), PRICE_CHOICES.sale)
  assert.equal(priceChoices('rent'), PRICE_CHOICES.rent)
  assert.equal(priceChoices('anything else'), PRICE_CHOICES.rent)
  // A sale never says /mo, anywhere a person reads on these pages.
  for (const s of COPY) assert.ok(!/\/mo\b/.test(s), `"/mo" in: ${s}`)
  // Bedrooms are the feed's own list, not a second one.
  assert.deepEqual(BEDS_OPTIONS.map(o => [o.value, o.label]), [['', 'Any'], ['0', 'Studio+'], ['1', '1+'], ['2', '2+'], ['3', '3+'], ['4', '4+']])
  assert.ok(read('src/components/landing/SearchBar.jsx').includes("import { BEDS_OPTIONS } from '../../lib/searchFilters'"))
  assert.ok(read('scripts/prerender-static.mjs').includes("import { BEDS_OPTIONS } from '../src/lib/searchFilters.js'"))
  // landingContent.js still runs under plain Node: only pure imports, with the .js ending.
  assert.deepEqual([...read('src/lib/landingContent.js').matchAll(/^import .* from '([^']+)'/gm)].map(m => m[1]), ['./nav.js', './searchFilters.js', './keepPlace.js'])
})

test('one solid button on the first screen: Search. The header button is outlined and says "Sign up free"', () => {
  const jsx = read('src/pages/Landing.jsx')
  // The hero holds the headline, the sentence, the search bar and one note. No other button or link.
  const hero = withoutBridge(jsx.slice(jsx.indexOf("<section className={'lp-hero'"), jsx.indexOf('<section className="lp-section" aria-labelledby="lp-steps">')))
  inOrder(hero, ['<h1 id="lp-title" className="lp-h1">{hero.headline}</h1>', '<p className="lp-sub">{hero.sub}</p>', '<SearchBar hoods={allHoods} />', '<p className="lp-note">{LANDING.searchNote}</p>'])
  assert.ok(!/btn-|<Link\b|<Button\b|<button\b/.test(hero), 'a second button or a link in the hero')
  // In the search bar the one button is the shared Button at its default, which is the solid one.
  const bar = read('src/components/landing/SearchBar.jsx')
  assert.equal((bar.match(/<Button\b/g) || []).length, 1)
  assert.ok(!/variant=|btn-primary|btn-secondary|<button\b|<Link\b/.test(bar))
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
    // The icons: the arrow on the send button, and one picture per step of
    // "How Cuna helps" (the owner asked for an icon each). No other icon grid.
    // (The search bar has none at all; its own test says so.)
    const icons = jsx.match(/import \{([^}]*)\} from 'lucide-react'/)
    assert.deepEqual(icons ? icons[1].split(',').map(s => s.trim()) : [], file.endsWith('Landing.jsx') ? ['ArrowUp', 'Search', 'MessageCircle', 'HelpCircle', 'CalendarDays', 'Heart'] : [], file)
    assert.ok(!/Sparkles?\b/.test(jsx))
  }
  // Sections are separated by space: no rule between them.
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

test('the search: a white card in two columns on a phone; from 900px a small Rent / Buy switch over one rounded bar; 16px pickers', () => {
  const card = rule('.lp-search')
  assert.match(card, /background: var\(--color-surface\)/)
  assert.match(card, /color: var\(--color-text\)/, 'the card keeps dark type over a photo')
  assert.match(card, /border: 1px solid var\(--color-border\)/)
  assert.match(card, /border-radius: var\(--radius-lg\)/)
  assert.match(card, /box-shadow: var\(--shadow-md\)/)
  // A phone: two columns. Rent / Buy, the neighborhood and Search take a row each; price and bedrooms share one.
  assert.match(card, /display: grid; grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/)
  assert.match(rule('.lp-search-type, .lp-search-hood, .lp-search-go'), /grid-column: 1 \/ -1/)
  // The large control size, and 16px text so an iPhone does not zoom in.
  assert.match(rule('.lp-search .field-input'), /min-height: var\(--control-h-lg\); font-size: var\(--text-md\)/)
  assert.match(rule('.lp-search .seg'), /min-height: var\(--control-h-lg\)/)
  assert.match(rule('.lp-search-go'), /width: 100%; min-height: var\(--control-h-lg\)/)
  // Visible labels above the pickers: small, in the muted colour.
  assert.match(rule('.lp-search .field-label'), /font-size: var\(--text-sm\)/)
  assert.match(rule('.lp-search .field-label'), /color: var\(--text-muted\)/)
  assert.match(card, /align-items: end/)
  // On a phone the bar's wrapper is not a box: its fields sit in the card's grid.
  assert.match(rule('.lp-search-bar'), /display: contents/)
  // From 900px: the form is no longer a card; Rent / Buy is a small switch above ONE rounded white bar
  // (neighborhood the widest, hairlines between the parts, a round Search at its right end).
  assert.match(wide(), /\.lp-search \{ display: flex; flex-direction: column; align-items: center;[^}]*background: none; border: 0; box-shadow: none; \}/)
  assert.match(wide(), /\.lp-search \.seg\.seg-block \{ display: inline-flex; width: auto; min-height: var\(--control-h-sm\); \}/)
  const pill = wide().match(/\.lp-search-bar \{([^}]*)\}/)[1]
  assert.match(pill, /grid-template-columns: minmax\(0, 2fr\) minmax\(0, 1fr\) minmax\(0, 1fr\) auto/)
  assert.match(pill, /background: var\(--color-surface\); border: 1px solid var\(--color-border\); border-radius: var\(--radius-full\); box-shadow: var\(--shadow-md\)/)
  assert.match(wide(), /\.lp-search-bar \.field \+ \.field \{ border-left: 1px solid var\(--color-border\); \}/)
  assert.match(wide(), /\.lp-search-bar \.field:focus-within \{ box-shadow: var\(--focus-ring\); \}/)
  assert.match(wide(), /\.lp-search-bar \.field-input \{[^}]*font-size: var\(--text-md\)/)
  assert.match(wide(), /\.lp-search-go \{[^}]*border-radius: var\(--radius-full\); \}/)
  // A phone: the hero and the card are a little tighter, so the homes under them start on the first screen.
  const phone = css.match(/@media \(max-width: 560px\) \{([\s\S]*?)\n\}/)[1]
  assert.match(phone, /\.lp-hero-in \{ padding-top: var\(--space-5\); \}/)
  assert.match(phone, /\.lp-search \{ padding: var\(--space-4\); gap: var\(--space-3\); \}/)
  assert.match(phone, /\.lp-hero \+ \.lp-section \{ padding-top: var\(--space-7\); \}/)
  assert.ok(!/\.lp-search-go|\.field-input/.test(phone), 'Search and the pickers keep the large size and 16px text on a phone')
  // The classes the form uses are the ones styled here.
  const bar = read('src/components/landing/SearchBar.jsx')
  for (const c of ['lp-search', 'lp-search-type', 'lp-search-bar', 'lp-search-hood', 'lp-search-go']) assert.ok(bar.includes(`"${c}"`), c)
  inOrder(bar, ['<div className="lp-search-type">', '<div className="lp-search-bar">', 'className="lp-search-hood"', 'name="price_max"', 'name="beds_min"', 'className="lp-search-go"', '</div>'])
  // The muted label colour clears 4.5:1 on the white card.
  assert.ok(contrast(token('--text-muted'), token('--color-surface')) >= 4.5)
})

test('Ask Cuna sits in the one dark band, lower on the page, with the large box', () => {
  assert.match(rule('.lp-ask'), /background: var\(--color-inverse\)/)
  assert.match(rule('.lp-ask'), /color: var\(--color-on-inverse\)/)
  assert.ok(!/min-height/.test(rule('.lp-ask')) && !/min-height/.test(rule('.lp-ask-in')), 'the band has no set height')
  assert.match(rule('.lp-ask .lp-lead'), /color: var\(--color-on-inverse-muted\)/)
  assert.match(rule('.lp-print'), /color: var\(--color-on-inverse-muted\)/)
  // The box and its send button are the large size; the examples are full tap targets.
  assert.match(rule('.lp-composer .ck-send'), /width: var\(--control-h-lg\); height: var\(--control-h-lg\)/)
  assert.match(rule('.lp-example'), /min-height: var\(--control-h\)/)
  assert.match(css, /@media \(max-width: 560px\) \{[^@]*\.lp-example:nth-child\(n\+3\) \{ display: none; \}/)
  // A link or button in the band shows its focus ring in white.
  assert.ok(css.includes('.lp-ask :is(a, button):focus-visible { outline-color: var(--color-on-inverse); }'))
  // On a desktop the band uses the width: the words on the left, the box on the right.
  assert.match(wide(), /\.lp-ask-in \{ display: grid; grid-template-columns: minmax\(0, 5fr\) minmax\(0, 6fr\);/)
  const ask = read('src/pages/Landing.jsx')
  inOrder(ask, ['<div className="lp-ask-in">', '<div className="lp-ask-words">', '{LANDING.askTitle}', '<div className="lp-ask-box">', 'ck-composer', 'lp-examples'])
  // The four steps: two by two from 640px, four across from 1080px, with large type.
  assert.match(css, /@media \(min-width: 640px\) \{\s*\.lp-steps \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/)
  assert.match(css, /@media \(min-width: 1080px\) \{\s*\.lp-steps \{ grid-template-columns: repeat\(4, minmax\(0, 1fr\)\);/)
  assert.match(rule('.lp-step-title'), /font-size: var\(--text-xl\)/)
  assert.match(rule('.lp-step-text'), /font-size: var\(--text-lg\)/)
  assert.ok(!/\.lp-step-text[^{]*\{[^}]*--text-(sm|xs)/.test(css), 'the step sentences stay large on a phone')
  // It is the only dark thing in the file.
  for (const m of css.matchAll(/([^{}]*)\{([^}]*background: var\(--color-inverse\)[^}]*)\}/g)) assert.equal(m[1].trim(), '.lp-ask')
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

test('the bridge to other sites: honest for the switches that are on, and only while the chat and its web search are on', () => {
  // With messaging agents on other sites off, nothing on the page promises
  // to reach an agent.
  for (const s of [askCopy(false), askCopy(), bridgeLine(false), bridgeLine()]) {
    assert.ok(!/reach|agent|broker/i.test(s), `a promise the page cannot keep: ${s}`)
    assert.ok(/other sites/.test(s))
  }
  assert.equal(askCopy(true), LANDING.askTextReach)
  assert.match(bridgeLine(true), /try to reach the agent/)
  for (const s of [askCopy(true), bridgeLine(true), bridgeLine(false)]) {
    assert.ok(!/[—–]/.test(s) && !/verified/i.test(s), s)
    const scan = scanDescription(s)
    assert.equal(scan.blocked.length + scan.flagged.length, 0, s)
  }
  // Web search off: the Ask Cuna sentence leaves other sites out, whatever OUTSIDE_ON says.
  for (const o of [true, false]) {
    assert.equal(askCopy(o, false), LANDING.askTextHere)
    assert.ok(!/other sites|reach|agent|broker|[—–]/i.test(askCopy(o, false)))
  }
  assert.equal(askCopy(false, true), LANDING.askText)
  // The page chooses by OUTSIDE_ON and draws the line only with the chat
  // and its web search on (WEB_SEARCH_ENABLED, the browser twin).
  const jsx = read('src/pages/Landing.jsx')
  assert.ok(jsx.includes("import { OUTSIDE_ON } from '../lib/outside'"))
  assert.ok(jsx.includes("import { WEB_SEARCH_ENABLED } from '../lib/ai'"))
  assert.ok(jsx.includes('const webOn = chatOn && WEB_SEARCH_ENABLED'))
  assert.ok(jsx.includes(BRIDGE_LINE))
  assert.ok(!jsx.includes('{LANDING.askText}'), 'the Ask Cuna sentence goes through askCopy()')
  // The static page cannot read OUTSIDE_ON: it writes the neutral sentence and no bridge line.
  const html = landingBody([{ slug: 'astoria', name: 'Astoria', borough: 'Queens' }], true)
  assert.ok(html.includes(LANDING.askText) && !html.includes(LANDING.askTextReach))
  assert.ok(!html.includes(LANDING.bridgeText) && !html.includes(LANDING.bridgeTextReach))
  // An empty "On Cuna now" offers the bridge only with web search on, as a tap.
  assert.ok(jsx.includes('<FeaturedHomes onOtherSites={webOn ? askOtherSites : null} />'))
  assert.ok(jsx.includes('{onOtherSites && <Button variant="secondary" onClick={onOtherSites}>{OTHER_SITES_EMPTY_LABEL}</Button>}'))
  // A tap while Cuna is still answering says so; it is never silently dropped.
  assert.ok(/if \(chat\.busy\) toast\(OTHER_SITES_BUSY\)\n\s+else chat\.send\(otherSitesAsk\(\{\}\)\)\n\s+navigate\(ROUTES\.ask\)/.test(jsx))
})

// ---------------------------------------------------------------- money for Cuna itself
// People do not want to hear about what Cuna costs. Dollar amounts and fees
// are for listings only; the one wording about Cuna's own price that may
// stay is the plain "Sign up free" button label. The legal pages keep their
// required wording (Privacy, Terms), and /admin may show dollars.
test('no marketing line anywhere talks about Cuna being free or what it charges', () => {
  const files = [...sourceFiles('src'), ...sourceFiles('api'), ...['scripts/prerender-static.mjs', 'scripts/prerender-neighborhoods.mjs', 'scripts/prerender-sitemap.mjs'].filter(f => existsSync(resolve(ROOT, f)))]
  // api/_outside.js: "at no cost to either of you" in the email to outside
  // agents is policy text (docs/outside-messaging-policy.md); it changes only
  // with the owner's call, in step with that file.
  const skip = /^(src\/(pages\/(Privacy|Terms)\.jsx|components\/admin\/)|api\/_outside\.js$)/
  const MONEY = /\b(for free|is free|it is free|at no cost|free to post|post(ing)? free|posting is free|free for (renters|buyers|posters|agents)|free (poster )?account|free questions|charges? (posters |you )?nothing|charges no|never charges)\b/i
  const hits = []
  for (const f of files) {
    if (skip.test(f)) continue
    read(f).split('\n').forEach((line, i) => {
      const code = line.trim()
      if (/^(\/\/|\*|\/\*)/.test(code)) return
      if (MONEY.test(code.replace(/Sign up free/g, ''))) hits.push(`${f}:${i + 1}: ${code.slice(0, 120)}`)
    })
  }
  assert.deepEqual(hits, [])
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
