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
  map: '/feed?map=1',
  saved: '/history',
  // Saved's two other views, each with its own address (SwipeHistory.jsx).
  savedSearches: '/history?view=searches',
  savedHidden: '/history?view=hidden',
  messages: '/inbox',
  inbox: '/inbox',
  updates: '/inbox?tab=updates',
  alerts: '/alerts',
  profile: '/profile',
  dashboard: '/dashboard',
  listings: '/dashboard?tab=listings',
  post: '/post-listing',
  leads: '/leads',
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
}

// label: the name used everywhere. short: the same place on a phone tab,
// where there is room for one word.
// /inbox has two names on purpose, one per role: a renter's "Inbox" holds
// messages and updates under one unread number; a poster's "Messages" holds
// conversations only (their alerts keep their own page and bell).
export const DEST = {
  ask: { key: 'ask', label: 'Ask Cuna', path: ROUTES.ask, icon: 'ask' },
  newChat: { key: 'newChat', label: 'New chat', path: ROUTES.ask, icon: 'newChat', action: 'newChat' },
  browse: { key: 'browse', label: 'Browse', path: ROUTES.browse, icon: 'browse' },
  // A renter's hub: saved homes, homes viewed, messages and tour requests
  // (savedSections() below).
  saved: { key: 'saved', label: 'Saved', path: ROUTES.saved, icon: 'saved' },
  inbox: { key: 'inbox', label: 'Inbox', path: ROUTES.inbox, icon: 'inbox', count: 'inbox' },
  messages: { key: 'messages', label: 'Messages', path: ROUTES.messages, icon: 'messages', count: 'messages' },
  alerts: { key: 'alerts', label: 'Alerts', path: ROUTES.alerts, icon: 'alerts', count: 'alerts' },
  profile: { key: 'profile', label: 'Profile', path: ROUTES.profile, icon: 'profile' },
  dashboard: { key: 'dashboard', label: 'Dashboard', path: ROUTES.dashboard, icon: 'dashboard' },
  listings: { key: 'listings', label: 'Listings', path: ROUTES.listings, icon: 'listings' },
  post: { key: 'post', label: 'Post a listing', short: 'Post', path: ROUTES.post, icon: 'post' },
  leads: { key: 'leads', label: 'Leads', path: ROUTES.leads, icon: 'leads' },
  team: { key: 'team', label: 'Team', path: ROUTES.team, icon: 'team' },
  demand: { key: 'demand', label: 'Demand', path: ROUTES.demand, icon: 'demand' },
  bulk: { key: 'bulk', label: 'Bulk upload', path: ROUTES.bulk, icon: 'bulk' },
  admin: { key: 'admin', label: 'Admin', path: ROUTES.admin, icon: 'admin' },
  help: { key: 'help', label: 'Help', path: ROUTES.help, icon: 'help' },
  whatCunaDoes: { key: 'whatCunaDoes', label: 'What can Cuna do?', path: ROUTES.whatCunaDoes, icon: 'info' },
  neighborhoods: { key: 'neighborhoods', label: 'Neighborhoods', path: ROUTES.neighborhoods, icon: 'neighborhoods' },
  market: { key: 'market', label: 'Market', path: ROUTES.market, icon: 'market' },
  // The page that explains posting on Cuna, with its own "Post a listing" button.
  listProperty: { key: 'listProperty', label: 'List a property', path: ROUTES.forBrokers, icon: 'listings' },
}

const pick = (...keys) => keys.filter(Boolean).map(k => DEST[k])

// The phone tab bar. A renter: Browse, Saved, Inbox, Ask Cuna (no Ask Cuna
// while the chat is off, since /ask does not exist). Browse is first because
// it is a renter's home. Messaging on or off
// makes no difference to a renter: the Inbox always holds their updates.
// Profile is not a renter's tab; it is the round button at the top right
// (headerButton below). A poster keeps five tabs, four with messaging off.
export function tabItems({ role, messaging = false, chat = false } = {}) {
  if (role === 'poster') return pick('dashboard', 'listings', messaging && 'messages', 'post', 'profile')
  return pick('browse', 'saved', 'inbox', chat && 'ask')
}

