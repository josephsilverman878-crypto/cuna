import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell } from 'lucide-react'
import toast from 'react-hot-toast'
import { useAuth } from '../context/AuthContext'
import { MESSAGING_ON, useMessageBell } from '../lib/messaging'
import { getMyNotifications, getUnreadCount, markAllRead, markRead, timeAgo } from '../lib/notifications'
import { setAlertsCount } from '../lib/alertsCount'
import { cunaWords } from '../lib/cunaWords'
import { Button, IconButton } from './ui'

// The header bell on a poster's phone: unread count, newest-first dropdown,
// each row links to its listing, "Mark all read". Rows come from the
// notifications table, which only database triggers write; see
// src/lib/notifications.js. A renter has no bell: the same rows are the
// "Updates" section of their Inbox (headerButton() in src/lib/nav.js).
export default function NotificationBell() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [unread, setUnread] = useState(0)
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const bellRef = useRef(null)
  // Unread conversations count toward the badge and get one row at the top.
  const unreadMessages = useMessageBell(user?.id)
  const total = unread + unreadMessages

  useEffect(() => {
    if (!user) return
    let cancelled = false
    getUnreadCount(user.id).then(({ count }) => { if (!cancelled) { setUnread(count); setAlertsCount(count) } })
    return () => { cancelled = true }
  }, [user?.id])

  // Escape closes the list and puts the keyboard back on the bell.
  useEffect(() => {
    if (!open) return
    const onKey = (e) => { if (e.key === 'Escape') { setOpen(false); bellRef.current?.focus() } }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  async function loadItems() {
    setLoading(true)
    const { data, error } = await getMyNotifications(user.id)
    if (error) console.error('Notifications fetch failed:', error)
    // A failed read says so; it must not look like "Nothing yet".
    setFailed(Boolean(error))
    setItems(data || [])
    setLoading(false)
  }

  function toggle() {
    const next = !open
    setOpen(next)
    if (next && user) loadItems()
  }

  async function handleMarkAll() {
    const { error } = await markAllRead(user.id)
    if (error) { console.error('Mark all read failed:', error); toast.error('Could not mark them as read. Please try again.'); return }
    setItems(prev => prev.map(n => ({ ...n, read_at: n.read_at || new Date().toISOString() })))
    setUnread(0)
    setAlertsCount(0)
  }

  async function openItem(n) {
    if (!n.read_at) {
      markRead(user.id, n.id)
      setItems(prev => prev.map(x => x.id === n.id ? { ...x, read_at: new Date().toISOString() } : x))
      setUnread(c => Math.max(0, c - 1))
      setAlertsCount(c => c - 1)
    }
    setOpen(false)
    if (n.listing_id) navigate('/listing/' + n.listing_id)
  }

  if (!user) return null

  return (
    <div className="nb">
      <IconButton
        ref={bellRef} className="nb-bell" icon={Bell} onClick={toggle} title="Alerts"
        label={total > 0 ? `Alerts, ${total} unread` : 'Alerts'} aria-expanded={open} aria-haspopup="true"
      />
      {total > 0 && <span className="badge badge-count nb-count" aria-hidden="true">{total > 99 ? '99+' : total}</span>}

      {open && (
        <>
          <div className="nb-scrim" onClick={() => setOpen(false)} />
          <div className="nb-panel" role="region" aria-label="Alerts">
            <div className="nb-head">
              <span className="nb-title">Alerts</span>
              <Button variant="text" size="sm" onClick={handleMarkAll} disabled={unread === 0}>Mark all read</Button>
            </div>
            <div className="nb-list">
              {MESSAGING_ON && unreadMessages > 0 && (
                <button type="button" className="nb-row is-unread nb-row-messages" onClick={() => { setOpen(false); navigate('/inbox') }}>
                  <span className="nb-dot" aria-hidden="true" />
                  <span className="nb-text"><strong>{unreadMessages === 1 ? '1 conversation has a new message' : `${unreadMessages} conversations have new messages`}</strong></span>
                  <span className="nb-go">Open</span>
                </button>
              )}
              {loading ? (
                <p className="nb-quiet" role="status">Loading…</p>
              ) : failed ? (
                <div className="nb-quiet" role="alert">
                  <span>Your alerts did not load. This is usually a connection hiccup.</span>
                  <Button variant="text" size="sm" onClick={loadItems}>Try again</Button>
                </div>
              ) : items.length === 0 ? (
                <p className="nb-quiet">
                  Nothing needs your attention right now. Tour requests and questions arrive in your Inbox.
                </p>
              ) : items.map(n => (
                <button key={n.id} type="button" className={'nb-row' + (n.read_at ? '' : ' is-unread')} onClick={() => openItem(n)}>
                  <span className="nb-dot" aria-hidden="true" />
                  <span className="nb-text">{!n.read_at && <span className="sr-only">Unread: </span>}{cunaWords(n.message)}</span>
                  <span className="nb-time">{timeAgo(n.created_at)}</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              className="btn-text btn-sm btn-block"
              onClick={() => { setOpen(false); navigate('/alerts') }}
            >
              See all alerts
            </button>
          </div>
        </>
      )}
    </div>
  )
}
