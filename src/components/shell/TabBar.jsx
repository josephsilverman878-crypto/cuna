import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { CHAT_ENABLED } from '../../lib/ai'
import { useUnreadMessages } from '../../lib/messaging'
import { useOutsideUnread } from '../../lib/outside'
import { useAlertsCount } from '../../lib/alertsCount'
import { tabItems, isActive, inboxCount } from '../../lib/nav'
import Badge from '../ui/Badge'
import NavIcon from './NavIcon'

// The phone tab bar: labelled tabs along the bottom for a signed-in person.
// The lists live in src/lib/nav.js. The Inbox tab shows ONE number: for a
// renter, new conversations and unread updates together; for a poster,
// conversations with something new (9+ past nine).
export default function TabBar() {
  const { user, profile } = useAuth()
  const { pathname, search } = useLocation()
  // Conversations with agents who are not on Cuna count too (0 unless outside messaging is on).
  const messages = useUnreadMessages(user?.id)
  const outside = useOutsideUnread(user?.id)
  const role = profile?.role
  const items = tabItems({ role, chat: CHAT_ENABLED })
  // Unread updates are asked for only for a renter's Inbox tab.
  const alerts = useAlertsCount(role !== 'poster' && items.some(i => i.count === 'inbox') ? user?.id : null)
  const counts = { inbox: inboxCount({ role, messages, outside, alerts }) }

  return (
    <nav className="tabbar" aria-label="Main">
      {items.map(item => {
        const active = isActive(item, pathname, search, { role: profile?.role })
        return (
          <Link key={item.key} to={item.path} className="tabbar-item" aria-current={active ? 'page' : undefined}>
            <span className="tabbar-icon">
              <NavIcon name={item.icon} size={22} strokeWidth={active ? 2.25 : 1.9} />
              {item.count && <Badge count={counts[item.count]} label="unread" />}
            </span>
            <span className="tabbar-label">{item.short || item.label}</span>
          </Link>
        )
      })}
    </nav>
  )
}
