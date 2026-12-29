// /admin -> Today: the pure parts (what the page draws from the database's
// answer) and the fallback when admin_today() is not in the database yet.
// No network, no database: the Supabase client is a stand-in.
// npm run test:admin
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

import {
  TODAY_MARKER, STATUS_LABELS, classifyTodayError, loadAdminToday, count, amount, shown, statusRows,
  aiAgainstCap, todayView, needsClick, activityRows,
} from '../src/lib/adminToday.js'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const src = (f) => readFileSync(join(ROOT, f), 'utf8')

// The answer as 64-admin-today.sql builds it.
const RAW = (over = {}) => ({
  marker: TODAY_MARKER,
  generated_at: '2026-12-17T13:05:00.000000+00:00',
  day: '2026-12-17',
  signups: { renters: { today: 2, d7: 5, d30: 9, all: 40 }, posters: { today: 1, d7: 3, d30: 4, all: 12 } },
  posters: { not_verified: 5, verified: 7, in_review: 2, license_recheck_ran_at: '2026-12-17T09:00:00+00:00' },
  listings: { total: 9, by_status: { active: 4, off_market: 3, rented: 2 }, new: { today: 1, d7: 2, d30: 6 } },
  inquiries: { tours: { today: 3, d7: 8, d30: 20 }, questions: { today: 0, d7: 1, d30: 2 } },
  conversations: { today: 1, d7: 4, d30: 10 },
  saved_searches: { total: 15, today: 0, d7: 2, d30: 6 },
  queues: { listing_reports: 1, listing_flags: 0, message_reports: 3 },
  ai: { cost_today: 5, requests_today: 44, paused_today: false },
  phone: { cost_today: 0.24, codes_today: 3 },
  email: {
    messages: { sent_today: 6, sent_d7: 30, failed_today: 0, failed_d7: 1 },
    alerts_emailed: { today: 4, d7: 11 },
    outside: null,
  },
  ...over,
})
const client = (answer) => ({ calls: [], rpc(name, args) { this.calls.push([name, args]); return typeof answer === 'function' ? answer() : Promise.resolve(answer) } })

// ------------------------------------------------- the missing function

test('the function is not in the database yet: the state is "missing", with no numbers', async () => {
  for (const error of [
    { code: 'PGRST202', message: 'Could not find the function public.admin_today without parameters in the schema cache' },
    { code: '42883', message: 'function public.admin_today() does not exist' },
    { message: 'Could not find the function public.admin_today in the schema cache' },
  ]) {
    const out = await loadAdminToday(client({ data: null, error }))
    assert.deepEqual(out, { state: 'missing' })
    assert.equal('data' in out, false)
  }
})

test('the database refuses (not an admin, or no grant): "refused", with no numbers', async () => {
  assert.deepEqual(await loadAdminToday(client({ data: null, error: { code: '42501', message: 'Admins only.' } })), { state: 'refused' })
  assert.deepEqual(await loadAdminToday(client({ data: null, error: { code: '42501', message: 'permission denied for function admin_today' } })), { state: 'refused' })
  assert.deepEqual(await loadAdminToday(client({ data: null, error: { message: 'Admins only.' } })), { state: 'refused' })
})

test('anything else is "error", and a thrown call never escapes', async () => {
  assert.deepEqual(await loadAdminToday(client({ data: null, error: { message: 'Failed to fetch' } })), { state: 'error' })
  assert.deepEqual(await loadAdminToday(client({ data: null, error: { code: '57014', message: 'canceling statement due to statement timeout' } })), { state: 'error' })
  assert.deepEqual(await loadAdminToday(client(() => { throw new Error('offline') })), { state: 'error' })
  assert.deepEqual(await loadAdminToday(client(() => Promise.reject(new Error('offline')))), { state: 'error' })
})

test('an answer that is not the one script 64 gives is never shown as numbers', async () => {
  for (const data of [null, undefined, [], 'ok', 0, {}, { marker: 'something else', signups: {} }, [RAW()]]) {
    assert.deepEqual(await loadAdminToday(client({ data, error: null })), { state: 'error' })
  }
})

test('a good answer comes back whole, from one call with no arguments', async () => {
  const c = client({ data: RAW(), error: null })
  const out = await loadAdminToday(c)
  assert.equal(out.state, 'ok')
  assert.deepEqual(out.data, RAW())
  assert.deepEqual(c.calls, [['admin_today', undefined]])
})

