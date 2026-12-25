// The decisions behind the install banner (src/lib/pwa.js), as plain
// functions, plus checks on how it is wired. No browser: `npm run test:pwa`.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  dismissedRecently, isIosDevice, isIosSafari, inWrapperApp, isQuietPath, isNewBuild, DISMISS_DAYS, getState, promptInstall,
  dayKey, readVisits, nextVisit, isReturnVisit, returnVisit, VISITS_KEY, VISITS_BEFORE_PROMPT, VISIT_GAP_MINUTES,
} from '../src/lib/pwa.js'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(resolve(ROOT, p), 'utf8')
const DAY = 24 * 60 * 60 * 1000

const IPHONE_SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'
const IPHONE_CHROME = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1'
const IPHONE_INSTAGRAM = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 360.0.0.30.80'
const IPAD_SAFARI = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15'
const ANDROID_CHROME = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
const MAC_CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

test('a dismissed banner stays away for 30 days, then may come back', () => {
  const now = Date.UTC(2026, 11, 13)
  assert.equal(DISMISS_DAYS, 30)
  assert.equal(dismissedRecently(null, now), false)
  assert.equal(dismissedRecently('', now), false)
  assert.equal(dismissedRecently('not a number', now), false)
  assert.equal(dismissedRecently(String(now), now), true)
  assert.equal(dismissedRecently(String(now - 29 * DAY), now), true)
  assert.equal(dismissedRecently(String(now - 30 * DAY + 1), now), true)
  assert.equal(dismissedRecently(String(now - 30 * DAY), now), false)
  assert.equal(dismissedRecently(String(now - 400 * DAY), now), false)
})

test('iPhone and iPad are recognised; an iPad that says it is a Mac is told apart by touch', () => {
  assert.equal(isIosDevice(IPHONE_SAFARI, 'iPhone', 5), true)
  assert.equal(isIosDevice(IPAD_SAFARI, 'MacIntel', 5), true)
  assert.equal(isIosDevice(IPAD_SAFARI, 'MacIntel', 0), false) // a real Mac
  assert.equal(isIosDevice(ANDROID_CHROME, 'Linux armv81', 5), false)
  assert.equal(isIosDevice(MAC_CHROME, 'MacIntel', 0), false)
})

test('the automatic iPhone guide is for Safari only', () => {
  assert.equal(isIosSafari(IPHONE_SAFARI, 'iPhone', 5), true)
  assert.equal(isIosSafari(IPAD_SAFARI, 'MacIntel', 5), true)
  assert.equal(isIosSafari(IPHONE_CHROME, 'iPhone', 5), false)
  assert.equal(isIosSafari(IPHONE_INSTAGRAM, 'iPhone', 5), false)
  assert.equal(isIosSafari(IPHONE_SAFARI + ' CunaApp/1.0', 'iPhone', 5), false)
  assert.equal(isIosSafari(ANDROID_CHROME, 'Linux armv81', 5), false)
  assert.equal(isIosSafari(MAC_CHROME, 'MacIntel', 0), false)
  assert.equal(inWrapperApp(IPHONE_SAFARI + ' CunaApp/1.0'), true)
  assert.equal(inWrapperApp(IPHONE_SAFARI), false)
})

test('nothing is shown on the sign-in, sign-up and email-link pages', () => {
  for (const p of ['/login', '/register', '/register/pro', '/forgot-password', '/reset-password', '/auth/callback', '/auth/confirm', '/admin']) assert.equal(isQuietPath(p), true, p)
  for (const p of ['/', '/feed', '/ask', '/listing/abc', '/profile', '/neighborhoods/astoria', '/for-brokers', '/dashboard', '/inbox', '/registered-homes', '/administrator']) assert.equal(isQuietPath(p), false, p)
})

test('a new build is noticed from the shell, and anything that is not the shell is ignored', () => {
  const shell = (hash) => `<html><head><script type="module" crossorigin src="/assets/index-${hash}.js"></script></head><body><div id="root"></div></body></html>`
  assert.equal(isNewBuild(shell('abc123'), '/assets/index-abc123.js'), false)
  assert.equal(isNewBuild(shell('NEW999'), '/assets/index-abc123.js'), true)
  assert.equal(isNewBuild('<html>captive portal sign-in page</html>', '/assets/index-abc123.js'), false)
  assert.equal(isNewBuild('', '/assets/index-abc123.js'), false)
  assert.equal(isNewBuild(shell('NEW999'), null), false)
  assert.equal(isNewBuild(undefined, '/assets/index-abc123.js'), false)
})

