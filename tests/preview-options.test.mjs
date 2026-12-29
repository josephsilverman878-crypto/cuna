// The options for review (/preview/...): the switch that keeps them off the
// live site, the list the index page shows, the routes, and how the shell
// behaves on them. Run: node --test tests/preview-options.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { LIVE_HOSTS, PREVIEW_OPTIONS_ON, previewOptionsOn } from '../src/lib/previewOptions.js'
import { PREVIEW_INDEX_COPY, PREVIEW_INDEX_PATH, PREVIEW_OPTIONS } from '../src/lib/previewList.js'
import * as nav from '../src/lib/nav.js'
const { isPreviewPath, isPublicPath, needsCompleteProfile, shellMode } = nav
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
  assert.deepEqual(PREVIEW_OPTIONS.map(o => o.path), ['/preview/post-a', '/preview/post-b'])
  // (The two home page options left the list: option A is the real front page now.
  // The header option left it too: it is the real header.)
  assert.doesNotMatch(main, /home-a|home-b|HomeOption|HeaderOption|preview\/header/)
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
  for (const name of ['PreviewIndex', 'PostOptionA', 'PostOptionB']) {
    assert.match(group, new RegExp(`export const ${name} = notIndexed\\(`), name)
  }
})

test('anyone can open an option: signed out, signed in, or with no profile yet', () => {
  for (const p of ['/preview', '/preview/post-a', '/preview/post-b']) {
    assert.equal(isPreviewPath(p), true, p)
    assert.equal(isPublicPath(p), true, p)
    assert.equal(needsCompleteProfile({ user: { id: 'u' }, profile: null, pathname: p }), false, p)
  }
  for (const p of ['/previews', '/pre', '/feed', '/']) assert.equal(isPreviewPath(p), false, p)
})

test('the shell keeps its bars on the options: no page is an exception any more', () => {
  const renter = { user: { id: 'r' }, profile: { role: 'renter' } }
  const poster = { user: { id: 'p' }, profile: { role: 'poster' } }
  const visitor = { user: null, profile: null }
  // /preview/header is gone (the header option is the real header); its old
  // address is "Page not found" and keeps the top bar like any unknown address.
  for (const p of ['/preview', '/preview/post-a', '/preview/post-b', '/preview/header']) {
    assert.equal(shellMode({ ...visitor, pathname: p, desktop: true }).top, true, p)
    assert.equal(shellMode({ ...renter, pathname: p, desktop: true }).top, true, p)
    assert.equal(shellMode({ ...poster, pathname: p, desktop: true }).side, true, p)
    assert.equal(shellMode({ ...renter, pathname: p, desktop: false }).tabs, true, p)
    assert.equal(shellMode({ ...visitor, pathname: p, desktop: true }).quiet, false, p)
  }
  // The exception that existed only for that page is removed from nav.js,
  // which is pure again (it no longer imports the options' switch).
  for (const gone of ['hidesTopBar', 'previewHidesTopBar', 'PREVIEW_HEADER_PATH']) assert.equal(gone in nav, false, gone)
  const src = read('src/lib/nav.js')
  assert.doesNotMatch(src, /^import /m)
  assert.doesNotMatch(src, /previewOn|PREVIEW_OPTIONS_ON/)
  for (const f of ['src/components/preview/HeaderOption.jsx', 'src/pages/preview/HeaderOptionPage.jsx', 'src/styles/preview/header.css']) {
    assert.throws(() => read(f), f)
  }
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
