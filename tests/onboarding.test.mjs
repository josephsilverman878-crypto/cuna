import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import {
  ONBOARDING_KEY, ANON, ownerKey, readOnboarding, canRemember, tourDone, finishTour, tipSeen, markTipSeen,
  tipsOff, setTipsOff, tipAllowed, carryAnonToUser, resetOnboarding, tourAllowedOn, shouldShowTour,
  subscribe, onboardingVersion, _forgetUnsaved,
} from '../src/lib/onboarding.js'
import { TIPS, TIP_BUTTON, TIP_OFF_BUTTON, TIP_LABEL, TIPS_AGAIN, tipById, tipsFor, pickTip, tipMatchesRoute } from '../src/lib/tips.js'
import { tourScreens, tourFinish, tourAlternate, allTourStrings, stepLabel, TOUR_LABEL, RENTER_FILTERS_PATH } from '../src/lib/tourContent.js'
import { placeTip, nextView, OVERLAY_SELECTOR, TIP_EDGE } from '../src/lib/tipPlace.js'
import { ROUTES, QUIET_PATHS } from '../src/lib/nav.js'
import { scanDescription } from '../src/lib/fairHousing.js'

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')

function fakeStorage(initial = {}) {
  const data = new Map(Object.entries(initial))
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => { data.set(k, String(v)) },
    removeItem: (k) => { data.delete(k) },
    raw: () => JSON.parse(data.get(ONBOARDING_KEY) || '{}'),
  }
}
const blocked = {
  getItem() { throw new Error('blocked') },
  setItem() { throw new Error('blocked') },
  removeItem() { throw new Error('blocked') },
}
const A = 'user-a'
const B = 'user-b'

// ------------------------------------------------------------------ state
test('a new owner has no tour, no tips and tips on', () => {
  const s = fakeStorage()
  assert.deepEqual(readOnboarding(A, s), { tour: null, tips: {}, tipsOff: false })
  assert.equal(tourDone(A, s), false)
  assert.equal(tipSeen(A, 'feed-heart', s), false)
  assert.equal(tipsOff(A, s), false)
})

test('owner key: the user id, or anon for a visitor', () => {
  assert.equal(ownerKey('abc'), 'abc')
  assert.equal(ownerKey(null), ANON)
  assert.equal(ownerKey(undefined), ANON)
  assert.equal(ownerKey(''), ANON)
})

test('everything is kept under ONE storage key', () => {
  const s = fakeStorage()
  finishTour(A, 'done', s); markTipSeen(A, 'feed-heart', s); setTipsOff(B, true, s); finishTour(null, 'skipped', s)
  assert.deepEqual(Object.keys(s.raw()).sort(), [ANON, A, B].sort())
  assert.equal(s.getItem(ONBOARDING_KEY + '_probe'), null)
})

test('finishing or skipping the tour ends it for good', () => {
  const s = fakeStorage()
  finishTour(A, 'skipped', s)
  assert.equal(tourDone(A, s), true)
  assert.equal(readOnboarding(A, s).tour, 'skipped')
  finishTour(B, 'done', s)
  assert.equal(readOnboarding(B, s).tour, 'done')
  finishTour(B, 'anything else', s)
  assert.equal(readOnboarding(B, s).tour, 'done')
})

test('a tip is dismissed once, for that owner only', () => {
  const s = fakeStorage()
  markTipSeen(A, 'feed-heart', s)
  assert.equal(tipSeen(A, 'feed-heart', s), true)
  assert.equal(tipSeen(A, 'feed-hide', s), false)
  assert.equal(tipSeen(B, 'feed-heart', s), false)
  assert.equal(tipSeen(null, 'feed-heart', s), false)
})

test('owner fencing: one person never changes or reads another entry', () => {
  const s = fakeStorage()
  finishTour(A, 'done', s); markTipSeen(A, 'feed-heart', s)
  const before = JSON.stringify(s.raw()[A])
  finishTour(B, 'skipped', s); markTipSeen(B, 'feed-hide', s); setTipsOff(B, true, s); resetOnboarding(B, s)
  assert.equal(JSON.stringify(s.raw()[A]), before)
  assert.equal(tourDone(B, s), false)
  assert.equal(tourDone(A, s), true)
})

