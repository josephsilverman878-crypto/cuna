// The sample inputs behind tests/lead-email.test.mjs. One list, used twice:
// once (before the lead email was redesigned) to write the snapshot of what
// every email looked like, tests/fixtures/lead-email-v1.json, and on every
// test run since to prove that with LEAD_EMAIL_V2 unset each email is still
// byte for byte that snapshot. Not a test file itself (no .test. in its name).

export const HOSTILE_NAME = '<script>alert("x")</script> O\'Brien'
export const HOSTILE_TEXT = 'Hi "there" <script>alert(\'x\')</script>\n<img src=x onerror=alert(1)> & more\nThanks'

const T1 = '2026-12-08T15:00:00Z'
const T2 = '2026-12-08T15:01:30Z'
const rental = { id: '44444444-4444-4444-8444-444444444444', address: '123 Main St #4B', bedrooms: 2, price: 3200, listing_type: 'rental' }
const sale = { ...rental, address: '9 Park Pl #2', bedrooms: 3, price: 850000, listing_type: 'sale' }
const studio = { ...rental, bedrooms: 0 }
const bare = { ...rental, bedrooms: null, price: null }
const one = [{ body: 'Hi, is this still available?\nI could come by on Saturday.', created_at: T1 }]
const two = [...one, { body: 'Also, are cats OK?', created_at: T2 }]
const hostile = [{ body: HOSTILE_TEXT, created_at: T1 }]
const msgBase = { threadUrl: 'https://hellocuna.com/inbox/66666666-6666-4666-8666-666666666666', unsubscribe: 'https://hellocuna.com/api/messages?u=u1&t=sig' }

const web = { url: 'https://streeteasy.com/building/1-example-street/3a?utm_source=x', site: 'StreetEasy', beds: '2 bed', area: 'Astoria' }
const webAddress = { ...web, area: '350 W 42nd St Apt 12B' }
const webStudio = { ...web, beds: 'Studio', area: '' }
const typed = { url: 'https://hellocuna.com/found/abc123', site: 'another site', beds: '', area: '21-45 31st St' }
const typedBare = { ...typed, area: '' }
const outBase = { stopUrl: 'https://hellocuna.com/api/messages?stop=a1&t=sig', replyTo: 'o.0123456789abcdef0123456789abcdef.a.0123456789abcdef01234567@leads.hellocuna.com' }
const CLAIM = 'https://hellocuna.com/claim#t=c1.abc.def'

const tour = {
  id: '55555555-5555-4555-8555-555555555555', kind: 'tour', tour_type: 'video',
  preferred_times: ['Sat, Dec 19, 2:00 PM', 'Sun, Dec 20, 11:30 AM'], message: 'Is the roof open?',
  shared_phone: null, shared_move_in_date: null, shared_has_pets: null, shared_pet_details: null, shared_credit_score_range: null,
}
const tourFull = {
  ...tour, tour_type: 'in_person', shared_phone: '+12125550142', shared_move_in_date: '2027-02-01', shared_has_pets: true,
  shared_pet_details: 'One calm cat', shared_credit_score_range: '700_749', shared_application: { any: 1 },
}
const question = { ...tour, kind: 'question', tour_type: null, preferred_times: null, message: 'Is the laundry in the building?\nAnd is there a bike room?' }
const inqBase = { poster: { name: 'Paula Poster', email: 'paula@brokerage.example' }, renter: { name: 'Rita Renter', email: 'rita@example.com' }, siteUrl: 'https://hellocuna.com' }

