// The freshness check: "Is this still available?"
//
// Every 14 days the poster of an active listing gets one email with a Yes
// link and a No link. Yes keeps the listing up for another 14 days. No sets
// it Off-market. No answer within 4 days sets it Off-market too, and the
// poster is told. Nothing is deleted: Off-market is a status the poster can
// change back from the dashboard.
//
// Runs inside the existing daily cron route (api/alerts-digest.js), behind
// LISTING_FRESHNESS_ENABLED. State lives in listing_freshness (53-growth.sql),
// which only the server writes. The decisions are in plan() and run(), which
// take their store and mailer as arguments so the tests can hand them fakes.
// A leading underscore keeps Vercel from exposing this file as a route.

import { createClient } from '@supabase/supabase-js'
import { COMPANY_FOOTER, baseUrl, esc, isUuid, recipientFor, safeEqual, sign } from './_links.js'

export const ASK_EVERY_DAYS = 14
export const ANSWER_WITHIN_DAYS = 4
export const LINK_VALID_DAYS = 30
const DAY = 86400000

export function freshnessOn(env = process.env) {
  return env.LISTING_FRESHNESS_ENABLED === 'true'
}

const time = (v) => (v ? new Date(v).getTime() : 0)

// What to do with one active listing today: 'ask', 'expire' or null.
export function plan(listing, fresh, now = Date.now()) {
  if (!listing || listing.status !== 'active') return null
  const lastTouch = Math.max(time(listing.created_at), time(fresh?.confirmed_at), time(fresh?.expired_at))
  const asked = time(fresh?.asked_at)
  if (asked > lastTouch) {
    return now - asked >= ANSWER_WITHIN_DAYS * DAY ? 'expire' : null
  }
  return now - lastTouch >= ASK_EVERY_DAYS * DAY ? 'ask' : null
}

// ---------------------------------------------------------------- links
export function answerUrl(listingId, answer, askedAt, env = process.env) {
  const d = String(Math.floor(time(askedAt) / 1000))
  const t = sign(['fresh', listingId, answer, d], env)
  return t ? `${baseUrl(env)}/api/listing-freshness?l=${listingId}&a=${answer}&d=${d}&t=${t}` : ''
}

export function checkAnswer({ l, a, d, t }, env = process.env, now = Date.now()) {
  if (!isUuid(l) || !['yes', 'no'].includes(a) || !/^\d{9,11}$/.test(String(d || ''))) return false
  if (now - Number(d) * 1000 > LINK_VALID_DAYS * DAY) return false
  return safeEqual(t, sign(['fresh', l, a, String(d)], env))
}

// ---------------------------------------------------------------- emails
function shell(inner) {
  return `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#2C2420">${inner}
    <div style="border-top:1px solid #E0D4C4;margin-top:22px;padding-top:14px;color:#9B8E88;font-size:12px;line-height:1.6">
      <p style="margin:0">${COMPANY_FOOTER}</p>
      <p style="margin:4px 0 0">You get this email because you have an active listing on Cuna. Cuna asks every ${ASK_EVERY_DAYS} days so renters only see homes that are still available.</p>
    </div></div>`
}
const button = (href, label, solid) => `<a href="${esc(href)}" style="display:inline-block;margin:0 8px 8px 0;padding:12px 22px;border-radius:10px;text-decoration:none;font-weight:bold;${solid ? 'background:#C4714A;color:#ffffff' : 'background:#ffffff;color:#C4714A;border:1px solid #C4714A'}">${label}</a>`

export function renderAsk({ listing, yesUrl, noUrl }) {
  const address = listing.address || 'your listing'
  const subject = `Is this still available? ${address}`
  const html = shell(`
    <h2 style="color:#C4714A;margin:0 0 12px">Is this still available?</h2>
    <p style="margin:0 0 6px;font-size:16px;font-weight:bold">${esc(address)}</p>
    <p style="margin:0 0 18px;color:#6B5E57">One tap keeps your listing accurate on Cuna.</p>
    <p style="margin:0 0 10px">${button(yesUrl, 'Yes, still available', true)}${button(noUrl, 'No, take it down', false)}</p>
    <p style="margin:0;color:#6B5E57;font-size:13px">If we don't hear from you in ${ANSWER_WITHIN_DAYS} days, the listing is set to Off-market. Nothing is deleted, and you can put it back from your dashboard at any time.</p>`)
  const text = [
    'Is this still available?', address, '',
    'Yes, still available: ' + yesUrl, 'No, take it down: ' + noUrl, '',
    `If we don't hear from you in ${ANSWER_WITHIN_DAYS} days, the listing is set to Off-market. Nothing is deleted, and you can put it back from your dashboard at any time.`,
    '', COMPANY_FOOTER,
  ].join('\n')
  return { subject, html, text }
}

export function renderExpired({ listing, yesUrl, dashboardUrl }) {
  const address = listing.address || 'your listing'
  const subject = `Your listing is now Off-market: ${address}`
  const html = shell(`
    <h2 style="color:#C4714A;margin:0 0 12px">Your listing is now Off-market</h2>
    <p style="margin:0 0 6px;font-size:16px;font-weight:bold">${esc(address)}</p>
    <p style="margin:0 0 18px;color:#6B5E57">We asked ${ANSWER_WITHIN_DAYS} days ago whether it was still available and did not hear back, so renters no longer see it in search. Nothing was deleted.</p>
    <p style="margin:0 0 10px">${yesUrl ? button(yesUrl, "It's still available, put it back", true) : ''}${button(dashboardUrl, 'Open my dashboard', false)}</p>`)
  const text = [
    'Your listing is now Off-market', address, '',
    `We asked ${ANSWER_WITHIN_DAYS} days ago whether it was still available and did not hear back, so renters no longer see it in search. Nothing was deleted.`, '',
    yesUrl ? "It's still available, put it back: " + yesUrl : '', 'Open my dashboard: ' + dashboardUrl, '', COMPANY_FOOTER,
  ].filter(l => l !== '').join('\n')
  return { subject, html, text }
}

