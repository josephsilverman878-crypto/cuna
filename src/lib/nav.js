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
  messages: '/inbox',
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
export const DEST = {
  ask: { key: 'ask', label: 'Ask Cuna', path: ROUTES.ask, icon: 'ask' },
  newChat: { key: 'newChat', label: 'New chat', path: ROUTES.ask, icon: 'newChat', action: 'newChat' },
  browse: { key: 'browse', label: 'Browse', path: ROUTES.browse, icon: 'browse' },
  map: { key: 'map', label: 'Map', path: ROUTES.map, icon: 'map' },
  saved: { key: 'saved', label: 'Saved', path: ROUTES.saved, icon: 'saved' },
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
}

const pick = (...keys) => keys.filter(Boolean).map(k => DEST[k])

// The phone tab bar. Five labelled tabs; four when messaging is off (and
// one fewer for a renter while the chat is off, since /ask does not exist).
export function tabItems({ role, messaging = false, chat = false } = {}) {
  if (role === 'poster') return pick('dashboard', 'listings', messaging && 'messages', 'post', 'profile')
  return pick(chat && 'ask', 'browse', 'saved', messaging && 'messages', 'profile')
}

// The desktop sidebar, top to bottom. The chat list follows these.
// `maps` is false when the map cannot be shown (no map key): no Map item then.
// A poster's "Ask Cuna" is a plain link to the chat; a renter's "New chat"
// is the action that starts an empty one. Two things, two names.
export function sideItems({ role, messaging = false, chat = false, isAdmin = false, maps = true } = {}) {
  if (role === 'poster') {
    return pick('dashboard', 'listings', 'post', 'leads', messaging && 'messages', 'alerts', 'team', 'demand', 'bulk', 'profile',
      chat && 'ask', isAdmin && 'admin')
  }
  return [
    ...(chat ? [{ ...DEST.newChat, primary: true }] : []),
    ...pick('browse', maps && 'map', 'saved', messaging && 'messages', 'alerts', 'profile', isAdmin && 'admin'),
  ]
}

// The bottom of the sidebar.
export function footerItems() {
  return pick(WHAT_CUNA_DOES_READY && 'whatCunaDoes', 'help')
}

// Small print links under the sidebar (they used to sit under the chat list).
export const LEGAL_LINKS = [
  { label: 'Neighborhoods', path: ROUTES.neighborhoods },
  { label: 'Market', path: ROUTES.market },
  { label: 'Terms', path: ROUTES.terms },
  { label: 'Privacy', path: ROUTES.privacy },
]

// Where "home" is for each kind of person. Also where the back arrow goes
// when there is no page to go back to.
export function homePath(role, chat = false) {
  if (role === 'poster') return ROUTES.dashboard
  if (role === 'renter') return chat ? ROUTES.ask : ROUTES.browse
  return '/'
}

// Is this item the page being shown? `search` is location.search.
export function isActive(item, pathname = '', search = '') {
  const q = new URLSearchParams(search)
  switch (item.key) {
    case 'ask': case 'newChat': return pathname === '/ask' || pathname === '/new-to-ny'
    case 'browse': return pathname === '/feed' && q.get('map') !== '1'
    case 'map': return pathname === '/feed' && q.get('map') === '1'
    case 'messages': return pathname === '/inbox' || pathname.startsWith('/inbox/')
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
//     already has Ask Cuna (`side`).
// On a phone the inbox list and /admin keep the button unless the tab bar
// has an Ask Cuna tab, so Ask Cuna stays one press away.
export function fabHiddenOn(pathname = '', { side = false } = {}) {
  if (isQuietPath(pathname) || pathname.startsWith('/inbox/')) return true
  return side && (under(pathname, '/admin') || under(pathname, '/inbox'))
}

// What the shell shows. One pure decision so it can be tested.
//   chrome: any shell navigation at all
//   side:   the desktop sidebar        tabs: the phone tab bar
//   fab:    the floating Ask Cuna button
export function shellMode({ user, profile, loading = false, pathname = '', desktop = false, chat = false, messaging = false, inlineChat = false } = {}) {
  const quiet = isQuietPath(pathname) || needsCompleteProfile({ user, profile, pathname })
  const signedIn = Boolean(user && profile)
  const chrome = signedIn && !loading && !quiet
  const side = chrome && desktop
  const tabs = chrome && !desktop && !hidesTabBar(pathname)
  const tabList = chrome ? tabItems({ role: profile?.role, messaging, chat }) : []
  const askInTabs = tabs && tabList.some(t => t.key === 'ask')
  const fab = chat && !quiet && !loading && !inlineChat && !fabHiddenOn(pathname, { side }) && !askInTabs
  return { quiet, chrome, side, tabs, fab, askInTabs }
}
