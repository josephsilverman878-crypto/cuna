// Every one-time tip, in one list. A tip is a short sentence in a small
// popover that points at one thing on a page, shown once and then never
// again for that person (src/lib/onboarding.js keeps the "seen" marks).
//
//   id     also the anchor: the page puts data-tip="<id>" on the element
//          the tip points at. No import and no component is needed there.
//   role   'renter', 'poster' or 'any' (any signed-in person)
//   route  the page it belongs to, a path from src/lib/nav.js. It also
//          matches pages under it (/inbox covers /inbox/<id>).
//   text   one or two short sentences. Plain words, no em dashes.
//
// A tip only shows when its anchor is on the page and in view. A feature
// that is switched off renders no anchor, so its tip never shows: the list
// needs no flags of its own.
//
// Order matters: on a page with several tips, the first one in this list
// that can show is the one that shows. One tip per page view.
//
// Pure on purpose (no React, no import.meta.env). npm run test:onboarding.

export const TIPS = [
  // Renters
  { id: 'feed-heart', role: 'renter', route: '/feed',
    text: 'Tap the heart to save a home. Saves are private, and you will find them under Saved.' },
  { id: 'feed-rent-buy', role: 'renter', route: '/feed',
    text: 'Looking to rent or to buy? Switch here any time.' },
  { id: 'feed-hide', role: 'renter', route: '/feed',
    text: 'Not for you? Open this menu and choose Hide to take a home out of your feed.' },
  { id: 'feed-save-search', role: 'renter', route: '/feed',
    text: 'Save this search and Cuna will let you know when a new match is posted.' },
  { id: 'saved-hidden', role: 'renter', route: '/history',
    text: 'Homes you hid are kept here. You can bring any of them back.' },
  { id: 'profile-privacy', role: 'renter', route: '/profile',
    text: 'These switches decide what an agent sees when you request a tour. Change them whenever you like.' },

  // Both roles
  { id: 'inbox-share-contact', role: 'any', route: '/inbox',
    text: 'Want to talk by phone or email? Open this menu to share your contact info. Nothing is shared until you choose it.' },

  // Posters
  { id: 'post-fill-notes', role: 'poster', route: '/post-listing',
    text: 'In a hurry? Paste your notes and Cuna fills in the form. It only uses what your notes say, and nothing is posted until you say so.' },
  { id: 'post-checkup', role: 'poster', route: '/post-listing',
    text: 'The checkup shows what is missing and what could be clearer before you post.' },
  { id: 'dashboard-leads', role: 'poster', route: '/dashboard',
    text: 'Tour requests and questions from renters are collected under Leads.' },
]

export const TIP_BUTTON = 'Got it'
export const TIP_OFF_BUTTON = 'Turn off tips'
export const TIP_LABEL = 'Tip'

// The Profile row (src/components/onboarding/ShowTipsAgain.jsx).
export const TIPS_AGAIN = {
  title: 'Tips and welcome tour',
  text: 'Cuna shows a short welcome and a few one-time tips as you go. You can see them all again.',
  textOff: 'Tips are turned off. Bring them back, along with the short welcome, whenever you like.',
  button: 'Show tips again',
  done: 'Done. The welcome and the tips will show again.',
  blocked: 'This browser is not letting Cuna remember tips, so there are none to show. This can happen in a private window.',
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
