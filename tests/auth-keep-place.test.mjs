// Signing up keeps your place (src/lib/keepPlace.js) and the pages that use
// it. Run: npm run test:auth
import test from 'node:test'
import assert from 'node:assert/strict'
import { redirectFor } from '../src/lib/nav.js'
import { readFileSync } from 'node:fs'
import {
  KEEP_PLACE_KEY, HAS_ACCOUNT_KEY, KEEP_PLACE_HOURS, TAP_ACTIONS,
  rememberTap, takeTap, rememberReturn, takeReturn, forgetPlace, markHasAccount, hasAccount, signUpDoor, doorFor,
} from '../src/lib/keepPlace.js'

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')
const HOUR = 60 * 60 * 1000
const NOW = Date.UTC(2026, 11, 17, 15)

function fakeStorage(initial = {}) {
  const m = new Map(Object.entries(initial))
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)) },
    removeItem: (k) => { m.delete(k) },
    keys: () => [...m.keys()],
  }
}
const blocked = {
  getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') }, removeItem() { throw new Error('blocked') },
}

test('one key, five words, one hour', () => {
  assert.equal(KEEP_PLACE_KEY, 'cuna_keep_place')
  assert.equal(HAS_ACCOUNT_KEY, 'cuna_has_account')
  assert.equal(KEEP_PLACE_HOURS, 1)
  assert.deepEqual(TAP_ACTIONS, ['tour', 'save', 'question', 'message', 'report'])
})

test('a tap is remembered for its page and taken once', () => {
  const s = fakeStorage()
  assert.equal(rememberTap(s, { path: '/listing/abc-123', action: 'tour', id: 'abc-123' }, NOW), true)
  assert.deepEqual(s.keys(), [KEEP_PLACE_KEY], 'one key, nothing else')
  assert.equal(takeTap(s, '/listing/other', {}, NOW), null, 'another page gets nothing')
  assert.deepEqual(takeTap(s, '/listing/abc-123', {}, NOW + HOUR), { action: 'tour', id: 'abc-123' })
  assert.equal(takeTap(s, '/listing/abc-123', {}, NOW + HOUR), null, 'used once')
})

test('a component takes only the tap it can reopen; the rest stays for the one that can', () => {
  const s = fakeStorage()
  rememberTap(s, { path: '/listing/abc', action: 'message', id: 'abc' }, NOW)
  assert.equal(takeTap(s, '/listing/abc', { actions: ['tour', 'question', 'save'] }, NOW), null)
  assert.equal(takeTap(s, '/listing/abc', { actions: ['message'], id: 'zzz' }, NOW), null, 'a card for another home')
  assert.deepEqual(takeTap(s, '/listing/abc', { actions: ['message'], id: 'abc' }, NOW), { action: 'message', id: 'abc' })
})

test('a tap is ignored after an hour, and one from the future too', () => {
  const s = fakeStorage()
  rememberTap(s, { path: '/listing/abc', action: 'save', id: 'abc' }, NOW)
  assert.equal(takeTap(s, '/listing/abc', {}, NOW + HOUR + 1), null)
  assert.equal(takeTap(s, '/listing/abc', {}, NOW), null, 'and it was dropped')
  rememberTap(s, { path: '/listing/abc', action: 'save', id: 'abc' }, NOW)
  assert.equal(takeTap(s, '/listing/abc', {}, NOW - HOUR), null)
})

test('only the four words and a same-site page are kept; nothing typed', () => {
  const s = fakeStorage()
  for (const bad of [
    { path: '/listing/abc', action: 'send' },
    { path: '/listing/abc', action: 'tour; drop' },
    { path: 'https://example.com/listing/abc', action: 'tour' },
    { path: '//example.com', action: 'tour' },
    { path: '/login?next=/feed', action: 'tour' },
    { path: '/register', action: 'save' },
    { path: '/auth/confirm', action: 'save' },
    { path: '/' + 'x'.repeat(400), action: 'tour' },
    {},
  ]) assert.equal(rememberTap(s, bad, NOW), false, JSON.stringify(bad))
  assert.deepEqual(s.keys(), [])

  rememberTap(s, { path: '/listing/abc?from=share', action: 'question', id: 'not an id <script>', message: 'hello', text: 'typed words' }, NOW)
  const stored = JSON.parse(s.getItem(KEEP_PLACE_KEY))
  assert.deepEqual(Object.keys(stored.tap).sort(), ['action', 'at', 'path'], 'a strange id is left out, extra fields never stored')
  assert.equal(stored.tap.path, '/listing/abc', 'the page without its query')
  assert.doesNotMatch(s.getItem(KEEP_PLACE_KEY), /hello|typed words|script/)
})

