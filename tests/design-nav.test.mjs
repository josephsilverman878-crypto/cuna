// The design foundation's pure parts: the navigation lists (one name and one
// path per place, per role and flag), what the app shell shows where, the
// "firsts" memory, and the contrast of the text colours in the tokens.
// No browser, no network.  Run: npm run test:design
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import {
  DEST, ROUTES, WHAT_CUNA_DOES_READY, tabItems, sideItems, footerItems, homePath, isActive, countLabel,
  isQuietPath, isPublicPath, needsCompleteProfile, pageBarHeight, hidesTabBar, fabHiddenOn, shellMode,
} from '../src/lib/nav.js'
import { FIRST_KEYS, markFirst, hasFirst } from '../src/lib/firsts.js'

const labels = (items) => items.map(i => i.short || i.label)
const paths = (items) => items.map(i => i.path)

// ---------- nav: the lists ----------

test('renter phone tabs: Ask Cuna, Browse, Saved, Messages, Profile', () => {
  const tabs = tabItems({ role: 'renter', messaging: true, chat: true })
  assert.deepEqual(labels(tabs), ['Ask Cuna', 'Browse', 'Saved', 'Messages', 'Profile'])
  assert.deepEqual(paths(tabs), ['/ask', '/feed', '/history', '/inbox', '/profile'])
})

test('poster phone tabs: Dashboard, Listings, Messages, Post, Profile', () => {
  const tabs = tabItems({ role: 'poster', messaging: true, chat: true })
  assert.deepEqual(labels(tabs), ['Dashboard', 'Listings', 'Messages', 'Post', 'Profile'])
  assert.deepEqual(paths(tabs), ['/dashboard', '/dashboard?tab=listings', '/inbox', '/post-listing', '/profile'])
})

test('messaging off: the Messages tab is left out (four tabs), in every list', () => {
  assert.deepEqual(labels(tabItems({ role: 'renter', messaging: false, chat: true })), ['Ask Cuna', 'Browse', 'Saved', 'Profile'])
  assert.deepEqual(labels(tabItems({ role: 'poster', messaging: false, chat: true })), ['Dashboard', 'Listings', 'Post', 'Profile'])
  for (const role of ['renter', 'poster']) {
    assert.equal(sideItems({ role, messaging: false, chat: true }).some(i => i.key === 'messages'), false)
  }
})

test('chat off: no Ask Cuna tab and no New chat item (the /ask page does not exist then)', () => {
  assert.deepEqual(labels(tabItems({ role: 'renter', messaging: true, chat: false })), ['Browse', 'Saved', 'Messages', 'Profile'])
  assert.equal(sideItems({ role: 'renter', messaging: true, chat: false }).some(i => i.action === 'newChat'), false)
  assert.equal(sideItems({ role: 'poster', messaging: true, chat: false }).some(i => i.action === 'newChat'), false)
})

test('renter sidebar, in order: New chat, Browse, Map, Saved, Messages, Alerts, Profile', () => {
  const items = sideItems({ role: 'renter', messaging: true, chat: true })
  assert.deepEqual(items.map(i => i.label), ['New chat', 'Browse', 'Map', 'Saved', 'Messages', 'Alerts', 'Profile'])
  assert.deepEqual(paths(items), ['/ask', '/feed', '/feed?map=1', '/history', '/inbox', '/alerts', '/profile'])
  assert.equal(items[0].action, 'newChat')
  assert.equal(items[0].primary, true)
  assert.deepEqual(items.filter(i => i.count).map(i => i.count), ['messages', 'alerts'])
  // No map key, no Map item.
  assert.equal(sideItems({ role: 'renter', messaging: true, chat: true, maps: false }).some(i => i.key === 'map'), false)
})

test('poster sidebar, in order, with Alerts and a plain Ask Cuna link', () => {
  const items = sideItems({ role: 'poster', messaging: true, chat: true })
  assert.deepEqual(items.map(i => i.label),
    ['Dashboard', 'Listings', 'Post a listing', 'Leads', 'Messages', 'Alerts', 'Team', 'Demand', 'Bulk upload', 'Profile', 'Ask Cuna'])
  assert.deepEqual(paths(items),
    ['/dashboard', '/dashboard?tab=listings', '/post-listing', '/leads', '/inbox', '/alerts', '/team', '/demand', '/bulk', '/profile', '/ask'])
  // "Ask Cuna" is the link to the chat. "New chat" is the only name for the action.
  assert.equal(items.at(-1).action, undefined)
  assert.equal(items.at(-1), DEST.ask)
  assert.deepEqual(items.filter(i => i.count).map(i => i.count), ['messages', 'alerts'])
  for (const role of ['renter', 'poster']) {
    for (const i of sideItems({ role, messaging: true, chat: true })) {
      if (i.action === 'newChat') assert.equal(i.label, 'New chat')
    }
  }
})

