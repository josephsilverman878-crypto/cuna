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

import {
  COMPANY_FOOTER, baseUrl, esc, firstNameOf, homeFacts, isUuid, mailButton, mailCard, mailFrame, mailLabel, mailLink, mailP, mailQuote,
  mailText, mailWords, plainName,
} from './_messaging.js'
import { oneLine, questionSubject, timesOf, tourSubject } from '../src/lib/leadSubjects.js'
import {
  ALL_LEADS_BUTTON, HIT_REPLY_LINE, leadBlock, leadButton, leadEmailV2On, leadFacts, leadHeading, leadLink, leadMessage, leadRows, leadShell,
  leadSmall, leadSubject, preheaderOf,
} from './_lead-email.js'
import { bedsLabel } from './_messaging.js'

// esc() is what keeps a name, a note or an address from becoming HTML in an
// email. A security fix, not debug instrumentation: never remove it, and
// never put a value into the HTML without it.
export { esc }

// How long after it was saved an inquiry may still be emailed. The browser
// asks for the email right after the insert, so minutes are plenty.
export const INQUIRY_EMAIL_WINDOW_MS = 10 * 60 * 1000
// A clock that is a little ahead on one side is not a reason to refuse.
const CLOCK_SLACK_MS = 60 * 1000

// The address both emails are sent from. The agent's email shows the renter's
// name in front of it ("Jane Roe via Cuna"); the address itself never changes.
export const INQUIRY_ADDRESS = 'team@hellocuna.com'
export const INQUIRY_FROM = `Cuna <${INQUIRY_ADDRESS}>`
export function inquiryFrom(renterName) {
  const name = plainName(renterName)
  return name ? `${name} via Cuna <${INQUIRY_ADDRESS}>` : INQUIRY_FROM
}

// Two addresses are the same one whatever their capitals.
const sameAddress = (a, b) => !!a && !!b && String(a).trim().toLowerCase() === String(b).trim().toLowerCase()

// The provider drops a second email with the same key for 24 hours, on every
// server instance. One key per inquiry per email.
export const inquiryEmailKey = (inquiryId, which) => 'inquiry-email/' + inquiryId + '/' + which

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
// "2027-02-01" reads "Feb 1, 2027". It is a calendar date with no clock and
// no time zone, so nothing is converted. Anything else is printed as saved.
export function readableDate(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v ?? '').trim())
  if (!m || +m[2] < 1 || +m[2] > 12 || +m[3] < 1 || +m[3] > 31) return String(v ?? '').trim()
  return `${MONTHS[+m[2] - 1]} ${+m[3]}, ${m[1]}`
}
// "700_749" reads "700 to 749". Anything else is printed as saved.
export function readableCredit(v) {
  const s = String(v ?? '').trim()
  let m = /^(\d{3})_(\d{3})$/.exec(s)
  if (m) return `${m[1]} to ${m[2]}`
  m = /^(\d{3})_plus$/.exec(s)
  if (m) return `${m[1]} or more`
  m = /^below_(\d{3})$/.exec(s)
  if (m) return `below ${m[1]}`
  return s
}

// "+12125550142" reads "(212) 555-0142": a US number in the one shape a
// verified number is saved in. Anything else is printed as saved.
export function readablePhone(v) {
  const s = String(v ?? '').trim()
  const m = /^\+1([2-9]\d{2})(\d{3})(\d{4})$/.exec(s)
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : s
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)
// The small label above the card of the agent's email.
export const TOUR_LABEL = 'New tour request on Cuna'
export const QUESTION_LABEL = 'New question on Cuna'
const STAY_ALERT = 'Stay alert: never send money or personal financial information before independently verifying who you are dealing with. Cuna never processes payments.'

