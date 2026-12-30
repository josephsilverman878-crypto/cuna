// Browsing without an account: the wiring that keeps a signed-out visitor
// from writing anything, and how Browse reads a search written in the
// address. The address contract itself (the fifteen names, there and back)
// is tested in tests/listings-search-model.test.mjs; how Browse keeps the
// address up to date is in tests/listings-browse-address.test.mjs.
// Run: npm run test:listings
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')
const count = (src, re) => (src.match(re) || []).length

// ---------- wiring ----------
const main = read('src/main.jsx')
const feed = read('src/pages/Feed.jsx')
const search = read('src/lib/search.js')

test('search.js still re-exports the pure half, so pages import from ../lib/search', () => {
  assert.match(search, /export \* from '\.\/searchFilters\.js'/)
  assert.match(feed, /hasSearchParams, searchFromParams, browsePath, kindOnlySearch,\n(?:[^\n]*\n)?\} from '\.\.\/lib\/search'/)
  // The pure file stays pure: no import at all.
  assert.doesNotMatch(read('src/lib/searchFilters.js'), /^import /m)
})

test('/feed is open to everyone; Feed mounts once sign-in is known, keyed by the person', () => {
  assert.ok(main.includes('<Route path="/feed" element={<FeedRoute />} />'))
  assert.equal(count(main, /path="\/feed"/g), 1, 'one route')
  assert.doesNotMatch(main, /<ProtectedRoute[^>]*>\s*<FeedRoute/)
  const at = main.indexOf('function FeedRoute()')
  const body = main.slice(at, main.indexOf('function AppRoutes()'))
  assert.ok(at > 0)
  assert.match(body, /const \{ user, loading \} = useAuth\(\)/)
  assert.match(body, /if \(CHAT_ENABLED && params\.get\('view'\) === 'chat'\) return <Navigate to="\/ask" replace \/>/)
  // Waiting comes before the page: a visitor's Feed never mounts while the session is loading.
  assert.match(body, /if \(loading\) return <div className="center"/)
  assert.ok(body.indexOf('if (loading) return') < body.indexOf('<Feed '), 'the wait is first')
  assert.match(body, /return <Feed key=\{user\?\.id \|\| 'visitor'\} \/>/)
  assert.equal(count(main, /<Feed /g), 1)
  // A saved search belongs to an account.
  assert.match(body, /if \(!user && params\.get\('saved'\)\) return <Navigate to=\{'\/login\?next=' \+ encodeURIComponent\(location\.pathname \+ location\.search\)\} replace \/>/)
  assert.ok(body.indexOf("params.get('saved')") < body.indexOf('<Feed '), 'before the page')
})

test('the pages that need an account still have their guard', () => {
  for (const page of ['SwipeHistory']) assert.match(main, new RegExp(`<ProtectedRoute role="renter"><${page} \\/><\\/ProtectedRoute>`), page)
  for (const page of ['PosterDashboard', 'PostListing', 'Team', 'Demand', 'BulkUpload']) assert.match(main, new RegExp(`<ProtectedRoute role="poster"><${page} \\/><\\/ProtectedRoute>`), page)
  for (const page of ['Profile', 'Admin', 'Inbox']) assert.match(main, new RegExp(`<ProtectedRoute><${page} \\/><\\/ProtectedRoute>`), page)
  assert.match(main, /if \(!user\) return <Navigate to=\{'\/login\?next=' \+ encodeURIComponent\(location\.pathname \+ location\.search\)\} replace \/>/)
})

test('"/" sends a signed-in renter to Browse, chat on or off; a poster to the dashboard', () => {
  assert.match(main, /profile\?\.role === 'renter'\s*\?\s*<Navigate to="\/feed" replace \/>\s*:\s*<Navigate to="\/dashboard" replace \/>/)
  assert.doesNotMatch(main, /CHAT_ENABLED \? '\/ask' : '\/feed'/)
})

test('Feed.jsx knows three kinds of people and never assumes a signed-in one', () => {
  assert.match(feed, /const \{ user, profile \} = useAuth\(\)/)
  assert.match(feed, /const uid = user\?\.id \|\| null/)
  assert.match(feed, /const isRenter = Boolean\(user\) && profile\?\.role === 'renter'/)
  assert.match(feed, /const visitor = !user\n/)
  assert.doesNotMatch(feed, /\buser\.id\b/, 'no bare user.id')
  assert.doesNotMatch(feed, /\bprofile\.(role|id)\b/)
})

