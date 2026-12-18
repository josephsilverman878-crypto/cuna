import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Home } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { Badge, Button } from '../ui'
import CardPhoto from '../listing/CardPhoto'
import AddToCalendar from '../AddToCalendar'
import { nameOf } from '../inbox/Thread'
import { mergeConversations } from '../OutsideThread'
import { listingsByIds } from '../../lib/bigReads'
import { tourTimeEvent, icsFileName } from '../../lib/calendarFile'
import { MESSAGING_ON, myConversations, timeLabel } from '../../lib/messaging'
import { OUTSIDE_ON, myOutsideConversations } from '../../lib/outside'
import { HOME_COLUMNS, HUB_ROWS, hubConversations, inNewYorkZone, myRequests, requestKindLabel, requestTimes, sentLabel, sortRequests } from '../../lib/mySearch'
import '../../styles/pages/browse.css'

// The two parts of Saved that come from elsewhere: the tour requests and
// questions a renter sent (RequestsSection) and their conversations
// (MessagesSection). Both only READ. A section with nothing in it, or whose
// read failed, draws nothing: it is a summary, and the full lists live on
// their own pages (the Inbox) or in the agent's email.

function Thumb({ src }) {
  return (
    <span className="br-hub-thumb">
      <CardPhoto src={src} fallback={<Home size={18} aria-hidden="true" />} />
    </span>
  )
}

// ---------------------------------------------------------------- requests
export function RequestsSection({ userId, title }) {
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
      setRows(data)
      const ids = [...new Set(data.map(r => r.listing_id).filter(Boolean))]
      if (ids.length === 0) return
      const res = await listingsByIds(supabase, ids, HOME_COLUMNS)
      if (cancelled) return
      if (res.error) { console.error('Homes for tour requests did not load:', res.error); setHomesFailed(true); return }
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
    })()
    return () => { cancelled = true }
  }, [userId])

  const sorted = useMemo(() => sortRequests(rows || []), [rows])
  if (!rows || rows.length === 0) return null
  const shown = all ? sorted : sorted.slice(0, HUB_ROWS)

  return (
    <section className="br-hub" aria-labelledby="br-hub-requests">
      <div className="br-hub-head">
        <h2 id="br-hub-requests" className="br-hub-title">{title}</h2>
      </div>
      <ul className="br-hub-list">
        {shown.map(r => <RequestRow key={r.id} row={r} listing={homes.get(String(r.listing_id)) || null} failed={homesFailed} />)}
      </ul>
      {sorted.length > HUB_ROWS && (
        <div className="br-hub-more">
          <Button variant="text" size="sm" onClick={() => setAll(v => !v)}>
            {all ? 'Show fewer' : `Show all (${sorted.length})`}
          </Button>
        </div>
      )}
      <p className="br-hub-note">The agent sees your request and the times you picked. Nothing is booked until you both agree on a time.</p>
    </section>
  )
}

// A plain word for a home that is no longer live; nothing for a live one.
const STATUS_WORDS = { off_market: 'Off the market', rented: 'Rented', sold: 'Sold', in_contract: 'In contract', delisted: 'No longer listed' }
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
  const where = listing?.address || (failed ? "Home details didn't load" : 'A home that is no longer listed')
  const inner = (
    <>
      <Thumb src={photo} />
      <span className="br-hub-main">
        <span className="br-hub-name">{where}</span>
        <span className="br-hub-sub">{requestKindLabel(row)} · {sentLabel(row.created_at)}{statusWord(listing) ? ' · ' + statusWord(listing) : ''}</span>
      </span>
    </>
  )
  return (
    <li className="br-req">
      {gone
        ? <div className="br-hub-row">{inner}</div>
        : <Link to={'/listing/' + row.listing_id} className="br-hub-row">{inner}</Link>}
      {row.kind === 'question' && row.message && (
        <p className="br-req-asked">You asked: {row.message}</p>
      )}
      {times.length > 0 && (
        <ul className="br-req-times" aria-label="Times you asked for">
          {times.map((t, i) => (
            <li key={i} className={'br-req-time' + (t.at && !t.upcoming ? ' is-past' : '')}>
              <span className="br-req-when">{t.text}{t.at && !t.upcoming ? ' (passed)' : ''}</span>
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

// ---------------------------------------------------------------- messages
// Only with messaging on (the caller checks MESSAGING_ON too). Cuna's own
// conversations and, with outside messaging on, those with agents of homes
// found on other sites, unread first, then newest first.
export function MessagesSection({ title, more }) {
  const [rows, setRows] = useState(null)

  useEffect(() => {
    if (!MESSAGING_ON) return
    let cancelled = false
    ;(async () => {
      const [{ data, error }, outside] = await Promise.all([
        myConversations(),
        OUTSIDE_ON ? myOutsideConversations() : null,
      ])
      if (cancelled) return
      if (error) { console.error('Conversations did not load:', error); return }
      if (outside?.error) console.error('Outside conversations did not load:', outside.error)
      const mine = Array.isArray(data) ? data : []
      setRows(mergeConversations(mine, outside && !outside.error ? outside.data : []))
    })()
    return () => { cancelled = true }
  }, [])

  if (!MESSAGING_ON || !rows || rows.length === 0) return null
  const unread = rows.filter(r => r.unread).length
  const shown = hubConversations(rows)

  return (
    <section className="br-hub" aria-labelledby="br-hub-messages">
      <div className="br-hub-head">
        <h2 id="br-hub-messages" className="br-hub-title">
          {title}
          <Badge count={unread} label="unread" />
        </h2>
        {more && <Link className="btn-text btn-sm" to={more.path}>{more.label}</Link>}
      </div>
      <ul className="br-hub-list">
        {shown.map(c => (
          <li key={c.id}>
            <Link to={'/inbox/' + c.id} className="br-hub-row">
              <Thumb src={c.photo} />
              <span className="br-hub-main">
                <span className="br-hub-top">
                  <span className={'br-hub-name' + (c.unread ? ' is-strong' : '')}>{nameOf(c)}</span>
                  <span className="br-hub-time">{timeLabel(c.last_message_at)}</span>
                </span>
                <span className="br-hub-sub">{c.address}</span>
                <span className="br-hub-bottom">
                  <span className={'br-hub-preview' + (c.unread ? ' is-strong' : '')}>
                    {c.last_from_me ? 'You: ' : ''}{c.preview || ''}
                  </span>
                  {c.unread && <Badge tone="brand">New</Badge>}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
