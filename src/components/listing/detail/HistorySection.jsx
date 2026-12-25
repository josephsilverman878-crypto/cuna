import { isSale, money } from '../../../lib/listingTypes'
import { statusLabel } from '../../../lib/listingStatus'
import '../../../styles/pages/listing.css'

// Price and status history, from what the listing page can already read:
// the day it was listed, its LATEST price change, and the day its status
// last changed (get_listing_public()). The full list of changes lives in
// listing_events, which no browser can read, so this is a short timeline,
// newest first, and it says so. With nothing to show it renders nothing.

function time(value) {
  if (!value) return null
  const t = new Date(value).getTime()
  return Number.isFinite(t) ? t : null
}

function day(t) {
  return new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' })
}

// [{ key, when (ms), title, detail }], newest first.
export function listingHistory(listing) {
  if (!listing) return []
  const out = []
  const per = isSale(listing) ? '' : '/mo'
  const price = Number(listing.price)

  const change = listing.last_price_change
  const amount = Number(change?.amount)
  const changed = time(change?.date)
  if (change && Number.isFinite(amount) && amount !== 0 && changed !== null) {
    const pct = change.percent === null || change.percent === undefined || !Number.isFinite(Number(change.percent))
      ? '' : ` (${Math.abs(Number(change.percent)).toFixed(1)}%)`
    const was = Number.isFinite(price) ? `Was ${money(price - amount)}${per}, now ${money(price)}${per}.` : ''
    out.push({
      key: 'price', when: changed, tone: amount < 0 ? 'good' : 'plain',
      title: `Price ${amount < 0 ? 'lowered' : 'raised'} by ${money(Math.abs(amount))}${pct}`,
      detail: was,
    })
  }

  const status = time(listing.status_changed_at)
  if (listing.status && listing.status !== 'active' && status !== null) {
    out.push({ key: 'status', when: status, tone: 'plain', title: `Marked ${statusLabel(listing.status)}`, detail: '' })
  }

  const listed = time(listing.listed_at) ?? time(listing.created_at)
  if (listed !== null) {
    out.push({ key: 'listed', when: listed, tone: 'plain', title: 'Listed on Cuna', detail: '' })
  }
  return out.sort((a, b) => b.when - a.when)
}

// `bare` leaves the heading out (the listing page's closed section has it).
export default function HistorySection({ listing, bare = false }) {
  const rows = listingHistory(listing)
  if (rows.length === 0) return null
  return (
    <div className="ld-block">
      {!bare && <h2 className="heading ld-h">Price and status history</h2>}
      <ol className="ld-history">
        {rows.map(r => (
          <li key={r.key} className={'ld-history-row' + (r.tone === 'good' ? ' is-good' : '')}>
            <div className="ld-history-text">
              <strong>{r.title}</strong>
              {r.detail && <span>{r.detail}</span>}
            </div>
            <time className="ld-history-date" dateTime={new Date(r.when).toISOString()}>{day(r.when)}</time>
          </li>
        ))}
      </ol>
      <p className="ld-fine">Listing date, latest price change and latest status change.</p>
    </div>
  )
}
