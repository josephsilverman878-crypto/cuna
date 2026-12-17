// The emails of a tour request or a question.
//
//   POST /api/send-inquiry   { inquiryId }
//   header: Authorization: Bearer <the signed-in person's Supabase token>
//
// Signed in only. The request names one saved inquiry and nothing else; this
// route reads that row, its listing, the poster and the caller's own name
// with the service role, and builds both emails from those rows (see
// api/_inquiry.js for the rules and the wording). The inquiry must be the
// caller's own and only minutes old.
//
// It READS the database. It writes nothing. Without the service-role key it
// cannot check who is asking, so it sends nothing and says so.
//
// Env vars (Vercel, server-side only):
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY   who is asking, and the rows
//   RESEND_API_KEY                            the mail provider
//   INQUIRY_TEST_RECIPIENT                    optional: both emails go here

import { createClient } from '@supabase/supabase-js'
import { sendInquiryEmails } from './_inquiry.js'

export function makeStore(env = process.env) {
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL
  const key = env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const one = async (q) => { const { data, error } = await q; if (error) throw new Error(error.message); return data }
  return {
    // Who the token belongs to, checked with Supabase Auth. The address is
    // the one on their sign-in record, never one from the request.
    async callerFromToken(token) {
      if (!token) return null
      const { data, error } = await db.auth.getUser(token)
      const u = error ? null : data?.user
      if (!u?.id) return null
      return { id: u.id, email: u.email || null, emailConfirmed: !!(u.email_confirmed_at || u.confirmed_at) }
    },
    // The whole row: it is the snapshot of what the renter shared.
    inquiry(id) {
      return one(db.from('inquiries').select('*').eq('id', id).maybeSingle())
    },
    listing(id) {
      return one(db.from('listings').select('id, address, price, listing_type, status, poster_id').eq('id', id).maybeSingle())
    },
    // Name and address only. The same two columns listing_poster_contacts
    // hands the browser for a poster.
    profile(id) {
      return one(db.from('profiles').select('id, name, email').eq('id', id).maybeSingle())
    },
  }
}

export function makeMailer(env = process.env) {
  if (!env.RESEND_API_KEY) return null
  return {
    async send(payload) {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!r.ok) {
        const err = await r.json().catch(() => ({}))
        // The provider's reason only, never the email.
        console.error('Inquiry email refused:', r.status, err?.name || '', err?.message || '')
      }
      return { ok: r.ok }
    },
  }
}

// What this server instance already emailed (inquiry id -> time). Best
// effort: another instance does not see it. The real limits are the age of
// the row and the database's own limit on new inquiries.
const SENT = new Map()

// `deps` is for the tests; the route itself is called with (req, res) only.
export default async function handler(req, res, deps = {}) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }
  const env = deps.env || process.env
  const store = deps.store !== undefined ? deps.store : makeStore(env)
  const mail = deps.mail !== undefined ? deps.mail : makeMailer(env)
  // Fail closed: with no way to check the caller or read the rows, nothing
  // is sent.
  if (!store || !mail) {
    return res.status(503).json({ ok: false, code: 'not_set_up', error: 'Email is not set up here. Nothing was sent.' })
  }

  try {
    const auth = String(req.headers?.authorization || '')
    const caller = await store.callerFromToken(auth.startsWith('Bearer ') ? auth.slice(7).trim() : null)
    if (!caller) return res.status(401).json({ ok: false, code: 'sign_in', error: 'Sign in first' })

    const out = await sendInquiryEmails(
      { caller, body: req.body && typeof req.body === 'object' ? req.body : {} },
      { store, mail, sent: deps.sent || SENT, now: deps.now, env },
    )
    return res.status(out.status).json(out.json)
  } catch (err) {
    // The reason only.
    console.error('send-inquiry error:', err?.message)
    return res.status(500).json({ ok: false, code: 'error', error: 'Email send failed' })
  }
}
