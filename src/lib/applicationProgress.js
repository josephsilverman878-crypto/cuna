// The sections of the renter's application and how many are filled in.
// Pure (tests/listings-renter-tools.test.mjs). Used by /application (the
// progress bar and the ticks) and by Profile ("3 of 4 sections filled in"),
// so the two always count the same way. Nothing is required: `done` only
// drives the count.

const filled = (v) => v !== '' && v !== null && v !== undefined && String(v).trim() !== ''

// In order. `optional` sections show a tick when filled but are not counted.
export const APPLICATION_SECTIONS = [
  { id: 'work', name: 'Work', done: a => filled(a.employer) && filled(a.annual_income) },
  { id: 'move', name: 'Move', done: a => filled(a.move_in_date) },
  { id: 'references', name: 'References', done: a => (a.references_list || []).some(r => filled(r?.name)) },
  { id: 'documents', name: 'Documents', done: a => (a.documents || []).length > 0 },
  { id: 'notes', name: 'Notes', optional: true, done: a => filled(a.notes) },
]

// { done, total, percent, started }. No application yet is 0 of 4.
export function applicationProgress(app) {
  const counted = APPLICATION_SECTIONS.filter(s => !s.optional)
  const a = app || {}
  const done = counted.filter(s => s.done(a)).length
  return {
    done,
    total: counted.length,
    percent: Math.round((done / counted.length) * 100),
    started: Boolean(app),
  }
}

// What Profile says under "Rental application".
export function applicationProgressText(app) {
  const p = applicationProgress(app)
  if (!p.started) return 'Not started yet'
  if (p.done === p.total) return 'All sections filled in'
  return `${p.done} of ${p.total} sections filled in`
}
