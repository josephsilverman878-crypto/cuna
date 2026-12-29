// The header: Rent and Buy beside the logo, the Ask Cuna bar in the middle,
// the account side on the right (TopBar.jsx on a desktop, PublicHeader.jsx
// for a visitor on a phone, AskBar.jsx, the rules in src/lib/nav.js).
// It was the option at /preview/header; these checks came with it.
// Text checks plus pure calls: no network, no database, nothing rendered.
// Run: node --test tests/design-header.test.mjs   (or npm run test:design)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { searchHref, BROKERS, FOOTER_MORE_LINKS } from '../src/lib/landingContent.js'
import { searchFromParams, browsePath } from '../src/lib/searchFilters.js'
import { DEST, ROUTES, authLinks, headerBar, headerMenu, isActive, shellMode, tabItems, topActions, topLinks } from '../src/lib/nav.js'

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8')
const noComments = (src) => src.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

const top = noComments(read('src/components/shell/TopBar.jsx'))
const pub = noComments(read('src/components/shell/PublicHeader.jsx'))
const ask = noComments(read('src/components/shell/AskBar.jsx'))
const css = read('src/styles/shell.css')

const renter = { user: { id: 'u1' }, profile: { role: 'renter' } }
const poster = { user: { id: 'u2' }, profile: { role: 'poster' } }
const visitor = { user: null, profile: null }

