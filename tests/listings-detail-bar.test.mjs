// The Cuna page (/listing/:id): the bar pinned along the bottom at every
// width with the address and the price, the heart beside Share in the
// header, the safety line in the foot, and the install card clear of the
// bar. Text checks only: no network, no database, nothing rendered.
// Run: node --test tests/listings-detail-bar.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8')
const count = (src, re) => (src.match(re) || []).length
const noComments = (src) => src.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

const bar = read('src/components/listing/detail/StickyActionBar.jsx')
const page = read('src/pages/ListingDetail.jsx')
const css = read('src/styles/pages/listing.css')
const pwa = read('src/styles/pwa.css')

// Every rule (selector and body) of a stylesheet, media blocks opened up.
function rules(sheet) {
  const flat = sheet.replace(/\/\*[\s\S]*?\*\//g, '')
  return [...flat.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({ selector: m[1].trim(), body: m[2] }))
}

// ------------------------------------------------------------------ the bar
test('the bar says which Cuna this is: the address on one line, and the price', () => {
  const code = noComments(bar)
  assert.match(code, /<div className="ld-actions-info">/)
  assert.match(code, /<span className="ld-actions-address">\{listing\.address \|\| 'A Cuna'\}<\/span>/)
  assert.match(code, /\{hasPrice && <span className="ld-actions-amount">\{priceText\(listing\)\}<\/span>\}/)
  // A sale never says /mo: the price is always priceText(). The net
  // effective line is for rentals only.
  assert.match(code, /const concession = hasPrice && !sale && hasConcession\(listing\)/)
  assert.doesNotMatch(code, /ld-actions-price/)
  // The page's own title class is not reused.
  assert.doesNotMatch(bar, /ld-address/)
  assert.match(code, /role="region" aria-label="Contact about this Cuna"/)
})

test('the bar has no heart and no safety line; it holds the two buttons and nothing else', () => {
  const code = noComments(bar)
  assert.doesNotMatch(code, /Heart|ld-save|SafetyNote|onToggleSave|onReport|justSaved/)
  assert.doesNotMatch(bar, /import SafetyNote|import \{[^}]*Heart[^}]*\} from 'lucide-react'/)
  assert.match(code, /export default function StickyActionBar\(\{\n  listing, viewer = 'visitor', isOwner = false,\n  canRequestTour = true, onRequestTour, onAskQuestion,\n\}\)/)
  // Message when messaging is on, "Ask a question" when it is off, then Request a tour.
  assert.match(code, /\{MESSAGING_ON \? \(\s*<MessageButton listing=\{listing\} label="Message" iconSize=\{17\} className="btn-secondary btn-neutral ld-actions-btn ld-actions-msg" \/>/)
  assert.match(code, />Ask a question<\/Button>/)
  assert.match(code, />\{canRequestTour \? 'Request a tour' : 'Agent not reachable'\}<\/Button>/)
  assert.equal(count(code, /disabled=\{!canRequestTour\}/g), 2)
  assert.equal(count(code, /<Button\b/g), 2)
  assert.equal(count(code, /<MessageButton\b/g), 1)
})

test('what the bar keeps: no bar for a posting account, the owner line, the measured height', () => {
  assert.match(bar, /viewer === 'other' && !isOwner \? ' ld-actions-none' : ''/)
  assert.ok(bar.includes("`Your Cuna. ${listing.listing_type === 'sale' ? 'Buyers' : 'Renters'} see Message and Request a tour here.`"))
  assert.doesNotMatch(bar, /see Save,/)
  assert.ok(bar.includes("to={'/edit-listing/' + listing.id}"))
  assert.match(bar, /const fixed = window\.getComputedStyle\(node\)\.position === 'fixed'/)
  assert.match(bar, /setHeight\(fixed \? Math\.ceil\(node\.getBoundingClientRect\(\)\.height\) : 0\)/)
  assert.match(bar, /\n  useBottomBar\(height\)\n/)
  // It only draws: no request and no write of its own.
  assert.doesNotMatch(bar, /fetch\(|supabase|setLiked|\.from\(/)
})

// ----------------------------------------------------------------- the page
test('the heart sits in the header before Share (no Sign in there), and a posting account has none', () => {
  const at = page.indexOf('<PageHeader\n        title={listing.address ||')
  assert.ok(at > 0)
  const header = page.slice(at, page.indexOf('<div className="ld-wrap">', at))
  const heart = header.indexOf('icon={Heart}')
  const share = header.indexOf('<ShareButton')
  assert.ok(heart > 0 && share > heart, 'the heart, then Share')
  // No second "Sign in" in this header: on a phone it cut the address short.
  assert.ok(!page.includes('SignInLink'))
  assert.match(header, /\{viewer !== 'other' && \(\s*<IconButton\s+icon=\{Heart\} label="Save this Cuna"/)
  assert.match(header, /aria-pressed=\{saved \? 'true' : 'false'\}/)
  assert.match(header, /className=\{\['ld-save', saved && 'is-saved', justSaved && 'is-pop'\]\.filter\(Boolean\)\.join\(' '\)\}/)
  assert.match(header, /onClick=\{handleToggleSave\} disabled=\{saving\}/)
  assert.equal(count(page, /icon=\{Heart\}/g), 1)
  assert.match(page, /import \{ Heart, Home as HomeIcon, WifiOff \} from 'lucide-react'/)
})

test('the page hands the bar only what it draws, and still owns ONE tour request', () => {
  const at = page.indexOf('<StickyActionBar')
  const tag = page.slice(at, page.indexOf('/>', at))
  assert.match(tag, /listing=\{listing\} viewer=\{viewer\} isOwner=\{isOwner\}/)
  assert.match(tag, /canRequestTour=\{canRequestTour\} onRequestTour=\{handleRequestTour\} onAskQuestion=\{handleAskQuestion\}/)
  assert.doesNotMatch(tag, /saved=|saving=|justSaved=|onToggleSave=|onReport=/)
  assert.equal(count(page, /<StickyActionBar\b/g), 1)
  assert.equal(count(page, /<RequestTour\b/g), 1)
  // The safety line and Report: once, in the foot, for everyone but the owner.
  assert.match(page, /\{!isOwner && <SafetyNote onReport=\{handleReport\} \/>\}/)
  assert.equal(count(page, /<SafetyNote\b/g), 1)
})

test('a signed-out tap on the heart, a tour or a question still goes to sign-up first', () => {
  for (const [fn, word] of [['handleToggleSave', 'save'], ['handleRequestTour', 'tour'], ['handleAskQuestion', 'question']]) {
    const at = page.indexOf(`function ${fn}() {\n`)
    assert.ok(at > 0, fn)
    const first = page.slice(at).split('\n')[1]
    assert.equal(first, `    if (!user) { requireAccount('${word}'); return }`, fn)
  }
  // Saving is still the one path through src/lib/swipes.js, `liked` alone.
  assert.equal(count(page, /setLiked\(user\.id, id, /g), 2)
  assert.doesNotMatch(page, /from\('swipes'\)|fetch\(|from\('inquiries'\)/)
})

// --------------------------------------------------------------- listing.css
test('the bar is fixed along the bottom at every width: nothing makes it a card', () => {
  const all = rules(css)
  const barRules = all.filter(r => /\.ld-actions(?![-\w])/.test(r.selector))
  assert.ok(barRules.length >= 2)
  for (const r of barRules) assert.doesNotMatch(r.body, /position:\s*(static|sticky|relative)/, r.selector)
  const base = all.find(r => r.selector === '.ld-actions')
  assert.match(base.body, /position: fixed; left: var\(--shell-side-w, 0px\); right: 0; bottom: var\(--shell-bottom-h, 0px\); z-index: var\(--z-sticky\);/)
  assert.equal(all.filter(r => r.selector === '.ld-actions').length, 1, 'one rule for the bar itself, outside any media block')
  // No bar for a posting account on someone else's Cuna, and no width brings it back.
  assert.match(css, /\n\.ld-actions\.ld-actions-none \{ display: none; \}/)
  assert.doesNotMatch(css, /\.ld-actions\.ld-actions-none \{ display: flex; \}/)
  assert.equal(all.filter(r => r.selector.includes('.ld-actions-none')).length, 1)
  // The right-hand card and its column are gone.
  assert.doesNotMatch(css, /--ld-side|grid-template-columns: minmax\(0, 1fr\) var\(/)
  assert.equal(all.filter(r => /\.ld-side\b/.test(r.selector)).length, 1)
  assert.match(css, /\n\.ld-side \{ display: contents; \}/)
  assert.equal(all.filter(r => /\.ld-cols\b/.test(r.selector)).length, 1)
  // The page still leaves the bar's height clear at every width.
  const pageRules = all.filter(r => r.selector === '.ld-page')
  assert.equal(pageRules.length, 1)
  assert.match(pageRules[0].body, /padding-bottom: calc\(var\(--page-bar-h, 0px\) \+ var\(--space-6\)\)/)
  // The words keep to one readable column.
  assert.match(css, /\n  \.ld-main \{ max-width: var\(--page-narrow\); \}/)
  assert.doesNotMatch(css, /\.ld-main \{[^}]*max-width: none/)
})

test('inside the bar: a clipped address, the price, then Message and Request a tour', () => {
  const all = rules(css)
  const one = (sel) => all.find(r => r.selector === sel)
  assert.match(one('.ld-actions-in').body, /max-width: var\(--ld-max\); margin: 0 auto;/)
  assert.match(one('.ld-actions-info').body, /min-width: 0;/)
  const address = one('.ld-actions-address').body
  assert.match(address, /min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;/)
  // Phone: two rows. From 860px: one row.
  assert.match(one('.ld-actions-in').body, /flex-direction: column;/)
  const wide = css.slice(css.indexOf('@media (min-width: 860px) {\n  .ld-actions-in'))
  assert.match(wide.slice(0, wide.indexOf('\n}')), /\.ld-actions-in \{ flex-direction: row; align-items: center;/)
  // Message first, Request a tour second; one button alone fills the side.
  // The order is the page's own (no CSS `order`), so the keyboard goes the way the eye does.
  assert.match(css, /\n\.ld-actions-row \.ld-actions-msg \{ flex: 1 1 auto; \}/)
  assert.match(css, /\n\.ld-actions-row \.ld-actions-tour \{ flex: 1\.15 1 auto; \}/)
  assert.doesNotMatch(css, /\.ld-actions-(msg|tour)[^{]*\{[^}]*\border:/)
  assert.ok(bar.indexOf('ld-actions-msg"') < bar.indexOf('ld-actions-tour"'))
  // The heart's rules in the row are gone; its saved and pop looks stay for the header.
  assert.doesNotMatch(css, /\.ld-actions-row \.ld-save|\.ld-save-text|\.ld-actions-price/)
  assert.match(css, /\n\.ld-save\.is-saved svg \{ fill: var\(--color-primary\); color: var\(--color-primary\); \}/)
  assert.match(css, /\n\.ld-save\.is-pop svg \{ animation: pop var\(--duration-slow\) var\(--ease\); \}/)
  // The safety line and Report show in the foot at every width.
  assert.equal(all.filter(r => /\.ld-safety(?![-\w])/.test(r.selector) && /display:\s*none/.test(r.body)).length, 0)
  assert.doesNotMatch(css, /\.ld-actions \.ld-safety/)
})

test('the bar\'s rules use tokens only', () => {
  const block = css.slice(css.indexOf('/* ---------- The bar along the bottom'), css.indexOf('@media (prefers-reduced-motion: reduce) {\n  .ld-save.is-pop'))
  assert.ok(block.length > 500)
  assert.doesNotMatch(block, /#[0-9a-fA-F]{3,8}\b|rgba?\(/)
  // Sizes come from tokens; the only bare pixel figures are 0px fallbacks, the breakpoints and the 1px hairline.
  const bare = (block.replace(/\/\*[\s\S]*?\*\//g, '').match(/\b\d+px\b/g) || []).filter(v => !['0px', '1px', '200px', '359px', '860px', '1024px'].includes(v))
  assert.deepEqual(bare, [])
})

// ------------------------------------------------------------------ pwa.css
test('the install card stays clear of the bar on a wide window too', () => {
  const vars = 'var(--shell-bottom-h, 0px) + var(--page-bar-h, 0px) + var(--shell-safe-b, 0px)'
  const at = pwa.indexOf('@media (min-width: 720px) {')
  assert.ok(at > 0)
  const wide = pwa.slice(at, pwa.indexOf('\n}', at))
  assert.ok(wide.includes('.pw-card { left: var(--space-6); right: auto; bottom: calc(' + vars + ' + var(--space-6)); width: 360px; margin: 0; }'))
  assert.ok(wide.includes('var(--page-bar-h, 0px)'))
  // The phone rule (pinned by tests/pwa-install.test.mjs) is as it was.
  const base = pwa.match(/\.pw-card \{[^}]*bottom: calc\(([^;]*) \+ (\d+)px\);/)
  assert.ok(base && base[1] === vars && Number(base[2]) >= 72)
  assert.ok(pwa.indexOf('.pw-card {') < at)
})

test('"a" or "an" before the lease length, and the small layout fixes of the listing page', async () => {
  const { aOrAn, concessionText } = await import('../src/lib/netEffective.js')
  for (const n of [8, 11, 18, 80, 84, 800, 8000, 11000, 18500]) assert.equal(aOrAn(n), 'an', String(n))
  for (const n of [1, 2, 6, 9, 10, 12, 13, 14, 15, 16, 17, 19, 20, 24, 36, 110, 118, 180, 1100, 1800]) assert.equal(aOrAn(n), 'a', String(n))
  assert.equal(concessionText({ price: 3000, months_free: 1, lease_term_months: 18 }), '1 month free on an 18-month lease')
  assert.equal(concessionText({ price: 3000, months_free: 2, lease_term_months: 13 }), '2 months free on a 13-month lease')
  assert.equal(concessionText({ price: 3000, months_free: 1, lease_term_months: 11 }), '1 month free on an 11-month lease')
  const { readFileSync } = await import('node:fs')
  const css = readFileSync(new URL('../src/styles/pages/listing.css', import.meta.url), 'utf8')
  // A subway row that wraps keeps its walking time at the right.
  assert.match(css, /\.ld-station-walk \{ flex-shrink: 0; margin-left: auto;/)
  // "Report this Cuna" is a control tall to press and adds nothing to its line.
  assert.match(css, /\.ld-safety \.ld-report \{ padding: var\(--space-4\) 0; margin: calc\(var\(--space-4\) \* -1\) 0; \}/)
})
