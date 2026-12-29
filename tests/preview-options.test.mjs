// The options for review (/preview/...): the switch that keeps them off the
// live site, the list the index page shows, the routes, and how the shell
// behaves on them. Run: node --test tests/preview-options.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { LIVE_HOSTS, PREVIEW_OPTIONS_ON, previewOptionsOn } from '../src/lib/previewOptions.js'
import { PREVIEW_INDEX_COPY, PREVIEW_INDEX_PATH, PREVIEW_OPTIONS } from '../src/lib/previewList.js'
import { hidesTopBar, isPreviewPath, isPublicPath, needsCompleteProfile, previewHidesTopBar, shellMode } from '../src/lib/nav.js'
import { groupFor } from '../src/lib/chunkLoad.js'
import { PREVIEW_POST_PATHS } from '../src/components/preview/post/previewRules.js'

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')
const main = read('src/main.jsx')

test('the options are off on the live site and on everywhere else', () => {
  assert.deepEqual(LIVE_HOSTS, ['hellocuna.com', 'www.hellocuna.com', 'cuna-xi.vercel.app'])
  for (const host of ['hellocuna.com', 'www.hellocuna.com', 'cuna-xi.vercel.app', 'HelloCuna.com', ' www.hellocuna.com ', 'hellocuna.com.']) {
    assert.equal(previewOptionsOn(host), false, host)
  }
  for (const host of ['localhost', '127.0.0.1', 'cuna-git-feature-shabbat-round-someone.vercel.app', 'cuna-abc123.vercel.app', 'staging.hellocuna.com']) {
    assert.equal(previewOptionsOn(host), true, host)
  }
  // Nothing to go by counts as live.
  for (const none of ['', null, undefined, '   ']) assert.equal(previewOptionsOn(none), false)
  // Under Node there is no window, so the constant is off.
  assert.equal(PREVIEW_OPTIONS_ON, false)
})

