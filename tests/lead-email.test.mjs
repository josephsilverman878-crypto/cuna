// The lead email, second design (LEAD_EMAIL_V2) and move-in date sharing
// (LEAD_EMAIL_SHARE): api/_lead-email.js and the three renderers that use it.
// No network, no database, no email.   node --test tests/lead-email.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import * as messaging from '../api/_messaging.js'
import * as outside from '../api/_outside.js'
import * as inquiry from '../api/_inquiry.js'
import {
  ALL_LEADS_BUTTON, HIT_REPLY_LINE, HIT_REPLY_ONLY_LINE, LEAD_COLORS, POST_FREE_BUTTON, leadButton, leadButtonQuiet, leadEmailShareOn,
  leadEmailV2On, leadMessage, leadShell, leadSubject, lookingForLine, moveInText, postFreeLine, preheaderOf, sharedMoveIn, whyLine,
} from '../api/_lead-email.js'
import { COMPANY_FOOTER } from '../api/_links.js'
import { HOSTILE_NAME, HOSTILE_TEXT, renderSamples } from './lead-email-samples.mjs'
import { buildPreviews, writePreviews } from '../scripts/preview-lead-email.mjs'

const src = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')
const SNAPSHOT = JSON.parse(src('tests/fixtures/lead-email-v1.json'))
const mods = { messaging, outside, inquiry }
const count = (s, part) => s.split(part).length - 1

// ---------------------------------------------------------------- the flag off
test('LEAD_EMAIL_V2 unset: every email is byte for byte the snapshot taken before the redesign', () => {
  const names = Object.keys(SNAPSHOT)
  assert.ok(names.length >= 45, 'the snapshot holds every sample')
  // Three ways of "off": the argument left out (what every older caller
  // does), named false, and named with something that is not true.
  for (const extra of [{}, { v2: false }, { v2: undefined }, { v2: 'true' }, { v2: 1 }]) {
    const now = renderSamples(mods, extra)
    assert.deepEqual(Object.keys(now), names)
    for (const name of names) assert.deepEqual(now[name], SNAPSHOT[name], `${name} changed with ${JSON.stringify(extra)}`)
  }
  // The snapshot is the old design: none of the new words are in it.
  const all = JSON.stringify(SNAPSHOT)
  for (const fresh of ['New lead from Cuna:', 'is interested in', HIT_REPLY_LINE, POST_FREE_BUTTON, ALL_LEADS_BUTTON, 'btn-primary', '<html']) {
    assert.ok(!all.includes(fresh), 'the snapshot must not hold: ' + fresh)
  }
})

test('the flags: off unless set to the word true, and sharing needs the new design', () => {
  assert.equal(leadEmailV2On({}), false)
  for (const v of ['', 'false', '1', 'TRUE', 'yes', ' true']) assert.equal(leadEmailV2On({ LEAD_EMAIL_V2: v }), false, v)
  assert.equal(leadEmailV2On({ LEAD_EMAIL_V2: 'true' }), true)
  assert.equal(leadEmailShareOn({}), false)
  assert.equal(leadEmailShareOn({ LEAD_EMAIL_SHARE: 'true' }), false, 'sharing alone does nothing')
  assert.equal(leadEmailShareOn({ LEAD_EMAIL_V2: 'true' }), false)
  assert.equal(leadEmailShareOn({ LEAD_EMAIL_V2: 'true', LEAD_EMAIL_SHARE: 'yes' }), false)
  assert.equal(leadEmailShareOn({ LEAD_EMAIL_V2: 'true', LEAD_EMAIL_SHARE: 'true' }), true)
  // Neither is a browser flag, and neither is switched on in the code.
  for (const f of readdirSync(new URL('../src/', import.meta.url), { recursive: true }).filter(f => /\.(js|jsx)$/.test(String(f)))) {
    assert.ok(!src('src/' + f).includes('LEAD_EMAIL_'), 'src/' + f + ' must not read a lead email flag')
  }
})

