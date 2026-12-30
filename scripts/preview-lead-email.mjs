// Writes sample lead emails (the LEAD_EMAIL_V2 design) to preview-emails/ so
// the design can be looked at in a browser before the flag goes on.
//   node scripts/preview-lead-email.mjs
// Nothing is sent and nothing is read from anywhere: every name, address and
// link below is made up. The folder ignores itself (its own .gitignore file,
// written here), so the previews are never committed and the project's
// .gitignore is not touched.
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { renderMessageEmail } from '../api/_messaging.js'
import { renderOutsideLeadEmail } from '../api/_outside.js'
import { renderInquiryEmails } from '../api/_inquiry.js'

const SITE = 'https://hellocuna.com'
const CONV = '66666666-6666-4666-8666-666666666666'
const at = (iso) => ({ created_at: iso })
const rental = { id: '44444444-4444-4444-8444-444444444444', address: '123 Main St #4B', bedrooms: 2, price: 3200, listing_type: 'rental' }
const sale = { id: '44444444-4444-4444-8444-444444444445', address: '9 Park Pl #2', bedrooms: 3, price: 850000, listing_type: 'sale' }
const message = { thread: { threadUrl: `${SITE}/inbox/${CONV}`, inboxUrl: `${SITE}/inbox`, unsubscribe: `${SITE}/api/messages?u=sample&t=sample`, replyMode: 'thread' } }
const outside = {
  listing: { url: 'https://streeteasy.com/building/1-example-street/3a', site: 'StreetEasy', beds: '2 bed', area: 'Astoria' },
  stopUrl: `${SITE}/api/messages?stop=sample&t=sample`,
  replyTo: 'o.0123456789abcdef0123456789abcdef.a.0123456789abcdef01234567@leads.hellocuna.com',
  sourceSite: 'Example Realty', brokersUrl: `${SITE}/for-brokers`,
}
const people = { poster: { name: 'Paula Poster', email: 'paula@brokerage.example' }, renter: { name: 'Rita Renter', email: 'rita@example.com' } }
const tour = {
  id: '55555555-5555-4555-8555-555555555555', kind: 'tour', tour_type: 'in_person',
  preferred_times: ['Sat, Jan 9, 2:00 PM', 'Sun, Jan 10, 11:30 AM'], message: 'Is the roof open to tenants?',
  shared_phone: '+12125550142', shared_move_in_date: '2027-02-01', shared_has_pets: true, shared_pet_details: 'One calm cat',
  shared_credit_score_range: null,
}
export const HOSTILE_NAME = '<script>alert("x")</script> O\'Brien'
export const HOSTILE_TEXT = 'Hi "there" <script>alert(\'x\')</script>\n<b onmouseover="x()">bold</b> & more\nThanks'

