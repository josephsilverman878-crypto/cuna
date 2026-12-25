// State-verified brokerages (72-verified-brokerages.sql): the browser's
// one lib, what happens while script 72 is not applied, the short license
// labels and the words of the mark. No network, no database.
// Run: npm run test:brokerage
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { MISSING_KEY, NOT_APPLIED, createTeamCaller } from '../src/lib/teamRules.js'
import { licenseShortLabel, licenseTypeLabel } from '../src/lib/verifyRules.js'
import * as lib from '../src/lib/brokerages.js'
import {
  MISSING_KEY_72, BROKERAGE_FUNCTIONS, MAX_BROKERAGE_IDS, BROKERAGE_MARK,
  isBrokerageId, brokerageMarkText, createBrokerageApi,
} from '../src/lib/brokerages.js'

const root = new URL('../', import.meta.url).pathname
const read = p => readFileSync(join(root, p), 'utf8')
function walk(dir, out = []) {
  for (const name of readdirSync(join(root, dir))) {
    const p = dir + '/' + name
    if (statSync(join(root, p)).isDirectory()) walk(p, out)
    else if (/\.(jsx?|mjs)$/.test(name)) out.push(p)
  }
  return out
}
function fakeStorage(initial = {}) {
  const m = new Map(Object.entries(initial))
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), size: () => m.size }
}
const uid = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0')
const GONE = { code: 'PGRST202', message: 'Could not find the function public.brokerage_public(p_id) in the schema cache' }
// A database that answers each function from a table of answers and counts.
function fakeDb(answers = {}) {
  const calls = []
  const rpc = async (fn, args) => {
    calls.push({ fn, args })
    const a = answers[fn]
    if (a === undefined) return { data: null, error: GONE }
    return typeof a === 'function' ? a(args) : a
  }
  return { rpc, calls }
}
const A = uid(1), B = uid(2), C = uid(3), FIRM = uid(900)
const rowFor = (id, extra = {}) => ({ profile_id: id, brokerage_id: FIRM, brokerage_name: 'SILVER LINE REALTY LLC', is_broker: false, ...extra })

// ---------------------------------------------------------------- the contract
test('the exports the other packages code against are all there', () => {
  for (const name of ['getBrokeragePublic', 'getBrokeragesOf', 'useBrokerageOf', 'getMyBrokerageState', 'openBrokerage', 'closeBrokerage', 'showMe', 'forgetMissing']) {
    assert.equal(typeof lib[name], 'function', name)
  }
  assert.equal(MISSING_KEY_72, 'cuna_team72_missing')
  assert.notEqual(MISSING_KEY_72, MISSING_KEY)
})

test('each call names its function and its arguments, and answers { data, error, missing }', async () => {
  const state = { me: { license: 'broker', can_open: true, cannot_reason: null }, mine: null, firm: null }
  const page = { id: FIRM, name: 'SILVER LINE REALTY LLC', agents: [], listings: [], listing_count: 0 }
  const db = fakeDb({
    brokerage_public: { data: page, error: null },
    brokerage_of: { data: [rowFor(A, { is_broker: true })], error: null },
    brokerage_my_state: { data: state, error: null },
    brokerage_open: { data: { brokerage_id: FIRM, name: 'SILVER LINE REALTY LLC' }, error: null },
    brokerage_close: { data: true, error: null },
    brokerage_show_me: { data: true, error: null },
  })
  const api = createBrokerageApi(db.rpc, { storage: fakeStorage() })
  assert.deepEqual(await api.getBrokeragePublic(FIRM), { data: page, error: null, missing: false })
  assert.deepEqual(await api.getBrokeragesOf([A, B]), { data: [rowFor(A, { is_broker: true })], error: null, missing: false })
  assert.deepEqual(await api.getMyBrokerageState(), { data: state, error: null, missing: false })
  assert.deepEqual(await api.openBrokerage(), { data: { brokerage_id: FIRM, name: 'SILVER LINE REALTY LLC' }, error: null, missing: false })
  assert.deepEqual(await api.closeBrokerage(), { data: true, error: null, missing: false })
  assert.deepEqual(await api.showMe(1), { data: true, error: null, missing: false })
  await api.showMe(false)
  assert.deepEqual(db.calls, [
    { fn: 'brokerage_public', args: { p_id: FIRM } },
    { fn: 'brokerage_of', args: { p_ids: [A, B] } },
    { fn: 'brokerage_my_state', args: undefined },
    { fn: 'brokerage_open', args: undefined },       // nothing is typed, so nothing is sent
    { fn: 'brokerage_close', args: undefined },
    { fn: 'brokerage_show_me', args: { p_show: true } },
    { fn: 'brokerage_show_me', args: { p_show: false } },
  ])
  assert.deepEqual([...new Set(db.calls.map(c => c.fn))].sort(), [...BROKERAGE_FUNCTIONS].sort())
})

