// The wording round, shared words and static files: a place for rent or sale
// on Cuna is "a Cuna" in what a person reads from src/lib, index.html, the
// offline page, the app manifest, the two pre-render scripts and the share
// picture. "List a property" (the agents' door), "listing agent", the words
// the legal pages quote, a home on another site, "home-finder" and the
// keyboard's Home key stay as they are. Code, table names and web addresses
// are never renamed. Text and pure-function checks only: no network, no
// database, nothing rendered.  Run: node --test tests/words-lib.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { LANDING, BROKERS, AGENT_PITCH, PAGE_META } from '../src/lib/landingContent.js'
import { DEST, SAVED_SUBTITLE, tabItems, sideItems, wrongAccount } from '../src/lib/nav.js'
import { pageTitle, pageDescription } from '../src/lib/neighborhoodPage.js'
import { friendlyDbError, DUPLICATE_ADDRESS_MESSAGE } from '../src/lib/friendlyError.js'
import { mapPinNote, describeFilters, EMPTY_FILTERS, otherSitesAsk } from '../src/lib/searchFilters.js'
import { PROMPT_GROUPS, FILL_FROM_NOTES } from '../src/lib/examplePrompts.js'
import { trackRecordLine } from '../src/lib/agentPage.js'
import { openHouseEvent, tourTimeEvent, icsFileName } from '../src/lib/calendarFile.js'
import { tourSubject, questionSubject } from '../src/lib/leadSubjects.js'
import { LISTING_STATUSES } from '../src/lib/listingStatus.js'
import { SHARE_LINE, shareSvg } from '../scripts/share-image.mjs'

const ROOT = new URL('../', import.meta.url)
const read = (f) => readFileSync(new URL(f, ROOT), 'utf8')
const noComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const count = (s, part) => s.split(part).length - 1

