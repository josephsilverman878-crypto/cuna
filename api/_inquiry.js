// The two emails of a tour request or a question, and every decision about
// whether they may be sent. api/send-inquiry.js is the route; this file has
// no network and no database of its own, so tests/inquiry-email.test.mjs runs
// it with a fake store and a fake mailer.
//
// The rules:
//   - The caller is a signed-in person (the route checks the token).
//   - The request names ONE saved inquiry by id. Nothing else in the request
//     is read: no address, no name, no text, no link.
//   - The inquiry must be the caller's own (renter_id) and only minutes old,
//     so the route cannot be used to send old requests again.
//   - Every value in both emails is read from the database: the inquiries
//     row, its listing, the listing's poster, the caller's own name, and the
//     caller's own address from their sign-in record.
//   - PRIVACY: the inquiries row is the snapshot of what the renter chose to
//     share when they pressed Send (RequestTour.jsx builds it already
//     filtered). The email shows exactly that row. Nothing here reads
//     renter_profiles or a sharing switch, and nothing adds a field the row
//     does not carry.
//   - The agent's email goes first. The renter's copy goes only after the
//     provider accepted the agent's email.
//   - This file reads. It writes nothing.

import { baseUrl, isUuid } from './_messaging.js'

// How long after it was saved an inquiry may still be emailed. The browser
// asks for the email right after the insert, so minutes are plenty.
export const INQUIRY_EMAIL_WINDOW_MS = 10 * 60 * 1000
// A clock that is a little ahead on one side is not a reason to refuse.
const CLOCK_SLACK_MS = 60 * 1000

export const INQUIRY_FROM = 'Cuna <hello@hellocuna.com>'

// These values land inside an HTML email, so escape every one of them.
// A security fix, not debug instrumentation: never remove it.
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
))

// A subject is one line of ordinary text, and not an endless one: every
// control character and line separator becomes a space.
const SUBJECT_MAX = 200
const oneLine = (v) => String(v ?? '')
  .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ')
  .replace(/\s{2,}/g, ' ').trim().slice(0, SUBJECT_MAX)

// "$3,200/mo", or "$850,000" for a sale: a sale never says /mo.
const money = (listing) => '$' + Number(listing.price || 0).toLocaleString('en-US')
  + (listing.listing_type === 'sale' ? '' : '/mo')

// Two addresses are the same one whatever their capitals.
const sameAddress = (a, b) => !!a && !!b && String(a).trim().toLowerCase() === String(b).trim().toLowerCase()

// The provider drops a second email with the same key for 24 hours, on every
// server instance. One key per inquiry per email.
export const inquiryEmailKey = (inquiryId, which) => 'inquiry-email/' + inquiryId + '/' + which

// preferred_times is jsonb: the list of times as the renter's browser wrote
// them. Anything that is not a short piece of text is left out.
function timesOf(row) {
  const list = Array.isArray(row?.preferred_times) ? row.preferred_times : []
  return list.filter(t => typeof t === 'string' && t.trim()).slice(0, 5).map(t => t.slice(0, 80))
}

function button(url) {
  return '<p><a href="' + esc(url) + '" style="display:inline-block;background:#B44A36;color:#ffffff;padding:12px 24px;border-radius:10px;text-decoration:none;font-weight:bold">View listing on Cuna</a></p>'
}

