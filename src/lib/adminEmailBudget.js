// /admin -> Today: the email count and the lead email numbers.
//
// "Emails today: N of 100" and the lead email numbers, from ONE database
// function, admin_email_budget() (74-email-budget-and-tracking.sql). Counts
// only: the function returns no name, no address and no text.
//
// Until that script is run the function is not in the database. The answer
// is then 'missing' and the page shows nothing about it at all: no card, no
// zeros.
//
// Pure, and the Supabase client is handed in, so this runs under plain Node
// (tests/admin-email-budget.test.mjs). No build setting is read here.

import { classifyTodayError, count } from './adminToday.js'

const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : null)

export const EMAIL_BUDGET_MARKER = 'cuna74budget'
// The page warns once this share of the day's emails is used.
export const EMAIL_ALERT_SHARE = 0.8

// Asks the database once. Never throws.
//   { state: 'ok', data } | { state: 'missing' | 'refused' | 'error' }
export async function loadEmailBudget(client) {
  let out
  try {
    out = await client.rpc('admin_email_budget')
  } catch {
    return { state: 'error' }
  }
  if (out?.error) return { state: classifyTodayError(out.error) }
  const data = out?.data
  if (!data || typeof data !== 'object' || Array.isArray(data) || data.marker !== EMAIL_BUDGET_MARKER) return { state: 'error' }
  return { state: 'ok', data }
}

function leadCounts(v) {
  const o = obj(v) || {}
  return { sent: count(o.sent), delivered: count(o.delivered), opened: count(o.opened), replied: count(o.replied), clicked: count(o.clicked) }
}

// What the two cards draw. A number that is not known is null, never 0.
export function emailBudgetView(raw) {
  const o = obj(raw) || {}
  const used = count(o.used_today)
  const limit = count(o.limit)
  const alertAt = limit === null ? null : Math.round(limit * EMAIL_ALERT_SHARE)
  const leads = obj(o.leads) || {}
  return {
    used, limit, held: count(o.held), failedWeek: count(o.failed_d7),
    alertAt,
    alert: used !== null && alertAt !== null && used >= alertAt,
    leads: { week: leadCounts(leads.d7), month: leadCounts(leads.d30) },
  }
}

// The rows of the lead email card, in the order a lead travels.
export function leadEmailRows(view) {
  const w = view?.leads?.week || {}
  const m = view?.leads?.month || {}
  return [
    { id: 'sent', label: 'Sent', week: w.sent ?? null, month: m.sent ?? null },
    { id: 'delivered', label: 'Delivered', week: w.delivered ?? null, month: m.delivered ?? null },
    { id: 'opened', label: 'Opened (approximate)', week: w.opened ?? null, month: m.opened ?? null },
    { id: 'replied', label: 'Replied', week: w.replied ?? null, month: m.replied ?? null },
    { id: 'clicked', label: 'Clicked "Post your Cuna free"', week: w.clicked ?? null, month: m.clicked ?? null },
  ]
}
