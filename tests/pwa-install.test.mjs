// The decisions behind the install banner (src/lib/pwa.js), as plain
// functions, plus checks on how it is wired. No browser: `npm run test:pwa`.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { dismissedRecently, isIosDevice, isIosSafari, inWrapperApp, isQuietPath, isNewBuild, DISMISS_DAYS, getState, promptInstall } from '../src/lib/pwa.js'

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