test('classifyTodayError', () => {
  assert.equal(classifyTodayError({ code: 'PGRST202' }), 'missing')
  assert.equal(classifyTodayError({ code: '42883' }), 'missing')
  assert.equal(classifyTodayError({ code: '42501' }), 'refused')
  assert.equal(classifyTodayError({ code: 'PGRST301', message: 'JWT expired' }), 'error')
  assert.equal(classifyTodayError(null), 'error')
  assert.equal(classifyTodayError({}), 'error')
})

// ------------------------------------------------- numbers that are known, or not

test('count and amount: a number that is not known is null, never zero', () => {
  assert.equal(count(0), 0)
  assert.equal(count('12'), 12)
  assert.equal(count(3.9), 3)
  for (const v of [null, undefined, '', 'abc', NaN, -1, true, false, Infinity]) assert.equal(count(v), null, String(v))
  assert.equal(amount('0.2400'), 0.24)
  assert.equal(amount(0), 0)
  for (const v of [null, undefined, '', 'x', -0.01, true]) assert.equal(amount(v), null, String(v))
})

test('shown: a known number, or the words "Not available"', () => {
  assert.equal(shown(0), '0')
  assert.equal(shown(12345), '12,345')
  assert.equal(shown(null), 'Not available')
  assert.equal(shown(undefined), 'Not available')
})

test('statusRows: the five statuses in order, then anything the database adds', () => {
  const rows = statusRows({ rented: 2, active: 4, on_hold: 1 })
  assert.deepEqual(rows.map(r => r.status), ['active', 'in_contract', 'rented', 'off_market', 'delisted', 'on_hold'])
  assert.deepEqual(rows.map(r => r.count), [4, 0, 2, 0, 0, 1])
  assert.equal(rows[0].label, 'Live')
  assert.equal(rows.at(-1).label, 'on hold')
  assert.deepEqual(statusRows(null).map(r => r.count), [0, 0, 0, 0, 0])
  assert.deepEqual(Object.keys(STATUS_LABELS), ['active', 'in_contract', 'rented', 'off_market', 'delisted'])
})

// ------------------------------------------------- the assistant against its cap

test('aiAgainstCap: percent of the daily cap when the server says what the cap is', () => {
  const a = aiAgainstCap({ cost_today: 5, requests_today: 44, paused_today: false }, { allowance: { global: 20 }, paused: false })
  assert.deepEqual(a, { known: true, cost: 5, cap: 20, percent: 25, paused: false, requests: 44 })
})

test('aiAgainstCap: no cap from the server means no percentage, and no guess', () => {
  for (const server of [null, undefined, {}, { allowance: {} }, { allowance: { global: 0 } }, { allowance: { global: 'x' } }]) {
    const a = aiAgainstCap({ cost_today: 5, requests_today: 44, paused_today: false }, server)
    assert.equal(a.percent, null)
    assert.equal(a.cap, null)
    assert.equal(a.cost, 5)
    assert.equal(a.paused, false)
  }
})

test('aiAgainstCap: paused when the database, the server or the arithmetic says so', () => {
  assert.equal(aiAgainstCap({ cost_today: 1, paused_today: true }, null).paused, true)
  assert.equal(aiAgainstCap({ cost_today: 1, paused_today: false }, { allowance: { global: 20 }, paused: true }).paused, true)
  const over = aiAgainstCap({ cost_today: 20.5, paused_today: false }, { allowance: { global: 20 } })
  assert.equal(over.paused, true)
  assert.equal(over.percent, 100)
})

test('aiAgainstCap: no usage table means "not known", not zero dollars', () => {
  assert.deepEqual(aiAgainstCap(null, { allowance: { global: 20 } }), { known: false, cost: null, cap: null, percent: null, paused: null, requests: null })
})

// ------------------------------------------------- the view