// Both emails, built from database rows only.
//   inquiry  the inquiries row (the snapshot)
//   listing  { id, address, price, listing_type }
//   poster   { name, email }
//   renter   { name, email }   name from the caller's profile, email from
//                              their sign-in record
export function renderInquiryEmails({ inquiry, listing, poster, renter, siteUrl }) {
  const isQuestion = inquiry.kind === 'question'
  const address = listing.address
  const price = money(listing)
  const posterName = poster.name || 'the listing agent'
  const message = String(inquiry.message ?? '').trim()
  const listingUrl = siteUrl + '/listing/' + listing.id

  if (isQuestion) {
    // A question carries the message, the renter's name and email, and the
    // listing. None of the shared_* details, whatever the row holds.
    const brokerHtml = `
    <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#2C2420">
      <h2 style="color:#B44A36">New question on Cuna</h2>
      <p><strong>${esc(renter.name)}</strong> has a question about:</p>
      <div style="border:1px solid #E0D4C4;border-radius:10px;padding:16px;margin:16px 0">
        <p style="font-size:17px;font-weight:bold;margin:0">${esc(address)}</p>
        <p style="margin:6px 0 0">${esc(price)}</p>
      </div>
      <p style="white-space:pre-wrap;border-left:3px solid #E0D4C4;padding-left:12px">${esc(message)}</p>
      <div style="border-top:1px solid #E0D4C4;margin-top:16px;padding-top:16px">
        <p style="margin:0"><strong>From</strong></p>
        <p style="margin:4px 0 0">${esc(renter.name)}<br/>${esc(renter.email)}</p>
      </div>
      ${button(listingUrl)}
      <p style="color:#9B8E88;font-size:13px;margin-top:20px">Reply to this email to answer directly.</p>
    </div>`

    const renterHtml = `
    <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#2C2420">
      <h2 style="color:#B44A36">Your question was sent</h2>
      <p>Your question about <strong>${esc(address)}</strong> (${esc(price)}) was sent to ${esc(posterName)}.</p>
      <p style="white-space:pre-wrap;border-left:3px solid #E0D4C4;padding-left:12px">${esc(message)}</p>
      ${button(listingUrl)}
      <p>The agent will reply to you by email. Replying to this email also goes directly to them.</p>
      <p style="color:#9B8E88;font-size:13px;margin-top:20px">Stay alert: never send money or personal financial information before independently verifying who you are dealing with. Cuna never processes payments.</p>
    </div>`

    return {
      broker: { subject: oneLine(renter.name + ' asked a question: ' + address), html: brokerHtml },
      renter: { subject: oneLine('Your question was sent: ' + address), html: renterHtml },
    }
  }

  const tourLabel = inquiry.tour_type === 'video' ? 'Video chat' : 'In person'
  const times = timesOf(inquiry)
  const timesHtml = times.length
    ? '<ul>' + times.map(t => '<li>' + esc(t) + '</li>').join('') + '</ul>'
    : '<p>No preferred times given.</p>'

  // "Renter details": only the shared_* columns of the row. A column that is
  // empty is left out entirely; no empty rows, no "N/A".
  const detailRows = []
  if (inquiry.shared_move_in_date) {
    detailRows.push(['Target move-in', esc(inquiry.shared_move_in_date)])
  }
  if (inquiry.shared_has_pets === true || inquiry.shared_has_pets === false) {
    detailRows.push(['Pets', inquiry.shared_has_pets
      ? 'Has pets' + (inquiry.shared_pet_details ? ': ' + esc(inquiry.shared_pet_details) : '')
      : 'No pets'])
  }
  if (inquiry.shared_credit_score_range) {
    detailRows.push(['Credit score', esc(String(inquiry.shared_credit_score_range).replace('_', '-'))])
  }
  const detailsHtml = detailRows.length
    ? `<div style="border-top:1px solid #E0D4C4;margin-top:16px;padding-top:16px">
        <p style="margin:0"><strong>Renter details</strong></p>
        ${detailRows.map(([k, v]) => `<p style="margin:4px 0 0">${k}: ${v}</p>`).join('')}
        <p style="color:#9B8E88;font-size:12px;margin:10px 0 0">Shared voluntarily by the renter.</p>
      </div>`
    : ''

  // A yes/no only: the application itself never goes by email.
  const applicationShared = inquiry.shared_application != null && typeof inquiry.shared_application === 'object'
  const phone = inquiry.shared_phone ? String(inquiry.shared_phone) : ''

  const brokerHtml = `
    <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#2C2420">
      <h2 style="color:#B44A36">New tour request on Cuna</h2>
      <p><strong>${esc(renter.name)}</strong> has requested a tour for:</p>
      <div style="border:1px solid #E0D4C4;border-radius:10px;padding:16px;margin:16px 0">
        <p style="font-size:17px;font-weight:bold;margin:0">${esc(address)}</p>
        <p style="margin:6px 0 0">${esc(price)}</p>
      </div>
      <p><strong>Preferred tour:</strong> ${tourLabel}</p>
      <p><strong>Preferred times:</strong></p>
      ${timesHtml}
      ${message ? '<p><strong>Message:</strong> ' + esc(message) + '</p>' : ''}
      ${applicationShared ? '<p><strong>Rental application:</strong> the renter shared their application with you. Open Leads on Cuna to read it; it is not sent by email.</p>' : ''}
      <div style="border-top:1px solid #E0D4C4;margin-top:16px;padding-top:16px">
        <p style="margin:0"><strong>Renter contact</strong></p>
        <p style="margin:4px 0 0">${esc(renter.name)}<br/>${esc(renter.email)}${phone ? '<br/>' + esc(phone) : ''}</p>
      </div>
      ${detailsHtml}
      ${button(listingUrl)}
      <p style="color:#9B8E88;font-size:13px;margin-top:20px">Reply to this email to respond directly to the renter.</p>
    </div>`

  const renterHtml = `
    <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#2C2420">
      <h2 style="color:#B44A36">Your tour request was sent</h2>
      <p>Your request for <strong>${esc(address)}</strong> (${esc(price)}) was sent to ${esc(posterName)}.</p>
      <p><strong>Your preferred tour:</strong> ${tourLabel}</p>
      ${timesHtml}
      ${button(listingUrl)}
      <p>The agent will reach out to you by email. Replying to this email also goes directly to them.</p>
      <p style="color:#9B8E88;font-size:13px;margin-top:20px">Stay alert: never send money or personal financial information before independently verifying who you are dealing with. Cuna never processes payments.</p>
    </div>`

  return {
    broker: { subject: oneLine(renter.name + ' requested a tour: ' + address), html: brokerHtml },
    renter: { subject: oneLine('Your tour request was sent: ' + address), html: renterHtml },
  }
}

