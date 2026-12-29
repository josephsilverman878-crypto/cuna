// The lead email, second design: the shared shell and pieces every lead
// email is built from once LEAD_EMAIL_V2 is on. Pure: no network and no
// database in this file (tests/lead-email.test.mjs).
// A leading underscore keeps Vercel from exposing this file as a route.
//
// Flags (server, both off unless set to 'true'):
//   LEAD_EMAIL_V2     the new subject, layout and wording for the emails an
//                     agent gets: a message on Cuna (api/_messaging.js), a
//                     message to an agent on another site (api/_outside.js),
//                     a tour request and a question (api/_inquiry.js). Unset,
//                     every email is byte for byte what it was before this
//                     file existed (tests/fixtures/lead-email-v1.json).
//   LEAD_EMAIL_SHARE  only with LEAD_EMAIL_V2: a message email may also say
//                     the renter's move-in date, and only when their own
//                     "Share my move-in date" switch is on. Unset, nothing is
//                     read from renter_profiles. A BUDGET IS NEVER SHARED:
//                     there is no switch for it, so there is no line for it.
//
// The rules of the design:
//   - No picture at all: no <img>, no remote file, no tracking pixel. The
//     logo is the word "cuna" set in a serif, in the brand brick.
//   - One column, 560px at most, a table layout (Gmail and Outlook), 16px
//     body text, and a colour AND a background named on every cell, so a
//     mail app that flips colours for dark mode flips both together.
//   - ONE filled button (class "btn-primary"). A second action is an outline
//     (class "btn-quiet").
//   - Every value passes through esc(). A person's line breaks become <br/>
//     after the escape.
//   - No exclamation mark anywhere in the HTML, markup included: that is why
//     there is no doctype line and no conditional comment.

import { esc } from './_links.js'

export function leadEmailV2On(env = process.env) {
  return env.LEAD_EMAIL_V2 === 'true'
}
// The SUBJECT of a conversation's emails is a separate question from the
// design, because mail apps split a thread when its subject changes. So a
// conversation keeps the subject it started with, whatever LEAD_EMAIL_V2
// says on the day a later email goes out:
//   LEAD_EMAIL_V2_SINCE  the moment the new subject starts, written as a
//                        date and time ("2026-12-30T15:00:00Z"). A
//                        conversation that began at or after it has the new
//                        subject ("New lead from Cuna: ...") in every email;
//                        one that began before it keeps the old subject in
//                        every email. Unset, or not a date: every
//                        conversation keeps the old subject, in both
//                        designs. Set it once, with the flag, and leave it
//                        where it is when the flag is switched off again.
// Only the start of the conversation and this one value decide, so two
// emails of one conversation can never disagree. A tour request and a
// question are one email each, with no thread: they follow LEAD_EMAIL_V2.
export function leadSubjectSince(env = process.env) {
  const raw = String(env.LEAD_EMAIL_V2_SINCE || '').trim()
  if (!/^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/.test(raw)) return null
  const at = Date.parse(raw)
  return Number.isFinite(at) ? at : null
}
// startedAt: when the conversation began (ms or ISO). Not known -> false.
export function leadSubjectV2(env = process.env, startedAt = null) {
  const since = leadSubjectSince(env)
  if (since === null || startedAt === null || startedAt === undefined || startedAt === '') return false
  const at = typeof startedAt === 'number' ? startedAt : Date.parse(startedAt)
  return Number.isFinite(at) && at >= since
}
export function leadEmailShareOn(env = process.env) {
  return leadEmailV2On(env) && env.LEAD_EMAIL_SHARE === 'true'
}

// The brand colours, as in src/styles/tokens.css (an email cannot read a
// CSS variable, so the values are repeated here and a test compares them).
export const LEAD_COLORS = {
  paper: '#FAF8F5', white: '#FFFFFF', line: '#E7E1DA', ink: '#2C2420', muted: '#6F625C',
  brick: '#B5532F', brickDeep: '#9F4527', brickText: '#8A3B20',
}
const C = LEAD_COLORS
// The reader's own system font (San Francisco, Segoe UI, Roboto): the one
// their eyes are used to, drawn sharply on their screen. Arial is the fallback.
const SANS = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif"
const SERIF = "font-family:Georgia,'Times New Roman',Times,serif"

