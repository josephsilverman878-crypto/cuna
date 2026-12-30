// Navigation: every destination has ONE name and ONE path, here. The tab
// bar, the sidebar and the page headers all read this file, so the same
// place is never called two different things.
//
// Pure on purpose (no React, no import.meta.env, no icons): the flags are
// passed in, and `icon` is a key that src/components/shell/NavIcon.jsx turns
// into a picture. That keeps this file testable: npm run test:design.

// Set to true when the /what-cuna-does page exists. Until then no link to
// it is shown anywhere.
export const WHAT_CUNA_DOES_READY = true

export const ROUTES = {
  ask: '/ask',
  browse: '/feed',
  // The header's two main links: Browse with the search in the address, the
  // way searchHref() in src/lib/landingContent.js writes it (a test keeps
  // the two in step). Browse reads it with searchFromParams().
  rent: '/feed?type=rent',
  buy: '/feed?type=sale',
  map: '/feed?map=1',
  saved: '/history',
  // Saved's two other views, each with its own address (SwipeHistory.jsx).
  savedSearches: '/history?view=searches',
  savedHidden: '/history?view=hidden',
  inbox: '/inbox',
  updates: '/inbox?tab=updates',
  // A poster's Inbox: tour requests and questions, then conversations.
  requests: '/inbox?tab=requests',
  inboxMessages: '/inbox?tab=messages',
  alerts: '/alerts',
  profile: '/profile',
  dashboard: '/dashboard',
  listings: '/dashboard?tab=listings',
  post: '/post-listing',
  team: '/team',
  demand: '/demand',
  bulk: '/bulk',
  admin: '/admin',
  help: '/help',
  whatCunaDoes: '/what-cuna-does',
  forBrokers: '/for-brokers',
  neighborhoods: '/neighborhoods',
  market: '/market',
  terms: '/terms',
  privacy: '/privacy',
  login: '/login',
  register: '/register',
  registerPro: '/register/pro',
  // "Add your photos": where the button in a lead email to an agent who is
  // not on Cuna lands (src/pages/Claim.jsx, behind VITE_OUTSIDE_CLAIM_ENABLED).
  // Never in a menu, a footer or the sitemap, and not indexed (vercel.json).
  claim: '/claim',
}

// label: the name used everywhere. short: the same place on a phone tab,
// where there is room for one word.
// /inbox has ONE name for everyone: "Inbox". A renter's holds messages and
// updates under one unread number; a poster's holds tour requests and
// questions ("Requests") and conversations ("Messages") together (their
// alerts keep their own page and bell). There is no "Leads" or "Messages"
// place any more: /leads and /messages redirect (REDIRECTS below).
export const DEST = {
  ask: { key: 'ask', label: 'Ask Cuna', path: ROUTES.ask, icon: 'ask' },
  newChat: { key: 'newChat', label: 'New chat', path: ROUTES.ask, icon: 'newChat', action: 'newChat' },
  browse: { key: 'browse', label: 'Browse', path: ROUTES.browse, icon: 'browse' },
  // The header's main links (topLinks). Both are Browse, for rent or for sale.
  // `kind`: the link changes only Rent / Buy and keeps the rest of the
  // person's search (KIND_ONLY below).
  rent: { key: 'rent', label: 'Rent', path: ROUTES.rent, icon: 'browse', kind: 'rent' },
  buy: { key: 'buy', label: 'Buy', path: ROUTES.buy, icon: 'browse', kind: 'sale' },
  // A renter's saved homes, saved searches and recently viewed homes.
  saved: { key: 'saved', label: 'Saved', path: ROUTES.saved, icon: 'saved' },
  inbox: { key: 'inbox', label: 'Inbox', path: ROUTES.inbox, icon: 'inbox', count: 'inbox' },
  alerts: { key: 'alerts', label: 'Alerts', path: ROUTES.alerts, icon: 'alerts', count: 'alerts' },
  profile: { key: 'profile', label: 'Profile', path: ROUTES.profile, icon: 'profile' },
  dashboard: { key: 'dashboard', label: 'Dashboard', path: ROUTES.dashboard, icon: 'dashboard' },
  listings: { key: 'listings', label: 'Your Cunas', short: 'Cunas', path: ROUTES.listings, icon: 'listings' },
  post: { key: 'post', label: 'Post your Cuna', short: 'Post', path: ROUTES.post, icon: 'post' },
  team: { key: 'team', label: 'Team', path: ROUTES.team, icon: 'team' },
  demand: { key: 'demand', label: 'Demand', path: ROUTES.demand, icon: 'demand' },
  bulk: { key: 'bulk', label: 'Bulk upload', path: ROUTES.bulk, icon: 'bulk' },
  admin: { key: 'admin', label: 'Admin', path: ROUTES.admin, icon: 'admin' },
  help: { key: 'help', label: 'Help', path: ROUTES.help, icon: 'help' },
  whatCunaDoes: { key: 'whatCunaDoes', label: 'What can Cuna do?', path: ROUTES.whatCunaDoes, icon: 'info' },
  neighborhoods: { key: 'neighborhoods', label: 'Neighborhoods', path: ROUTES.neighborhoods, icon: 'neighborhoods' },
  market: { key: 'market', label: 'Market', path: ROUTES.market, icon: 'market' },
  // The page that explains posting on Cuna, with its own "Post your Cuna" button.
  listProperty: { key: 'listProperty', label: 'List a property', path: ROUTES.forBrokers, icon: 'listings' },
}