test('outside a browser the module is inert', async () => {
  assert.deepEqual(getState(), { canInstall: false, installed: false, updateReady: false })
  assert.equal(await promptInstall(), 'unavailable')
})

test('the worker is registered only in a production build and only where the browser has one', () => {
  const src = read('src/lib/pwa.js')
  assert.match(src, /if \(!ENV\.PROD \|\| !\('serviceWorker' in navigator\)\) return/)
  assert.equal((src.match(/serviceWorker\.register\(/g) || []).length, 1)
  assert.ok(src.indexOf("if (!ENV.PROD") < src.indexOf('serviceWorker.register('), 'the check comes before the registration')
  assert.ok(!/location\.reload\(\)/.test(src.replace(/export function reloadForUpdate\(\) \{[^}]*\}/, '')), 'the page is never reloaded except by the Refresh button')
  // Nobody else registers a worker.
  const main = read('src/main.jsx')
  assert.ok(!/serviceWorker/.test(main))
})

test('main.jsx mounts the banner once', () => {
  const main = read('src/main.jsx')
  assert.equal((main.match(/<InstallPrompt \/>/g) || []).length, 1)
  assert.equal((main.match(/import InstallPrompt from '\.\/components\/InstallPrompt'/g) || []).length, 1)
})

test('the card stays clear of the Ask Cuna button, and the update notice keeps off the quiet pages', () => {
  const css = read('src/styles/pwa.css')
  const ui = read('src/components/InstallPrompt.jsx')
  const chat = read('src/styles/chat.css')
  // Phones: the card rides on the same shell variables as the Ask Cuna
  // button (tab bar, a page's own bottom bar, safe area) and starts above it.
  const vars = 'var(--shell-bottom-h, 0px) + var(--page-bar-h, 0px) + var(--shell-safe-b, 0px)'
  const base = css.match(/\.pw-card \{[^}]*bottom: calc\(([^;]*) \+ (\d+)px\);/)
  assert.ok(base && base[1] === vars && Number(base[2]) >= 72, 'the card sits above the Ask Cuna button on phones')
  assert.ok(chat.includes('.ck-fab { position: fixed; right: 18px; bottom: calc(' + vars + ' + 18px)'), 'the button still uses those variables')
  assert.match(ui, /const showUpdate = pwa\.updateReady && !updateClosed && !quiet/)
  // The iPhone guide is marked as seen only once it is really on screen.
  assert.equal((ui.match(/writeFlag\(IOS_GUIDE_KEY/g) || []).length, 1)
  assert.match(ui, /if \(showIos\) writeFlag\(IOS_GUIDE_KEY/)
})

test('the words people read follow the house rules', () => {
  const ui = read('src/components/InstallPrompt.jsx')
  assert.match(ui, /Install Cuna/)
  assert.match(ui, /Add to Home Screen/)
  assert.match(ui, /New version available\./)
  assert.match(ui, /Cuna, one tap away\. It takes two steps\./)
  assert.match(ui, /Keep Cuna one tap away, full screen\./)
  assert.doesNotMatch(ui, /AI home-finder/)
  const strings = ui.split('\n').filter(l => !l.trim().startsWith('//')).join('\n')
  assert.ok(!/[—–]/.test(strings), 'no em or en dashes')
  assert.ok(!/Cuna's assistant/.test(strings))
  assert.ok(!/src\/index\.css/.test(strings) && /import '\.\.\/styles\/pwa\.css'/.test(ui), 'its styles live in src/styles/pwa.css')
})

// ------------------------------------------------- Part 1: cut (2026-12-25)
test('the install banner waits for a second visit: a new session 30 minutes on, or a later day', () => {
  assert.equal(VISITS_BEFORE_PROMPT, 2)
  assert.equal(VISIT_GAP_MINUTES, 30)
  assert.equal(VISITS_KEY, 'cuna_visits')
  const MIN = 60 * 1000
  const t0 = new Date(2026, 11, 25, 10, 0).getTime()
  const str = JSON.stringify
  // A first visit: nothing stored, so no banner.
  for (const none of [null, '', undefined]) assert.equal(isReturnVisit(none), false)
  const first = nextVisit(null, { now: t0 })
  assert.deepEqual(first, { count: 1, day: '2026-12-25', at: t0 })
  assert.equal(isReturnVisit(str(first)), false, 'not on the first visit')
  // Reloads and page changes in the same tab are the same visit, however long it lasts.
  assert.deepEqual(nextVisit(str(first), { now: t0 + 5 * MIN, newSession: false }), first)
  assert.deepEqual(nextVisit(str(first), { now: t0 + 300 * MIN, newSession: false }), first)
  // A second tab opened a few minutes later is still the first visit.
  assert.deepEqual(nextVisit(str(first), { now: t0 + 29 * MIN }), first)
  // A new session 30 minutes after the first began is the second visit: the banner may show.
  const second = nextVisit(str(first), { now: t0 + 30 * MIN })
  assert.deepEqual(second, { count: 2, day: '2026-12-25', at: t0 + 30 * MIN })
  assert.equal(isReturnVisit(str(second)), true)
  // So is a new session on a later day, even minutes after the first began (just past midnight).
  const late = new Date(2026, 11, 25, 23, 55).getTime()
  const night = nextVisit(null, { now: late })
  assert.equal(nextVisit(str(night), { now: late + 10 * MIN }).count, 2)
  assert.equal(nextVisit(str(night), { now: late + 10 * MIN }).day, '2026-12-26')
  // It stays true afterwards.
  assert.equal(isReturnVisit(str(nextVisit(str(second), { now: t0 + 9 * 24 * 60 * MIN }))), true)
  // An entry written before `at` existed counts its next new session.
  assert.equal(nextVisit('{"count":1,"day":"2026-12-25"}', { now: t0 + MIN }).count, 2)
  // Rubbish in storage starts again at the first visit, never at "returning".
  for (const bad of ['not json', '[]', '{"count":"x","day":"2026-12-25"}', '{"count":-4,"day":"2026-12-25"}', '{"count":5}', '7', 'null']) {
    assert.deepEqual(readVisits(bad), { count: 0, day: '', at: 0 }, bad)
    assert.equal(isReturnVisit(bad), false, bad)
    assert.deepEqual(nextVisit(bad, { now: t0, newSession: false }), { count: 1, day: '2026-12-25', at: t0 }, bad)
  }
  // The day is the device's own calendar day.
  assert.equal(dayKey(new Date(2026, 11, 5, 23, 59).getTime()), '2026-12-05')
  assert.equal(dayKey(new Date(2027, 0, 1, 0, 1).getTime()), '2027-01-01')
  // Outside a browser there is no storage: not a return visit, and nothing throws.
  assert.equal(returnVisit(), false)
})

test('the banner and the iPhone guide read the visit rule; the update notice and the Profile button do not', () => {
  const lib = read('src/lib/pwa.js')
  // Counted once per tab session, where the module starts (browser only).
  assert.match(lib, /newSession = !window\.sessionStorage\.getItem\(VISIT_SESSION_KEY\); window\.sessionStorage\.setItem\(VISIT_SESSION_KEY, '1'\)/)
  assert.match(lib, /writeFlag\(VISITS_KEY, JSON\.stringify\(nextVisit\(readFlag\(VISITS_KEY\), \{ newSession \}\)\)\)/)
  assert.equal((lib.match(/writeFlag\(VISITS_KEY/g) || []).length, 1)
  const ui = read('src/components/InstallPrompt.jsx')
  assert.match(ui, /const returning = useMemo\(returnVisit, \[\]\)/)
  assert.match(ui, /const showInstall = !showUpdate && returning && pwa\.canInstall && !dismissed && !installedHere && !quiet/)
  assert.match(ui, /if \(!returning \|\| installedHere \|\| quiet \|\| !device\.iosSafari \|\| readFlag\(IOS_GUIDE_KEY\)\) return/)
  // "New version available" never waits for a second visit.
  assert.match(ui, /const showUpdate = pwa\.updateReady && !updateClosed && !quiet/)
  // Nor does the button on Profile: a person who asks may install on day one.
  const button = ui.slice(ui.indexOf('export function InstallButton('))
  assert.doesNotMatch(button, /returning|returnVisit/)
})