// Both emails, built from database rows only.
//   inquiry  the inquiries row (the snapshot of what was shared)
//   listing  { id, address, bedrooms, price, listing_type }  facts about the
//            home, which share nothing about the person
//   poster   { name, email }
//   renter   { name, email }   name from the caller's profile, email from
//                              their sign-in record
// -> { broker: { subject, html, text }, renter: { subject, html, text } }
//
// What an agent must see in three seconds: who, which home, what they want
// and when. So the card at the top says all of it, and the subject does too.
// The agent's email is the lead card (api/_messaging.js): a small label, the
// card, ONE button that opens the lead on Cuna, one line saying a reply to
// the email goes straight to the person, then the small print.
// A home for sale has a buyer: the word "renter" and "/mo" never appear.
//
// v2 (LEAD_EMAIL_V2, handed in by the caller; left out, both emails are
// exactly what they always were) changes the AGENT's email only: the subject
// becomes "New lead from Cuna: 2 bed at 12 Elm St #3" and the layout is the
// second design (api/_lead-email.js). What it says about the person is the
// same snapshot as before, no more. The person's own copy is not changed.
export function renderInquiryEmails({ inquiry, listing, poster, renter, siteUrl, v2 = false }) {
  const out = renderInquiryEmailsV1({ inquiry, listing, poster, renter, siteUrl })
  return v2 === true ? { ...out, broker: renderLeadInquiryEmail({ inquiry, listing, renter, siteUrl }) } : out
}

// The agent's email in the second design. Top to bottom: who is interested
// in which home, what the home is, their words, then (a tour) how and when
// and what they chose to share, ONE button that opens the lead on Cuna, and
// "See all your leads". "Or just hit reply" is true: the Reply-To of this
// email is the person's own confirmed address.
function renderLeadInquiryEmail({ inquiry, listing, renter, siteUrl }) {
  const isQuestion = inquiry.kind === 'question'
  const sale = listing.listing_type === 'sale'
  const role = sale ? 'buyer' : 'renter'
  const address = oneLine(listing.address, 120)
  const beds = bedsLabel(listing.bedrooms)
  const bedsPart = beds === 'Home' ? '' : beds
  const name = oneLine(renter.name, 80)
  const first = firstNameOf(name)
  const them = first || `the ${role}`
  const message = String(inquiry.message ?? '').trim()
  const listingUrl = siteUrl + '/listing/' + listing.id
  const leadsUrl = siteUrl + '/inbox?tab=requests'
  const inboxUrl = siteUrl + '/inbox'
  const sentBy = name ? `Sent by Cuna for ${name}.` : `Sent by Cuna for a ${role}.`
  const subject = leadSubject(`${bedsPart ? bedsPart + ' at ' : ''}${oneLine(address, 90)}`)
  const heading = `${first || 'A ' + role} is interested in ${address}`
  const button = first ? `Reply to ${first}` : 'Reply'
  const seeIt = 'See it on Cuna'

  const how = inquiry.tour_type === 'video' ? 'By video chat' : 'In person'
  const times = isQuestion ? [] : timesOf(inquiry.preferred_times)
  const noTimes = `${cap(them)} did not pick a time. Reply with two or three that work for you.`
  // Only the shared_* columns of the row, and none of them for a question.
  const details = []
  if (!isQuestion) {
    if (inquiry.shared_move_in_date) details.push(['Move-in', readableDate(inquiry.shared_move_in_date)])
    if (inquiry.shared_has_pets === true) details.push(['Pets', String(inquiry.shared_pet_details ?? '').trim() || 'yes'])
    if (inquiry.shared_has_pets === false) details.push(['Pets', 'none'])
    if (inquiry.shared_credit_score_range) details.push(['Credit score', readableCredit(inquiry.shared_credit_score_range)])
    const phone = inquiry.shared_phone ? String(inquiry.shared_phone).trim() : ''
    if (phone) details.push(['Phone', readablePhone(phone)])
  }
  const detailsHead = `What ${them} chose to share`
  const applicationShared = !isQuestion && inquiry.shared_application != null && typeof inquiry.shared_application === 'object'
  const applicationLine = `${cap(them)} shared ${sale ? 'an' : 'a rental'} application. Read it in your Inbox.`
  const kindLine = isQuestion ? `${cap(them)} asked a question.` : `${cap(them)} asked for a tour.`

  const html = leadShell({
    title: subject,
    preheader: preheaderOf(first, [{ body: message }], isQuestion ? heading : `${kindLine} ${times[0] || ''}`),
    body: leadHeading(heading)
      + leadFacts(bedsPart)
      + leadSmall(`${esc(kindLine)} ${leadLink(listingUrl, seeIt)}`)
      + leadMessage(message ? [{ body: message }] : [])
      + (isQuestion ? '' : leadRows([
        ['Tour', esc(how)],
        times.length
          ? [`Times that work for ${them}`, times.map(t => `<strong>${esc(t)}</strong>`).join('<br/>')]
          : ['When', esc(noTimes)],
        [detailsHead, details.map(([k, v]) => `${k}: ${esc(v)}`).join('<br/>')],
        ['Application', applicationShared ? esc(applicationLine) : ''],
      ]))
      + leadButton(leadsUrl, button)
      + leadSmall(esc(HIT_REPLY_LINE))
      + leadBlock({ url: inboxUrl, label: ALL_LEADS_BUTTON }),
    foot: [esc(sentBy), esc(COMPANY_FOOTER)],
  })

  const text = mailText([
    heading,
    bedsPart || null,
    kindLine, '',
    ...(message ? [message, ''] : []),
    ...(isQuestion ? [] : [
      `Tour: ${how}`, '',
      ...(times.length ? [`Times that work for ${them}:`, ...times] : [noTimes]), '',
      ...(details.length ? [detailsHead + ':', ...details.map(([k, v]) => `${k}: ${v}`), ''] : []),
      ...(applicationShared ? [applicationLine, ''] : []),
    ]),
    `${button}: ${leadsUrl}`,
    HIT_REPLY_LINE, '',
    `${ALL_LEADS_BUTTON}: ${inboxUrl}`,
    `${seeIt}: ${listingUrl}`, '',
    sentBy, COMPANY_FOOTER,
  ])

  return { subject, html, text }
}