const pick = (...keys) => keys.filter(Boolean).map(k => DEST[k])

// The phone tab bar. A renter: Browse, Saved, Inbox, Ask Cuna (no Ask Cuna
// while the chat is off, since /ask does not exist). Browse is first because
// it is a renter's home. Profile is not a renter's tab; it is the round
// button at the top right (headerButton below).
// A poster has the same five places on a phone and on a desktop:
// Dashboard, Your Cunas ("Cunas" on a phone tab), Post, Inbox, Profile (POSTER_PLACES). Everything else
// a poster has is behind the Dashboard's "More" (posterMoreItems), and Ask
// Cuna is the floating button.
const POSTER_PLACES = ['dashboard', 'listings', 'post', 'inbox', 'profile']
export function tabItems({ role, chat = false } = {}) {
  if (role === 'poster') return pick(...POSTER_PLACES)
  return pick('browse', 'saved', 'inbox', chat && 'ask')
}

// The desktop sidebar, top to bottom. The chat list follows these, with its
// own small "New chat" button (DEST.newChat) beside the heading.
// A renter's list is the tab bar's, in the same order: Browse, Saved, Inbox,
// Ask Cuna. Ask Cuna is a plain item like the others (no item is `primary`).
// A poster's is the same five as the tab bar; an admin also keeps Admin.
export function sideItems({ role, chat = false, isAdmin = false } = {}) {
  if (role === 'poster') return pick(...POSTER_PLACES, isAdmin && 'admin')
  return pick('browse', 'saved', 'inbox', chat && 'ask', isAdmin && 'admin')
}

// The Dashboard's one quiet "More" menu: the poster tools that are not one
// of the five places. On a phone an admin's Admin is here too (the tab bar
// has no room for it; on a desktop it is in the sidebar).
export function posterMoreItems({ isAdmin = false, side = false } = {}) {
  return pick('team', 'demand', 'bulk', 'alerts', isAdmin && !side && 'admin')
}

// The header: the desktop top bar (TopBar.jsx: a renter and a signed-out
// visitor; a poster and an admin keep the sidebar, see shellMode) and the
// phone visitor header (PublicHeader.jsx). 64px, white, one hairline.
//   left:   the logo, then Rent and Buy as the main links, then Neighborhoods
//           (Market is in the footer, not here)
//   middle: one bar that asks Cuna a question (headerBar below)
//   right:  a renter's Saved, Inbox (the one unread number) and the round
//           Profile button; a visitor's Sign in and "Sign up" (authLinks()).
// Where there is no room for all of it (a phone, a narrow desktop) Rent and
// Buy stay beside the logo and one menu holds the rest (headerMenu below).
export function topLinks() {
  return pick('rent', 'buy', 'neighborhoods')
}
// The header's Rent and Buy are written as a search in the address
// (/feed?type=rent), so they work as plain links, opened in a new tab or
// read by a crawler. Pressed inside the app they mean less than that: "show
// me rentals" (or homes for sale), with the rest of the search left as it
// is. The two headers pass this as the link's `state`, and Browse
// (src/pages/Feed.jsx) then changes only the kind: the neighborhoods, beds
// and the rest stay, and pressing the link that is already lit changes
// nothing. Without it (a typed or shared address) Browse applies exactly
// what the address names, as before.
export const KIND_ONLY = Object.freeze({ kindOnly: true })
export function linkState(item) {
  return item?.kind ? KIND_ONLY : undefined
}
export function isKindOnly(state) {
  return Boolean(state && state.kindOnly === true)
}
// `chat` is still accepted (the callers pass it) but Ask Cuna is not an item
// here any more: it is the bar in the middle.
// A visitor on a wide desktop keeps "List a property" as a quiet link beside
// Sign in (`roomy`: 1000px and wider); where there is less room it is in the
// menu instead (headerMenu). Never both.
export function topActions({ signedIn = false, roomy = false } = {}) {
  if (signedIn) return pick('saved', 'inbox', 'profile')
  return roomy ? pick('listProperty') : []
}

