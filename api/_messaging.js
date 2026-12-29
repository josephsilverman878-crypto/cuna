// Messaging: the pure pieces shared by api/messages.js and
// api/inbound-email.js. No network and no database in this file, so every
// function here is covered by tests/growth-messaging.test.mjs.
// A leading underscore keeps Vercel from exposing this file as a route.
//
// Flags (server):
//   MESSAGING_ENABLED          'true' turns the routes on. Off in Production.
//   MESSAGING_REPLY_BY_EMAIL   'true' once leads.hellocuna.com receives mail.
//                              Off: the email's Reply-To is the sender's own
//                              address and the email says so.
//   MESSAGING_INBOUND_DOMAIN   the receiving domain (leads.hellocuna.com)
//   MESSAGING_FROM_ADDRESS     optional sending address on the leads subdomain
//                              (default messages@<inbound domain>), used only
//                              with replies by email on
//   MESSAGING_BATCH_QUIET_SECONDS    default 120: quiet time before the email
//   MESSAGING_BATCH_CEILING_SECONDS  default 300: latest the email may wait
//   MESSAGING_EMAILS_PER_HOUR        default 6, per conversation per recipient
//   RESEND_WEBHOOK_SECRET      the signing secret of the Resend webhook
//   LINK_SIGNING_SECRET        optional. Without it the signing key is derived
//                              from SUPABASE_SERVICE_ROLE_KEY, which is
//                              server-only, so no extra secret is needed.

import { createHmac } from 'node:crypto'
import { oneLine } from '../src/lib/leadSubjects.js'
import { COMPANY_FOOTER, esc, baseUrl, linkSecret, sign, safeEqual, isUuid } from './_links.js'
import {
  ALL_LEADS_BUTTON, HIT_REPLY_LINE, NO_ATTACHMENTS_LINE, leadBlock, leadButton, leadFacts, leadHeading, leadMessage, leadShell, leadSmall,
  leadSubject, lookingForLine, preheaderOf,
} from './_lead-email.js'

// The signing and escaping helpers live in api/_links.js (one copy of the
// key derivation). Re-exported so callers of this file keep working.
export { COMPANY_FOOTER, esc, baseUrl, linkSecret, sign, safeEqual, isUuid }
export const DEFAULT_FROM = 'Cuna <team@hellocuna.com>'

export function messagingOn(env = process.env) {
  return env.MESSAGING_ENABLED === 'true'
}

export function replyByEmailOn(env = process.env) {
  return messagingOn(env) && env.MESSAGING_REPLY_BY_EMAIL === 'true' && !!inboundDomain(env) && !!linkSecret(env)
}

export function inboundDomain(env = process.env) {
  const d = String(env.MESSAGING_INBOUND_DOMAIN || '').trim().toLowerCase()
  return /^[a-z0-9.-]+\.[a-z]{2,}$/.test(d) ? d : ''
}

const dashed = (hex) => `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`

// ---------------------------------------------------------------- reply address
// r.<conversation id, 32 hex>.<r|p>.<24 hex signature>@leads.hellocuna.com
// The side letter says WHO this address was handed to (the renter or the
// poster), so a reply to it is filed as that person and nobody else.
export function replyAddress(conversationId, side, env = process.env) {
  const domain = inboundDomain(env)
  if (!domain || !isUuid(conversationId) || !['renter', 'poster'].includes(side)) return ''
  const letter = side === 'renter' ? 'r' : 'p'
  const sig = sign(['reply', conversationId, letter], env, 24)
  if (!sig) return ''
  return `r.${conversationId.replace(/-/g, '')}.${letter}.${sig}@${domain}`
}

export function parseReplyAddress(address, env = process.env) {
  const domain = inboundDomain(env)
  const m = /^r\.([0-9a-f]{32})\.([rp])\.([0-9a-f]{24})@([a-z0-9.-]+)$/.exec(String(address || '').trim().toLowerCase())
  if (!m || !domain || m[4] !== domain) return null
  const conversationId = dashed(m[1])
  if (!safeEqual(m[3], sign(['reply', conversationId, m[2]], env, 24))) return null
  return { conversationId, side: m[2] === 'r' ? 'renter' : 'poster' }
}