const no = (status, code, error) => ({ status, json: { ok: false, code, error } })

// The whole decision. Returns { status, json } and never throws for a
// refusal; a store or mailer that throws is the caller's 500.
//
//   caller  { id, email, emailConfirmed } from the verified token, or null
//   body    the request body: only `inquiryId` is read
//   deps    store   { inquiry(id), listing(id), profile(id), signIn(id) }
//                   service-role reads
//           mail    { send(payload, { idempotencyKey }) -> { ok, duplicate } }
//           sent    a Map of inquiry id -> time, this server instance's own
//                   memory of what it already emailed or is emailing now
//           now     () => ms
//
// Send-once is two things. On this server instance: the `sent` Map, claimed
// in the same breath as it is checked, so calls that arrive together cannot
// both go on. Across instances: the idempotency key handed to the provider.
export async function sendInquiryEmails({ caller, body }, deps) {
  const { store, sent, now = Date.now } = deps
  if (!caller?.id) return no(401, 'sign_in', 'Sign in first')
  const inquiryId = body && typeof body.inquiryId === 'string' ? body.inquiryId : ''
  if (!isUuid(inquiryId)) return no(400, 'bad_request', 'Bad request')
  // The address the renter's copy goes to, and the agent's Reply-To, is the
  // one this person proved is theirs.
  if (!caller.email || !caller.emailConfirmed) return no(403, 'confirm_email', 'Confirm your email address first')

  const inquiry = await store.inquiry(inquiryId)
  // Somebody else's inquiry answers exactly like one that does not exist.
  if (!inquiry || inquiry.renter_id !== caller.id) return no(404, 'not_found', 'No such request')

  const t = now()
  const age = t - Date.parse(inquiry.created_at)
  if (!Number.isFinite(age) || age > INQUIRY_EMAIL_WINDOW_MS || age < -CLOCK_SLACK_MS) {
    return no(410, 'too_old', 'This request can no longer be emailed')
  }
  if (inquiry.kind === 'question' && !String(inquiry.message ?? '').trim()) {
    return no(400, 'bad_request', 'A question needs a message')
  }

  // Already emailed by this server instance, or being emailed right now:
  // say so, send nothing more. The check and the claim are one step with no
  // await between them, so two calls at once cannot both pass.
  if (sent) {
    for (const [id, at] of sent) if (t - at > INQUIRY_EMAIL_WINDOW_MS + CLOCK_SLACK_MS) sent.delete(id)
    if (sent.has(inquiryId)) return { status: 200, json: { ok: true, already: true } }
    sent.set(inquiryId, t)
  }
  // The claim is kept only when the agent's email went out. A refusal, a
  // failed send or a store that throws gives it back, so a retry can work.
  let keep = false
  try {
    const out = await emailClaimed({ caller, inquiry, inquiryId }, deps)
    keep = out.status === 200
    return out
  } finally {
    if (!keep && sent) sent.delete(inquiryId)
  }
}

