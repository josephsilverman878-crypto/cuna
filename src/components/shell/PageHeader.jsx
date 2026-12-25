import { useCallback } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { ChevronLeft, User } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { CHAT_ENABLED } from '../../lib/ai'
import { DEST, headerButton, homePath } from '../../lib/nav'
import IconButton from '../ui/IconButton'
import NotificationBell from '../NotificationBell'
import { useShell } from './ShellContext'

// ONE rule for the back arrow, on every page: go back to the page the
// person came from when there is one in this tab's history; otherwise (a
// link opened from an email, a refresh) go to their home: Browse for a
// renter, the Dashboard for a poster, the front page for a visitor. `fallback` overrides the home for a page with an obvious parent.
export function useBack(fallback) {
  const navigate = useNavigate()
  const { profile } = useAuth()
  const home = fallback || homePath(profile?.role, CHAT_ENABLED)
  return useCallback(() => {
    // React Router numbers the entries it has pushed in this tab; 0 is the first.
    const idx = window.history.state?.idx
    if (typeof idx === 'number' && idx > 0) navigate(-1)
    else navigate(home, { replace: true })
  }, [navigate, home])
}

// The header of an inner page: back arrow top left, the title, and room on
// the right for one or two actions. A signed-in person also gets one round
// button at the far right (the rule is headerButton() in src/lib/nav.js):
// on a phone a renter gets Profile, which is not one of their tabs; a
// poster gets the alerts bell with its unread count, on a phone and on a
// desktop (Alerts is not in their menu). Pass bell={false} to leave it out, as the Alerts page itself does.
//   <PageHeader title="Inbox" subtitle="Tour requests and questions" />
//   <PageHeader title="Alerts" right={<Button variant="text" size="sm">Mark all read</Button>} />
//   <PageHeader title="Profile" back={false} large />     (a tab's own top page)
export default function PageHeader({ title, subtitle, back = true, fallback, onBack, right, bell, sticky = true, large = false, className = '' }) {
  const goBack = useBack(fallback)
  const { tabs } = useShell()
  const { profile } = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const corner = bell === false ? null : headerButton({ role: profile?.role, tabs: bell ?? tabs, pathname })
  const cls = ['page-header', sticky && 'page-header-sticky', large && 'page-header-large', !back && 'page-header-noback', className]
    .filter(Boolean).join(' ')
  return (
    <header className={cls}>
      {back && <IconButton label="Back" icon={ChevronLeft} iconSize={24} onClick={onBack || goBack} />}
      <div className="page-header-text">
        <h1 className="page-header-title">{title}</h1>
        {subtitle && <div className="page-header-sub">{subtitle}</div>}
      </div>
      {(right || corner) && (
        <div className="page-header-right">
          {right}
          {corner === 'bell' && <NotificationBell />}
          {corner === 'profile' && <IconButton className="hd-profile" label={DEST.profile.label} icon={User} onClick={() => navigate(DEST.profile.path)} />}
        </div>
      )}
    </header>
  )
}
