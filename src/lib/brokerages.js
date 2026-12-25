import { useEffect, useState } from 'react'
import { createTeamCaller } from './teamRules.js'
import { longDate } from './verifyCopy.js'

// State-verified brokerages (72-verified-brokerages.sql). Every read and
// write is a database function; the two tables have no grant for the browser.
//
// There is no flag. Until script 72 is applied the functions do not exist:
// the first call that is told so remembers it (for this page load, and for
// ten minutes in this tab), every later call answers { missing: true }
// without a request, and every caller shows today's screen. The memory has
// its OWN key, so script 72 being absent never switches script 70's screens
// off, and the other way round.
//
// This file is the ONLY place in src/ that names a function of script 72.
// It runs under plain Node (tests/brokerage-lib.test.mjs): the database
// client is fetched on the first call, never when the file is read.
//
// Every async export resolves to { data, error, missing }. It never throws.

export const MISSING_KEY_72 = 'cuna_team72_missing'

// The six functions of script 72 the browser may call.
export const BROKERAGE_FUNCTIONS = [
  'brokerage_public', 'brokerage_of', 'brokerage_my_state',
  'brokerage_open', 'brokerage_close', 'brokerage_show_me',
]

// brokerage_of() reads the first 200 ids and no more.
export const MAX_BROKERAGE_IDS = 200

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isBrokerageId = (id) => typeof id === 'string' && UUID.test(id)

// ---------------------------------------------------------------- the words of the mark

// "Verified brokerage" and what it means on tap (BrokerageMark.jsx).
export const BROKERAGE_MARK = {
  label: 'Verified brokerage',
  title: 'Verified brokerage',
  body: "This name comes from New York State's license record. When Cuna last checked, the broker held a State broker license under it, and each agent shown here was licensed under the same name.",
}

// The sheet's text. `checkedOn` is brokerage_public()'s checked_on (a date);
// without one the "Last checked" sentence is left out.
export function brokerageMarkText(checkedOn) {
  const date = longDate(checkedOn)
  return date ? `${BROKERAGE_MARK.body} Last checked ${date}.` : BROKERAGE_MARK.body
}

// ---------------------------------------------------------------- the calls

const NOTHING = { data: null, error: null, missing: false }

