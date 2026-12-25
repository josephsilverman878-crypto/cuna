// The tour requests and questions a renter sent, listed in the renter's
// Inbox above their updates: the rules (src/lib/mySearch.js) and how the
// section is put together (src/components/inbox/RequestsSection.jsx).
// No browser, no network.  Run: npm run test:design
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { ROUTES } from '../src/lib/nav.js'
import * as mySearch from '../src/lib/mySearch.js'
import {
  REQUEST_COLUMNS, HOME_COLUMNS, inNewYorkZone, HUB_ROWS, myRequests, parseRequestTime, requestTimes,
  requestKindLabel, sentLabel, sortRequests,
} from '../src/lib/mySearch.js'

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')

test('requests are read with safe columns only, the caller\'s own, newest first', async () => {
  assert.doesNotMatch(REQUEST_COLUMNS, /shared_|status|poster_id|\*/)
  const calls = []
  const q = {
    from(t) { calls.push(['from', t]); return q },
    select(c) { calls.push(['select', c]); return q },
    eq(k, v) { calls.push(['eq', k, v]); return q },
    order(k, o) { calls.push(['order', k, o]); return q },
    limit(n) { calls.push(['limit', n]); return Promise.resolve({ data: [{ id: 1 }], error: null }) },
  }
  const out = await myRequests(q, 'u1')
  assert.deepEqual(out, { data: [{ id: 1 }], error: null })
  assert.deepEqual(calls[0], ['from', 'inquiries'])
  assert.deepEqual(calls[2], ['eq', 'renter_id', 'u1'])
  assert.deepEqual(calls[3], ['order', 'created_at', { ascending: false }])
  // A failed read hands the error back (the page then hides the section).
  const bad = { ...q, limit: () => Promise.resolve({ data: null, error: { code: '42501' } }) }
  bad.from = () => bad; bad.select = () => bad; bad.eq = () => bad; bad.order = () => bad
  const res = await myRequests(bad, 'u1')
  assert.equal(res.error.code, '42501')
  assert.deepEqual(res.data, [])
  assert.deepEqual(await myRequests(q, null), { data: [], error: null })
})

test('a saved tour time is read as a New York time, with the year from the weekday', () => {
  // Sent Dec 12, 2026; "Sat, Dec 19, 2:00 PM" is Saturday Dec 19, 2026, 2 PM EST.
  assert.equal(parseRequestTime('Sat, Dec 19, 2:00 PM', '2026-12-12T15:00:00Z').toISOString(), '2026-12-19T19:00:00.000Z')
  // The narrow space browsers put before PM.
  assert.equal(parseRequestTime('Sat, Dec 19, 2:00 PM', '2026-12-12T15:00:00Z').toISOString(), '2026-12-19T19:00:00.000Z')
  // Across the new year: sent in December, asked for a Saturday in January 2027.
  assert.equal(parseRequestTime('Sat, Jan 2, 11:30 AM', '2026-12-28T15:00:00Z').toISOString(), '2027-01-02T16:30:00.000Z')
  // Summer time: EDT is UTC-4.
  assert.equal(parseRequestTime('Fri, Jul 10, 12:00 PM', '2026-07-01T15:00:00Z').toISOString(), '2026-07-10T16:00:00.000Z')
  // 12 AM is midnight.
  assert.equal(parseRequestTime('Sun, Dec 20, 12:15 AM', '2026-12-12T15:00:00Z').toISOString(), '2026-12-20T05:15:00.000Z')
  // A weekday that fits neither year, nonsense, and a date that does not exist.
  assert.equal(parseRequestTime('Mon, Dec 19, 2:00 PM', '2026-12-12T15:00:00Z'), null)
  assert.equal(parseRequestTime('whenever works', '2026-12-12T15:00:00Z'), null)
  assert.equal(parseRequestTime('Feb 30, 2:00 PM', '2026-12-12T15:00:00Z'), null)
  assert.equal(parseRequestTime('', '2026-12-12T15:00:00Z'), null)
})

test('request times: upcoming or passed; words kept when unreadable', () => {
  const row = { created_at: '2026-12-12T15:00:00Z', preferred_times: ['Sat, Dec 19, 2:00 PM', 'Mon, Dec 14, 9:00 AM', 'after work', null] }
  const now = new Date('2026-12-18T12:00:00Z')
  const t = requestTimes(row, now)
  assert.equal(t.length, 3)
  assert.equal(t[0].upcoming, true)
  assert.equal(t[1].upcoming, false)
  assert.equal(t[2].at, null)
  assert.equal(t[2].text, 'after work')
  assert.deepEqual(requestTimes({ preferred_times: null }), [])
})

test('requests with a time still to come go first, soonest first', () => {
  const now = new Date('2026-12-18T12:00:00Z')
  const rows = [
    { id: 'old', created_at: '2026-12-01T15:00:00Z', preferred_times: ['Wed, Dec 2, 2:00 PM'] },
    { id: 'later', created_at: '2026-12-10T15:00:00Z', preferred_times: ['Tue, Dec 22, 2:00 PM'] },
    { id: 'q', kind: 'question', created_at: '2026-12-15T15:00:00Z', preferred_times: [] },
    { id: 'soon', created_at: '2026-12-11T15:00:00Z', preferred_times: ['Sat, Dec 19, 2:00 PM'] },
  ]
  assert.deepEqual(sortRequests(rows, now).map(r => r.id), ['soon', 'later', 'q', 'old'])
})

