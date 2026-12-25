import { Link, useLocation, useNavigate } from 'react-router-dom'
import { PanelLeftClose, PanelLeftOpen, PenSquare } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useChat } from '../../context/ChatContext'
import { CHAT_ENABLED } from '../../lib/ai'
import { useUnreadMessages } from '../../lib/messaging'
import { useOutsideUnread } from '../../lib/outside'
import { useAlertsCount } from '../../lib/alertsCount'
import { DEST, sideItems, footerItems, legalLinks, inboxCount, isActive, homePath } from '../../lib/nav'
import { ChatList } from '../chat/ChatSidebar'
import IconButton from '../ui/IconButton'
import Badge from '../ui/Badge'
import NavIcon from './NavIcon'

// The desktop sidebar: the main places, then the chat list and folders
// (with a small "New chat" button beside the heading), then Profile and
// Help for a renter. A poster's list is five places (Dashboard, Your Cunas,
// Post, Inbox, Profile), plus Admin for an admin. It collapses to a rail of icons (each with its name as a
// tooltip and for screen readers); the choice is remembered by AppShell.
// The lists live in src/lib/nav.js.
export default function SideNav({ collapsed, onToggle }) {
  const { user, profile } = useAuth()
  const chat = useChat()
  const navigate = useNavigate()
  const { pathname, search } = useLocation()
  const role = profile?.role
  const items = sideItems({ role, chat: CHAT_ENABLED, isAdmin: Boolean(profile?.is_admin) })
  const messages = useUnreadMessages(user?.id)
  const outside = useOutsideUnread(user?.id)
  // Unread updates: a renter's Inbox adds them in. A poster's Inbox counts
  // conversations only (inboxCount), so nothing is asked for.
  const alerts = useAlertsCount(role !== 'poster' && items.some(i => i.count === 'inbox') ? user?.id : null)
  const counts = { inbox: inboxCount({ role, messages, outside, alerts }) }
  const onChatScreen = pathname === '/ask' || pathname === '/new-to-ny'
  const toChat = () => { if (!onChatScreen) navigate('/ask') }
  const startChat = () => { chat?.newChat(); toChat() }

  const row = (item) => {
    const n = item.count ? counts[item.count] : 0
    return (
      <Link
        to={item.path} className="sn-item" title={collapsed ? item.label : undefined}
        aria-current={isActive(item, pathname, search, { role }) ? 'page' : undefined}
      >
        <NavIcon name={item.icon} size={20} />
        <span className={collapsed ? 'sr-only' : 'sn-item-label'}>{item.label}</span>
        {item.count && <Badge count={n} label="unread" />}
      </Link>
    )
  }

  return (
    <aside className={'sn' + (collapsed ? ' sn-collapsed' : '')}>
      <div className="sn-top">
        {!collapsed && <Link to={homePath(profile?.role, CHAT_ENABLED)} className="ck-logo" aria-label="Cuna, home">cuna</Link>}
        <IconButton
          label={collapsed ? 'Open the sidebar' : 'Collapse the sidebar'}
          icon={collapsed ? PanelLeftOpen : PanelLeftClose}
          aria-expanded={collapsed ? 'false' : 'true'}
          onClick={onToggle}
        />
      </div>

      <div className="sn-scroll">
        <nav aria-label="Main">
          <ul className="sn-items">{items.map(item => <li key={item.key}>{row(item)}</li>)}</ul>
        </nav>
        {CHAT_ENABLED && (
          <section aria-label="Your chats">
            <div className="sn-heading">
              {!collapsed && <span>Chats</span>}
              <IconButton size="sm" label={DEST.newChat.label} icon={PenSquare} onClick={startChat} />
            </div>
            {!collapsed && <div className="sn-chats"><ChatList onPick={toChat} /></div>}
          </section>
        )}
      </div>

      <div className="sn-foot">
        <ul className="sn-items">{footerItems(role).map(item => <li key={item.key}>{row(item)}</li>)}</ul>
        {!collapsed && (
          <div className="sn-legal">
            {legalLinks(role).map(l => <Link key={l.path} to={l.path}>{l.label}</Link>)}
          </div>
        )}
      </div>
    </aside>
  )
}
