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

import { createHmac, timingSafeEqual } from 'node:crypto'

export const COMPANY_FOOTER = 'Cuna LLC, 433 Broadway, New York, NY 10013'
export const DEFAULT_FROM = 'Cuna <hello@hellocuna.com>'

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
))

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

export function baseUrl(env = process.env) {
  const explicit = String(env.PUBLIC_BASE_URL || '').replace(/\/$/, '')
  if (env.VERCEL_ENV && env.VERCEL_ENV !== 'production' && env.VERCEL_URL) return 'https://' + env.VERCEL_URL
  return explicit || 'https://hellocuna.com'
}

// The key that signs links and reply addresses. Never leaves the server.
export function linkSecret(env = process.env) {
  if (env.LINK_SIGNING_SECRET && env.LINK_SIGNING_SECRET.length >= 24) return env.LINK_SIGNING_SECRET
  if (env.SUPABASE_SERVICE_ROLE_KEY) {
    return createHmac('sha256', env.SUPABASE_SERVICE_ROLE_KEY).update('cuna-link-signing-v1').digest('hex')
  }
  return ''
}

export function sign(parts, env = process.env, length = 32) {
  const secret = linkSecret(env)
  if (!secret) return ''
  return createHmac('sha256', secret).update(parts.join('|')).digest('hex').slice(0, length)
}

