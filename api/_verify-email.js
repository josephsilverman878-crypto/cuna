// Agent verification: the four emails, and the mailer that sends them.
//
//   1. the code, to the work address the agent typed
//   2. "You are verified on Cuna", to the agent
//   3. "About your Cuna verification" (refused), to the agent
//   4. "someone is waiting for review", to the admin
//
// Every value goes through esc(). Outside Production mail goes only to
// INQUIRY_TEST_RECIPIENT (recipientFor in _links.js). Nothing here logs an
// address or a code. A leading underscore keeps Vercel from exposing this
// file as a route.

import { COMPANY_FOOTER, baseUrl, esc, recipientFor } from './_links.js'
import { licenseTypeLabel } from '../src/lib/verifyRules.js'
import { timedFetch } from './_outbound.js'
import { budgetedSend, makeBudget } from './_email-budget.js'

const FROM = 'Cuna <team@hellocuna.com>'

function shell(inner, why) {
  return `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#2C2420">${inner}
    <div style="border-top:1px solid #E0D4C4;margin-top:22px;padding-top:14px;color:#9B8E88;font-size:12px;line-height:1.6">
      <p style="margin:0">${esc(COMPANY_FOOTER)}</p>
      <p style="margin:4px 0 0">${esc(why)}</p>
    </div></div>`
}
const p = (text, style = '') => `<p style="margin:0 0 12px;${style}">${esc(text)}</p>`
const h = (text) => `<h2 style="color:#C4714A;margin:0 0 12px">${esc(text)}</h2>`
const button = (href, label) => `<p style="margin:0 0 12px"><a href="${esc(href)}" style="display:inline-block;padding:12px 22px;border-radius:10px;text-decoration:none;font-weight:bold;background:#C4714A;color:#ffffff">${esc(label)}</a></p>`

export function renderCode({ code, licenseTail, minutes = 10 }) {
  const subject = 'Your Cuna confirmation code'
  const why = 'You get this email because someone typed this address on Cuna.'
  const lines = [
    `Your Cuna code is ${code}. It works for ${minutes} minutes.`,
    `Someone asked Cuna to confirm New York real estate license ending ${licenseTail} with this address. If that was not you, ignore this email. Nothing happens without the code.`,
  ]
  const html = shell(
    h('Your Cuna code') +
    `<p style="margin:0 0 12px;font-size:28px;font-weight:bold;letter-spacing:4px">${esc(code)}</p>` +
    p(`It works for ${minutes} minutes.`) + p(lines[1], 'color:#6B5E57;font-size:14px'), why)
  return { subject, html, text: [...lines, '', COMPANY_FOOTER].join('\n') }
}

export function renderVerified(env = process.env) {
  const subject = 'You are verified on Cuna'
  const url = baseUrl(env) + '/post-listing'
  const why = 'You get this email because you asked to be verified on Cuna.'
  const html = shell(h('You are verified on Cuna') + p('You can publish now.') + button(url, 'Post your Cuna'), why)
  return { subject, html, text: ['You are verified on Cuna. You can publish now.', '', 'Post your Cuna: ' + url, '', COMPANY_FOOTER].join('\n') }
}

export function renderRefused({ reason }) {
  const subject = 'About your Cuna verification'
  const why = 'You get this email because you asked to be verified on Cuna.'
  const lines = [
    `We could not verify your Cuna account because ${reason || 'we could not confirm the details'}.`,
    'If this is wrong, reply to this email and a person will look again.',
  ]
  const html = shell(h('About your Cuna verification') + lines.map(l => p(l)).join(''), why)
  return { subject, html, text: [...lines, '', COMPANY_FOOTER].join('\n') }
}

// "December 15", New York time. '' for a time that cannot be read.
function nyDay(at) {
  const d = new Date(at || '')
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'America/New_York' })
}

// One line about everyone in the queue, so a notice that was lost on an
// earlier day is made up for by the next one. '' when this account is the
// only one waiting, or the count is not known.
export function waitingLine(waiting, oldest) {
  const n = Math.floor(Number(waiting))
  if (!Number.isFinite(n) || n < 2) return ''
  const since = nyDay(oldest)
  return `${n} accounts are waiting for review in all.` + (since ? ` The longest has waited since ${since}.` : '')
}

