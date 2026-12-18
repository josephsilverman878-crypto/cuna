// Fakes for the agent verification tests: a store that answers the way
// 60-verify-agents.sql is specified to, a State lookup and a mailer.
// Not a test file (the test:verify glob is verify-*.test.mjs).
import { REFUSE_REASONS } from '../src/lib/verifyRules.js'

export const ENV = {
  POSTER_VERIFY_ENABLED: 'true', POSTER_WORK_EMAIL_ENABLED: 'true',
  SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key-0123456789', VERCEL_ENV: 'production', RESEND_API_KEY: 're_test',
}
export const JANE_ID = '11111111-1111-4111-8111-111111111111'
export const OTHER_ID = '22222222-2222-4222-8222-222222222222'
export const ADMIN_ID = '99999999-9999-4999-8999-999999999999'
export const JANE_ROW = {
  license_number: '10401234567', license_holder_name: 'PUBLIC JANE Q', license_type: 'REAL ESTATE SALESPERSON',
  business_name: 'COMPASS', business_city: 'NEW YORK', license_expiration_date: '2027-05-01T00:00:00.000',
}

export function fakeStore({ now = () => Date.parse('2026-12-17T15:00:00Z') } = {}) {
  const s = {
    users: new Map(), rows: new Map(), codes: new Map(), domains: [], events: [], calls: [], verified: new Map(),
  }
  const DAY = 86400000
  const iso = () => new Date(now()).toISOString()
  const ev = (profile, kind, result, detail = {}) => s.events.push({ profile, kind, result, detail, at: now() })
  const recent = (kind, result, test) => s.events.filter(e => e.kind === kind && e.result === result && now() - e.at < DAY && test(e)).length
  const takenBy = (id, license) => [...s.rows.entries()].some(([pid, r]) => pid !== id && r.dos_license_number === license && r.level >= 2 && r.state !== 'refused')
  const recompute = (id) => {
    const r = s.rows.get(id)
    if (!r) return
    const want = r.state !== 'refused' && ((r.state === 'open' && r.level >= 2 && (r.track === 'owner' || r.proof_license_key === r.dos_license_number)) ||
      (r.l2_due_by && Date.parse(r.l2_due_by) > now()))
    s.verified.set(id, !!want)
  }
  const grant = (id, addressHash, domain) => {
    const r = s.rows.get(id)
    if (!r || r.track !== 'agent' || r.level !== 1 || r.state !== 'open') return 'not_l1'
    if (takenBy(id, r.dos_license_number)) return 'license_taken'
    if (!s.domains.some(d => d.domain === domain && d.firm_key === r.dos_business_key)) return 'unknown_domain'
    if ([...s.rows.entries()].some(([pid, x]) => pid !== id && x.proof_address_hash === addressHash)) return 'address_used'
    Object.assign(r, {
      level: 2, person_proof: 'work_email', person_proved_at: iso(), proof_license_key: r.dos_license_number,
      proof_holder_name: r.dos_holder_name, proof_business_key: r.dos_business_key, proof_business_name: r.dos_business_name,
      proof_address_hash: addressHash,
    })
    s.codes.delete(id)
    recompute(id)
    ev(id, 'work_email', 'pass')
    return 'ok'
  }
  const call = (name, fn) => async (...args) => { s.calls.push(name); return fn(...args) }
  return {
    s,
    addUser(id, u) { s.users.set(id, { role: 'poster', confirmed: true, license_type: null, is_admin: false, ...u }); s.verified.set(id, !!u.verified) },
    addDomain(domain, firm_key) { s.domains.push({ domain, firm_key }) },
    userFromToken: call('userFromToken', (token) => {
      const id = String(token || '').replace(/^token-/, '')
      return s.users.has(id) ? { id, email: s.users.get(id).email } : null
    }),
    row: call('row', (id) => (s.rows.has(id) ? { profile_id: id, ...s.rows.get(id) } : null)),
    profile: call('profile', (id) => { const u = s.users.get(id); return u ? { name: u.name, role: u.role, license_type: u.license_type } : null }),
    claimGate: call('claimGate', (id, maxDay) => {
      const u = s.users.get(id)
      if (!u || u.role !== 'poster') return { ok: false, code: 'not_poster' }
      if (!u.confirmed) return { ok: false, code: 'email_unconfirmed' }
      if (s.rows.get(id)?.state === 'refused') return { ok: false, code: 'refused' }
      if (s.rows.get(id)?.state === 'in_review') return { ok: false, code: 'already' }
      if (recent('license_check', 'started', e => e.profile === id) >= maxDay) return { ok: false, code: 'limit' }
      ev(id, 'license_check', 'started')
      return { ok: true, code: 'ok', email: u.email, name: u.name, typed_owner: u.license_type === 'owner' }
    }),
    event: call('event', (id, kind, result, detail) => { ev(id, kind, result, detail) }),
    licenseStore: call('licenseStore', (id, snap, nameMatch) => {
      let r = s.rows.get(id)
      if (!r) {
        r = { track: 'agent', level: 0, state: 'open', state_reason: null, l2_due_by: s.verified.get(id) ? new Date(now() + 30 * DAY).toISOString() : null }
        s.rows.set(id, r)
      } else if (r.dos_license_number && r.dos_license_number !== snap.license_number) {
        Object.assign(r, { level: 0, person_proof: null, person_proved_at: null, proof_license_key: null, proof_address_hash: null })
      }
      Object.assign(r, {
        track: 'agent', dos_license_number: snap.license_number, dos_holder_name: snap.holder_name, dos_license_type: snap.license_type,
        dos_business_name: snap.business_name, dos_business_key: snap.business_key, dos_business_city: snap.business_city,
        dos_expires_on: snap.expires_on, name_match: nameMatch, level: nameMatch ? Math.max(1, r.level) : 0,
      })
      recompute(id)
      ev(id, 'license_check', nameMatch ? 'matched' : 'name_differs')
      return {
        track: r.track, level: r.level, state: r.state, state_reason: r.state_reason, license_tail: snap.license_number.slice(-4),
        holder_name: snap.holder_name, license_type: snap.license_type, business_name: snap.business_name, expires_on: snap.expires_on,
        name_match: nameMatch, person_proof: r.person_proof ?? null, proved_on: null, review_requested_at: null, l2_due_by: r.l2_due_by,
        taken: takenBy(id, snap.license_number),
      }
    }),
    workEmailBegin: call('workEmailBegin', (a) => {
      const r = s.rows.get(a.profileId)
      if (!r || r.track !== 'agent' || r.level !== 1 || r.state !== 'open') return 'not_l1'
      if (takenBy(a.profileId, r.dos_license_number)) return 'license_taken'
      if (!s.domains.some(d => d.domain === a.domain && d.firm_key === r.dos_business_key)) return 'unknown_domain'
      if ([...s.rows.entries()].some(([pid, x]) => pid !== a.profileId && x.proof_address_hash === a.addressHash)) return 'address_used'
      const mine = s.events.filter(e => e.kind === 'work_email' && e.result === 'sent' && e.profile === a.profileId)
      if (mine.some(e => now() - e.at < a.waitSeconds * 1000)) return 'wait'
      if (recent('work_email', 'sent', e => e.profile === a.profileId) >= a.perAccountDay) return 'account_limit'
      if (recent('work_email', 'sent', e => e.detail.address_hash === a.addressHash) >= a.perAddressDay) return 'address_limit'
      if (recent('work_email', 'sent', e => e.detail.domain === a.domain) >= a.perDomainDay) return 'domain_limit'
      s.codes.set(a.profileId, { address_hash: a.addressHash, domain: a.domain, license_key: r.dos_license_number, code_hash: a.codeHash, expires_at: now() + a.ttlSeconds * 1000, wrong_tries: 0 })
      ev(a.profileId, 'work_email', 'sent', { address_hash: a.addressHash, domain: a.domain })
      return 'ok'
    }),
    workEmailCheck: call('workEmailCheck', (id, codeHash, maxWrong) => {
      const c = s.codes.get(id)
      if (!c || c.license_key !== s.rows.get(id)?.dos_license_number) return 'no_code'
      if (c.expires_at < now()) return 'expired'
      if (c.wrong_tries >= maxWrong) return 'too_many'
      if (c.code_hash !== codeHash) { c.wrong_tries += 1; return 'wrong:' + (maxWrong - c.wrong_tries) }
      return grant(id, c.address_hash, c.domain)
    }),
    workEmailPass: call('workEmailPass', (id, addressHash, domain) => {
      const u = s.users.get(id)
      if (!u?.confirmed || u.email.toLowerCase().split('@').pop() !== domain) return 'email_unconfirmed'
      return grant(id, addressHash, domain)
    }),
    reviewRequest: call('reviewRequest', (id) => {
      let r = s.rows.get(id)
      if (!r && s.users.get(id)?.license_type === 'owner') { r = { track: 'owner', level: 0, state: 'open' }; s.rows.set(id, r) }
      if (!r || (r.track === 'agent' && !r.dos_license_number)) return { code: 'no_license' }
      if (r.state === 'in_review') return { code: 'already' }
      if (r.state === 'refused') return { code: 'refused' }
      if (r.level >= 2) return { code: 'verified' }
      r.state = 'in_review'; r.review_requested_at = iso()
      ev(id, 'review', 'requested')
      return { code: 'ok', requested_at: r.review_requested_at }
    }),
    waiting: call('waiting', () => {
      const asked = [...s.rows.values()].filter(r => r.state === 'in_review').map(r => r.review_requested_at).sort()
      return { count: asked.length, oldest: asked[0] || null }
    }),
    adminDecide: call('adminDecide', (actor, id, decision, reason) => {
      if (!s.users.get(actor)?.is_admin) return { code: 'not_admin' }
      const u = s.users.get(id)
      let r = s.rows.get(id)
      if (decision === 'approve') {
        if (!r || (r.track === 'agent' && !r.dos_license_number)) {
          // As the SQL: a refused account with no license goes back to the start.
          if (r && r.state === 'refused') {
            Object.assign(r, { state: 'open', state_reason: null, decided_by: actor, decided_at: iso() })
            recompute(id)
            return { code: 'reopened', email: u.email, name: u.name, at: r.decided_at, reason: null }
          }
          return { code: 'no_check' }
        }
        if (r.track === 'agent' && takenBy(id, r.dos_license_number)) return { code: 'license_taken' }
        Object.assign(r, { level: 2, person_proof: 'admin', person_proved_at: iso(), proof_license_key: r.dos_license_number ?? null, state: 'open', decided_by: actor, decided_at: iso() })
        recompute(id)
        return { code: 'approved', email: u.email, name: u.name, at: r.decided_at, reason: null }
      }
      if (!Object.hasOwn(REFUSE_REASONS, reason)) return { code: 'bad_reason' }
      if (!r) { r = { track: 'agent', level: 0 }; s.rows.set(id, r) }
      Object.assign(r, { state: 'refused', state_reason: reason, level: Math.min(r.level, 1), person_proof: null, proof_license_key: null, proof_address_hash: null, l2_due_by: null, decided_by: actor, decided_at: iso() })
      recompute(id)
      return { code: 'refused', email: u.email, name: u.name, at: r.decided_at, reason }
    }),
  }
}

// state: { rows, down } -> the object makeState() returns.
export function fakeState(rows = [JANE_ROW]) {
  const st = { rows, down: false, asked: [] }
  return {
    st,
    async license(key) {
      st.asked.push(key)
      if (st.down) throw new Error('data.ny.gov answered 503')
      return st.rows.filter(r => String(r.license_number).toUpperCase() === key)
    },
  }
}

export function fakeMailer() {
  const sent = []
  const send = async (m) => { sent.push(m); return { ok: !send.fail } }
  send.sent = sent
  send.fail = false
  return send
}

export function fakeRes() {
  const res = { code: 0, body: null }
  res.status = (c) => { res.code = c; return res }
  res.json = (b) => { res.body = b; return res }
  return res
}
