// Run with any process time zone -- the point is that the answers do not move:
//   TZ=Asia/Tokyo node --test tests/nyTime.test.mjs
//   TZ=America/Los_Angeles node --test tests/nyTime.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { nyWallClockToIso, isoToNyFields, formatOpenHouse, openHouseDayTag, nyToday } from '../src/lib/nyTime.js'
import { makeBudget, nyDay, nyDayAfter } from '../api/_email-budget.js'
import { fakeEmailDb } from './email-budget-fakes.mjs'

const here = process.env.TZ || 'system default'

test(`poster in ${here} enters 12:00 PM on Oct 24 -> stored as 16:00Z (EDT) and shown as 12:00 PM New York`, () => {
  const iso = nyWallClockToIso('2026-10-24', '12:00')
  assert.equal(iso, '2026-10-24T16:00:00.000Z')
  const end = nyWallClockToIso('2026-10-24', '13:30')
  assert.equal(end, '2026-10-24T17:30:00.000Z')
  assert.equal(formatOpenHouse(iso, end), 'Sat, Oct 24 · 12:00–1:30 PM')
  assert.equal(openHouseDayTag(iso), 'Open house Sat')
})

test('winter: 12:00 PM on Jan 15 -> 17:00Z (EST)', () => {
  assert.equal(nyWallClockToIso('2026-01-15', '12:00'), '2026-01-15T17:00:00.000Z')
})

test('DST switch days land on the right side', () => {
  assert.equal(nyWallClockToIso('2026-03-08', '12:00'), '2026-03-08T16:00:00.000Z') // EDT begins 2am that day
  assert.equal(nyWallClockToIso('2026-11-01', '12:00'), '2026-11-01T17:00:00.000Z') // EST begins 2am that day
  assert.equal(nyWallClockToIso('2026-03-08', '01:30'), '2026-03-08T06:30:00.000Z') // still EST before the switch
})

test('editing round-trips through New York fields, not the local clock', () => {
  const iso = nyWallClockToIso('2026-10-24', '12:00')
  assert.deepEqual(isoToNyFields(iso), { date: '2026-10-24', time: '12:00' })
  assert.deepEqual(isoToNyFields('2026-01-15T17:00:00.000Z'), { date: '2026-01-15', time: '12:00' })
})

test('garbage in -> null, not a surprise date', () => {
  assert.equal(nyWallClockToIso('', '12:00'), null)
  assert.equal(nyWallClockToIso('2026-10-24', ''), null)
  assert.equal(nyWallClockToIso('24/10/2026', '12:00'), null)
})

// ---------------------------------------------------------------- the daily email budget
// Its day is a New York day (api/_email-budget.js), whatever clock the
// server keeps. These run under Tokyo, Los Angeles and UTC.
test(`the email budget's day in ${here}: midnight in New York is the boundary, winter and summer`, () => {
  // Winter (EST, UTC-5): the day turns at 05:00Z.
  assert.equal(nyDay('2026-12-30T04:59:59.999Z'), '2026-12-29')
  assert.equal(nyDay('2026-12-30T05:00:00.000Z'), '2026-12-30')
  // Summer (EDT, UTC-4): the day turns at 04:00Z.
  assert.equal(nyDay('2026-07-01T03:59:59.999Z'), '2026-06-30')
  assert.equal(nyDay('2026-07-01T04:00:00.000Z'), '2026-07-01')
  // A number of milliseconds works the same as a written time.
  assert.equal(nyDay(Date.parse('2026-12-30T04:59:59Z')), '2026-12-29')
  // New Year, read in New York and not in UTC.
  assert.equal(nyDay('2027-01-01T04:59:59Z'), '2026-12-31')
  assert.equal(nyDay('2027-01-01T05:00:00Z'), '2027-01-01')
  // The days the clocks change: still one calendar day each (23 and 25 hours long).
  assert.equal(nyDay('2026-03-08T04:59:59Z'), '2026-03-07')
  assert.equal(nyDay('2026-03-08T05:00:00Z'), '2026-03-08')
  assert.equal(nyDay('2026-03-09T03:59:59Z'), '2026-03-08')
  assert.equal(nyDay('2026-03-09T04:00:00Z'), '2026-03-09')
  assert.equal(nyDay('2026-11-01T03:59:59Z'), '2026-10-31')
  assert.equal(nyDay('2026-11-01T04:00:00Z'), '2026-11-01')
  assert.equal(nyDay('2026-11-02T04:59:59Z'), '2026-11-01')
  assert.equal(nyDay('2026-11-02T05:00:00Z'), '2026-11-02')
  assert.equal(nyDay('nonsense'), '')
})

test('the day after: plain calendar arithmetic, across a month, a year, a leap day and a clock change', () => {
  assert.equal(nyDayAfter('2026-12-29'), '2026-12-30')
  assert.equal(nyDayAfter('2026-12-31'), '2027-01-01')
  assert.equal(nyDayAfter('2027-02-28'), '2027-03-01')
  assert.equal(nyDayAfter('2028-02-28'), '2028-02-29')
  assert.equal(nyDayAfter('2026-03-07'), '2026-03-08')
  assert.equal(nyDayAfter('2026-11-01'), '2026-11-02')
  assert.equal(nyDayAfter('29/12/2026'), '')
})

test(`in ${here}: an email at 11:59 PM New York is counted on that day, one at midnight on the next, and a held one is due the next New York morning`, async () => {
  const clock = { t: Date.parse('2026-12-30T04:59:00Z') }   // 11:59 PM on 29 December in New York
  const now = () => clock.t
  const db = fakeEmailDb({ now })
  const budget = makeBudget({ EMAIL_BUDGET_ENABLED: 'true', EMAIL_DAILY_LIMIT: '1', EMAIL_LEAD_LIMIT: '1', EMAIL_OTHER_LIMIT: '1' }, { client: db, now })
  assert.equal((await budget.reserve({ kind: 'message_lead' })).decision, 'send')
  // The same day is full: the next one is held, for the 30th.
  const held = await budget.reserve({ kind: 'message_lead', ref: '66666666-6666-4666-8666-666666666666' })
  assert.deepEqual([held.decision, held.sendOn], ['held', '2026-12-30'])
  assert.deepEqual(await budget.held(), [])
  // One minute later it is the 30th in New York (still the 29th in Los
  // Angeles, already the afternoon of the 30th in Tokyo): a new day's count.
  clock.t += 60000
  assert.equal((await budget.held()).length, 1)
  assert.equal((await budget.reserve({ kind: 'message_lead' })).decision, 'send')
  assert.deepEqual(db.rows.map(r => [r.status, r.send_on]), [['reserved', '2026-12-29'], ['held', '2026-12-30'], ['reserved', '2026-12-30']])
  // An email handed over now for a later moment counts on the New York day of that moment.
  await budget.reserve({ kind: 'message_reply', sendAt: '2026-12-31T04:59:59Z' })
  await budget.reserve({ kind: 'message_reply', sendAt: '2026-12-31T05:00:00Z' })
  assert.deepEqual(db.calls.slice(-2).map(c => c.args.p_send_on), ['2026-12-30', '2026-12-31'])
})

test(`today's date is New York's, read in ${here}`, () => {
  assert.equal(nyToday(new Date('2026-12-30T04:59:00Z')), '2026-12-29')
  assert.equal(nyToday(new Date('2026-12-30T05:00:00Z')), '2026-12-30')
  assert.equal(nyToday(new Date('2026-07-01T03:59:00Z')), '2026-06-30')
  assert.match(nyToday(), /^\d{4}-\d{2}-\d{2}$/)
})