test('tips wait for the tour, and stop when switched off', () => {
  const s = fakeStorage()
  assert.equal(tipAllowed(A, 'feed-heart', s), false, 'no tips before the tour')
  finishTour(A, 'skipped', s)
  assert.equal(tipAllowed(A, 'feed-heart', s), true)
  markTipSeen(A, 'feed-heart', s)
  assert.equal(tipAllowed(A, 'feed-heart', s), false)
  assert.equal(tipAllowed(A, 'feed-hide', s), true)
  setTipsOff(A, true, s)
  assert.equal(tipAllowed(A, 'feed-hide', s), false)
  setTipsOff(A, false, s)
  assert.equal(tipAllowed(A, 'feed-hide', s), true)
})

test('sign-in carries a visitor\'s finished tour into the account, and only that', () => {
  const s = fakeStorage()
  finishTour(null, 'skipped', s); markTipSeen(null, 'feed-heart', s); setTipsOff(null, true, s)
  assert.equal(carryAnonToUser(A, s), true)
  assert.deepEqual(readOnboarding(A, s), { tour: 'skipped', tips: {}, tipsOff: false })
  assert.equal(readOnboarding(ANON, s).tour, 'skipped', 'the visitor entry is left as it is')
  assert.equal(carryAnonToUser(A, s), false, 'nothing to do the second time')
})

test('sign-in carries nothing when there is nothing, and never overwrites the account', () => {
  const s = fakeStorage()
  assert.equal(carryAnonToUser(A, s), false)
  assert.equal(tourDone(A, s), false)
  finishTour(A, 'done', s); finishTour(null, 'skipped', s)
  assert.equal(carryAnonToUser(A, s), false)
  assert.equal(readOnboarding(A, s).tour, 'done')
  assert.equal(carryAnonToUser(null, s), false)
  assert.equal(carryAnonToUser(ANON, s), false)
})

test('"Show tips again" brings back the tour and the tips for that owner only', () => {
  const s = fakeStorage()
  finishTour(A, 'done', s); markTipSeen(A, 'feed-heart', s); setTipsOff(A, true, s)
  finishTour(B, 'done', s); markTipSeen(B, 'feed-heart', s)
  resetOnboarding(A, s)
  assert.deepEqual(readOnboarding(A, s), { tour: null, tips: {}, tipsOff: false })
  assert.equal(tourDone(B, s), true)
  assert.equal(tipSeen(B, 'feed-heart', s), true)
})

test('subscribers hear every change', () => {
  const s = fakeStorage()
  let calls = 0
  const before = onboardingVersion()
  const stop = subscribe(() => { calls += 1 })
  finishTour(A, 'done', s); markTipSeen(A, 'feed-heart', s); resetOnboarding(A, s)
  assert.equal(calls, 3)
  assert.ok(onboardingVersion() > before)
  stop()
  finishTour(A, 'done', s)
  assert.equal(calls, 3)
})

test('a change made in another tab is heard too, and the listener is taken away with the last subscriber', () => {
  const heard = {}
  const win = {
    addEventListener: (type, fn) => { heard[type] = fn },
    removeEventListener: (type, fn) => { if (heard[type] === fn) delete heard[type] },
  }
  let calls = 0
  const stopOne = subscribe(() => { calls += 1 }, win)
  const stopTwo = subscribe(() => { calls += 1 }, win)
  assert.equal(typeof heard.storage, 'function')
  heard.storage({ key: 'something_else' })
  assert.equal(calls, 0, 'another key is not ours')
  heard.storage({ key: ONBOARDING_KEY })
  assert.equal(calls, 2)
  heard.storage({ key: null })
  assert.equal(calls, 4, 'storage cleared')
  stopOne()
  assert.equal(typeof heard.storage, 'function', 'still one subscriber')
  stopTwo()
  assert.equal(heard.storage, undefined)
})

