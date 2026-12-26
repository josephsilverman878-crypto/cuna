// Parts of Cuna are downloaded only when a person opens them (the page
// groups in src/routes/, the chat panel). This file is the plain logic for
// when one of those downloads fails. No React and no import.meta.env, so it
// runs under plain Node (tests/pwa-chunks.test.mjs).
//
// A download fails in two ordinary ways:
// - the connection dropped (try again in a moment), or
// - Cuna was deployed while this tab was open, and the tab asks for a file
//   name that only the older version had. That file is gone for good (the
//   site answers 404, see vercel.json), so only a refresh helps, and Cuna
//   never refreshes by itself: src/components/ChunkBoundary.jsx says so.

// What each browser says when a part of the app could not be fetched:
// Chrome and Edge "Failed to fetch dynamically imported module", Firefox
// "error loading dynamically imported module", Safari "Importing a module
// script failed", and Vite's own "Unable to preload CSS" for a stylesheet.
// A wrong file type (the old "missing file answers with the page" rule) is
// "Failed to load module script" or "not a valid JavaScript MIME type".
const SIGNS = [
  /dynamically imported module/i,
  /importing a module script failed/i,
  /unable to preload css/i,
  /failed to load module script/i,
  /valid javascript mime type/i,
  /loading (css )?chunk/i,
]

export function isChunkLoadError(err) {
  if (!err) return false
  if (err.name === 'ChunkLoadError') return true
  const text = String(err.message || err)
  return SIGNS.some(re => re.test(text))
}

// Calls load() and, if it fails, once more after a short wait. One retry
// covers a connection that blinked; a file that is really gone fails twice
// and the error goes on to the boundary.
export function withRetry(load, { wait = 400, sleep = ms => new Promise(r => setTimeout(r, ms)) } = {}) {
  return Promise.resolve().then(load).catch(() => sleep(wait).then(load))
}

// Picks one named page out of a group file, in the shape React.lazy wants.
// A name the group does not have is a coding mistake: say so plainly
// instead of letting React report "element type is invalid".
export function pick(load, name) {
  return () => withRetry(load).then((mod) => {
    if (!mod || !mod[name]) throw new Error('No page named ' + name + ' in its group file')
    return { default: mod[name] }
  })
}

// Which group file a page address belongs to (the names are the keys of
// `groups` in src/routes/index.js), or null for a page that is in the first
// download (the front page, Browse, a listing). main.jsx uses it to start a
// group's download at once, next to the sign-in check, instead of after it.
// /new-to-ny itself is left out: it is the chat or a guide depending on the
// flags, and the route asks for the right one a moment later. Old addresses
// that only redirect (REDIRECTS in nav.js) are left out too: the page they
// land on asks for its own group.
const GROUP_PATHS = [
  ['signin', /^\/(login|register|forgot-password|reset-password|auth)(\/|$)/],
  ['account', /^\/(profile|history|alerts)(\/|$)/],
  ['poster', /^\/(dashboard|post-listing|edit-listing|team|demand|bulk|get-verified)(\/|$)/],
  ['legal', /^\/(terms|privacy)(\/|$)/],
  ['guides', /^\/(for-brokers|help|what-cuna-does|market|neighborhoods|building|agent|brokerage|claim)(\/|$)/],
  ['chat', /^\/ask(\/|$)/],
  ['inbox', /^\/inbox(\/|$)/],
  ['admin', /^\/admin(\/|$)/],
  ['preview', /^\/preview(\/|$)/],
]

export function groupFor(pathname = '') {
  const hit = GROUP_PATHS.find(([, re]) => re.test(pathname))
  return hit ? hit[0] : null
}