test('todayView: the whole answer, tidied', () => {
  const v = todayView(RAW(), { verifyOn: true, aiServer: { allowance: { global: 20 }, paused: false } })
  assert.equal(v.day, '2026-12-17')
  assert.deepEqual(v.signups.renters, { today: 2, d7: 5, d30: 9, all: 40 })
  assert.deepEqual(v.signups.posters, { today: 1, d7: 3, d30: 4, all: 12 })
  assert.deepEqual(v.waiting, { count: 2, notVerified: 5, verified: 7, isQueue: true })
  assert.equal(v.listings.total, 9)
  assert.deepEqual(v.listings.added, { today: 1, d7: 2, d30: 6 })
  assert.deepEqual(v.tours, { today: 3, d7: 8, d30: 20 })
  assert.deepEqual(v.questions, { today: 0, d7: 1, d30: 2 })
  assert.deepEqual(v.conversations, { today: 1, d7: 4, d30: 10 })
  assert.equal(v.savedSearches.total, 15)
  assert.deepEqual(v.queues, { listingReports: 1, listingFlags: 0, messageReports: 3 })
  assert.equal(v.ai.percent, 25)
  assert.deepEqual(v.phone, { cost: 0.24, codes: 3 })
  assert.deepEqual(v.email.messages, { sentToday: 6, sentWeek: 30, failedToday: 0, failedWeek: 1 })
  assert.deepEqual(v.email.alerts, { today: 4, week: 11 })
  assert.equal(v.email.outside, null)
  assert.equal(v.licenseRecheckAt, '2026-12-17T09:00:00+00:00')
})

test('todayView: with verification off, "waiting" is every poster who is not verified', () => {
  assert.deepEqual(todayView(RAW(), { verifyOn: false }).waiting, { count: 5, notVerified: 5, verified: 7, isQueue: false })
})

test('todayView: with verification on and no review count, it does not borrow the other number', () => {
  const v = todayView(RAW({ posters: { not_verified: 5, verified: 7, in_review: null } }), { verifyOn: true })
  assert.equal(v.waiting.count, null)
  assert.equal(needsClick(v, ['pending']).some(i => i.id === 'waiting'), false)
})

test('todayView: a part the database left out is null all the way down, never zeros', () => {
  const v = todayView(RAW({ conversations: null, ai: null, phone: null, email: { messages: null, alerts_emailed: { today: 0, d7: 0 }, outside: null }, queues: { listing_reports: 0, listing_flags: 0, message_reports: null } }))
  assert.equal(v.conversations, null)
  assert.equal(v.ai.known, false)
  assert.equal(v.phone, null)
  assert.equal(v.email.messages, null)
  assert.equal(v.queues.messageReports, null)
  const row = activityRows(v).find(r => r.id === 'conversations')
  assert.deepEqual([row.today, row.d7, row.d30], [null, null, null])
  assert.equal(shown(row.today), 'Not available')
})

test('todayView: nothing at all gives a view with no numbers and does not throw', () => {
  for (const raw of [null, undefined, {}, [], 'x']) {
    const v = todayView(raw)
    assert.equal(v.signups, null)
    assert.equal(v.listings, null)
    assert.equal(v.queues, null)
    assert.equal(v.email, null)
    assert.deepEqual(needsClick(v, ['pending', 'reports']), [])
    assert.equal(activityRows(v).every(r => r.today === null && r.d7 === null && r.d30 === null), true)
  }
})

test('todayView carries only numbers, booleans and times: nothing a person typed can ride along', () => {
  const raw = RAW({ signups: { renters: { today: 2, d7: 5, d30: 9, all: 40, name: 'Jane Public', email: 'someone@example.test' }, posters: {} }, note: 'call me', queues: { listing_reports: 1, note: 'the message text' } })
  const text = JSON.stringify(todayView(raw, { verifyOn: true }))
  assert.doesNotMatch(text, /Jane|example\.test|call me|message text/)
})

// ------------------------------------------------- needs your click

test('needsClick: only what is waiting, each with the tab that deals with it', () => {
  const v = todayView(RAW(), { verifyOn: true })
  const all = ['today', 'pending', 'verified', 'reports', 'flags', 'messages', 'ai']
  assert.deepEqual(needsClick(v, all).map(i => [i.id, i.count, i.tab]), [
    ['waiting', 2, 'pending'], ['listing_reports', 1, 'reports'], ['message_reports', 3, 'messages'],
  ])
  assert.equal(needsClick(v, all)[0].text, '2 agents and owners are waiting for your review')
  assert.equal(needsClick(v, all)[1].text, '1 open report about a listing')
})