// The header's one menu, top to bottom. `links` are the main links that did
// not fit in the bar (Neighborhoods, on a phone and a narrow desktop).
// A signed-in person: their own places, when the bar does not already show
// them (`own`). A visitor: "List a property", the way to the agents' page
// wherever the bar has no room for it as a link (`listInBar` says the bar
// shows it: the wide desktop, topActions); the header adds Sign in and
// Sign up under it where the bar has no room for them.
export function headerMenu({ signedIn = false, role, links = true, own = true, listInBar = false } = {}) {
  const mine = role === 'poster' ? ['dashboard', 'post', 'inbox', 'profile'] : ['saved', 'inbox', 'profile']
  return pick(links && 'neighborhoods', ...(signedIn ? (own ? mine : []) : [!listInBar && 'listProperty']))
}

// What the bar in the middle of the header is.
//   'ask'     the Ask Cuna bar: what is typed goes into the one shared
//             conversation and Ask Cuna opens (src/components/shell/AskBar.jsx)
//   'search'  with the chat off there is no /ask, so it is the quick search
//             (an address or a neighborhood), as before: never a dead box
//   null      nothing: on the front page, whose hero already has an Ask Cuna
//             box, and on a full chat screen (`inlineChat`), which is itself
//             the place to type. Never two Ask Cuna inputs stacked.
// The Inbox also sets `inlineChat`, only to keep the floating button off its
// message box. It is not a chat screen, so the bar stays there: it is the
// one way to Ask Cuna from a renter's Inbox on a desktop.
export function headerBar({ chat = false, pathname = '', inlineChat = false } = {}) {
  if (!chat) return 'search'
  if (pathname === '/') return null
  if (inlineChat && !under(pathname, ROUTES.inbox)) return null
  return 'ask'
}

// Where the quick search is drawn when the header has it (headerBar() says
// 'search'; src/components/shell/QuickSearch.jsx). The desktop top bar has
// the box ('bar'; under 1100px the component shows its icon instead). The
// phone visitor header has the icon that opens the sheet ('sheet'). A
// page's own header has none: null. A signed-in phone has no logo header at
// all, so no quick search.
export function quickSearchSpot({ bar } = {}) {
  if (bar === 'top') return 'bar'
  if (bar === 'public') return 'sheet'
  return null
}

// Which link of the header is lit. Rent and Buy are both Browse: Buy when
// the address says type=sale, otherwise Rent. Neither is lit on an inner
// page (a listing can be either kind). /neighborhoods lights Neighborhoods.
export function topActiveKey(items = [], pathname = '', search = '') {
  const hits = items.filter(i => topIsActive(i, pathname, search))
  return hits[0]?.key || null
}

// Is this item of the top bar the page being shown? As isActive(), except
// on the pages the top bar has no link for and that belong to none of its
// places: the market page and "What can Cuna do?" (both are footer links
// there). Nothing in the bar is lit on those.
const TOP_UNLIT = [ROUTES.market, ROUTES.whatCunaDoes]
export function topIsActive(item, pathname = '', search = '', opts) {
  if (TOP_UNLIT.some(p => pathname === p || pathname.startsWith(p + '/'))) return false
  return isActive(item, pathname, search, opts)
}

