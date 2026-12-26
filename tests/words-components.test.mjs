// The wording round, components: a place for rent or sale on Cuna is "a
// Cuna" in what a person reads (src/components). A home on another site
// stays "a home" or "a listing", the words the law and the legal pages quote
// stay as they are, and the sentences the database writes pass through
// cunaWords() at the bell and in Updates. Text checks only: no network, no
// database, nothing rendered.  Run: node --test tests/words-components.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (f) => readFileSync(new URL('../src/components/' + f, import.meta.url), 'utf8')
const noComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const count = (s, part) => s.split(part).length - 1

// file, the new words (in the file), the old words (gone from it)
const CHANGED = [
  ['listing/ListingCard.jsx', "listing.address || 'A Cuna'", 'Home on Cuna'],
  ['listing/ListingCard.jsx', "label: 'Hide this Cuna'", 'Hide this home'],
  ['listing/ListingChips.jsx', 'aria-label="About this Cuna"', 'About this home'],
  ['listing/detail/AgentCard.jsx', '>Posted by</h2>', 'Listed by'],
  ['listing/detail/AgentCard.jsx', 'See their page and Cunas', 'page and listings'],
  ['listing/detail/FactsGrid.jsx', "'Posted today'", 'Listed today'],
  ['listing/detail/HistorySection.jsx', "title: 'Posted on Cuna'", 'Listed on Cuna'],
  ['listing/detail/HistorySection.jsx', 'Date posted, latest price change', 'Listing date'],
  ['listing/detail/SafetyNote.jsx', '>Report this Cuna</Button>', 'Report this listing'],
  ['listing/detail/SimilarHomes.jsx', '>Similar Cunas</h2>', '>Similar homes<'],
  ['listing/detail/SimilarHomes.jsx', 'No similar Cunas right now.', 'homes on Cuna'],
  ['listing/detail/StickyActionBar.jsx', "The agent for this Cuna can't be reached right now", 'for this listing'],
  ['listing/detail/StickyActionBar.jsx', '/>Edit Cuna</Link>', 'Edit listing'],
  // The heart moved from this bar to the Cuna page's header (item 34); its words are pinned in words-pages.test.mjs.
  ['listing/detail/StickyActionBar.jsx', '/>Edit Cuna</Link>', 'Save this home'],
  ['ReportListing.jsx', 'title="Report this Cuna"', 'Report this listing'],
  ['FilterSheet.jsx', "return 'Show Cunas'", 'Show homes'],
  ['FilterSheet.jsx', "return 'Show 1 Cuna'", 'Show 1 home'],
  ['FilterSheet.jsx', "'1 Cuna matches these filters'", 'home matches'],
  ['SavedSearchesCard.jsx', "sale ? 'Cunas for sale' : 'Cunas for rent'", "'Rentals'"],
  ['SavedSearchesCard.jsx', '>Browse Cunas</Button>', 'Browse homes'],
  ['SavedSearchesCard.jsx', '>Show Cunas</Button>', 'Show homes'],
  ['LeadInbox.jsx', '<option value="all">All Cunas</option>', 'All listings'],
  ['LeadInbox.jsx', '>See your Cunas</Button>', 'See your listings'],
  ['LeadInbox.jsx', 'label="Cuna"', 'label="Listing"'],
  ['chat/ChatView.jsx', '>Browse Cunas</Link>', 'Browse homes'],
  ['chat/ChatView.jsx', "'Ask about this Cuna'", 'Ask about this home'],
  ['chat/ChatView.jsx', 'aria-label="Stop asking about this Cuna" title="Stop asking about this Cuna"', 'Stop asking about this home'],
  ['chat/ChatCards.jsx', "'Save this Cuna?'", 'Save this home?'],
  ['chat/ChatCards.jsx', '>Show these Cunas</Button>', 'Show these homes'],
  ['chat/ChatCards.jsx', 'on the posting form.', 'listing form'],
  ['chat/ChatCards.jsx', '>Open the Cuna</Link>', 'Open the listing'],
  ['AssistantActivity.jsx', '>View Cuna</Link>', 'View home'],
  ['AssistantPanel.jsx', '>Save this Cuna?</div>', 'Save this listing?'],
  ['inbox/UpdatesList.jsx', "go: 'Browse Cunas'", 'Browse homes'],
  ['inbox/RequestsSection.jsx', "delisted: 'No longer on Cuna'", 'No longer listed'],
  ['public/PublicPage.jsx', "label: 'Browse Cunas'", 'Browse homes'],
  ['post/ListingSections.jsx', 'Describe the Cuna, not the tenant.', 'Describe the home'],
  ['post/formHelpers.js', "['Cuna', isSale ?", "['Listing'"],
  ['team/ListingAgentsSection.jsx', 'That is the most a Cuna can have.', 'a listing can have'],
  ['team/TeamRequests.jsx', "'You are named on the Cuna'", 'named on the listing'],
  ['verify/RegisterProVerify.jsx', 'title="Looking for a Cuna instead?"', 'Looking for a home'],
  ['FillFromNotes.jsx', 'until you press Post Cuna.', 'Post listing'],
]

