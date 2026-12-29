import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import * as onboarding from '../src/lib/onboarding.js'
import {
  ONBOARDING_KEY, ANON, ownerKey, readOnboarding, canRemember, tipSeen, markTipSeen,
  tipsOff, setTipsOff, tipAllowed, resetOnboarding, tipsAllowedOn,
  subscribe, onboardingVersion, _forgetUnsaved,
} from '../src/lib/onboarding.js'
import { TIPS, MAX_TIPS, TIP_BUTTON, TIP_OFF_BUTTON, TIP_LABEL, TIPS_AGAIN, tipById, tipsFor, pickTip, tipMatchesRoute } from '../src/lib/tips.js'
import { placeTip, nextView, OVERLAY_SELECTOR, TIP_EDGE } from '../src/lib/tipPlace.js'
import { ROUTES, QUIET_PATHS } from '../src/lib/nav.js'
import { scanDescription } from '../src/lib/fairHousing.js'

// One-time tips only. The welcome tour was removed on 2026-12-25 (Part 1:
// cut): a first-time visitor gets no pop-up to click through.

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
test('a new owner has no tips seen and tips on', () => {
  const s = fakeStorage()
  assert.deepEqual(readOnboarding(A, s), { tips: {}, tipsOff: false })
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
  markTipSeen(A, 'feed-heart', s); setTipsOff(B, true, s); markTipSeen(null, 'feed-heart', s)
  assert.deepEqual(Object.keys(s.raw()).sort(), [ANON, A, B].sort())
  assert.equal(s.getItem(ONBOARDING_KEY + '_probe'), null)
})

test('the welcome tour is gone: no pop-up to click through, and its files and words are deleted', () => {
  for (const f of ['src/lib/tourContent.js', 'src/components/onboarding/WelcomeTour.jsx', 'src/components/onboarding/TourArt.jsx']) {
    assert.equal(existsSync(new URL('../' + f, import.meta.url)), false, f)
  }
  for (const gone of ['tourDone', 'finishTour', 'shouldShowTour', 'carryAnonToUser', 'tourAllowedOn', 'TOUR_STATES', 'TOUR_QUIET_PATHS']) {
    assert.equal(onboarding[gone], undefined, gone)
  }
  const host = read('src/components/onboarding/OnboardingHost.jsx')
  assert.doesNotMatch(host, /WelcomeTour|tourOpen|wantsTour|finishTour|<Sheet/)
  assert.doesNotMatch(read('src/styles/onboarding.css'), /ob-tour|ob-dot|ob-art/)
  assert.doesNotMatch(read('src/main.jsx'), /WelcomeTour/)
  // "Show tips again" speaks of tips only.
  assert.equal(TIPS_AGAIN.title, 'Tips')
  for (const w of Object.values(TIPS_AGAIN)) assert.doesNotMatch(w, /tour|welcome/i, w)
  // An entry written while the tour existed still reads: its tips and switch are kept, the tour field is dropped.
  const old = fakeStorage({ [ONBOARDING_KEY]: JSON.stringify({ [A]: { tour: 'done', tips: { 'feed-heart': 1 }, tipsOff: true } }) })
  assert.deepEqual(readOnboarding(A, old), { tips: { 'feed-heart': 1 }, tipsOff: true })
})

test('a tip is dismissed once, for that owner only', () => {
  const s = fakeStorage()
  markTipSeen(A, 'feed-heart', s)
  assert.equal(tipSeen(A, 'feed-heart', s), true)
  assert.equal(tipSeen(A, 'feed-save-search', s), false)
  assert.equal(tipSeen(B, 'feed-heart', s), false)
  assert.equal(tipSeen(null, 'feed-heart', s), false)
})

test('owner fencing: one person never changes or reads another entry', () => {
  const s = fakeStorage()
  markTipSeen(A, 'feed-heart', s)
  const before = JSON.stringify(s.raw()[A])
  markTipSeen(B, 'feed-save-search', s); setTipsOff(B, true, s); resetOnboarding(B, s)
  assert.equal(JSON.stringify(s.raw()[A]), before)
  assert.equal(tipSeen(B, 'feed-save-search', s), false)
  assert.equal(tipSeen(A, 'feed-heart', s), true)
})

test('a tip may show from the first visit (no tour to wait for), once, and never while tips are off', () => {
  const s = fakeStorage()
  assert.equal(tipAllowed(A, 'feed-heart', s), true)
  markTipSeen(A, 'feed-heart', s)
  assert.equal(tipAllowed(A, 'feed-heart', s), false)
  assert.equal(tipAllowed(A, 'feed-save-search', s), true)
  setTipsOff(A, true, s)
  assert.equal(tipAllowed(A, 'feed-save-search', s), false)
  setTipsOff(A, false, s)
  assert.equal(tipAllowed(A, 'feed-save-search', s), true)
})