// --------------------------------------------------------- Rent and Buy
test('Rent and Buy are the addresses searchHref() writes, the function the front page uses', () => {
  assert.equal(ROUTES.rent, searchHref({ type: 'rent' }))
  assert.equal(ROUTES.buy, searchHref({ type: 'sale' }))
  assert.deepEqual([DEST.rent.label, DEST.rent.path], ['Rent', '/feed?type=rent'])
  assert.deepEqual([DEST.buy.label, DEST.buy.path], ['Buy', '/feed?type=sale'])
  assert.deepEqual(topLinks().map(i => i.key), ['rent', 'buy', 'neighborhoods'])
  // The single Browse link is not in the header any more.
  assert.equal(topLinks().some(i => i.key === 'browse'), false)
  // No address for Browse is typed by hand in the header files.
  for (const src of [top, pub, ask]) assert.doesNotMatch(src, /['"`]\/feed/)
})

test('those two addresses are the ones Browse reads: /feed?type=rent is Rent, /feed?type=sale is Buy', () => {
  for (const [href, type] of [[ROUTES.rent, 'rent'], [ROUTES.buy, 'sale']]) {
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
  assert.equal(browsePath(searchFromParams(new URLSearchParams('type=sale'), []), []), ROUTES.buy)
})

test('aria-current: the header marks Rent or Buy on Browse, Neighborhoods on its pages, through the nav.js rules', () => {
  assert.equal(isActive(DEST.rent, '/feed', ''), true)
  assert.equal(isActive(DEST.rent, '/feed', '?type=sale'), false)
  assert.equal(isActive(DEST.buy, '/feed', '?type=sale'), true)
  assert.equal(isActive(DEST.buy, '/feed', ''), false)
  assert.equal(isActive(DEST.rent, '/listing/1', ''), false)
  for (const src of [top, pub]) {
    assert.match(src, /const lit = topActiveKey\(links, pathname, search\)/)
    assert.match(src, /aria-current=\{lit === item\.key \? 'page' : undefined\}/)
    assert.match(src, /<nav className="tb-links" aria-label="Main">/)
  }
  // A renter's own places keep theirs too.
  assert.match(top, /const current = isActive\(item, pathname, search, \{ role: profile\?\.role \}\) \? 'page' : undefined/)
  // The phone tab bar's rules are untouched: Browse is still a renter's first tab.
  assert.deepEqual(tabItems({ role: 'renter', chat: true }).map(i => i.key), ['browse', 'saved', 'inbox', 'ask'])
  assert.deepEqual(tabItems({ role: 'poster', chat: true }).map(i => i.key), ['dashboard', 'listings', 'post', 'inbox', 'profile'])
})

// ------------------------------------------------------- the middle bar
test('what the middle is: the Ask Cuna bar; the quick search with the chat off; nothing on the front page or a full chat screen', () => {
  for (const pathname of ['/feed', '/listing/1', '/neighborhoods', '/neighborhoods/astoria', '/for-brokers', '/help', '/history', '/inbox']) {
    assert.equal(headerBar({ chat: true, pathname }), 'ask', pathname)
    // Chat off: never a dead box, the address or neighborhood lookup as before.
    assert.equal(headerBar({ chat: false, pathname }), 'search', pathname)
  }
  // The front page's hero has its own Ask Cuna box: never two stacked.
  assert.equal(headerBar({ chat: true, pathname: '/' }), null)
  assert.equal(headerBar({ chat: false, pathname: '/' }), 'search')
  assert.ok(read('src/pages/Landing.jsx').includes('<AskBox />'))
  // Only "/" itself: a page under it keeps the bar.
  assert.equal(headerBar({ chat: true, pathname: '/feed' }), 'ask')
  // A full chat screen is the place to type.
  assert.equal(headerBar({ chat: true, pathname: '/ask', inlineChat: true }), null)
  // Both headers ask the one rule, with the browser's chat flag.
  for (const src of [top, pub]) {
    assert.match(src, /import \{ CHAT_ENABLED \} from '\.\.\/\.\.\/lib\/ai'/)
    assert.match(src, /const middle = headerBar\(\{ chat: CHAT_ENABLED, pathname, inlineChat: Boolean\(chat\?\.inline\) \}\)/)
  }
  assert.match(pub, /\{middle === 'ask' && \(\n\s+<div className="tb-row">\n\s+<AskBar row \/>\n\s+<\/div>\n\s+\)\}/)
  // On a phone the row is always open: no button to find first, nothing hidden.
  assert.doesNotMatch(pub, /askOpen|\shidden=/)
})

test('the Ask Cuna bar is a search form whose field has an accessible label, and the send button has a name', () => {
  assert.match(ask, /<form role="search" className="tb-ask" onSubmit=\{onSubmit\}>/)
  assert.match(ask, /aria-label=\{COPY\.label\} placeholder=\{roomy && !row \? COPY\.placeholder : COPY\.placeholderShort\}/)
  assert.match(ask, /label: 'Ask Cuna a question'/)
  assert.match(ask, /placeholder: 'Ask Cuna: 2 beds near a park under \$4,000'/)
  // Where the bar is short the words are short, so they are never cut off.
  assert.match(ask, /placeholderShort: 'Ask Cuna anything'/)
  assert.match(ask, /<IconButton primary size="sm" type="submit" className="tb-ask-send" label=\{COPY\.send\} icon=\{ArrowUp\} \/>/)
})

test('Return uses the one chat path: chat.send(), then /ask. A busy chat keeps the words. No second path, no network call', () => {
  assert.match(ask, /import \{ useChat \} from '\.\.\/\.\.\/context\/ChatContext'/)
  assert.match(ask, /if \(!chat\?\.enabled\) return null/)
  assert.match(ask, /if \(!words\) \{ navigate\(ROUTES\.ask\); return \}/)
  assert.match(ask, /if \(chat\.busy\) chat\.setDraft\(words\)\n\s*else chat\.send\(words\)\n\s*setText\(''\)\n\s*navigate\(ROUTES\.ask\)/)
  assert.doesNotMatch(ask, /fetch\(|supabase|streamChat|\/api\//)
  // The front page's box does the same, so the two never drift apart.
  assert.match(read('src/components/landing/AskBox.jsx'), /if \(chat\.busy\) chat\.setDraft\(words\)\n\s*else chat\.send\(words\)/)
})

// ------------------------------------------------------ the account side
test('the right side is only Sign in and Sign up, or a renter\'s Saved, Inbox (with its unread number) and Profile', () => {
  assert.deepEqual(topActions({ signedIn: false, chat: true }), [])
  assert.deepEqual(topActions({ signedIn: true, chat: true }).map(i => i.key), ['saved', 'inbox', 'profile'])
  assert.match(top, /const auth = authLinks\(pathname, search\)/)
  assert.match(top, /<SignInLink to=\{auth\.login\} \/>\n\s+<Link className="btn-secondary ck-top-cta" to=\{auth\.register\}>Sign up<\/Link>/)
  assert.match(top, /\{item\.count && <Badge count=\{counts\[item\.count\]\} label="unread" \/>\}/)
  assert.match(top, /className="btn-icon hd-profile tb-profile" aria-label=\{item\.label\}/)
  // No "Ask Cuna" or "List a property" link on the right any more.
  assert.doesNotMatch(top, /listProperty|List a property|DEST\.ask/)
  // A visitor comes back to the page they were on; on the agents' page Sign up is the agent sign-up.
  assert.equal(authLinks('/for-brokers', '').register, ROUTES.registerPro)
  assert.equal(authLinks('/listing/7', '').login, '/login?next=%2Flisting%2F7')
})

test('agents still find their way: "List a property" is in the header menu and the footer, and a poster keeps "Post your Cuna"', () => {
  const visitorMenu = headerMenu({ signedIn: false })
  assert.equal(visitorMenu.find(i => i.key === 'listProperty').path, ROUTES.forBrokers)
  assert.equal(DEST.listProperty.label, 'List a property')
  // Both headers build their menu from that list.
  assert.match(pub, /\.\.\.headerMenu\(\{ signedIn: Boolean\(user\), own: false \}\)\.map\(item => \(\{ key: item\.key, label: item\.label, onSelect: go\(item\.path\) \}\)\)/)
  assert.match(top, /const menu = roomy \? \[\] : headerMenu\(\{ signedIn, role: profile\?\.role, own: false \}\)/)
  assert.match(pub, /<Menu label="Menu" icon=\{MenuIcon\} items=\{items\} \/>/)
  // The footer of the public pages has the agents' page too.
  assert.deepEqual(FOOTER_MORE_LINKS.find(([path]) => path === ROUTES.forBrokers), [ROUTES.forBrokers, 'For agents and owners'])
  // The agents' page leads to the agent sign-up, and a poster to posting.
  const brokers = read('src/pages/ForBrokers.jsx')
  assert.ok(brokers.includes('to={ROUTES.registerPro}>{BROKERS.cta}</Link>'))
  assert.ok(brokers.includes('to={ROUTES.post}>{BROKERS.ctaPoster}</Link>'))
  assert.equal(BROKERS.ctaPoster, 'Post your Cuna')
  // A poster's own bars are as before: Post is one of their five places, on a phone and in the sidebar.
  assert.ok(tabItems({ role: 'poster' }).some(i => i.label === 'Post your Cuna' && i.path === '/post-listing'))
  assert.equal(shellMode({ ...poster, chat: true, pathname: '/dashboard', desktop: true }).side, true)
  assert.equal(shellMode({ ...poster, chat: true, pathname: '/dashboard', desktop: true }).top, false)
})

// --------------------------------------------------------------- a phone
test('a phone keeps Rent, Buy and Sign in on show; one menu holds the rest; a page\'s own link replaces Sign in', () => {
  assert.match(pub, /const links = topLinks\(\)\.filter\(l => l\.key !== 'neighborhoods'\)/)
  assert.equal((pub.match(/className="ck-logo"/g) || []).length, 1)
  assert.match(pub, /\{own \? <span className="ck-top-own">\{children\}<\/span> : !user && <SignInLink to=\{auth\.login\} \/>\}/)
  assert.match(pub, /\{ key: 'signup', label: 'Sign up', onSelect: go\(auth\.register\) \}/)
  // Someone signed in (a page outside the shell) is never offered Sign up.
  assert.match(pub, /\.\.\.\(own \|\| user \? \[\] : \[/)
  // Still nothing on a desktop, where the top bar is the one logo header.
  assert.match(pub, /if \(top\) return null/)
  // The order a keyboard walks: logo, Rent and Buy, the account side with the menu, then the Ask Cuna row.
  const order = ['className="ck-logo"', '<nav className="tb-links"', '<nav className="ck-top-nav"', '<Menu label="Menu"', '<div className="tb-row">'].map(s => pub.indexOf(s))
  assert.ok(order.every(i => i > 0))
  assert.deepEqual([...order].sort((a, b) => a - b), order)
})

// ------------------------------------------------- the floating button
test('the floating Ask Cuna button: gone on a desktop where the top bar has the Ask Cuna bar, kept on phones as before', () => {
  const fab = (o) => shellMode({ chat: true, ...o }).fab
  for (const who of [renter, visitor]) {
    for (const pathname of ['/feed', '/listing/1', '/neighborhoods', '/help']) {
      assert.equal(fab({ ...who, pathname, desktop: true }), false, pathname)
    }
  }
  // The front page's header has no bar, so the button is still there.
  assert.equal(fab({ ...visitor, pathname: '/', desktop: true }), true)
  // A poster's desktop has the sidebar, no top bar and no Ask Cuna item: the button stays.
  assert.equal(fab({ ...poster, pathname: '/dashboard', desktop: true }), true)
  // Phones: exactly today's rules.
  assert.equal(fab({ ...visitor, pathname: '/feed', desktop: false }), true)
  assert.equal(fab({ ...visitor, pathname: '/', desktop: false }), true)
  assert.equal(fab({ ...poster, pathname: '/dashboard', desktop: false }), true)
  assert.equal(fab({ ...renter, pathname: '/feed', desktop: false }), false, 'a renter has the Ask Cuna tab')
  assert.equal(fab({ ...visitor, pathname: '/login', desktop: false }), false)
  // Chat off: no button anywhere, and the header falls back to the lookup.
  assert.equal(shellMode({ ...visitor, chat: false, pathname: '/feed', desktop: true }).fab, false)
  assert.equal(shellMode({ ...visitor, chat: false, pathname: '/feed', desktop: true }).askInTop, false)
  // The launcher still takes its yes or no from the shell.
  assert.match(read('src/components/chat/AskCunaLauncher.jsx'), /if \(!shell\.fab\) return null/)
})

test('"Skip to the page" is still the first thing in the shell, before the header', () => {
  const shell = read('src/components/shell/AppShell.jsx')
  const skip = shell.indexOf('<a className="skip-link" href="#main">Skip to the page</a>')
  assert.ok(skip > 0)
  assert.ok(skip < shell.indexOf('{mode.top && <TopBar />}'))
  assert.match(shell, /<div className="app-main" id="main" tabIndex=\{-1\}>/)
})

// ------------------------------------------------------- words and styles
test('the words: no em dash, nothing about what Cuna costs, never a broker or an agent', () => {
  for (const src of [top, pub, ask]) {
    assert.doesNotMatch(src, /\u2014|\u2013/)
    assert.doesNotMatch(src, /\bfree\b|no fee|\$0|costs? nothing/i)
    assert.doesNotMatch(src, /Cuna is (a|an|your) (broker|agent)/i)
    assert.doesNotMatch(src, /Cuna's assistant/)
  }
})

test('the styles moved into shell.css with its own prefixes; nothing of the preview is left', () => {
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '')
  for (const cls of ['.tb-link-main', '.tb-mid', '.tb-ask', '.tb-ask-input', '.tb-ask-send.btn-icon', '.tb-row', '.ck-top.ck-top-two', '.ck-top-bar', '.ck-top-own']) {
    assert.ok(plain.includes(cls + ' {') || plain.includes(cls + ','), cls)
  }
  assert.doesNotMatch(plain, /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/)
  // 16px text in the phone row, so an iPhone does not zoom the page on a tap.
  assert.match(plain, /\.tb-row \.tb-ask-input \{ font-size: var\(--text-md\); \}/)
  for (const f of ['src/components/shell/TopBar.jsx', 'src/components/shell/PublicHeader.jsx', 'src/components/shell/AskBar.jsx', 'src/components/shell/AppShell.jsx', 'src/lib/nav.js', 'src/styles/shell.css', 'src/main.jsx']) {
    assert.doesNotMatch(read(f), /HeaderOption|pvt-|styles\/preview/, f)
  }
})
