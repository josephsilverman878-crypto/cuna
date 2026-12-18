// Agent verification: the real database store and the State lookup.
//
// The store uses the service role. Every write goes through a function of
// 60-verify-agents.sql, called by parameter NAME; the three reads are plain
// selects the service role is granted. The caller's token is used for one
// thing only: asking Supabase Auth who it belongs to.
//
// Nothing is made, and nothing is called, unless /api/verify or the daily
// re-check is switched on (their callers check the flag first). A leading
// underscore keeps Vercel from exposing this file as a route.

import { createClient } from '@supabase/supabase-js'
import { DATASET_ID, licenseKey } from '../src/lib/verifyRules.js'
import { timedFetch } from './_outbound.js'

// The review notice counts at most this many waiting accounts.
export const WAITING_LIMIT = 200

export function makeStore(env = process.env) {
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL
  const key = env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  // The message only: details and hints can carry row values.
  const one = async (q) => { const { data, error } = await q; if (error) throw new Error(error.message); return data }
  return {
    async userFromToken(token) {
      if (!token) return null
      const { data, error } = await db.auth.getUser(token)
      return error || !data?.user?.id ? null : { id: data.user.id, email: data.user.email || '' }
    },
    row(profileId) {
      return one(db.from('poster_verification').select('*').eq('profile_id', profileId).maybeSingle())
    },
    profile(profileId) {
      return one(db.from('profiles').select('name, role, license_type').eq('id', profileId).maybeSingle())
    },
    claimGate(profileId, maxDay) {
      return one(db.rpc('verify_claim_gate', { p_profile: profileId, p_max_day: maxDay }))
    },
    event(profileId, kind, result, detail) {
      return one(db.rpc('verify_event', { p_profile: profileId, p_kind: kind, p_result: result, p_detail: detail || {} }))
    },
    licenseStore(profileId, snapshot, nameMatch, version) {
      return one(db.rpc('verify_license_store', { p_profile: profileId, p_snapshot: snapshot, p_name_match: nameMatch, p_version: version }))
    },
    workEmailBegin(a) {
      return one(db.rpc('verify_work_email_begin', {
        p_profile: a.profileId, p_address_hash: a.addressHash, p_domain: a.domain, p_code_hash: a.codeHash,
        p_ttl_seconds: a.ttlSeconds, p_wait_seconds: a.waitSeconds, p_per_account_day: a.perAccountDay,
        p_per_address_day: a.perAddressDay, p_per_domain_day: a.perDomainDay,
      }))
    },
    workEmailCheck(profileId, codeHash, maxWrong) {
      return one(db.rpc('verify_work_email_check', { p_profile: profileId, p_code_hash: codeHash, p_max_wrong: maxWrong }))
    },
    workEmailPass(profileId, addressHash, domain) {
      return one(db.rpc('verify_work_email_pass', { p_profile: profileId, p_address_hash: addressHash, p_domain: domain }))
    },
    reviewRequest(profileId) {
      return one(db.rpc('verify_review_request', { p_profile: profileId }))
    },
    // How many accounts are waiting for a person, and since when the longest
    // has waited. Times only: no name, no license, no address.
    async waiting() {
      const rows = await one(db.from('poster_verification').select('review_requested_at')
        .eq('state', 'in_review').order('review_requested_at', { ascending: true }).limit(WAITING_LIMIT))
      const list = Array.isArray(rows) ? rows : []
      return { count: list.length, oldest: list[0]?.review_requested_at || null }
    },
    adminDecide(actor, profileId, decision, reason) {
      return one(db.rpc('verify_admin_decide', { p_actor: actor, p_profile: profileId, p_decision: decision, p_reason: reason }))
    },
    recheckList(limit) {
      return one(db.rpc('verify_recheck_list', { p_limit: limit }))
    },
    recheckRecord(version, rowCount, results) {
      return one(db.rpc('verify_recheck_record', { p_version: version, p_row_count: rowCount, p_results: results }))
    },
  }
}

// New York State's public list. Read-only. Every number put into a query
// has passed licenseKey(), so it is letters and digits only.
const RESOURCE = `https://data.ny.gov/resource/${DATASET_ID}.json`
const VIEW = `https://data.ny.gov/api/views/${DATASET_ID}.json`
export const STATE_TIMEOUT_MS = 8000

export function makeState(env = process.env, fetchImpl, timeoutMs = STATE_TIMEOUT_MS) {
  const headers = { Accept: 'application/json', ...(env.SOCRATA_APP_TOKEN ? { 'X-App-Token': env.SOCRATA_APP_TOKEN } : {}) }
  async function get(url) {
    // The shared time limit (api/_outbound.js): headers and body together.
    const resp = await timedFetch(url, { headers }, { timeoutMs, fetchImpl, label: 'data.ny.gov' })
    if (!resp.ok) throw new Error('data.ny.gov answered ' + resp.status)
    return resp.json()
  }
  const rowsOf = (data) => { if (!Array.isArray(data)) throw new Error('data.ny.gov answered with no rows list'); return data }
  return {
    // The rows for ONE number a signed-in person typed.
    async license(number) {
      const key = licenseKey(number)
      if (!key) throw new Error('bad license key')
      return rowsOf(await get(`${RESOURCE}?$where=${encodeURIComponent(`upper(license_number)='${key}'`)}&$limit=20`))
    },
    // The rows for numbers Cuna already stores (the daily re-check).
    async licenses(numbers) {
      const keys = [...new Set((numbers || []).map(licenseKey).filter(Boolean))]
      if (keys.length === 0) return []
      const list = keys.map(k => `'${k}'`).join(',')
      return rowsOf(await get(`${RESOURCE}?$where=${encodeURIComponent(`upper(license_number) in (${list})`)}&$limit=5000`))
    },
    // When the State last changed the file, in seconds.
    async version() {
      const view = await get(VIEW)
      const v = Number(view?.rowsUpdatedAt)
      if (!Number.isFinite(v) || v <= 0) throw new Error('data.ny.gov gave no version')
      return v
    },
    async count() {
      const data = rowsOf(await get(`${RESOURCE}?$select=${encodeURIComponent('count(*)')}`))
      const n = Number(data[0] && Object.values(data[0])[0])
      if (!Number.isFinite(n)) throw new Error('data.ny.gov gave no count')
      return n
    },
  }
}