test('the page to come back to: remembered, taken once, an hour at most, never the front door', () => {
  const s = fakeStorage()
  assert.equal(rememberReturn(s, '/', NOW), false)
  assert.equal(rememberReturn(s, 'https://example.com', NOW), false)
  assert.equal(takeReturn(s, NOW), '')
  assert.equal(rememberReturn(s, '/ask', NOW), true)
  assert.equal(takeReturn(s, NOW + HOUR), '/ask')
  assert.equal(takeReturn(s, NOW + HOUR), '', 'once')
  rememberReturn(s, '/ask', NOW)
  assert.equal(takeReturn(s, NOW + HOUR + 1), '', 'not after an hour')
  assert.deepEqual(s.keys(), [], 'an empty entry leaves no key behind')
})

test('a tap also counts as a place to come back to, and taking one leaves the other', () => {
  const s = fakeStorage()
  rememberTap(s, { path: '/listing/abc', action: 'tour', id: 'abc' }, NOW)
  assert.equal(takeReturn(s, NOW), '/listing/abc')
  assert.deepEqual(takeTap(s, '/listing/abc', {}, NOW), { action: 'tour', id: 'abc' })
  assert.deepEqual(s.keys(), [])
})

test('storage that is blocked or holds rubbish breaks nothing', () => {
  assert.equal(rememberTap(blocked, { path: '/listing/abc', action: 'tour' }, NOW), true)
  assert.equal(takeTap(blocked, '/listing/abc', {}, NOW), null)
  assert.equal(takeReturn(blocked, NOW), '')
  assert.equal(hasAccount(blocked), false)
  markHasAccount(blocked)
  for (const junk of ['not json', '[]', '"x"', '{"tap":5}', '{"tap":{"path":"/listing/abc","action":"wire money","at":' + NOW + '}}']) {
    const s = fakeStorage({ [KEEP_PLACE_KEY]: junk })
    assert.equal(takeTap(s, '/listing/abc', {}, NOW), null, junk)
    assert.equal(takeReturn(s, NOW), '', junk)
  }
  assert.equal(takeTap(null, '/listing/abc', {}, NOW), null)
  assert.equal(takeReturn(undefined, NOW), '')
})

test('which door: sign-up for someone new, sign-in for a browser that has had an account', () => {
  const s = fakeStorage()
  assert.equal(hasAccount(s), false)
  markHasAccount(s)
  assert.equal(hasAccount(s), true)
  assert.equal(s.getItem(HAS_ACCOUNT_KEY), '1', 'a flag only: no id, no address')

  assert.equal(doorFor({ hasNext: true, known: false }), 'register')
  assert.equal(doorFor({ hasNext: true, known: true }), 'login')
  assert.equal(doorFor({ hasNext: true, known: true, wantsNew: true }), 'register', 'Login\'s "Sign up" is never bounced back')
  assert.equal(doorFor({ hasNext: false, known: true }), 'register', 'a plain visit to the sign-up page stays there')

  assert.equal(signUpDoor('/listing/abc'), '/register?next=%2Flisting%2Fabc')
  assert.equal(signUpDoor('/ask?x=1'), '/register?next=%2Fask%3Fx%3D1')
  assert.equal(signUpDoor('https://example.com'), '/register')
  assert.equal(signUpDoor('/'), '/register')
})

// ---------------------------------------------------------------- wiring
const register = read('src/pages/Register.jsx')
const login = read('src/pages/Login.jsx')
const checkEmail = read('src/components/CheckEmail.jsx')
const listing = read('src/pages/ListingDetail.jsx')
const message = read('src/components/MessageButton.jsx')
const host = read('src/components/onboarding/OnboardingHost.jsx')
const auth = read('src/context/AuthContext.jsx')
const main = read('src/main.jsx')