// The desktop sidebar, top to bottom. The chat list follows these, with its
// own small "New chat" button (DEST.newChat) beside the heading.
// A renter's list is the tab bar's, in the same order: Browse, Saved, Inbox,
// Ask Cuna. Ask Cuna is a plain item like the others (no item is `primary`).
export function sideItems({ role, messaging = false, chat = false, isAdmin = false } = {}) {
  if (role === 'poster') {
    return pick('dashboard', 'listings', 'post', 'leads', messaging && 'messages', 'alerts', 'team', 'demand', 'bulk', 'profile',
      chat && 'ask', isAdmin && 'admin')
  }
  return pick('browse', 'saved', 'inbox', chat && 'ask', isAdmin && 'admin')
}

// The desktop top bar, for a renter and for a signed-out visitor (a poster
// and an admin keep the sidebar; see shellMode). 64px, white, one hairline.
//   left:  the logo, then the places to look as quiet text links
//   right: a renter's Saved, Inbox (the one unread number), Ask Cuna and
//          the round Profile button; a visitor's Ask Cuna, "List a
//          property", Sign in and an outlined "Sign up free" (authLinks()).
// Ask Cuna only with the chat on (/ask does not exist without it).
export function topLinks() {
  return pick('browse', 'neighborhoods', 'market')
}
export function topActions({ signedIn = false, chat = false } = {}) {
  if (signedIn) return pick('saved', 'inbox', chat && 'ask', 'profile')
  return pick(chat && 'ask', 'listProperty')
}

// Which link of the top bar is lit. isActive() lights Browse on its inner
// pages (a listing, a neighborhood, the market); in the top bar the more
// exact link wins, so /neighborhoods lights Neighborhoods, not both.
export function topActiveKey(items = [], pathname = '', search = '') {
  const hits = items.filter(i => isActive(i, pathname, search))
  return (hits.find(i => i.key !== 'browse') || hits[0])?.key || null
}

// A visitor's Sign in and Sign up links in the top bar. Both come back to
// the page they were on (?next=, the address with its search), except from
// the front page. On the agents' page "Sign up free" opens the agent sign-up.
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

// The round button at the far right of a page header on a phone (there is a
// tab bar): a renter gets Profile, except on the Profile page itself; a
// poster gets the alerts bell. 'profile', 'bell' or null.
export function headerButton({ role, tabs = false, pathname = '' } = {}) {
  if (!tabs) return null
  if (role === 'poster') return 'bell'
  if (role === 'renter') return pathname === ROUTES.profile ? null : 'profile'
  return null
}

// The ONE unread number on a renter's Inbox: conversations with something
// new (my_unread_conversations), the same for agents who are not on Cuna,
// and unread rows of `notifications`, added here in the browser. Messages
// never go into `notifications`, so nothing is counted twice.
export function inboxCount({ messages = 0, outside = 0, alerts = 0 } = {}) {
  const n = (v) => Math.max(0, Math.floor(Number(v) || 0))
  return n(messages) + n(outside) + n(alerts)
}

// What the /inbox page holds. A renter: Messages and Updates, or Updates
// alone while messaging is off (the page never names a feature that is
// off). A poster: Messages only, and nothing with messaging off.
export function inboxSections({ role, messaging = false } = {}) {
  if (role === 'poster') return messaging ? ['messages'] : []
  return messaging ? ['messages', 'updates'] : ['updates']
}

// Which section an Inbox with both opens on: the one asked for in the
// address (?tab=updates), else Messages, or Updates when only updates are
// unread.
export function inboxOpensOn({ sections = [], asked = '', unreadMessages = 0, unreadUpdates = 0 } = {}) {
  if (sections.includes(asked)) return asked
  if (sections.length < 2) return sections[0] || null
  return unreadMessages <= 0 && unreadUpdates > 0 && sections.includes('updates') ? 'updates' : sections[0]
}