// A visitor's Sign in and Sign up links in the top bar. Both come back to
// the page they were on (?next=, the address with its search), except from
// the front page. On the agents' page "Sign up" opens the agent sign-up.
export function authLinks(pathname = '', search = '') {
  const here = pathname + (search || '')
  const back = pathname && pathname !== '/' ? `?next=${encodeURIComponent(here)}` : ''
  const register = pathname === ROUTES.forBrokers ? ROUTES.registerPro : ROUTES.register + back
  return { login: ROUTES.login + back, register }
}

// The bottom of the sidebar. A renter: Profile, Help. Anyone else: "What
// can Cuna do?" and Help (their Profile is in the list above).
export function footerItems(role) {
  if (role === 'renter') return pick('profile', 'help')
  return pick(WHAT_CUNA_DOES_READY && 'whatCunaDoes', 'help')
}

// Small print links under the sidebar. A renter gets the two legal pages
// only: Browse has its own "Explore neighborhoods" row.
export function legalLinks(role) {
  const legal = [{ label: 'Terms', path: ROUTES.terms }, { label: 'Privacy', path: ROUTES.privacy }]
  if (role === 'renter') return legal
  return [{ label: 'Neighborhoods', path: ROUTES.neighborhoods }, { label: 'Market', path: ROUTES.market }, ...legal]
}
// The full list under its old name, for the signed-out chat page.
export const LEGAL_LINKS = legalLinks()

// The round button at the far right of a page header. A poster gets the
// alerts bell, on a phone AND on a desktop: Alerts is not in their menu any
// more (it is under the Dashboard's More), so the bell is where unread
// alerts show. A renter gets Profile on a phone (there is a tab bar),
// except on the Profile page itself. 'profile', 'bell' or null.
export function headerButton({ role, tabs = false, pathname = '' } = {}) {
  if (role === 'poster') return 'bell'
  if (!tabs) return null
  if (role === 'renter') return pathname === ROUTES.profile ? null : 'profile'
  return null
}

// The ONE unread number on a renter's Inbox: conversations with something
// new (my_unread_conversations), the same for agents who are not on Cuna,
// and unread rows of `notifications`, added here in the browser. Messages
// never go into `notifications`, so nothing is counted twice.
// A poster's Inbox number is unread conversations only (pass role): their
// notifications are the Alerts page with its own bell (in every page
// header, headerButton), and new tour requests are not counted here
// because no shell query loads them: the Inbox page itself shows that
// number on its "Requests" switch, and the Dashboard says it too.
export function inboxCount({ role, messages = 0, outside = 0, alerts = 0 } = {}) {
  const n = (v) => Math.max(0, Math.floor(Number(v) || 0))
  if (role === 'poster') return n(messages) + n(outside)
  return n(messages) + n(outside) + n(alerts)
}

// What the /inbox page holds. A renter: Messages and Updates, or Updates
// alone while messaging is off (the page never names a feature that is
// off). The tour requests and questions a renter SENT are listed at the top
// of Updates (src/components/inbox/RequestsSection.jsx); they are not a
// section of their own. A poster: Requests (tour requests and questions) and Messages, or
// Requests alone while messaging is off.
export function inboxSections({ role, messaging = false } = {}) {
  if (role === 'poster') return messaging ? ['requests', 'messages'] : ['requests']
  return messaging ? ['messages', 'updates'] : ['updates']
}
export const INBOX_SECTION_LABELS = { requests: 'Requests', messages: 'Messages', updates: 'Updates' }

// Which section an Inbox with two opens on: the one asked for in the
// address (?tab=updates, ?tab=requests, ?tab=messages), else the first, or
// the second when only the second has something new. A renter: Messages,
// or Updates when only updates are unread, or when there is no conversation
// at all (`conversations` is 0), since the requests a renter sent are listed
// under Updates. A poster: Requests, or Messages
// when a conversation is unread and no request is new (`newRequests`,
// which the Inbox page gets from LeadInbox's onCounts).
export function inboxOpensOn({ sections = [], asked = '', unreadMessages = 0, unreadUpdates = 0, newRequests = 0, conversations } = {}) {
  if (sections.includes(asked)) return asked
  if (sections.length < 2) return sections[0] || null
  if (sections[0] === 'requests') return newRequests <= 0 && unreadMessages > 0 && sections.includes('messages') ? 'messages' : 'requests'
  return unreadMessages <= 0 && (unreadUpdates > 0 || conversations === 0) && sections.includes('updates') ? 'updates' : sections[0]
}