// To the admin. Public State fields and the account name only: no email
// address of the person waiting. waiting and oldest (optional): how many
// accounts are in the queue and when the first of them asked.
export function renderReview({ name, owner, holderName, licenseType, businessName, nameMatch, waiting, oldest }, env = process.env) {
  const queue = waitingLine(waiting, oldest)
  const subject = queue ? `Cuna: ${Math.floor(Number(waiting))} accounts are waiting for review` : 'Cuna: someone is waiting for review'
  const url = baseUrl(env) + '/admin'
  const lines = owner && !holderName
    ? [`Account name: ${name || '(none)'}`, 'Owner or property manager (no license).']
    : [
        `Account name: ${name || '(none)'}`,
        `New York State lists: ${holderName || '(no license on file)'}`,
        `Type: ${licenseType ? licenseTypeLabel(licenseType) : '(unknown)'}`,
        `Brokerage: ${businessName || '(none)'}`,
        nameMatch === true ? 'The name matches.' : 'The name does NOT match.',
      ]
  const promise = 'This person was told: we usually answer within 1 business day.'
  const html = shell(h('Someone is waiting for review') + lines.map(l => p(l, 'margin-bottom:6px')).join('') +
    p(promise, 'margin-top:12px') + (queue ? p(queue, 'font-weight:bold') : '') + button(url, 'Open the review queue'),
    'Sent to the Cuna admin address when an account asks for a person to check it.')
  return { subject, html, text: [...lines, '', promise, ...(queue ? [queue] : []), '', 'Review: ' + url, '', COMPANY_FOOTER].join('\n') }
}

// send({ to, subject, html, text, idempotencyKey }) -> { ok, skipped? }.
// Never throws. No test inbox outside Production means nothing is sent.
// The call has a time limit (api/_outbound.js); out of time is "no answer".
//
// The daily email budget (api/_email-budget.js; null and without effect
// unless EMAIL_BUDGET_ENABLED is true). `email` says what kind of email this
// is. The code is { kind: 'verify_code' }: it works for ten minutes, so it
// is NEVER held for tomorrow. It is sent, or the answer is
// { ok: false, skipped: 'budget' } and the person is told it could not be
// sent. The other three are counted and always sent.
// `budget` (4th argument) is for the tests.
export function makeMailer(env = process.env, fetchImpl, timeoutMs, budget) {
  const b = budget !== undefined ? budget : makeBudget(env)
  return async ({ to, subject, html, text, idempotencyKey, email }) => {
    const recipient = recipientFor(to, env)
    if (!recipient) return { ok: false, skipped: 'no_recipient' }
    if (!env.RESEND_API_KEY) return { ok: false, skipped: 'no_key' }
    const out = await budgetedSend(b, email?.kind === 'verify_code' ? email : { kind: 'note', ref: email?.ref }, () => sendNow({ recipient, subject, html, text, idempotencyKey }))
    if (out?.full || out?.held) {
      // Counts only: no address, no code.
      console.error('Verify email not sent: the daily email budget is full')
      return { ok: false, skipped: 'budget' }
    }
    // The provider's id was for the budget's record only.
    return { ok: !!out?.ok }
  }

  async function sendNow({ recipient, subject, html, text, idempotencyKey }) {
    try {
      const resp = await timedFetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + env.RESEND_API_KEY,
          'Content-Type': 'application/json',
          ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
        },
        body: JSON.stringify({ from: FROM, to: [recipient], subject, html, text }),
      }, { fetchImpl, timeoutMs, label: 'Resend' })
      if (!resp.ok) console.error('Verify email failed:', resp.status)
      // With the budget on, the provider's id is read so the email can be
      // counted as delivered. Off, the answer is what it always was.
      if (b && resp.ok) {
        const body = await Promise.resolve().then(() => resp.json()).catch(() => ({}))
        return { ok: true, id: body?.id || null }
      }
      return { ok: !!resp.ok }
    } catch {
      console.error('Verify email failed: no answer')
      // Not a "no": it may have gone out, so its place in the day stays taken.
      return b ? { ok: false, noAnswer: true } : { ok: false }
    }
  }
}