function renderInquiryEmailsV1({ inquiry, listing, poster, renter, siteUrl }) {
  const isQuestion = inquiry.kind === 'question'
  const sale = listing.listing_type === 'sale'
  const role = sale ? 'buyer' : 'renter'
  // One line each: a line break saved in an address or a name must not
  // become a line of its own in the text part.
  const address = oneLine(listing.address, 120)
  const facts = homeFacts(listing)
  const factsPart = facts ? ` (${facts})` : ''
  const name = oneLine(renter.name, 80)
  const who = name || `A ${role} on Cuna`
  const first = firstNameOf(name)
  const them = first || `the ${role}`
  const theirs = them + "'s"
  const posterName = oneLine(poster.name, 80) || 'the listing agent'
  const message = String(inquiry.message ?? '').trim()
  const listingUrl = siteUrl + '/listing/' + listing.id
  const leadsUrl = siteUrl + '/inbox?tab=requests'
  const homeHtml = `<a href="${esc(listingUrl)}" style="color:#2C2420"><strong>${esc(address)}</strong></a>${esc(factsPart)}`
  // With no name on the profile: "Sent by Cuna for a renter." (or "a buyer").
  const sentBy = name ? `Sent by Cuna for ${name}.` : `Sent by Cuna for a ${role}.`
  const brokerFoot = [esc(sentBy), esc(COMPANY_FOOTER)]
  // The one button opens the lead in the agent's Inbox. One line under it:
  // replying to the email reaches the person (the Reply-To is their own
  // confirmed address).
  const leadButton = 'See this lead on Cuna'
  const replyLine = `Or just reply to this email. It goes straight to ${first || 'the ' + role}.`

  if (isQuestion) {
    // A question carries the message, the person's name and email, and the
    // listing. None of the shared_* details, whatever the row holds.
    const subject = questionSubject({ address, name })
    const brokerHtml = mailFrame(
      mailLabel(QUESTION_LABEL)
      + mailCard([['From', esc(who)], ['Cuna', homeHtml], ['Question', mailWords(message)]])
      + mailButton(leadsUrl, leadButton)
      + mailP(esc(replyLine)),
      brokerFoot,
    )
    const brokerText = mailText([
      QUESTION_LABEL, '',
      `From: ${who}`,
      `Cuna: ${address}${factsPart}`, '',
      'Question:',
      message, '',
      `${leadButton}: ${leadsUrl}`,
      replyLine, '',
      `The Cuna: ${listingUrl}`, '',
      sentBy, COMPANY_FOOTER,
    ])

    const sees = 'The agent sees your name, your email address and this question.'
    const next = 'Reply to this email to reach the agent.'
    const renterHtml = mailFrame(
      mailP(`Your question about ${homeHtml} is with ${esc(posterName)}.`)
      + mailQuote(message)
      + mailP(esc(sees))
      + mailP(esc(next))
      + mailP(`<span style="color:#6B5E57;font-size:13px">${esc(STAY_ALERT)}</span>`)
      + mailP(mailLink(listingUrl, 'See it on Cuna')),
      [esc(COMPANY_FOOTER)],
    )
    const renterText = mailText([
      `Your question about ${address}${factsPart} is with ${posterName}.`, '',
      message, '',
      sees, '',
      next, '',
      STAY_ALERT, '',
      `See it on Cuna: ${listingUrl}`, '',
      COMPANY_FOOTER,
    ])

    return {
      broker: { subject, html: brokerHtml, text: brokerText },
      renter: { subject: oneLine('Sent: your question about ' + address), html: renterHtml, text: renterText },
    }
  }

  const how = inquiry.tour_type === 'video' ? 'by video chat' : 'in person'
  // The times are short pieces of text, written by the person's own browser
  // in its own time zone ("Sat, Dec 19, 2:00 PM"). The row does not say which
  // zone, so they are printed exactly as saved and no zone is named.
  const times = timesOf(inquiry.preferred_times)
  const noTimes = `${cap(them)} did not pick a time. Reply with two or three that work for you.`

  // Only the shared_* columns of the row. A column that is empty is left out
  // entirely: no empty rows, no "N/A". Pet details show only with the pets
  // answer (one switch gates both).
  const details = []
  if (inquiry.shared_move_in_date) details.push(['Move-in', readableDate(inquiry.shared_move_in_date)])
  if (inquiry.shared_has_pets === true) details.push(['Pets', String(inquiry.shared_pet_details ?? '').trim() || 'yes'])
  if (inquiry.shared_has_pets === false) details.push(['Pets', 'none'])
  if (inquiry.shared_credit_score_range) details.push(['Credit score', readableCredit(inquiry.shared_credit_score_range)])
  const phone = inquiry.shared_phone ? String(inquiry.shared_phone).trim() : ''
  if (phone) details.push(['Phone', readablePhone(phone)])
  const detailsHead = `What ${them} chose to share:`
  // A yes/no only: the application itself never goes by email.
  const applicationShared = inquiry.shared_application != null && typeof inquiry.shared_application === 'object'
  const applicationLine = `${cap(them)} shared ${sale ? 'an' : 'a rental'} application. Read it in your Inbox.`

  const subject = tourSubject({ address, name, times: inquiry.preferred_times })
  const brokerHtml = mailFrame(
    mailLabel(TOUR_LABEL)
    + mailCard([
      ['From', esc(who)],
      ['Cuna', homeHtml],
      ['Tour', esc(cap(how))],
      times.length
        ? [`Times that work for ${them}`, times.map(t => `<strong>${esc(t)}</strong>`).join('<br/>')]
        : ['When', esc(noTimes)],
      [`${cap(theirs)} note`, message ? mailWords(message) : ''],
      [cap(detailsHead.replace(/:$/, '')), details.map(([k, v]) => `${k}: ${esc(v)}`).join('<br/>')],
      ['Application', applicationShared ? esc(applicationLine) : ''],
    ])
    + mailButton(leadsUrl, leadButton)
    + mailP(esc(replyLine)),
    brokerFoot,
  )
  const brokerText = mailText([
    TOUR_LABEL, '',
    `From: ${who}`,
    `Cuna: ${address}${factsPart}`,
    `Tour: ${cap(how)}`, '',
    ...(times.length ? [`Times that work for ${them}:`, ...times] : [noTimes]), '',
    ...(message ? [`${cap(theirs)} note:`, message, ''] : []),
    ...(details.length ? [cap(detailsHead), ...details.map(([k, v]) => `${k}: ${v}`), ''] : []),
    ...(applicationShared ? [applicationLine, ''] : []),
    `${leadButton}: ${leadsUrl}`,
    replyLine, '',
    `The Cuna: ${listingUrl}`, '',
    sentBy, COMPANY_FOOTER,
  ])

  // The person's own copy names WHAT was shared, never the values.
  const sharedNames = []
  if (inquiry.shared_move_in_date) sharedNames.push('move-in date')
  if (inquiry.shared_has_pets === true || inquiry.shared_has_pets === false) sharedNames.push('pets')
  if (inquiry.shared_credit_score_range) sharedNames.push('credit score range')
  if (phone) sharedNames.push('phone number')
  if (applicationShared) sharedNames.push('your application')
  const sees = 'The agent sees your name and your email address'
    + (sharedNames.length ? ', and what you chose to share: ' + sharedNames.join(', ') + '.' : '.')
  const asked = `You asked to see it ${how}.`
  const noTimesMine = 'You did not pick a time, so the agent was asked to offer some.'
  const next = 'Nothing is booked until you both agree on a time. Reply to this email to reach the agent.'
  const renterHtml = mailFrame(
    mailP(`Your tour request for ${homeHtml} is with ${esc(posterName)}.`)
    + mailP(esc(asked) + (times.length
      ? ' Times you offered:<br/>' + times.map(t => esc(t)).join('<br/>')
      : ' ' + esc(noTimesMine)))
    + (message ? mailP('Your note:') + mailQuote(message) : '')
    + mailP(esc(sees))
    + mailP(esc(next))
    + mailP(`<span style="color:#6B5E57;font-size:13px">${esc(STAY_ALERT)}</span>`)
    + mailP(mailLink(listingUrl, 'See it on Cuna')),
    [esc(COMPANY_FOOTER)],
  )
  const renterText = mailText([
    `Your tour request for ${address}${factsPart} is with ${posterName}.`, '',
    ...(times.length ? [`${asked} Times you offered:`, ...times] : [`${asked} ${noTimesMine}`]), '',
    ...(message ? ['Your note:', message, ''] : []),
    sees, '',
    next, '',
    STAY_ALERT, '',
    `See it on Cuna: ${listingUrl}`, '',
    COMPANY_FOOTER,
  ])

  return {
    broker: { subject, html: brokerHtml, text: brokerText },
    renter: { subject: oneLine('Sent: your tour request for ' + address), html: renterHtml, text: renterText },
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

// `part` is for the daily email budget's next-day send (flushInquiry()
// below): 'copy' sends the renter's copy alone, because the agent's email
// already went out. Left out, both go, the agent's first, as always.
async function emailClaimed({ caller, inquiry, inquiryId, part = 'both' }, { store, mail, env = process.env }) {
  const listing = inquiry.listing_id ? await store.listing(inquiry.listing_id) : null
  if (!listing || !listing.address) return no(422, 'no_listing', 'This Cuna can no longer be contacted')
  // The agent is the listing's own poster, and the row must name the same
  // one (that is who sees it in their Inbox).
  if (!listing.poster_id || inquiry.poster_id !== listing.poster_id) {
    return no(422, 'no_poster', 'This Cuna can no longer be contacted')
  }
  const poster = await store.profile(listing.poster_id)
  if (!poster?.email) return no(422, 'no_poster', 'This Cuna can no longer be contacted')
  // profiles.email is the address typed at sign-up. It gets mail only when
  // the poster's own sign-in record says that same address was confirmed, so
  // an account made with somebody else's address cannot be used to reach them.
  const posterSignIn = await store.signIn(listing.poster_id)
  if (!posterSignIn?.emailConfirmed || !sameAddress(posterSignIn.email, poster.email)) {
    return no(422, 'no_poster', 'This Cuna can no longer be contacted')
  }
  const me = await store.profile(caller.id)

  const emails = renderInquiryEmails({
    inquiry,
    listing,
    poster: { name: poster.name || '', email: poster.email },
    // An empty name stays empty here: the wording picks "A renter on Cuna" or,
    // for a home for sale, "A buyer on Cuna".
    renter: { name: String(me?.name || '').trim(), email: caller.email },
    siteUrl: baseUrl(env),
    // LEAD_EMAIL_V2: the agent's email in the new design. Unset, nothing changes.
    v2: leadEmailV2On(env),
  })

  // With INQUIRY_TEST_RECIPIENT set, both emails go to that one inbox.
  const testRecipient = env.INQUIRY_TEST_RECIPIENT
  const brokerTo = testRecipient || poster.email
  const renterTo = testRecipient || caller.email

  let brokerOk = part === 'copy'
  let duplicate = false
  if (part !== 'copy') try {
    const r = await mail.send({
      // "Jane Roe via Cuna": the agent sees a person's name in the inbox.
      // Reply-To is that person's own confirmed address, so "Reply to this
      // email" reaches them and nobody else.
      from: inquiryFrom(me?.name), to: [brokerTo], reply_to: caller.email,
      subject: emails.broker.subject, html: emails.broker.html, text: emails.broker.text,
    }, { idempotencyKey: inquiryEmailKey(inquiryId, 'agent'), email: { kind: 'inquiry_lead', ref: inquiryId } })
    // The daily email budget is full (api/_email-budget.js): nothing was
    // handed to the provider. The request is saved and the agent sees it on
    // Cuna now; the email goes out with tomorrow's daily job, and the
    // renter's copy with it. Said as it is: saved, not emailed yet.
    if (r?.held === true) return { status: 200, json: { ok: true, held: true, renterCopy: false } }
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
  let copyHeld = false
  try {
    const r = await mail.send({
      from: INQUIRY_FROM, to: [renterTo], reply_to: poster.email,
      subject: emails.renter.subject, html: emails.renter.html, text: emails.renter.text,
    }, { idempotencyKey: inquiryEmailKey(inquiryId, 'renter'), email: { kind: 'inquiry_copy', ref: inquiryId } })
    renterCopy = !!r?.ok
    // Held by the daily email budget: the copy goes out tomorrow.
    copyHeld = r?.held === true
  } catch (err) {
    console.error('Renter confirmation failed (agent email sent):', err?.message)
  }
  if (!renterCopy && !copyHeld) console.error('Renter confirmation failed (agent email sent)')
  return { status: 200, json: { ok: true, renterCopy, ...(copyHeld ? { copyHeld: true } : {}) } }
}

// The daily email budget's next-day send for one saved tour request or
// question (api/_email-flush.js). No caller and no age limit: the renter
// asked yesterday, the row is the proof, and the email is built from the
// rows exactly as it would have been then. Everything else is checked as
// always (the listing, its poster, the poster's confirmed address).
//   part  'both' (the agent's email was held, so nothing went) or 'copy'
// -> 'sent' | 'held' | 'nothing' | 'failed' (see flushHeld())
export async function flushInquiry({ inquiryId, part = 'both' }, { store, mail, env = process.env }) {
  if (!isUuid(inquiryId)) return 'nothing'
  const inquiry = await store.inquiry(inquiryId)
  if (!inquiry?.renter_id) return 'nothing'
  // The renter's own confirmed sign-in address, read now.
  const who = await store.signIn(inquiry.renter_id)
  if (!who?.email || !who.emailConfirmed) return 'nothing'
  const out = await emailClaimed(
    { caller: { id: inquiry.renter_id, email: who.email, emailConfirmed: true }, inquiry, inquiryId, part: part === 'copy' ? 'copy' : 'both' },
    { store, mail, env },
  )
  if (out.json?.held || (part === 'copy' && out.json?.copyHeld)) return 'held'
  if (out.status === 200) return part === 'copy' && out.json?.renterCopy === false ? 'failed' : 'sent'
  // The home or its poster is gone: there is nobody to email any more.
  if (out.status === 422) return 'nothing'
  return 'failed'
}