test('private mode: nothing throws, nothing is remembered between visits, and a closed tour stays closed for the page', () => {
  _forgetUnsaved()
  for (const s of [blocked, null]) {
    assert.equal(canRemember(s), false)
    assert.deepEqual(readOnboarding(A, s), { tour: null, tips: {}, tipsOff: false })
    assert.equal(finishTour(A, 'skipped', s), false, 'the write reports that it was not stored')
    assert.equal(tourDone(A, s), true, 'but it holds for the rest of this page')
    assert.equal(markTipSeen(A, 'feed-heart', s), false)
    assert.equal(tipSeen(A, 'feed-heart', s), true)
    assert.doesNotThrow(() => { setTipsOff(A, true, s); carryAnonToUser(A, s); resetOnboarding(A, s) })
    _forgetUnsaved()
    assert.equal(tourDone(A, s), false)
  }
  assert.equal(canRemember(fakeStorage()), true)
})

test('damaged storage reads as empty and is repaired by the next write', () => {
  for (const bad of ['not json', '[1,2]', '"text"', 'null', JSON.stringify({ [A]: 'x', [B]: { tour: 'weird', tips: [1], tipsOff: 'yes' } })]) {
    const s = fakeStorage({ [ONBOARDING_KEY]: bad })
    assert.deepEqual(readOnboarding(A, s), { tour: null, tips: {}, tipsOff: false })
    assert.deepEqual(readOnboarding(B, s), { tour: null, tips: {}, tipsOff: false })
    finishTour(A, 'done', s)
    assert.equal(tourDone(A, s), true)
  }
})

// ------------------------------------------------------------------ where the tour shows
test('the tour stays off the quiet, admin, legal and finish-your-profile pages', () => {
  for (const p of [...QUIET_PATHS, '/complete-profile', '/admin', '/admin/anything', '/terms', '/privacy', '/auth/confirm', '/register/pro']) {
    assert.equal(tourAllowedOn(p), false, p)
  }
  for (const p of ['/ask', '/feed', '/history', '/profile', '/dashboard', '/post-listing', '/inbox', '/listing/123', '/administrator']) {
    assert.equal(tourAllowedOn(p), true, p)
  }
})

test('the tour shows only to a signed-in renter or poster who has not had it', () => {
  const s = fakeStorage()
  const base = { signedIn: true, loading: false, role: 'renter', pathname: '/ask', owner: A, busy: false, remembers: true }
  assert.equal(shouldShowTour(base, s), true)
  assert.equal(shouldShowTour({ ...base, role: 'poster', pathname: '/dashboard' }, s), true)
  assert.equal(shouldShowTour({ ...base, signedIn: false }, s), false, 'never signed out')
  assert.equal(shouldShowTour({ ...base, loading: true }, s), false)
  assert.equal(shouldShowTour({ ...base, busy: true }, s), false, 'not on top of another dialog')
  assert.equal(shouldShowTour({ ...base, remembers: false }, s), false, 'not when it could not be remembered')
  assert.equal(shouldShowTour({ ...base, role: '' }, s), false)
  assert.equal(shouldShowTour({ ...base, pathname: '/login' }, s), false)
  assert.equal(shouldShowTour({ ...base, pathname: '/admin' }, s), false)
  assert.equal(shouldShowTour({}, s), false)
  finishTour(A, 'skipped', s)
  assert.equal(shouldShowTour(base, s), false, 'never again once skipped')
  assert.equal(shouldShowTour({ ...base, owner: B }, s), true, 'someone else on this browser still gets theirs')
  resetOnboarding(A, s)
  assert.equal(shouldShowTour(base, s), true, 'until "Show tips again"')
})

