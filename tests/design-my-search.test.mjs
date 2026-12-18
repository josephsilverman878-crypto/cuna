// Saved as a renter's one place to keep track of the search: the sections
// and their names (src/lib/nav.js), the rules for conversations and tour
// requests (src/lib/mySearch.js), and how the page is put together.
// No browser, no network.  Run: npm run test:design
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DEST, ROUTES, tabItems, savedSections, savedSubtitle } from '../src/lib/nav.js'
import {
  REQUEST_COLUMNS, HOME_COLUMNS, inNewYorkZone, HUB_ROWS, myRequests, hubConversations, parseRequestTime, requestTimes,
  requestKindLabel, sentLabel, sortRequests,
} from '../src/lib/mySearch.js'

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')

test('Saved keeps its one-word name and the tab bar stays four items', () => {
  assert.equal(DEST.saved.label, 'Saved')
  assert.equal(DEST.saved.path, ROUTES.saved)
  assert.equal(tabItems({ role: 'renter', messaging: true, chat: true }).length, 4)
})

test('sections in order; Messages only with messaging on, and it opens the Inbox', () => {
  assert.deepEqual(savedSections({ messaging: true }).map(s => s.key), ['requests', 'messages', 'homes', 'recent'])
  assert.deepEqual(savedSections({ messaging: false }).map(s => s.key), ['requests', 'homes', 'recent'])
  const msg = savedSections({ messaging: true }).find(s => s.key === 'messages')
  assert.equal(msg.more.path, ROUTES.inbox)
  // The page never names a feature that is off.
  assert.doesNotMatch(savedSubtitle({ messaging: false }), /message/i)
  assert.match(savedSubtitle({ messaging: true }), /messages/)
  for (const s of [...savedSections({ messaging: true }).map(x => x.label), savedSubtitle({ messaging: true }), savedSubtitle()]) {
    assert.doesNotMatch(s, /—|broker|agent|AI|\$|fee|free/i, s)
  }
})

test('conversations: unread first, then newest first, a few rows', () => {
  const rows = [
    { id: 'a', unread: false, last_message_at: '2026-12-10T10:00:00Z' },
    { id: 'b', unread: true, last_message_at: '2026-12-01T10:00:00Z' },
    { id: 'c', unread: false, last_message_at: '2026-12-12T10:00:00Z' },
    { id: 'd', unread: true, last_message_at: '2026-12-05T10:00:00Z' },
    { id: 'e', outside: true, unread: false, last_message_at: '2026-12-11T10:00:00Z' },
  ]
  assert.deepEqual(hubConversations(rows, 10).map(r => r.id), ['d', 'b', 'c', 'e', 'a'])
  assert.equal(hubConversations(rows).length, HUB_ROWS)
  assert.deepEqual(hubConversations(null), [])
})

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

test('the page: summaries above the saved homes, read-only, Add to calendar per upcoming time', () => {
  const page = read('src/pages/SwipeHistory.jsx')
  assert.match(page, /savedSections\(\{ messaging: MESSAGING_ON \}\)/)
  assert.match(page, /<RequestsSection key=\{requestsRead\} userId=\{user\.id\}/)
  assert.match(page, /sectionOf\('messages'\) && <MessagesSection/)
  // A tour sent from this page shows in the summary.
  assert.match(page, /onSent=\{\(\) => setRequestsRead\(n => n \+ 1\)\}/)
  const act = read('src/components/saved/SearchActivity.jsx')
  // Reads only: no insert, update, delete, rpc other than the two lists, or fetch.
  assert.doesNotMatch(act, /\.insert\(|\.update\(|\.delete\(|\.upsert\(|fetch\(|supabase\.from\(/)
  assert.match(act, /myRequests\(supabase, userId\)/)
  assert.match(act, /if \(!MESSAGING_ON \|\| !rows \|\| rows\.length === 0\) return null/)
  assert.match(act, /OUTSIDE_ON \? myOutsideConversations\(\) : null/)
  assert.match(act, /\{t\.upcoming && listing && calendarOk && \(\s*<AddToCalendar/)
  // A failed homes read says nothing about the homes; "no longer listed"
  // only after a read that worked, and that row has no link.
  assert.match(act, /setHomesFailed\(true\)/)
  assert.match(act, /Home details didn't load/)
  assert.match(act, /const gone = !listing && !failed/)
  // Only the columns the row and the calendar event need.
  assert.match(act, /listingsByIds\(supabase, ids, HOME_COLUMNS\)/)
  // No promise that the agent answers, or how.
  assert.doesNotMatch(act, /answers by email|will (reply|answer)/)
  // The Inbox link's words and path come only from nav.js.
  assert.doesNotMatch(act, /'Open Inbox'|ROUTES\.inbox/)
  assert.match(act, /to=\{'\/inbox\/' \+ c\.id\}/)
  // A failed requests read hides the section; it never says "none".
  assert.match(act, /if \(error\) \{ console\.error\('Tour requests did not load:', error\); return \}/)
  assert.doesNotMatch(act, /—/)
  const css = read('src/styles/pages/browse.css')
  const hub = css.slice(css.indexOf('.br-hub {'), css.indexOf('/* ---------- Filter sheet'))
  assert.ok(hub.length > 100)
  assert.doesNotMatch(hub, /#[0-9a-fA-F]{3,8}\b|rgba?\(|(?<!\b1)px/)
})
