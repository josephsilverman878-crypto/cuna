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
//
// THE ORDER THAT MATTERS: the question is SENT first, and only when the email
// provider has said yes is asked_at written. asked_at is what starts the
// 4-day clock, so a listing can never go Off-market over a question its
// poster was not sent. If the write then fails, the poster is asked again the
// next day: a second email, which is the safe side of that mistake.

import { createClient } from '@supabase/supabase-js'
import { COMPANY_FOOTER, baseUrl, esc, isUuid, recipientFor, safeEqual, sign } from './_links.js'
import { RESEND_TIMEOUT_MS, resendEmail } from './_outbound.js'
import { makeBudget } from './_email-budget.js'
import { readAll } from '../src/lib/readAll.js'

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
      <p style="margin:4px 0 0">You get this email because you have an active Cuna. You are asked every ${ASK_EVERY_DAYS} days so renters only see Cunas that are still available.</p>
    </div></div>`
}
const button = (href, label, solid) => `<a href="${esc(href)}" style="display:inline-block;margin:0 8px 8px 0;padding:12px 22px;border-radius:10px;text-decoration:none;font-weight:bold;${solid ? 'background:#C4714A;color:#ffffff' : 'background:#ffffff;color:#C4714A;border:1px solid #C4714A'}">${label}</a>`

export function renderAsk({ listing, yesUrl, noUrl }) {
  const address = listing.address || 'your Cuna'
  const subject = `Is this still available? ${address}`
  const html = shell(`
    <h2 style="color:#C4714A;margin:0 0 12px">Is this still available?</h2>
    <p style="margin:0 0 6px;font-size:16px;font-weight:bold">${esc(address)}</p>
    <p style="margin:0 0 18px;color:#6B5E57">One tap keeps it accurate.</p>
    <p style="margin:0 0 10px">${button(yesUrl, 'Yes, still available', true)}${button(noUrl, 'No, take it down', false)}</p>
    <p style="margin:0;color:#6B5E57;font-size:13px">No answer in ${ANSWER_WITHIN_DAYS} days sets it to Off-market. Nothing is deleted, and you can put it back any time.</p>`)
  const text = [
    'Is this still available?', address, '',
    'Yes, still available: ' + yesUrl, 'No, take it down: ' + noUrl, '',
    `No answer in ${ANSWER_WITHIN_DAYS} days sets it to Off-market. Nothing is deleted, and you can put it back any time.`,
    '', COMPANY_FOOTER,
  ].join('\n')
  return { subject, html, text }
}

export function renderExpired({ listing, yesUrl, dashboardUrl }) {
  const address = listing.address || 'your Cuna'
  const subject = `Your Cuna is now Off-market: ${address}`
  const html = shell(`
    <h2 style="color:#C4714A;margin:0 0 12px">Your Cuna is now Off-market</h2>
    <p style="margin:0 0 6px;font-size:16px;font-weight:bold">${esc(address)}</p>
    <p style="margin:0 0 18px;color:#6B5E57">We asked ${ANSWER_WITHIN_DAYS} days ago if it was still available and did not hear back, so it no longer shows in search. Nothing was deleted.</p>
    <p style="margin:0 0 10px">${yesUrl ? button(yesUrl, 'Put it back', true) : ''}${button(dashboardUrl, 'Open Dashboard', false)}</p>`)
  const text = [
    'Your Cuna is now Off-market', address, '',
    `We asked ${ANSWER_WITHIN_DAYS} days ago if it was still available and did not hear back, so it no longer shows in search. Nothing was deleted.`, '',
    yesUrl ? 'Put it back: ' + yesUrl : '', 'Open Dashboard: ' + dashboardUrl, '', COMPANY_FOOTER,
  ].filter(l => l !== '').join('\n')
  return { subject, html, text }
}

// ---------------------------------------------------------------- the run
// A mailer may answer true / false (the tests' fakes) or what resendEmail()
// returns ({ ok, quota, ... }).
// `held`: Cuna's own daily email budget is full (api/_email-budget.js). The
// email was not handed over; like a quota, it waits for tomorrow's run.
const sendResult = (r) => ({ ok: r === true || r?.ok === true, quota: (r && r.quota) || null, held: !!(r && r.held) })

// The provider keeps a key for 24 hours and sends one email under it. A
// second run on the same day builds the very same email (the links carry the
// day, not the second), so the provider answers "already sent" and nothing
// goes out twice.
export const freshnessEmailKey = (kind, listingId, day) => `freshness-${kind}/${listingId}/${day}`

// `now` is the moment the run stands for (plan() and the stamps use it).
// `clock` and `deadline` are the real clock: past the deadline nothing new is
// started. `mail` is shared with the rest of the daily job: once the provider
// has said its quota is used up, nobody else tries.
export async function run({ store, send, env = process.env, now = Date.now(), cap = 100, deadline = Infinity, clock = Date.now, mail = { quota: null } }) {
  const out = { checked: 0, asked: 0, expired: 0, skipped: 0, failed: 0 }
  const listings = await store.activeListings()
  const fresh = await store.freshness(listings.map(l => l.id))
  const stamp = new Date(now).toISOString()
  const day = stamp.slice(0, 10)
  // The time written into the links: the day. checkAnswer() only needs it to
  // be signed and less than 30 days old.
  const linkStamp = day + 'T00:00:00.000Z'
  // Counted, not acted on: what was due but waits for tomorrow's run.
  const hold = () => { out.held = (out.held || 0) + 1 }
  for (const listing of listings) {
    out.checked += 1
    const action = plan(listing, fresh.get(listing.id), now)
    if (!action) continue
    if (out.asked + out.expired >= cap) { out.skipped += 1; continue }
    // Out of time, or the provider is known to take no more email today.
    // Nothing is written, so no clock starts and the listing stays as it is.
    // (The one listing whose own email is where the quota is first met is the
    // exception on the expire side: see `untold` below.)
    if (mail.quota) { out.quota = mail.quota; hold(); continue }
    if (clock() >= deadline) { out.cut_off = true; hold(); continue }
    try {
      const poster = await store.poster(listing.poster_id)
      const to = recipientFor(poster?.email, env)
      if (action === 'ask') {
        // No reachable address (a preview without a test inbox): do not start
        // a clock the poster never hears about.
        if (!to) { out.skipped += 1; continue }
        const message = renderAsk({
          listing, yesUrl: answerUrl(listing.id, 'yes', linkStamp, env), noUrl: answerUrl(listing.id, 'no', linkStamp, env),
        })
        if (!message.html.includes('/api/listing-freshness?')) { out.failed += 1; continue }
        // Send first. Nothing has been written yet, so a refusal, a timeout or
        // a function cut off right here leaves no clock running.
        const sent = sendResult(await send(
          { to: [to], subject: message.subject, html: message.html, text: message.text },
          { idempotencyKey: freshnessEmailKey('ask', listing.id, day), email: { kind: 'freshness', ref: listing.id } },
        ))
        if (sent.quota) { mail.quota = sent.quota; out.quota = sent.quota; hold(); continue }
        // The day's email budget is full. Nothing was written, so no clock
        // started: tomorrow's run asks again.
        if (sent.held) { hold(); continue }
        if (!sent.ok) { out.failed += 1; continue }
        // The provider said yes: now the clock may start. One more try if the
        // write fails, because a miss means a second question tomorrow.
        try { await store.setAsked(listing.id, stamp) } catch { await store.setAsked(listing.id, stamp) }
        out.asked += 1
      } else {
        // The poster was asked 4 days ago and did not answer. Off-market
        // first, then the email saying so: never an email about something
        // that then does not happen.
        await store.expire(listing.id, stamp)
        out.expired += 1
        if (to) {
          const message = renderExpired({
            listing, yesUrl: answerUrl(listing.id, 'yes', linkStamp, env), dashboardUrl: baseUrl(env) + '/dashboard',
          })
          let sent = { ok: false, quota: null }
          try {
            sent = sendResult(await send(
              { to: [to], subject: message.subject, html: message.html, text: message.text },
              // Counted, never held: no later run looks at this listing
              // again, so "tomorrow" would be never.
              { idempotencyKey: freshnessEmailKey('expired', listing.id, day), email: { kind: 'note', ref: listing.id } },
            ))
          } catch (err) {
            console.error('Freshness: the "now Off-market" email failed:', String(err?.message || '').slice(0, 120))
          }
          if (sent.quota) { mail.quota = sent.quota; out.quota = sent.quota }
          // The listing IS Off-market and its poster was not told by this
          // run (refused, quota, or no answer). Counted under its own name,
          // because no later run looks at this listing again.
          if (!sent.ok) { out.failed += 1; out.untold = (out.untold || 0) + 1 }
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

// Every active listing, oldest first, read in pages. The old .limit(2000)
// was never honoured: the API stops at 1,000 rows without saying so, so the
// 1,001st active listing and every newer one would never have been asked
// "still available?" and would have stayed up for ever. `db` is a Supabase
// client (a fake one in the tests). Throws when a page cannot be read: half
// a list must not look like the whole one.
export const FRESHNESS_MAX_LISTINGS = 50000

export async function readActiveListings(db) {
  const { data, error, truncated } = await readAll((from, to) => db
    .from('listings').select('id, poster_id, address, status, created_at', { count: 'exact' })
    .eq('status', 'active')
    .order('created_at', { ascending: true }).order('id', { ascending: true })
    .range(from, to), { maxRows: FRESHNESS_MAX_LISTINGS })
  if (error) throw new Error(error.message || 'active listings could not be read')
  // Counts only. The oldest are the ones most in need of the question, and
  // they are the ones that were read.
  if (truncated) console.error('Listing freshness: more active listings than one run reads', FRESHNESS_MAX_LISTINGS)
  return data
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
    activeListings: () => readActiveListings(db),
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
    // Written only after the provider took the question (see run()).
    setAsked: (id, at) => upsert({ listing_id: id, asked_at: at }),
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

// send(payload, { idempotencyKey }) -> what resendEmail() answers. Never
// throws: a provider that does not answer in time is a failed send.
// `budget` is for the tests; left out, it is the daily email budget, which
// is null (and changes nothing) unless EMAIL_BUDGET_ENABLED is true.
export function makeMailer(env = process.env, { fetchImpl, timeoutMs = RESEND_TIMEOUT_MS, budget } = {}) {
  if (!env.RESEND_API_KEY) return null
  const b = budget !== undefined ? budget : makeBudget(env)
  return async (payload, { idempotencyKey, email } = {}) => {
    const out = await resendEmail({ from: 'Cuna <team@hellocuna.com>', ...payload }, {
      apiKey: env.RESEND_API_KEY, idempotencyKey, timeoutMs, fetchImpl, budget: b, email,
    })
    // The status and the provider's error name. Never its message.
    if (!out.ok && !out.held) console.error('Freshness email failed:', out.status, out.name)
    return out
  }
}

// Called by the daily job (api/_daily-job.js). Never throws: the other
// stages must still run. `opts` carries the job's clock and what it knows
// about the email provider: { deadline, clock, mail, timeoutMs }.
export async function runFromCron(env = process.env, opts = {}) {
  if (!freshnessOn(env)) return null
  try {
    const store = makeStore(env)
    const send = makeMailer(env, { timeoutMs: opts.timeoutMs })
    if (!store || !send || !sign(['probe'], env)) return { error: 'not_configured' }
    return await run({
      store, send, env,
      ...(opts.deadline != null ? { deadline: opts.deadline } : {}),
      ...(opts.clock ? { clock: opts.clock } : {}),
      ...(opts.mail ? { mail: opts.mail } : {}),
    })
  } catch (err) {
    console.error('Freshness run failed:', err.message)
    return { error: 'failed' }
  }
}