// ------------------------------------------------------------------ tips registry
const mainJsx = read('src/main.jsx')
const routePaths = new Set([...mainJsx.matchAll(/<Route\s+path="([^"]+)"/g)].map(m => m[1]))
const navPaths = new Set(Object.values(ROUTES).map(p => p.split('?')[0]))

test('8 to 12 tips, each complete, with unique ids, for both roles', () => {
  assert.ok(TIPS.length >= 8 && TIPS.length <= 12, `${TIPS.length} tips`)
  assert.equal(new Set(TIPS.map(t => t.id)).size, TIPS.length)
  for (const t of TIPS) {
    assert.match(t.id, /^[a-z][a-z0-9-]+$/, t.id)
    assert.ok(['renter', 'poster', 'any'].includes(t.role), t.id)
    assert.ok(t.text.length >= 20 && t.text.length <= 140, `${t.id}: ${t.text.length} characters`)
    assert.equal(tipById(t.id), t)
  }
  assert.ok(TIPS.some(t => t.role === 'renter'))
  assert.ok(TIPS.some(t => t.role === 'poster'))
  assert.equal(tipById('nope'), null)
})

test('every tip route is a real page: in nav.js and routed in main.jsx', () => {
  assert.ok(routePaths.size > 20, 'main.jsx routes were read')
  for (const t of TIPS) {
    assert.ok(navPaths.has(t.route), `${t.id}: ${t.route} is not in ROUTES (src/lib/nav.js)`)
    assert.ok(routePaths.has(t.route), `${t.id}: ${t.route} is not a <Route> in src/main.jsx`)
    assert.equal(tourAllowedOn(t.route), true, `${t.id} sits on a page where onboarding is silent`)
  }
})

// Each tip needs one element to point at. The id is written exactly once
// in src/ outside the tip list (comment lines aside), in the file for its
// page, and reaches the
// page as a data-tip attribute: directly, or through a small prop on a
// shared component (Menu, Segmented, FormCard, ListingCard).
const TIP_ANCHORS = {
  'feed-heart': 'src/pages/Feed.jsx',
  'feed-rent-buy': 'src/pages/Feed.jsx',
  'feed-hide': 'src/pages/Feed.jsx',
  'feed-save-search': 'src/pages/Feed.jsx',
  'saved-hidden': 'src/pages/SwipeHistory.jsx',
  'profile-privacy': 'src/pages/Profile.jsx',
  'inbox-share-contact': 'src/pages/Inbox.jsx',
  'post-fill-notes': 'src/components/FillFromNotes.jsx',
  'post-checkup': 'src/components/ListingCheckup.jsx',
  'dashboard-leads': 'src/pages/PosterDashboard.jsx',
}
function sourceFiles(dir) {
  return readdirSync(new URL('../' + dir + '/', import.meta.url), { withFileTypes: true }).flatMap(e => {
    const p = dir + '/' + e.name
    if (e.isDirectory()) return sourceFiles(p)
    return /\.(jsx?|mjs)$/.test(e.name) ? [p] : []
  })
}

test('every tip has exactly one anchor in src/, in the file for its page', () => {
  assert.deepEqual(Object.keys(TIP_ANCHORS).sort(), TIPS.map(t => t.id).sort(), 'TIP_ANCHORS lists every tip')
  const files = sourceFiles('src').filter(f => f !== 'src/lib/tips.js')
  assert.ok(files.length > 100, 'src/ was read')
  for (const t of TIPS) {
    const quoted = new RegExp(`['"]${t.id}['"]`)
    const hits = files.flatMap(f => read(f).split('\n').filter(line => !/^\s*\/\//.test(line) && quoted.test(line)).map(line => ({ f, line })))
    assert.equal(hits.length, 1, `${t.id}: ${hits.length} anchors (${hits.map(h => h.f).join(', ') || 'none'})`)
    assert.equal(hits[0].f, TIP_ANCHORS[t.id], t.id)
    assert.match(hits[0].line, /data-tip|\btip(Ids)?\b|\bmenu:|\bheart:/, `${t.id} is not written as a tip anchor`)
  }
})

test('the shared components that carry a tip id put it in a data-tip attribute', () => {
  assert.match(read('src/components/ui/Menu.jsx'), /data-tip=\{tip\}/)
  const seg = read('src/components/ui/Segmented.jsx')
  assert.match(seg, /data-tip=\{tip\}/)
  assert.match(seg, /data-tip=\{o\.tip\}/)
  assert.match(read('src/components/post/FormBits.jsx'), /data-tip=\{tip\}/)
  const card = read('src/components/listing/ListingCard.jsx')
  assert.match(card, /data-tip=\{tipIds\?\.heart\}/)
  assert.match(card, /tip=\{tipIds\?\.menu\}/)
  // Only the feed's first card carries them, so each id is on the page once.
  assert.match(read('src/pages/Feed.jsx'), /tipIds=\{i === 0 \? FIRST_CARD_TIPS : undefined\}/)
  assert.match(read('src/pages/Feed.jsx'), /\{\.\.\.SAVE_SEARCH_TIP\}/)
})

test('tips are picked by role and page, one at a time, in list order', () => {
  assert.deepEqual(tipsFor({ role: 'renter', pathname: '/feed' }).map(t => t.id), ['feed-heart', 'feed-rent-buy', 'feed-hide', 'feed-save-search'])
  assert.deepEqual(tipsFor({ role: 'poster', pathname: '/feed' }), [])
  assert.deepEqual(tipsFor({ role: '', pathname: '/feed' }), [], 'nothing signed out')
  assert.ok(tipsFor({ role: 'poster', pathname: '/inbox/abc' }).some(t => t.id === 'inbox-share-contact'))
  assert.ok(tipsFor({ role: 'renter', pathname: '/inbox' }).some(t => t.id === 'inbox-share-contact'))
  assert.equal(tipMatchesRoute({ route: '/feed' }, '/feedback'), false)

  assert.equal(pickTip({ role: 'renter', pathname: '/feed' }).id, 'feed-heart')
  assert.equal(pickTip({ role: 'renter', pathname: '/feed', seen: { 'feed-heart': 1 } }).id, 'feed-rent-buy')
  assert.equal(pickTip({ role: 'renter', pathname: '/feed', hasAnchor: id => id === 'feed-hide' }).id, 'feed-hide')
  assert.equal(pickTip({ role: 'renter', pathname: '/feed', hasAnchor: () => false }), null, 'no anchor on the page, no tip')
  assert.equal(pickTip({ role: 'renter', pathname: '/feed', seen: Object.fromEntries(TIPS.map(t => [t.id, 1])) }), null)
  assert.equal(pickTip({ role: 'renter', pathname: '/nowhere' }), null)
})

// ------------------------------------------------------------------ the tour's words
test('a renter\'s tour is one screen with no picture, a poster\'s 3 or 4, each with a picture that exists', () => {
  const art = read('src/components/onboarding/TourArt.jsx')
  const keys = art.match(/const ART = \{([^}]+)\}/)[1].split(',').map(s => s.split(':')[0].trim())
  for (const role of ['renter', 'poster']) for (const chat of [true, false]) for (const messaging of [true, false]) {
    const screens = tourScreens(role, { chat, messaging })
    // Nothing a first-time renter must learn: one screen, one button. No dots and no "Step 1 of 1".
    if (role === 'renter') assert.equal(screens.length, 1, `renter chat=${chat} messaging=${messaging}`)
    else assert.ok(screens.length >= 3 && screens.length <= 4, `${role} chat=${chat} messaging=${messaging}: ${screens.length}`)
    assert.equal(new Set(screens.map(s => s.title)).size, screens.length)
    // No clip-art for a renter: the welcome is words and one choice.
    if (role === 'renter') for (const s of screens) assert.equal(s.art, null)
    else for (const s of screens) assert.ok(keys.includes(s.art), `no drawing called ${s.art}`)
  }
  assert.deepEqual(tourScreens('admin'), [])
  const tour = read('src/components/onboarding/WelcomeTour.jsx')
  assert.match(tour, /\{screens\.length > 1 && \(\s+<ol className="ob-dots"/)
  assert.match(tour, /\{screens\.length > 1 && <p className="sr-only">/)
  assert.equal(stepLabel(2, 4), 'Step 2 of 4')
})

test('the tour never promises what is switched off', () => {
  const words = (role, flags) => tourScreens(role, flags).map(s => s.title + ' ' + s.text).join(' ')
  for (const role of ['renter', 'poster']) {
    assert.doesNotMatch(words(role, { chat: false, messaging: true }), /Ask Cuna|AI home-finder|Tell Cuna/, `${role}: chat off`)
    assert.doesNotMatch(words(role, { chat: true, messaging: false }), /\bmessage/i, `${role}: messaging off`)
    // Web search is a server switch the browser cannot see: say nothing about it.
    assert.doesNotMatch(words(role, { chat: true, messaging: true }), /\bweb\b/i)
  }
  // A renter's screen is about homes. Ask Cuna is one closing sentence, and only with the chat on.
  assert.match(words('renter', { chat: true, messaging: true }), /Not sure where to start\? Ask Cuna\.$/)
  assert.match(words('renter', { chat: false, messaging: true }), /request a tour when you're ready\.$/)
  assert.match(words('poster', { chat: true, messaging: true }), /every fee/)
})

test('the last button goes somewhere real', () => {
  // A renter's tour ends in Browse with the filters open (beds, area,
  // budget), with the chat on or off; "Just browse" goes straight to Browse.
  assert.equal(RENTER_FILTERS_PATH, '/feed?filters=1')
  assert.deepEqual(tourFinish('renter', { chat: true }), { label: 'Set beds, area and budget', path: '/feed?filters=1' })
  assert.deepEqual(tourFinish('renter', { chat: false }), { label: 'Set beds, area and budget', path: '/feed?filters=1' })
  assert.deepEqual(tourAlternate('renter'), { label: 'Just browse', path: '/feed' })
  assert.equal(tourAlternate('poster'), null)
  assert.equal(ROUTES.browse, '/feed')
  // Browse reads ?filters=1, opens its filters once and takes it out of the address.
  const feed = read('src/pages/Feed.jsx')
  assert.match(feed, /searchParams\.get\('filters'\) === '1'/)
  assert.match(feed, /setFiltersOpen\(true\)\s+const rest = new URLSearchParams\(searchParams\)\s+rest\.delete\('filters'\)/)
  assert.deepEqual(tourFinish('poster', { verified: true }), { label: 'Post a listing', path: ROUTES.post })
  assert.equal(tourFinish('poster', { verified: false }).path, ROUTES.dashboard, 'an unverified poster cannot post yet')
  for (const role of ['renter', 'poster']) for (const chat of [true, false]) for (const verified of [true, false]) {
    assert.ok(routePaths.has(tourFinish(role, { chat, verified }).path.split('?')[0]))
  }
})

// ------------------------------------------------------------------ wording
const everyString = [
  ...TIPS.map(t => t.text), TIP_BUTTON, TIP_OFF_BUTTON, TIP_LABEL, ...Object.values(TIPS_AGAIN), TOUR_LABEL, ...allTourStrings(),
]

test('no em dashes, en dashes or ellipsis characters in anything a person reads', () => {
  for (const w of everyString) assert.doesNotMatch(w, /[—–…]|--/, w)
  for (const file of ['src/lib/tips.js', 'src/lib/tourContent.js', 'src/lib/onboarding.js', 'src/styles/onboarding.css',
    'src/components/onboarding/WelcomeTour.jsx', 'src/components/onboarding/Tip.jsx', 'src/components/onboarding/OnboardingHost.jsx',
    'src/components/onboarding/ShowTipsAgain.jsx', 'src/components/onboarding/TourArt.jsx']) {
    assert.doesNotMatch(read(file).replace(/--[a-z]/g, ''), /[—–]/, file)
  }
})

test('no banned wording: Cuna is never a broker or an agent, and never "Cuna\'s assistant"', () => {
  for (const w of everyString) {
    assert.doesNotMatch(w, /Cuna's assistant|the assistant|chatbot|\bbot\b/i, w)
    assert.doesNotMatch(w, /\bbroker/i, w)
    assert.doesNotMatch(w, /Cuna\b[^.]*\b(is|as|your|an|a)\s+(real estate\s+)?agent\b/i, w)
    assert.doesNotMatch(w, /Tinder|swipe right|match with/i, w)
    assert.doesNotMatch(w, /guarantee|best |perfect|always|never miss|instantly/i, w)
    // No promise about what another person will do, or about privacy that
    // depends on a setting (reply by email off shows the sender's address).
    assert.doesNotMatch(w, /gets? back to you|will reply|will answer|will respond/i, w)
    assert.doesNotMatch(w, /nothing is shared|stays? private from|never see/i, w)
    // Lead emails depend on a server setting nobody can check from here.
    assert.doesNotMatch(w, /you get an email|by email|emails? you/i, w)
  }
  // "agent" only ever means the person who posted a listing.
  for (const w of everyString.filter(x => /\bagent\b/i.test(x))) assert.match(w, /\b(an|the|its) agent\b/i, w)
})

test('homes first: nothing says "AI home-finder", and a renter\'s first screen is "Welcome to Cuna"', () => {
  for (const w of everyString) {
    assert.doesNotMatch(w, /AI home-finder/i, w)
    assert.doesNotMatch(w, /AI (assistant|helper|agent|broker)/i, w)
  }
  for (const chat of [true, false]) {
    const first = tourScreens('renter', { chat, messaging: true })[0]
    assert.equal(first.title, 'Welcome to Cuna', `chat=${chat}`)
    assert.equal(first.art, null, `chat=${chat}`)
    // No screen title opens with "AI".
    for (const role of ['renter', 'poster']) for (const s of tourScreens(role, { chat, messaging: true })) assert.doesNotMatch(s.title, /\bAI\b/, s.title)
  }
})

test('every string passes the fair-housing scan', () => {
  for (const w of everyString) {
    const found = scanDescription(w)
    const hits = [...found.blocked, ...found.flagged]
    assert.equal(hits.length, 0, `flagged "${hits.map(h => h.phrase).join(', ')}" in: ${w}`)
  }
  const live = scanDescription('perfect for young professionals, no children')
  assert.ok(live.blocked.length + live.flagged.length > 0, 'the scan itself is live')
})

// ------------------------------------------------------------------ placing a tip
const VIEW = { width: 375, height: 700 }
const TIP = { width: 300, height: 120 }
const box = (left, top, width = 40, height = 40) => ({ left, top, width, height, right: left + width, bottom: top + height })

test('a tip goes under its anchor, or above when there is no room, and never past the edge', () => {
  const under = placeTip(box(20, 100), TIP, VIEW)
  assert.equal(under.side, 'below')
  assert.equal(under.top, 150)
  assert.equal(under.left, TIP_EDGE, 'kept inside the left edge')
  const right = placeTip(box(330, 100), TIP, VIEW)
  assert.equal(right.left, VIEW.width - TIP.width - TIP_EDGE, 'kept inside the right edge')
  assert.ok(right.arrow <= TIP.width - 18 && right.arrow >= 18)
  const above = placeTip(box(20, 600), TIP, VIEW)
  assert.equal(above.side, 'above')
  assert.equal(above.top, 600 - 10 - TIP.height)
  assert.equal(placeTip(box(20, 560), TIP, VIEW, { bottom: 60 }).side, 'above', 'keeps clear of the tab bar')
})

test('a tip has no place when its anchor is out of view, has no size or nothing fits', () => {
  assert.equal(placeTip(box(20, -80), TIP, VIEW), null)
  assert.equal(placeTip(box(20, 800), TIP, VIEW), null)
  assert.equal(placeTip(box(20, 100, 0, 0), TIP, VIEW), null)
  assert.equal(placeTip(box(20, 660), TIP, VIEW, { bottom: 60 }), null, 'behind the tab bar')
  assert.equal(placeTip(box(20, 60, 40, 40), { width: 300, height: 400 }, { width: 375, height: 300 }), null)
})

test('one page view is one stay on a path, whatever the address does in place', () => {
  const a = nextView(null, '/feed')
  assert.equal(nextView(a, '/feed'), a, 'the map switch rewrites the address: same view')
  const b = nextView(a, '/history')
  assert.notEqual(b.no, a.no)
  const c = nextView(b, '/feed')
  assert.notEqual(c.no, a.no, 'coming back is a new view')
  const host = read('src/components/onboarding/OnboardingHost.jsx')
  assert.doesNotMatch(host, /key: viewKey|location\.key/, 'the view is not keyed on location.key')
})

test('tips and the tour wait for every kind of overlay the app has', () => {
  for (const part of ['[aria-modal="true"]', '[role="dialog"]', '.sheet-scrim', '.ck-scrim', '.ms-modal']) {
    assert.ok(OVERLAY_SELECTOR.includes(part), part)
  }
  const tip = read('src/components/onboarding/Tip.jsx')
  assert.match(tip, /elementFromPoint/, 'a covered anchor is not pointed at')
  assert.match(tip, /addEventListener\('click', onUse, true\)/, 'using the anchor dismisses the tip')
})

// ------------------------------------------------------------------ the build
test('onboarding.css uses tokens only: no colour written out', () => {
  const css = read('src/styles/onboarding.css').replace(/\/\*[\s\S]*?\*\//g, '')
  assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b/)
  assert.doesNotMatch(css, /\brgba?\(|\bhsla?\(/)
  assert.match(css, /prefers-reduced-motion/)
})

test('the pure files stay pure (no React, no import.meta.env, no browser globals at load)', () => {
  for (const file of ['src/lib/onboarding.js', 'src/lib/tips.js', 'src/lib/tourContent.js', 'src/lib/tipPlace.js']) {
    const src = read(file).replace(/^\s*\/\/.*$/gm, '')
    assert.doesNotMatch(src, /import\.meta|from 'react'|\bwindow\.[a-zA-Z]|\bdocument\.[a-zA-Z]/, file)
  }
})

test('no database, no network: onboarding touches localStorage only', () => {
  for (const file of ['src/lib/onboarding.js', 'src/components/onboarding/OnboardingHost.jsx', 'src/components/onboarding/Tip.jsx',
    'src/components/onboarding/WelcomeTour.jsx', 'src/components/onboarding/ShowTipsAgain.jsx']) {
    assert.doesNotMatch(read(file), /supabase|fetch\(|\/api\//, file)
  }
})

// ------------------------------------------------- renter round, 2026-12-17
test('the shortened tips and the renter\'s welcome screen say exactly this', () => {
  assert.equal(tipById('feed-rent-buy').text, 'Rent or Buy. Switch any time.')
  assert.equal(tipById('feed-hide').text, "Hide takes a home out of Browse. It's in this menu.")
  assert.equal(tipById('inbox-share-contact').text, "To talk by phone or email, share your contact info from this menu. You pick what's sent.")
  assert.equal(tipById('post-fill-notes').text, 'Paste your notes and Cuna fills in the form. It uses only what your notes say, and nothing is posted until you say so.')
  const first = tourScreens('renter', { chat: true, messaging: true })[0]
  assert.equal(first.title, 'Welcome to Cuna')
  assert.equal(first.text, "Homes to rent or buy across New York City. Save the ones you like with the heart, and request a tour when you're ready. Not sure where to start? Ask Cuna.")
  const plain = tourScreens('renter', { chat: false, messaging: true })[0]
  assert.equal(plain.title, 'Welcome to Cuna')
  assert.equal(plain.text, "Homes to rent or buy across New York City. Save the ones you like with the heart, and request a tour when you're ready.")
  // No question asked of the reader in a tip, and no exclamation mark anywhere.
  for (const t of TIPS) assert.doesNotMatch(t.text, /[?!]/, t.id)
  for (const s of allTourStrings()) assert.doesNotMatch(s, /!/, s)
})

test('the tour waits while a person is back on the page they signed up from', () => {
  const s = fakeStorage()
  const base = { signedIn: true, role: 'renter', pathname: '/listing/abc', owner: A }
  assert.equal(shouldShowTour({ ...base, busy: true }, s), false, 'held for this visit')
  assert.equal(tourDone(A, s), false, 'and not marked as seen')
  assert.equal(shouldShowTour(base, s), true, 'so it opens the next time')
  const host = read('src/components/onboarding/OnboardingHost.jsx')
  assert.match(host, /import \{ browserStorage, takeReturn \} from '\.\.\/\.\.\/lib\/keepPlace'/)
  assert.match(host, /const held = cameBack !== false/)
})