// "Jane Roe <jane@example.com>" -> jane@example.com
export function bareEmail(v) {
  const s = String(v || '').trim()
  const m = /<([^<>\s]+@[^<>\s]+)>\s*$/.exec(s)
  return (m ? m[1] : s).toLowerCase()
}

// ---------------------------------------------------------------- unsubscribe
export function unsubscribeUrl(userId, env = process.env) {
  const base = baseUrl(env)
  const sig = sign(['unsub', 'messages', userId], env)
  // Without a signing key the link still works: it opens the switch in Profile.
  if (!sig || !isUuid(userId)) return base + '/profile#emails'
  return `${base}/api/messages?u=${userId}&t=${sig}`
}

export function checkUnsubscribe(userId, token, env = process.env) {
  return isUuid(userId) && safeEqual(token, sign(['unsub', 'messages', userId], env))
}

// ---------------------------------------------------------------- the email
export function bedsLabel(bedrooms) {
  const n = Number(bedrooms)
  if (bedrooms === null || bedrooms === undefined || bedrooms === '' || Number.isNaN(n)) return 'Home'
  if (n === 0) return 'Studio'
  return `${n} bed`
}

// ---------------------------------------------------------------- batching
// One email for a burst of messages. The email is scheduled at the email
// provider for QUIET after the newest unsent message, never later than
// CEILING after the oldest one, and at most PER_HOUR emails go to one person
// about one conversation in an hour.
const clampInt = (v, fallback, min, max) => {
  const n = Number.parseInt(v, 10)
  return Number.isFinite(n) ? Math.min(Math.max(n, min), max) : fallback
}
export function batchRules(env = process.env) {
  const quiet = clampInt(env.MESSAGING_BATCH_QUIET_SECONDS, 120, 0, 3600)
  const ceiling = Math.max(quiet, clampInt(env.MESSAGING_BATCH_CEILING_SECONDS, 300, 0, 7200))
  return { quietMs: quiet * 1000, ceilingMs: ceiling * 1000, perHour: clampInt(env.MESSAGING_EMAILS_PER_HOUR, 6, 1, 60) }
}

