import { Link, useLocation } from 'react-router-dom'
import { User } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { CHAT_ENABLED } from '../../lib/ai'
import { useUnreadMessages } from '../../lib/messaging'
import { useOutsideUnread } from '../../lib/outside'
import { useAlertsCount } from '../../lib/alertsCount'
import { topLinks, topActions, topActiveKey, topIsActive, authLinks, inboxCount, homePath, quickSearchSpot } from '../../lib/nav'
import Badge from '../ui/Badge'
import NavIcon from './NavIcon'
import QuickSearch from './QuickSearch'
import SignInLink from './SignInLink'

// The desktop top bar, for a renter and for a signed-out visitor (a poster
// and an admin keep the sidebar). The logo on the far left with the quick
// search beside it; everything else on the right: the places to look as
// quiet links, then a renter's Saved, Inbox (with its one unread number),
// Ask Cuna and Profile, or a visitor's Ask Cuna, "List a property", Sign in
// and "Sign up free". Ask Cuna's round "c" always has its words beside it
// (tb-act-keep), so it never reads as a second logo. It is the ONE logo
// header on a desktop: PublicHeader draws nothing while it shows. The lists
// live in src/lib/nav.js (topLinks, topActions, authLinks, quickSearchSpot).
export default function TopBar() {
  const { user, profile } = useAuth()
  const { pathname, search } = useLocation()
  const signedIn = Boolean(user && profile)
  const links = topLinks()
  const actions = topActions({ signedIn, chat: CHAT_ENABLED })
  // Conversations with agents who are not on Cuna count too (0 unless outside messaging is on).
  const messages = useUnreadMessages(user?.id)
  const outside = useOutsideUnread(user?.id)
  // Unread updates are asked for only when the bar has an Inbox.
  const alerts = useAlertsCount(actions.some(i => i.count === 'inbox') ? user?.id : null)
  const counts = { inbox: inboxCount({ role: profile?.role, messages, outside, alerts }) }
  const lit = topActiveKey(links, pathname, search)
  const auth = authLinks(pathname, search)
  const spot = quickSearchSpot({ bar: 'top' })

  return (
    <header className="tb">
      <Link to={homePath(profile?.role)} className="ck-logo" aria-label="Cuna, home">cuna</Link>
      {spot && <QuickSearch variant={spot} />}
      <nav className="tb-links" aria-label="Main">
        {links.map(item => (
          <Link key={item.key} to={item.path} className="tb-link" aria-current={lit === item.key ? 'page' : undefined}>{item.label}</Link>
        ))}
      </nav>
      <nav className="tb-end" aria-label={signedIn ? 'Your places' : 'Account'}>
        {actions.map(item => {
          const current = topIsActive(item, pathname, search, { role: profile?.role }) ? 'page' : undefined
          if (item.key === 'profile') {
            return (
              <Link key={item.key} to={item.path} className="btn-icon hd-profile tb-profile" aria-label={item.label} title={item.label} aria-current={current}>
                <User size={20} aria-hidden="true" />
              </Link>
            )
          }
          return (
            <Link key={item.key} to={item.path} className="tb-act" aria-current={current} title={item.label}>
              <span className="tb-icon">
                <NavIcon name={item.icon} size={20} />
                {item.count && <Badge count={counts[item.count]} label="unread" />}
              </span>
              <span className={item.key === 'ask' ? 'tb-act-label tb-act-keep' : 'tb-act-label'}>{item.label}</span>
            </Link>
          )
        })}
        {!signedIn && (
          <>
            <SignInLink to={auth.login} />
            <Link className="btn-secondary ck-top-cta" to={auth.register}>Sign up free</Link>
          </>
        )}
      </nav>
    </header>
  )
}