export function safeEqual(a, b) {
  const x = Buffer.from(String(a || ''))
  const y = Buffer.from(String(b || ''))
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y)
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
export const isUuid = (v) => UUID.test(String(v || ''))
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
const plainName = (v) => String(v || '').replace(/[\r\n"<>@,;:\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60)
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

// to:   'poster' (a lead) or 'renter' (the poster answered)
// messages: every unsent message, oldest first: [{ body, created_at }]
// replyMode: 'thread' (reply lands in the Cuna conversation) or 'direct'
//            (reply goes to the other person's own email address)
export function renderMessageEmail({ to, listing, senderName, messages, threadUrl, unsubscribe, replyMode }) {
  const address = listing?.address || 'your listing'
  const beds = bedsLabel(listing?.bedrooms)
  const who = plainName(senderName) || (to === 'poster' ? 'A renter' : 'The poster')
  const list = (messages || []).filter(m => m && String(m.body || '').trim())
  // The subject never changes within a conversation, so the emails thread.
  const subject = to === 'poster'
    ? `New lead from Cuna: ${beds} at ${address}`
    : `${who} replied about ${beds} at ${address}`
  const heading = to === 'poster' ? 'New lead from Cuna' : `${who} replied on Cuna`
  const many = list.length > 1
  const intro = to === 'poster'
    ? `${who} sent you ${many ? list.length + ' messages' : 'a message'} about ${beds.toLowerCase() === 'home' ? '' : beds + ' at '}${address}.`
    : `${who} sent you ${many ? list.length + ' messages' : 'a message'} about ${address}.`
  const button = to === 'poster' ? 'Answer on Cuna' : 'View on Cuna'
  const replyLine = 'Reply to this email, or answer on Cuna.'
  const replyNote = replyMode === 'thread'
    ? 'Your reply by email is added to the conversation on Cuna. Attachments are not passed on.'
    : to === 'poster'
      ? "A reply by email goes straight to the renter's own email address and will not show in Messages on Cuna."
      : "A reply by email goes straight to the poster's own email address and will not show in Messages on Cuna."
  const safety = to === 'renter'
    ? 'Stay alert: never send money or personal financial information before independently verifying who you are dealing with. Cuna never processes payments.'
    : ''
  const price = listing?.price
    ? '$' + Number(listing.price).toLocaleString('en-US') + (listing.listing_type === 'sale' ? '' : '/mo')
    : ''
  const listingLine = [beds, price].filter(Boolean).join(' · ')

  const htmlMessages = list.map(m => `
      <div style="border-left:3px solid #E0D4C4;padding-left:12px;margin:0 0 12px">
        <p style="margin:0 0 2px;color:#9B8E88;font-size:12px">${esc(messageTime(m.created_at))}</p>
        <p style="white-space:pre-wrap;margin:0">${esc(m.body)}</p>
      </div>`).join('')

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#2C2420">
      <h2 style="color:#C4714A;margin:0 0 12px">${esc(heading)}</h2>
      <p style="margin:0 0 14px">${esc(intro)}</p>
      ${htmlMessages}
      <div style="border:1px solid #E0D4C4;border-radius:10px;padding:14px 16px;margin:6px 0 16px">
        <p style="font-size:16px;font-weight:bold;margin:0">${esc(address)}</p>
        <p style="margin:6px 0 0;color:#6B5E57;font-size:14px">${esc(listingLine)}</p>
      </div>
      <p style="margin:0 0 18px"><a href="${esc(threadUrl)}" style="display:inline-block;background:#C4714A;color:#ffffff;padding:12px 24px;border-radius:10px;text-decoration:none;font-weight:bold">${button}</a></p>
      <p style="margin:0 0 6px;font-weight:bold">${replyLine}</p>
      <p style="margin:0 0 6px;color:#6B5E57;font-size:13px">${esc(replyNote)}</p>
      ${safety ? `<p style="margin:10px 0 0;color:#9B8E88;font-size:13px">${esc(safety)}</p>` : ''}
      <div style="border-top:1px solid #E0D4C4;margin-top:22px;padding-top:14px;color:#9B8E88;font-size:12px;line-height:1.6">
        <p style="margin:0">${COMPANY_FOOTER}</p>
        <p style="margin:4px 0 0">You get this email because someone wrote to you on Cuna. <a href="${esc(unsubscribe)}" style="color:#9B8E88">Unsubscribe from message emails</a>. Messages still reach you on Cuna, under Messages.</p>
      </div>
    </div>`

  const text = [
    heading, '', intro, '',
    ...list.flatMap(m => [`${messageTime(m.created_at)}  ${m.body}`, '']),
    address, listingLine, '',
    `${button}: ${threadUrl}`, '', replyLine, replyNote, safety, '',
    COMPANY_FOOTER, 'Unsubscribe from message emails: ' + unsubscribe,
  ].filter(l => l !== undefined && l !== null).join('\n').replace(/\n{3,}/g, '\n\n')

  return { subject, html, text }
}

// The short note a person gets when a reply by email could not be added.
// It says nothing about the conversation and quotes nothing they wrote.
export function renderRejectionNote({ inboxUrl }) {
  const subject = 'Your reply was not added on Cuna'
  const line = 'Your email reply could not be added to the conversation on Cuna. To read and answer your messages, open Cuna.'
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
// Keeps what the person wrote and drops the quoted original and the
// signature. Deliberately conservative: when nothing matches, the whole text
// is kept, because a lost sentence is worse than a kept signature.
const QUOTE_STARTS = [
  /^\s*On .{4,200}\bwrote:\s*$/i,
  /^\s*On .{4,120}$/i, // first half of a "wrote:" line that a mail app wrapped (checked together with the next line)
  /^\s*-{2,}\s*Original Message\s*-{2,}\s*$/i,
  /^\s*-{2,}\s*Forwarded message\s*-{2,}\s*$/i,
  /^\s*From:\s.+$/i,
  /^\s*Sent from my .+$/i,
  /^\s*Sent from (Outlook|Mail|Yahoo|Gmail).*$/i,
  /^\s*Get Outlook for .+$/i,
  /^_{10,}\s*$/,
  /^\s*Le .{4,200} a écrit\s*:\s*$/i,
  /^\s*El .{4,200} escribió\s*:\s*$/i,
]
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
        const next = lines.slice(i + 1, i + 5).join('\n')
        if (/^\s*(Sent|Date|To|Subject):/im.test(next)) cut = true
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
