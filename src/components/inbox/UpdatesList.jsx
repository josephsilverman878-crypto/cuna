import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell } from 'lucide-react'
import toast from 'react-hot-toast'
import { getMyNotifications, markAllRead, markRead, timeAgo } from '../../lib/notifications'
import { refreshAlertsCount, setAlertsCount, useAlertsCount } from '../../lib/alertsCount'
import { ROUTES } from '../../lib/nav'
import Button from '../ui/Button'
import EmptyState from '../EmptyState'
import { RowListSkeleton } from '../Skeleton'

// Updates: the rows of `notifications`, newest first. A renter reads them in
// the Inbox ("Updates"); a poster on the Alerts page ("Alerts"). Only
// database triggers write those rows; this reads them and marks them read
// (src/lib/notifications.js). Messages never go into `notifications`.
//
// Two parts, so each page can put "Mark all read" in its own header:
//   const updates = useUpdates(user?.id)
//   <PageHeader right={<MarkAllRead updates={updates} />} />
//   <UpdatesList updates={updates} renter />

const WORDS = {
  renter: {
    label: 'Your updates',
    failed: 'Updates did not load',
    none: 'No updates yet',
    noneText: 'Save a home and you will hear here when its price, fees or dates change. Save a search to hear about new matches.',
    go: 'Browse homes', to: ROUTES.browse,
  },
  poster: {
    label: 'Your alerts',
    failed: 'Alerts did not load',
    none: 'No alerts yet',
    noneText: 'Nothing needs your attention right now. Tour requests and questions arrive in Leads.',
    go: 'See your leads', to: ROUTES.leads,
  },
}

export function useUpdates(userId) {
  const [items, setItems] = useState(null)   // null while loading
  const [failed, setFailed] = useState(false)
  const [marking, setMarking] = useState(false)
  // The real unread count (the one the tab bar and the sidebar show), not a
  // count of the 50 rows listed: unread ones can be older than those.
  const unread = useAlertsCount(userId)

  const load = useCallback(async () => {
    if (!userId) return
    setFailed(false)
    const { data, error } = await getMyNotifications(userId, 50)
    if (error) { console.error('Updates fetch failed:', error); setFailed(true) }
    setItems(data || [])
    refreshAlertsCount(userId)
  }, [userId])
  useEffect(() => { load() }, [load])

  const retry = useCallback(() => { setItems(null); load() }, [load])

  const markAll = useCallback(async () => {
    setMarking(true)
    const { error } = await markAllRead(userId)
    setMarking(false)
    if (error) { console.error('Mark all read failed:', error); toast.error('That did not work. Please try again.'); return }
    setItems(prev => (prev || []).map(n => ({ ...n, read_at: n.read_at || new Date().toISOString() })))
    setAlertsCount(0)
  }, [userId])

  const read = useCallback((n) => {
    if (n.read_at) return
    markRead(userId, n.id).then(({ error }) => { if (error) console.error('Mark read failed:', error) })
    setItems(prev => (prev || []).map(x => x.id === n.id ? { ...x, read_at: new Date().toISOString() } : x))
    setAlertsCount(c => c - 1)
  }, [userId])

  return { items, failed, unread, marking, retry, markAll, read }
}

export function MarkAllRead({ updates }) {
  if (!updates || updates.unread <= 0) return null
  return <Button variant="text" size="sm" loading={updates.marking} onClick={updates.markAll}>Mark all read</Button>
}

export default function UpdatesList({ updates, renter = false }) {
  const navigate = useNavigate()
  const words = renter ? WORDS.renter : WORDS.poster
  const { items, failed } = updates

  function open(n) {
    updates.read(n)
    if (n.listing_id) navigate('/listing/' + n.listing_id)
  }

  return (
    <section aria-label={words.label}>
      {items === null ? (
        <RowListSkeleton count={4} avatar={false} />
      ) : failed ? (
        <EmptyState icon={Bell} tone="alert" title={words.failed} text="Check your connection and try again." padding="32px 0">
          <Button variant="secondary" onClick={updates.retry}>Try again</Button>
        </EmptyState>
      ) : items.length === 0 ? (
        <EmptyState icon={Bell} tone="quiet" title={words.none} text={words.noneText} padding="32px 0">
          <Button onClick={() => navigate(words.to)}>{words.go}</Button>
        </EmptyState>
      ) : (
        <ul className="alerts-list">
          {items.map(n => (
            <li key={n.id}>
              <button type="button" className={'alerts-row' + (n.read_at ? '' : ' is-unread')} onClick={() => open(n)}>
                <span className="alerts-dot" aria-hidden="true" />
                <span className="alerts-msg">{!n.read_at && <span className="sr-only">Unread: </span>}{n.message}</span>
                <span className="alerts-time">{timeAgo(n.created_at)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
