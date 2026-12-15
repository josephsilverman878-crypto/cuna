// The example chat on the landing page (src/components/landing/ChatDemo.jsx).
// Plain data and one pure function, no React and no import.meta.env, so the
// prerender script and tests/landing.test.mjs can read it in Node.
//
// Everything here is made up on purpose: the street names are "Example St"
// and "Sample Ave", the site is example.com, and there is no photo. The demo
// never calls the model, the database or the network.

export const DEMO = {
  // Read by screen readers in place of the animation (which is aria-hidden),
  // and written into the static HTML for search engines.
  summary: 'An example chat: someone asks Cuna for a 2 bed under $4,000 near the L train. Cuna looks through its own listings and the web, then shows two made-up homes. The person saves one and requests a tour.',
  caption: 'An example chat, sped up. These homes are made up.',
  header: 'Ask Cuna',
  placeholder: 'What are you looking for?',
  question: '2 bed under $4,000 near the L',
  // The same words the real chat shows while it works (api/_chat-tools.js).
  status: ['Looking through Cuna listings', 'Searching the web'],
  answer: 'I found 2 homes that fit. One is on Cuna and one is from the web.',
  listing: {
    badge: 'On Cuna',
    verified: 'Verified',
    price: '$3,850',
    per: '/mo',
    meta: '2 bed · 1 bath',
    place: '123 Example St, Williamsburg',
    tour: 'Request a tour',
    tourSent: 'Tour request sent',
  },
  web: {
    // Must stay word for word the same as WEB_LABEL in src/lib/chat.js
    // (that file cannot be imported in Node; the landing test compares them).
    label: 'Found on the web, not verified by Cuna.',
    price: '$3,900/mo',
    meta: '2 bed · 45 Sample Ave, Bushwick',
    source: 'Listed on example.com',
    cta: 'View on example.com',
  },
  saved: 'Saved. Cuna will tell you if the price or status changes.',
  pause: 'Pause',
  play: 'Play',
  pauseLabel: 'Pause the example chat',
  playLabel: 'Play the example chat',
}

// What the frame looks like at rest: the finished conversation. This is the
// first paint, the reduced-motion view, and the frame the loop holds on.
export function finalFrame(demo = DEMO) {
  return {
    typed: 0, pressed: false, sent: true, status: -1,
    words: demo.answer.split(' ').length,
    card1: true, card2: true, saved: true, tourPressed: false, tour: true, fading: false,
  }
}

const EMPTY = { typed: 0, pressed: false, sent: false, status: -1, words: 0, card1: false, card2: false, saved: false, tourPressed: false, tour: false, fading: false }

// The loop as a list of steps: { at (ms from the start), name, frame }.
// Each frame is the whole picture at that moment, so the component only
// ever shows "the frame of the current step". `total` is one full loop.
export function demoSteps(demo = DEMO) {
  const steps = []
  let frame = { ...EMPTY }
  const add = (at, name, change) => { frame = { ...frame, ...change }; steps.push({ at, name, frame }) }
  const chars = demo.question.length
  const words = demo.answer.split(' ').length

  add(0, 'empty', {})
  for (let i = 1; i <= chars; i++) add(600 + i * 45, 'type', { typed: i })
  const typedAt = 600 + chars * 45
  add(typedAt + 350, 'press', { pressed: true })
  add(typedAt + 550, 'send', { pressed: false, sent: true, typed: 0 })
  const sentAt = typedAt + 550
  add(sentAt + 450, 'status', { status: 0 })
  add(sentAt + 1350, 'status', { status: 1 })
  const answerAt = sentAt + 2250
  for (let i = 1; i <= words; i++) add(answerAt + (i - 1) * 110, 'answer', { status: -1, words: i })
  const answeredAt = answerAt + (words - 1) * 110
  add(answeredAt + 450, 'card', { card1: true })
  add(answeredAt + 1100, 'card', { card2: true })
  add(answeredAt + 2300, 'save', { saved: true })
  add(answeredAt + 3500, 'tour-press', { tourPressed: true })
  add(answeredAt + 3850, 'hold', { tourPressed: false, tour: true })
  const holdAt = answeredAt + 3850
  add(holdAt + 2900, 'fade', { fading: true })
  const total = holdAt + 2900 + 500
  return { steps, total, holdIndex: steps.length - 2 }
}

// What the timer does after showing step `index`: which step comes next and
// how long to wait for it. After the last step the loop starts again.
export function nextStep(steps, total, index) {
  const next = index + 1 < steps.length ? index + 1 : 0
  const wait = next === 0 ? total - steps[index].at : steps[next].at - steps[index].at
  return { next, wait }
}

// Where the loop should sit while it is stopped (Pause, off screen, tab in
// the background). Stopping on the fade-out or on the empty frame would
// leave a blank box, so those two rest on the finished frame instead; any
// other step stays where it is.
export function restIndex(steps, index, holdIndex) {
  const s = steps[index]
  return s.frame.fading || s.name === 'empty' ? holdIndex : index
}
