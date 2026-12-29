// A stand-in for the database side of the daily email budget
// (sql/74-email-budget-and-tracking.sql), for the tests. It follows the SQL
// function by function: the same decisions, the same states. It keeps every
// call it was handed in `calls`, so a test can read exactly what the server
// tried to write down. No network, no database.
import { nyDay, nyDayAfter } from '../api/_email-budget.js'

const PROVIDER_ID = /^[A-Za-z0-9_-]{1,100}$/

// now: () => ms, the test's clock.
// missing: a Postgres/PostgREST code ('PGRST202', '42883') -> every function answers "not there".
// broken: every call throws (the database does not answer).
export function fakeEmailDb({ now = () => Date.now(), missing = '', broken = false } = {}) {
  const db = { rows: [], calls: [], seq: 0, missing, broken, limits: null }
  const id = () => `e0000000-0000-4000-8000-${String(++db.seq).padStart(12, '0')}`
  const today = () => nyDay(now())
  const iso = () => new Date(now()).toISOString()
  const used = (day) => db.rows.filter(r => r.send_on === day && (r.status === 'reserved' || r.status === 'sent')).length
  const add = (row) => { const r = { id: id(), provider_id: null, attempts: 0, delivered_at: null, opened_at: null, clicked_at: null, created_at: iso(), seq: db.seq, ...row }; db.rows.push(r); return r }

  const fns = {
    email_reserve({ p_kind, p_priority, p_ref, p_mode = 'hold', p_send_on = null, p_daily = 100, p_lead = 90, p_other = 70 }) {
      if (!/^[a-z_]{1,40}$/.test(String(p_kind)) || !(p_priority >= 1 && p_priority <= 3) || !['hold', 'refuse', 'count'].includes(p_mode)) throw Object.assign(new Error('bad'), { code: '22023' })
      const daily = Math.max(1, p_daily)
      const lead = Math.max(0, Math.min(p_lead, daily))
      const other = Math.max(0, Math.min(p_other, lead))
      db.limits = { daily, lead, other }
      const cap = p_priority <= 2 ? lead : other
      let day = p_send_on || today()
      if (day < today()) day = today()
      const n = used(day)
      if (p_mode === 'count' || n < cap) {
        const r = add({ kind: p_kind, priority: p_priority, ref_id: p_ref || null, status: 'reserved', send_on: day })
        return { decision: 'send', id: r.id, used: n + 1, send_on: day }
      }
      if (p_mode === 'refuse') return { decision: 'full', id: null, used: n, send_on: day }
      let r = p_ref ? db.rows.find(x => x.status === 'held' && x.kind === p_kind && x.ref_id === p_ref) : null
      if (r) r.send_on = nyDayAfter(day)
      else r = add({ kind: p_kind, priority: p_priority, ref_id: p_ref || null, status: 'held', send_on: nyDayAfter(day) })
      return { decision: 'held', id: r.id, used: n, send_on: nyDayAfter(day) }
    },
    email_settle({ p_id, p_status, p_provider_id = null }) {
      if (!['sent', 'failed', 'cancelled'].includes(p_status)) throw Object.assign(new Error('bad'), { code: '22023' })
      const pid = PROVIDER_ID.test(String(p_provider_id || '')) ? p_provider_id : null
      if (!p_id) {
        if (!pid || p_status !== 'cancelled') return false
        const hit = db.rows.filter(r => r.provider_id === pid && (r.status === 'reserved' || r.status === 'sent'))
        hit.forEach(r => { r.status = 'cancelled' })
        return hit.length > 0
      }
      const r = db.rows.find(x => x.id === p_id)
      if (!r) return false
      const allowed = r.status === 'reserved' || (r.status === 'sent' && p_status === 'cancelled') || (r.status === 'held' && (p_status === 'cancelled' || p_status === 'failed'))
      if (!allowed) return false
      r.status = p_status
      if (pid) r.provider_id = pid
      return true
    },
    email_event({ p_provider_id, p_event, p_at = null }) {
      if (!PROVIDER_ID.test(String(p_provider_id || ''))) return false
      if (p_event !== 'delivered' && p_event !== 'opened') return false
      const hit = db.rows.filter(r => r.provider_id === p_provider_id)
      for (const r of hit) {
        r.delivered_at = r.delivered_at || p_at || iso()
        if (p_event === 'opened') r.opened_at = r.opened_at || p_at || iso()
        if (r.status === 'reserved') r.status = 'sent'
      }
      return hit.length > 0
    },
    email_click({ p_ref }) {
      const r = db.rows.filter(x => x.ref_id === p_ref && x.kind === 'outside_lead' && x.status === 'sent').sort((a, b) => b.seq - a.seq)[0]
      if (!r || r.clicked_at) return false
      r.clicked_at = iso()
      return true
    },
    email_held({ p_limit = 50 }) {
      return db.rows.filter(r => r.status === 'held' && r.send_on <= today())
        .sort((a, b) => a.priority - b.priority || a.seq - b.seq).slice(0, p_limit)
        .map(r => ({ id: r.id, kind: r.kind, ref: r.ref_id, priority: r.priority, attempts: r.attempts }))
    },
    email_attempt({ p_id, p_max = 5 }) {
      const r = db.rows.find(x => x.id === p_id && x.status === 'held')
      if (!r) return null
      r.attempts += 1
      if (r.attempts >= p_max) r.status = 'failed'
      return r.status
    },
  }

  db.rpc = async (name, args) => {
    db.calls.push({ name, args: JSON.parse(JSON.stringify(args)) })
    if (db.broken) throw new Error('fetch failed')
    if (db.missing) return { data: null, error: { code: db.missing, message: 'Could not find the function public.' + name } }
    if (!fns[name]) return { data: null, error: { code: 'PGRST202', message: 'no such function' } }
    try { return { data: fns[name](args), error: null } } catch (err) { return { data: null, error: { code: err.code || 'XX000', message: err.message } } }
  }
  // The one read of the table the server makes (wentOut() in
  // api/_email-budget.js): email_log by kind and ref, oldest first. Any
  // other table, or the database down, answers an error.
  db.reads = []
  db.from = (table) => {
    const q = { table, eq: [] }
    const chain = {
      select(cols) { q.cols = cols; return chain },
      eq(col, val) { q.eq.push([col, val]); return chain },
      order() { return chain },
      limit() { return chain },
      then(resolve, reject) {
        db.reads.push({ table: q.table, cols: q.cols, eq: q.eq })
        const run = async () => {
          if (db.broken) throw new Error('fetch failed')
          if (db.missing || q.table !== 'email_log') return { data: null, error: { code: '42P01', message: 'no such table' } }
          const rows = db.rows.filter(r => q.eq.every(([c, v]) => r[c] === v)).sort((a, b) => a.seq - b.seq)
          return { data: rows.map(r => ({ id: r.id, status: r.status, created_at: new Date(Date.parse(r.created_at) + r.seq).toISOString() })), error: null }
        }
        return run().then(resolve, reject)
      },
    }
    return chain
  }
  db.count = (status) => db.rows.filter(r => r.status === status).length
  db.usedOn = used
  return db
}

// A stand-in for the email provider: a fetch() that takes every email and
// gives each an id. `sent` holds the parsed payloads in order.
export function fakeProvider({ refuse = false } = {}) {
  const p = { sent: [], cancelled: [], refuse }
  p.fetch = async (url, init = {}) => {
    if (/\/cancel$/.test(String(url))) { p.cancelled.push(String(url)); return new Response('{}', { status: 200 }) }
    if (p.refuse) return new Response(JSON.stringify({ name: 'validation_error', message: 'no' }), { status: 422 })
    const body = JSON.parse(init.body)
    p.sent.push(body)
    return new Response(JSON.stringify({ id: 're_' + p.sent.length }), { status: 200 })
  }
  return p
}
