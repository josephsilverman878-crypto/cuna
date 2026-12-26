// The wording round, pages: a place for rent or sale on Cuna is "a Cuna" in
// what a person reads on the pages (src/pages). The agents' door ("Listing a
// property"), "listing agent", the words the legal pages quote, a home on
// another site and "home" as the start page stay as they are. Code, table
// names and web addresses are never renamed. Text checks only: no network,
// no database, nothing rendered.  Run: node --test tests/words-pages.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'

const DIR = new URL('../src/pages/', import.meta.url)
const read = (f) => readFileSync(new URL(f, DIR), 'utf8')
const noComments = (s) => s.replace(/\{?\/\*[\s\S]*?\*\/\}?/g, '').replace(/^\s*\/\/.*$/gm, '')
const count = (s, part) => s.split(part).length - 1
// Every page this package owns: not the legal pages, not the admin screens.
const PAGES = readdirSync(DIR).filter(f => f.endsWith('.jsx') && !/^(Privacy|Terms|Admin)/.test(f))

// file, the new words (in the file), the old words (gone from it)
const CHANGED = [
  ['Feed.jsx', "document.title = sale ? 'Cunas for sale in New York City | Cuna' : 'Cunas for rent in New York City | Cuna'", 'Browse rentals'],
  ['Feed.jsx', "toast('Sign up to save Cunas.')", 'save homes'],
  ['Feed.jsx', "[sale ? 'Cunas for sale' : 'Cunas for rent', ...chips.map(c => c.label)]", "'Rentals'"],
  ['Feed.jsx', "aria-label={sale ? 'Cunas for sale' : 'Cunas for rent'}", 'Homes for rent'],
  ['Feed.jsx', '<EmptyState title="No Cunas here yet" text="Cuna is new. The first Cunas are being posted now.">', 'No homes here yet'],
  ['Feed.jsx', "title={sale ? 'No Cunas for sale right now' : 'No Cunas for rent right now'}", 'No rentals right now'],
  ['Feed.jsx', "'Hidden Cunas are under Saved.'", 'Hidden homes'],
  ['Feed.jsx', "'That is every Cuna for now.'", 'every home on Cuna'],
  ['Feed.jsx', '{summary}. You get an alert when a new Cuna matches.', 'a new home matches'],
  ['Feed.jsx', 'aria-label="The Cuna at this pin"', 'home at this pin'],
  ['ListingDetail.jsx', "title={listing.address || 'A Cuna'}", 'Home on Cuna'],
  ['ListingDetail.jsx', 'label="Share this Cuna"', 'Share this listing'],
  ['ListingDetail.jsx', 'label="Save this Cuna"', 'Save this home'],
  ['ListingDetail.jsx', 'title="Ask about this Cuna"', 'about this home'],
  ['ListingDetail.jsx', '<PageHeader title="Cuna" />', '<PageHeader title="Listing" />'],
  ['ListingDetail.jsx', '<h2 className="heading ld-h">About this Cuna</h2>', 'About this home'],
  ['ListingDetail.jsx', "report: 'Sign up to report a Cuna.'", 'report a listing'],
  ['ListingDetail.jsx', "The agent for this Cuna can't be reached right now", 'for this listing'],
  ['ListingDetail.jsx', "'Answers come from this Cuna and nearby subway stations.'", 'from this listing'],
  ['ListingDetail.jsx', '>Browse Cunas</Button>', 'Browse homes'],
  ['ForBrokers.jsx', 'to={ROUTES.registerPro}>Post your Cuna</Link>', 'Post a listing'],
  ['PostListing.jsx', '<PageHeader title="Post your Cuna" fallback="/dashboard" />', 'Post a listing'],
  ['PostListing.jsx', "{submitting ? 'Posting...' : 'Post Cuna'}", "'Post listing'"],
  ['PostListing.jsx', "button: 'Open Cuna'", 'Open listing'],
  ['PostListing.jsx', "'Choose a property type for a Cuna for sale.'", 'sale listing'],
  ['PostListing.jsx', 'title="Your Cuna is live"', 'Your listing is live'],
  ['PostListing.jsx', '<ReviewCard title="Your Cuna at a glance"', 'Your listing at a glance'],
  ['EditListing.jsx', 'title="Edit Cuna" subtitle={form.address || undefined}', 'Edit listing"'],
  ['EditListing.jsx', "'Saved. It is live.' : 'Cuna updated.'", 'Listing updated'],
  ['EditListing.jsx', "'Choose a property type for a Cuna for sale.'", 'sale listing'],
  ['EditListing.jsx', '. A Cuna cannot switch between rent and sale.', 'A listing cannot'],
  ['PosterDashboard.jsx', "label: 'Active Cunas'", 'Active listings'],
  ['PosterDashboard.jsx', "'Check one of my Cunas'", 'one of my listings'],
  ['PosterDashboard.jsx', '>See your Cunas</Button>', 'See your listings'],
  ['PosterDashboard.jsx', 'Cuna fills the posting form.', 'listing form'],
  ['PosterDashboard.jsx', 'title="De-list this Cuna?"', 'De-list this home'],
  ['Team.jsx', 'id="pd-team-listings">Team Cunas{', '>Team listings'],
  ['Team.jsx', '<th scope="col">Cuna</th>', '>Listing</th>'],
  ['Team.jsx', 'title="De-list this Cuna?"', 'De-list this home'],
  ['SwipeHistory.jsx', '<h2>Cunas you hid</h2>', 'Homes you hid'],
  ['SwipeHistory.jsx', ">Saved Cunas</Button>", '>Saved homes<'],
  ['SwipeHistory.jsx', "{ value: 'homes', label: 'Cunas' }", "label: 'Homes'"],
  ['SwipeHistory.jsx', '>View Cuna</Button>', 'View home'],
  ['SwipeHistory.jsx', '>Browse Cunas</Button>', 'Browse homes'],
  ['Neighborhood.jsx', 'Source: Cunas marked Active or In contract, read live.', 'Cuna listings marked'],
  ['Neighborhood.jsx', 'Every Cuna is offered in line with federal, New York State and New York City fair housing law.', 'Every home on Cuna'],
  ['Neighborhood.jsx', "{summary.count === 1 ? 'Cuna' : 'Cunas'}", "'homes'"],
  ['Market.jsx', 'Source: Cunas marked Active, read live.', 'Cuna listings marked'],
  ['Market.jsx', '<dt>Live Cunas, all boroughs</dt>', 'Live listings on Cuna'],
  ['AgentPage.jsx', 'id="agent-current">Current Cunas</h2>', 'Current listings'],
  ['AgentPage.jsx', 'Every Cuna follows fair housing law.', 'Every listing on Cuna'],
  ['Building.jsx', 'title="No Cunas here right now"', 'Nothing listed here'],
  ['BulkUpload.jsx', "`${n} Cuna${n === 1 ? '' : 's'}`", '${n} listing'],
  ['BulkUpload.jsx', 'subtitle="Many Cunas, one spreadsheet"', 'Many listings'],
  ['Claim.jsx', 'That is all Cuna holds about this address. You decide what gets posted.', 'what the listing says'],
  ['Claim.jsx', '>Post your Cuna</Link>', 'Post a listing on Cuna'],
  ['Inbox.jsx', "poster ? 'About your Cunas'", 'About your listings'],
  ['Inbox.jsx', '>Browse Cunas</Button>', 'Browse homes'],
  ['NotFound.jsx', 'className="btn-primary">Browse Cunas</Link>', 'Browse homes'],
  ['NeighborhoodGuide.jsx', 'See Cunas{p.listings_count > 0', 'See homes'],
  ['Profile.jsx', '<h2 className="ac-h">Updates on saved Cunas</h2>', 'saved homes'],
  ['Profile.jsx', "isRenter ? 'Looking for a Cuna' : 'Agent or owner'", 'Looking for a home'],
  ['CompleteProfile.jsx', "sub: 'Looking for a Cuna'", 'Looking for a home'],
  ['RegisterPro.jsx', 'title="Post your Cunas"', 'List your homes'],
  ['RegisterPro.jsx', 'title="Looking for a Cuna instead?"', 'Looking for a home'],
]