test('Admin shows only for an admin, last', () => {
  for (const role of ['renter', 'poster']) {
    assert.equal(sideItems({ role, messaging: true, chat: true }).some(i => i.key === 'admin'), false)
    const items = sideItems({ role, messaging: true, chat: true, isAdmin: true })
    assert.equal(items.at(-1).label, 'Admin')
    assert.equal(items.at(-1).path, '/admin')
  }
  // Never in the phone tabs.
  assert.equal(tabItems({ role: 'poster', messaging: true, chat: true }).some(i => i.key === 'admin'), false)
})

test('the bottom of the sidebar: Help, and "What can Cuna do?" only once its page exists', () => {
  const foot = footerItems()
  assert.equal(foot.at(-1).label, 'Help')
  assert.equal(foot.at(-1).path, '/help')
  assert.equal(WHAT_CUNA_DOES_READY, true)
  assert.equal(foot.some(i => i.path === ROUTES.whatCunaDoes), WHAT_CUNA_DOES_READY)
})

test('one name per place: no two destinations share a label, and the same key always has the same label', () => {
  const seen = new Map()
  for (const d of Object.values(DEST)) {
    assert.ok(!seen.has(d.label) || seen.get(d.label) === d.key, `"${d.label}" names two places`)
    seen.set(d.label, d.key)
  }
  const all = [
    ...tabItems({ role: 'renter', messaging: true, chat: true }), ...tabItems({ role: 'poster', messaging: true, chat: true }),
    ...sideItems({ role: 'renter', messaging: true, chat: true, isAdmin: true }), ...sideItems({ role: 'poster', messaging: true, chat: true, isAdmin: true }),
  ]
  const byPath = new Map()
  for (const i of all) {
    if (i.action) continue
    assert.ok(!byPath.has(i.path) || byPath.get(i.path) === i.label, `${i.path} is called both "${byPath.get(i.path)}" and "${i.label}"`)
    byPath.set(i.path, i.label)
  }
  // The retired words are gone.
  for (const i of all) assert.ok(!['Discover', 'Your feed', 'Inquiries'].includes(i.label))
})

test('every nav label is plain: no em dash, and Cuna is never called a broker or an agent', () => {
  for (const d of Object.values(DEST)) {
    assert.ok(!d.label.includes('\u2014'))
    assert.ok(!/broker|agent/i.test(d.label))
  }
})

test('home: Ask Cuna for a renter (Browse with the chat off), Dashboard for a poster, the front page otherwise', () => {
  assert.equal(homePath('renter', true), '/ask')
  assert.equal(homePath('renter', false), '/feed')
  assert.equal(homePath('poster', true), '/dashboard')
  assert.equal(homePath(undefined, true), '/')
})

test('which item is lit', () => {
  assert.equal(isActive(DEST.browse, '/feed', ''), true)
  assert.equal(isActive(DEST.browse, '/feed', '?map=1'), false)
  assert.equal(isActive(DEST.map, '/feed', '?map=1'), true)
  assert.equal(isActive(DEST.messages, '/inbox/abc', ''), true)
  assert.equal(isActive(DEST.dashboard, '/dashboard', ''), true)
  assert.equal(isActive(DEST.dashboard, '/dashboard', '?tab=listings'), false)
  assert.equal(isActive(DEST.listings, '/dashboard', '?tab=listings'), true)
  assert.equal(isActive(DEST.listings, '/edit-listing/9', ''), true)
  assert.equal(isActive(DEST.ask, '/ask', ''), true)
  assert.equal(isActive(DEST.saved, '/history', ''), true)
  assert.equal(isActive(DEST.saved, '/feed', ''), false)
})

test('unread counts: nothing at zero, the number to nine, then 9+', () => {
  assert.equal(countLabel(0), '')
  assert.equal(countLabel(-2), '')
  assert.equal(countLabel(undefined), '')
  assert.equal(countLabel(1), '1')
  assert.equal(countLabel(9), '9')
  assert.equal(countLabel(10), '9+')
  assert.equal(countLabel(250), '9+')
  assert.equal(countLabel(120, 99), '99+')
})