test('signed-out taps on a listing go to Create account and are remembered', () => {
  for (const [fn, word] of [['handleToggleSave', 'save'], ['handleRequestTour', 'tour'], ['handleAskQuestion', 'question']]) {
    const at = listing.indexOf(`function ${fn}()`)
    assert.ok(at > 0, fn)
    assert.match(listing.slice(at, at + 120), new RegExp(`if \\(!user\\) \\{ requireAccount\\('${word}'\\); return \\}`), fn)
  }
  assert.match(listing, /rememberTap\(browserStorage\(\), \{ path: here, action, id: String\(id\) \}\)/)
  assert.match(listing, /navigate\(signUpDoor\(here\)\)/)
  assert.doesNotMatch(listing, /navigate\('\/login/)
  assert.match(message, /rememberTap\(browserStorage\(\), \{ path: here, action: 'message', id: String\(listing\.id\) \}\)/)
  assert.match(message, /navigate\(signUpDoor\(here\)\)/)
  assert.doesNotMatch(message, /\/login\?next/)
  // A home that is off the market has no Message button at all (no greyed
  // one beside a live Request a tour), and nothing reopens the box there.
  assert.match(message, /if \(!takesMessages\(listing\)\) return null/)
  assert.doesNotMatch(message, /Messages closed/)
  assert.match(message, /const canReopen = .*&& takesMessages\(listing\)\n/)
})

test('back on the listing, the thing tapped reopens: a form opens, nothing is sent', () => {
  assert.match(listing, /const actions = profile\.role === 'renter' \? \['tour', 'question', 'save', 'report'\] : \['report'\]/)
  assert.match(listing, /takeTap\(browserStorage\(\), '\/listing\/' \+ id, \{ actions, id: String\(id\) \}\)/)
  // Report reopens its form too, and every signed-out tap says why first.
  assert.match(listing, /if \(tap\.action === 'report'\) setShowReport\(true\)/)
  assert.match(listing, /else if \(tap\.action === 'tour'\) handleRequestTour\(\)/)
  assert.match(listing, /requireAccount\('report'\)/)
  assert.match(listing, /if \(ACCOUNT_REASON\[action\]\) toast\(ACCOUNT_REASON\[action\]\)/)
  assert.match(listing, /else if \(tap\.action === 'question'\) handleAskQuestion\(\)/)
  // Only once signed in with a role and the listing has loaded. Report is
  // open to any account, so it reopens for any role; the rest for a renter.
  assert.match(listing, /if \(!user \|\| !profile\?\.role \|\| !listing \|\|/)
  // The listing page still makes no request of its own to /api/ and inserts no inquiry.
  assert.doesNotMatch(listing, /fetch\(|from\('inquiries'\)/)
  // No action is ever read from the address bar.
  for (const src of [listing, message]) assert.doesNotMatch(src, /searchParams\.get\('(action|tap|open)'\)|[?&](action|tap)=/)
  assert.match(message, /takeTap\(browserStorage\(\), location\.pathname, \{ actions: \['message'\], id: String\(listing\.id\) \}\)\) start\(\)/)
})

test('the sign-up page: new copy, keeps next on every link, and forwards someone who has an account', () => {
  assert.match(register, /title="Create your account"/)
  assert.match(register, /promise="It takes a minute\."/)
  assert.match(register, /toast\.success\("You're in\."\)/)
  assert.match(register, /if \(door === 'login'\) return <Navigate to=\{loginHref\} replace \/>/)
  assert.match(register, /<Link to=\{loginHref\} className="au-link">Sign in<\/Link>/)
  assert.match(register, /<CheckEmail email=\{confirmEmail\} next=\{next\}/)
  assert.match(register, /rememberReturn\(browserStorage\(\), next\)/)
  assert.match(login, /title="Sign in"/)
  assert.match(login, /promise="Pick up where you left off\."/)
  assert.match(login, /`\/register\?next=\$\{encodeURIComponent\(next\)\}&new=1`/)
  for (const src of [register, login]) assert.doesNotMatch(src, /!<|!'|!"|—/, 'no exclamation marks, no em dashes')
})

test('"Check your email" says to use this browser only when there is a place to come back to', () => {
  assert.match(checkEmail, /\{next && next !== '\/' && <p className="au-text">Open the link in this browser to pick up where you left off\.<\/p>\}/)
  assert.match(checkEmail, /Any device works\./, 'the old promise stays true: the account works anywhere')
})

test('the browser remembers it has had a sign-in, and a signed-in person never sees the sign-up page', () => {
  assert.equal((auth.match(/markHasAccount\(browserStorage\(\)\)/g) || []).length, 2, 'on load and on every sign-in')
  assert.match(main, /<Route path="\/register" element=\{user \? <SignedInGoesOn \/> : <Register \/>\} \/>/)
  assert.match(main, /return <Navigate to=\{safeNextPath\(params\.get\('next'\)\)\} replace \/>/)
})

test('no tip pops up on the page a person came back to (the welcome tour itself is gone)', () => {
  assert.match(host, /takeReturn\(browserStorage\(\)\)/)
  assert.match(host, /if \(back\) usedView\.current = viewKey/)
  assert.doesNotMatch(host, /shouldShowTour|WelcomeTour/)
})

test('routes: a mistyped link gets its own page; Inbox is always routed; a renter\'s /alerts lands in Inbox', () => {
  assert.match(main, /<Route path="\*" element=\{<NotFound \/>\} \/>/)
  for (const p of ['/index.html', '/app.html']) assert.ok(main.includes(`<Route path="${p}" element={<Navigate to="/" replace />} />`), p)
  // Old addresses are one table in nav.js, drawn as one <Navigate replace> each.
  assert.equal(redirectFor('/swipe'), '/feed')
  assert.equal(redirectFor('/matches'), '/history')
  assert.match(main, /\{REDIRECTS\.map\(r => <Route key=\{r\.from\} path=\{r\.from\} element=\{<Navigate to=\{r\.to\} replace \/>\} \/>\)\}/)
  assert.ok(main.includes('<Route path="/inbox" element={<ProtectedRoute><Inbox /></ProtectedRoute>} />'))
  assert.ok(main.includes('<Route path="/inbox/:id" element={<ProtectedRoute><Inbox /></ProtectedRoute>} />'))
  assert.doesNotMatch(main, /MESSAGING_ON/)
  assert.match(main, /profile\?\.role === 'renter' \? <Navigate to="\/inbox\?tab=updates" replace \/> : <Alerts \/>/)
  const notFound = read('src/pages/NotFound.jsx')
  assert.match(notFound, /title="We could not find that page" text="The link may be mistyped, or the page may have moved\."/)
  assert.match(notFound, /Go home/); assert.match(notFound, /Go to the front page/)
  // The homes are the first way on from a dead link, for everyone; Ask Cuna follows.
  assert.match(notFound, /<Link to=\{ROUTES\.browse\} className="btn-primary">Browse Cunas<\/Link>/)
  assert.match(notFound, /\{CHAT_ENABLED && <Link to=\{ROUTES\.ask\} className="btn-secondary">Ask Cuna<\/Link>\}/)
  // Browse needs no account: /feed has no guard, and the pages that need one still do.
  assert.ok(main.includes('<Route path="/feed" element={<FeedRoute />} />'))
  assert.match(main, /if \(!user\) return <Navigate to=\{'\/login\?next=' \+ encodeURIComponent\(location\.pathname \+ location\.search\)\} replace \/>/)
  assert.match(main, /<ProtectedRoute role="renter"><SwipeHistory \/><\/ProtectedRoute>/)
})

test('a signed-out tap in Browse is remembered the same way, and a save comes back to the same search', () => {
  const feed = read('src/pages/Feed.jsx')
  assert.match(feed, /rememberTap\(browserStorage\(\), \{ path: here, action: 'save', id: String\(listing\.id\) \}\)/)
  assert.match(feed, /rememberTap\(browserStorage\(\), \{ path: '\/listing\/' \+ listing\.id, action: 'tour', id: String\(listing\.id\) \}\)/)
  assert.match(feed, /takeTap\(browserStorage\(\), '\/feed', \{ actions: \['save'\] \}\)/)
  assert.doesNotMatch(feed, /navigate\('\/login/)
  // The search rides in the address; the tap is kept for the page without it.
  const s = fakeStorage()
  const here = '/feed?type=rent&hood=tribeca&price_max=6000&beds_min=2'
  assert.equal(rememberTap(s, { path: here, action: 'save', id: 'abc-123' }, NOW), true)
  assert.equal(signUpDoor(here), '/register?next=' + encodeURIComponent(here))
  assert.equal(takeTap(s, '/listing/abc-123', { actions: ['tour', 'question', 'save'], id: 'abc-123' }, NOW), null, 'the listing page leaves it alone')
  assert.equal(takeReturn(s, NOW), here, 'the way back keeps the search')
  assert.deepEqual(takeTap(s, '/feed', { actions: ['save'] }, NOW), { action: 'save', id: 'abc-123' })
  assert.equal(takeTap(s, '/feed', { actions: ['save'] }, NOW), null, 'once')
  // A visitor who chose nothing comes back to plain /feed (browsePath), and the tap is still found there.
  const plain = fakeStorage()
  assert.equal(rememberTap(plain, { path: '/feed', action: 'save', id: 'abc-123' }, NOW), true)
  assert.equal(signUpDoor('/feed'), '/register?next=%2Ffeed')
  assert.equal(takeReturn(plain, NOW), '/feed')
  assert.deepEqual(takeTap(plain, '/feed', { actions: ['save'] }, NOW), { action: 'save', id: 'abc-123' })
})

test('sign-out forgets the tap and the page: a tap never acts for the next person on this browser', () => {
  const s = fakeStorage()
  rememberTap(s, { path: '/listing/abc', action: 'save', id: 'abc' }, NOW)
  forgetPlace(s)
  assert.deepEqual(s.keys(), [])
  assert.equal(takeTap(s, '/listing/abc', {}, NOW + 1), null)
  assert.equal(takeReturn(s, NOW + 1), '')
  assert.doesNotThrow(() => { forgetPlace(null); forgetPlace(blocked) })
  const auth = read('src/context/AuthContext.jsx')
  assert.match(auth, /if \(event === 'SIGNED_OUT'\) \{ forgetPlace\(browserStorage\(\)\); forgetClaim\(browserStorage\(\)\) \}/)
})

test('Privacy says what the browser now keeps, in both places', () => {
  const privacy = read('src/pages/Privacy.jsx')
  assert.ok(privacy.includes('If you are not signed in, your chat is not saved. It is held in your own browser tab and cleared when you close it. If you create an account while a chat is open, your browser keeps a copy, marked with the email address you typed, for up to 24 hours so the chat is still there after you confirm your email. That copy stays in your browser and only that account gets it back. It is removed once the chat is added to your account (a note that it was added, with no chat in it, stays for up to 24 hours), when you start a new chat or sign out, or the next time Cuna is opened in that browser after the 24 hours.'))
  const flat = privacy.replace(/\s+/g, ' ')
  assert.ok(flat.includes('a cached copy of the neighborhood map shapes, a note that this browser has signed in to Cuna (no account details), for up to an hour a note of the page you were on when you went to sign in or sign up, and, for up to 24 hours after you create an account while a chat is open, a copy of your signed-out chat with the email address you typed.'))
  assert.ok(flat.includes('Signing out clears that chat copy and the page note.'))
  // The visit count, the closed install offer and the tips are named too.
  assert.ok(flat.includes('how many times you have opened Cuna on this device and when the latest visit began (so the offer to install the app waits for a second visit), when you last closed that offer, and which one-time tips you have dismissed or switched off.'))
  // The old quiz is gone: Privacy no longer lists its answers among what the browser keeps, and the app clears what it left behind.
  assert.doesNotMatch(flat, /in-progress quiz answers|clears the quiz answers/)
  assert.match(read('src/main.jsx'), /for \(const key of \['cuna_newtony_answers', 'cuna_newtony_pending_save'\]\) localStorage\.removeItem\(key\)/)
  // A renter has no bell: the legal pages name the Inbox.
  assert.doesNotMatch(flat, /under the bell in the app|bell notifications|inbox and under the bell/)
  assert.doesNotMatch(read('src/pages/Terms.jsx').replace(/\s+/g, ' '), /under the bell/)
})
