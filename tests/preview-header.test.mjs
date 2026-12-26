// The header option at /preview/header (Part 2, for review, never the live
// header): Rent and Buy open Browse through the real address contract, the
// Ask Cuna bar has a name and uses the one chat path, the styles are tokens
// only, and the live header files are not what it draws into.
// Text checks plus a few pure calls: no network, no database, nothing rendered.
// Run: node --test tests/preview-header.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { searchHref } from '../src/lib/landingContent.js'
import { searchFromParams, browsePath } from '../src/lib/searchFilters.js'
import { ROUTES } from '../src/lib/nav.js'

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8')
const noComments = (src) => src.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

const header = read('src/components/preview/HeaderOption.jsx')
const page = read('src/pages/preview/HeaderOptionPage.jsx')
const css = read('src/styles/preview/header.css')
const code = noComments(header)
const pageCode = noComments(page)

// --------------------------------------------------------- Rent and Buy
test('Rent and Buy are written by searchHref(), the function the front page uses', () => {
  assert.match(code, /import \{ searchHref \} from '\.\.\/\.\.\/lib\/landingContent'/)
  assert.match(code, /\{ key: 'rent', label: COPY\.rent, to: searchHref\(\{ type: 'rent' \}\) \}/)
  assert.match(code, /\{ key: 'buy', label: COPY\.buy, to: searchHref\(\{ type: 'sale' \}\) \}/)
  assert.match(code, /rent: 'Rent',\n\s*buy: 'Buy',/)
  // No address for Browse is typed by hand in the header or its page.
  assert.doesNotMatch(code, /['"`]\/feed/)
  assert.doesNotMatch(pageCode, /['"`]\/feed/)
})

test('those two addresses are the ones Browse reads: /feed?type=rent is Rent, /feed?type=sale is Buy', () => {
  const rent = searchHref({ type: 'rent' })
  const buy = searchHref({ type: 'sale' })
  assert.equal(rent, '/feed?type=rent')
  assert.equal(buy, '/feed?type=sale')
  for (const [href, type] of [[rent, 'rent'], [buy, 'sale']]) {
    const [path, query] = href.split('?')
    assert.equal(path, ROUTES.browse)
    const asked = searchFromParams(new URLSearchParams(query), [])
    assert.ok(asked, 'Browse takes it as a search in the address')
    assert.equal(asked.filters.listing_type, type)
    // Nothing else is switched on by the link.
    assert.deepEqual(asked.neighborhoodIds, [])
    assert.equal(asked.filters.price_max, '')
    assert.equal(asked.filters.beds_min, '')
  }
  // Buy is also the address Browse itself writes for an empty sale search.
  assert.equal(browsePath(searchFromParams(new URLSearchParams('type=sale'), []), []), buy)
})

test('Neighborhoods goes to the one neighborhoods address', () => {
  assert.match(code, /\{ key: 'neighborhoods', label: COPY\.neighborhoods, to: ROUTES\.neighborhoods \}/)
})

// ------------------------------------------------------- the Ask Cuna bar
test('the Ask Cuna bar is a search form whose field has an accessible label and the inviting placeholder', () => {
  assert.match(code, /<form role="search" className="pvt-ask" onSubmit=\{onSubmit\}>/)
  assert.match(code, /aria-label=\{COPY\.askLabel\} placeholder=\{roomy \? COPY\.askPlaceholder : COPY\.askPlaceholderShort\}/)
  assert.match(code, /askLabel: 'Ask Cuna a question'/)
  assert.match(code, /askPlaceholder: 'Ask Cuna: 2 beds near a park under \$4,000'/)
  // Where the bar is short the words are short, so they are never cut off.
  assert.match(code, /askPlaceholderShort: 'Ask Cuna anything'/)
  // The send button has a name too.
  assert.match(code, /<IconButton primary size="sm" type="submit" className="pvt-ask-send" label=\{COPY\.askSend\} icon=\{ArrowUp\} \/>/)
})

test('Return uses the one chat path: chat.send(), then /ask. No second path, no network call of its own', () => {
  assert.match(code, /import \{ useChat \} from '\.\.\/\.\.\/context\/ChatContext'/)
  assert.match(code, /if \(chat\.busy\) \{ toast\(OTHER_SITES_BUSY\); return \}\n\s*chat\.send\(words\)/)
  assert.match(code, /navigate\(ROUTES\.ask\)/)
  assert.doesNotMatch(code, /fetch\(|supabase|streamChat|\/api\//)
})

test('with the chat off the bar is the existing quick search, on a desktop and on a phone', () => {
  assert.match(code, /const chatOn = Boolean\(chat\?\.enabled\)/)
  assert.match(code, /\{chatOn \? <AskBar chat=\{chat\} roomy=\{roomy\} \/> : <QuickSearch variant="bar" \/>\}/)
  assert.match(code, /\{!wide && !chatOn && <QuickSearch variant="sheet" \/>\}/)
})

test('the right side: Sign in with the person icon and Sign up, both from authLinks()', () => {
  assert.match(code, /const auth = authLinks\(pathname, search\)/)
  assert.match(code, /<SignInLink to=\{auth\.login\} \/>/)
  assert.match(code, /<Link className="btn-secondary pvt-signup" to=\{auth\.register\}>\{COPY\.signUp\}<\/Link>/)
  assert.match(code, /signUp: 'Sign up',/)
})

test('a phone keeps Rent, Buy and the Ask Cuna bar on show; one menu holds the rest', () => {
  // Narrow goes by the room the header has: the sidebar takes its width out of the page.
  assert.match(code, /const wide = useMediaQuery\(side \? '\(min-width: 1180px\)' : '\(min-width: 900px\)'\)/)
  // Rent and Buy are drawn at every width; only Neighborhoods moves into the menu.
  assert.match(code, /const shown = wide \? HEADER_OPTION_LINKS : HEADER_OPTION_LINKS\.filter\(l => l\.key !== 'neighborhoods'\)/)
  assert.match(code, /\n        <nav className="pvt-links" aria-label="Main">\n\s+\{shown\.map\(l => \(/)
  assert.match(code, /\{!wide && <Menu label=\{COPY\.menu\} icon=\{MenuIcon\} items=\{menuItems\} \/>\}/)
  assert.match(code, /\.\.\.HEADER_OPTION_LINKS\.filter\(l => !shown\.includes\(l\)\)\.map\(l => \(\{ key: l\.key, label: l\.label, onSelect: \(\) => navigate\(l\.to\) \}\)\)/)
  // The bar is its own row, always open: no button to find first, nothing hidden.
  assert.match(code, /\{!wide && chatOn && \(\n\s+<div className="pvt-row">\n\s+<AskBar chat=\{chat\} \/>\n\s+<\/div>\n\s+\)\}/)
  assert.doesNotMatch(code, /askOpen|aria-expanded|\shidden=/)
})

// --------------------------------------------------------------- the page
test('the review page draws the option, real Cunas through the shared grid, and the two links', () => {
  assert.match(pageCode, /export default function HeaderOptionPage\(\)/)
  assert.match(pageCode, /<HeaderOption \/>/)
  assert.match(pageCode, /fetchFeatured\(supabase, SAMPLE_MAX\)/)
  assert.match(pageCode, /\{some && <HomesGrid listings=\{rows\} \/>\}/)
  assert.match(pageCode, /to=\{searchHref\(\{ type: 'rent' \}\)\}>\{COPY\.rentCta\}/)
  assert.match(pageCode, /to=\{searchHref\(\{ type: 'sale' \}\)\}>\{COPY\.saleCta\}/)
  assert.match(pageCode, /rentCta: 'See Cunas for rent',\n\s*saleCta: 'See Cunas for sale',/)
  // It reads through the one existing function and writes nothing.
  assert.doesNotMatch(pageCode, /\.from\(|\.insert\(|\.upsert\(|\.update\(|\.delete\(|\.rpc\(|fetch\(/)
  // Three plain lines for the owner.
  const lines = /changes: \[\n([\s\S]*?)\n\s*\],/.exec(pageCode)
  assert.ok(lines)
  assert.equal(lines[1].trim().split('\n').length, 3)
})

test('it is an option only: the live shell does not import it', () => {
  for (const f of ['src/components/shell/TopBar.jsx', 'src/components/shell/PublicHeader.jsx', 'src/components/shell/AppShell.jsx', 'src/lib/nav.js']) {
    assert.doesNotMatch(read(f), /HeaderOption|pvt-/)
  }
})

// ------------------------------------------------------- words and styles
test('the words: no em dash, nothing about what Cuna costs, never a broker or an agent', () => {
  for (const src of [header, page, css]) {
    assert.doesNotMatch(src, /\u2014|\u2013/)
  }
  for (const src of [code, pageCode]) {
    assert.doesNotMatch(src, /\bfree\b|no fee|\$0|costs? nothing/i)
    assert.doesNotMatch(src, /Cuna is (a|an|your) (broker|agent)/i)
    assert.doesNotMatch(src, /Cuna's assistant/)
  }
})

test('header.css: tokens only (no hex, no rgb), and every class is a pvt- class or a shared one it sits on', () => {
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '')
  assert.doesNotMatch(plain, /#[0-9a-fA-F]{3,8}\b/)
  assert.doesNotMatch(plain, /\brgba?\(|\bhsla?\(/)
  const shared = new Set(['btn-icon', 'qs-bar', 'qs-icon'])
  const selectors = plain.split('}').map(rule => rule.split('{')[0])
  for (const sel of selectors) {
    for (const [, name] of sel.matchAll(/\.([a-zA-Z][\w-]*)/g)) {
      assert.ok(name.startsWith('pvt-') || shared.has(name), `.${name} in header.css`)
    }
    // A rule never styles a shared class on its own: a pvt- class is always in it.
    for (const part of sel.split(',')) {
      if (/\.[a-zA-Z]/.test(part)) assert.match(part, /\.pvt-/, part.trim())
    }
  }
})