export const LEAD_SUBJECT_PREFIX = 'New lead from Cuna: '
export const HIT_REPLY_LINE = 'Or just hit reply. Your answer goes straight to them.'
export const HIT_REPLY_ONLY_LINE = 'Just hit reply. Your answer goes straight to them.'
export const ALL_LEADS_BUTTON = 'See all your leads'
export const POST_FREE_BUTTON = 'Post your Cuna free'
export const NO_ATTACHMENTS_LINE = 'Attachments are not passed on.'
// `who`: "This renter", "This buyer", or a first name when Cuna does not
// know whether the home is for rent or for sale.
export const postFreeLine = (who) => `${who} found you through Cuna. Post your listings free and get leads like this.`
// Why an agent who never signed up got this email, in plain words.
export const whyLine = ({ sourceSite, first }) => 'You got this because your email address is published'
  + (sourceSite ? ` on ${sourceSite}` : '') + ' for inquiries about this home, and '
  + `${first || 'someone'} asked Cuna to pass their message on.`

const one = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, max)

// "New lead from Cuna: 2 bed at 123 Main St #4B". `home` is already one line.
export const leadSubject = (home) => one(LEAD_SUBJECT_PREFIX + one(home, 140), 200)

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
// "2027-02-01" -> "Feb 1, 2027". A calendar date with no clock, so nothing
// is converted. Anything that is not exactly such a date answers ''.
export function moveInText(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v ?? '').trim())
  if (!m || +m[2] < 1 || +m[2] > 12 || +m[3] < 1 || +m[3] > 31) return ''
  return `${MONTHS[+m[2] - 1]} ${+m[3]}, ${m[1]}`
}

// The one line under the heading. With something the person chose to share
// it reads "Looking for: 2 bed, move-in Feb 1, 2027". With nothing shared it
// is only what the home itself is ("2 bed"), or '' and the line is left out.
// There is no budget here and there must never be.
export function lookingForLine({ beds = '', moveIn = '' } = {}) {
  const b = one(beds, 30)
  const when = moveInText(moveIn)
  if (when) return `Looking for: ${[b, 'move-in ' + when].filter(Boolean).join(', ')}`
  return b
}

// The renter's move-in date, when they share it. `store.renterMoveIn(id)`
// answers { show_move_in, move_in_date } read with the service role. With
// the flag off the store is NOT asked. A store without the method, a missing
// row or column, or any error answers '': a lead email is never held up, and
// nothing is shared by accident.
export async function sharedMoveIn(store, renterId, env = process.env) {
  if (!leadEmailShareOn(env) || !renterId || typeof store?.renterMoveIn !== 'function') return ''
  try {
    const row = await store.renterMoveIn(renterId)
    return row?.show_move_in === true && moveInText(row.move_in_date) ? String(row.move_in_date).trim() : ''
  } catch {
    return ''
  }
}

// ---------------------------------------------------------------- the pieces
// Each answers HTML. A `text` argument is escaped here; an argument named
// `html` must be escaped already.
const brText = (text) => esc(String(text ?? '').trim()).replace(/\r\n?|\n/g, '<br/>')

export const leadHeading = (text) => `<h1 style="margin:0 0 10px;${SANS};font-size:23px;line-height:1.35;font-weight:600;color:${C.ink}">${esc(text)}</h1>`
export const leadFacts = (text) => (text ? `<p style="margin:0 0 6px;${SANS};font-size:16px;line-height:1.6;color:${C.muted}">${esc(text)}</p>` : '')
export const leadP = (html) => `<p style="margin:0 0 16px;${SANS};font-size:16px;line-height:1.65;color:${C.ink}">${html}</p>`
export const leadSmall = (html) => `<p style="margin:0 0 6px;${SANS};font-size:14px;line-height:1.6;color:${C.muted}">${html}</p>`
export const leadLink = (url, label) => `<a href="${esc(url)}" style="color:${C.brickText};text-decoration:underline">${esc(label)}</a>`

// What the person wrote, in their own words. messages: [{ body, time }];
// `time` (already a short piece of text) is shown when there are several.
export function leadMessage(messages) {
  const list = (messages || []).filter(m => m && String(m.body || '').trim())
  if (!list.length) return ''
  const many = list.length > 1
  const inner = list.map((m, i) => (many && m.time
    ? `<span style="display:block;margin:${i ? '12px' : '0'} 0 2px;font-size:14px;color:${C.muted}">${esc(m.time)}</span>` : '')
    + (many && !m.time && i ? '<br/><br/>' : '') + brText(m.body)).join('')
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:14px 0 22px"><tr>`
    + `<td bgcolor="${C.paper}" style="background:${C.paper};border-left:3px solid ${C.brick};border-radius:4px;padding:14px 16px;${SANS};font-size:17px;line-height:1.65;color:${C.ink}">${inner}</td>`
    + '</tr></table>'
}