// Saved (/history) is a renter's one place to keep track of the search. The
// name stays "Saved" (one short word on the tab, and every other page already
// says it); the page holds, top to bottom:
//   requests   the tour requests and questions they sent, with the times
//              asked for (src/lib/mySearch.js)
//   messages   their conversations, unread first, a few rows that open the
//              Inbox; only with messaging on (the page never names a feature
//              that is off)
//   homes      the homes they saved (and, under the switch, saved searches)
//   recent     homes viewed on this device
// A section with nothing in it is left out, except homes, which explains
// itself when empty.
export function savedSections({ messaging = false } = {}) {
  return [
    { key: 'requests', label: 'Tour requests and questions' },
    messaging && { key: 'messages', label: 'Messages', more: { label: 'Open Inbox', path: ROUTES.inbox } },
    { key: 'homes', label: 'Saved homes' },
    { key: 'recent', label: 'Recently viewed' },
  ].filter(Boolean)
}
export function savedSubtitle({ messaging = false } = {}) {
  return messaging
    ? 'Your homes, messages and tour requests in one place'
    : 'Your homes and tour requests in one place'
}

// A signed-in person who opens a page made for the other kind of account
// (a renter on /post-listing or /register/pro, a poster on /history) is
// told why, with one button home, instead of being sent away in silence.
// `pageRole` is the role the page is for.
export function wrongAccount(pageRole) {
  if (pageRole === 'poster') {
    return {
      title: 'This page is for agent or owner accounts',
      text: 'You are signed in with a renter account. To post listings, sign out and create an agent or owner account.',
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
// where you are: a listing, a building, an agent, a neighborhood and the
// market page belong to Browse (the map is Browse too).
// "What can Cuna do?" lights Ask Cuna, except for a poster, whose sidebar
// has that page as its own item (pass { role }).
export function isActive(item, pathname = '', search = '', { role } = {}) {
  const q = new URLSearchParams(search)
  const inside = (...bases) => bases.some(b => pathname === b || pathname.startsWith(b + '/'))
  switch (item.key) {
    case 'ask': case 'newChat': return inside('/ask', '/new-to-ny') || (role !== 'poster' && pathname === ROUTES.whatCunaDoes)
    case 'browse': return inside('/feed', '/listing', '/building', '/agent', '/neighborhoods', '/market')
    case 'inbox': return inside('/inbox', '/alerts')
    case 'messages': return inside('/inbox')
    case 'neighborhoods': return inside('/neighborhoods')
    case 'market': return inside('/market')
    case 'dashboard': return pathname === '/dashboard' && q.get('tab') !== 'listings'
    case 'listings': return (pathname === '/dashboard' && q.get('tab') === 'listings') || pathname.startsWith('/edit-listing/')
    case 'profile': return pathname === '/profile' || pathname === '/application'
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
export const PUBLIC_PATHS = ['/ask', '/for-brokers', '/reset-password', '/terms', '/privacy', '/new-to-ny', '/new-to-ny/classic', '/new-to-ny/results', '/help', '/what-cuna-does', '/market', '/neighborhoods', '/auth/callback', '/auth/confirm']
export const PUBLIC_PREFIXES = ['/listing/', '/agent/', '/building/', '/neighborhoods/']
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
const RENTER_PAGES = ['/history', '/application']
const POSTER_PAGES = ['/dashboard', '/post-listing', '/leads', '/team', '/demand', '/bulk', '/get-verified', '/register/pro']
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
//   - /admin and the inbox on a desktop, where the sidebar or the top bar
//     beside them already has Ask Cuna (`side`).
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
// A visitor's top bar waits for the sign-in check (`loading`), and someone
// signed in with no profile yet keeps the public header (it has their
// "Finish your profile" link), so no Sign in link is shown to them.
export function shellMode({ user, profile, loading = false, pathname = '', desktop = false, chat = false, messaging = false, inlineChat = false } = {}) {
  const quiet = isQuietPath(pathname) || needsCompleteProfile({ user, profile, pathname })
  const signedIn = Boolean(user && profile)
  const chrome = signedIn && !loading && !quiet
  const side = chrome && desktop && usesSidebar(profile)
  const visitorTop = !user && !loading && !quiet && desktop
  const top = (chrome && desktop && !side) || visitorTop
  const tabs = chrome && !desktop && !hidesTabBar(pathname)
  const tabList = chrome ? tabItems({ role: profile?.role, messaging, chat }) : []
  const askInTabs = tabs && tabList.some(t => t.key === 'ask')
  const fab = chat && !quiet && !loading && !inlineChat && !fabHiddenOn(pathname, { side: side || top }) && !askInTabs
  return { quiet, chrome, side, top, tabs, fab, askInTabs }
}
