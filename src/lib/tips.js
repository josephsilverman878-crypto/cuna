// Every one-time tip, in one list. A tip is a short sentence in a small
// popover that points at one thing on a page, shown once and then never
// again for that person (src/lib/onboarding.js keeps the "seen" marks).
//
//   id     also the anchor: the page puts data-tip="<id>" on the element
//          the tip points at. No import and no component is needed there.
//   role   'renter' (the code still understands 'poster' and 'any')
//   route  the page it belongs to, a path from src/lib/nav.js. It also
//          matches pages under it (/inbox covers /inbox/<id>).
//   text   one or two short sentences. Plain words, no em dashes.
//   side   optional. 'above': the anchor is a heading and the tip is about
//          what is under it, so the tip sits above the heading and never
//          over those lines (placeTip() in src/lib/tipPlace.js).
//
// A tip only shows when its anchor is on the page and in view. A feature
// that is switched off renders no anchor, so its tip never shows: the list
// needs no flags of its own.
//
// Order matters: on a page with several tips, the first one in this list
// that can show is the one that shows. One tip per page view.
//
// Pure on purpose (no React, no import.meta.env). npm run test:onboarding.

// THREE tips at most, all for a renter (MAX_TIPS; a test holds the list to
// it): save a home, save a search, and what an agent sees when you request
// a tour. A first-time visitor is never interrupted by more than these.
export const MAX_TIPS = 3
export const TIPS = [
  { id: 'feed-heart', role: 'renter', route: '/feed',
    text: 'Tap the heart to save a Cuna. Saves are private.' },
  { id: 'feed-save-search', role: 'renter', route: '/feed',
    text: 'Save this search to hear when a new match is posted.' },
  { id: 'profile-privacy', role: 'renter', route: '/profile', side: 'above',
    text: 'Agents see only what you switch on here when you request a tour.' },
]

export const TIP_BUTTON = 'Got it'
export const TIP_OFF_BUTTON = 'Turn off tips'
export const TIP_LABEL = 'Tip'

// The Profile row (src/components/onboarding/ShowTipsAgain.jsx).
export const TIPS_AGAIN = {
  title: 'Tips',
  text: 'See the one-time tips again.',
  textOff: 'Tips are off. Bring them back any time.',
  button: 'Show tips again',
  done: 'Tips will show again.',
  blocked: 'This browser cannot remember tips. That can happen in a private window.',
}

export function tipById(id) {
  return TIPS.find(t => t.id === id) || null
}

export function tipMatchesRoute(tip, pathname = '') {
  return pathname === tip.route || pathname.startsWith(tip.route + '/')
}

// The tips that belong to this person on this page, in list order.
export function tipsFor({ role = '', pathname = '' } = {}) {
  if (role !== 'renter' && role !== 'poster') return []
  return TIPS.filter(t => (t.role === 'any' || t.role === role) && tipMatchesRoute(t, pathname))
}

// The one tip to show: the first that this person has not dismissed and
// whose anchor is on the page. `seen` is the owner's tips map from
// readOnboarding(); `hasAnchor(id)` says whether the page has the element.
export function pickTip({ role = '', pathname = '', seen = {}, hasAnchor = () => true } = {}) {
  return tipsFor({ role, pathname }).find(t => !seen[t.id] && hasAnchor(t.id)) || null
}