// Old addresses that still land somewhere (src/main.jsx draws one
// <Navigate> per row; tests/design-nav.test.mjs reads this table).
//   /leads, /messages       the Inbox is the one place for both
//   /application            the rental application is hidden for now
//   /new-to-ny/classic,
//   /new-to-ny/results      the old neighborhood quiz is gone
export const REDIRECTS = [
  { from: '/leads', to: ROUTES.requests },
  { from: '/messages', to: ROUTES.inbox },
  { from: '/application', to: ROUTES.profile },
  { from: '/new-to-ny/classic', to: '/new-to-ny' },
  { from: '/new-to-ny/results', to: '/new-to-ny' },
  { from: '/swipe', to: ROUTES.browse },
  { from: '/matches', to: ROUTES.saved },
]
export function redirectFor(pathname = '') {
  return REDIRECTS.find(r => r.from === pathname)?.to || null
}

// /new-to-ny: Ask Cuna's neighborhoods mode with the chat on, the older
// guide when only that AI feature is on, otherwise the neighborhoods page.
export function newToNyShows({ chat = false, guide = false } = {}) {
  return chat ? 'chat' : guide ? 'guide' : 'redirect'
}

// Saved (/history): the homes a renter saved and the homes viewed on this
// device, with the Homes / Searches switch (saved searches are managed
// there; alert emails link to it) and hidden homes behind one small link.
// Tour requests and conversations live in the Inbox, not here.
export const SAVED_SUBTITLE = 'Cunas and searches you saved'

// A signed-in person who opens a page made for the other kind of account
// (a renter on /post-listing or /register/pro, a poster on /history) is
// told why, with one button home, instead of being sent away in silence.
// `pageRole` is the role the page is for.
export function wrongAccount(pageRole) {
  if (pageRole === 'poster') {
    return {
      title: 'This page is for agent or owner accounts',
      text: 'You are signed in with a renter account. To post Cunas, sign out and create an agent or owner account.',
      action: { label: `Go to ${DEST.browse.label}`, path: homePath('renter') },
    }
  }
  return {
    title: 'This page is for renter accounts',
    text: 'You are signed in with an agent or owner account.',
    action: { label: `Go to ${DEST.dashboard.label}`, path: homePath('poster') },
  }
}

// Where "home" is for each kind of person. Also where the back arrow goes
// when there is no page to go back to. A renter's home is Browse, with the
// chat on or off (`chat` is kept for the callers that pass it).
export function homePath(role, chat = false) {
  if (role === 'poster') return ROUTES.dashboard
  if (role === 'renter') return ROUTES.browse
  return '/'
}

// Is this item the page being shown? `search` is location.search.
// An inner page lights the place it belongs to, so the bar always says
// where you are: a listing, a building, an agent, a brokerage, a
// neighborhood and the market page belong to Browse (the map is Browse too).
// "What can Cuna do?" lights Ask Cuna, except for a poster, whose sidebar
// has that page as its own item (pass { role }). /alerts lights a renter's
// Inbox (their updates live there); a poster's Alerts is its own page.
export function isActive(item, pathname = '', search = '', { role } = {}) {
  const q = new URLSearchParams(search)
  const inside = (...bases) => bases.some(b => pathname === b || pathname.startsWith(b + '/'))
  switch (item.key) {
    case 'ask': case 'newChat': return inside('/ask', '/new-to-ny') || (role !== 'poster' && pathname === ROUTES.whatCunaDoes)
    case 'rent': return pathname === ROUTES.browse && q.get('type') !== 'sale'
    case 'buy': return pathname === ROUTES.browse && q.get('type') === 'sale'
    case 'browse': return inside('/feed', '/listing', '/building', '/agent', '/brokerage', '/neighborhoods', '/market')
    case 'inbox': return role === 'poster' ? inside('/inbox') : inside('/inbox', '/alerts')
    case 'neighborhoods': return inside('/neighborhoods')
    case 'market': return inside('/market')
    case 'dashboard': return pathname === '/dashboard' && q.get('tab') !== 'listings'
    case 'listings': return (pathname === '/dashboard' && q.get('tab') === 'listings') || pathname.startsWith('/edit-listing/')
    case 'profile': return pathname === '/profile'
    default: return pathname === item.path
  }
}

