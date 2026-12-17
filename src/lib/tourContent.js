// The words of the welcome tour, as plain data, so they can be proofread
// and tested in one place (npm run test:onboarding). The pictures are keys
// that src/components/onboarding/TourArt.jsx turns into drawings.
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

// A renter gets ONE screen and one button. Saving, tours and alerts are not
// taught here: the tabs name them and the one-time tips point at them.
function renterScreens({ chat }) {
  return [
    chat
      ? { art: 'ask', title: 'Meet Cuna, your AI home-finder',
          text: 'Tell Cuna what you want in plain words, like "2 bed with a doorman in Tribeca". Cuna does the searching for you.' }
      : { art: 'home', title: 'Welcome to Cuna',
          text: 'Browse homes to rent or to buy in New York City. Tap the heart to save one, and request a tour when you want to see it.' },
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
//   renter  Ask Cuna (or the feed while the chat is off)
//   poster  Post a listing once verified; the dashboard until then
export function tourFinish(role, { chat = false, verified = false } = {}) {
  if (role === 'poster') {
    return verified ? { label: 'Post a listing', path: '/post-listing' } : { label: 'Go to dashboard', path: '/dashboard' }
  }
  return chat ? { label: 'Ask Cuna', path: '/ask' } : { label: 'Browse homes', path: '/feed' }
}

// Every string of every variant, for the tests and for proofreading.
export function allTourStrings() {
  const out = [TOUR_LABEL, ...Object.values(TOUR_BUTTONS), stepLabel(1, 4)]
  for (const role of ['renter', 'poster']) {
    for (const chat of [true, false]) for (const messaging of [true, false]) {
      for (const s of tourScreens(role, { chat, messaging })) out.push(s.title, s.text)
      for (const verified of [true, false]) out.push(tourFinish(role, { chat, verified }).label)
    }
  }
  return [...new Set(out)]
}