test('a refusal comes back in the database\'s own words and is not "missing"', async () => {
  const refusal = { code: 'P0001', message: 'Only a broker with a New York State broker license can open a brokerage.' }
  const db = fakeDb({ brokerage_open: { data: null, error: refusal }, brokerage_my_state: { data: null, error: null } })
  const store = fakeStorage()
  const api = createBrokerageApi(db.rpc, { storage: store })
  assert.deepEqual(await api.openBrokerage(), { data: null, error: refusal, missing: false })
  assert.equal(store.getItem(MISSING_KEY_72), null)
  // On no team the state function may answer null: that is an answer, not an error.
  assert.deepEqual(await api.getMyBrokerageState(), { data: null, error: null, missing: false })
  // A dropped connection never throws out of the lib.
  const down = createBrokerageApi(async () => { throw new TypeError('Failed to fetch') }, { storage: fakeStorage() })
  const res = await down.getBrokeragePublic(FIRM)
  assert.equal(res.data, null)
  assert.equal(res.missing, false)
  assert.match(res.error.message, /Failed to fetch/)
  assert.deepEqual((await down.getBrokeragesOf([A])).data, [])
})

// ---------------------------------------------------------------- script 72 not applied
test('with script 72 missing: one request, then every call answers "missing" without asking', async () => {
  const db = fakeDb()   // every function is gone
  const storage = fakeStorage()
  const api = createBrokerageApi(db.rpc, { storage, now: () => 1_000_000 })
  assert.deepEqual(await api.getMyBrokerageState(), { data: null, error: NOT_APPLIED, missing: true })
  assert.deepEqual(await api.getBrokeragePublic(FIRM), { data: null, error: NOT_APPLIED, missing: true })
  assert.deepEqual(await api.getBrokeragesOf([A]), { data: [], error: NOT_APPLIED, missing: true })
  for (const res of [await api.openBrokerage(), await api.closeBrokerage(), await api.showMe(true)]) assert.equal(res.missing, true)
  assert.equal(await api.brokerageFor(A), null, 'nobody has a brokerage link before the script')
  assert.equal(db.calls.length, 1, 'only the first call reached the database')
  assert.equal(storage.getItem(MISSING_KEY_72), '1000000')

  // Another page load in the same tab within ten minutes does not ask either.
  const soonDb = fakeDb({ brokerage_my_state: { data: { me: {} }, error: null } })
  const soon = createBrokerageApi(soonDb.rpc, { storage, now: () => 1_000_000 + 9 * 60 * 1000 })
  assert.equal((await soon.getMyBrokerageState()).missing, true)
  assert.equal(soonDb.calls.length, 0)
  // After ten minutes it asks again, finds the script applied, and forgets.
  const later = createBrokerageApi(soonDb.rpc, { storage, now: () => 1_000_000 + 11 * 60 * 1000 })
  assert.deepEqual(await later.getMyBrokerageState(), { data: { me: {} }, error: null, missing: false })
  assert.equal(storage.getItem(MISSING_KEY_72), null)
})

test('forgetMissing() asks again at once, in this page and in this tab', async () => {
  const answers = {}
  const db = fakeDb(answers)
  const storage = fakeStorage()
  const api = createBrokerageApi(db.rpc, { storage, now: () => 5 })
  assert.equal((await api.getMyBrokerageState()).missing, true)
  answers.brokerage_my_state = { data: { me: { can_open: true } }, error: null }   // the script was just applied
  assert.equal((await api.getMyBrokerageState()).missing, true, 'still remembered')
  assert.equal(db.calls.length, 1)
  api.forgetMissing()
  assert.equal(storage.getItem(MISSING_KEY_72), null)
  assert.deepEqual(await api.getMyBrokerageState(), { data: { me: { can_open: true } }, error: null, missing: false })
  assert.equal(db.calls.length, 2)
  // Storage that throws (private mode) is no reason to fail.
  const broken = { getItem() { throw new Error('no') }, setItem() { throw new Error('no') }, removeItem() { throw new Error('no') } }
  const bare = createBrokerageApi(db.rpc, { storage: broken })
  assert.doesNotThrow(() => bare.forgetMissing())
  assert.equal((await bare.getMyBrokerageState()).missing, false)
})