test('the fixed strings: the new words are in the page and the old ones are gone', () => {
  assert.ok(CHANGED.length >= 12)
  for (const [file, now, old] of CHANGED) {
    const src = noComments(read(file))
    assert.ok(src.includes(now), `${file} should say: ${now}`)
    assert.ok(!src.includes(old), `${file} still says: ${old}`)
  }
})

test('the Browse tab title says Cunas for rent or Cunas for sale, and nothing else', () => {
  const feed = read('Feed.jsx')
  assert.equal(count(feed, 'document.title ='), 1)
  assert.ok(feed.includes("'Cunas for rent in New York City | Cuna'"))
  assert.ok(feed.includes("'Cunas for sale in New York City | Cuna'"))
  // A sale never says /mo, and a title carries no plain gloss.
  assert.doesNotMatch(feed, /document\.title[^\n]*(\/mo|apartments|homes)/)
})

test('the company and the place never meet in one sentence', () => {
  for (const f of PAGES) {
    const src = noComments(read(f))
    for (const bad of ['Ask Cuna about this Cuna', 'Cunas on Cuna', 'Cuna on Cuna', 'Cuna Cunas', "Cuna's Cunas", "Cuna's listings", 'Cuna listings']) {
      assert.ok(!src.includes(bad), `${f} says: ${bad}`)
    }
    // Always "a Cuna", with a capital C.
    assert.doesNotMatch(src, /\b[Aa]n Cunas?\b/, f)
    assert.doesNotMatch(src, /\b(a|this|your|the|every) cunas?\b/, f)
  }
})