async function emailClaimed({ caller, inquiry, inquiryId }, { store, mail, env = process.env }) {
  const listing = inquiry.listing_id ? await store.listing(inquiry.listing_id) : null
  if (!listing || !listing.address) return no(422, 'no_listing', 'This listing can no longer be contacted')
  // The agent is the listing's own poster, and the row must name the same
  // one (that is who sees it under Leads).
  if (!listing.poster_id || inquiry.poster_id !== listing.poster_id) {
    return no(422, 'no_poster', 'This listing can no longer be contacted')
  }
  const poster = await store.profile(listing.poster_id)
  if (!poster?.email) return no(422, 'no_poster', 'This listing can no longer be contacted')
  // profiles.email is the address typed at sign-up. It gets mail only when
  // the poster's own sign-in record says that same address was confirmed, so
  // an account made with somebody else's address cannot be used to reach them.
  const posterSignIn = await store.signIn(listing.poster_id)
  if (!posterSignIn?.emailConfirmed || !sameAddress(posterSignIn.email, poster.email)) {
    return no(422, 'no_poster', 'This listing can no longer be contacted')
  }
  const me = await store.profile(caller.id)

  const emails = renderInquiryEmails({
    inquiry,
    listing,
    poster: { name: poster.name || '', email: poster.email },
    renter: { name: String(me?.name || '').trim() || 'A renter on Cuna', email: caller.email },
    siteUrl: baseUrl(env),
  })

  // With INQUIRY_TEST_RECIPIENT set, both emails go to that one inbox.
  const testRecipient = env.INQUIRY_TEST_RECIPIENT
  const brokerTo = testRecipient || poster.email
  const renterTo = testRecipient || caller.email

  let brokerOk = false
  let duplicate = false
  try {
    const r = await mail.send({
      from: INQUIRY_FROM, to: [brokerTo], reply_to: caller.email,
      subject: emails.broker.subject, html: emails.broker.html,
    }, { idempotencyKey: inquiryEmailKey(inquiryId, 'agent') })
    brokerOk = !!r?.ok
    duplicate = !brokerOk && !!r?.duplicate
  } catch (err) {
    console.error('Agent email failed:', err?.message)
  }
  // The provider already holds an email with this inquiry's key (another
  // server instance sent it, or is sending it). Nothing more goes out.
  if (duplicate) return { status: 200, json: { ok: true, already: true } }
  if (!brokerOk) {
    // Nothing reached the agent, so the renter gets no "it was sent" copy.
    return no(502, 'email_failed', 'Email send failed')
  }

  let renterCopy = false
  try {
    const r = await mail.send({
      from: INQUIRY_FROM, to: [renterTo], reply_to: poster.email,
      subject: emails.renter.subject, html: emails.renter.html,
    }, { idempotencyKey: inquiryEmailKey(inquiryId, 'renter') })
    renterCopy = !!r?.ok
  } catch (err) {
    console.error('Renter confirmation failed (agent email sent):', err?.message)
  }
  if (!renterCopy) console.error('Renter confirmation failed (agent email sent)')
  return { status: 200, json: { ok: true, renterCopy } }
}
