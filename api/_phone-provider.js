// Phone verification: the SMS provider, behind one small interface so it
// can be swapped (and faked in tests). A leading underscore keeps Vercel
// from exposing this file as a route.
//
//   start(e164, channel)  -> { ok: true } | { ok: false, error }
//   check(e164, code)     -> { status }   'approved' | 'wrong' | 'expired' | 'too_many' | 'down'
//   channels              -> which of 'sms' | 'call' | 'whatsapp' it offers
//
// start() errors: 'invalid_number', 'cannot_receive' (a landline, or a
// country the provider is set not to send to), 'provider_limit' (the
// provider's own send limit for this number), 'down'.
//
// The provider makes, sends and checks the code. Cuna never sees a code it
// did not get from the person typing it, and never stores one.
//
// Default: Twilio Verify. Keys are server-only (never VITE_):
//   TWILIO_ACCOUNT_SID, TWILIO_VERIFY_SERVICE_SID, and either
//   TWILIO_API_KEY_SID + TWILIO_API_KEY_SECRET (preferred) or TWILIO_AUTH_TOKEN.

export const CHANNELS = ['sms', 'call', 'whatsapp']

function twilio(env, fetchImpl) {
  const service = env.TWILIO_VERIFY_SERVICE_SID
  const user = env.TWILIO_API_KEY_SID || env.TWILIO_ACCOUNT_SID
  const pass = env.TWILIO_API_KEY_SID ? env.TWILIO_API_KEY_SECRET : env.TWILIO_AUTH_TOKEN
  if (!service || !user || !pass) return null
  const base = `https://verify.twilio.com/v2/Services/${encodeURIComponent(service)}`
  const headers = {
    Authorization: 'Basic ' + Buffer.from(`${user}:${pass}`).toString('base64'),
    'Content-Type': 'application/x-www-form-urlencoded',
  }
  const post = async (path, fields) => {
    try {
      const resp = await fetchImpl(base + path, { method: 'POST', headers, body: new URLSearchParams(fields).toString() })
      const body = await resp.json().catch(() => ({}))
      return { http: resp.status, body }
    } catch {
      return { http: 0, body: {} }
    }
  }
  return {
    name: 'twilio',
    channels: CHANNELS,
    async start(e164, channel) {
      const { http, body } = await post('/Verifications', { To: e164, Channel: channel })
      if (http >= 200 && http < 300 && body?.status === 'pending') return { ok: true }
      const code = Number(body?.code || 0)
      // Only the provider's error number is logged: never the number it was about.
      console.error('Phone verification start refused:', http, code || '')
      if (code === 60203 || http === 429) return { ok: false, error: 'provider_limit' }
      if (code === 60205 || http === 403) return { ok: false, error: 'cannot_receive' }
      if (http === 400 || http === 404) return { ok: false, error: 'invalid_number' }
      return { ok: false, error: 'down' }
    },
    async check(e164, code) {
      const { http, body } = await post('/VerificationCheck', { To: e164, Code: code })
      if (http >= 200 && http < 300) {
        if (body?.status === 'approved') return { status: 'approved' }
        if (body?.status === 'max_attempts_reached') return { status: 'too_many' }
        if (body?.status === 'expired' || body?.status === 'canceled') return { status: 'expired' }
        return { status: 'wrong' }
      }
      if (Number(body?.code) === 60202 || http === 429) return { status: 'too_many' }
      // The provider answers "not found" once a code has expired or was already used.
      if (http === 404) return { status: 'expired' }
      console.error('Phone verification check failed:', http, Number(body?.code || 0) || '')
      return { status: 'down' }
    },
  }
}

const PROVIDERS = { twilio }

export function makeProvider(env = process.env, fetchImpl = fetch) {
  const make = PROVIDERS[String(env.PHONE_PROVIDER || 'twilio').toLowerCase()]
  return make ? make(env, fetchImpl) : null
}
