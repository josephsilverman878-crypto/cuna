// /admin → Today: the owner's morning page.
//
// One database function, admin_today() (64-admin-today.sql), answers with
// counts, sums, booleans and status names. No name, no address and no
// message text: the function selects none, and nothing here adds any.
//
// Two rules this file keeps:
//   1. A number that is not known is null, never 0. The page then says
//      "Not available" in place of a made-up zero.
//   2. Until the function is in the database (or when it refuses), the
//      answer is a plain state the page can say out loud: 'missing',
//      'refused' or 'error'. Never a success with empty numbers.
//
// Pure, and the Supabase client is handed in, so this runs under plain Node
// (tests/admin-today.test.mjs). No build setting is read here.

export const TODAY_MARKER = 'cuna64today'

// What became of the call.
//   missing  the function is not in the database yet (script 64 not applied)
//   refused  the database said no (not an admin, or no grant)
//   error    anything else: the network, a paused database, a wrong shape
export function classifyTodayError(error) {
  const code = String(error?.code || '')
  const text = String(error?.message || '')
  if (code === 'PGRST202' || code === '42883' || /could not find the function/i.test(text)) return 'missing'
  if (code === '42501' || /admins only|permission denied/i.test(text)) return 'refused'
  return 'error'
}

// Asks the database once. Never throws.
//   { state: 'ok', data }   data is the raw jsonb, already checked for shape
//   { state: 'missing' | 'refused' | 'error' }
export async function loadAdminToday(client) {
  let out
  try {
    out = await client.rpc('admin_today')
  } catch {
    return { state: 'error' }
  }
  if (out?.error) return { state: classifyTodayError(out.error) }
  const data = out?.data
  // An answer that is not the one script 64 gives is not shown as numbers.
  if (!data || typeof data !== 'object' || Array.isArray(data) || data.marker !== TODAY_MARKER) return { state: 'error' }
  return { state: 'ok', data }
}

// A count from the database: a whole number, or null when it is not known.
export function count(v) {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null
  const n = Number(v)
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null
}
// An amount of money (shown on /admin only), or null when it is not known.
export function amount(v) {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null
  const n = Number(v)
  return Number.isFinite(n) && n >= 0 ? n : null
}
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : null)
// { today, d7, d30 } with each number known or null.
function windows(v) {
  const o = obj(v) || {}
  return { today: count(o.today), d7: count(o.d7), d30: count(o.d30) }
}

// The words a person reads for a number that may not be known.
export function shown(n) {
  return n === null || n === undefined ? 'Not available' : Number(n).toLocaleString('en-US')
}

// Listing statuses in the order the owner thinks about them. A status the
// database returns that is not in this list is still shown, under its own
// name, after these.
export const STATUS_LABELS = {
  active: 'Live',
  in_contract: 'In contract',
  rented: 'Rented',
  off_market: 'Off market',
  delisted: 'De-listed',
}
export function statusRows(byStatus) {
  const o = obj(byStatus) || {}
  const known = Object.keys(STATUS_LABELS).map(k => ({ status: k, label: STATUS_LABELS[k], count: count(o[k]) ?? 0 }))
  const other = Object.keys(o).filter(k => !(k in STATUS_LABELS)).sort()
    .map(k => ({ status: k, label: k.replace(/_/g, ' '), count: count(o[k]) ?? 0 }))
  return [...known, ...other]
}

// The assistant against its daily cap.
//   costToday    from the database (estimated dollars, New York day)
//   cap          the daily cap, a server setting the database does not hold;
//                null when the server did not say (the assistant is off, or
//                its usage route did not answer)
//   Returns { known, cost, cap, percent, paused }. percent is null when the
//   cap is not known: the page then shows the cost alone and says so.
//   paused is true, false, or null when nothing said either way.
export function aiAgainstCap(ai, server) {
  const a = obj(ai)
  if (!a) return { known: false, cost: null, cap: null, percent: null, paused: null, requests: null }
  const cost = amount(a.cost_today)
  const capRaw = amount(server?.allowance?.global)
  const cap = capRaw !== null && capRaw > 0 ? capRaw : null
  const percent = cost !== null && cap !== null ? Math.min(100, Math.round((cost / cap) * 100)) : null
  // Paused: someone was turned away at the cap today, or the server says so,
  // or the day's cost has reached the cap. When neither the database nor the
  // server said anything about it, it is not known (null), and the page says
  // "Not available" in place of "Running".
  const said = typeof a.paused_today === 'boolean' || typeof server?.paused === 'boolean' || (cost !== null && cap !== null)
  const paused = !said ? null : a.paused_today === true || server?.paused === true || (cost !== null && cap !== null && cost >= cap)
  return { known: cost !== null, cost, cap, percent, paused, requests: count(a.requests_today) }
}