test('the fixed strings: the new words are in the file and the old ones are gone', () => {
  assert.ok(CHANGED.length >= 12)
  for (const [file, now, old] of CHANGED) {
    const src = noComments(read(file))
    assert.ok(src.includes(now), `${file} should say: ${now}`)
    assert.ok(!src.includes(old), `${file} still says: ${old}`)
  }
})

test('the company and the place never meet in one sentence', () => {
  const cards = read('chat/ChatCards.jsx')
  assert.ok(cards.includes('role="group" aria-label="Cunas"'))
  assert.ok(cards.includes('{card.total} Cunas match. Showing the newest'))
  assert.ok(cards.includes('<p>You hear when a Cuna like this is posted: {summary}. It does not cover other sites. Agents do not see it.</p>'))
  assert.ok(read('PastListings.jsx').includes('/> Past Cunas</h3>'))
  assert.ok(read('AskAboutListing.jsx').includes('Answers come from the details of this Cuna and the subway stations near it.'))
  // Never "Ask Cuna about this Cuna", "Cunas on Cuna" or "Cuna's" for a place, anywhere in the folder's own files.
  for (const [file] of CHANGED) {
    // 'cuna:search-saved' is the name of a window event (code), not words on screen.
    const src = noComments(read(file)).replaceAll("'cuna:search-saved'", '')
    assert.doesNotMatch(src, /Ask Cuna about this Cuna|Cunas? on Cuna\b|an Cuna\b|this Cuna's|\bcunas?\b(?![-.\w/'"])/, file)
  }
})

test('always a capital C, and plural helpers still work', () => {
  const sheet = read('FilterSheet.jsx')
  assert.ok(sheet.includes("`Show ${count.toLocaleString('en-US')} Cunas`"))
  assert.ok(sheet.includes('`${count} Cunas match these filters`'))
  // The size and date fields moved to the shared More fields, which the sheet and the wide bar both draw.
  const more = read('search/fields/MoreFields.jsx')
  assert.match(sheet, /import MoreFields[^\n]* from '\.\/search\/fields\/MoreFields'/)
  assert.ok(more.includes('hint="Cunas without a size still show."'))
  assert.ok(more.includes('hint="Cunas without a date still show."'))
})

test('the bell and Updates show a database sentence through cunaWords, and nothing else changed there', () => {
  const bell = read('NotificationBell.jsx')
  assert.match(bell, /import \{ cunaWords \} from '\.\.\/lib\/cunaWords'/)
  assert.ok(bell.includes('<span className="nb-text">{!n.read_at && <span className="sr-only">Unread: </span>}{cunaWords(n.message)}</span>'))
  assert.equal(count(bell, 'cunaWords('), 1)
  const updates = read('inbox/UpdatesList.jsx')
  assert.match(updates, /import \{ cunaWords \} from '\.\.\/\.\.\/lib\/cunaWords'/)
  assert.ok(updates.includes('<span className="alerts-msg">{!n.read_at && <span className="sr-only">Unread: </span>}{cunaWords(n.message)}</span>'))
  assert.equal(count(updates, 'cunaWords('), 1)
  // The row itself is never rewritten: no write was added to either file.
  for (const src of [bell, updates]) assert.doesNotMatch(src, /\.insert\(|\.upsert\(|\.update\(|\.delete\(/)
})

test('a home on another site is never a Cuna', () => {
  for (const file of ['chat/AgentContact.jsx', 'OutsideThread.jsx']) {
    const src = noComments(read(file))
    assert.doesNotMatch(src, /\ba Cuna\b|\bA Cuna\b|\bthis Cuna\b|\bthe Cuna\b|\bCunas\b/, file)
  }
  const contact = read('chat/AgentContact.jsx')
  for (const kept of ['The listing:', 'The home:', 'The email says a renter on Cuna asked about the listing.', 'where the home is listed.']) assert.ok(contact.includes(kept), kept)
  const thread = read('OutsideThread.jsx')
  for (const kept of ["'the site where you found the home'", "'A home you found on another site'", 'You found this home on']) assert.ok(thread.includes(kept), kept)
  // The web-card parts of the chat cards keep their words.
  const cards = read('chat/ChatCards.jsx')
  for (const kept of ['as listed on {price.listedOn}', 'aria-label="Homes found on the web"', 'aria-label="Pages of homes on other sites"', 'title="A home you found somewhere else"', 'Cuna has not opened the other site or checked the home.']) assert.ok(cards.includes(kept), kept)
})

test('kept on purpose: the law, the legal pages\' quotes, terms of art, city records, the start page', () => {
  const sections = read('post/ListingSections.jsx')
  assert.ok(sections.includes('NYC listings must show every fee a renter will pay.'))
  assert.ok(sections.includes('I confirm this listing complies with the federal Fair Housing Act, the New'))
  assert.ok(read('ListingCheckup.jsx').includes('title="Listing checkup"'))
  const agents = read('team/ListingAgentsSection.jsx')
  assert.ok(agents.includes('title="Listing agents"'))
  assert.ok(agents.includes('label="Add a listing agent"'))
  assert.ok(read('listing/detail/BuildingSection.jsx').includes("['Homes', facts.units_res]"))
  assert.ok(read('DeleteAccountCard.jsx').includes('(De-listed if it was still live)'))
  assert.ok(read('InstallPrompt.jsx').includes('Add Cuna to your Home Screen'))
  assert.ok(read('public/PublicPage.jsx').includes("'Go home'"))
  for (const file of ['AuthLayout.jsx', 'shell/PublicHeader.jsx', 'shell/SideNav.jsx', 'shell/TopBar.jsx']) assert.ok(read(file).includes('aria-label="Cuna, home"'), file)
  // The keyboard key is code, not a word.
  assert.ok(read('ui/Menu.jsx').includes("=== 'Home'"))
  assert.ok(read('ui/Segmented.jsx').includes("=== 'Home'"))
})

test('only words changed: routes, tables, columns and the one tour-request path are as they were', () => {
  const tour = read('RequestTour.jsx')
  assert.equal(count(tour, 'fetch('), 1)
  assert.equal(count(tour, ".from('inquiries')"), 1)
  assert.ok(tour.includes("text: 'This Cuna is not taking tour requests.'"))
  assert.ok(read('listing/ListingCard.jsx').includes('`/listing/${id}`'))
  assert.ok(read('listing/detail/StickyActionBar.jsx').includes("to={'/edit-listing/' + listing.id}"))
  assert.ok(read('chat/ChatCards.jsx').includes('to={`/edit-listing/${card.listing.id}`}'))
  assert.ok(read('LeadInbox.jsx').includes("<Link to={'/listing/' + lead.listing_id} className=\"pd-lead-listing\">"))
  assert.equal(count(read('chat/ChatCards.jsx'), "'save_listing'"), 6)
  assert.ok(read('VerifiedBadge.jsx').includes("kind = 'listing'"))
  assert.ok(read('listing/detail/HistorySection.jsx').includes("key: 'listed'"))
  // No file in this folder reads the swipes table itself (src/lib/swipes.js does).
  for (const [file] of CHANGED) assert.ok(!read(file).includes("from('swipes')"), file)
})

test('plain words: no em dash, no exclamation mark, and Cuna is not called a broker or an agent in the new lines', () => {
  for (const [file, now] of CHANGED) {
    assert.doesNotMatch(now, /\u2014|!/, `${file}: ${now}`)
    assert.doesNotMatch(now, /Cuna (is|as) (a|an|your) (broker|agent)/i, `${file}: ${now}`)
  }
})