// "3", "9+", or '' for nothing to show.
export function countLabel(n, max = 9) {
  const v = Math.floor(Number(n) || 0)
  if (v <= 0) return ''
  return v > max ? `${max}+` : String(v)
}

const under = (pathname, base) => pathname === base || pathname.startsWith(base + '/')

// Quiet pages: signing in, signing up, password and email links. No tab
// bar, no sidebar, no floating button.
export const QUIET_PATHS = ['/login', '/register', '/register/pro', '/forgot-password', '/reset-password', '/auth/callback', '/auth/confirm']
export function isQuietPath(pathname = '') {
  return QUIET_PATHS.some(p => under(pathname, p))
}

// Pages anyone can open without finishing their profile (src/main.jsx).
// A listing is not one of them: someone who signed up with Google from a
// listing picks a role first, then lands back on it. Visitors are not asked.
export const PUBLIC_PATHS = ['/ask', '/for-brokers', '/reset-password', '/terms', '/privacy', '/new-to-ny', '/help', '/what-cuna-does', '/market', '/neighborhoods', '/auth/callback', '/auth/confirm', '/claim']
export const PUBLIC_PREFIXES = ['/agent/', '/brokerage/', '/building/', '/neighborhoods/']
export function isPublicPath(pathname = '') {
  return PUBLIC_PATHS.includes(pathname) || PUBLIC_PREFIXES.some(p => pathname.startsWith(p))
}

// Signed in but no profile row yet: the "finish your profile" screen shows
// instead of the page (on every page that is not public).
export function needsCompleteProfile({ user, profile, pathname = '' } = {}) {
  return Boolean(user) && !profile && !isPublicPath(pathname)
}

// Which kind of account a page is for (the role on its ProtectedRoute in
// main.jsx, plus the agent sign-up door). null: any account. Keep in step
// with main.jsx.
const RENTER_PAGES = ['/history']
const POSTER_PAGES = ['/dashboard', '/post-listing', '/team', '/demand', '/bulk', '/get-verified', '/register/pro']
export function pageRoleFor(pathname = '') {
  const on = (list) => list.some(p => pathname === p || pathname.startsWith(p + '/'))
  if (on(RENTER_PAGES)) return 'renter'
  if (on(POSTER_PAGES) || pathname.startsWith('/edit-listing/')) return 'poster'
  return null
}
// Where "All set!" on the finish-your-profile screen goes. It was drawn in
// place of the page asked for, so it stays there when that page is for the
// role just picked (or for anyone); otherwise "/" sends each kind of account
// to its own home, never to the wrong-account page.
export function afterCompleteProfile(pathname = '', role) {
  const want = pageRoleFor(pathname)
  return !want || want === role ? 'stay' : '/'
}

// Pages with their own action bar along the bottom. The shell lifts the
// floating Ask Cuna button above it (--page-bar-h). These heights are only
// the starting guess, used until the page's bar reports its real height
// (useBottomBarRef() from the shell). The listing page is NOT here: its bar
// is not there while the listing loads or when it is not found, and when it
// is there it says how tall it is (StickyActionBar, useBottomBar). A guess
// would only lift the button over an empty page.
export const PAGE_BAR_HEIGHT = 72
export const PAGE_BARS = [['/post-listing', PAGE_BAR_HEIGHT], ['/edit-listing/', PAGE_BAR_HEIGHT]]
export const PAGE_BAR_PREFIXES = PAGE_BARS.map(([p]) => p)
export function pageBarHeight(pathname = '') {
  const hit = PAGE_BARS.find(([p]) => pathname.startsWith(p))
  return hit ? hit[1] : 0
}

// A phone hides the tab bar inside one conversation, so the keyboard and
// the message box have the whole screen (the back arrow returns to the list).
export function hidesTabBar(pathname = '') {
  return pathname.startsWith('/inbox/')
}