// Everything below, built on one database call `rpc(fn, args)` (supabase.rpc
// in the browser, a fake in the tests). `storage` is the tab's
// sessionStorage, `defer` runs a function a moment later (the batch).
export function createBrokerageApi(rpc, { storage = null, now = () => Date.now(), defer = (fn) => setTimeout(fn, 0) } = {}) {
  const make = () => createTeamCaller(rpc, { storage, now, key: MISSING_KEY_72 })
  let call = make()

  const known = new Map()     // profile id -> row | null, for the life of the page
  const asking = new Map()    // profile id -> Promise<row | null>
  let queue = []              // ids waiting for the next batch
  let waiters = []            // [{ id, resolve }]

  const forgetRows = () => { known.clear() }

  // The public page of one brokerage. data: the object brokerage_public()
  // returns, or null when it is not live, the id is not an id, or 72 is missing.
  async function getBrokeragePublic(id) {
    if (!isBrokerageId(id)) return NOTHING
    const res = await call('brokerage_public', { p_id: id })
    return { ...res, data: res.data && typeof res.data === 'object' ? res.data : null }
  }

  // Which live brokerage each of these people is shown under. data: always
  // an array of { profile_id, brokerage_id, brokerage_name, is_broker }; a
  // person with no row is on no public page. No request for an empty list.
  async function getBrokeragesOf(ids) {
    const list = [...new Set((Array.isArray(ids) ? ids : []).filter(isBrokerageId))].slice(0, MAX_BROKERAGE_IDS)
    if (list.length === 0) return { data: [], error: null, missing: false }
    const res = await call('brokerage_of', { p_ids: list })
    const rows = (Array.isArray(res.data) ? res.data : []).filter(r => r && r.profile_id && r.brokerage_id && r.brokerage_name)
    if (!res.error) for (const id of list) known.set(id, rows.find(r => r.profile_id === id) || null)
    return { ...res, data: rows }
  }

  function flush() {
    const ids = queue
    const mine = waiters
    queue = []
    waiters = []
    if (ids.length === 0) return
    getBrokeragesOf(ids)
      .then(({ data }) => { for (const w of mine) w.resolve(data.find(r => r.profile_id === w.id) || null) })
      .catch(() => { for (const w of mine) w.resolve(null) })
  }

  // One person's row, or null. Every id asked for in the same moment goes
  // out as ONE request, and an answer is kept for the life of the page. A
  // failed request, and "72 is missing", are nobody's brokerage and are not
  // kept, so the next page asks again.
  function brokerageFor(id) {
    if (!isBrokerageId(id)) return Promise.resolve(null)
    if (known.has(id)) return Promise.resolve(known.get(id))
    if (!asking.has(id)) {
      const p = new Promise(resolve => {
        const first = queue.length === 0
        waiters.push({ id, resolve })
        queue.push(id)
        if (queue.length >= MAX_BROKERAGE_IDS) flush()
        else if (first) defer(flush)
      }).finally(() => asking.delete(id))
      asking.set(id, p)
    }
    return asking.get(id)
  }
  const brokerageKnown = (id) => (known.has(id) ? known.get(id) : undefined)

  // The Team page in one answer: { me, mine, firm } (section 3g of the
  // design), or null with missing: true before script 72.
  async function getMyBrokerageState() {
    const res = await call('brokerage_my_state')
    return { ...res, data: res.data && typeof res.data === 'object' ? res.data : null }
  }

  // The three writes. Each one changes who is on a public page, so the
  // remembered rows are dropped whatever the answer was.
  // openBrokerage: data { brokerage_id, name }. A refusal is error.message,
  // in the database's own words.
  async function openBrokerage() {
    const res = await call('brokerage_open')
    forgetRows()
    return res
  }
  // closeBrokerage: data true.
  async function closeBrokerage() {
    const res = await call('brokerage_close')
    forgetRows()
    return res
  }
  // showMe: my own yes (true) or no (false) to being on the public page.
  async function showMe(show) {
    const res = await call('brokerage_show_me', { p_show: Boolean(show) })
    forgetRows()
    return res
  }

  // Ask again from scratch: drops the "72 is missing" memory (this page and
  // this tab) and the remembered rows. For the moment the page learns the
  // script has just been applied.
  function forgetMissing() {
    try { storage?.removeItem(MISSING_KEY_72) } catch { /* fine */ }
    call = make()
    forgetRows()
  }

  return {
    getBrokeragePublic, getBrokeragesOf, brokerageFor, brokerageKnown, getMyBrokerageState,
    openBrokerage, closeBrokerage, showMe, forgetMissing,
  }
}

// ---------------------------------------------------------------- in the browser

const tabStore = () => { try { return window.sessionStorage } catch { return null } }

// The database client, fetched on the first call (so this file can be read
// without it). A failure to load it is a failed call, like a dropped
// connection.
let client = null
const liveRpc = async (fn, args) => {
  if (!client) client = import('./supabase').then(m => m.supabase)
  let db
  try { db = await client } catch (err) { client = null; throw err }
  return db.rpc(fn, args)
}

const api = createBrokerageApi(liveRpc, { storage: tabStore() })

export const getBrokeragePublic = (id) => api.getBrokeragePublic(id)
export const getBrokeragesOf = (ids) => api.getBrokeragesOf(ids)
export const getMyBrokerageState = () => api.getMyBrokerageState()
export const openBrokerage = () => api.openBrokerage()
export const closeBrokerage = () => api.closeBrokerage()
export const showMe = (show) => api.showMe(show)
export const forgetMissing = () => api.forgetMissing()

// One person's brokerage row for a link: undefined while asking, null when
// there is none (not on a public page, a failed request, or script 72 not
// applied), else { profile_id, brokerage_id, brokerage_name, is_broker }.
// Rows drawn together share one request. A falsy id asks for nothing.
export function useBrokerageOf(id) {
  const key = isBrokerageId(id) ? id : null
  const [row, setRow] = useState(() => (key ? api.brokerageKnown(key) : null))
  useEffect(() => {
    if (!key) { setRow(null); return }
    let cancelled = false
    setRow(api.brokerageKnown(key))
    api.brokerageFor(key).then(r => { if (!cancelled) setRow(r) })
    return () => { cancelled = true }
  }, [key])
  return row
}
