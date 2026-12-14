import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell, MessageCircle } from 'lucide-react'
import toast from 'react-hot-toast'
import { useAuth } from '../context/AuthContext'
import { MESSAGING_ON, useMessageBell } from '../lib/messaging'
import { getMyNotifications, markAllRead, markRead, timeAgo } from '../lib/notifications'
import { refreshAlertsCount, setAlertsCount, useAlertsCount } from '../lib/alertsCount'
import { ROUTES } from '../lib/nav'
import PageHeader from '../components/shell/PageHeader'
import { useShell } from '../components/shell/ShellContext'
import Button from '../components/ui/Button'
import EmptyState from '../components/EmptyState'
import { RowListSkeleton } from '../components/Skeleton'
import SavedSearchesCard from '../components/SavedSearchesCard'
import '../styles/pages/browse.css'

// Alerts (/alerts): everything the bell shows, as a page. The rows come from
// the `notifications` table, which only database triggers write; this page
// reads them and marks them read, the same way NotificationBell does
// (src/lib/notifications.js). A renter also gets their saved searches here,
// since a saved search is what sends "new match" alerts.
export default function Alerts() {
  const { user, profile } = useAuth()
  const navigate = useNavigate()
  const { desktop } = useShell()
  const renter = profile?.role === 'renter'
  const [items, setItems] = useState(null)   // null while loading
  const [failed, setFailed] = useState(false)
  const [marking, setMarking] = useState(false)
  const unreadMessages = useMessageBell(user?.id)
  // The real unread count (the same one the sidebar and the bell show), not
  // a count of the 50 rows on this page: unread alerts can be older than those.
  const unread = useAlertsCount(user?.id)

  async function load() {
    setFailed(false)
    const { data, error } = await getMyNotifications(user.id, 50)
    if (error) { console.error('Alerts fetch failed:', error); setFailed(true) }
    setItems(data || [])
    refreshAlertsCount(user.id)
  }
  useEffect(() => { if (user?.id) load() }, [user?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  async function handleMarkAll() {
    setMarking(true)
    const { error } = await markAllRead(user.id)
    setMarking(false)
    if (error) { console.error('Mark all read failed:', error); toast.error('That did not work. Please try again.'); return }
    setItems(prev => (prev || []).map(n => ({ ...n, read_at: n.read_at || new Date().toISOString() })))
    setAlertsCount(0)
  }

  function openItem(n) {
    if (!n.read_at) {
      markRead(user.id, n.id).then(({ error }) => { if (error) console.error('Mark read failed:', error) })
      setItems(prev => prev.map(x => x.id === n.id ? { ...x, read_at: new Date().toISOString() } : x))
      setAlertsCount(c => c - 1)
    }
    if (n.listing_id) navigate('/listing/' + n.listing_id)
  }

  return (
    <div className="br-screen">
      <PageHeader
        title="Alerts"
        back={!desktop}
        bell={false}
        subtitle={renter ? 'Changes to homes you saved, and new matches' : 'News about your account'}
        right={unread > 0 && <Button variant="text" size="sm" loading={marking} onClick={handleMarkAll}>Mark all read</Button>}
      />
      <div className="page-body">
        {MESSAGING_ON && unreadMessages > 0 && (
          <button type="button" className="card card-pad-sm card-interactive alerts-head" onClick={() => navigate(ROUTES.messages)}>
            <span className="alerts-head-text">
              <MessageCircle size={18} aria-hidden="true" />
              {unreadMessages === 1 ? '1 conversation has a new message' : `${unreadMessages} conversations have new messages`}
            </span>
            <span className="badge badge-brand">Open Messages</span>
          </button>
        )}

        <section aria-label="Your alerts">
          {items === null ? (
            <RowListSkeleton count={4} avatar={false} />
          ) : failed ? (
            <EmptyState icon={Bell} tone="alert" title="Alerts did not load" text="Check your connection and try again." padding="32px 0">
              <Button variant="secondary" onClick={() => { setItems(null); load() }}>Try again</Button>
            </EmptyState>
          ) : items.length === 0 ? (
            <EmptyState
              icon={Bell}
              tone="quiet"
              title="No alerts yet"
              text={renter
                ? 'Save a home and you will hear here when anything about it changes: the price, the fees, the date it is available, an open house. Save a search to hear about new matches.'
                : 'Nothing needs your attention right now. Tour requests and questions arrive in Leads.'}
              padding="32px 0"
            >
              {renter
                ? <Button onClick={() => navigate(ROUTES.browse)}>Browse homes</Button>
                : <Button onClick={() => navigate(ROUTES.leads)}>See your leads</Button>}
            </EmptyState>
          ) : (
            <ul className="alerts-list">
              {items.map(n => (
                <li key={n.id}>
                  <button type="button" className={'alerts-row' + (n.read_at ? '' : ' is-unread')} onClick={() => openItem(n)}>
                    <span className="alerts-dot" aria-hidden="true" />
                    <span className="alerts-msg">{!n.read_at && <span className="sr-only">Unread: </span>}{n.message}</span>
                    <span className="alerts-time">{timeAgo(n.created_at)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {renter && user?.id && <SavedSearchesCard userId={user.id} />}
      </div>
    </div>
  )
}