test('the 72 memory and the 70 memory never touch each other', async () => {
  const storage = fakeStorage()
  // 70 is applied, 72 is not.
  const team = createTeamCaller(async () => ({ data: { members: [] }, error: null }), { storage, now: () => 100 })
  const api = createBrokerageApi(fakeDb().rpc, { storage, now: () => 100 })
  assert.equal((await api.getMyBrokerageState()).missing, true)
  assert.equal(storage.getItem(MISSING_KEY_72), '100')
  assert.equal(storage.getItem(MISSING_KEY), null, 'script 70 is not marked missing')
  assert.equal((await team('brokerage_team_v2')).missing, false, 'the Team page of script 70 still answers')
  assert.equal(storage.getItem(MISSING_KEY_72), '100', 'a script 70 call that works does not clear the 72 memory')
  // A new page load in the same tab: 70 asks, 72 does not.
  let asked70 = 0
  const team2 = createTeamCaller(async () => { asked70 += 1; return { data: 1, error: null } }, { storage, now: () => 200 })
  const db72 = fakeDb({ brokerage_my_state: { data: {}, error: null } })
  const api2 = createBrokerageApi(db72.rpc, { storage, now: () => 200 })
  assert.equal((await team2('my_team_requests')).missing, false)
  assert.equal((await api2.getMyBrokerageState()).missing, true)
  assert.equal(asked70, 1)
  assert.equal(db72.calls.length, 0)

  // The other way round: 70 missing, 72 applied.
  const other = fakeStorage()
  const gone70 = createTeamCaller(async () => ({ data: null, error: { code: 'PGRST202' } }), { storage: other, now: () => 100 })
  const here72 = createBrokerageApi(fakeDb({ brokerage_my_state: { data: {}, error: null } }).rpc, { storage: other, now: () => 100 })
  assert.equal((await gone70('brokerage_team_v2')).missing, true)
  assert.equal((await here72.getMyBrokerageState()).missing, false)
  assert.equal(other.getItem(MISSING_KEY), '100', 'a script 72 call that works does not clear the 70 memory')
  here72.forgetMissing()
  assert.equal(other.getItem(MISSING_KEY), '100', 'forgetMissing() is about script 72 only')
})

test('createTeamCaller: the key is optional and the default is the script 70 key', async () => {
  const gone = async () => ({ data: null, error: { code: 'PGRST202' } })
  const a = fakeStorage()
  await createTeamCaller(gone, { storage: a, now: () => 7 })('x')
  assert.equal(a.getItem(MISSING_KEY), '7')
  assert.equal(a.size(), 1)
  const b = fakeStorage()
  await createTeamCaller(gone, { storage: b, now: () => 7, key: 'another_key' })('x')
  assert.equal(b.getItem('another_key'), '7')
  assert.equal(b.getItem(MISSING_KEY), null)
  // An empty or odd key falls back to the default instead of writing under "undefined".
  const c = fakeStorage()
  await createTeamCaller(gone, { storage: c, now: () => 7, key: '' })('x')
  assert.equal(c.getItem(MISSING_KEY), '7')
  // A caller with its own key reads only that key.
  let asked = 0
  const d = fakeStorage({ [MISSING_KEY]: '7' })
  const res = await createTeamCaller(async () => { asked += 1; return { data: 1, error: null } }, { storage: d, now: () => 8, key: 'another_key' })('x')
  assert.equal(res.missing, false)
  assert.equal(asked, 1)
  assert.equal(d.getItem(MISSING_KEY), '7')
})

// ---------------------------------------------------------------- ids, and no request without one
test('a made-up id asks the database nothing and is simply "no page"', async () => {
  const db = fakeDb({ brokerage_public: { data: { id: FIRM }, error: null }, brokerage_of: { data: [], error: null } })
  const api = createBrokerageApi(db.rpc, { storage: fakeStorage() })
  for (const bad of ['', '7', 'not-an-id', null, undefined, 12, FIRM + 'x', { id: FIRM }]) {
    assert.equal(isBrokerageId(bad), false)
    assert.deepEqual(await api.getBrokeragePublic(bad), { data: null, error: null, missing: false })
    assert.equal(await api.brokerageFor(bad), null)
  }
  assert.equal(isBrokerageId(FIRM), true)
  assert.equal(isBrokerageId(FIRM.toUpperCase()), true)
  assert.deepEqual(await api.getBrokeragesOf([]), { data: [], error: null, missing: false })
  assert.deepEqual(await api.getBrokeragesOf(null), { data: [], error: null, missing: false })
  assert.deepEqual(await api.getBrokeragesOf(['x', null]), { data: [], error: null, missing: false })
  assert.equal(db.calls.length, 0)
  // A page that is not live answers null: data null, no error.
  const hidden = createBrokerageApi(fakeDb({ brokerage_public: { data: null, error: null } }).rpc, { storage: fakeStorage() })
  assert.deepEqual(await hidden.getBrokeragePublic(FIRM), { data: null, error: null, missing: false })
})