// ---------------------------------------------------------------- sharing
test('the move-in date: read only with LEAD_EMAIL_SHARE on, shown only when the renter shares it, and never a budget', async () => {
  const ON = { LEAD_EMAIL_V2: 'true', LEAD_EMAIL_SHARE: 'true' }
  const asked = []
  const store = (row) => ({ async renterMoveIn(id) { asked.push(id); if (row instanceof Error) throw row; return row } })
  // Flag off, in each way it can be off: the store is not asked at all.
  for (const env of [{}, { LEAD_EMAIL_V2: 'true' }, { LEAD_EMAIL_SHARE: 'true' }]) {
    assert.equal(await sharedMoveIn(store({ show_move_in: true, move_in_date: '2027-02-01' }), 'r1', env), '')
  }
  assert.deepEqual(asked, [], 'nothing is read from renter_profiles with the flag off')
  assert.equal(await sharedMoveIn(store({ show_move_in: true, move_in_date: '2027-02-01' }), 'r1', ON), '2027-02-01')
  assert.deepEqual(asked, ['r1'])
  // The renter's own switch decides. Only exactly true shares.
  for (const row of [
    { show_move_in: false, move_in_date: '2027-02-01' }, { show_move_in: null, move_in_date: '2027-02-01' },
    { show_move_in: 'true', move_in_date: '2027-02-01' }, { move_in_date: '2027-02-01' },
    { show_move_in: true, move_in_date: null }, { show_move_in: true, move_in_date: 'soon <b>' }, { show_move_in: true, move_in_date: '2027-13-01' },
    null, undefined, new Error('column renter_profiles.show_move_in does not exist'),
  ]) assert.equal(await sharedMoveIn(store(row), 'r1', ON), '', JSON.stringify(row))
  // A store that cannot answer (an older one, or none), or no renter.
  assert.equal(await sharedMoveIn({}, 'r1', ON), '')
  assert.equal(await sharedMoveIn(null, 'r1', ON), '')
  assert.equal(await sharedMoveIn(store({ show_move_in: true, move_in_date: '2027-02-01' }), '', ON), '')

  assert.equal(moveInText('2027-02-01'), 'Feb 1, 2027')
  assert.equal(moveInText('02/01/2027'), '')
  assert.equal(lookingForLine({ beds: '2 bed', moveIn: '2027-02-01' }), 'Looking for: 2 bed, move-in Feb 1, 2027')
  assert.equal(lookingForLine({ beds: '', moveIn: '2027-02-01' }), 'Looking for: move-in Feb 1, 2027')
  assert.equal(lookingForLine({ beds: '2 bed' }), '2 bed', 'nothing shared: only what the home is')
  assert.equal(lookingForLine({ beds: '2 bed', moveIn: 'x' }), '2 bed')
  assert.equal(lookingForLine({}), '')

  // The only columns either store reads are the switch and the date. No
  // budget, phone, pets or credit, anywhere in the lead email code.
  for (const f of ['api/_messaging-store.js', 'api/_outside-store.js']) {
    const code = src(f)
    assert.equal(count(code, "from('renter_profiles')"), 1, f)
    assert.ok(code.includes("from('renter_profiles').select('show_move_in, move_in_date').eq('id', renterId)"), f)
  }
  for (const f of ['api/_lead-email.js', 'api/_messaging.js', 'api/_outside.js', 'api/_inquiry.js', 'api/_messaging-store.js', 'api/_outside-store.js']) {
    const code = src(f).split('\n').filter(l => !l.trim().startsWith('//')).join('\n')
    for (const banned of ['budget', 'show_phone', 'show_pets', 'show_credit', 'credit_score_range', 'has_pets']) {
      if (f === 'api/_inquiry.js' && ['credit_score_range', 'has_pets'].includes(banned)) continue // the tour snapshot's own columns
      assert.ok(!code.toLowerCase().includes(banned), `${f} must not contain ${banned}`)
    }
  }
  // An email never says a budget, whatever is handed in.
  const mail = messaging.renderMessageEmail({
    v2: true, to: 'poster', listing: { address: '1 A St', bedrooms: 1 }, senderName: 'Jane Roe', moveIn: '2027-02-01', budget: 4000, budget_max: 4000,
    messages: [{ body: 'Hi', created_at: '2027-01-05T15:00:00Z' }], threadUrl: 'https://x/inbox/1', unsubscribe: 'https://x/u', replyMode: 'thread',
  })
  assert.doesNotMatch(mail.html + mail.text, /budget|4000|4,000|\$/i)
})