// The raw answer, tidied into what the page draws. Every part is either
// numbers or null ("not available"); nothing is invented.
//   opts.verifyOn   agent verification is on in this build: the waiting
//                   number is the Review queue (posters who asked a person
//                   to look). Off: every poster who is not verified yet.
//   opts.aiServer   the admin part of /api/ai?feature=usage, or null
export function todayView(raw, { verifyOn = false, aiServer = null } = {}) {
  const r = obj(raw) || {}
  const signups = obj(r.signups)
  const posters = obj(r.posters)
  const listings = obj(r.listings)
  const inquiries = obj(r.inquiries)
  const queues = obj(r.queues)
  const email = obj(r.email)
  const messages = obj(email?.messages)
  const outside = obj(email?.outside)
  const alerts = obj(email?.alerts_emailed)
  const phone = obj(r.phone)
  const inReview = count(posters?.in_review)
  const notVerified = count(posters?.not_verified)

  return {
    day: typeof r.day === 'string' ? r.day : null,
    generatedAt: typeof r.generated_at === 'string' ? r.generated_at : null,
    signups: signups ? {
      renters: { ...windows(signups.renters), all: count(obj(signups.renters)?.all) },
      posters: { ...windows(signups.posters), all: count(obj(signups.posters)?.all) },
    } : null,
    // With verification on, a poster only reaches a person by asking for a
    // review; if that number is not known, the page does not fall back to
    // the larger one and call it the same thing.
    waiting: posters ? { count: verifyOn ? inReview : notVerified, notVerified, verified: count(posters.verified), isQueue: verifyOn } : null,
    licenseRecheckAt: typeof posters?.license_recheck_ran_at === 'string' ? posters.license_recheck_ran_at : null,
    listings: listings ? {
      total: count(listings.total),
      // No breakdown from the database: not known, never a row of zeros.
      // (With a breakdown, a status that is not in it has no listings: 0.)
      statuses: obj(listings.by_status) ? statusRows(listings.by_status) : null,
      added: windows(listings.new),
    } : null,
    tours: inquiries ? windows(inquiries.tours) : null,
    questions: inquiries ? windows(inquiries.questions) : null,
    conversations: obj(r.conversations) ? windows(r.conversations) : null,
    savedSearches: obj(r.saved_searches) ? { ...windows(r.saved_searches), total: count(r.saved_searches.total) } : null,
    queues: queues ? {
      listingReports: count(queues.listing_reports),
      listingFlags: count(queues.listing_flags),
      messageReports: count(queues.message_reports),
    } : null,
    ai: aiAgainstCap(r.ai, aiServer),
    phone: phone ? { cost: amount(phone.cost_today), codes: count(phone.codes_today) } : null,
    email: email ? {
      messages: messages ? {
        sentToday: count(messages.sent_today), sentWeek: count(messages.sent_d7),
        failedToday: count(messages.failed_today), failedWeek: count(messages.failed_d7),
      } : null,
      alerts: alerts ? { today: count(alerts.today), week: count(alerts.d7) } : null,
      outside: outside ? {
        sentToday: count(outside.sent_today), sentWeek: count(outside.sent_d7),
        failedToday: count(outside.failed_today), failedWeek: count(outside.failed_d7),
      } : null,
    } : null,
  }
}

// "Needs your click": what is waiting for a person, each with the id of the
// /admin tab that deals with it. Only things with a count above zero, and
// only when the tab is one this build shows (`tabIds`); a number with no tab
// to open is still listed, without a link.
export function needsClick(view, tabIds = []) {
  const has = (id) => tabIds.includes(id)
  const items = []
  const add = (id, n, one, many, tab) => {
    if (n !== null && n !== undefined && n > 0) items.push({ id, count: n, text: `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`, tab: has(tab) ? tab : null })
  }
  if (view?.waiting) {
    add('waiting', view.waiting.count,
      view.waiting.isQueue ? 'agent or owner is waiting for your review' : 'agent or owner is waiting for approval',
      view.waiting.isQueue ? 'agents and owners are waiting for your review' : 'agents and owners are waiting for approval', 'pending')
  }
  if (view?.queues) {
    add('listing_reports', view.queues.listingReports, 'open report about a listing', 'open reports about listings', 'reports')
    add('listing_flags', view.queues.listingFlags, 'listing flagged for a look', 'listings flagged for a look', 'flags')
    add('message_reports', view.queues.messageReports, 'open report about a conversation', 'open reports about conversations', 'messages')
  }
  if (view?.ai?.paused === true) items.push({ id: 'ai_paused', count: null, text: "The daily AI cap was reached. Cuna's AI is paused until midnight New York time", tab: has('ai') ? 'ai' : null })
  const failed = (view?.email?.messages?.failedToday || 0) + (view?.email?.outside?.failedToday || 0)
  if (failed > 0) items.push({ id: 'email_failed', count: failed, text: `${failed.toLocaleString('en-US')} ${failed === 1 ? 'message email' : 'message emails'} did not go out today`, tab: null })
  return items
}

// The three-column rows of the activity table.
export function activityRows(view) {
  const row = (id, label, w) => ({ id, label, today: w ? w.today : null, d7: w ? w.d7 : null, d30: w ? w.d30 : null })
  return [
    row('renters', 'New renters', view?.signups?.renters),
    row('posters', 'New agents and owners', view?.signups?.posters),
    row('listings', 'New listings', view?.listings?.added),
    row('tours', 'Tour requests', view?.tours),
    row('questions', 'Questions', view?.questions),
    row('conversations', 'Conversations started', view?.conversations),
    row('saved', 'Searches saved', view?.savedSearches),
  ]
}