test('getBrokeragesOf: no id twice, the first 200 only, and rows without a brokerage are dropped', async () => {
  const db = fakeDb({ brokerage_of: (args) => ({ data: [rowFor(args.p_ids[0]), { profile_id: args.p_ids[1] }, null], error: null }) })
  const api = createBrokerageApi(db.rpc, { storage: fakeStorage() })
  const many = Array.from({ length: 250 }, (_, i) => uid(i + 1))
  const res = await api.getBrokeragesOf([many[0], ...many])
  assert.equal(MAX_BROKERAGE_IDS, 200)
  assert.equal(db.calls[0].args.p_ids.length, 200)
  assert.equal(new Set(db.calls[0].args.p_ids).size, 200)
  assert.deepEqual(res.data, [rowFor(many[0])])
})

// ---------------------------------------------------------------- the row behind a link
test('rows asked for in the same moment go out as one request, and an answer is kept', async () => {
  const db = fakeDb({ brokerage_of: (args) => ({ data: args.p_ids.filter(id => id !== C).map(id => rowFor(id)), error: null }) })
  let later = []
  const api = createBrokerageApi(db.rpc, { storage: fakeStorage(), defer: fn => later.push(fn) })
  assert.equal(api.brokerageKnown(A), undefined, 'not asked yet')
  const asked = [api.brokerageFor(A), api.brokerageFor(B), api.brokerageFor(C), api.brokerageFor(A)]
  assert.equal(db.calls.length, 0, 'nothing goes out before the moment is over')
  assert.equal(later.length, 1)
  later.shift()()
  const [a, b, c, a2] = await Promise.all(asked)
  assert.deepEqual(a, rowFor(A))
  assert.deepEqual(b, rowFor(B))
  assert.equal(c, null, 'on no public page')
  assert.equal(a2, a)
  assert.equal(db.calls.length, 1)
  assert.deepEqual(db.calls[0].args, { p_ids: [A, B, C] })
  // Kept for the life of the page: "none" as well as a row.
  assert.deepEqual(api.brokerageKnown(A), rowFor(A))
  assert.equal(api.brokerageKnown(C), null)
  assert.deepEqual(await api.brokerageFor(A), rowFor(A))
  assert.equal(await api.brokerageFor(C), null)
  assert.equal(db.calls.length, 1)
  assert.equal(later.length, 0)
})

test('a failed request is nobody\'s brokerage and is asked again; a write drops what was kept', async () => {
  let fail = true
  const db = fakeDb({
    brokerage_of: (args) => (fail ? { data: null, error: { code: '500', message: 'boom' } } : { data: args.p_ids.map(id => rowFor(id)), error: null }),
    brokerage_show_me: { data: true, error: null },
  })
  const api = createBrokerageApi(db.rpc, { storage: fakeStorage(), defer: fn => fn() })
  assert.equal(await api.brokerageFor(A), null)
  assert.equal(api.brokerageKnown(A), undefined, 'a failure is not remembered')
  fail = false
  assert.deepEqual(await api.brokerageFor(A), rowFor(A))
  assert.equal(db.calls.filter(c => c.fn === 'brokerage_of').length, 2)
  await api.brokerageFor(A)
  assert.equal(db.calls.filter(c => c.fn === 'brokerage_of').length, 2)
  await api.showMe(false)
  assert.equal(api.brokerageKnown(A), undefined)
  await api.brokerageFor(A)
  assert.equal(db.calls.filter(c => c.fn === 'brokerage_of').length, 3)
})

