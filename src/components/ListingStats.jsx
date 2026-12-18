import { useEffect, useState } from 'react'
import { listingViewsDaily } from '../lib/stats'
import { fetchDofMarket } from '../lib/market'
import { boroughDigitOf, daysLive, saleMarketContext } from '../lib/posterStats'
import '../styles/pages/listing.css'
import '../styles/pages/poster.css'

// Per-listing statistics for the dashboard: totals from listing_stats() and
// a 30-day bar of daily views from listing_views_daily(). Counts only; the
// database stores no user id with a view and returns none here.
// `listing` (optional): the dashboard's row. A home for sale also gets one
// line of context from the city's recorded sales (/api/market, the same
// numbers as /market), only when the area matches exactly. Nothing new is
// stored or asked of the database.
export default function ListingStats({ listingId, stats, listing }) {
  const [daily, setDaily] = useState(null)
  const [market, setMarket] = useState(null)
  const sale = listing?.listing_type === 'sale'
  const boroughDigit = boroughDigitOf(listing?.city)

  useEffect(() => {
    if (!sale || !boroughDigit) return
    let cancelled = false
    // A missing number is fine: the line is left out, never guessed.
    fetchDofMarket(boroughDigit).then(m => { if (!cancelled) setMarket(m) }).catch(err => console.error('Market numbers failed:', err.message))
    return () => { cancelled = true }
  }, [sale, boroughDigit])

  useEffect(() => {
    let cancelled = false
    listingViewsDaily(listingId, 30).then(({ data, error }) => {
      if (cancelled) return
      if (error) console.error('Daily views failed:', error)
      setDaily(data || [])
    })
    return () => { cancelled = true }
  }, [listingId])

  const days = []
  const byDay = {}
  ;(daily || []).forEach(d => { byDay[d.day] = d.views })
  const today = new Date()
  for (let i = 29; i >= 0; i--) {
    const d = new Date(today)
    d.setDate(today.getDate() - i)
    const key = d.toLocaleDateString('en-CA', { timeZone: 'America/New_York' })
    days.push({ key, views: byDay[key] || 0 })
  }
  const max = Math.max(1, ...days.map(d => d.views))
  const total30 = days.reduce((s, d) => s + d.views, 0)

  const context = sale ? saleMarketContext(listing, market) : null
  const live = listing && listing.status === 'active' ? daysLive(listing) : null

  const cell = (label, value) => (
    <div className="ld-stat">
      <dt>{label}</dt>
      <dd>{value ?? '…'}</dd>
    </div>
  )

  return (
    <div className="ld-stats">
      <dl className="ld-stats-cells">
        {cell('Views, 7 days', stats?.views_7d)}
        {cell('Views, 30 days', stats?.views_30d)}
        {cell('All views', stats?.views_total)}
        {cell('Saves', stats?.saves)}
        {cell('Leads', stats?.inquiries)}
        {cell('New leads', stats?.inquiries_new)}
        {live !== null && cell('Days live', live)}
      </dl>
      {context && (
        <div className="pd-market">
          <p className="pd-market-line">{context.headline} {context.compare}</p>
          <p className="pd-market-note">{context.note}</p>
        </div>
      )}
      {daily === null ? (
        <div role="status" aria-label="Loading daily views" className="skeleton ld-stats-sk" />
      ) : (
        <>
          <div className="ld-stats-bars" role="img" aria-label={`Daily views, last 30 days: ${total30} in all`}>
            {days.map(d => (
              // The height of a bar is the day's number: it cannot be a class.
              <span
                key={d.key} title={`${d.key}: ${d.views} view${d.views === 1 ? '' : 's'}`}
                className={d.views ? 'is-on' : undefined}
                style={{ height: `${Math.max(3, Math.round((d.views / max) * 56))}px` }}
              />
            ))}
          </div>
          <div className="ld-stats-foot">
            <span>30 days ago</span>
            <span>{total30} view{total30 === 1 ? '' : 's'} in 30 days · one per visitor per day</span>
            <span>Today</span>
          </div>
        </>
      )}
    </div>
  )
}