// ---------- nav: what the shell shows ----------

const renter = { user: { id: 'u1' }, profile: { role: 'renter' } }
const poster = { user: { id: 'u2' }, profile: { role: 'poster' } }
const on = { chat: true, messaging: true }

test('quiet pages have no navigation and no floating button, signed in or not', () => {
  for (const p of ['/login', '/register', '/register/pro', '/forgot-password', '/reset-password', '/auth/callback', '/auth/confirm']) {
    assert.equal(isQuietPath(p), true, p)
    for (const who of [renter, poster, {}]) {
      for (const desktop of [true, false]) {
        const m = shellMode({ ...who, ...on, pathname: p, desktop })
        assert.deepEqual([m.chrome, m.side, m.tabs, m.fab], [false, false, false, false], p)
      }
    }
  }
  for (const p of ['/', '/feed', '/listing/1', '/registered', '/login-help']) assert.equal(isQuietPath(p), false, p)
})

test('"finish your profile" (signed in, no profile, not a public page) is quiet too', () => {
  const half = { user: { id: 'u3' }, profile: null }
  assert.equal(needsCompleteProfile({ ...half, pathname: '/feed' }), true)
  assert.equal(needsCompleteProfile({ ...half, pathname: '/alerts' }), true)
  assert.equal(needsCompleteProfile({ ...half, pathname: '/listing/1' }), false)
  assert.equal(needsCompleteProfile({ ...renter, pathname: '/feed' }), false)
  assert.equal(needsCompleteProfile({ user: null, profile: null, pathname: '/feed' }), false)
  assert.equal(isPublicPath('/neighborhoods/astoria'), true)
  const m = shellMode({ ...half, ...on, pathname: '/feed', desktop: false })
  assert.deepEqual([m.quiet, m.chrome, m.fab], [true, false, false])
  // On a public page a person with no profile yet is treated as a visitor: no bars.
  assert.equal(shellMode({ ...half, ...on, pathname: '/listing/1', desktop: true }).chrome, false)
})

test('signed in: tab bar on a phone, sidebar on a desktop, on public pages too', () => {
  for (const who of [renter, poster]) {
    for (const p of ['/feed', '/listing/1', '/neighborhoods', '/help', '/terms', '/ask', '/alerts']) {
      const phone = shellMode({ ...who, ...on, pathname: p, desktop: false })
      assert.deepEqual([phone.chrome, phone.tabs, phone.side], [true, true, false], p)
      const desk = shellMode({ ...who, ...on, pathname: p, desktop: true })
      assert.deepEqual([desk.chrome, desk.tabs, desk.side], [true, false, true], p)
    }
  }
})

test('signed out: never a tab bar or a sidebar', () => {
  for (const p of ['/', '/ask', '/listing/1', '/help']) {
    for (const desktop of [true, false]) {
      const m = shellMode({ user: null, profile: null, ...on, pathname: p, desktop })
      assert.deepEqual([m.chrome, m.tabs, m.side], [false, false, false])
    }
  }
  assert.equal(shellMode({ ...renter, loading: true, ...on, pathname: '/feed', desktop: true }).chrome, false)
})

test('a phone hides the tab bar inside one conversation, not on the inbox list', () => {
  assert.equal(hidesTabBar('/inbox/abc'), true)
  assert.equal(hidesTabBar('/inbox'), false)
  assert.equal(shellMode({ ...renter, ...on, pathname: '/inbox/abc', desktop: false }).tabs, false)
  assert.equal(shellMode({ ...renter, ...on, pathname: '/inbox', desktop: false }).tabs, true)
  assert.equal(shellMode({ ...renter, ...on, pathname: '/inbox/abc', desktop: true }).side, true)
})