// file, the new words (in the file), the old words (gone from it)
const CHANGED = [
  ['src/lib/landingContent.js', "title: 'Cuna | Find your Cuna in New York City'", 'Find your home'],
  ['src/lib/landingContent.js', "headline: 'Find your Cuna in New York City'", 'No broker to hire.\','],
  ['src/lib/landingContent.js', "searchLabel: 'Search Cunas'", 'Search homes'],
  // (The front page's old lines left with "On Cuna now"; their old wordings must still be gone.)
  ['src/lib/landingContent.js', "mostLead: 'The highest priced Cunas for rent on Cuna right now.'", 'See all rentals'],
  ['src/lib/landingContent.js', "mostLead: 'The highest priced Cunas for rent on Cuna right now.'", 'Homes for sale'],
  ['src/lib/landingContent.js', "mostLead: 'The highest priced Cunas for rent on Cuna right now.'", 'first homes'],
  ['src/lib/landingContent.js', "mostLead: 'The highest priced Cunas for rent on Cuna right now.'", 'when homes are posted'],
  ['src/lib/landingContent.js', "mostLead: 'The highest priced Cunas for rent on Cuna right now.'", 'Post a listing'],
  ['src/lib/landingContent.js', "mostLead: 'The highest priced Cunas for rent on Cuna right now.'", 'Post your listings'],
  ['src/lib/landingContent.js', "title: 'Cunas for rent in New York City | Cuna'", 'Browse rentals'],
  ['src/lib/landingContent.js', "title: 'For agents and owners | Post your Cuna'", 'Post your listings on Cuna'],
  ['src/lib/landingContent.js', "'Every Cuna shows all of its fees. No Cuna may charge a tenant a broker fee.'", 'Every listing shows'],
  ['src/lib/nav.js', "label: 'Your Cunas', short: 'Cunas'", "label: 'Listings'"],
  ['src/lib/nav.js', "label: 'Post your Cuna', short: 'Post'", "label: 'Post a listing'"],
  ['src/lib/nav.js', "SAVED_SUBTITLE = 'Cunas and searches you saved'", 'Homes and searches'],
  ['src/lib/neighborhoodPage.js', 'return `Cunas in ${hood.name}, ${hood.borough} | Cuna`', 'apartments and homes | Cuna'],
  ['src/lib/neighborhoodPage.js', "Cuna${listings.length === 1 ? '' : 's'} (apartments and homes) posted now.", 'on Cuna now.'],
  ['src/lib/friendlyError.js', "'A live Cuna already exists for this address and unit. If it is yours, edit that one.'", 'A live listing'],
  ['src/lib/capabilities.js', "label: 'Browse Cunas'", 'Browse homes'],
  ['src/lib/capabilities.js', "text: 'Post a Cuna. Hear from the people looking for it.'", 'List a home'],
  ['src/lib/capabilities.js', "label: 'Open the posting form'", 'listing form'],
  ['src/lib/capabilities.js', "title: 'Find a Cuna by describing it'", 'Find a home'],
  ['src/lib/capabilities.js', "prompt: 'Check one of my Cunas'", 'one of my listings'],
  ['src/lib/examplePrompts.js', "id: 'find', label: 'Find a Cuna'", "'Find a home'"],
  ['src/lib/examplePrompts.js', "FILL_FROM_NOTES = 'Fill a Cuna from my notes:\\n'", 'Fill a listing'],
  ['src/lib/chat.js', "'Cuna is an AI and can be wrong. It recommends Cunas and homes from the web.'", 'homes from Cuna and the web'],
  ['src/lib/chat.js', "POSTER_NOTES_STARTER = 'Fill a Cuna from my notes:\\n'", 'Fill a listing'],
  ['src/lib/helpContent.js', "'How do I find a Cuna?'", 'find a home'],
  ['src/lib/helpContent.js', "'Post your Cunas free of charge. Cuna markets them,", 'Post your listings'],
  ['src/lib/helpContent.js', "'What does a Cuna need?'", 'does a listing need'],
  ['src/lib/verifyCopy.js', "button: 'Post your Cuna'", "'Post a listing'"],
  ['src/lib/verifyCopy.js', 'press Post Cuna', 'Post listing'],
  ['src/lib/verifyCopy.js', "'You have a draft Cuna'", 'draft listing'],
  ['src/lib/listingRisk.js', "'If this is a different unit, add the unit to the address. One live Cuna per address.'", 'One home, one live listing'],
  ['src/lib/listingRisk.js', "'Use photos of this place only. If it is the same place, edit the Cuna you already posted.'", 'edit that listing'],
  ['src/lib/searchFilters.js', "return 'All Cunas for sale'", 'All homes for sale'],
  ['src/lib/searchFilters.js', "'All Cunas for rent'", "'All rentals'"],
  ['src/lib/tips.js', "'Tap the heart to save a Cuna. Saves are private.'", 'save a home'],
  ['src/lib/calendarFile.js', "description: 'Open house for a Cuna. No appointment needed.'", 'home on Cuna'],
  ['src/lib/leadSubjects.js', "|| 'your Cuna'", 'your listing'],
  ['src/lib/swipes.js', "'saved and hidden Cunas'", 'hidden homes'],
  ['src/lib/bigReads.js', "'Cuna stats'", "'listing stats'"],
  ['src/lib/verified.js', "title: 'Verified Cuna'", 'Verified listing'],
  ['src/lib/brokeragePage.js', "noHomes: 'No Cunas right now.'", 'No homes listed'],
  ['index.html', '<title>Cuna | Find your Cuna in New York City</title>', 'Find your home'],
  ['index.html', '<meta property="og:image:alt" content="Cuna. Find your Cuna in New York City." />', 'Find your home'],
  ['public/offline.html', 'so the Cunas you see are really available right now', 'the homes you see'],
  ['public/manifest.webmanifest', 'Cunas (apartments and homes) for rent and for sale in New York City, with every fee shown up front.', 'rentals and homes for sale'],
  ['scripts/share-image.mjs', "SHARE_LINE = 'Find your Cuna in New York City'", 'Find your home'],
  ['scripts/prerender-neighborhoods.mjs', 'Source: Cunas marked Active or In contract.', 'Cuna listings marked'],
  ['scripts/prerender-neighborhoods.mjs', 'Every Cuna is offered in line with federal, New York State and New York City fair housing law.', 'Every home on Cuna'],
  ['scripts/prerender-neighborhoods.mjs', 'the nearest ones show on each Cuna page.', 'each listing page'],
]

