// Sign-up confirmation: the confirm page's states and the two account
// emails. Pure functions only; no browser, no network.  Run: npm run test:auth
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  RESEND_NEUTRAL, afterConfirmPath, confirmErrorKind, confirmView, looksLikeEmail, parseConfirmLink,
  resendOutcome, resendWaitSeconds,
} from '../src/lib/confirmFlow.js'
import { EMAILS, FOOTER_LINES, renderHtml, renderText } from '../emails/build.mjs'

const HASH = '3f9c1e5b7a2d4c6e8f0a1b3c5d7e9f1a3b5c7d9e1f3a5b7c9d1e3f5a'
const good = `?token_hash=${HASH}&type=email&email=rae%40example.com`

test('a complete link is read: token, type, address and return-to', () => {
  const link = parseConfirmLink(good + '&next=%2Flisting%2Fabc')
  assert.deepEqual(link, { ok: true, tokenHash: HASH, type: 'email', email: 'rae@example.com', next: '/listing/abc' })
  assert.equal(parseConfirmLink(`?token_hash=pkce_${HASH}&type=signup`).ok, true)
  // An address with a plus sign, as mail apps encode it.
  assert.equal(parseConfirmLink(`?token_hash=${HASH}&type=email&email=joseph%2Btest%40example.com`).email, 'joseph+test@example.com')
})

test('a missing or malformed link is refused, and never carries a token on', () => {
  for (const q of ['', '?', '?type=email', `?token_hash=${HASH}`, `?token_hash=short&type=email`, `?token_hash=${HASH}&type=recovery`,
    `?token_hash=${HASH}%3Cscript%3E&type=email`, `?token_hash=${'a'.repeat(300)}&type=email`]) {
    const link = parseConfirmLink(q)
    assert.equal(link.ok, false, q)
    assert.equal(link.tokenHash, '')
  }
  assert.equal(parseConfirmLink(null).ok, false)
  // A bad address or return-to is dropped without spoiling a good token.
  const odd = parseConfirmLink(`?token_hash=${HASH}&type=email&email=%3Cb%3Ex&next=https%3A%2F%2Fevil.example`)
  assert.deepEqual([odd.ok, odd.email, odd.next], [true, '', ''])
  assert.equal(parseConfirmLink(good + '&next=%2F%2Fevil.example').next, '')
  assert.equal(parseConfirmLink(good + '&next=%3Cno%20value%3E').next, '')
  assert.equal(looksLikeEmail('a@b.co'), true)
  assert.equal(looksLikeEmail('a b@c.co'), false)
})

test('the page shows the right screen for each state', () => {
  const link = parseConfirmLink(good)
  const bad = parseConfirmLink('?type=email')
  const view = (o) => confirmView({ link, signedIn: false, authLoading: false, phase: 'idle', ...o })
  // Opening the link only asks: nothing is verified until the button is pressed.
  assert.equal(view({}), 'ask')
  assert.equal(view({ phase: 'working' }), 'working')
  assert.equal(view({ phase: 'done' }), 'done')
  // Success stays on screen for its moment even though the person is now signed in.
  assert.equal(view({ phase: 'done', signedIn: true }), 'done')
  assert.equal(view({ phase: 'expired' }), 'expired')
  assert.equal(view({ phase: 'failed' }), 'failed')
  assert.equal(view({ link: bad }), 'bad_link')
  assert.equal(view({ link: null }), 'bad_link')
  // Already confirmed and signed in: straight on, whatever the link looks like.
  assert.equal(view({ signedIn: true }), 'go')
  assert.equal(view({ signedIn: true, link: bad }), 'go')
  assert.equal(view({ authLoading: true }), 'loading')
  assert.equal(view({ authLoading: true, link: bad }), 'loading')
})

test('a used or expired link is told apart from a connection problem', () => {
  assert.equal(confirmErrorKind({ code: 'otp_expired', message: 'Email link is invalid or has expired', status: 403 }), 'expired')
  assert.equal(confirmErrorKind({ message: 'Token has expired or is invalid' }), 'expired')
  assert.equal(confirmErrorKind({ message: 'Failed to fetch' }), 'network')
  assert.equal(confirmErrorKind({ name: 'AuthRetryableFetchError', message: '' }), 'network')
  assert.equal(confirmErrorKind({ status: 500, message: 'Internal error' }), 'other')
  assert.equal(confirmErrorKind(null), 'other')
})

test('after confirming: the link\'s destination, then this browser\'s, then home', () => {
  assert.equal(afterConfirmPath('/listing/abc', '/feed'), '/listing/abc')
  assert.equal(afterConfirmPath('', '/listing/xyz'), '/listing/xyz')
  assert.equal(afterConfirmPath('', ''), '/') // home sends renters to the chat and posters to the dashboard
  assert.equal(afterConfirmPath('https://evil.example', '//evil.example'), '/')
  assert.equal(afterConfirmPath('/auth/confirm?x=1', null), '/') // never loops back to itself
})