test('the floating Ask Cuna button', () => {
  const fab = (o) => shellMode({ ...on, ...o }).fab
  // A renter's phone tab bar already has Ask Cuna: no button there.
  assert.equal(fab({ ...renter, pathname: '/feed', desktop: false }), false)
  assert.equal(fab({ ...renter, pathname: '/listing/1', desktop: false }), false)
  // A poster's tab bar has no Ask Cuna tab, so the button stays.
  assert.equal(fab({ ...poster, pathname: '/dashboard', desktop: false }), true)
  // Desktop and signed-out visitors keep it.
  assert.equal(fab({ ...renter, pathname: '/feed', desktop: true }), true)
  assert.equal(fab({ user: null, profile: null, pathname: '/listing/1', desktop: false }), true)
  assert.equal(fab({ user: null, profile: null, pathname: '/', desktop: true }), true)
  // Never on a full chat screen or with the chat off.
  assert.equal(fab({ ...renter, pathname: '/ask', desktop: true, inlineChat: true }), false)
  assert.equal(fab({ ...renter, pathname: '/feed', desktop: true, chat: false }), false)
  // /admin and the inbox on a desktop: the sidebar has Ask Cuna, so no button.
  assert.equal(fab({ ...poster, pathname: '/admin', desktop: true }), false)
  assert.equal(fab({ ...poster, pathname: '/inbox', desktop: true }), false)
  assert.equal(fab({ ...renter, pathname: '/inbox/abc', desktop: true }), false)
  // On a phone a poster has no Ask Cuna tab, so the button stays on the inbox list and /admin.
  assert.equal(fab({ ...poster, pathname: '/inbox', desktop: false }), true)
  assert.equal(fab({ ...poster, pathname: '/admin', desktop: false }), true)
  // Inside one conversation the Send button has that corner, on any screen.
  assert.equal(fab({ ...poster, pathname: '/inbox/abc', desktop: false }), false)
  assert.equal(fabHiddenOn('/inbox/abc'), true)
  assert.equal(fabHiddenOn('/inbox'), false)
  assert.equal(fabHiddenOn('/inbox', { side: true }), true)
  assert.equal(fabHiddenOn('/admin', { side: true }), true)
  assert.equal(fabHiddenOn('/administrator', { side: true }), false)
  // With messaging off and the chat on, a renter's four tabs still include Ask Cuna.
  assert.equal(fab({ ...renter, pathname: '/feed', desktop: false, messaging: false }), false)
})

test('pages with their own bottom bar lift the floating button', () => {
  assert.ok(pageBarHeight('/post-listing') > 0)
  assert.ok(pageBarHeight('/edit-listing/4') > 0)
  assert.equal(pageBarHeight('/feed'), 0)
  assert.equal(pageBarHeight('/'), 0)
  // The listing page's bar reports its own height once it is on screen;
  // there is no guess for it, so nothing is lifted while the listing loads.
  assert.equal(pageBarHeight('/listing/1'), 0)
  assert.equal(pageBarHeight('/post-listing'), 72)
})

test('Ask Cuna is one press away for everyone signed in, except inside one conversation on a phone', () => {
  for (const who of [renter, poster]) {
    for (const desktop of [true, false]) {
      for (const p of ['/feed', '/dashboard', '/listing/1', '/inbox', '/admin', '/alerts', '/profile', '/help']) {
        const m = shellMode({ ...who, ...on, pathname: p, desktop })
        const inSide = m.side && sideItems({ role: who.profile.role, ...on }).some(i => i.path === '/ask')
        assert.ok(m.fab || m.askInTabs || inSide, `${who.profile.role} ${desktop ? 'desktop' : 'phone'} ${p}`)
      }
    }
  }
})

// ---------- firsts ----------

function fakeStorage() {
  const m = new Map()
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)) }, removeItem: k => { m.delete(k) }, _m: m }
}

test('markFirst is true only the first time, per person and per key', () => {
  const s = fakeStorage()
  assert.deepEqual(FIRST_KEYS, ['first_save', 'first_tour', 'first_listing'])
  assert.equal(hasFirst('u1', 'first_save', s), false)
  assert.equal(markFirst('u1', 'first_save', s), true)
  assert.equal(markFirst('u1', 'first_save', s), false)
  assert.equal(markFirst('u1', 'first_save', s), false)
  assert.equal(hasFirst('u1', 'first_save', s), true)
  // Another key, and another person on the same browser, each get their own.
  assert.equal(markFirst('u1', 'first_tour', s), true)
  assert.equal(markFirst('u2', 'first_save', s), true)
  assert.equal(markFirst('u2', 'first_save', s), false)
  assert.equal(markFirst('u1', 'first_listing', s), true)
  assert.equal(markFirst('u1', 'first_listing', s), false)
})

