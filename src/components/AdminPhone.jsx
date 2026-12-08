import { useEffect, useState } from 'react'
import { adminPhoneStats } from '../lib/phone'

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

function usd(n) {
  const v = Number(n) || 0
  return '$' + (v >= 100 ? v.toFixed(0) : v >= 0.1 ? v.toFixed(2) : v.toFixed(3))
}
function dayLabel(iso) {
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}
function countryName(iso) {
  if (!iso) return 'Unknown'
  try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(iso) || iso } catch { return iso }
}

export default function AdminPhone() {
  const [stats, setStats] = useState(undefined)

  useEffect(() => {
    let cancelled = false
    adminPhoneStats(14).then(({ data, error }) => {
      if (cancelled) return
      if (error) { console.error('Phone stats failed:', error); setStats(null); return }
      setStats(data || null)
    })
    return () => { cancelled = true }
  }, [])

  if (stats === undefined) return <div className="center" style={{ padding: '40px' }}><div className="spinner" /></div>
  if (stats === null) return <p style={{ fontSize: '13px', color: 'var(--warm-gray)' }}>Could not load phone verification numbers.</p>

  const today = stats.today || {}
  const days = Array.isArray(stats.by_day) ? stats.by_day : []
  const countries = Array.isArray(stats.by_country) ? stats.by_country : []
  const failures = Object.entries(stats.failures || {}).sort((a, b) => b[1] - a[1])
  const capped = Number(today.cap_hits) > 0

  const th = { textAlign: 'left', fontSize: '11px', fontWeight: 600, color: 'var(--warm-gray)', padding: '6px 8px 6px 0', textTransform: 'uppercase', letterSpacing: '0.4px' }
  const td = { fontSize: '13px', color: 'var(--charcoal)', padding: '7px 8px 7px 0', borderTop: '1px solid var(--sand-dark)' }
  const numCell = { ...td, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }
  const numHead = { ...th, textAlign: 'right' }
  const h3 = { fontFamily: 'var(--font-display)', fontSize: '18px', margin: '0 0 8px' }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <p style={{ fontSize: '12px', color: 'var(--warm-gray)', lineHeight: 1.5, margin: 0 }}>
        Counts and estimated cost only, for the last {stats.days || 14} days. No phone number and no code is stored in these numbers. The provider's invoice is what counts.
      </p>

      {capped && (
        <div role="status" className="card" style={{ borderLeft: '4px solid var(--terracotta)' }}>
          <strong style={{ fontSize: '14px' }}>Paused today.</strong>
          <span style={{ fontSize: '13px', color: 'var(--charcoal-soft)' }}> The daily cost cap was reached {today.cap_hits} time{Number(today.cap_hits) === 1 ? '' : 's'} today. People are told to try again tomorrow. It resumes at midnight New York time.</span>
        </div>
      )}

      <div className="card">
        <h3 style={h3}>Today</h3>
        <div style={{ display: 'flex', gap: '24px', flexWrap: 'wrap' }}>
          <div><div style={{ fontSize: '22px', fontWeight: 600 }}>{Number(today.codes_sent) || 0}</div><div style={{ fontSize: '12px', color: 'var(--warm-gray)' }}>codes sent</div></div>
          <div><div style={{ fontSize: '22px', fontWeight: 600 }}>{usd(today.cost)}</div><div style={{ fontSize: '12px', color: 'var(--warm-gray)' }}>estimated cost</div></div>
          <div><div style={{ fontSize: '22px', fontWeight: 600 }}>{capped ? 'Yes' : 'No'}</div><div style={{ fontSize: '12px', color: 'var(--warm-gray)' }}>cap reached</div></div>
        </div>
      </div>

      <div className="card" style={{ overflowX: 'auto' }}>
        <h3 style={h3}>By day</h3>
        {days.length === 0 ? <p style={{ fontSize: '13px', color: 'var(--warm-gray)', margin: 0 }}>No verifications yet.</p> : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>
              <th style={th}>Day</th><th style={numHead}>Codes</th><th style={numHead}>Verified</th><th style={numHead}>Wrong</th><th style={numHead}>Failed</th><th style={numHead}>Cost</th>
            </tr></thead>
            <tbody>
              {days.map(d => (
                <tr key={d.day}>
                  <td style={td}>{dayLabel(d.day)}</td>
                  <td style={numCell}>{d.codes_sent}</td><td style={numCell}>{d.verified}</td><td style={numCell}>{d.wrong_codes}</td>
                  <td style={numCell}>{d.failed}</td><td style={numCell}>{usd(d.cost)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="card" style={{ overflowX: 'auto' }}>
        <h3 style={h3}>By country</h3>
        {countries.length === 0 ? <p style={{ fontSize: '13px', color: 'var(--warm-gray)', margin: 0 }}>No verifications yet.</p> : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr><th style={th}>Country</th><th style={numHead}>Codes</th><th style={numHead}>Verified</th><th style={numHead}>Cost</th></tr></thead>
            <tbody>
              {countries.map(c => (
                <tr key={c.country || 'unknown'}>
                  <td style={td}>{countryName(c.country)}</td>
                  <td style={numCell}>{c.codes_sent}</td><td style={numCell}>{c.verified}</td><td style={numCell}>{usd(c.cost)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="card">
        <h3 style={h3}>Failures</h3>
        {failures.length === 0 ? <p style={{ fontSize: '13px', color: 'var(--warm-gray)', margin: 0 }}>None.</p> : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <tbody>
              {failures.map(([reason, n]) => (
                <tr key={reason}><td style={td}>{FAILURE_LABELS[reason] || reason}</td><td style={numCell}>{n}</td></tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
