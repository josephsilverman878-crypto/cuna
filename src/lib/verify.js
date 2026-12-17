import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import { lookupLicense } from './licenseCheck'
import { DATASET_ID, licenseKey, normKey, pickLicenseRow, snapshotFromRow } from './verifyRules'

// Agent verification in the browser (docs/verification-build-contract.md),
// behind VITE_POSTER_VERIFY_ENABLED. This is the ONLY file in src/ that
// reads the two flags, calls /api/verify, or names a database function of
// 60-verify-agents.sql. Every caller below returns early with the flag off,
// so with it off nothing here can reach the route or the database (the SQL
// may not be applied yet). The words are in verifyCopy.js; the rules shared
// with the server are in verifyRules.js.

// Off unless VITE_POSTER_VERIFY_ENABLED=true. Off means today's sign-up,
// today's manual approval in /admin and today's "Verified by Cuna" pill.
export const VERIFY_ON = import.meta.env.VITE_POSTER_VERIFY_ENABLED === 'true'

// Off unless both are on. Off: "Use my work email" is not offered and every
// agent is checked by a person.
export const WORK_EMAIL_ON = VERIFY_ON && import.meta.env.VITE_POSTER_WORK_EMAIL_ENABLED === 'true'

const OFF = { ok: false, code: 'off', message: 'This is not available yet.' }
const DOWN = { ok: false, code: 'down', message: 'That did not work. Please try again in a few minutes.' }
const offRpc = () => ({ data: null, error: { code: 'off', message: 'Verification is off.' } })

// Returns the server's answer: { ok: true, ... } or { ok: false, code, message }.
// The log line carries the action and the HTTP status, never what was typed.
export async function callVerify(action, body = {}) {
  if (!VERIFY_ON) return OFF
  try {
    const { data } = await supabase.auth.getSession()
    const token = data?.session?.access_token
    if (!token) return { ok: false, code: 'sign_in', message: 'Sign in first.' }
    const resp = await fetch('/api/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ ...body, action }),
    })
    const out = await resp.json().catch(() => null)
    if (!out || typeof out.ok !== 'boolean') { console.error('Verify step failed:', action, resp.status); return DOWN }
    if (!out.ok && !out.message) out.message = DOWN.message
    return out
  } catch (err) {
    console.error('Verify step failed:', action, err?.name || 'error')
    return DOWN
  }
}

export const claimLicense = (licenseNumber) => callVerify('license_claim', { license_number: licenseNumber })
export const sendWorkEmailCode = (email) => (WORK_EMAIL_ON ? callVerify('work_email_send', { email }) : Promise.resolve(OFF))
export const checkWorkEmailCode = (code) => (WORK_EMAIL_ON ? callVerify('work_email_check', { code }) : Promise.resolve(OFF))
export const requestReview = () => callVerify('review_request')
export const adminDecide = (profileId, decision, reason) => callVerify('admin_decide', { profile_id: profileId, decision, ...(reason ? { reason } : {}) })

// My own verification object, or null when I have not started.
export async function myVerification() {
  if (!VERIFY_ON) return offRpc()
  const { data, error } = await supabase.rpc('my_verification')
  return { data: error ? null : (data || null), error }
}

// The "Licensed agent" rows for these posters. Only an agent who is verified
// at level 2 comes back; an owner, or an account still finishing, does not.
export async function posterBadges(ids) {
  const list = [...new Set((ids || []).filter(Boolean))].slice(0, 200)
  if (!VERIFY_ON || list.length === 0) return { data: [], error: null }
  const { data, error } = await supabase.rpc('poster_badge', { p_ids: list })
  return { data: error ? [] : (data || []), error }
}

export async function adminVerifyQueue(state) {
  if (!VERIFY_ON) return offRpc()
  const { data, error } = await supabase.rpc('admin_verify_queue', { p_state: state === 'refused' ? 'refused' : 'in_review' })
  return { data: error ? null : (data || []), error }
}

export async function adminFirmDomains() {
  if (!VERIFY_ON) return offRpc()
  const { data, error } = await supabase.rpc('admin_firm_domains')
  return { data: error ? null : (data || []), error }
}