test('markFirst never celebrates when it cannot remember: no person, unknown key, no storage, broken storage', () => {
  const s = fakeStorage()
  assert.equal(markFirst(null, 'first_save', s), false)
  assert.equal(markFirst('', 'first_save', s), false)
  assert.equal(markFirst('u1', 'first_anything', s), false)
  assert.equal(markFirst('u1', 'first_save', null), false)
  const full = { getItem: () => null, setItem: () => { throw new Error('quota') } }
  assert.equal(markFirst('u1', 'first_save', full), false)
  // Rubbish left in storage is treated as nothing seen, and is repaired.
  const odd = fakeStorage()
  odd.setItem('cuna_firsts_u1', '[not json')
  assert.equal(markFirst('u1', 'first_save', odd), true)
  assert.equal(markFirst('u1', 'first_save', odd), false)
  // In Node there is no localStorage: the default is "nothing to celebrate", not a crash.
  assert.equal(markFirst('u1', 'first_save'), false)
})

// ---------- tokens: contrast ----------

const tokens = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8')
function token(name) {
  const m = tokens.match(new RegExp(`${name}:\\s*(#[0-9A-Fa-f]{6})\\s*;`))
  assert.ok(m, `${name} is a hex colour in tokens.css`)
  return m[1]
}
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

test('small text colours pass 4.5:1 on sand and on white', () => {
  const sand = token('--sand')
  const white = token('--white')
  assert.equal(sand.toUpperCase(), '#F5F0E8')
  assert.equal(token('--terracotta').toUpperCase(), '#C4714A')
  for (const name of ['--text-muted', '--color-primary-text', '--color-danger', '--color-success', '--color-warning', '--charcoal', '--charcoal-soft']) {
    assert.ok(contrast(token(name), sand) >= 4.5, `${name} on sand is ${contrast(token(name), sand).toFixed(2)}`)
    assert.ok(contrast(token(name), white) >= 4.5, `${name} on white is ${contrast(token(name), white).toFixed(2)}`)
  }
  // The reason --text-muted exists: the old grey fails for body text.
  assert.ok(contrast(token('--warm-gray'), sand) < 4.5)
})

