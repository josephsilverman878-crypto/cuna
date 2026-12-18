// The words of the welcome tour, as plain data, so they can be proofread
// and tested in one place (npm run test:onboarding). A poster's pictures are
// keys that src/components/onboarding/TourArt.jsx turns into drawings; a
// renter's screen has no picture (art: null), just the words.
//
// Nothing here may promise what is switched off. The flags are passed in:
//   chat       Ask Cuna is on (CHAT_ENABLED in src/lib/ai.js)
//   messaging  renter-to-poster messages are on (MESSAGING_ON)
//   verified   this poster has been approved (profile.verified)
// With a flag off, the screen that depends on it changes its words or is
// left out. A renter's tour is one screen; a poster's has three or four.
//
// Pure on purpose (no React, no import.meta.env).

export const TOUR_LABEL = 'Welcome to Cuna'
export const TOUR_BUTTONS = { next: 'Next', back: 'Back', skip: 'Skip' }

export function stepLabel(n, total) {
  return `Step ${n} of ${total}`
}

// A renter gets ONE screen, and it is about homes: browse, save, request a
// tour. Its main button opens Browse's filters so the first thing a renter
// does is say what they want (beds, area, budget); "Just browse" skips that.
// Alerts are not taught here: the one-time tips point at them. With the chat
// on, one last sentence says Ask Cuna is there to help; with it off the
// screen does not mention it.
const RENTER_TEXT = "Homes to rent or buy across New York City. Save the ones you like with the heart, and request a tour when you're ready."
const RENTER_ASK = ' Not sure where to start? Ask Cuna.'
function renterScreens({ chat }) {
  return [
    { art: null, title: 'Welcome to Cuna', text: chat ? RENTER_TEXT + RENTER_ASK : RENTER_TEXT },
  ]
}

function posterScreens({ chat, messaging }) {
  return [
    { art: 'post', title: 'Post your listings for free',
      text: 'Add photos, the details and every fee. Listing all fees is required, so renters know the full cost before they write to you.' },
    { art: 'verify', title: 'Verified before you publish',
      text: 'Cuna checks your details before any listing goes live. You can see your status on your dashboard.' },
    messaging
      ? { art: 'leads', title: 'Leads and messages in one place',
          text: 'Tour requests and questions show up under Leads. Renters can also message you, and you answer in Messages.' }
      : { art: 'leads', title: 'Your leads in one place',
          text: 'Tour requests and questions from renters show up under Leads.' },
    chat && { art: 'ask', title: 'Ask Cuna for posting help',
      text: 'Not sure about a rule, a fee or a photo? Ask Cuna. It answers from Cuna\'s posting rules.' },
  ].filter(Boolean)
}

// The screens for this person.
export function tourScreens(role, { chat = false, messaging = false } = {}) {
  if (role === 'poster') return posterScreens({ chat, messaging })
  if (role === 'renter') return renterScreens({ chat, messaging })
  return []
}

// The last button: it starts the real thing.
//   renter  Browse with its filters open (/feed?filters=1), to set beds,
//           area and budget first; the chat on or off
//   poster  Post a listing once verified; the dashboard until then
export const RENTER_FILTERS_PATH = '/feed?filters=1'
export function tourFinish(role, { chat = false, verified = false } = {}) {
  if (role === 'poster') {
    return verified ? { label: 'Post a listing', path: '/post-listing' } : { label: 'Go to dashboard', path: '/dashboard' }
  }
  return { label: 'Set beds, area and budget', path: RENTER_FILTERS_PATH }
}

// A second, quieter way out of the last screen, or null. A renter can skip
// the filters and go straight to Browse.
export function tourAlternate(role) {
  if (role === 'renter') return { label: 'Just browse', path: '/feed' }
  return null
}

// Every string of every variant, for the tests and for proofreading.
export function allTourStrings() {
  const out = [TOUR_LABEL, ...Object.values(TOUR_BUTTONS), stepLabel(1, 4)]
  for (const role of ['renter', 'poster']) {
    for (const chat of [true, false]) for (const messaging of [true, false]) {
      for (const s of tourScreens(role, { chat, messaging })) out.push(s.title, s.text)
      for (const verified of [true, false]) out.push(tourFinish(role, { chat, verified }).label)
      if (tourAlternate(role)) out.push(tourAlternate(role).label)
    }
  }
  return [...new Set(out)]
}