// Label and value rows (a tour's times, what was shared). rows: [label,
// html]; a row with nothing in it is left out.
export function leadRows(rows) {
  const list = (rows || []).filter(r => r && r[1])
  if (!list.length) return ''
  return '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 0 22px">'
    + list.map(([label, html]) => `<tr><td bgcolor="${C.white}" style="background:${C.white};padding:0 0 12px;${SANS};font-size:16px;line-height:1.6;color:${C.ink}">`
      + `<span style="display:block;font-size:14px;color:${C.muted}">${esc(label)}</span>${html}</td></tr>`).join('')
    + '</table>'
}

// A button is a one-cell table: the colour and the padding sit on the cell,
// which is what Outlook draws.
const button = (cls, cell, cellStyle, url, label, linkStyle) => (
  `<table role="presentation" class="${cls}" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 12px"><tr>`
  + `<td bgcolor="${cell}" align="center" style="${cellStyle}">`
  + `<a href="${esc(url)}" style="display:inline-block;${linkStyle};${SANS};font-weight:600;text-decoration:none">${esc(label)}</a>`
  + '</td></tr></table>')
// The ONE filled button of an email.
export const leadButton = (url, label) => button('btn-primary', C.brickDeep,
  `background:${C.brickDeep};border-radius:10px;padding:14px 30px`, url, label, `color:${C.white};font-size:17px`)
// A second, quieter action: an outline, never filled.
export const leadButtonQuiet = (url, label) => button('btn-quiet', C.white,
  `background:${C.white};border:1px solid ${C.brickDeep};border-radius:10px;padding:11px 22px`, url, label, `color:${C.brickText};font-size:15px`)

// The block under the lead: a rule, one sentence (optional) and the quiet
// button.
export function leadBlock({ text = '', url, label }) {
  if (!url) return ''
  return `<div style="border-top:1px solid ${C.line};margin:24px 0 20px;font-size:0;line-height:0">&nbsp;</div>`
    + (text ? leadP(esc(text)) : '') + leadButtonQuiet(url, label)
}

// The words a mail app shows next to the subject, before the email is opened.
export function preheaderOf(first, messages, fallback = '') {
  const body = one((messages || []).map(m => m?.body).find(b => String(b || '').trim()) || '', 110)
  if (!body) return one(fallback, 140)
  return one(`${first ? first + ' wrote: ' : ''}${body}`, 140)
}

// The shell every email of this design sits in.
//   title      the subject (the page title a few mail apps show)
//   preheader  plain text
//   body       HTML built from the pieces above
//   foot       pieces of HTML, already escaped, one small line each
export function leadShell({ title = '', preheader = '', body = '', foot = [] }) {
  const lines = (foot || []).filter(Boolean)
    .map((l, i) => `<p style="margin:${i ? '6px' : '0'} 0 0;${SANS};font-size:13px;line-height:1.65;color:${C.muted}">${l}</p>`).join('')
  return '<html lang="en"><head><meta charset="utf-8"/>'
    + '<meta name="viewport" content="width=device-width, initial-scale=1"/>'
    + '<meta name="color-scheme" content="light"/><meta name="supported-color-schemes" content="light"/>'
    + `<title>${esc(title)}</title></head>`
    + `<body bgcolor="${C.paper}" style="margin:0;padding:0;background:${C.paper};color:${C.ink}">`
    + (preheader ? `<div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:${C.paper}">${esc(preheader)}</div>` : '')
    + `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" bgcolor="${C.paper}" style="background:${C.paper}"><tr>`
    + '<td align="center" style="padding:28px 12px 36px">'
    + '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="560" style="width:100%;max-width:560px">'
    // The logo: the word, never a picture.
    + `<tr><td bgcolor="${C.paper}" align="left" style="background:${C.paper};padding:0 6px 16px;${SERIF};font-size:32px;line-height:1;letter-spacing:0.01em;color:${C.brick}">cuna</td></tr>`
    + `<tr><td bgcolor="${C.white}" align="left" style="background:${C.white};border:1px solid ${C.line};border-radius:14px;padding:30px 26px 22px;${SANS};font-size:16px;line-height:1.65;color:${C.ink}">${body}</td></tr>`
    + `<tr><td bgcolor="${C.paper}" align="left" style="background:${C.paper};padding:18px 6px 0;${SANS};font-size:13px;line-height:1.65;color:${C.muted}">${lines}</td></tr>`
    + '</table></td></tr></table></body></html>'
}