test('needsClick: a count with no tab in this build is listed without a link', () => {
  const v = todayView(RAW(), { verifyOn: true })
  const items = needsClick(v, ['today', 'pending', 'reports'])
  assert.equal(items.find(i => i.id === 'message_reports').tab, null)
  assert.equal(items.find(i => i.id === 'waiting').tab, 'pending')
})

test('needsClick: a paused assistant and failed message emails are on the list', () => {
  const v = todayView(RAW({ ai: { cost_today: 21, requests_today: 9, paused_today: true }, email: { messages: { sent_today: 1, sent_d7: 1, failed_today: 2, failed_d7: 2 }, alerts_emailed: null, outside: null } }), { aiServer: { allowance: { global: 20 } } })
  const items = needsClick(v, ['ai'])
  assert.equal(items.find(i => i.id === 'ai_paused').tab, 'ai')
  assert.equal(items.find(i => i.id === 'email_failed').count, 2)
})

test('needsClick: all clear is an empty list', () => {
  const v = todayView(RAW({ posters: { not_verified: 0, verified: 7, in_review: 0 }, queues: { listing_reports: 0, listing_flags: 0, message_reports: 0 } }), { verifyOn: true })
  assert.deepEqual(needsClick(v, ['pending', 'reports', 'flags', 'messages']), [])
})

test('activityRows: seven rows, three windows each', () => {
  const rows = activityRows(todayView(RAW()))
  assert.deepEqual(rows.map(r => r.id), ['renters', 'posters', 'listings', 'tours', 'questions', 'conversations', 'saved'])
  assert.deepEqual(rows.map(r => r.today), [2, 1, 1, 3, 0, 1, 0])
  assert.deepEqual(rows.map(r => r.d30), [9, 4, 6, 20, 2, 10, 6])
})

// ------------------------------------------------- the page

