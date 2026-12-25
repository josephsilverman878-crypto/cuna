import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Home } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { Button } from '../ui'
import CardPhoto from '../listing/CardPhoto'
import AddToCalendar from '../AddToCalendar'
import { listingsByIds } from '../../lib/bigReads'
import { tourTimeEvent, icsFileName } from '../../lib/calendarFile'
import { HOME_COLUMNS, HUB_ROWS, inNewYorkZone, myRequests, requestKindLabel, requestTimes, sentLabel, sortRequests } from '../../lib/mySearch'
import '../../messaging.css'

// The tour requests and questions a renter sent, in the renter's Inbox
// above their updates (src/pages/Inbox.jsx). It only READS, through the
// existing "Renters read own inquiries" policy (rules in
// src/lib/mySearch.js). With nothing to show, or when its read failed, it
// draws nothing: it never says "none" on a failed read. Short rows, not
// listing cards (the ms-hub- and ms-req- classes in src/messaging.css).

function Thumb({ src }) {
  return (
    <span className="ms-hub-thumb">
      <CardPhoto src={src} fallback={<Home size={18} aria-hidden="true" />} />
    </span>
  )
}

export default function RequestsSection({ userId, title }) {
  const [rows, setRows] = useState(null)        // null: not read, or the read failed
  const [homes, setHomes] = useState(() => new Map())
  const [homesFailed, setHomesFailed] = useState(false)   // the homes' read failed: say nothing about them
  const [all, setAll] = useState(false)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const { data, error } = await myRequests(supabase, userId)
      if (cancelled) return
      // Feature-detected: without a read (no policy, no connection) the
      // section stays hidden rather than claiming there are no requests.
      if (error) { console.error('Tour requests did not load:', error); return }
      // The rows are shown only once their homes are read (every way out of
      // here sets them), so a row never says "no longer listed" while its
      // home is still on the way.
      const ids = [...new Set(data.map(r => r.listing_id).filter(Boolean))]
      if (ids.length === 0) { setRows(data); return }
      const res = await listingsByIds(supabase, ids, HOME_COLUMNS)
      if (cancelled) return
      if (res.error) { console.error('Homes for tour requests did not load:', res.error); setHomesFailed(true); setRows(data); return }
      const found = new Map((res.data || []).map(l => [String(l.id), l]))
      // The table only shows live homes. A home that went off market, was
      // rented or sold is still there: ask get_listing_public() (the same
      // read the listing page uses) for each one the table did not return,
      // so the row shows its address and status instead of "no longer listed".
      const missing = ids.filter(id => !found.has(String(id))).slice(0, 20)
      const extra = await Promise.all(missing.map(id =>
        supabase.rpc('get_listing_public', { p_id: id }).then(r => (r.error ? null : r.data), () => null)))
      if (cancelled) return
      for (const l of extra) if (l?.id) found.set(String(l.id), l)
      setHomes(found)
      setRows(data)
    })()
    return () => { cancelled = true }
  }, [userId])

  const sorted = useMemo(() => sortRequests(rows || []), [rows])
  if (!rows || rows.length === 0) return null
  const shown = all ? sorted : sorted.slice(0, HUB_ROWS)

  return (
    <section className="ms-hub" aria-labelledby="ms-hub-requests">
      <div className="ms-hub-head">
        <h2 id="ms-hub-requests" className="ms-hub-title">{title}</h2>
      </div>
      <ul className="ms-hub-list">
        {shown.map(r => <RequestRow key={r.id} row={r} listing={homes.get(String(r.listing_id)) || null} failed={homesFailed} />)}
      </ul>
      {sorted.length > HUB_ROWS && (
        <div className="ms-hub-more">
          <Button variant="text" size="sm" onClick={() => setAll(v => !v)}>
            {all ? 'Show fewer' : `Show all (${sorted.length})`}
          </Button>
        </div>
      )}
      <p className="ms-hub-note">Nothing is booked until you both agree on a time.</p>
    </section>
  )
}

// A plain word for a home that is no longer live; nothing for a live one.
const STATUS_WORDS = { off_market: 'Off the market', rented: 'Rented', sold: 'Sold', in_contract: 'In contract', delisted: 'No longer on Cuna' }
function statusWord(listing) {
  return listing && listing.status !== 'active' ? STATUS_WORDS[listing.status] || '' : ''
}

// failed: the homes' read failed, so nothing is known about the home.
// Only a read that worked and did not return the home says it is gone, and
// that row has no link (the page would say not found).
function RequestRow({ row, listing, failed }) {
  const times = requestTimes(row)
  // The saved words are the renter's own browser clock, read here as New
  // York time: only right when this browser is on New York time too.
  const calendarOk = inNewYorkZone()
  const photo = Array.isArray(listing?.photos) ? listing.photos[0] : null
  const gone = !listing && !failed
  const where = listing?.address || (failed ? "Details of this Cuna didn't load" : 'A Cuna that was taken down')
  const inner = (
    <>
      <Thumb src={photo} />
      <span className="ms-hub-main">
        <span className="ms-hub-name">{where}</span>
        <span className="ms-hub-sub">{requestKindLabel(row)} · {sentLabel(row.created_at)}{statusWord(listing) ? ' · ' + statusWord(listing) : ''}</span>
      </span>
    </>
  )
  return (
    <li className="ms-req">
      {gone
        ? <div className="ms-hub-row">{inner}</div>
        : <Link to={'/listing/' + row.listing_id} className="ms-hub-row">{inner}</Link>}
      {row.kind === 'question' && row.message && (
        <p className="ms-req-asked">You asked: {row.message}</p>
      )}
      {times.length > 0 && (
        <ul className="ms-req-times" aria-label="Times you asked for">
          {times.map((t, i) => (
            <li key={i} className={'ms-req-time' + (t.at && !t.upcoming ? ' is-past' : '')}>
              <span className="ms-req-when">{t.text}{t.at && !t.upcoming ? ' (passed)' : ''}</span>
              {t.upcoming && listing && calendarOk && (
                <AddToCalendar
                  events={[tourTimeEvent(listing, t.at, window.location.origin)]}
                  fileName={icsFileName('tour', listing)}
                  label={'Add ' + t.text + ' to your calendar'}
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}