test('swipes, the remembered search and saved searches are reached only for a renter', () => {
  // Each call appears exactly as many times as listed, and every one is gated.
  assert.equal(count(feed, /\bgetMySwipes\([^)]/g), 2)
  assert.match(feed, /isRenter \? getMySwipes\(uid, 'listing_id, liked, hidden'\) : NO_SWIPES,/)
  assert.match(feed, /async function refreshSwipes\(\) \{\n    if \(!isRenter\) return\n    const \{ data, error \} = await getMySwipes\(uid,/)

  assert.equal(count(feed, /\bloadSearchState\([^)]/g), 1)
  assert.match(feed, /isRenter \? loadSearchState\(uid\) : NO_SAVED_STATE,/)
  assert.match(feed, /const NO_SAVED_STATE = \{ state: null, prefs: null, error: null \}/)

  assert.equal(count(feed, /\bsaveSearchState\([^)]/g), 1)
  const persist = feed.slice(feed.indexOf('function applyCriteria('), feed.indexOf('saveSearchState('))
  assert.match(persist, /if \(!isRenter\) return\n    clearTimeout\(persistTimer\.current\)/)

  assert.equal(count(feed, /\bgetSavedSearch\([^)]/g), 1)
  assert.match(feed, /const savedId = isRenter \? searchParams\.get\('saved'\) : null\n    if \(savedId\) \{\n      const \{ data: ss \} = await getSavedSearch\(uid, savedId\)/)

  assert.equal(count(feed, /\bcreateSavedSearch\([^)]/g), 1)
  const save = feed.slice(feed.indexOf('async function saveSearch()'), feed.indexOf('createSavedSearch('))
  assert.match(save, /if \(savingRef\.current \|\| !isRenter\) return/)

  // setLiked and setHidden: the renter's two handlers, and the save that
  // follows a sign-up. Nothing else.
  assert.equal(count(feed, /setLiked\(/g), 2)
  assert.equal(count(feed, /setHidden\(/g), 1)
  assert.match(feed, /if \(isRenter\) saveRememberedTap\(\)/)
  assert.match(feed, /const onCardSave = isRenter \? toggleLike : visitor \? askToSave : undefined/)
  assert.match(feed, /const onCardHide = isRenter \? hideListing : undefined/)
  assert.match(feed, /const onCardTour = isRenter \? openTour : visitor \? askToTour : undefined/)
  // The cards get those three, and only those.
  assert.doesNotMatch(feed, /onToggleSave=\{toggleLike\}|onHide=\{hideListing\}|onRequestTour=\{openTour\}/)
  assert.match(feed, /onToggleSave=\{onCardSave\}\n\s*onHide=\{onCardHide\}\n\s*onRequestTour=\{onCardTour\}/)
  assert.match(feed, /onToggleSave=\{peek\.full \? onCardSave : undefined\}\n\s*onRequestTour=\{peek\.full \? onCardTour : undefined\}/)
  // The older assistant boxes and the first-save moment are a renter's.
  assert.equal(count(feed, /\{ready && !CHAT_ENABLED && isRenter && \(/g), 2)
  assert.doesNotMatch(feed, /\{ready && !CHAT_ENABLED && \(/)
})

test('a visitor writes nothing: no table is touched from Feed.jsx, and the visitor handlers only remember and navigate', () => {
  assert.doesNotMatch(feed, /supabase/, 'Feed.jsx has no database client of its own')
  assert.doesNotMatch(feed, /\.from\(|\.rpc\(|\.insert\(|\.upsert\(|\bfetch\(/, 'every read and write goes through a lib')
  assert.match(feed, /import \{ getMySwipes, setLiked, setHidden \} from '\.\.\/lib\/swipes'/)
  const at = feed.indexOf('const feedAddress = ')
  const visitorPart = feed.slice(at, feed.indexOf('const onCardSave = '))
  assert.ok(at > 0)
  assert.doesNotMatch(visitorPart, /setLiked|setHidden|setTourListing|createSavedSearch|saveSearchState|uid/)
})

test('a visitor\'s heart: remembered as "save" for this search, then Create account', () => {
  // The way back is written by browsePath: plain /feed when nothing was chosen.
  assert.match(feed, /const feedAddress = \(\) => browsePath\(criteriaRef\.current, hoodsRef\.current\)/)
  assert.doesNotMatch(feed, /searchToParams/, 'Feed.jsx never writes the address by hand')
  const at = feed.indexOf('const askToSave = useCallback(')
  const body = feed.slice(at, feed.indexOf('const askToTour = '))
  assert.match(body, /const here = feedAddress\(\)/)
  assert.match(body, /rememberTap\(browserStorage\(\), \{ path: here, action: 'save', id: String\(listing\.id\) \}\)/)
  assert.match(body, /toast\('Sign up to save Cunas\.'\)/)
  assert.match(body, /navigate\(signUpDoor\(here\)\)/)
})

test('a visitor is not offered Hide: nothing to tap, nothing remembered', () => {
  assert.doesNotMatch(feed, /askToHide|Sign up to hide homes/)
})

test('a visitor\'s tour tap: remembered for the listing page, which opens the ONE form', () => {
  const body = feed.slice(feed.indexOf('const askToTour = useCallback('), feed.indexOf('const onCardSave = '))
  assert.match(body, /rememberTap\(browserStorage\(\), \{ path: '\/listing\/' \+ listing\.id, action: 'tour', id: String\(listing\.id\) \}\)/)
  assert.match(body, /toast\('Sign up to request a tour\.'\)/)
  assert.match(body, /navigate\(signUpDoor\('\/listing\/' \+ listing\.id\)\)/)
  // RequestTour stays the one tour path: imported once, rendered once, for a renter.
  assert.equal(count(feed, /import RequestTour from '\.\.\/components\/RequestTour'/g), 1)
  assert.equal(count(feed, /<RequestTour\b/g), 1)
  assert.match(feed, /\{tourListing && isRenter && \(\n\s*<RequestTour/)
  // And the listing page still reopens it.
  assert.match(read('src/pages/ListingDetail.jsx'), /if \(tap\.action === 'tour'\) handleRequestTour\(\)/)
})

test('Save this search: a visitor is asked for an account; a poster or admin has no button', () => {
  const body = feed.slice(feed.indexOf('function openSave()'), feed.indexOf('async function saveSearch()'))
  assert.match(body, /if \(visitor\) \{\n\s*toast\('Sign up to save searches and get alerts\.'\)\n\s*navigate\(signUpDoor\(feedAddress\(\)\)\)\n\s*return\n\s*\}\n\s*if \(!isRenter\) return/)
  assert.match(feed, /const canSaveSearch = isRenter \|\| visitor/)
  // The button closes the search bar's row, with or without a filter on.
  assert.match(feed, /const saveButton = ready && canSaveSearch && \(/)
  assert.match(feed, /end=\{saveButton\}/)
  assert.doesNotMatch(feed, /activeCount > 0 && canSaveSearch/)
})

test('back as a renter: the remembered heart is saved once, through swipes.js, touching only liked', () => {
  const body = feed.slice(feed.indexOf('async function saveRememberedTap()'), feed.indexOf('async function refreshSwipes()'))
  assert.match(body, /const tap = takeTap\(browserStorage\(\), '\/feed', \{ actions: \['save'\] \}\)/)
  assert.match(body, /if \(!tap\?\.id\) return/)
  assert.match(body, /await setLiked\(uid, tap\.id, true\)/)
  assert.match(body, /toast\.success\('Saved\. Find it under Saved\.'\)/)
  assert.doesNotMatch(body, /setHidden|hidden:/)
  // An action is never read from the address bar.
  assert.doesNotMatch(feed, /searchParams\.get\('(action|tap|open|save|like)'\)/)
})

test('the search in the address is read in init(); with URL_SYNC off it is then taken out, with it on the address is rewritten in its one form', () => {
  const init = feed.slice(feed.indexOf('async function init()'), feed.indexOf('async function saveRememberedTap()'))
  assert.match(init, /const fromAddress = searchFromParams\(searchParams, hoods\)/)
  // Everything the address names is applied: the filters, the places, the drawn area and the order.
  assert.match(init, /filters: fromAddress\.filters, sort: fromAddress\.sort \|\| \(URL_SYNC \? DEFAULT_SORT : next\.sort\),\n\s*neighborhood_ids: fromAddress\.neighborhoodIds, area: fromAddress\.area, view: next\.view,/)
  // A named place that could not load is said, for a neighborhood or a whole borough.
  assert.match(init, /if \(\(searchParams\.get\('hood'\) \|\| searchParams\.get\('boro'\)\) && hoods\.length === 0\) toast\(/)
  // Off: used once, then cleared, exactly as before.
  assert.match(init, /if \(!URL_SYNC\) \{\n\s*if \(searchParams\.get\('saved'\) \|\| hasSearchParams\(searchParams\)\) setSearchParams\(\{\}, \{ replace: true \}\)\n\s*\}/)
  assert.equal(count(init, /setSearchParams\(/g), 1, 'the only wipe in init() is the one behind !URL_SYNC')
  // On: no wipe. The address is replaced with the one form of the search,
  // unless `apply` or `filters` is still to be handled.
  assert.match(init, /if \(URL_SYNC && !searchParams\.get\('apply'\) && searchParams\.get\('filters'\) !== '1'\) writeAddress\(next, 'replace'\)/)
  assert.ok(init.indexOf("writeAddress(next, 'replace')") > init.indexOf('setCriteria(next)'), 'after the search is settled')
  assert.match(init, /if \(!searchParams\.get\('hood'\)\) next = \{ \.\.\.next, view: searchParams\.get\('map'\) === '1' && mapsEnabled\(\) \? 'map' : 'list' \}/)
  // A restored feed never wins over a saved search or a search from the
  // chat. Over a search written in the address it wins only with URL_SYNC
  // on AND when that search is the very one that was left (back from a Cuna).
  const cache = feed.slice(feed.indexOf('function readCache('), feed.indexOf('const pointsKeyOf ='))
  assert.match(cache, /if \(params\.get\('saved'\) \|\| params\.get\('apply'\)\) return null/)
  assert.match(cache, /if \(hasSearchParams\(params\) && !\(URL_SYNC && sameSearchAddress\(params, c\.criteria, c\.neighborhoods\)\)\) return null/)
  assert.match(feed, /readCache\(uid, searchParams\)/)
  assert.match(feed, /userId: uid, at: Date\.now\(\)/)
})

test('the Feed invariant stands: hiddenIds is set once and frozen, sessionHidden is separate, hasMore is the raw count', () => {
  // setHiddenIds is called in exactly one place: init(), from the rows read once.
  assert.equal(count(feed, /setHiddenIds\(/g), 1)
  assert.match(feed, /const hidden = \(swipeRows \|\| \[\]\)\.filter\(s => s\.hidden\)\.map\(s => s\.listing_id\)\n    setHiddenIds\(hidden\)/)
  assert.match(feed, /const NO_SWIPES = \{ data: \[\], error: null \}/, 'a visitor: an empty list')
  assert.match(feed, /setSessionHidden\(prev => new Set\(prev\)\.add\(listing\.id\)\)/)
  assert.match(feed, /const more = \(data \|\| \[\]\)\.length === PAGE/)
  assert.ok(feed.indexOf('const more = (data || []).length === PAGE') < feed.indexOf('attachPosterContacts(data || [])'), 'before anything is filtered or attached')
  // Every search uses that one frozen list, read through its ref where the
  // function may be an older render's copy (toggleArea keeps the first one).
  assert.match(feed, /if \(refetch\) runSearch\(next, hiddenRef\.current\)/)
  assert.doesNotMatch(feed, /runSearch\(next, hiddenIds\)/)
  assert.match(feed, /const hiddenRef = useRef\(hiddenIds\)\n  hiddenRef\.current = hiddenIds/)
})

test('agents\' contact details are read for a renter only, never for a visitor, a poster or an admin', () => {
  // listing_poster_contacts holds a name, an email and a phone. The tour
  // form is the one thing in Browse that uses them, and only a renter gets it.
  assert.equal(count(feed, /attachPosterContacts\(/g), 1)
  assert.match(feed, /const withContacts = isRenter \? await attachPosterContacts\(data \|\| \[\]\) : \(data \|\| \[\]\)\.map\(l => \(\{ \.\.\.l, profiles: null \}\)\)/)
  assert.match(feed, /\{tourListing && isRenter && \(\n\s*<RequestTour/)
  assert.doesNotMatch(feed, /listing_poster_contacts|hasPosterContact/)
  // The card itself never reads them.
  for (const f of ['src/components/listing/ListingCard.jsx', 'src/lib/listingChips.js', 'src/lib/listingExtras.js']) assert.doesNotMatch(read(f), /\.profiles\b|posterContacts/, f)
})

test('the tab says which page this is: Browse has its own title, Cunas for rent or Cunas for sale', () => {
  assert.match(feed, /document\.title = sale \? 'Cunas for sale in New York City \| Cuna' : 'Cunas for rent in New York City \| Cuna'/)
  assert.doesNotMatch(feed, /document\.title[^\n]*(\/mo|AI\b)/)
})

test('a visitor\'s phone: the Map switch and the floating Ask Cuna button never share a corner', () => {
  const css = read('src/styles/pages/browse.css')
  assert.match(feed, /shell\.fab && 'br-has-fab'/)
  assert.match(css, /\.br-has-fab \.br-viewpill \{ justify-content: flex-start; padding-left: var\(--space-4\); \}/)
  // The map's own mark is lifted clear of the switch, as its credit line is of the button.
  assert.match(css, /\.br-page:not\(\.br-wide\)\.br-has-fab \.br-map \.mapboxgl-ctrl-bottom-left \{ bottom: calc\(var\(--control-h\) \+ var\(--space-6\)\); \}/)
  // A renter on a phone has Ask Cuna in the tab bar, so no floating button and the switch stays centred.
  assert.match(css, /\.br-viewpill \{[^}]*justify-content: center;/)
})

test('the one-time tips keep exactly one anchor each', () => {
  assert.equal(count(feed, /tipIds=\{i === 0 \? FIRST_CARD_TIPS : undefined\}/g), 1)
  // Three tips only: Rent / Buy and the "..." menu no longer carry one.
  assert.equal(count(feed, /tip="feed-rent-buy"/g), 0)
  assert.equal(count(feed, /const SAVE_SEARCH_TIP = \{ 'data-tip': 'feed-save-search' \}/g), 1)
  // One button or the other (wide or narrow), never both on screen.
  assert.match(feed, /wide\n\s*\? <Button [^\n]*\{\.\.\.SAVE_SEARCH_TIP\}>Save search<\/Button>\n\s*: <IconButton [^\n]*\{\.\.\.SAVE_SEARCH_TIP\} \/>/)
  for (const id of ['feed-heart', 'feed-save-search']) assert.equal(feed.split(`'${id}'`).length + feed.split(`"${id}"`).length - 2, 1, id)
  for (const id of ['feed-hide', 'feed-rent-buy']) assert.equal(feed.split(`'${id}'`).length + feed.split(`"${id}"`).length - 2, 0, id)
})

test('a visitor gets the public header with the way back; nobody gets a second bottom bar', () => {
  assert.match(feed, /\{visitor && <PublicHeader next=\{browsePath\(criteria, neighborhoods\)\} \/>\}/)
  assert.match(feed, /import \{ PageHeader, PublicHeader, useShell, useMediaQuery \} from '\.\.\/components\/shell'/)
  // The header is the title alone: Rent / Buy is first in the search bar now.
  assert.match(feed, /<PageHeader title="Browse" back=\{false\} large sticky=\{false\} className="br-head" \/>/)
  assert.doesNotMatch(feed, /TabBar|SideNav/)
})

test('an empty Browse with no filter on: one honest line, never a stand-in', () => {
  assert.match(feed, /<EmptyState title="No Cunas here yet" text="Cuna is new\. The first Cunas are being posted now\.">/)
  // With Ask Cuna on, "Look on other sites too" is the solid button and the alert steps down to outlined.
  assert.match(feed, /\{canSaveSearch && <Button variant=\{bridgeOn \? 'secondary' : 'primary'\} onClick=\{openSave\}>Get alerts<\/Button>\}/)
  // "Cuna is new" is said only when that is the reason: Rent is chosen and
  // no home is held back by a hide. On Buy with nothing for sale, or for a
  // renter who has hidden every home, it would be a guess, so the title only
  // says what is so. The alert button is there either way.
  assert.match(feed, /const heldBack = hiddenIds\.length > 0 \|\| sessionHidden\.size > 0\n  const cunaIsNew = !sale && !heldBack\n/)
  const empty = feed.slice(feed.indexOf(') : listings.length === 0 ? ('), feed.indexOf('<div ref={listRef}'))
  assert.match(empty, /activeCount > 0 \? \(/)
  assert.match(empty, /\) : cunaIsNew \? \(\n[\s\S]*?<EmptyState title="No Cunas here yet"/)
  assert.equal(count(feed, /"Cuna is new\./g), 1, 'on screen once, in the cunaIsNew branch only')
  const neutral = empty.slice(empty.indexOf('<EmptyState title="No Cunas here yet"'))
  assert.match(neutral, /title=\{sale \? 'No Cunas for sale right now' : 'No Cunas for rent right now'\}\n\s*text=\{heldBack \? 'Hidden Cunas are under Saved\.' : undefined\}/)
  assert.equal(count(empty, /<Button variant=\{bridgeOn \? 'secondary' : 'primary'\} onClick=\{openSave\}>Get alerts<\/Button>/g), 2)
  assert.equal(count(empty, /\{exploreLink\}/g), 3, 'every empty screen keeps the quiet way out')
  assert.match(feed, /title="No matches"/, 'with filters on, the older empty state stays')
  assert.match(feed, /<Link to=\{ROUTES\.neighborhoods\} className="br-link">Explore neighborhoods<\/Link>/)
  // No made-up home, photo or number anywhere on the page.
  assert.doesNotMatch(feed, /placeholder\.(png|jpg|svg)|unsplash|stock|sample listing|example listing|<img\b/i)
  assert.doesNotMatch(feed, /—/, 'no em dash')
})

test('the other doors into Browse are open to everyone', () => {
  const listing = read('src/pages/ListingDetail.jsx')
  // A listing that is gone: the homes first, Ask Cuna second, as on the "page not found" screen.
  assert.match(listing, /<Button onClick=\{\(\) => navigate\(ROUTES\.browse\)\}>Browse Cunas<\/Button>\n\s*\{CHAT_ENABLED && <Button variant="secondary" onClick=\{\(\) => navigate\(ROUTES\.ask\)\}>Ask Cuna<\/Button>\}/)
  assert.doesNotMatch(listing, /Explore neighborhoods/)
  assert.match(listing, /<SimilarHomes listing=\{listing\} canBrowse \/>/)

  const pub = read('src/components/public/PublicPage.jsx')
  assert.match(pub, /browse: \{ to: ROUTES\.browse, label: 'Browse Cunas' \},/)
  assert.doesNotMatch(pub, /See neighborhoods/)

  const hood = read('src/pages/Neighborhood.jsx')
  assert.match(hood, /\{rows\.length > SHOWN && <p><Link to=\{browseIn\(hood\.id\)\} className="btn-secondary">See all \{rows\.length\} in Browse<\/Link><\/p>\}/)
  assert.doesNotMatch(hood, /browseAfterSignIn|Sign in to see all/)
  // A neighborhood with no homes: a visitor can open Browse on it and save
  // the search there (it asks for an account and keeps the place). A poster cannot save one.
  assert.match(hood, /const canSaveHere = next\.renter \|\| next\.signedOut\n/)
  assert.match(hood, /\{canSaveHere\n\s*\? <Link to=\{browseIn\(hood\.id\)\} className="btn-secondary btn-brand">Save a search<\/Link>/)
  assert.doesNotMatch(hood, /\{next\.renter\n\s*\? <Link to=\{browseIn/)

  const notFound = read('src/pages/NotFound.jsx')
  assert.match(notFound, /<Link to=\{ROUTES\.browse\} className="btn-primary">Browse Cunas<\/Link>/)
  assert.equal(count(notFound, /btn-primary/g), 1, 'one solid button')
  assert.match(notFound, /\{CHAT_ENABLED && <Link to=\{ROUTES\.ask\} className="btn-secondary">Ask Cuna<\/Link>\}/)
  assert.ok(notFound.indexOf('Browse Cunas') < notFound.indexOf('Ask Cuna</Link>'), 'the homes come first')
  // A renter's home IS Browse: no second button to the same place.
  assert.match(notFound, /\{home !== ROUTES\.browse && <Link to=\{home\} className="btn-secondary">\{user \? 'Go home' : 'Go to the front page'\}<\/Link>\}/)

  // Ask Cuna's "used up for today" row points everyone but a poster to Browse.
  const chat = read('src/components/chat/ChatView.jsx')
  const steps = chat.slice(chat.indexOf('function NextSteps('), chat.indexOf('function Answer('))
  assert.match(steps, /if \(signedIn && role === 'poster'\) return null/)
  assert.match(steps, /\{!signedIn && !paused && <Button size="sm" onClick=\{onSignIn\}>Sign up<\/Button>\}\n\s*<Link className="btn-text btn-sm" to=\{ROUTES\.browse\} onClick=\{closePanel\}>Browse Cunas<\/Link>/)
  assert.doesNotMatch(steps, /ROUTES\.neighborhoods|signedIn\n?\s*\?/)
})

test('the Browse map: a tap closes an open pin card first, and only a filter search moves the map', () => {
  const area = feed.slice(feed.indexOf('const toggleArea = useCallback('), feed.indexOf('function clearAreas()'))
  assert.match(area, /if \(peekIdRef\.current\) \{ setPeekId\(null\); mapApi\.current\?\.select\(null\); return \}/)
  assert.ok(area.indexOf('peekIdRef.current') < area.indexOf('applyCriteria('), 'the card closes before any search')
  // Tapping a neighborhood, drawing an area and clearing them never refit.
  assert.doesNotMatch(area, /refit/)
  // MAP_TAP only says what a tap does to the address (rewritten in place); it carries no refit.
  assert.match(feed, /const MAP_TAP = \{ address: 'replace' \}\n/)
  assert.match(area, /applyCriteria\(\{ neighborhoodIds: next \}, MAP_TAP\)/)
  assert.match(feed, /function clearAreas\(\) \{ applyCriteria\(\{ neighborhoodIds: \[\], area: null \}, MAP_TAP\) \}/)
  assert.match(feed, /onAreaChange=\{polygon => applyCriteria\(\{ area: polygon \}, MAP_TAP\)\}/)
  assert.match(feed, /if \(refit && pointsKeyOf\(next\) !== pointsKey\.current\) mapApi\.current\?\.refit\(\)\n\s*if \(refetch\) runSearch\(/)
  // A search made with the bar (a filter, a place, Rent / Buy) does move the map.
  assert.match(feed, /onChange=\{\(patch\) => applyCriteria\(patch, \{ refit: true \}\)\}/)
  assert.match(read('src/components/FeedMap.jsx'), /refit\(\) \{ fittedRef\.current = false; refitAsked\.current = true \}/)
  // A saved search opens on the list like any /feed; the address decides the view.
  assert.doesNotMatch(feed, /\? 'map' : next\.view/)
})

test('Rent / Buy is drawn once, by the search bar: not in the Filters sheet, not in the page header', () => {
  const sheet = read('src/components/FilterSheet.jsx')
  assert.doesNotMatch(sheet, /Looking to|LISTING_TYPES|Segmented/)
  assert.match(sheet, /listing_type: d\.listing_type/, 'Reset still keeps Rent / Buy')
  // Browse draws no switch and no sheet of its own: both are the bar's.
  assert.doesNotMatch(feed, /Segmented|LISTING_TYPES|setListingType|<FilterSheet|filtersOpen/)
  assert.equal(count(read('src/components/search/SearchBar.jsx'), /<Segmented label="Rent or buy"/g), 1)
})

test('Ask Cuna paused for everyone: no Sign up offered; a cut-off answer says so', () => {
  const ring = read('src/components/chat/UsageRing.jsx')
  assert.match(ring, /usedUp, paused: Boolean\(usage\.paused\)/)
  assert.match(ring, /usage\.paused \? 'Ask Cuna is paused for today\.'/)
  assert.match(ring, /\{!chat\?\.signedIn && !usage\.paused && <Button/)
  const view = read('src/components/chat/ChatView.jsx')
  assert.equal(count(view, /<NextSteps /g), 1, 'the buttons show once, above the message box')
  assert.match(view, /m\.cutOff && <div className="ck-fine ck-after">Cuna could not finish this answer\. Ask again whenever you like\.<\/div>/)
  const context = read('src/context/ChatContext.jsx')
  assert.match(context, /cutOff: \(!stopped && Boolean\(failed\)\) \|\| undefined/)
  // A reopened chat drops confirmation cards, and says when it cannot open.
  assert.match(context, /cards: \(m\.cards \|\| \[\]\)\.filter\(c => c\?\.type !== 'action'\)/)
  assert.match(context, /toast\.error\('Could not open that chat\. Please try again\.'\)/)
  // The small Ask Cuna box keeps a question typed while Cuna is answering.
  assert.match(read('src/components/chat/AskCunaLauncher.jsx'), /if \(v && chat\.busy\) chat\.setDraft\(v\)\n\s*else if \(v\) chat\.send\(v, \{ listingId \}\)/)
  assert.match(read('src/components/chat/ChatCards.jsx'), /loading \|\| !profileChecked \|\| profileError \? null : <Link className="btn-secondary btn-sm" to=\{ROUTES\.profile\} onClick=\{closePanel\}>Finish your profile<\/Link>/)
})