// ---------------------------------------------------------------- who it is from
// With replies by email on, the email comes from "<Name> via Cuna" at an
// address on the leads subdomain and replies go to the relay address, so
// neither person ever sees the other's own email address.
export const plainName = (v) => String(v || '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029"<>@,;:\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60)
export function fromLine(senderName, env = process.env) {
  if (!replyByEmailOn(env)) return DEFAULT_FROM
  const explicit = String(env.MESSAGING_FROM_ADDRESS || '').trim().toLowerCase()
  const address = /^[a-z0-9._-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(explicit) ? explicit : `messages@${inboundDomain(env)}`
  const name = plainName(senderName)
  return `${name ? name + ' via Cuna' : 'Cuna'} <${address}>`
}

// ---------------------------------------------------------------- threading
// Every email about one conversation to one person carries the same subject
// and points at the same root id, so a mail app shows one thread.
export function threadHeaders({ conversationId, side, batchId, previousBatchIds = [] }, env = process.env) {
  const domain = inboundDomain(env) || 'hellocuna.com'
  const letter = side === 'renter' ? 'r' : 'p'
  const root = `<c.${String(conversationId).replace(/-/g, '')}.${letter}@${domain}>`
  const earlier = previousBatchIds.slice(-10).map(id => `<b.${String(id).replace(/-/g, '')}@${domain}>`)
  return {
    'Message-ID': `<b.${String(batchId).replace(/-/g, '')}@${domain}>`,
    'In-Reply-To': earlier.length ? earlier[earlier.length - 1] : root,
    References: [root, ...earlier].join(' '),
  }
}

export function messageTime(iso) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' })
}

export const ATTACHMENT_LINE = '[An attachment sent by email was not included.]'

// ---------------------------------------------------------------- how an email reads
// Every email one person gets about another (a tour request, a question, a
// message, a message to an agent on another site) is built from these few
// pieces, so they all look alike and read as a lead at a glance: one small
// label, a card that says who it is from, which home and what they wrote,
// ONE button, and one small quiet block at the foot. No picture, no banner.
// Every value that goes into the HTML passes through esc().
const P_STYLE = 'margin:0 0 14px;line-height:1.5'
export const mailP = (innerHtml) => `<p style="${P_STYLE}">${innerHtml}</p>`
export const mailQuote = (text) => `<p style="white-space:pre-wrap;border-left:3px solid #E0D4C4;padding-left:12px;${P_STYLE}">${esc(text)}</p>`
export const mailLink = (url, label) => `<a href="${esc(url)}" style="color:#B0603A">${esc(label)}</a>`
// The small line above the card: "New lead through Cuna".
export const mailLabel = (text) => `<p style="margin:0 0 10px;color:#6B5E57;font-size:12px;letter-spacing:0.06em;text-transform:uppercase">${esc(text)}</p>`
// The card. rows: [label, innerHtml] where innerHtml is already escaped. A
// row with nothing in it is left out, so there is never an empty row.
// The cell names its own font, size and colour: Outlook does not hand a
// table cell the styles of the block around it.
const CELL_FONT = 'font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#2C2420'
export function mailCard(rows) {
  const inner = (rows || []).filter(r => r && r[1]).map(([label, html], i, all) => (
    `<p style="margin:0 0 2px;color:#6B5E57;font-size:12px">${esc(label)}</p>`
    + `<div style="margin:0 0 ${i === all.length - 1 ? '0' : '12px'};line-height:1.5">${html}</div>`)).join('')
  return '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border:1px solid #E0D4C4;border-radius:12px;background:#FBF8F3;margin:0 0 18px">'
    + `<tr><td bgcolor="#FBF8F3" style="padding:16px 18px;${CELL_FONT}">${inner}</td></tr></table>`
}
// What a person wrote, inside the card: their own line breaks are kept.
export const mailWords = (text) => `<span style="white-space:pre-wrap">${esc(text)}</span>`
// A button is a one-cell table: the colour and the padding sit on the cell
// (bgcolor and style), which is what Outlook draws. Padding on a link is
// ignored there, and the button would shrink to its words.
const buttonTable = (cell, cellStyle, url, label, linkStyle) => (
  '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 14px"><tr>'
  + `<td bgcolor="${cell}" style="${cellStyle}">`
  + `<a href="${esc(url)}" style="display:inline-block;${linkStyle};font-family:Arial,Helvetica,sans-serif;font-size:15px;font-weight:bold;text-decoration:none">${esc(label)}</a>`
  + '</td></tr></table>')
// The ONE primary button of an email.
export const mailButton = (url, label) => buttonTable('#C4714A', 'background:#C4714A;border-radius:10px;padding:12px 24px', url, label, 'color:#ffffff')
// A second, quieter button (an outline), so the primary one stays the only
// filled button.
export const mailButtonQuiet = (url, label) => buttonTable('#ffffff', 'background:#ffffff;border:1px solid #C4714A;border-radius:10px;padding:10px 20px', url, label, 'color:#B0603A')
// A link that opens a new email to `address` with the subject filled in.
// The part before the @ is encoded (a "+" or a "%" in it must not be read
// as a space or an escape); the domain is kept as it is. '' when the
// address is not one.
export function mailtoUrl(address, subject) {
  const a = String(address || '').trim()
  const at = a.lastIndexOf('@')
  const local = a.slice(0, at); const domain = a.slice(at + 1).toLowerCase()
  if (at < 1 || /[\s<>"]/.test(local) || !/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,24}$/.test(domain)) return ''
  return `mailto:${encodeURIComponent(local)}@${domain}?subject=${encodeURIComponent(String(subject || ''))}`
}
// footLines: pieces of HTML, already escaped, one small line each.
export function mailFrame(bodyHtml, footLines) {
  const foot = (footLines || []).filter(Boolean).map((l, i) => `<p style="margin:${i ? '4px' : '0'} 0 0">${l}</p>`).join('')
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;max-width:560px;margin:0 auto;color:#2C2420">${bodyHtml}`
    + `<div style="border-top:1px solid #E0D4C4;margin-top:22px;padding-top:12px;color:#6B5E57;font-size:12px;line-height:1.6">${foot}</div></div>`
}
// The plain-text part: one entry per line, '' for an empty line. An entry
// that is null or false is left out.
export const mailText = (lines) => lines.filter(l => l !== null && l !== undefined && l !== false)
  .join('\n').replace(/\n{3,}/g, '\n\n').trim()
// "Dr. Jane Roe" is answered as Jane, not as "Dr.".
const TITLE = /^(dr|mr|mrs|ms|mx|miss|prof)\.?$/i
export const firstNameOf = (v) => {
  const parts = plainName(v).split(' ').filter(Boolean)
  return (parts.length > 1 && TITLE.test(parts[0]) ? parts[1] : parts[0]) || ''
}
// "$3,200/mo", or "$850,000" for a sale: a sale never says /mo.
export function priceLabel(listing) {
  const n = Number(listing?.price)
  if (!Number.isFinite(n) || n <= 0) return ''
  return '$' + n.toLocaleString('en-US') + (listing?.listing_type === 'sale' ? '' : '/mo')
}
// "2 bed, $3,200/mo": the facts about the home that follow its address.
export function homeFacts(listing) {
  const beds = bedsLabel(listing?.bedrooms)
  return [beds === 'Home' ? '' : beds, priceLabel(listing)].filter(Boolean).join(', ')
}

// The subject of a message email. It is worked out the same way for every
// email in one conversation to one person, so the emails thread:
//   to the poster   New lead: 2 bed at 123 Main St #4B from Jane
//   to the renter   Pat Poster replied about 2 bed at 123 Main St #4B
// The poster's subject carries the sender's first name only. A listing with
// no bedrooms saved is named by its address alone, and a sender with no name
// is "The agent" (the word the body uses too).
//
// With LEAD_EMAIL_V2 on (`v2`), the poster's subject is the lead line every
// lead email shares, with no name in it:
//   to the poster   New lead from Cuna: 2 bed at 123 Main St #4B
export function messageSubject({ to, listing, senderName, v2 = false }) {
  const address = listing?.address || 'your Cuna'
  const beds = bedsLabel(listing?.bedrooms)
  const name = plainName(senderName)
  if (to === 'poster' && v2 === true) return leadSubject(`${beds === 'Home' ? '' : beds + ' at '}${oneLine(address, 90)}`)
  if (to === 'poster') {
    const first = firstNameOf(senderName)
    return oneLine(`New lead: ${beds === 'Home' ? '' : beds + ' at '}${oneLine(address, 90)}${first ? ' from ' + first : ''}`)
  }
  return oneLine(`${name || 'The agent'} replied about ${beds === 'Home' ? '' : beds + ' at '}${oneLine(address, 90)}`)
}

export const LEAD_LABEL = 'New lead on Cuna'
export const REPLY_LABEL = 'New reply on Cuna'
export const REPLY_BUTTON = 'Reply on Cuna'

// to:   'poster' (a lead) or 'renter' (the poster answered)
// messages: every unsent message, oldest first: [{ body, created_at }]
// replyMode: 'thread' (a reply lands in the Cuna conversation), 'direct'
//            (a reply goes to the other person's own email address) or 'app'
//            (there is no address a reply could go to, so the email does not
//            offer one)
// The layout is the lead card: a small label, who it is from, which home,
// what they wrote, one button to answer, then the small print.
//
// v2 (LEAD_EMAIL_V2, handed in by the caller; left out, the email is exactly
// what it always was): the poster's email in the new design. inboxUrl is
// where "See all your leads" goes, and moveIn is the renter's move-in date
// when they share it (LEAD_EMAIL_SHARE), '' otherwise. The renter's email
// ("... replied about ...") is not changed by v2.
//
// subjectV2: which subject the POSTER's email carries, when the caller knows
// what this conversation started with (leadSubjectV2() in
// api/_lead-email.js). Left out, the subject goes with the design.
export function renderMessageEmail({ to, listing, senderName, messages, threadUrl, unsubscribe, replyMode, v2 = false, inboxUrl = '', moveIn = '', subjectV2 = undefined }) {
  const newSubject = to === 'poster' && (subjectV2 === undefined ? v2 === true : subjectV2 === true)
  if (v2 === true && to === 'poster') return renderLeadMessageEmail({ listing, senderName, messages, threadUrl, unsubscribe, replyMode, inboxUrl, moveIn, newSubject })
  const address = oneLine(listing?.address, 120) || 'your Cuna'
  const beds = bedsLabel(listing?.bedrooms)
  const sale = listing?.listing_type === 'sale'
  // The other person, as a word: a sale has a buyer, never a renter.
  const role = to === 'poster' ? (sale ? 'buyer' : 'renter') : 'agent'
  const name = plainName(senderName)
  const who = name || (to === 'poster' ? `A ${role}` : 'The agent')
  const first = firstNameOf(senderName)
  const list = (messages || []).filter(m => m && String(m.body || '').trim())
  const subject = messageSubject({ to, listing, senderName, v2: newSubject })
  const price = priceLabel(listing)
  const home = (beds === 'Home' ? '' : `${beds} at `) + address + (price ? ` (${price})` : '')
  const label = to === 'poster' ? LEAD_LABEL : REPLY_LABEL
  const many = list.length > 1
  const button = REPLY_BUTTON
  const replyLine = replyMode === 'app' ? '' : `Reply to this email to answer ${first || 'the ' + role}.`
  const replyNote = replyMode === 'thread'
    ? 'Your reply is added to the conversation on Cuna. Attachments are not passed on.'
    : replyMode === 'app'
      ? ''
      : `Your reply goes to ${first ? first + "'s" : 'the ' + role + "'s"} own email, not to Cuna.`
  const safety = to === 'renter'
    ? 'Stay alert: never send money or personal financial information before independently verifying who you are dealing with. Cuna never processes payments.'
    : ''
  const why = 'You get this email because someone wrote to you on Cuna.'
  const still = 'Messages still reach you on Cuna, in your Inbox.'

  // Several messages in one email each carry their time (New York time).
  const htmlMessages = list.map((m, i) => (many
    ? `<span style="display:block;margin:${i ? '10px' : '0'} 0 2px;color:#6B5E57;font-size:12px">${esc(messageTime(m.created_at))}</span>` : '') + mailWords(m.body)).join('')

  const html = mailFrame(
    mailLabel(label)
    + mailCard([['From', esc(who)], ['Cuna', esc(home)], ['Message', htmlMessages]])
    + mailButton(threadUrl, button)
    + (replyLine ? mailP(`<strong>${esc(replyLine)}</strong> ${esc(replyNote)}`) : '')
    + (safety ? `<p style="${P_STYLE};color:#6B5E57;font-size:13px">${esc(safety)}</p>` : ''),
    [esc(COMPANY_FOOTER), `${esc(why)} <a href="${esc(unsubscribe)}" style="color:#6B5E57">Unsubscribe from message emails</a>. ${esc(still)}`],
  )

  const text = mailText([
    label, '',
    `From: ${who}`,
    `Cuna: ${home}`, '',
    'Message:',
    ...list.flatMap(m => [many ? messageTime(m.created_at) : null, m.body, '']),
    `${button}: ${threadUrl}`,
    replyLine ? `${replyLine} ${replyNote}` : null, '',
    safety || null, safety ? '' : null,
    COMPANY_FOOTER, `${why} Unsubscribe from message emails: ${unsubscribe}`, still,
  ])

  return { subject, html, text }
}

// The poster's email in the second design (api/_lead-email.js): who is
// interested in which home, one line of what they are looking for, their
// message in their own words, ONE button, then "See all your leads".
// "Or just hit reply" is printed only when a reply to the email really
// reaches the person (replyMode 'thread' or 'direct'). In 'app' mode there is
// no address a reply could go to, so the line is dropped and the button,
// which opens the conversation on Cuna, does the work alone.
function renderLeadMessageEmail({ listing, senderName, messages, threadUrl, unsubscribe, replyMode, inboxUrl, moveIn, newSubject = true }) {
  const address = oneLine(listing?.address, 120) || 'your Cuna'
  const beds = bedsLabel(listing?.bedrooms)
  const role = listing?.listing_type === 'sale' ? 'buyer' : 'renter'
  const first = firstNameOf(senderName)
  const list = (messages || []).filter(m => m && String(m.body || '').trim())
  const many = list.length > 1
  const subject = messageSubject({ to: 'poster', listing, senderName, v2: newSubject })
  const heading = `${first || 'A ' + role} is interested in ${address}`
  const facts = lookingForLine({ beds: beds === 'Home' ? '' : beds, moveIn })
  const button = first ? `Reply to ${first}` : 'Reply'
  const canReply = replyMode === 'thread' || replyMode === 'direct'
  const allLeads = String(inboxUrl || '') || String(threadUrl || '').replace(/\/inbox\/[^/?#]+$/, '/inbox')
  const why = 'You get this email because someone wrote to you on Cuna.'
  const still = 'Messages still reach you on Cuna, in your Inbox.'

  const html = leadShell({
    title: subject,
    preheader: preheaderOf(first, list, heading),
    body: leadHeading(heading)
      + leadFacts(facts)
      + leadMessage(list.map(m => ({ body: m.body, time: many ? messageTime(m.created_at) : '' })))
      + leadButton(threadUrl, button)
      + (canReply ? leadSmall(esc(HIT_REPLY_LINE)) : '')
      + leadBlock({ url: allLeads, label: ALL_LEADS_BUTTON }),
    foot: [
      replyMode === 'thread' ? esc(NO_ATTACHMENTS_LINE) : '',
      `${esc(why)} <a href="${esc(unsubscribe)}" style="color:#6F625C;text-decoration:underline">Unsubscribe from message emails</a>. ${esc(still)}`,
      esc(COMPANY_FOOTER),
    ],
  })

  const text = mailText([
    heading,
    facts || null, '',
    ...list.flatMap(m => [many ? messageTime(m.created_at) : null, m.body, '']),
    `${button}: ${threadUrl}`,
    canReply ? HIT_REPLY_LINE : null, '',
    `${ALL_LEADS_BUTTON}: ${allLeads}`, '',
    replyMode === 'thread' ? NO_ATTACHMENTS_LINE : null,
    `${why} Unsubscribe from message emails: ${unsubscribe}`, still,
    COMPANY_FOOTER,
  ])

  return { subject, html, text }
}

// The short note a person gets when a reply by email could not be added.
// It says nothing about the conversation and quotes nothing they wrote.
export function renderRejectionNote({ inboxUrl }) {
  const subject = 'Your reply was not added on Cuna'
  const line = 'Your email reply could not be added to the conversation. Open Cuna to read and answer.'
  const html = `
    <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#2C2420">
      <h2 style="color:#C4714A;margin:0 0 12px">Your reply was not added</h2>
      <p style="margin:0 0 18px">${esc(line)}</p>
      <p style="margin:0 0 18px"><a href="${esc(inboxUrl)}" style="display:inline-block;background:#C4714A;color:#ffffff;padding:12px 24px;border-radius:10px;text-decoration:none;font-weight:bold">Open Cuna</a></p>
      <div style="border-top:1px solid #E0D4C4;margin-top:22px;padding-top:14px;color:#9B8E88;font-size:12px;line-height:1.6">
        <p style="margin:0">${COMPANY_FOOTER}</p>
      </div>
    </div>`
  const text = ['Your reply was not added', '', line, '', 'Open Cuna: ' + inboxUrl, '', COMPANY_FOOTER].join('\n')
  return { subject, html, text }
}

// ---------------------------------------------------------------- inbound text
// Keeps what the person wrote and drops the quoted original and anything
// after a "-- " line. Deliberately conservative: when nothing matches, the
// whole text is kept, because a lost sentence is worse than a kept signature.
// The rest of the signature (sign-off, name, phone, logo, link residue,
// "Sent from my iPhone") is cut by cleanReply() in api/_reply-clean.js, which is what the inbound
// paths call.
const QUOTE_STARTS = [
  /^\s*On .{4,200}\bwrote:\s*$/i,
  /^\s*On .{4,120}$/i, // first half of a "wrote:" line that a mail app wrapped (checked together with the next line)
  /^\s*-{2,}\s*Original Message\s*-{2,}\s*$/i,
  /^\s*-{2,}\s*Forwarded message\s*-{2,}\s*$/i,
  /^\s*\*?(From|De|Von)\s*:\*?\s.+$/i, // Outlook's header block; Gmail shows it as "*From:* ..."
  /^_{10,}\s*$/,
  /^\s*Le .{4,200} a écrit\s*:\s*$/i,
  /^\s*El .{4,200} escribió\s*:\s*$/i,
]
const QUOTE_HEADER = /^\s*\*?(Sent|Date|To|Cc|Subject|Enviado(?: el)?|Fecha|Para|Asunto|Envoyé|Date|À|A|Objet|Gesendet|An|Betreff)\s*:/i
const SIGNATURE_START = /^-- ?$/

export function stripQuotedReply(input) {
  const lines = String(input || '').replace(/\r\n?/g, '\n').split('\n')
  const out = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (SIGNATURE_START.test(line)) break
    if (/^\s*>/.test(line)) {
      // Quoted text. Everything after the first quoted block is the original.
      break
    }
    let cut = false
    for (let p = 0; p < QUOTE_STARTS.length; p++) {
      if (!QUOTE_STARTS[p].test(line)) continue
      if (p === 1) {
        // Only a quote header if the sentence ends in "wrote:" on the next line.
        if (/\bwrote:\s*$/i.test(lines[i + 1] || '')) cut = true
        continue
      }
      if (p === 4) {
        // "From: x" starts a quoted header block only when Sent/To/Subject follow.
        // "De:" (Spanish, French) needs two of them, because "de" is also a word.
        const heads = lines.slice(i + 1, i + 5).filter(l => QUOTE_HEADER.test(l)).length
        if (heads >= (/^\s*\*?From/i.test(line) ? 1 : 2)) cut = true
        continue
      }
      cut = true
    }
    if (cut) break
    out.push(line)
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 4000)
}

// HTML-only mail: a plain-text reading good enough to strip and store.
export function htmlToText(html) {
  return String(html || '')
    .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, '')
    .replace(/<blockquote[\s\S]*$/i, '')
    .replace(/<div class="gmail_quote[\s\S]*$/i, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
}

// ---------------------------------------------------------------- webhook signature
// Resend signs webhooks the Svix way: HMAC-SHA256 over "id.timestamp.body"
// with the base64 part of the whsec_ secret. The body must be the raw bytes.
export function verifyWebhook({ secret, id, timestamp, signature, rawBody, now = Date.now() }) {
  if (!secret || !id || !timestamp || !signature) return false
  const ts = Number(timestamp)
  if (!Number.isFinite(ts) || Math.abs(now / 1000 - ts) > 300) return false
  let key
  try { key = Buffer.from(String(secret).replace(/^whsec_/, ''), 'base64') } catch { return false }
  if (!key.length) return false
  const expected = createHmac('sha256', key).update(`${id}.${timestamp}.${rawBody}`).digest('base64')
  return String(signature).split(' ').some(part => {
    const [version, value] = part.split(',')
    return version === 'v1' && safeEqual(value, expected)
  })
}

// Who may receive mail outside Production: nobody but the test inbox.
export function recipientFor(realEmail, env = process.env) {
  const test = String(env.INQUIRY_TEST_RECIPIENT || '').trim()
  if (test) return test
  if (env.VERCEL_ENV === 'production') return realEmail || ''
  return ''
}