export async function adminFirmDomainAdd(domain, businessName) {
  if (!VERIFY_ON) return offRpc()
  return supabase.rpc('admin_firm_domain_add', { p_domain: domain, p_business_name: businessName })
}

export async function adminFirmDomainRemove(domain, firmKey) {
  if (!VERIFY_ON) return offRpc()
  return supabase.rpc('admin_firm_domain_remove', { p_domain: domain, p_firm_key: firmKey })
}

// The State's public record for a number typed on the sign-up screen, read
// from the browser. It proves nothing; the server reads it again after
// sign-in. Returns { status, snapshot }: status 'bad_number', 'found',
// 'not_found', 'office', 'no_brokerage' or 'state_down'.
export async function previewLicense(number) {
  const key = licenseKey(number)
  if (!VERIFY_ON || !key) return { status: 'bad_number', snapshot: null }
  try {
    const rows = await lookupLicense(key)
    const { status, row } = pickLicenseRow(rows)
    return { status, snapshot: row ? snapshotFromRow(row) : null }
  } catch {
    return { status: 'state_down', snapshot: null }
  }
}

// /admin, the firm-domain form: how many active licenses the State lists
// under this exact business name. A number only; no names are read.
// Returns { count } or { count: null } when the State did not answer.
export async function firmLicenseCount(businessName) {
  const key = normKey(businessName)
  if (!VERIFY_ON || !key) return { count: null }
  try {
    const name = String(businessName).trim().toUpperCase().replace(/'/g, "''")
    const url = `https://data.ny.gov/resource/${DATASET_ID}.json?$select=count(*)&$where=${encodeURIComponent(`upper(business_name)='${name}'`)}`
    const res = await fetch(url, { headers: { Accept: 'application/json' } })
    if (!res.ok) return { count: null }
    const rows = await res.json()
    const n = Number(rows?.[0]?.count)
    return { count: Number.isFinite(n) ? n : null }
  } catch {
    return { count: null }
  }
}

// ---- hooks ----

// The signed-in poster's verification object.
// { v, loaded, failed, reload, setV }. With the flag off, or for anyone who
// is not a poster, it asks for nothing and stays { v: null, loaded: false }.
export function useMyVerification(profile) {
  const active = VERIFY_ON && profile?.role === 'poster'
  const id = active ? profile.id : null
  const [state, setState] = useState({ v: null, loaded: false, failed: false })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!id) { setState({ v: null, loaded: false, failed: false }); return }
    let cancelled = false
    myVerification()
      .then(({ data, error }) => {
        if (cancelled) return
        if (error) console.error('Verification did not load:', error.code || 'error')
        setState({ v: data, loaded: true, failed: Boolean(error) })
      })
      .catch(() => { if (!cancelled) setState({ v: null, loaded: true, failed: true }) })
    return () => { cancelled = true }
  }, [id, attempt])

  const reload = useCallback(() => setAttempt(n => n + 1), [])
  const setV = useCallback((v) => setState({ v: v || null, loaded: true, failed: false }), [])
  return { ...state, reload, setV }
}

// One poster's badge row: undefined while asking, null when there is none.
// Answers are kept for the life of the page, so a pill and the lines beside
// it share one request. A failed request is nobody's badge.
const badgeKnown = new Map()     // id -> row | null
const badgeAsking = new Map()    // id -> Promise

function badgeFor(id) {
  if (badgeKnown.has(id)) return Promise.resolve(badgeKnown.get(id))
  if (!badgeAsking.has(id)) {
    badgeAsking.set(id, posterBadges([id])
      .then(({ data, error }) => {
        const row = (data || []).find(r => r.profile_id === id) || null
        if (!error) badgeKnown.set(id, row)
        else console.error('Badge check failed:', error.code || 'error')
        return row
      })
      .catch(() => null)
      .finally(() => badgeAsking.delete(id)))
  }
  return badgeAsking.get(id)
}

export function usePosterBadge(posterId) {
  const id = VERIFY_ON && posterId ? posterId : null
  const [row, setRow] = useState(() => (id ? badgeKnown.get(id) : null))
  useEffect(() => {
    if (!id) { setRow(null); return }
    let cancelled = false
    setRow(badgeKnown.get(id))
    badgeFor(id).then(r => { if (!cancelled) setRow(r) })
    return () => { cancelled = true }
  }, [id])
  return row
}