test('kept on purpose: the agents\' door, listing agent, the legal pages\' own words, the start page', () => {
  const KEPT = [
    ['Login.jsx', 'title="Listing a property?"'],
    ['Register.jsx', 'title="Listing a property?"'],
    ['CompleteProfile.jsx', "sub: 'Listing a property'"],
    ['Team.jsx', 'You are a listing agent on'],
    ['Team.jsx', 'marked De-listed.'],
    ['PosterDashboard.jsx', 'marked De-listed.'],
    ['PosterDashboard.jsx', 'Relist<span className="sr-only">'],
    ['Claim.jsx', 'title="Add your photos to this listing on Cuna"'],
    ['PostListing.jsx', '<FormCard title="Your right to advertise this home">'],
    // The home a lead was about is on another website, so it is not a Cuna.
    ['PostListing.jsx', 'title="Is this draft the home from your lead?"'],
    // The way out of an empty neighborhood asks Cuna to look on other sites.
    ['Neighborhood.jsx', 'chat.send(`Homes for rent in ${name}`)'],
    // The recorded-sales table is not about Cunas.
    ['Neighborhood.jsx', '<th scope="col">Kind of home</th>'],
    ['NotFound.jsx', "{user ? 'Go home' : 'Go to the front page'}"],
    ['ListingDetail.jsx', '>Go home</Button>'],
  ]
  for (const [file, text] of KEPT) assert.ok(read(file).includes(text), `${file} lost: ${text}`)
})

test('only words changed: routes, tables, values and the visitor header are as they were', () => {
  const feed = read('Feed.jsx')
  assert.ok(feed.includes('{visitor && <PublicHeader next={browsePath(criteria, neighborhoods)} />}'))
  // Swipes are read and written in src/lib/swipes.js only; no page names the table.
  for (const f of readdirSync(DIR).filter(n => n.endsWith('.jsx'))) {
    assert.doesNotMatch(read(f), /from\(['"]swipes['"]\)/, f + ' names the swipes table')
  }
  // The address still says ?view=homes and a card still opens /listing/<id>.
  const saved = read('SwipeHistory.jsx')
  assert.ok(saved.includes("const SAVED_VIEWS = ['homes', 'searches', 'hidden']"))
  assert.ok(saved.includes("navigate('/listing/' + swipe.listing_id)"))
  assert.ok(read('BulkUpload.jsx').includes("a.download = 'cuna-listings-template.csv'"))
  assert.ok(read('BulkUpload.jsx').includes("supabase.from('listings').insert("))
  assert.ok(read('PostListing.jsx').includes('navigate(`/listing/${posted.id}`)'))
  assert.ok(read('EditListing.jsx').includes(".from('listings').select('*').eq('id', id).single()"))
  assert.equal(count(read('ListingDetail.jsx'), "'/listing/' + id"), 3)
  // Nothing new sends a visitor to sign up: Browse and a Cuna's page ask only on a tap.
  for (const f of ['Feed.jsx', 'Landing.jsx', 'AskCuna.jsx']) assert.doesNotMatch(read(f), /if \(!user\) return <Navigate/, f)
})

test('the new words keep the house style: no em dash on any page', () => {
  for (const f of PAGES) assert.ok(!noComments(read(f)).includes('\u2014'), f + ' has an em dash')
})
