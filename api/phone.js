// Phone verification, server side. One route, signed in only:
//
//   POST /api/phone  { action, ... }
//     set     { number, country }   save or change my number (it becomes unverified)
//     send    { channel }           send me a code: 'sms', 'call' or 'whatsapp'
//     check   { code }              here is the code I got
//     remove                        delete my number
//
// Off unless PHONE_VERIFY_ENABLED=true (404). Email and password stay the
// way people sign in; this only marks a number as verified. The decisions
// are in _phone.js, the SMS provider in _phone-provider.js, the counting in
// the database (55-phone.sql). Nothing here logs a number or a code.

import { createClient } from '@supabase/supabase-js'
import { PHONE_MESSAGES, checkCode, phoneVerifyOn, removeNumber, sendCode, setNumber } from './_phone.js'
import { makeProvider } from './_phone-provider.js'

function makeStore(env = process.env) {
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL
  const key = env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const one = async (q) => { const { data, error } = await q; if (error) throw new Error(error.message); return data }
  return {
    async userFromToken(token) {
      if (!token) return null
      const { data, error } = await db.auth.getUser(token)
      return error ? null : data?.user?.id || null
    },
    phone(userId) {
      return one(db.from('phone_numbers').select('e164, country, verified_at').eq('user_id', userId).maybeSingle())
    },
    setNumber(userId, e164, country) {
      return one(db.rpc('phone_set', { p_user: userId, p_e164: e164, p_country: country }))
    },
    removeNumber(userId) {
      return one(db.from('phone_numbers').delete().eq('user_id', userId))
    },
    beginSend(a) {
      return one(db.rpc('phone_begin_send', {
        p_user: a.userId, p_number_key: a.key, p_country: a.country, p_channel: a.channel, p_cost: a.cost,
        p_per_number_hour: a.perNumberHour, p_per_account_day: a.perAccountDay, p_wait_seconds: a.waitSeconds, p_daily_cap: a.dailyCap,
      }))
    },
    setEvent(id, fields) {
      return one(db.from('phone_verification_events').update(fields).eq('id', id))
    },
    logEvent(row) {
      return one(db.from('phone_verification_events').insert(row))
    },
    checkGate(a) {
      return one(db.rpc('phone_check_gate', { p_user: a.userId, p_number_key: a.key, p_max_wrong: a.maxWrong, p_expiry_seconds: a.expirySeconds }))
    },
    finishVerify(userId, e164, maxAccounts) {
      return one(db.rpc('phone_finish_verify', { p_user: userId, p_e164: e164, p_max_accounts: maxAccounts }))
    },
  }
}

const ACTIONS = { set: setNumber, send: sendCode, check: checkCode, remove: removeNumber }

export default async function handler(req, res) {
  if (!phoneVerifyOn()) return res.status(404).json({ error: 'Not found' })
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
  const body = req.body || {}
  const run = ACTIONS[body.action]
  if (!run) return res.status(400).json({ ok: false, code: 'bad_request', message: 'Bad request' })

  const store = makeStore()
  if (!store) return res.status(503).json({ ok: false, code: 'not_set_up', message: PHONE_MESSAGES.not_set_up })
  const auth = String(req.headers?.authorization || '')
  const userId = await store.userFromToken(auth.startsWith('Bearer ') ? auth.slice(7).trim() : null)
  if (!userId) return res.status(401).json({ ok: false, code: 'sign_in', message: PHONE_MESSAGES.sign_in })

  const needsProvider = body.action === 'send' || body.action === 'check'
  const provider = needsProvider ? makeProvider() : null
  if (needsProvider && !provider) return res.status(503).json({ ok: false, code: 'not_set_up', message: PHONE_MESSAGES.not_set_up })

  try {
    const out = await run({
      userId,
      number: typeof body.number === 'string' ? body.number : '',
      country: typeof body.country === 'string' ? body.country : '',
      channel: typeof body.channel === 'string' ? body.channel : 'sms',
      code: typeof body.code === 'string' || typeof body.code === 'number' ? String(body.code) : '',
    }, { store, provider })
    // A refusal is an answer, not a server error: 200 with ok:false and a reason.
    return res.status(200).json(out)
  } catch (err) {
    // The reason only. Error text from the database never includes the number.
    console.error('Phone verification failed:', body.action, err.message)
    return res.status(500).json({ ok: false, code: 'provider_down', message: PHONE_MESSAGES.provider_down })
  }
}
