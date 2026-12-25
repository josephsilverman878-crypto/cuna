import { Navigate, useNavigate } from 'react-router-dom'
import { MessageCircle } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { MESSAGING_ON, useMessageBell } from '../lib/messaging'
import { ROUTES } from '../lib/nav'
import PageHeader from '../components/shell/PageHeader'
import { useShell } from '../components/shell/ShellContext'
import UpdatesList, { MarkAllRead, useUpdates } from '../components/inbox/UpdatesList'
import '../styles/pages/browse.css'

// Alerts (/alerts): a poster's page for everything their bell shows. The
// rows come from the `notifications` table, which only database triggers
// write; the list itself is the shared UpdatesList.
//
// A renter has no Alerts page: the same rows are the "Updates" section of
// their Inbox, so an old link or email lands there.
export default function Alerts() {
  const { profile } = useAuth()
  if (profile?.role === 'renter') return <Navigate to={ROUTES.updates} replace />
  return <PosterAlerts />
}

function PosterAlerts() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const { desktop } = useShell()
  const unreadMessages = useMessageBell(user?.id)
  const updates = useUpdates(user?.id)

  return (
    <div className="br-screen">
      <PageHeader
        title="Alerts"
        back={!desktop}
        bell={false}
        subtitle="News about your account"
        right={<MarkAllRead updates={updates} />}
      />
      <div className="page-body">
        {MESSAGING_ON && unreadMessages > 0 && (
          <button type="button" className="card card-pad-sm card-interactive alerts-head" onClick={() => navigate(ROUTES.inboxMessages)}>
            <span className="alerts-head-text">
              <MessageCircle size={18} aria-hidden="true" />
              {unreadMessages === 1 ? '1 conversation has a new message' : `${unreadMessages} conversations have new messages`}
            </span>
            <span className="badge badge-brand">Open Inbox</span>
          </button>
        )}
        <UpdatesList updates={updates} />
      </div>
    </div>
  )
}