test('"send me a new link" waits a minute and never says whether an address has an account', () => {
  const now = 1_000_000
  assert.equal(resendWaitSeconds(0, now), 0)
  assert.equal(resendWaitSeconds(now, now), 60)
  assert.equal(resendWaitSeconds(now - 59_500, now), 1)
  assert.equal(resendWaitSeconds(now - 60_000, now), 0)
  assert.equal(resendWaitSeconds('nonsense', now), 0)
  // Sent, unknown address, already confirmed, asked too often: one and the same answer.
  const answers = [null, { status: 429, code: 'over_email_send_rate_limit', message: 'For security purposes, you can only request this after 42 seconds.' },
    { status: 400, message: 'User not found' }, { status: 422, message: 'Email already confirmed' }].map(resendOutcome)
  for (const a of answers) assert.deepEqual(a, { sent: true, message: RESEND_NEUTRAL })
  assert.ok(!/no account|not found|already|exists/i.test(RESEND_NEUTRAL.replace('has an account waiting', '')))
  assert.equal(resendOutcome({ message: 'Failed to fetch' }).sent, false)
})

test('the confirmation email: subject, wording, our own link, footer, plain text', () => {
  const e = EMAILS['confirm-signup']
  assert.equal(e.subject, 'Confirm your email for Cuna')
  const html = renderHtml(e); const text = renderText(e)
  for (const part of [html, text]) {
    assert.ok(part.includes('Confirm your email'))
    assert.ok(part.includes("Welcome to Cuna. One tap and you're in."))
    assert.ok(part.includes('Confirm my email'))
    assert.ok(part.includes("If you didn't create a Cuna account, you can ignore this email."))
    for (const line of FOOTER_LINES) assert.ok(part.includes(line))
    assert.ok(part.includes('https://hellocuna.com/auth/confirm?token_hash={{ .TokenHash }}'))
    assert.ok(part.includes('{{ .Email }}'))
    // Supabase's own link would verify on open; it must not be in this email.
    assert.ok(!part.includes('.ConfirmationURL'))
  }
  assert.ok(html.includes('type=email'))
  assert.equal((html.match(/href="https:\/\/hellocuna\.com\/auth\/confirm/g) || []).length, 3) // button, Outlook button, fallback link
  assert.ok(/#C4714A/i.test(html) && /#F5F0E8/i.test(html))
  assert.ok(html.includes('Cormorant Garamond') && html.includes('Georgia') && html.includes('DM Sans') && html.includes('Arial'))
  assert.ok(html.includes('prefers-color-scheme: dark') && html.includes('max-width: 620px') && html.includes('v:roundrect'))
  assert.ok(!/<script|<img|<form/i.test(html))
  // What the template renders to parses back into a link the page accepts.
  const rendered = e.url.replace('{{ .TokenHash }}', HASH).replace('{{ .Email }}', 'rae%40example.com').replace(/\{\{ if .*?\{\{ end \}\}/, '')
  assert.deepEqual(parseConfirmLink(new URL(rendered).search), { ok: true, tokenHash: HASH, type: 'email', email: 'rae@example.com', next: '' })
})

test('the password reset email matches and keeps Supabase\'s own link', () => {
  const e = EMAILS['reset-password']
  const html = renderHtml(e); const text = renderText(e)
  for (const part of [html, text]) {
    assert.ok(part.includes('Reset your password'))
    assert.ok(part.includes('{{ .ConfirmationURL }}'))
    for (const line of FOOTER_LINES) assert.ok(part.includes(line))
  }
  assert.deepEqual(FOOTER_LINES, ['Cuna LLC, 433 Broadway, New York, NY 10013', 'support@hellocuna.com'])
  // Same shell as the confirmation email.
  const shell = (h) => h.slice(h.indexOf('<style>'), h.indexOf('</style>'))
  assert.equal(shell(html), shell(renderHtml(EMAILS['confirm-signup'])))
})

test('the committed template files are what the builder produces', () => {
  for (const [name, e] of Object.entries(EMAILS)) {
    const dir = new URL('../emails/templates/', import.meta.url)
    assert.equal(readFileSync(new URL(`${name}.html`, dir), 'utf8'), renderHtml(e))
    assert.equal(readFileSync(new URL(`${name}.txt`, dir), 'utf8'), renderText(e))
    assert.equal(readFileSync(new URL(`${name}.subject.txt`, dir), 'utf8').trim(), e.subject)
  }
})