test('"Show tips again" brings back the tips for that owner only', () => {
  const s = fakeStorage()
  markTipSeen(A, 'feed-heart', s); setTipsOff(A, true, s)
  markTipSeen(B, 'feed-heart', s)
  resetOnboarding(A, s)
  assert.deepEqual(readOnboarding(A, s), { tips: {}, tipsOff: false })
  assert.equal(tipSeen(B, 'feed-heart', s), true)
})

test('subscribers hear every change', () => {
  const s = fakeStorage()
  let calls = 0
  const before = onboardingVersion()
  const stop = subscribe(() => { calls += 1 })
  setTipsOff(A, true, s); markTipSeen(A, 'feed-heart', s); resetOnboarding(A, s)
  assert.equal(calls, 3)
  assert.ok(onboardingVersion() > before)
  stop()
  setTipsOff(A, true, s)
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

test('private mode: nothing throws, nothing is remembered between visits, and a closed tip stays closed for the page', () => {
  _forgetUnsaved()
  for (const s of [blocked, null]) {
    assert.equal(canRemember(s), false)
    assert.deepEqual(readOnboarding(A, s), { tips: {}, tipsOff: false })
    assert.equal(markTipSeen(A, 'feed-heart', s), false, 'the write reports that it was not stored')
    assert.equal(tipSeen(A, 'feed-heart', s), true, 'but it holds for the rest of this page')
    assert.doesNotThrow(() => { setTipsOff(A, true, s); resetOnboarding(A, s) })
    _forgetUnsaved()
    assert.equal(tipSeen(A, 'feed-heart', s), false)
  }
  assert.equal(canRemember(fakeStorage()), true)
})

test('damaged storage reads as empty and is repaired by the next write', () => {
  for (const bad of ['not json', '[1,2]', '"text"', 'null', JSON.stringify({ [A]: 'x', [B]: { tour: 'weird', tips: [1], tipsOff: 'yes' } })]) {
    const s = fakeStorage({ [ONBOARDING_KEY]: bad })
    assert.deepEqual(readOnboarding(A, s), { tips: {}, tipsOff: false })
    assert.deepEqual(readOnboarding(B, s), { tips: {}, tipsOff: false })
    markTipSeen(A, 'feed-heart', s)
    assert.equal(tipSeen(A, 'feed-heart', s), true)
  }
})

// ------------------------------------------------------------------ where tips show
test('tips stay off the quiet, admin, legal and finish-your-profile pages', () => {
  for (const p of [...QUIET_PATHS, '/complete-profile', '/admin', '/admin/anything', '/terms', '/privacy', '/auth/confirm', '/register/pro']) {
    assert.equal(tipsAllowedOn(p), false, p)
  }
  for (const p of ['/ask', '/feed', '/history', '/profile', '/dashboard', '/post-listing', '/inbox', '/listing/123', '/administrator']) {
    assert.equal(tipsAllowedOn(p), true, p)
  }
})

// ------------------------------------------------------------------ tips registry
const mainJsx = read('src/main.jsx')
const routePaths = new Set([...mainJsx.matchAll(/<Route\s+path="([^"]+)"/g)].map(m => m[1]))
const navPaths = new Set(Object.values(ROUTES).map(p => p.split('?')[0]))

test('at most THREE tips, all for a renter: save a home, save a search, what an agent sees on a tour request', () => {
  assert.equal(MAX_TIPS, 3)
  assert.ok(TIPS.length <= MAX_TIPS, `${TIPS.length} tips`)
  assert.deepEqual(TIPS.map(t => t.id), ['feed-heart', 'feed-save-search', 'profile-privacy'])
  assert.deepEqual(TIPS.map(t => t.route), ['/feed', '/feed', '/profile'])
  assert.equal(new Set(TIPS.map(t => t.id)).size, TIPS.length)
  for (const t of TIPS) {
    assert.match(t.id, /^[a-z][a-z0-9-]+$/, t.id)
    assert.equal(t.role, 'renter', t.id)
    assert.ok(t.text.length >= 20 && t.text.length <= 140, `${t.id}: ${t.text.length} characters`)
    assert.equal(tipById(t.id), t)
  }
  assert.equal(tipById('nope'), null)
  // An agent, an owner and a signed-out visitor get none at all.
  for (const pathname of ['/dashboard', '/post-listing', '/inbox', '/feed', '/profile']) {
    assert.deepEqual(tipsFor({ role: 'poster', pathname }), [], pathname)
    assert.deepEqual(tipsFor({ role: '', pathname }), [], pathname)
  }
  // The deleted ones are gone from the list.
  for (const gone of ['feed-rent-buy', 'feed-hide', 'saved-hidden', 'inbox-share-contact', 'post-fill-notes', 'post-checkup', 'dashboard-leads']) assert.equal(tipById(gone), null, gone)
})

test('every tip route is a real page: in nav.js and routed in main.jsx', () => {
  assert.ok(routePaths.size > 20, 'main.jsx routes were read')
  for (const t of TIPS) {
    assert.ok(navPaths.has(t.route), `${t.id}: ${t.route} is not in ROUTES (src/lib/nav.js)`)
    assert.ok(routePaths.has(t.route), `${t.id}: ${t.route} is not a <Route> in src/main.jsx`)
    assert.equal(tipsAllowedOn(t.route), true, `${t.id} sits on a page where onboarding is silent`)
  }
})

// Each tip needs one element to point at. The id is written exactly once
// in src/ outside the tip list (comment lines aside), in the file for its
// page, and reaches the
// page as a data-tip attribute: directly, or through the tipIds prop of
// ListingCard.
const TIP_ANCHORS = {
  'feed-heart': 'src/pages/Feed.jsx',
  'feed-save-search': 'src/pages/Feed.jsx',
  'profile-privacy': 'src/pages/Profile.jsx',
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

test('only the kept tips have anchors: the deleted tips\' ids, props and attributes are gone from src/', () => {
  const card = read('src/components/listing/ListingCard.jsx')
  assert.match(card, /data-tip=\{tipIds\?\.heart\}/)
  assert.doesNotMatch(card, /tipIds\?\.menu/)
  // Only the feed's first card carries it, so the id is on the page once.
  assert.match(read('src/pages/Feed.jsx'), /tipIds=\{i === 0 \? FIRST_CARD_TIPS : undefined\}/)
  assert.match(read('src/pages/Feed.jsx'), /const FIRST_CARD_TIPS = \{ heart: 'feed-heart' \}/)
  assert.match(read('src/pages/Feed.jsx'), /\{\.\.\.SAVE_SEARCH_TIP\}/)
  // "What you share" on Profile is where the third tip points.
  assert.match(read('src/pages/Profile.jsx'), /<h2 className="ac-h" data-tip="profile-privacy">What you share<\/h2>/)
  // The shared components no longer take a tip id.
  for (const f of ['src/components/ui/Menu.jsx', 'src/components/ui/Segmented.jsx', 'src/components/post/FormBits.jsx', 'src/components/inbox/Thread.jsx']) {
    assert.doesNotMatch(read(f), /data-tip|\btip\b/, f)
  }
  // Every data-tip in src/ belongs to one of the three.
  const ids = new Set(TIPS.map(t => t.id))
  for (const f of sourceFiles('src')) {
    for (const m of read(f).matchAll(/data-tip(?:=|': )["']([a-z0-9-]+)["']/g)) assert.ok(ids.has(m[1]), `${f}: ${m[1]}`)
    for (const gone of ['feed-rent-buy', 'feed-hide', 'saved-hidden', 'inbox-share-contact', 'post-fill-notes', 'post-checkup', 'dashboard-leads']) {
      assert.ok(!read(f).includes(`'${gone}'`) && !read(f).includes(`"${gone}"`), `${f} still names ${gone}`)
    }
  }
})

test('tips are picked by role and page, one at a time, in list order', () => {
  assert.deepEqual(tipsFor({ role: 'renter', pathname: '/feed' }).map(t => t.id), ['feed-heart', 'feed-save-search'])
  assert.deepEqual(tipsFor({ role: 'renter', pathname: '/profile' }).map(t => t.id), ['profile-privacy'])
  assert.deepEqual(tipsFor({ role: 'poster', pathname: '/feed' }), [])
  assert.deepEqual(tipsFor({ role: '', pathname: '/feed' }), [], 'nothing signed out')
  assert.equal(tipMatchesRoute({ route: '/feed' }, '/feedback'), false)

  assert.equal(pickTip({ role: 'renter', pathname: '/feed' }).id, 'feed-heart')
  assert.equal(pickTip({ role: 'renter', pathname: '/feed', seen: { 'feed-heart': 1 } }).id, 'feed-save-search')
  assert.equal(pickTip({ role: 'renter', pathname: '/feed', hasAnchor: id => id === 'feed-save-search' }).id, 'feed-save-search')
  assert.equal(pickTip({ role: 'renter', pathname: '/feed', hasAnchor: () => false }), null, 'no anchor on the page, no tip')
  assert.equal(pickTip({ role: 'renter', pathname: '/feed', seen: Object.fromEntries(TIPS.map(t => [t.id, 1])) }), null)
  assert.equal(pickTip({ role: 'renter', pathname: '/nowhere' }), null)
})

// ------------------------------------------------------------------ wording
const everyString = [
  ...TIPS.map(t => t.text), TIP_BUTTON, TIP_OFF_BUTTON, TIP_LABEL, ...Object.values(TIPS_AGAIN),
]

test('no em dashes, en dashes or ellipsis characters in anything a person reads', () => {
  for (const w of everyString) assert.doesNotMatch(w, /[—–…]|--/, w)
  for (const file of ['src/lib/tips.js', 'src/lib/onboarding.js', 'src/styles/onboarding.css',
    'src/components/onboarding/Tip.jsx', 'src/components/onboarding/OnboardingHost.jsx',
    'src/components/onboarding/ShowTipsAgain.jsx']) {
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

test('homes first: nothing says "AI home-finder"', () => {
  for (const w of everyString) {
    assert.doesNotMatch(w, /AI home-finder/i, w)
    assert.doesNotMatch(w, /AI (assistant|helper|agent|broker)/i, w)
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

test('a tip on a heading sits above it, never over the lines under it', () => {
  // The Profile tip points at the heading of "What you share": under it are
  // the words and the first box it is about.
  assert.equal(tipById('profile-privacy').side, 'above')
  assert.deepEqual(TIPS.filter(t => t.side).map(t => t.id), ['profile-privacy'])
  const heading = box(16, 300, 343, 24)
  assert.equal(placeTip(heading, TIP, VIEW).side, 'below', 'the usual place would cover them')
  const above = placeTip(heading, TIP, VIEW, { side: 'above' })
  assert.equal(above.side, 'above')
  assert.equal(above.top + TIP.height, 300 - 10, 'ends above the heading')
  // No room above (the heading is at the top of the window): it steps aside.
  assert.equal(placeTip(box(16, 80, 343, 24), TIP, VIEW, { side: 'above' }), null)
  const read = (p) => readFileSync(new URL('../src/' + p, import.meta.url), 'utf8')
  assert.match(read('components/onboarding/OnboardingHost.jsx'), /side=\{tip\.side\}/)
  assert.match(read('components/onboarding/Tip.jsx'), /\{ bottom, side \}/)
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

test('tips wait for every kind of overlay the app has', () => {
  for (const part of ['[aria-modal="true"]', '[role="dialog"]', '.sheet-scrim', '.ck-scrim']) {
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
  for (const file of ['src/lib/onboarding.js', 'src/lib/tips.js', 'src/lib/tipPlace.js']) {
    const src = read(file).replace(/^\s*\/\/.*$/gm, '')
    assert.doesNotMatch(src, /import\.meta|from 'react'|\bwindow\.[a-zA-Z]|\bdocument\.[a-zA-Z]/, file)
  }
})

test('no database, no network: onboarding touches localStorage only', () => {
  for (const file of ['src/lib/onboarding.js', 'src/components/onboarding/OnboardingHost.jsx', 'src/components/onboarding/Tip.jsx',
    'src/components/onboarding/ShowTipsAgain.jsx']) {
    assert.doesNotMatch(read(file), /supabase|fetch\(|\/api\//, file)
  }
})

// ------------------------------------------------- Part 1: cut, 2026-12-25
test('the three tips say exactly this', () => {
  assert.equal(tipById('feed-heart').text, 'Tap the heart to save a Cuna. Saves are private.')
  assert.equal(tipById('feed-save-search').text, 'Save this search to hear when a new match is posted.')
  assert.equal(tipById('profile-privacy').text, 'Agents see only what you switch on here when you request a tour.')
  // No question asked of the reader in a tip, and no exclamation mark anywhere.
  for (const t of TIPS) assert.doesNotMatch(t.text, /[?!]/, t.id)
})

test('no tip on the page a person came back to after signing up to finish something', () => {
  const host = read('src/components/onboarding/OnboardingHost.jsx')
  assert.match(host, /import \{ browserStorage, takeReturn \} from '\.\.\/\.\.\/lib\/keepPlace'/)
  assert.match(host, /const back = Boolean\(takeReturn\(browserStorage\(\)\)\)\s+if \(back\) usedView\.current = viewKey/)
  // Tips wait until that has been read, and one page view shows one tip at most.
  assert.match(host, /cameBack !== null/)
  assert.match(host, /if \(!tipsOn \|\| usedView\.current === viewKey\) return/)
})
