import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { CHAT_ENABLED } from '../../lib/ai'
import { MESSAGING_ON, useUnreadMessages } from '../../lib/messaging'
import { useOutsideUnread } from '../../lib/outside'
import { tabItems, isActive } from '../../lib/nav'
import Badge from '../ui/Badge'
import NavIcon from './NavIcon'

// The phone tab bar: labelled tabs along the bottom for a signed-in person.
// The lists live in src/lib/nav.js. Messages shows how many conversations
// have something new (9+ past nine).
export default function TabBar() {
  const { user, profile } = useAuth()
  const { pathname, search } = useLocation()
  // Conversations with agents who are not on Cuna count too (0 unless outside messaging is on).
  const unread = useUnreadMessages(user?.id) + useOutsideUnread(user?.id)
  const items = tabItems({ role: profile?.role, messaging: MESSAGING_ON, chat: CHAT_ENABLED })

  return (
    <nav className="tabbar" aria-label="Main">
      {items.map(item => {
        const active = isActive(item, pathname, search)
        return (
          <Link key={item.key} to={item.path} className="tabbar-item" aria-current={active ? 'page' : undefined}>
            <span className="tabbar-icon">
              <NavIcon name={item.icon} size={22} strokeWidth={active ? 2.25 : 1.9} />
              {item.count === 'messages' && <Badge count={unread} label="unread" />}
            </span>
            <span className="tabbar-label">{item.short || item.label}</span>
          </Link>
        )
      })}
    </nav>
  )
}
