import { useEffect, useState } from 'react'
import { adminPhoneStats } from '../lib/phone'
import { Card, TileGridSkeleton } from './ui'
import { PanelError } from './AdminReports'

// /admin → Phone: how much phone verification is used and what it costs.
// Reads aggregates only (admin_phone_stats(), 55-phone.sql): codes sent and
// numbers verified per day, by country, the failures by reason, the
// estimated cost, and whether today's cost cap was reached. The events
// table holds no phone number and no code, so none can appear here.

const FAILURE_LABELS = {
  wrong: 'Wrong code typed',
  expired: 'Code expired',
  too_many: 'Too many wrong tries',
  cap: 'Stopped by the daily cost cap',
  cannot_receive: 'Number cannot receive the code',
  invalid_number: 'Provider refused the number',
  provider_limit: 'Provider limit for the number',
  provider_down: 'Provider did not answer',
  too_many_accounts: 'Number already on other accounts',
  changed: 'Number changed during the check',
  pending: 'Send not finished',
}

// ---- Shared by the two number panels (AdminAi imports these). ----

// Dollar amounts appear on /admin only.
export function usd(n) {
  const v = Number(n) || 0
  return '$' + (v >= 100 ? v.toFixed(0) : v >= 0.1 ? v.toFixed(2) : v.toFixed(3))
}
export function dayLabel(iso) {
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

// One number with its name under a heading.
export function Stat({ label, value, big = false }) {
  return (
    <div className="ad-stat">
      <div className="ad-stat-label">{label}</div>
      <div className={'ad-stat-value' + (big ? ' is-big' : '')}>{value}</div>
    </div>
  )
}

// A table of numbers. The first column names the row. On a phone each row
// stacks into a small card with the column names beside the numbers (the
// data-label attributes; see .ad-table in admin.css).
//   columns: [{ label, title, cell: (row) => node }]
export function StatTable({ caption, columns, rows, rowKey }) {
  const [first, ...rest] = columns
  return (
    <table className="ad-table">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr>{columns.map(c => <th key={c.label} scope="col" title={c.title}>{c.label}</th>)}</tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={rowKey ? rowKey(r) : i}>
            <th scope="row">{first.cell(r)}</th>
            {rest.map(c => <td key={c.label} data-label={c.label}>{c.cell(r)}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function countryName(iso) {
  if (!iso) return 'Unknown'
  try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(iso) || iso } catch { return iso }
}

export default function AdminPhone() {
  const [stats, setStats] = useState(undefined)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    setStats(undefined)
    adminPhoneStats(14).then(({ data, error }) => {
      if (cancelled) return
      if (error) { console.error('Phone stats failed:', error); setStats(null); return }
      setStats(data || null)
    })
    return () => { cancelled = true }
  }, [attempt])

  if (stats === undefined) return <div className="ad-panel"><TileGridSkeleton count={6} /></div>
  if (stats === null) return <div className="ad-panel"><PanelError what="the phone verification numbers" onRetry={() => setAttempt(n => n + 1)} /></div>

  const today = stats.today || {}
  const days = Array.isArray(stats.by_day) ? stats.by_day : []
  const countries = Array.isArray(stats.by_country) ? stats.by_country : []
  const failures = Object.entries(stats.failures || {}).sort((a, b) => b[1] - a[1])
  const capped = Number(today.cap_hits) > 0

  return (
    <div className="ad-panel">
      <p className="ad-note">
        Counts and estimated cost only, for the last {stats.days || 14} days. No phone number and no code is stored in these numbers. The provider's invoice is what counts.
      </p>

      {capped && (
        <Card padding="sm" className="ad-alert" role="status">
          <p className="ad-quiet">
            <strong className="ad-alert-text">Paused today.</strong> The daily cost cap was reached {today.cap_hits} time{Number(today.cap_hits) === 1 ? '' : 's'} today. People are told to try again tomorrow. It resumes at midnight New York time.
          </p>
        </Card>
      )}

      <Card padding="sm" className="ad-section">
        <h2 className="ad-section-title">Today</h2>
        <div className="ad-stats">
          <Stat big label="Codes sent" value={Number(today.codes_sent) || 0} />
          <Stat big label="Estimated cost" value={usd(today.cost)} />
          <Stat big label="Cap reached" value={capped ? 'Yes' : 'No'} />
        </div>
      </Card>

      <Card padding="sm" className="ad-section">
        <h2 className="ad-section-title">By day</h2>
        {days.length === 0 ? <p className="ad-quiet">No verifications yet. Days show here once someone asks for a code.</p> : (
          <StatTable caption="Phone verification by day" rows={days} rowKey={d => d.day} columns={[
            { label: 'Day', cell: d => dayLabel(d.day) },
            { label: 'Codes', cell: d => d.codes_sent },
            { label: 'Verified', cell: d => d.verified },
            { label: 'Wrong', cell: d => d.wrong_codes },
            { label: 'Failed', cell: d => d.failed },
            { label: 'Cost', cell: d => usd(d.cost) },
          ]} />
        )}
      </Card>

      <Card padding="sm" className="ad-section">
        <h2 className="ad-section-title">By country</h2>
        {countries.length === 0 ? <p className="ad-quiet">No verifications yet.</p> : (
          <StatTable caption="Phone verification by country" rows={countries} rowKey={c => c.country || 'unknown'} columns={[
            { label: 'Country', cell: c => countryName(c.country) },
            { label: 'Codes', cell: c => c.codes_sent },
            { label: 'Verified', cell: c => c.verified },
            { label: 'Cost', cell: c => usd(c.cost) },
          ]} />
        )}
      </Card>

      <Card padding="sm" className="ad-section">
        <h2 className="ad-section-title">Failures</h2>
        {failures.length === 0 ? <p className="ad-quiet">None. Every code that was sent went through.</p> : (
          <StatTable caption="Phone verification failures by reason" rows={failures} rowKey={([reason]) => reason} columns={[
            { label: 'Reason', cell: ([reason]) => FAILURE_LABELS[reason] || reason },
            { label: 'Times', cell: ([, n]) => n },
          ]} />
        )}
      </Card>
    </div>
  )
}