// ---------------------------------------------------------------- a well-formed page
// A small reader of our own HTML: every tag is closed in order, every
// attribute value is quoted, and no stray angle bracket sits in the text.
const VOID = new Set(['meta', 'br'])
function wellFormed(html) {
  const stack = []
  const tag = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:\s+[a-zA-Z-]+="[^"<>]*")*)\s*(\/?)>/y
  let i = 0
  while (i < html.length) {
    const lt = html.indexOf('<', i)
    const textPart = html.slice(i, lt === -1 ? html.length : lt)
    if (textPart.includes('>')) return 'a stray > in the text near: ' + textPart.slice(0, 60)
    if (/&(?!(amp|lt|gt|quot|nbsp|#39);)/.test(textPart)) return 'an ampersand that is not escaped near: ' + textPart.slice(0, 60)
    if (lt === -1) break
    tag.lastIndex = lt
    const m = tag.exec(html)
    if (!m) return 'not a tag at: ' + html.slice(lt, lt + 80)
    const [, close, name, attrs, selfClose] = m
    if (/&(?!(amp|lt|gt|quot|nbsp|#39);)/.test(attrs)) return 'an ampersand that is not escaped in: ' + m[0].slice(0, 80)
    if (close) {
      if (stack.pop() !== name) return 'closed out of order: ' + name
    } else if (!selfClose && !VOID.has(name)) stack.push(name)
    else if (!VOID.has(name)) return 'self-closed: ' + name
    i = tag.lastIndex
  }
  return stack.length ? 'left open: ' + stack.join(' ') : ''
}

test('the reader of well-formed HTML catches what it must', () => {
  assert.equal(wellFormed('<p style="a:b">x &amp; y<br/></p>'), '')
  assert.match(wellFormed('<p>x'), /left open/)
  assert.match(wellFormed('<p><b>x</p></b>'), /out of order/)
  assert.match(wellFormed('<p>a <script>x</p>'), /out of order|left open/)
  assert.match(wellFormed('<p title=x>a</p>'), /not a tag/)
  assert.match(wellFormed('<p>a > b</p>'), /stray/)
  assert.match(wellFormed('<p>a & b</p>'), /ampersand/)
  assert.match(wellFormed('<a href="x"y">a</a>'), /not a tag/)
})

// What must hold for every email of the new design.
function checkDesign(name, { subject, html, text }, { primary = 1 } = {}) {
  assert.equal(wellFormed(html), '', name + ' is well-formed')
  assert.ok(html.startsWith('<html lang="en"><head>') && html.endsWith('</body></html>'), name + ' is one whole page')
  assert.equal(count(html, 'class="btn-primary"'), primary, name + ': exactly one primary button')
  assert.equal(count(html, `bgcolor="${LEAD_COLORS.brickDeep}"`), primary, name + ': only the primary button is filled')
  assert.ok(count(html, 'class="btn-quiet"') <= 1, name + ': at most one quiet button')
  for (const part of [html, text, subject]) {
    assert.ok(!part.includes('\u2014') && !part.includes('\u2013'), name + ': no em dash, no en dash')
    assert.ok(!part.includes('!'), name + ': no exclamation mark, markup included')
  }
  // No picture, no remote file, no script, no stylesheet, nothing that loads.
  assert.doesNotMatch(html, /<img|<picture|<svg|<video|<iframe|<object|<embed|<link|<script|<style|<form|<input|url\(|@import|background-image|\ssrc=/i, name)
  // The only links: ours (https) and one new email (mailto).
  for (const [, href] of html.matchAll(/href="([^"]*)"/g)) assert.match(href, /^(https:\/\/|mailto:)/, name + ' link ' + href)
  // The logo is the word, in the serif and the brand brick.
  assert.equal(count(html, `color:${LEAD_COLORS.brick}">cuna</td>`), 1, name + ': the wordmark')
  assert.ok(html.includes("font-family:Georgia,'Times New Roman',Times,serif;font-size:32px"), name)
  // One column, 560px at most, a table layout, a preheader, 16px body text.
  assert.ok(html.includes('width="560" style="width:100%;max-width:560px"'), name)
  assert.ok(html.includes('<div style="display:none;max-height:0;'), name + ': a preheader')
  assert.ok(html.includes('font-size:16px') || html.includes('font-size:17px'), name)
  for (const [, px] of html.matchAll(/font-size:(\d+)px/g)) assert.ok(+px === 1 || +px >= 12, name + ': no text under 12px')
  assert.ok(html.includes('<meta name="color-scheme" content="light"/>'), name)
  // Every cell that has a background names its text colour too, so a mail
  // app that flips colours flips both.
  for (const [cell] of html.matchAll(/<td [^>]*bgcolor="[^"]*"[^>]*>/g)) {
    assert.ok(/background:#[0-9A-F]{6}/.test(cell) && (/[;"]color:#[0-9A-F]{6}/.test(cell) || cell.includes('border-radius:10px')), name + ' cell: ' + cell.slice(0, 90))
  }
  // No dollar amount about Cuna, and Cuna is never a broker or an agent.
  assert.doesNotMatch(html + text, /\$\s?\d/, name + ': no dollar amount')
  assert.doesNotMatch(html + text, /Cuna is (a|an|your|the) (broker|agent)/i, name)
  assert.ok(subject.startsWith('New lead from Cuna: ') && !/[\r\n]/.test(subject), name + ' subject')
  assert.ok(html.includes(`<title>${subject.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')}</title>`), name)
  assert.ok(text.trim().length > 40 && !/<[a-z/]/i.test(text.replace(HOSTILE_TEXT, '').replace(/<script>.*?<\/script>|<[bix]>|<\/[bi]>|<b onmouseover="x\(\)">/g, '')), name + ': the text part is plain text')
}

// ---------------------------------------------------------------- a message on Cuna
const listing = { id: 'l1', address: '123 Main St #4B', bedrooms: 2, price: 3200, listing_type: 'rental' }
const msgArgs = {
  v2: true, to: 'poster', listing, senderName: 'Jane Roe', replyMode: 'thread',
  messages: [{ body: 'Hi, is this still available?\nI could come by on Saturday.', created_at: '2026-12-08T15:00:00Z' }],
  threadUrl: 'https://hellocuna.com/inbox/c1', inboxUrl: 'https://hellocuna.com/inbox', unsubscribe: 'https://hellocuna.com/api/messages?u=u1&t=sig',
}

test('a message to an agent on Cuna: subject, the order from the top, one button, See all your leads', () => {
  const mail = messaging.renderMessageEmail(msgArgs)
  checkDesign('message', mail)
  assert.equal(mail.subject, 'New lead from Cuna: 2 bed at 123 Main St #4B')
  assert.equal(messaging.messageSubject({ to: 'poster', listing, senderName: 'Jane Roe', v2: true }), mail.subject)
  assert.equal(messaging.messageSubject({ to: 'poster', listing: { address: '1 A St', bedrooms: 0 }, senderName: '', v2: true }), 'New lead from Cuna: Studio at 1 A St')
  assert.equal(messaging.messageSubject({ to: 'poster', listing: { address: '1 A St', bedrooms: null }, senderName: 'Jane', v2: true }), 'New lead from Cuna: 1 A St')
  assert.equal(mail.text, [
    'Jane is interested in 123 Main St #4B',
    '2 bed',
    '',
    'Hi, is this still available?',
    'I could come by on Saturday.',
    '',
    'Reply to Jane: https://hellocuna.com/inbox/c1',
    'Or just hit reply. Your answer goes straight to them.',
    '',
    'See all your leads: https://hellocuna.com/inbox',
    '',
    'Attachments are not passed on.',
    'You get this email because someone wrote to you on Cuna. Unsubscribe from message emails: https://hellocuna.com/api/messages?u=u1&t=sig',
    'Messages still reach you on Cuna, in your Inbox.',
    COMPANY_FOOTER,
  ].join('\n'))
  // The same order in the HTML.
  const at = ['Jane is interested in 123 Main St #4B</h1>', '>2 bed</p>', 'Hi, is this still available?<br/>I could come by on Saturday.',
    '>Reply to Jane</a>', HIT_REPLY_LINE, '>See all your leads</a>', 'Unsubscribe from message emails</a>'].map(p => mail.html.indexOf(p))
  assert.ok(at.every(i => i > 0), JSON.stringify(at))
  assert.deepEqual([...at].sort((a, b) => a - b), at)
  // The primary button opens the conversation; the quiet one the Inbox.
  assert.match(mail.html, /class="btn-primary"[^]*?<a href="https:\/\/hellocuna\.com\/inbox\/c1"[^>]*>Reply to Jane<\/a>/)
  assert.match(mail.html, /class="btn-quiet"[^]*?<a href="https:\/\/hellocuna\.com\/inbox"[^>]*>See all your leads<\/a>/)
  assert.ok(mail.html.includes('>Jane wrote: Hi, is this still available? I could come by on Saturday.</div>'), 'a real preheader')
  // No price and no email address of anybody.
  assert.doesNotMatch(mail.html + mail.text, /3,200|@(?!leads)/)

  // With a move-in date the renter shares.
  const shared = messaging.renderMessageEmail({ ...msgArgs, moveIn: '2027-02-01' })
  checkDesign('message shared', shared)
  assert.ok(shared.text.includes('\nLooking for: 2 bed, move-in Feb 1, 2027\n') && shared.html.includes('>Looking for: 2 bed, move-in Feb 1, 2027</p>'))
  // No bedrooms saved and nothing shared: the line is left out.
  const bare = messaging.renderMessageEmail({ ...msgArgs, listing: { address: '1 A St', bedrooms: null } })
  checkDesign('message bare', bare)
  assert.ok(bare.text.startsWith('Jane is interested in 1 A St\n\nHi, is this'))
  // inboxUrl left out: worked out from the conversation's link.
  assert.ok(messaging.renderMessageEmail({ ...msgArgs, inboxUrl: '' }).text.includes('See all your leads: https://hellocuna.com/inbox\n'))
})

test('a sale has a buyer, a nameless sender is "A renter", and a burst keeps each message with its time', () => {
  const sale = messaging.renderMessageEmail({ ...msgArgs, listing: { ...listing, listing_type: 'sale', price: 850000 }, senderName: '' })
  checkDesign('sale', sale)
  assert.ok(sale.text.startsWith('A buyer is interested in 123 Main St #4B\n'))
  assert.ok(sale.html.includes('>Reply</a>') && !sale.html.includes('Reply to '))
  assert.doesNotMatch(sale.html + sale.text, /renter|\/mo/)
  const rent = messaging.renderMessageEmail({ ...msgArgs, senderName: '' })
  assert.ok(rent.text.startsWith('A renter is interested in 123 Main St #4B\n'))
  const dr = messaging.renderMessageEmail({ ...msgArgs, senderName: 'Dr. Jane Roe' })
  assert.ok(dr.text.includes('Reply to Jane: '))

  const burst = messaging.renderMessageEmail({ ...msgArgs, messages: [...msgArgs.messages, { body: 'Also, are cats OK?', created_at: '2026-12-08T15:01:30Z' }] })
  checkDesign('burst', burst)
  assert.ok(burst.text.includes('10:00 AM\nHi, is this still available?\nI could come by on Saturday.\n\n10:01 AM\nAlso, are cats OK?\n'))
  assert.ok(burst.html.includes('>10:00 AM</span>') && burst.html.includes('>10:01 AM</span>Also, are cats OK?'))
  assert.equal(burst.subject, messaging.renderMessageEmail(msgArgs).subject, 'the same subject, so the emails thread')
})

test('"Or just hit reply" is printed only where a reply to the email really reaches the person', () => {
  for (const replyMode of ['thread', 'direct']) {
    const m = messaging.renderMessageEmail({ ...msgArgs, replyMode })
    assert.equal(count(m.html, HIT_REPLY_LINE), 1, replyMode)
    assert.equal(count(m.text, HIT_REPLY_LINE), 1, replyMode)
  }
  // No address a reply could go to: the line is dropped, the button stays
  // and opens the conversation on Cuna.
  const app = messaging.renderMessageEmail({ ...msgArgs, replyMode: 'app' })
  checkDesign('app', app)
  assert.doesNotMatch(app.html + app.text, /hit reply|reply to this email|straight to them/i)
  assert.match(app.html, /class="btn-primary"[^]*?<a href="https:\/\/hellocuna\.com\/inbox\/c1"[^>]*>Reply to Jane<\/a>/)
  // "Attachments are not passed on" belongs to replies that land on Cuna.
  assert.ok(!messaging.renderMessageEmail({ ...msgArgs, replyMode: 'direct' }).text.includes('Attachments'))
  for (const replyMode of [undefined, '', 'other']) {
    assert.doesNotMatch(messaging.renderMessageEmail({ ...msgArgs, replyMode }).text, /hit reply/, 'an unknown mode promises nothing')
  }
})

test('the email to the renter ("... replied about ...") is not changed by the flag', () => {
  const args = { ...msgArgs, to: 'renter', senderName: 'Pat Poster' }
  assert.deepEqual(messaging.renderMessageEmail(args), messaging.renderMessageEmail({ ...args, v2: false }))
  assert.equal(messaging.messageSubject({ to: 'renter', listing, senderName: 'Pat Poster', v2: true }), 'Pat Poster replied about 2 bed at 123 Main St #4B')
})

// ---------------------------------------------------------------- an agent on another site
const web = { url: 'https://streeteasy.com/building/1-example-street/3a?utm_source=x', site: 'StreetEasy', beds: '2 bed', area: 'Astoria' }
const outArgs = {
  v2: true, kind: 'rent', renterName: 'Sam Smith', listing: web, sourceSite: 'Example Realty', brokersUrl: 'https://hellocuna.com/for-brokers',
  messages: [{ body: 'Hi, is the 2 bed still available?', created_at: '2026-12-08T15:00:00Z' }],
  stopUrl: 'https://hellocuna.com/api/messages?stop=a1&t=sig',
  replyTo: 'o.0123456789abcdef0123456789abcdef.a.0123456789abcdef01234567@leads.hellocuna.com',
}
const CLAIM = 'https://hellocuna.com/claim#t=c1.abc.def'

test('an outside agent, first email with the claim link: word for word', () => {
  const mail = outside.renderOutsideLeadEmail({ ...outArgs, claimUrl: CLAIM })
  checkDesign('outside claim', mail)
  assert.equal(mail.subject, 'New lead from Cuna: 2 bed in Astoria')
  assert.equal(mail.text, [
    'Sam is interested in your 2 bed listing in Astoria',
    'Seen on StreetEasy.',
    'The listing on StreetEasy: https://streeteasy.com/building/1-example-street/3a',
    '',
    'Hi, is the 2 bed still available?',
    '',
    // No button in the text part, so no "Or" (the HTML has the button above the line).
    'Just hit reply. Your answer goes straight to them. It reaches Sam through Cuna, without attachments.',
    '',
    'This renter found you through Cuna. Post your listings free and get leads like this.',
    'Post your Cuna free: https://hellocuna.com/claim#t=c1.abc.def',
    '',
    'You got this because your email address is published on Example Realty for inquiries about this home, and Sam asked Cuna to pass their message on.',
    "Cuna, an AI home-finder for New York City, passed this on for Sam at no cost to either of you. Cuna is not Sam's agent or broker.",
    "Don't email me again: https://hellocuna.com/api/messages?stop=a1&t=sig",
    COMPANY_FOOTER,
  ].join('\n'))
  const at = ['Sam is interested in your 2 bed listing in Astoria</h1>', 'Seen on StreetEasy.', '>The listing on StreetEasy</a>', '">Hi, is the 2 bed still available?</td>',
    '>Reply to Sam</a>', HIT_REPLY_LINE, 'This renter found you through Cuna.', '>Post your Cuna free</a>', 'You got this because', 'agent or broker.',
    'Don&#39;t email me again</a>', COMPANY_FOOTER].map(p => mail.html.indexOf(p))
  assert.ok(at.every(i => i > 0), JSON.stringify(at))
  assert.deepEqual([...at].sort((a, b) => a - b), at)
  // The primary button is a new email to the agent's own signed relay
  // address, with the subject filled in. The quiet one is the claim link.
  assert.match(mail.html, /class="btn-primary"[^]*?<a href="mailto:o\.0123456789abcdef0123456789abcdef\.a\.0123456789abcdef01234567@leads\.hellocuna\.com\?subject=Re%3A%20New%20lead%20from%20Cuna%3A%202%20bed%20in%20Astoria"[^>]*>Reply to Sam<\/a>/)
  assert.match(mail.html, /class="btn-quiet"[^]*?<a href="https:\/\/hellocuna\.com\/claim#t=c1\.abc\.def"[^>]*>Post your Cuna free<\/a>/)
  assert.ok(mail.html.includes('<a href="https://hellocuna.com/api/messages?stop=a1&amp;t=sig"'), 'the one-click stop link is kept')
  // The tracking tag a search result carried is not printed.
  assert.ok(!mail.html.includes('utm_source') && !mail.text.includes('utm_source'))
  // The renter's own address is nowhere; the only address is the relay.
  assert.deepEqual([...new Set((mail.html + mail.text).match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi))], [outArgs.replyTo])
})

test('an outside agent: without a claim link the button opens /for-brokers, and renter or buyer is said correctly', () => {
  const noClaim = outside.renderOutsideLeadEmail(outArgs)
  checkDesign('outside no claim', noClaim)
  assert.match(noClaim.html, /class="btn-quiet"[^]*?<a href="https:\/\/hellocuna\.com\/for-brokers"[^>]*>Post your Cuna free<\/a>/)
  assert.ok(noClaim.text.includes('Post your Cuna free: https://hellocuna.com/for-brokers'))
  // A claim link that is not https is never printed.
  const bad = outside.renderOutsideLeadEmail({ ...outArgs, claimUrl: 'javascript:alert(1)' })
  assert.ok(!bad.html.includes('javascript:') && bad.text.includes('Post your Cuna free: https://hellocuna.com/for-brokers'))
  // Neither link: no block at all, and still one whole email.
  const none = outside.renderOutsideLeadEmail({ ...outArgs, brokersUrl: '' })
  checkDesign('outside no block', none)
  assert.doesNotMatch(none.html + none.text, /Post your|found you through Cuna/)

  const sale = outside.renderOutsideLeadEmail({ ...outArgs, kind: 'sale' })
  assert.ok(sale.text.includes('This buyer found you through Cuna. Post your listings free and get leads like this.'))
  assert.doesNotMatch(sale.html + sale.text, /renter/i)
  // A later email in the conversation: it is not saved whether the home is
  // for rent or for sale, so the person's name stands in.
  const later = outside.renderOutsideLeadEmail({ ...outArgs, kind: '' })
  assert.ok(later.text.includes('Sam found you through Cuna. Post your listings free and get leads like this.'))
  assert.doesNotMatch(later.text, /This renter|This buyer/)
  assert.equal(postFreeLine('This renter'), 'This renter found you through Cuna. Post your listings free and get leads like this.')
})

test('an outside agent: each kind of home, the why line, and the pieces that must stay', () => {
  const address = outside.renderOutsideLeadEmail({ ...outArgs, listing: { ...web, area: '350 W 42nd St Apt 12B' }, moveIn: '2027-02-01' })
  checkDesign('outside address', address)
  assert.equal(address.subject, 'New lead from Cuna: 2 bed at 350 W 42nd St Apt 12B')
  assert.ok(address.text.startsWith('Sam is interested in 350 W 42nd St Apt 12B\nLooking for: 2 bed, move-in Feb 1, 2027\nSeen on StreetEasy.\n'))
  const area = outside.renderOutsideLeadEmail({ ...outArgs, moveIn: '2027-02-01' })
  assert.ok(area.text.startsWith('Sam is interested in your 2 bed listing in Astoria\nLooking for: move-in Feb 1, 2027\n'), 'the bedrooms are not said twice')
  const typed = outside.renderOutsideLeadEmail({ ...outArgs, renterName: '', listing: { url: 'https://hellocuna.com/found/abc', site: 'another site', beds: '', area: '' } })
  checkDesign('outside typed', typed)
  assert.equal(typed.subject, 'New lead from Cuna: one of your listings')
  assert.ok(typed.text.startsWith('Someone is interested in one of your listings\n\nHi, is'))
  assert.ok(!typed.text.includes('Seen on') && !typed.html.includes('The listing on'), 'a typed-in home has no page to link to')
  assert.ok(typed.html.includes('>Reply</a>'))
  assert.ok(typed.text.includes('and someone asked Cuna to pass their message on.'))
  assert.ok(typed.text.includes('Cuna is not their agent or broker.'))
  assert.equal(outside.outsideSubject({ ...web, beds: '' }, 'Sam', { v2: true }), 'New lead from Cuna: your listing in Astoria')
  assert.equal(outside.outsideSubject(web, 'Sam Smith', { v2: true }), outside.outsideSubject(web, 'Other Person', { v2: true }), 'no name in the subject')

  assert.equal(whyLine({ sourceSite: 'Example Realty', first: 'Sam' }),
    'You got this because your email address is published on Example Realty for inquiries about this home, and Sam asked Cuna to pass their message on.')
  assert.equal(whyLine({ sourceSite: '', first: '' }),
    'You got this because your email address is published for inquiries about this home, and someone asked Cuna to pass their message on.')
  // No reply address: no button, and the line does not say "Or".
  const noButton = outside.renderOutsideLeadEmail({ ...outArgs, replyTo: '' })
  checkDesign('outside no button', noButton, { primary: 0 })
  assert.ok(noButton.text.includes(HIT_REPLY_ONLY_LINE + ' It reaches Sam') && !noButton.text.includes('Or just'))
  // A burst.
  const burst = outside.renderOutsideLeadEmail({ ...outArgs, messages: [...outArgs.messages, { body: 'And is there laundry?', created_at: '2026-12-08T15:01:30Z' }] })
  checkDesign('outside burst', burst)
  assert.ok(burst.text.includes('10:00 AM\nHi, is the 2 bed still available?\n\n10:01 AM\nAnd is there laundry?\n'))
})

// ---------------------------------------------------------------- tour request and question
const people = { poster: { name: 'Paula Poster', email: 'paula@brokerage.example' }, renter: { name: 'Rita Renter', email: 'rita@example.com' }, siteUrl: 'https://hellocuna.com' }
const tour = {
  id: 'i1', kind: 'tour', tour_type: 'video', preferred_times: ['Sat, Dec 19, 2:00 PM', 'Sun, Dec 20, 11:30 AM'], message: 'Is the roof open?',
  shared_phone: null, shared_move_in_date: null, shared_has_pets: null, shared_pet_details: null, shared_credit_score_range: null,
}

test('a tour request: the lead subject, the tour detail in the body, and only what the snapshot row shares', () => {
  const both = inquiry.renderInquiryEmails({ ...people, inquiry: tour, listing, v2: true })
  const mail = both.broker
  checkDesign('tour', mail)
  assert.equal(mail.subject, 'New lead from Cuna: 2 bed at 123 Main St #4B')
  assert.equal(mail.text, [
    'Rita is interested in 123 Main St #4B',
    '2 bed',
    'Rita asked for a tour.',
    '',
    'Is the roof open?',
    '',
    'Tour: By video chat',
    '',
    'Times that work for Rita:',
    'Sat, Dec 19, 2:00 PM',
    'Sun, Dec 20, 11:30 AM',
    '',
    'Reply to Rita: https://hellocuna.com/inbox?tab=requests',
    'Or just hit reply. Your answer goes straight to them.',
    '',
    'See all your leads: https://hellocuna.com/inbox',
    'See it on Cuna: https://hellocuna.com/listing/l1',
    '',
    'Sent by Cuna for Rita Renter.',
    COMPANY_FOOTER,
  ].join('\n'))
  assert.match(mail.html, /class="btn-primary"[^]*?<a href="https:\/\/hellocuna\.com\/inbox\?tab=requests"[^>]*>Reply to Rita<\/a>/)
  assert.match(mail.html, /class="btn-quiet"[^]*?<a href="https:\/\/hellocuna\.com\/inbox"[^>]*>See all your leads<\/a>/)
  assert.ok(mail.html.includes('<strong>Sat, Dec 19, 2:00 PM</strong><br/><strong>Sun, Dec 20, 11:30 AM</strong>'))
  // Nothing was shared, so nothing about the person beyond name and words.
  assert.doesNotMatch(mail.html + mail.text, /chose to share|Move-in|Pets|Credit|Phone|Application|rita@example\.com|3,200/)
  // The person's own copy is exactly what it was.
  assert.deepEqual(both.renter, inquiry.renderInquiryEmails({ ...people, inquiry: tour, listing }).renter)

  const full = inquiry.renderInquiryEmails({
    ...people, listing, v2: true,
    inquiry: { ...tour, tour_type: 'in_person', preferred_times: [], message: '', shared_phone: '+12125550142', shared_move_in_date: '2027-02-01', shared_has_pets: true, shared_pet_details: 'One calm cat', shared_credit_score_range: '700_749', shared_application: { any: 1 } },
  }).broker
  checkDesign('tour full', full)
  assert.ok(full.text.includes('Tour: In person\n\nRita did not pick a time. Reply with two or three that work for you.\n\nWhat Rita chose to share:\nMove-in: Feb 1, 2027\nPets: One calm cat\nCredit score: 700 to 749\nPhone: (212) 555-0142\n\nRita shared a rental application. Read it in your Inbox.\n'))
  assert.ok(full.html.includes('Move-in: Feb 1, 2027<br/>Pets: One calm cat<br/>Credit score: 700 to 749<br/>Phone: (212) 555-0142'))
  // The same details as the old design shows for the same row, no more.
  const old = inquiry.renderInquiryEmails({ ...people, listing, inquiry: { ...tour, shared_move_in_date: '2027-02-01' } }).broker
  assert.ok(old.text.includes('Move-in: Feb 1, 2027'))

  const sale = inquiry.renderInquiryEmails({ ...people, inquiry: tour, listing: { ...listing, listing_type: 'sale', price: 850000 }, renter: { name: '', email: 'r@example.com' }, v2: true }).broker
  checkDesign('tour sale', sale)
  assert.ok(sale.text.startsWith('A buyer is interested in 123 Main St #4B\n2 bed\nThe buyer asked for a tour.\n'))
  assert.ok(sale.text.includes('Sent by Cuna for a buyer.'))
  assert.doesNotMatch(sale.html + sale.text, /renter|\/mo/)
})

test('a question: the same subject and layout, and none of the shared details whatever the row holds', () => {
  const row = { ...tour, kind: 'question', tour_type: null, preferred_times: ['Sat'], message: 'Is the laundry in the building?\nAnd a bike room?', shared_phone: '+12125550142', shared_move_in_date: '2027-02-01', shared_has_pets: true, shared_application: { any: 1 } }
  const mail = inquiry.renderInquiryEmails({ ...people, inquiry: row, listing, v2: true }).broker
  checkDesign('question', mail)
  assert.equal(mail.subject, 'New lead from Cuna: 2 bed at 123 Main St #4B')
  assert.equal(mail.text, [
    'Rita is interested in 123 Main St #4B',
    '2 bed',
    'Rita asked a question.',
    '',
    'Is the laundry in the building?',
    'And a bike room?',
    '',
    'Reply to Rita: https://hellocuna.com/inbox?tab=requests',
    'Or just hit reply. Your answer goes straight to them.',
    '',
    'See all your leads: https://hellocuna.com/inbox',
    'See it on Cuna: https://hellocuna.com/listing/l1',
    '',
    'Sent by Cuna for Rita Renter.',
    COMPANY_FOOTER,
  ].join('\n'))
  assert.doesNotMatch(mail.html + mail.text, /Tour|Times that|Sat\b|chose to share|Move-in|Pets|Phone|555|pplication/)
})

// ---------------------------------------------------------------- nothing a person typed becomes HTML
test('a hostile name, message, address and labels are escaped in every email of the new design', () => {
  const mails = {
    message: messaging.renderMessageEmail({ ...msgArgs, listing: { ...listing, address: HOSTILE_NAME }, senderName: HOSTILE_NAME, messages: [{ body: HOSTILE_TEXT, created_at: '2026-12-08T15:00:00Z' }], moveIn: '<b>2027</b>' }),
    outside: outside.renderOutsideLeadEmail({ ...outArgs, renterName: HOSTILE_NAME, claimUrl: CLAIM, sourceSite: '<b>Site</b> "x"', listing: { ...web, site: '<b>Site</b>', beds: '<i>2 bed</i>', area: '"Astoria" <x>' }, messages: [{ body: HOSTILE_TEXT, created_at: '2026-12-08T15:00:00Z' }] }),
    tour: inquiry.renderInquiryEmails({ ...people, renter: { name: HOSTILE_NAME, email: 'r@example.com' }, listing: { ...listing, address: HOSTILE_NAME }, v2: true, inquiry: { ...tour, message: HOSTILE_TEXT, preferred_times: ['<b>Sat</b> "2 PM"'], shared_has_pets: true, shared_pet_details: '<i>cat</i>', shared_move_in_date: '<u>soon</u>', shared_credit_score_range: '<s>700</s>', shared_phone: '<tt>212</tt>' } }).broker,
    question: inquiry.renderInquiryEmails({ ...people, renter: { name: HOSTILE_NAME, email: 'r@example.com' }, listing: { ...listing, address: HOSTILE_NAME }, v2: true, inquiry: { ...tour, kind: 'question', message: HOSTILE_TEXT } }).broker,
  }
  // Every tag our own code writes. Anything else in the HTML is a leak.
  const OURS = new Set(['html', 'head', 'meta', 'title', 'body', 'div', 'table', 'tr', 'td', 'h1', 'p', 'span', 'a', 'br', 'strong'])
  for (const [name, mail] of Object.entries(mails)) {
    assert.equal(wellFormed(mail.html), '', name)
    for (const [, tagName] of mail.html.matchAll(/<\/?([a-zA-Z][a-zA-Z0-9]*)/g)) assert.ok(OURS.has(tagName), `${name}: <${tagName}> reached the HTML`)
    assert.doesNotMatch(mail.html, /<script|<img|<b[ >]|alert\('x'\)|alert\("x"\)|="[^"]*onerror=/, name)
    assert.ok(mail.html.includes('&lt;script&gt;alert(&#39;x&#39;)&lt;/script&gt;'), name + ': the message is shown as text')
    assert.ok(mail.html.includes('Hi &quot;there&quot; '), name + ': quotes are escaped')
    assert.ok(mail.html.includes('&amp; more<br/>Thanks'), name + ': the ampersand is escaped and the line break kept')
    // No attribute value can be closed by what a person typed.
    for (const [, value] of mail.html.matchAll(/="([^"]*)"/g)) assert.ok(!/[<>]/.test(value), name + ' attribute: ' + value.slice(0, 60))
    assert.ok(!/[\r\n<>]/.test(mail.subject.replace(/<script>|<\/script>|<i>|<\/i>|<x>/g, '')) && !/[\r\n]/.test(mail.subject), name + ': the subject is one line')
    assert.ok(mail.html.includes('<title>New lead from Cuna: ') && !/<title>[^<]*<(?!\/title>)/.test(mail.html), name + ': the title is escaped')
  }
  assert.ok(mails.outside.html.includes('&lt;b&gt;Site&lt;/b&gt;') && mails.outside.html.includes('&quot;Astoria&quot; &lt;x&gt;'))
  assert.ok(mails.tour.html.includes('&lt;b&gt;Sat&lt;/b&gt; &quot;2 PM&quot;') && mails.tour.html.includes('&lt;i&gt;cat&lt;/i&gt;'))
  assert.ok(!mails.message.html.includes('2027</b>') && !mails.message.text.includes('<b>2027'), 'a move-in date that is not a date is left out')
  // A link handed in is escaped inside its attribute and cannot leave it.
  const evil = messaging.renderMessageEmail({ ...msgArgs, threadUrl: 'https://x/inbox/1"><script>1</script>', unsubscribe: 'https://x/u?a=1&b="2"' })
  assert.equal(wellFormed(evil.html), '')
  assert.ok(!evil.html.includes('<script>') && evil.html.includes('https://x/u?a=1&amp;b=&quot;2&quot;'))
})

// ---------------------------------------------------------------- the pieces
test('the shell and its pieces: the brand colours of tokens.css, one filled button, escaped by themselves', () => {
  const css = src('src/styles/tokens.css')
  for (const [name, token] of [['paper', '--paper'], ['line', '--line'], ['brick', '--brick'], ['brickDeep', '--brick-deep'], ['ink', '--charcoal'], ['muted', '--text-muted'], ['brickText', '--color-primary-text'], ['white', '--white']]) {
    assert.ok(new RegExp(`${token}:\\s*${LEAD_COLORS[name]};`, 'i').test(css), `${name} is ${token} of tokens.css`)
  }
  assert.equal(leadSubject('2 bed\nat 1 A St'), 'New lead from Cuna: 2 bed at 1 A St')
  assert.ok(leadSubject('x'.repeat(500)).length <= 200)
  assert.ok(leadButton('https://x/?a=1&b=2', 'Reply to <b>').includes('href="https://x/?a=1&amp;b=2"') && leadButton('https://x', 'Reply to <b>').includes('>Reply to &lt;b&gt;</a>'))
  assert.ok(leadButtonQuiet('https://x', 'Go').includes(`bgcolor="${LEAD_COLORS.white}"`) && !leadButtonQuiet('https://x', 'Go').includes(LEAD_COLORS.brickDeep + ';border-radius:10px;padding:14px'))
  assert.equal(leadMessage([]), '')
  assert.equal(leadMessage([{ body: '   ' }]), '')
  assert.ok(leadMessage([{ body: 'a\r\nb\nc' }]).includes('>a<br/>b<br/>c</td>'))
  assert.equal(preheaderOf('Jane', [{ body: 'Hi\nthere' }]), 'Jane wrote: Hi there')
  assert.equal(preheaderOf('', [{ body: '' }], 'Fallback'), 'Fallback')
  assert.ok(preheaderOf('Jane', [{ body: 'x'.repeat(500) }]).length <= 140)
  const shell = leadShell({ title: 'T <1>', preheader: 'P & Q', body: '<p style="margin:0">x</p>', foot: ['a', '', null, 'b'] })
  assert.equal(wellFormed(shell), '')
  assert.ok(shell.includes('<title>T &lt;1&gt;</title>') && shell.includes('>P &amp; Q</div>'))
  assert.equal(count(shell, 'font-size:13px;line-height:1.65;color:#6F625C">'), 3, 'the foot cell and two foot lines; an empty line is left out')
  assert.ok(!shell.includes('!'), 'no doctype line and no conditional comment')
  // The file has no network and no database of its own.
  const code = src('api/_lead-email.js')
  for (const banned of ['createClient', 'fetch(', '.from(', '.rpc(', 'process.env.']) assert.ok(!code.includes(banned), banned)
})

// ---------------------------------------------------------------- the preview script
test('scripts/preview-lead-email.mjs: the six emails and the hostile ones, each a sound page, in a folder that ignores itself', () => {
  const list = buildPreviews()
  assert.deepEqual(list.map(p => p.file), [
    'cuna-poster-rental', 'cuna-poster-sale', 'outside-agent-with-claim', 'outside-agent-without-claim', 'tour-request', 'question',
    'hostile-cuna-poster', 'hostile-outside-agent', 'hostile-tour-request',
  ])
  for (const p of list) {
    checkDesign(p.file, p)
    assert.equal(count(p.html, 'class="btn-primary"'), 1, p.file)
    assert.doesNotMatch(p.html, /<img|<script|<b[ >]/, p.file)
  }
  const by = Object.fromEntries(list.map(p => [p.file, p]))
  assert.ok(by['cuna-poster-sale'].text.startsWith('Jane is interested in 9 Park Pl #2\n3 bed\n'))
  assert.ok(by['outside-agent-with-claim'].html.includes('href="https://hellocuna.com/claim#t=sample"'))
  assert.ok(by['outside-agent-without-claim'].html.includes('href="https://hellocuna.com/for-brokers"') && by['outside-agent-without-claim'].text.includes('This buyer found you'))
  for (const p of list.filter(x => x.file.startsWith('hostile'))) assert.ok(p.html.includes('&lt;script&gt;'), p.file)

  const dir = mkdtempSync(join(tmpdir(), 'cuna-preview-'))
  const out = writePreviews(dir)
  assert.equal(out.files.length, 9)
  assert.equal(readFileSync(join(dir, '.gitignore'), 'utf8'), '*\n', 'the folder ignores itself')
  assert.ok(readFileSync(join(dir, 'README.txt'), 'utf8').includes('.gitignore'))
  for (const f of out.files) {
    assert.equal(readFileSync(join(dir, f + '.html'), 'utf8'), by[f].html)
    assert.ok(existsSync(join(dir, f + '.txt')))
  }
  // The project's own .gitignore was not edited for it.
  assert.ok(!src('.gitignore').includes('preview-emails'))
})

// ---------------------------------------------------------------- where the flag is read
test('the flag is read by the three senders and handed in; a renderer never reads the environment', () => {
  for (const f of ['api/_messaging.js', 'api/_outside.js']) assert.ok(!src(f).includes('leadEmailV2On'), f + ' takes v2 as an argument')
  assert.ok(src('api/_messaging-store.js').includes("const v2 = leadEmailV2On(env) && toSide === 'poster'"))
  assert.ok(src('api/_outside-store.js').includes('if (!leadEmailV2On(env)) return {}'))
  assert.ok(src('api/_inquiry.js').includes('v2: leadEmailV2On(env),'))
  // No new route file for any of this.
  assert.ok(readdirSync(new URL('../api/', import.meta.url)).includes('_lead-email.js'))
})
