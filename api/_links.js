// Signed links in emails, and who may receive mail outside Production.
// Pure helpers: no network, no database. A leading underscore keeps Vercel
// from exposing this file as a route.
//
// The signing key never leaves the server. LINK_SIGNING_SECRET if set;
// otherwise a key derived from SUPABASE_SERVICE_ROLE_KEY (server-only), so
// no extra secret has to be created.

import { createHmac, timingSafeEqual } from 'node:crypto'

export const COMPANY_FOOTER = 'Cuna LLC, 433 Broadway, New York, NY 10013'

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
))

export function linkSecret(env = process.env) {
  if (env.LINK_SIGNING_SECRET && env.LINK_SIGNING_SECRET.length >= 24) return env.LINK_SIGNING_SECRET
  if (env.SUPABASE_SERVICE_ROLE_KEY) {
    return createHmac('sha256', env.SUPABASE_SERVICE_ROLE_KEY).update('cuna-link-signing-v1').digest('hex')
  }
  return ''
}

export function sign(parts, env = process.env, length = 32) {
  const secret = linkSecret(env)
  if (!secret) return ''
  return createHmac('sha256', secret).update(parts.join('|')).digest('hex').slice(0, length)
}

export function safeEqual(a, b) {
  const x = Buffer.from(String(a || ''))
  const y = Buffer.from(String(b || ''))
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y)
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
export const isUuid = (v) => UUID.test(String(v || ''))

export function baseUrl(env = process.env) {
  if (env.VERCEL_ENV && env.VERCEL_ENV !== 'production' && env.VERCEL_URL) return 'https://' + env.VERCEL_URL
  return String(env.PUBLIC_BASE_URL || '').replace(/\/$/, '') || 'https://hellocuna.com'
}

// Outside Production, mail goes to the test inbox or nowhere.
export function recipientFor(realEmail, env = process.env) {
  const test = String(env.INQUIRY_TEST_RECIPIENT || '').trim()
  if (test) return test
  if (env.VERCEL_ENV === 'production') return realEmail || ''
  return ''
}