// ---------------------------------------------------------------- the run
export async function run({ store, send, env = process.env, now = Date.now(), cap = 100 }) {
  const out = { checked: 0, asked: 0, expired: 0, skipped: 0, failed: 0 }
  const listings = await store.activeListings()
  const fresh = await store.freshness(listings.map(l => l.id))
  for (const listing of listings) {
    out.checked += 1
    const action = plan(listing, fresh.get(listing.id), now)
    if (!action) continue
    if (out.asked + out.expired >= cap) { out.skipped += 1; continue }
    const poster = await store.poster(listing.poster_id)
    const to = recipientFor(poster?.email, env)
    const stamp = new Date(now).toISOString()
    try {
      if (action === 'ask') {
        // No reachable address (a preview without a test inbox): do not start
        // a clock the poster never hears about.
        if (!to) { out.skipped += 1; continue }
        const mail = renderAsk({
          listing, yesUrl: answerUrl(listing.id, 'yes', stamp, env), noUrl: answerUrl(listing.id, 'no', stamp, env),
        })
        if (!mail.html.includes('/api/listing-freshness?')) { out.failed += 1; continue }
        await store.setAsked(listing.id, stamp)
        if (await send({ to: [to], subject: mail.subject, html: mail.html, text: mail.text })) out.asked += 1
        else { await store.clearAsked(listing.id); out.failed += 1 }
      } else {
        await store.expire(listing.id, stamp)
        out.expired += 1
        if (to) {
          const mail = renderExpired({
            listing, yesUrl: answerUrl(listing.id, 'yes', stamp, env), dashboardUrl: baseUrl(env) + '/dashboard',
          })
          if (!(await send({ to: [to], subject: mail.subject, html: mail.html, text: mail.text }))) out.failed += 1
        }
      }
    } catch (err) {
      out.failed += 1
      console.error('Freshness failed for a listing:', err.message)
    }
  }
  return out
}

// A poster's answer from the email. Returns the state to show on the page.
export async function answer({ listingId, answer: a }, { store, now = Date.now() }) {
  const listing = await store.listing(listingId)
  if (!listing) return 'gone'
  const stamp = new Date(now).toISOString()
  if (a === 'yes') {
    const fresh = (await store.freshness([listingId])).get(listingId)
    // Put back only what this check took down: Off-market with our own stamp.
    const ours = listing.status === 'off_market' && time(fresh?.expired_at) > 0
      && time(fresh.expired_at) >= time(fresh.asked_at) && time(fresh.expired_at) >= time(fresh.confirmed_at)
    if (listing.status === 'active') { await store.confirm(listingId, stamp); return 'confirmed' }
    if (ours) {
      try { await store.reactivate(listingId, stamp); return 'reactivated' } catch { return 'relist' }
    }
    return 'relist'
  }
  if (listing.status === 'active') { await store.expire(listingId, stamp); return 'taken_down' }
  return 'already_down'
}

// ---------------------------------------------------------------- real store / mailer
export function makeStore(env = process.env) {
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL
  const key = env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const must = async (q) => { const { data, error } = await q; if (error) throw new Error(error.message); return data }
  const upsert = (row) => must(db.from('listing_freshness').upsert({ ...row, updated_at: new Date().toISOString() }, { onConflict: 'listing_id' }))
  return {
    activeListings: () => must(db.from('listings').select('id, poster_id, address, status, created_at').eq('status', 'active').order('created_at', { ascending: true }).limit(2000)),
    listing: (id) => must(db.from('listings').select('id, poster_id, address, status, created_at').eq('id', id).maybeSingle()),
    async freshness(ids) {
      const map = new Map()
      for (let i = 0; i < ids.length; i += 200) {
        const rows = await must(db.from('listing_freshness').select('listing_id, asked_at, confirmed_at, expired_at').in('listing_id', ids.slice(i, i + 200)))
        for (const r of rows || []) map.set(r.listing_id, r)
      }
      return map
    },
    poster: (id) => must(db.from('profiles').select('id, name, email').eq('id', id).maybeSingle()),
    setAsked: (id, at) => upsert({ listing_id: id, asked_at: at }),
    clearAsked: (id) => upsert({ listing_id: id, asked_at: null }),
    confirm: (id, at) => upsert({ listing_id: id, confirmed_at: at }),
    async expire(id, at) {
      // Only an active listing, so a status the poster set is never overwritten.
      await must(db.from('listings').update({ status: 'off_market' }).eq('id', id).eq('status', 'active'))
      await upsert({ listing_id: id, expired_at: at })
    },
    async reactivate(id, at) {
      await must(db.from('listings').update({ status: 'active' }).eq('id', id).eq('status', 'off_market'))
      await upsert({ listing_id: id, confirmed_at: at })
    },
  }
}

export function makeMailer(env = process.env) {
  if (!env.RESEND_API_KEY) return null
  return async (payload) => {
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: 'Cuna <hello@hellocuna.com>', ...payload }),
    })
    if (!resp.ok) console.error('Freshness email failed:', resp.status)
    return resp.ok
  }
}

// Called by the daily cron route. Never throws: the digest must still run.
export async function runFromCron(env = process.env) {
  if (!freshnessOn(env)) return null
  try {
    const store = makeStore(env)
    const send = makeMailer(env)
    if (!store || !send || !sign(['probe'], env)) return { error: 'not_configured' }
    return await run({ store, send, env })
  } catch (err) {
    console.error('Freshness run failed:', err.message)
    return { error: 'failed' }
  }
}