test('labels: what was sent and when', () => {
  assert.equal(requestKindLabel({ kind: 'question' }), 'Question')
  assert.equal(requestKindLabel({ kind: 'tour', tour_type: 'video' }), 'Tour request, video chat')
  assert.equal(requestKindLabel({ kind: 'tour', tour_type: 'in_person' }), 'Tour request, in person')
  assert.equal(requestKindLabel({}), 'Tour request')
  assert.equal(sentLabel('2026-12-12T15:00:00Z', new Date('2026-12-18T12:00:00Z')), 'Sent Dec 12')
  assert.equal(sentLabel('2025-12-12T15:00:00Z', new Date('2026-12-18T12:00:00Z')), 'Sent Dec 12, 2025')
  assert.equal(sentLabel('nope'), '')
})

test('home columns and the New York zone check for Add to calendar', () => {
  assert.equal(HOME_COLUMNS, 'id, address, city, photos')
  assert.doesNotMatch(HOME_COLUMNS, /\*/)
  assert.equal(inNewYorkZone('America/New_York'), true)
  assert.equal(inNewYorkZone('America/Los_Angeles'), false)
  assert.equal(inNewYorkZone(''), false)
  assert.equal(typeof inNewYorkZone(), 'boolean')
})

test('the section: in the renter\'s Inbox above the updates, read-only, Add to calendar per upcoming time', () => {
  const inbox = read('src/pages/Inbox.jsx')
  assert.match(inbox, /<RequestsSection userId=\{user\.id\} title="Tour requests and questions" \/>\s*<UpdatesList updates=\{updates\} renter \/>/)
  assert.equal((inbox.match(/<RequestsSection /g) || []).length, 1)
  // Not on Saved, and the old file is gone.
  assert.doesNotMatch(read('src/pages/SwipeHistory.jsx'), /RequestsSection/)
  assert.equal(existsSync(new URL('../src/components/saved/SearchActivity.jsx', import.meta.url)), false)
  assert.equal(mySearch.hubConversations, undefined, 'the Inbox itself lists conversations')
  assert.equal(HUB_ROWS, 3)
  const act = read('src/components/inbox/RequestsSection.jsx')
  // Reads only: no insert, update, delete or fetch; the one rpc is the listing page's own read.
  assert.doesNotMatch(act, /\.insert\(|\.update\(|\.delete\(|\.upsert\(|fetch\(|supabase\.from\(/)
  assert.deepEqual([...act.matchAll(/\.rpc\('([a-z_]+)'/g)].map(m => m[1]), ['get_listing_public'])
  assert.match(act, /myRequests\(supabase, userId\)/)
  assert.match(act, /\{t\.upcoming && listing && calendarOk && \(\s*<AddToCalendar/)
  // A failed homes read says nothing about the homes; "no longer listed"
  // only after a read that worked, and that row has no link.
  assert.match(act, /setHomesFailed\(true\)/)
  assert.match(act, /Details of this Cuna didn't load/)
  assert.match(act, /const gone = !listing && !failed/)
  // A home that left the market still shows its address, with a status word.
  assert.match(act, /const missing = ids\.filter\(id => !found\.has\(String\(id\)\)\)\.slice\(0, 20\)/)
  assert.match(act, /off_market: 'Off the market', rented: 'Rented', sold: 'Sold'/)
  // Only the columns the row and the calendar event need.
  assert.match(act, /listingsByIds\(supabase, ids, HOME_COLUMNS\)/)
  // No promise that the agent answers, or how.
  assert.doesNotMatch(act, /answers by email|will (reply|answer)/)
  // A failed requests read hides the section; it never says "none".
  assert.match(act, /if \(error\) \{ console\.error\('Tour requests did not load:', error\); return \}/)
  assert.match(act, /if \(!rows \|\| rows\.length === 0\) return null/)
  // The rows show only with their homes: set on each of the three ways out,
  // never before the homes are read (a row would say "no longer listed").
  assert.equal((act.match(/setRows\(data\)/g) || []).length, 3)
  assert.ok(act.indexOf('setRows(data)') > act.indexOf('const ids = '))
  assert.match(act, /setHomes\(found\)\s*setRows\(data\)/)
  assert.doesNotMatch(act, /—/)
  const css = read('src/messaging.css')
  const hub = css.slice(css.indexOf('.ms-hub {'))
  assert.ok(hub.length > 100)
  assert.doesNotMatch(hub, /#[0-9a-fA-F]{3,8}\b|rgba?\(|(?<!\b1)px/)
  assert.doesNotMatch(css, /br-hub|br-req/)
  // After a request is sent, one button opens the Inbox section that lists it.
  const tour = read('src/components/RequestTour.jsx')
  assert.match(tour, /<Button variant="secondary" onClick=\{\(\) => \{ onClose\?\.\(\); navigate\(ROUTES\.updates\) \}\}>Open Inbox<\/Button>/)
  assert.equal(ROUTES.updates, '/inbox?tab=updates')
  // A time that has already gone by is not added and not sent.
  assert.match(tour, /if \(!draft \|\| draftBad \|\| isPast\(draft\) \|\| chosen\.length >= MAX_TIMES\) return/)
  assert.match(tour, /if \(draftBad \|\| \(draft && isPast\(draft\)\)\) \{/)
  assert.match(tour, /if \(chosen\.some\(isPast\)\) \{/)
  assert.match(tour, /min=\{localNow\(\)\}/)
  assert.match(tour, /'Pick a time in the future\.'/)
  assert.doesNotMatch(tour.slice(tour.indexOf('function localNow'), tour.indexOf('// onSent')), /toISOString/)
})