test('white words on a solid button pass 4.5:1: the main button, its hover, and the red one', () => {
  const on = token('--color-on-primary')
  for (const name of ['--color-primary-solid', '--terracotta-dark', '--color-danger', '--color-danger-hover']) {
    assert.ok(contrast(on, token(name)) >= 4.5, `white on ${name} is ${contrast(on, token(name)).toFixed(2)}`)
  }
  // Why --color-primary-solid exists: white on the brand terracotta does not pass.
  assert.ok(contrast(on, token('--terracotta')) < 4.5)
  const css = readFileSync(new URL('../src/styles/components.css', import.meta.url), 'utf8')
  assert.match(css, /\.btn-primary \{ background: var\(--color-primary-solid\)/)
  assert.match(css, /\.btn-primary:hover \{ background: var\(--color-primary-hover\)/)
})

// rgba(r, g, b, a) laid over a solid colour.
function over(rgba, bg) {
  const [r, g, b, a] = rgba.match(/[\d.]+/g).map(Number)
  const base = [1, 3, 5].map(i => parseInt(bg.slice(i, i + 2), 16))
  return '#' + [r, g, b].map((c, i) => Math.round(c * a + base[i] * (1 - a)).toString(16).padStart(2, '0')).join('')
}

test('text on a tinted background passes 4.5:1 (badges, selected chips, hovers)', () => {
  // The tints are solid colours, so the result is the same on any page colour.
  const pairs = [
    ['--color-primary-text', '--color-tint-strong'], ['--color-danger', '--color-danger-bg'],
    ['--color-success', '--color-success-bg'], ['--color-warning', '--color-warning-bg'],
  ]
  for (const [text, bg] of pairs) {
    assert.ok(contrast(token(text), token(bg)) >= 4.5, `${text} on ${bg} is ${contrast(token(text), token(bg)).toFixed(2)}`)
  }
  // The darker sand (a sunken card, a hovered text button).
  const sunken = token('--sand-dark')
  for (const name of ['--text-muted', '--color-primary-text', '--color-danger', '--color-success', '--color-warning']) {
    assert.ok(contrast(token(name), sunken) >= 4.5, `${name} on sand-dark is ${contrast(token(name), sunken).toFixed(2)}`)
  }
  // --color-tint is see-through (a hover wash): check it over each page colour.
  const wash = tokens.match(/--color-tint:\s*(rgba\([^)]+\))/)[1]
  for (const bg of ['--sand', '--white', '--sand-dark']) {
    const c = contrast(token('--color-primary-text'), over(wash, token(bg)))
    assert.ok(c >= 4.5, `--color-primary-text on the tint over ${bg} is ${c.toFixed(2)}`)
  }
})

test('lines that carry meaning pass 3:1: the off switch, a field edge, the focus ring', () => {
  const focus = tokens.match(/--color-focus:\s*var\((--[a-z-]+)\)/)[1]
  for (const name of ['--color-control', focus]) {
    for (const bg of ['--sand', '--white', '--sand-dark']) {
      assert.ok(contrast(token(name), token(bg)) >= 3, `${name} on ${bg} is ${contrast(token(name), token(bg)).toFixed(2)}`)
    }
  }
  const base = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8')
  assert.equal(/outline: 2px solid var\(--terracotta\)/.test(base), false, 'the focus ring uses --color-focus')
})

test('the token names the rest of the build relies on exist', () => {
  for (const name of ['--color-danger', '--color-success', '--color-warning', '--color-border', '--color-overlay', '--color-tint', '--color-tint-strong', '--color-on-primary', '--text-muted',
    '--color-primary-solid', '--color-primary-text', '--color-control', '--color-focus', '--text-2xs', '--text-sm-plus',
    '--text-xs', '--text-sm', '--text-base', '--text-lg', '--text-xl', '--text-2xl', '--text-3xl',
    '--space-1', '--space-2', '--space-3', '--space-4', '--space-5', '--space-6', '--space-7', '--space-8',
    '--radius-xs', '--radius-sm', '--radius-md', '--radius-lg', '--radius-xl', '--radius-full', '--radius',
    '--shadow-sm', '--shadow-md', '--shadow-lg', '--focus-ring', '--z-tabbar', '--z-sidenav', '--z-sheet', '--z-menu',
    '--control-h', '--duration', '--bottom-bar-h', '--side-w', '--side-w-collapsed', '--font-display', '--font-body',
    '--sand', '--terracotta', '--charcoal', '--warm-gray', '--white', '--like-green', '--pass-red']) {
    assert.ok(new RegExp(`\\n\\s*${name}:`).test(tokens), `${name} is defined`)
  }
  assert.match(tokens, /--radius-xs:\s*8px/)
  assert.match(tokens, /--radius-sm:\s*10px/)
  assert.match(tokens, /--radius-md:\s*12px/)
  assert.match(tokens, /--radius-lg:\s*16px/)
  assert.match(tokens, /--radius-xl:\s*24px/)
  assert.match(tokens, /--radius:\s*var\(--radius-lg\)/)
  assert.match(tokens, /--control-h:\s*44px/)
})

// ---------- the dev-only preview roles never ship ----------

test('the preview roles are behind import.meta.env.DEV everywhere they are used', () => {
  const dev = readFileSync(new URL('../src/lib/devRole.js', import.meta.url), 'utf8')
  assert.match(dev, /export const devPreview = import\.meta\.env\.DEV\s*\?/)
  assert.match(dev, /:\s*\(\) => null\s*$/)
  const auth = readFileSync(new URL('../src/context/AuthContext.jsx', import.meta.url), 'utf8')
  assert.match(auth, /const preview = import\.meta\.env\.DEV \? devPreview\(\) : null/)
  for (const line of auth.split('\n')) {
    if (/\bpreview\b/.test(line) && !/^\s*\/\//.test(line) && !/^const preview =/.test(line)) {
      assert.ok(line.includes('import.meta.env.DEV && preview'), `unguarded use of preview: ${line.trim()}`)
    }
  }
})

test('a production build, when there is one, does not contain the preview people', (t) => {
  const dir = new URL('../dist/assets/', import.meta.url)
  if (!existsSync(dir)) { t.skip('no dist/ yet: run npm run build first'); return }
  const files = readdirSync(dir).filter(f => f.endsWith('.js'))
  assert.ok(files.length > 0)
  for (const f of files) {
    const text = readFileSync(new URL(f, dir), 'utf8')
    for (const needle of ['Preview Renter', 'Preview Poster', 'Preview Admin', 'cuna_dev_as', 'preview.invalid']) {
      assert.equal(text.includes(needle), false, `${needle} found in dist/assets/${f}`)
    }
  }
})