// ---------------------------------------------------------------- short labels
test('licenseShortLabel: Salesperson, Associate broker, Broker, else Licensed', () => {
  assert.equal(licenseShortLabel('REAL ESTATE SALESPERSON'), 'Salesperson')
  assert.equal(licenseShortLabel('Real Estate Salesperson'), 'Salesperson')
  assert.equal(licenseShortLabel('ASSOCIATE BROKER'), 'Associate broker')
  assert.equal(licenseShortLabel('ASSOCIATE REAL ESTATE BROKER'), 'Associate broker')
  for (const t of ['LIMITED LIABILITY BROKER', 'INDIVIDUAL BROKER', 'CORPORATE BROKER', 'REAL ESTATE BROKER', 'Broker']) assert.equal(licenseShortLabel(t), 'Broker', t)
  for (const t of ['', null, undefined, 'owner', 'APARTMENT INFORMATION VENDOR', 42]) assert.equal(licenseShortLabel(t), 'Licensed', String(t))
  // The short and the long label always agree on which of the four it is.
  const kind = { Salesperson: 'Licensed Real Estate Salesperson', 'Associate broker': 'Licensed Associate Real Estate Broker', Broker: 'Licensed Real Estate Broker', Licensed: 'Licensed' }
  for (const t of ['REAL ESTATE SALESPERSON', 'ASSOCIATE BROKER', 'LIMITED LIABILITY BROKER', 'TRADENAME BROKER', 'ASSOCIATE', 'BRANCH OFFICE', '']) {
    assert.equal(licenseTypeLabel(t), kind[licenseShortLabel(t)], t)
  }
})

// ---------------------------------------------------------------- the mark
test('the mark says "Verified brokerage" and its sheet uses the agreed words', () => {
  assert.equal(BROKERAGE_MARK.label, 'Verified brokerage')
  assert.equal(BROKERAGE_MARK.title, 'Verified brokerage')
  assert.equal(
    brokerageMarkText('2026-12-20'),
    "This name comes from New York State's license record. When Cuna last checked, the broker held a State broker license under it, and each agent shown here was licensed under the same name. Last checked December 20, 2026.",
  )
  // No date (the Team page), or a value that is no date: the sentence is left out, never "Last checked ."
  for (const none of [null, undefined, '', 'soon']) assert.equal(brokerageMarkText(none), BROKERAGE_MARK.body)
  const mark = read('src/components/BrokerageMark.jsx')
  assert.match(mark, /export default function BrokerageMark\(\{ checkedOn = null, size = 'md' \}\)/)
  assert.match(mark, /className=\{'badge badge-success ld-verified is-button'/, 'the shared badge classes, no new pill')
  assert.match(mark, /import \{ Sheet \} from '\.\/ui'/)
  assert.ok(mark.includes('brokerageMarkText(checkedOn)'))
  assert.ok(!/VerifiedBadge|supabase|\.rpc\(|fetch\(/.test(mark), 'the mark asks nothing and decides nothing')
  assert.ok(!/#[0-9a-f]{3,8}\b|rgba?\(|style=/i.test(mark), 'no colour or inline style of its own')
})

test('wording: plain, no dashes, and Cuna is never the broker', () => {
  for (const f of ['src/lib/brokerages.js', 'src/components/BrokerageMark.jsx']) {
    const code = read(f)
    assert.ok(!/[—–]/.test(code), f + ' has a dash')
    assert.ok(!/Cuna (is|as) (a |your )?(broker|agent)|Cuna's (broker|agent)s?\b|broker Cuna/i.test(code), f)
    assert.ok(!/background checked|vetted|trusted|guaranteed/i.test(code), f)
  }
})

// ---------------------------------------------------------------- one lib, no table, plain Node
test('brokerages.js is the only file in src/ that names a function of script 72, and it reads no table', () => {
  const code = read('src/lib/brokerages.js')
  for (const fn of BROKERAGE_FUNCTIONS) assert.ok(code.includes(`call('${fn}'`), 'brokerages.js does not call ' + fn)
  assert.ok(!code.includes('.from('), 'every read and write is a function, never a table')
  assert.match(code, /createTeamCaller\(rpc, \{ storage, now, key: MISSING_KEY_72 \}\)/)
  // Read under plain Node: no build-time flag, and the database client only on the first call.
  assert.doesNotMatch(code, /import\.meta/)
  assert.doesNotMatch(code, /^import .*supabase/m)
  assert.match(code, /import\('\.\/supabase'\)/)
  // Private helpers of script 72 are never named in the browser.
  for (const f of walk('src')) {
    const src = read(f)
    for (const fn of ['brokerage_state_key', 'brokerage_is_live', 'brokerage_member_shown']) assert.ok(!src.includes(fn), `${f} names ${fn}`)
    for (const table of ['brokerage_firms', 'brokerage_roster']) assert.ok(!src.includes(table), `${f} names the table ${table}`)
    if (f === 'src/lib/brokerages.js') continue
    for (const fn of BROKERAGE_FUNCTIONS) assert.ok(!new RegExp(`['"\`]${fn}['"\`]`).test(src), `${f} names ${fn}`)
    assert.ok(!src.includes(MISSING_KEY_72), `${f} names the 72 memory key`)
  }
})