// -> [{ file, what, subject, html, text }]
export function buildPreviews() {
  const out = []
  const add = (file, what, mail) => out.push({ file, what, ...mail })

  add('cuna-poster-rental', 'A message to an agent on Cuna, about a rental (the renter shares a move-in date)', renderMessageEmail({
    ...message.thread, v2: true, to: 'poster', listing: rental, senderName: 'Jane Roe', moveIn: '2027-02-01',
    messages: [{ body: 'Hi, is this still available?\nI could come by on Saturday morning.', ...at('2027-01-05T15:00:00Z') }],
  }))
  add('cuna-poster-sale', 'A message to an agent on Cuna, about a home for sale (two messages in one email)', renderMessageEmail({
    ...message.thread, v2: true, to: 'poster', listing: sale, senderName: 'Jane Roe',
    messages: [
      { body: 'Hello, I would like to see this one.', ...at('2027-01-05T15:00:00Z') },
      { body: 'Is there an open house this weekend?', ...at('2027-01-05T15:01:30Z') },
    ],
  }))
  add('outside-agent-with-claim', 'First email to an agent who is not on Cuna, with the claim link', renderOutsideLeadEmail({
    ...outside, v2: true, kind: 'rent', renterName: 'Sam Smith', claimUrl: `${SITE}/claim#t=sample`,
    messages: [{ body: 'Hi, is the 2 bed still available?\nI am looking to move in February.', ...at('2027-01-05T15:00:00Z') }],
  }))
  add('outside-agent-without-claim', 'First email to an agent who is not on Cuna, claim feature off (the button opens /for-brokers); a home for sale', renderOutsideLeadEmail({
    ...outside, v2: true, kind: 'sale', renterName: 'Sam Smith',
    listing: { ...outside.listing, area: '350 W 42nd St Apt 12B' },
    messages: [{ body: 'Hello, could I see this home next week?', ...at('2027-01-05T15:00:00Z') }],
  }))
  add('tour-request', 'A tour request to an agent on Cuna', renderInquiryEmails({ ...people, inquiry: tour, listing: rental, siteUrl: SITE, v2: true }).broker)
  add('question', 'A question to an agent on Cuna', renderInquiryEmails({
    ...people, listing: rental, siteUrl: SITE, v2: true,
    inquiry: { ...tour, kind: 'question', tour_type: null, preferred_times: null, message: 'Is the laundry in the building?\nAnd is there a bike room?' },
  }).broker)

  // The same six shapes with a name and a message that try to be HTML. In a
  // browser these must show the angle brackets as text and run nothing.
  add('hostile-cuna-poster', 'A hostile name and message, to an agent on Cuna', renderMessageEmail({
    ...message.thread, v2: true, to: 'poster', listing: { ...rental, address: HOSTILE_NAME }, senderName: HOSTILE_NAME, moveIn: '2027-02-01',
    messages: [{ body: HOSTILE_TEXT, ...at('2027-01-05T15:00:00Z') }],
  }))
  add('hostile-outside-agent', 'A hostile name, message and labels, to an agent who is not on Cuna', renderOutsideLeadEmail({
    ...outside, v2: true, kind: 'rent', renterName: HOSTILE_NAME, claimUrl: `${SITE}/claim#t=sample`, sourceSite: '<b>Site</b> "x"',
    listing: { ...outside.listing, site: '<b>Site</b>', beds: '<i>2 bed</i>', area: '"Astoria" <x>' },
    messages: [{ body: HOSTILE_TEXT, ...at('2027-01-05T15:00:00Z') }],
  }))
  add('hostile-tour-request', 'A hostile name, note, time and pet details, in a tour request', renderInquiryEmails({
    poster: people.poster, renter: { name: HOSTILE_NAME, email: 'rita@example.com' }, siteUrl: SITE, v2: true,
    listing: { ...rental, address: HOSTILE_NAME },
    inquiry: { ...tour, message: HOSTILE_TEXT, preferred_times: ['<b>Sat</b> "2 PM"'], shared_pet_details: '<i>cat</i>' },
  }).broker)
  return out
}

const README = (list) => `Lead email previews (the LEAD_EMAIL_V2 design)

Made by: node scripts/preview-lead-email.mjs
Open any .html file in a browser. The .txt file next to it is the plain-text
part of the same email. Every name, address and link is made up; nothing here
was sent to anybody.

This folder is not committed: the file .gitignore in this folder holds the one
line "*", which tells git to leave everything in here alone.

${list.map(p => `${p.file}.html\n  ${p.what}\n  Subject: ${p.subject}`).join('\n\n')}
`

export function writePreviews(dir = fileURLToPath(new URL('../preview-emails/', import.meta.url))) {
  const list = buildPreviews()
  mkdirSync(dir, { recursive: true })
  writeFileSync(dir + '/.gitignore', '*\n')
  for (const p of list) {
    writeFileSync(`${dir}/${p.file}.html`, p.html)
    writeFileSync(`${dir}/${p.file}.txt`, `Subject: ${p.subject}\n\n${p.text}\n`)
  }
  writeFileSync(dir + '/README.txt', README(list))
  return { dir, files: list.map(p => p.file) }
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const { dir, files } = writePreviews()
  console.log(`${files.length} emails written to ${dir}`)
  for (const f of files) console.log('  ' + f + '.html')
}
