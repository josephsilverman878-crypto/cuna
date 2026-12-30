// What the pre-rendered front page (scripts/prerender-static.mjs) held at the
// moment the app took it over. The app draws the page again from nothing
// (createRoot().render in src/main.jsx), so anything a visitor typed into the
// static Ask Cuna field, and what the build decided about "Most desirable",
// would be lost. main.jsx calls holdStaticPage() right before it draws; the
// front page's own components read the answer once.
//
//   ask    { text, focused }  what was in the static Ask Cuna field, and
//                             whether the cursor was in it; null if no field
//   most   true   the static page drew "Most desirable" (the build found a
//                 Cuna for it), so the app keeps that room while it reads
//          false  the static front page left it out (the build found none,
//                 or could not read), so the app draws nothing while it reads
//          null   there was no static front page (the page was reached
//                 inside the app): the app shows its usual placeholders
//
// Pure apart from the document handed in, so it runs under plain Node
// (tests/landing-home.test.mjs). Nothing here is stored or sent anywhere.
export const ASK_MAX = 500

let held = { ask: null, most: null }

export function readStaticPage(doc) {
  const root = doc?.getElementById?.('root')
  const hero = root?.querySelector?.('.cuna-hero')
  if (!hero) return { ask: null, most: null }
  const field = root.querySelector('.cuna-ask input')
  const ask = field ? { text: String(field.value || '').slice(0, ASK_MAX), focused: doc.activeElement === field } : null
  return { ask, most: Boolean(root.querySelector('.cuna-most')) }
}

export function holdStaticPage(doc = typeof document === 'undefined' ? null : document) {
  held = readStaticPage(doc)
  return held
}

// The words typed before the app loaded. Read as often as needed (React may
// run a first render twice); forgetStaticAsk() ends it once the box has them.
export function staticAsk() { return held.ask }
export function forgetStaticAsk() { held = { ...held, ask: null } }
export function staticMost() { return held.most }