test('every option has one route, drawn only when the switch is on', () => {
  assert.equal(PREVIEW_INDEX_PATH, '/preview')
  assert.deepEqual(PREVIEW_OPTIONS.map(o => o.path), ['/preview/header', '/preview/post-a', '/preview/post-b'])
  // (The two home page options left the list: option A is the real front page now.)
  assert.doesNotMatch(main, /home-a|home-b|HomeOption/)
  const routes = [...main.matchAll(/^(.*)<Route path="(\/preview[^"]*)" element=\{<(\w+) \/>\} \/>\}$/gm)]
  assert.deepEqual(routes.map(m => m[2]), [PREVIEW_INDEX_PATH, ...PREVIEW_OPTIONS.map(o => o.path)])
  for (const m of routes) assert.equal(m[1].trim(), '{PREVIEW_OPTIONS_ON &&', `${m[2]} is behind the switch`)
  assert.equal((main.match(/path="\/preview/g) || []).length, routes.length, 'no /preview route outside the switch')
  // No sign-in wall, and loaded only when opened.
  for (const m of routes) assert.doesNotMatch(m[0], /ProtectedRoute/)
  assert.doesNotMatch(main, /from '\.\/pages\/preview/)
  // The first download carries the switch only, not the list or the pages.
  assert.doesNotMatch(main, /previewList/)
  assert.doesNotMatch(read('src/lib/previewOptions.js'), /^import /m)
  for (const path of [PREVIEW_INDEX_PATH, ...PREVIEW_OPTIONS.map(o => o.path)]) assert.equal(groupFor(path), 'preview', path)
  assert.equal(groupFor('/previews'), null)
  // The two post options link to each other at the routed addresses.
  assert.deepEqual(Object.values(PREVIEW_POST_PATHS), ['/preview/post-a', '/preview/post-b'])
})

test('nothing on the live site links to an option', () => {
  for (const f of ['src/lib/nav.js', 'src/lib/landingContent.js', 'src/components/shell/TopBar.jsx', 'src/components/shell/SideNav.jsx', 'src/components/shell/TabBar.jsx', 'src/pages/Landing.jsx', 'public/sitemap.xml']) {
    let text = ''
    try { text = read(f) } catch { continue }
    assert.doesNotMatch(text, /to="\/preview|href="\/preview|hellocuna\.com\/preview/, f)
  }
})

test('the pages ask search engines to leave them out', () => {
  const group = read('src/routes/preview.js')
  assert.match(group, /setAttribute\('name', 'robots'\)/)
  assert.match(group, /setAttribute\('content', 'noindex'\)/)
  assert.match(group, /return \(\) => tag\.remove\(\)/)
  for (const name of ['PreviewIndex', 'HeaderOptionPage', 'PostOptionA', 'PostOptionB']) {
    assert.match(group, new RegExp(`export const ${name} = notIndexed\\(`), name)
  }
})

test('anyone can open an option: signed out, signed in, or with no profile yet', () => {
  for (const p of ['/preview', '/preview/header', '/preview/post-b']) {
    assert.equal(isPreviewPath(p), true, p)
    assert.equal(isPublicPath(p), true, p)
    assert.equal(needsCompleteProfile({ user: { id: 'u' }, profile: null, pathname: p }), false, p)
  }
  for (const p of ['/previews', '/pre', '/feed', '/']) assert.equal(isPreviewPath(p), false, p)
})

test('the shell keeps its bars on the options, except the top bar on /preview/header', () => {
  const renter = { user: { id: 'r' }, profile: { role: 'renter' } }
  const poster = { user: { id: 'p' }, profile: { role: 'poster' } }
  const visitor = { user: null, profile: null }
  for (const p of ['/preview', '/preview/post-a', '/preview/post-b']) {
    assert.equal(hidesTopBar(p), false, p)
    assert.equal(shellMode({ ...visitor, pathname: p, desktop: true }).top, true, p)
    assert.equal(shellMode({ ...renter, pathname: p, desktop: true }).top, true, p)
    assert.equal(shellMode({ ...poster, pathname: p, desktop: true }).side, true, p)
    assert.equal(shellMode({ ...renter, pathname: p, desktop: false }).tabs, true, p)
    assert.equal(shellMode({ ...visitor, pathname: p, desktop: true }).quiet, false, p)
  }
  const h = '/preview/header'
  assert.equal(hidesTopBar(h), true)
  // Where the options are on (a review address), the top bar stays away there.
  const on = { previewOn: true }
  assert.equal(previewHidesTopBar(h, true), true)
  assert.equal(shellMode({ ...visitor, ...on, pathname: h, desktop: true }).top, false)
  assert.equal(shellMode({ ...renter, ...on, pathname: h, desktop: true }).top, false)
  // Not headers: the sidebar and the phone tab bar stay.
  assert.equal(shellMode({ ...poster, ...on, pathname: h, desktop: true }).side, true)
  assert.equal(shellMode({ ...renter, ...on, pathname: h, desktop: false }).tabs, true)
  // The floating Ask Cuna button is still there with the chat on.
  assert.equal(shellMode({ ...visitor, ...on, pathname: h, desktop: true, chat: true }).fab, true)
  // On the live site's own addresses the options are off: that address is
  // "Page not found" and keeps its top bar like any other unknown address.
  // (Under Node there is no hostname, which counts as live, so the default is off.)
  assert.equal(PREVIEW_OPTIONS_ON, false)
  assert.equal(previewHidesTopBar(h), false)
  assert.equal(previewHidesTopBar(h, false), false)
  assert.equal(shellMode({ ...visitor, pathname: h, desktop: true }).top, true)
  assert.equal(shellMode({ ...renter, previewOn: false, pathname: h, desktop: true }).top, true)
  // Every other page keeps its top bar.
  for (const p of ['/feed', '/neighborhoods', '/preview/header/x']) assert.equal(hidesTopBar(p), false, p)
})

test('the index page lists every option in plain words', () => {
  assert.equal(PREVIEW_INDEX_COPY.title, 'Options for review')
  const page = read('src/pages/preview/PreviewIndex.jsx')
  assert.match(page, /PREVIEW_OPTIONS\.map\(/)
  assert.doesNotMatch(page, /supabase|fetch\(/)
  const words = [PREVIEW_INDEX_COPY.title, PREVIEW_INDEX_COPY.lead, PREVIEW_INDEX_COPY.open, ...PREVIEW_OPTIONS.flatMap(o => [o.title, o.line])]
  for (const w of words) {
    assert.ok(w && w.length > 0)
    assert.doesNotMatch(w, /[\u2014\u2013]/, w)
    assert.doesNotMatch(w, /\bfree\b|\$|\bprice of\b|\bcosts?\b|\bbroker\b|\bagent\b/i, w)
  }
  const css = read('src/styles/preview/index.css').replace(/\/\*[\s\S]*?\*\//g, '')
  assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i)
  for (const m of css.matchAll(/([^{}]+)\{/g)) assert.match(m[1], /\.pvi-/, m[1])
})