// name -> what the renderer answered. `extra` is spread into every call's
// arguments, so the test can ask for the same emails with the flag named
// (off) as well as left out.
export function renderSamples({ messaging, outside, inquiry }, extra = {}) {
  const out = {}
  const msg = (name, args) => { out['message/' + name] = messaging.renderMessageEmail({ ...msgBase, ...args, ...extra }) }
  msg('poster-thread', { to: 'poster', listing: rental, senderName: 'Jane Roe', messages: one, replyMode: 'thread' })
  msg('poster-direct', { to: 'poster', listing: rental, senderName: 'Jane Roe', messages: one, replyMode: 'direct' })
  msg('poster-app', { to: 'poster', listing: rental, senderName: 'Jane Roe', messages: one, replyMode: 'app' })
  msg('poster-burst', { to: 'poster', listing: studio, senderName: 'Dr. Jane Roe', messages: two, replyMode: 'thread' })
  msg('poster-sale', { to: 'poster', listing: sale, senderName: 'Jane Roe', messages: one, replyMode: 'thread' })
  msg('poster-sale-nameless', { to: 'poster', listing: sale, senderName: '', messages: one, replyMode: 'direct' })
  msg('poster-bare', { to: 'poster', listing: bare, senderName: '', messages: one, replyMode: 'app' })
  msg('poster-no-listing', { to: 'poster', listing: null, senderName: 'Jane Roe', messages: one, replyMode: 'thread' })
  msg('poster-hostile', { to: 'poster', listing: { ...rental, address: HOSTILE_NAME }, senderName: HOSTILE_NAME, messages: hostile, replyMode: 'thread' })
  msg('renter-thread', { to: 'renter', listing: rental, senderName: 'Pat Poster', messages: one, replyMode: 'thread' })
  msg('renter-direct', { to: 'renter', listing: rental, senderName: 'Pat Poster', messages: two, replyMode: 'direct' })
  msg('renter-app-nameless', { to: 'renter', listing: bare, senderName: '', messages: one, replyMode: 'app' })
  msg('renter-hostile', { to: 'renter', listing: sale, senderName: HOSTILE_NAME, messages: hostile, replyMode: 'thread' })
  out['message/subject-poster'] = messaging.messageSubject({ to: 'poster', listing: rental, senderName: 'Jane Roe', ...extra })
  out['message/subject-poster-bare'] = messaging.messageSubject({ to: 'poster', listing: bare, senderName: '', ...extra })
  out['message/subject-renter'] = messaging.messageSubject({ to: 'renter', listing: rental, senderName: 'Pat Poster', ...extra })
  out['message/rejection-note'] = messaging.renderRejectionNote({ inboxUrl: 'https://hellocuna.com/inbox' })

  const lead = (name, args) => { out['outside/' + name] = outside.renderOutsideLeadEmail({ ...outBase, ...args, ...extra }) }
  lead('first-claim', { renterName: 'Sam Smith', messages: one, listing: web, claimUrl: CLAIM })
  lead('first-no-claim', { renterName: 'Sam Smith', messages: one, listing: web })
  lead('first-bad-claim', { renterName: 'Sam Smith', messages: one, listing: web, claimUrl: 'javascript:alert(1)' })
  lead('address', { renterName: 'Sam Smith', messages: one, listing: webAddress })
  lead('studio-no-area', { renterName: 'Sam Smith', messages: two, listing: webStudio })
  lead('typed', { renterName: 'Sam Smith', messages: one, listing: typed })
  lead('typed-bare-nameless', { renterName: '', messages: one, listing: typedBare })
  lead('no-reply-address', { renterName: 'Sam Smith', messages: one, listing: web, replyTo: '' })
  lead('hostile', { renterName: HOSTILE_NAME, messages: hostile, listing: { ...web, site: '<b>Site</b>', beds: '<i>2 bed</i>', area: '"Astoria" <x>' }, claimUrl: CLAIM })
  out['outside/subject'] = outside.outsideSubject(web, 'Sam Smith', ...(Object.keys(extra).length ? [extra] : []))
  out['outside/subject-typed'] = outside.outsideSubject(typedBare, '', ...(Object.keys(extra).length ? [extra] : []))
  const back = (name, args) => { out['outside-reply/' + name] = outside.renderOutsideReplyEmail({ threadUrl: msgBase.threadUrl, unsubscribe: msgBase.unsubscribe, ...args }) }
  back('web', { agentName: 'Jane Roe', messages: one, listing: web })
  back('typed', { agentName: '', messages: two, listing: typedBare })
  back('hostile', { agentName: HOSTILE_NAME, messages: hostile, listing: web })

  const inq = (name, args) => {
    const r = inquiry.renderInquiryEmails({ ...inqBase, ...args, ...extra })
    out['inquiry/' + name + '/agent'] = r.broker
    out['inquiry/' + name + '/renter'] = r.renter
  }
  inq('tour', { inquiry: tour, listing: rental })
  inq('tour-full', { inquiry: tourFull, listing: rental })
  inq('tour-no-times-sale', { inquiry: { ...tour, preferred_times: [], message: '' }, listing: sale })
  inq('tour-nameless', { inquiry: tour, listing: bare, renter: { name: '', email: 'rita@example.com' } })
  inq('question', { inquiry: question, listing: rental })
  inq('question-sale', { inquiry: question, listing: sale })
  inq('hostile', { inquiry: { ...tourFull, message: HOSTILE_TEXT, preferred_times: ['<b>Sat</b>'], shared_pet_details: '<i>cat</i>' }, listing: { ...rental, address: HOSTILE_NAME }, renter: { name: HOSTILE_NAME, email: 'rita@example.com' }, poster: { name: HOSTILE_NAME, email: 'p@example.com' } })
  inq('question-hostile', { inquiry: { ...question, message: HOSTILE_TEXT }, listing: { ...rental, address: HOSTILE_NAME }, renter: { name: HOSTILE_NAME, email: 'rita@example.com' } })
  return out
}