test('the new words are in each file and the old ones are gone', () => {
  assert.ok(CHANGED.length >= 12)
  for (const [file, now, before] of CHANGED) {
    const text = noComments(read(file))
    assert.ok(text.includes(now), `${file} should say: ${now}`)
    assert.ok(!text.includes(before), `${file} still says: ${before}`)
  }
})

test('the home page words are the ones agreed, and the one line that explains the word keeps "home"', () => {
  assert.equal(LANDING.title, 'Cuna | Find your Cuna in New York City')
  assert.equal(LANDING.headline, 'Find your Cuna in New York City')
  assert.equal(LANDING.sub, 'A Cuna is a home for rent or for sale. Reach the agent yourself, with no broker to hire.')
  assert.equal(LANDING.searchLabel, 'Search Cunas')
  assert.equal(LANDING.searchCta, 'Search Cunas')
  // (Changed on purpose: "On Cuna now" and its empty state left the front page; "Most desirable" took its place.)
  assert.equal(LANDING.mostTitle, 'Most desirable')
  assert.equal(LANDING.mostLead, 'The highest priced Cunas for rent on Cuna right now.')
  assert.equal(BROKERS.ctaPoster, 'Post your Cuna')
  assert.equal(BROKERS.headline, AGENT_PITCH.headline)
  assert.equal(AGENT_PITCH.headline, 'Post your Cunas free of charge.')
  assert.equal(PAGE_META['/feed'].title, 'Cunas for rent in New York City | Cuna')
  // The page shell, the share picture and the data say the same headline.
  assert.ok(read('index.html').includes(`<title>${LANDING.title}</title>`))
  assert.equal(SHARE_LINE, LANDING.headline)
  assert.ok(shareSvg().includes('>Find your Cuna in New York City</text>'))
  // Always a capital C, never "an Cuna", never a possessive on the noun.
  for (const s of Object.values(LANDING).filter(v => typeof v === 'string')) {
    assert.doesNotMatch(s, /\ban Cuna\b|\bcunas?\b(?!\.com)/, s)
    assert.doesNotMatch(s, /\b(this|a|each|every|your) Cuna['’]s\b/, s)
  }
})

test('descriptions keep one plain phrase for a stranger and a sensible length; titles do not carry it', () => {
  const fixed = [LANDING.description, BROKERS.description, PAGE_META['/feed'].description, PAGE_META['/market'].description, PAGE_META['/help'].description, PAGE_META['/what-cuna-does'].description, PAGE_META['/terms'].description, PAGE_META['/privacy'].description]
  for (const d of fixed) {
    assert.ok(d.length >= 70 && d.length <= 159, `${d.length} characters: ${d}`)
    assert.ok(d.includes('(apartments and homes') || d.includes('(an apartment or home)'), d)
    assert.equal(count(d, '('), 1, 'the plain phrase is said once: ' + d)
  }
  for (const t of [LANDING.title, BROKERS.title, ...Object.values(PAGE_META).map(m => m.title)]) assert.doesNotMatch(t, /\(|apartments|homes/, t)
  // A neighborhood page: the title says Cunas, the description carries the plain phrase.
  const model = { hood: { name: 'Park Slope', borough: 'Brooklyn' }, listings: [{}, {}], stations: [], schools: [], hospitals: [], dof: [] }
  assert.equal(pageTitle(model.hood), 'Cunas in Park Slope, Brooklyn | Cuna')
  assert.match(pageDescription(model), /2 Cunas \(apartments and homes\) posted now\./)
  assert.match(pageDescription({ ...model, listings: [{}] }), /1 Cuna \(apartments and homes\) posted now\./)
  // The JSON-LD on the static page reuses that description, so it keeps the phrase.
  assert.ok(read('scripts/prerender-neighborhoods.mjs').includes('const description = pageDescription(model)'))
  const manifest = JSON.parse(read('public/manifest.webmanifest'))
  assert.ok(manifest.description.includes('(apartments and homes)') && manifest.description.length <= 159)
})

test('the menu: "Your Cunas" and "Post your Cuna"; "List a property" stays; no two places share a name', () => {
  assert.equal(DEST.listings.label, 'Your Cunas')
  assert.equal(DEST.listings.short, 'Cunas')
  assert.equal(DEST.post.label, 'Post your Cuna')
  assert.equal(DEST.post.short, 'Post')
  assert.equal(DEST.listProperty.label, 'List a property')
  const labels = Object.values(DEST).map(d => d.label)
  assert.equal(new Set(labels).size, labels.length, 'no two DEST labels are equal')
  assert.deepEqual(tabItems({ role: 'poster' }).map(i => i.short || i.label), ['Dashboard', 'Cunas', 'Post', 'Inbox', 'Profile'])
  assert.deepEqual(sideItems({ role: 'poster' }).map(i => i.label), ['Dashboard', 'Your Cunas', 'Post your Cuna', 'Inbox', 'Profile'])
  assert.equal(SAVED_SUBTITLE, 'Cunas and searches you saved')
  assert.match(wrongAccount('poster').text, /To post Cunas, sign out/)
  // Paths, keys and icons were not renamed.
  assert.equal(DEST.listings.key, 'listings'); assert.equal(DEST.listings.path, '/dashboard?tab=listings'); assert.equal(DEST.post.path, '/post-listing')
})

test('a sentence the database wrote is shown with the new word, and a saved search keeps its name', () => {
  const raised = (message) => friendlyDbError({ code: 'P0001', message }, 'fallback')
  assert.equal(raised('A listing cannot change between rent and sale. Post a new listing instead.'), 'A Cuna cannot change between rent and sale. Post a new Cuna instead.')
  assert.equal(raised('You already saved "Brooklyn listings".'), 'You already saved "Brooklyn listings".')
  assert.equal(raised('Listing agents must be in your brokerage.'), 'Listing agents must be in your brokerage.')
  // Only that one line goes through cunaWords; the others are returned as before.
  const src = read('src/lib/friendlyError.js')
  assert.equal(count(noComments(src), 'cunaWords('), 1)
  assert.ok(src.includes("import { cunaWords } from './cunaWords.js'"))
  assert.equal(friendlyDbError({ code: '42501', message: 'new row violates row-level security policy for table "listings"' }, 'fallback'), 'fallback')
  assert.equal(friendlyDbError({ code: '23505', message: 'duplicate key value violates unique constraint "listings_one_live_per_address_idx"' }, 'x'), DUPLICATE_ADDRESS_MESSAGE)
  assert.equal(DUPLICATE_ADDRESS_MESSAGE, 'A live Cuna already exists for this address and unit. If it is yours, edit that one.')
})

test('counts and fallbacks read right in the singular and the plural', () => {
  assert.equal(mapPinNote(0, 500), 'No Cunas on the map yet')
  assert.equal(mapPinNote(1, 500), '1 Cuna on the map')
  assert.equal(mapPinNote(42, 500), '42 Cunas on the map')
  assert.equal(describeFilters(EMPTY_FILTERS), 'All Cunas for rent')
  assert.equal(describeFilters({ listing_type: 'sale' }), 'All Cunas for sale')
  // "Cuna" never means the place and the company in one line.
  assert.equal(trackRecordLine({ active_listings: [{}, {}], past_listings: [{ status: 'rented' }] }), '2 Cunas now · 1 rented')
  assert.equal(trackRecordLine({ active_listings: [{}], past_listings: [] }), '1 Cuna now')
  assert.equal(trackRecordLine({ active_listings: [], past_listings: [{ status: 'sold' }] }), '1 sold on Cuna')
  assert.equal(tourSubject({ address: '', name: '', times: null }), 'Tour request: your Cuna')
  assert.equal(questionSubject({ address: '', name: '' }), 'Question about your Cuna')
  const slot = { id: 's1', starts_at: '2026-12-26T16:00:00Z', ends_at: '2026-12-26T17:00:00Z' }
  assert.equal(openHouseEvent({ id: 'l1' }, slot).title, 'Open house: a Cuna')
  assert.equal(tourTimeEvent({ id: 'l1' }, new Date('2026-12-26T16:00:00Z')).title, 'Tour request (not confirmed): a Cuna')
  // The file name is a file name: it keeps its plain slug.
  assert.equal(icsFileName('open-house', {}), 'cuna-open-house-home.ics')
  assert.deepEqual(PROMPT_GROUPS.map(g => g.label)[0], 'Find a Cuna')
  assert.equal(FILL_FROM_NOTES, 'Fill a Cuna from my notes:\n')
})

test('kept on purpose: the legal pages\' quoted labels, listing agent, homes on other sites, home-finder, the Home key', () => {
  // The Home key on a keyboard is code, not a label.
  const libFiles = readdirSync(new URL('src/lib/', ROOT)).filter(f => f.endsWith('.js'))
  assert.equal(libFiles.reduce((n, f) => n + count(read('src/lib/' + f), "key === 'Home'"), 0), 1)
  assert.ok(read('src/lib/examplePrompts.js').includes("if (key === 'Home') return 0"))
  // Privacy and Terms quote these word for word.
  const claim = read('src/lib/claim.js')
  assert.ok(claim.includes("AUTHORIZED_LABEL = 'I am authorized to advertise this home'"))
  assert.ok(claim.includes("NOW_ON_CUNA = 'This home is now on Cuna'"))
  assert.deepEqual(LISTING_STATUSES.find(s => s.id === 'delisted'), { id: 'delisted', label: 'De-listed', short: 'De-listed', types: ['rent', 'sale'] })
  // A term of art: "listing agent" stays two words, and only the other noun changes.
  const team = read('src/lib/teamRules.js')
  assert.ok(team.includes("reason: 'Listing agents must be in your brokerage.'"))
  assert.ok(team.includes('`A Cuna can have up to ${MAX_LISTING_AGENTS} more listing agents.`'))
  assert.ok(team.includes("`Be named as a listing agent on ${l.address || 'a Cuna'}?`"))
  // A home on another website is never a Cuna.
  for (const f of ['src/lib/webCards.js', 'src/lib/outside.js', 'src/lib/streetEasyLink.js', 'src/lib/webCardEnrich.js']) {
    assert.doesNotMatch(noComments(read(f)), /\b(a|this|your|the) Cuna\b|\bCunas\b/, f)
  }
  assert.match(otherSitesAsk({}), /rentals/)
  assert.doesNotMatch(otherSitesAsk({ listing_type: 'sale' }), /Cunas/)
  assert.ok(read('src/lib/chatNotes.js').includes("ASK_AVAILABLE_MESSAGE = 'Hi, I found this home through Cuna. Is it still available? If so, when could I see it?'"))
  assert.ok(read('src/lib/chat.js').includes('WEB_WARNING = "Confirm a home is real and available, and never send money before you\'ve seen it."'))
  // The brand line.
  assert.equal(count(read('src/lib/capabilities.js'), 'Cuna is your home-finder for New York City.'), 5)
  // Text quoted from law stays as written.
  assert.ok(read('src/lib/csvListings.js').includes("Under the FARE Act a renter does not pay the listing agent's fee, so Cuna does not list one."))
  assert.ok(read('src/lib/fairHousing.js').includes('A listing cannot say what kind of person you want as a tenant.'))
  // A column name in a person's own file is not a word to change.
  assert.ok(read('src/lib/csvListings.js').includes("'listing_type must be rent or sale'"))
})

test('nothing but words changed: the files still import what they did, and no table or route was renamed', () => {
  const landing = read('src/lib/landingContent.js')
  assert.deepEqual([...landing.matchAll(/^import .* from '([^']+)'/gm)].map(m => m[1]), ['./nav.js', './searchFilters.js'])
  assert.deepEqual([...read('src/lib/friendlyError.js').matchAll(/^import .* from '([^']+)'/gm)].map(m => m[1]), ['./listingRisk.js', './cunaWords.js'])
  const all = readdirSync(new URL('src/lib/', ROOT)).filter(f => f.endsWith('.js')).map(f => noComments(read('src/lib/' + f))).join('\n')
  assert.doesNotMatch(all, /from\('cunas?'\)|\/cuna\/\$\{|cuna_id|cuna_type/i)
  assert.ok(read('src/lib/calendarFile.js').includes('/listing/${listing.id}'))
  assert.ok(read('scripts/prerender-neighborhoods.mjs').includes('<a href="/listing/${l.id}">'))
  // No em dash came in with the new words.
  for (const f of ['src/lib/landingContent.js', 'src/lib/capabilities.js', 'src/lib/helpContent.js', 'src/lib/verifyCopy.js', 'src/lib/tips.js', 'public/offline.html', 'public/manifest.webmanifest', 'index.html']) {
    assert.doesNotMatch(noComments(read(f)), /—/, f)
  }
})