test('Today is the first tab of /admin, the tab it opens on, and is mounted once', () => {
  const admin = src('src/pages/Admin.jsx')
  assert.match(admin, /const \[tab, setTab\] = useState\('today'\)/)
  assert.match(admin, /const tabs = \[\s*\{ id: 'today', label: 'Today' \},\s*\{ id: 'pending'/)
  assert.equal(admin.match(/<AdminToday /g).length, 1)
  assert.match(admin, /tab === 'today' \? <AdminToday tabIds=\{tabs\.map\(t => t\.id\)\} onOpenTab=\{setTab\} onMissing=\{todayMissing\} \/>/)
  // The two poster lists still load only on their own tabs.
  assert.match(admin, /const posterTab = \(tab === 'pending' && !VERIFY_ON\) \|\| tab === 'verified'/)
})

test('review: until script 64 is run, /admin opens the review queue as before, once, and Today can still be opened', () => {
  const admin = src('src/pages/Admin.jsx')
  // Told by the Today tab that the function is missing: move to the review
  // queue the first time only, and only if the admin is still on Today.
  assert.match(admin, /function todayMissing\(\) \{\s*if \(leftToday\.current\) return\s*leftToday\.current = true\s*setTab\(t => \(t === 'today' \? 'pending' : t\)\)\s*\}/)
  const c = src('src/components/admin/AdminToday.jsx')
  // Only "missing" does it. A refusal or a failed load stays on Today and says so.
  assert.equal(c.match(/onMissing\?\.\(\)/g).length, 1)
  assert.match(c, /if \(out\.state === 'missing'\) onMissing\?\.\(\)/)
  // The card is still there for a second visit to the tab.
  assert.match(c, /The Today numbers are not available yet/)
})

test('review: a part the database did not give is "not available", never a zero or "Running"', () => {
  // No status breakdown: no row of zeros.
  const noStatuses = todayView(RAW({ listings: { total: 9, by_status: null, new: { today: 1, d7: 2, d30: 6 } } }))
  assert.equal(noStatuses.listings.statuses, null)
  assert.equal(noStatuses.listings.total, 9)
  // With a breakdown, a status with no listings is a real zero.
  assert.equal(todayView(RAW()).listings.statuses.find(s => s.status === 'in_contract').count, 0)
  // Nothing said whether the assistant is paused: not known.
  assert.equal(aiAgainstCap({ cost_today: 1, requests_today: 2, paused_today: null }, null).paused, null)
  assert.equal(aiAgainstCap({ cost_today: 1 }, { allowance: {} }).paused, null)
  // Any one source is enough to know.
  assert.equal(aiAgainstCap({ cost_today: 1, paused_today: false }, null).paused, false)
  assert.equal(aiAgainstCap({ cost_today: 1 }, { paused: false }).paused, false)
  assert.equal(aiAgainstCap({ cost_today: 1 }, { allowance: { global: 20 } }).paused, false)
  // Not known is not on the "needs your click" list, and the page has words for it.
  const v = todayView(RAW({ ai: { cost_today: 1, requests_today: 2, paused_today: null } }))
  assert.equal(needsClick(v, ['ai']).some(i => i.id === 'ai_paused'), false)
  const c = src('src/components/admin/AdminToday.jsx')
  assert.match(c, /ai\.paused === null \? 'Not available' : ai\.paused \? 'Paused' : 'Running'/)
  assert.match(c, /Whether it is running or paused was not available here\./)
  assert.match(c, /listings\?\.statuses\?\.find/)
})

test('the page says so plainly when the numbers are missing or refused, before it draws any number', () => {
  const c = src('src/components/admin/AdminToday.jsx')
  const fallback = c.indexOf("result.state === 'missing' || result.state === 'refused'")
  const firstNumber = c.indexOf('needsClick(view, tabIds)')
  assert.ok(fallback > 0 && firstNumber > fallback, 'the fallback returns before any number is worked out')
  assert.match(c, /The Today numbers are not available yet/)
  assert.match(c, /64-admin-today\.sql/)
  assert.match(c, /Every other tab works as before/)
  // The view is built only from a good answer.
  assert.match(c, /result\?\.state === 'ok' \? todayView\(/)
  // A load that failed for another reason gets the shared "did not load" panel with a retry.
  assert.match(c, /<PanelError what="the Today numbers" onRetry=/)
})

test('the page reads two database functions and no table, and shows no person', () => {
  const c = src('src/components/admin/AdminToday.jsx')
  const lib = src('src/lib/adminToday.js')
  assert.equal((lib.match(/\.rpc\(/g) || []).length, 1)
  assert.match(lib, /client\.rpc\('admin_today'\)/)
  // The second one: the email count and the lead email numbers (script 74).
  const budget = src('src/lib/adminEmailBudget.js')
  assert.equal((budget.match(/\.rpc\(/g) || []).length, 1)
  assert.match(budget, /client\.rpc\('admin_email_budget'\)/)
  assert.equal((c.match(/\.rpc\(/g) || []).length, 0)
  for (const text of [c, lib, budget]) {
    assert.doesNotMatch(text, /\.from\(/)
    assert.doesNotMatch(text, /import\.meta\.env/)
    // (.email and .phone are the names of two groups of counts, so they are not in this list.)
    assert.doesNotMatch(text, /\.(name|full_name|address|license_number|note|body|content)\b(?!\w)/)
  }
})

test('copy: no em dash, and never "Cuna\'s assistant"', () => {
  for (const f of ['src/components/admin/AdminToday.jsx', 'src/lib/adminToday.js', 'src/lib/adminEmailBudget.js']) {
    const text = src(f)
    assert.doesNotMatch(text, /—/, f)
    assert.doesNotMatch(text, /Cuna's assistant/, f)
  }
})

test('styles: the Today classes use tokens only', () => {
  const css = src('src/styles/pages/admin.css')
  const start = css.indexOf('/* Today (AdminToday.jsx)')
  assert.ok(start > 0)
  const mine = css.slice(start).split('\n').filter(l => l.startsWith('.ad-todo'))
  assert.ok(mine.length >= 3)
  for (const line of mine) {
    assert.doesNotMatch(line, /#[0-9a-fA-F]{3,8}\b|rgba?\(/, line)
    assert.doesNotMatch(line.replace(/1px solid/g, ''), /\b\d+(px|rem|em)\b/, line)
  }
  // Every class the component uses exists in admin.css.
  const used = new Set([...src('src/components/admin/AdminToday.jsx').matchAll(/ad-[a-z-]+/g)].map(m => m[0]))
  for (const cls of used) assert.ok(css.includes('.' + cls), cls + ' is in admin.css')
})
