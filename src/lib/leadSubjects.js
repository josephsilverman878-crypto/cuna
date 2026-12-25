// The subject lines of the two lead emails an agent on Cuna gets: a tour
// request and a question. One definition, used by the server when it sends
// the email (api/_inquiry.js) and by the "Email" link in the Inbox
// (src/lib/leads.js), so a reply started from Cuna carries the same subject
// as the email it answers.
//
// Pure, no imports, so it runs in the browser, on the server and in the
// tests (tests/inquiry-email.test.mjs).
//
//   Tour request: 123 Main St #4B · Jane Roe · Tue, Dec 22, 6:00 PM (+2 more)
//   Tour request: 123 Main St #4B · Jane Roe
//   Question about 123 Main St #4B from Jane Roe
//
// The home comes first: an agent reading a list of subjects sees which
// listing it is before anything else.

export const SUBJECT_MAX = 200

// A subject is one line of ordinary text, and not an endless one: every
// control character and line separator becomes a space.
export function oneLine(v, max = SUBJECT_MAX) {
  return String(v ?? '')
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ')
    .replace(/\s{2,}/g, ' ').trim().slice(0, max)
}

// The times as the renter's browser saved them: short pieces of text. They
// are printed as they are. Anything that is not text is left out.
export function timesOf(preferredTimes) {
  const list = Array.isArray(preferredTimes) ? preferredTimes : []
  return list.filter(t => typeof t === 'string' && t.trim()).slice(0, 5).map(t => oneLine(t, 80))
}

// The parts are capped one by one, so a very long name can never push the
// address or the time out of the subject. The caps add up to SUBJECT_MAX
// exactly (14 + 80 + 3 + 50 + 3 + 40 + 10), so the last slice never cuts.
export function tourSubject({ address, name, times }) {
  const list = timesOf(times)
  const when = list.length ? oneLine(list[0], 40) + (list.length > 1 ? ` (+${list.length - 1} more)` : '') : ''
  const home = oneLine(address, 80) || 'your listing'
  return oneLine(['Tour request: ' + home, oneLine(name, 50), when].filter(Boolean).join(' · '))
}

export function questionSubject({ address, name }) {
  const who = oneLine(name, 60)
  return oneLine('Question about ' + (oneLine(address, 90) || 'your listing') + (who ? ' from ' + who : ''))
}