// Where the floating Ask Cuna button stays away:
//   - the quiet pages;
//   - inside one conversation (/inbox/<id>): the Send button lives in that
//     corner and own messages line up on that side;
//   - /admin and the inbox on a desktop, where the sidebar beside them
//     already has Ask Cuna (`side`). A poster's sidebar has no Ask Cuna
//     item, so shellMode passes side: false for a poster and the button
//     stays;
//   - on a desktop wherever the top bar shows its Ask Cuna bar (shellMode):
//     the bar is the way in, so the button would only say it twice.
// On a phone the inbox list and /admin keep the button unless the tab bar
// has an Ask Cuna tab, so Ask Cuna stays one press away.
export function fabHiddenOn(pathname = '', { side = false } = {}) {
  if (isQuietPath(pathname) || pathname.startsWith('/inbox/')) return true
  return side && (under(pathname, '/admin') || under(pathname, '/inbox'))
}

// Who gets the sidebar on a desktop: a poster and an admin (their lists are
// long, and the poster tools live there). Everyone else signed in, and a
// signed-out visitor, gets the top bar, as on the big listing sites.
export function usesSidebar(profile) {
  return profile?.role === 'poster' || Boolean(profile?.is_admin)
}

// What the shell shows. One pure decision so it can be tested.
//   chrome: signed-in shell navigation (the tab bar, the sidebar or the top bar)
//   side:   the desktop sidebar (a poster, an admin)
//   top:    the desktop top bar (a renter; a signed-out visitor too, whose
//           pages then draw no PublicHeader of their own)
//   tabs:   the phone tab bar        fab: the floating Ask Cuna button
//   askInTop: the top bar is showing its Ask Cuna bar (then no button
//           while that bar is on screen)
//   fabLater: the button is held back only because of that bar. The bar
//           scrolls away with the page, so the button comes back once it
//           has (fabShows below).
// A visitor's top bar waits for the sign-in check (`loading`), and someone
// signed in with no profile yet keeps the public header (it has their
// "Finish your profile" link), so no Sign in link is shown to them.
export function shellMode({ user, profile, loading = false, pathname = '', desktop = false, chat = false, inlineChat = false } = {}) {
  const quiet = isQuietPath(pathname) || needsCompleteProfile({ user, profile, pathname })
  const signedIn = Boolean(user && profile)
  const chrome = signedIn && !loading && !quiet
  const side = chrome && desktop && usesSidebar(profile)
  const visitorTop = !user && !loading && !quiet && desktop
  const top = (chrome && desktop && !side) || visitorTop
  const tabs = chrome && !desktop && !hidesTabBar(pathname)
  const tabList = chrome ? tabItems({ role: profile?.role, chat }) : []
  const askInTabs = tabs && tabList.some(t => t.key === 'ask')
  // Is Ask Cuna already an item of the desktop navigation? Not for a poster.
  const askInNav = (side || top) && profile?.role !== 'poster'
  // The top bar's own Ask Cuna bar: the floating button is not needed beside it.
  const askInTop = top && headerBar({ chat, pathname, inlineChat }) === 'ask'
  const allowed = chat && !quiet && !loading && !inlineChat && !fabHiddenOn(pathname, { side: askInNav }) && !askInTabs
  const fab = allowed && !askInTop
  const fabLater = allowed && askInTop
  return { quiet, chrome, side, top, tabs, fab, fabLater, askInTabs, askInTop }
}

// The phone visitor header (PublicHeader.jsx) draws its Ask Cuna row only for
// someone with no shell navigation around the page. A signed-in person there
// (a poster beside the sidebar, a renter over the tab bar) already has their
// own way to Ask Cuna, so the row would be a second one.
export function publicAskRow({ chrome = false, chat = false, pathname = '', inlineChat = false } = {}) {
  return !chrome && headerBar({ chat, pathname, inlineChat }) === 'ask'
}

// Is the floating Ask Cuna button on screen right now? One Ask Cuna entry at
// a time: while a header's Ask Cuna bar is in view (the desktop top bar, or
// the phone visitor header's row: `rowAsk`) the button stays away, and it
// comes back once the page has scrolled that header out of view (`scrolled`),
// so Ask Cuna is one press away at any scroll position.
export function fabShows(mode = {}, { rowAsk = false, scrolled = false } = {}) {
  if (scrolled) return Boolean(mode.fab || mode.fabLater)
  return Boolean(mode.fab) && !rowAsk
}
