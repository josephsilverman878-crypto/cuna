import { Link, useLocation, useNavigate } from 'react-router-dom'
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useChat } from '../../context/ChatContext'
import { CHAT_ENABLED } from '../../lib/ai'
import { MESSAGING_ON, useUnreadMessages } from '../../lib/messaging'
import { useOutsideUnread } from '../../lib/outside'
import { useAlertsCount } from '../../lib/alertsCount'
import { mapsEnabled } from '../../lib/mapbox'
import { sideItems, footerItems, isActive, homePath, LEGAL_LINKS } from '../../lib/nav'
import { ChatList } from '../chat/ChatSidebar'
import IconButton from '../ui/IconButton'
import Badge from '../ui/Badge'
import NavIcon from './NavIcon'

// The desktop sidebar: the main places, then the chat list and folders,
// then Help. It collapses to a rail of icons (each with its name as a
// tooltip and for screen readers); the choice is remembered by AppShell.
// The lists live in src/lib/nav.js.
export default function SideNav({ collapsed, onToggle }) {
  const { user, profile } = useAuth()
  const chat = useChat()
  const navigate = useNavigate()
  const { pathname, search } = useLocation()
  const items = sideItems({ role: profile?.role, messaging: MESSAGING_ON, chat: CHAT_ENABLED, isAdmin: Boolean(profile?.is_admin), maps: mapsEnabled() })
  const unreadMessages = useUnreadMessages(user?.id) + useOutsideUnread(user?.id)
  const unreadAlerts = useAlertsCount(items.some(i => i.key === 'alerts') ? user?.id : null)
  const counts = { messages: unreadMessages, alerts: unreadAlerts }
  const onChatScreen = pathname === '/ask' || pathname === '/new-to-ny'
  const toChat = () => { if (!onChatScreen) navigate('/ask') }

  const row = (item) => {
    const n = item.count ? counts[item.count] : 0
    const body = (
      <>
        <NavIcon name={item.icon} size={20} />
        <span className={collapsed ? 'sr-only' : 'sn-item-label'}>{item.label}</span>
        {item.count && <Badge count={n} label="unread" />}
      </>
    )
    const title = collapsed ? item.label : undefined
    if (item.action === 'newChat') {
      return (
        <button type="button" className={'sn-item' + (item.primary ? ' sn-item-primary' : '')} title={title}
          onClick={() => { chat?.newChat(); toChat() }}>{body}</button>
      )
    }
    return (
      <Link to={item.path} className="sn-item" title={title} aria-current={isActive(item, pathname, search) ? 'page' : undefined}>{body}</Link>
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
        {CHAT_ENABLED && !collapsed && (
          <section aria-label="Your chats">
            <div className="sn-heading">Chats</div>
            <div className="sn-chats"><ChatList onPick={toChat} /></div>
          </section>
        )}
      </div>

      <div className="sn-foot">
        <ul className="sn-items">{footerItems().map(item => <li key={item.key}>{row(item)}</li>)}</ul>
        {!collapsed && (
          <div className="sn-legal">
            {LEGAL_LINKS.map(l => <Link key={l.path} to={l.path}>{l.label}</Link>)}
          </div>
        )}
      </div>
    </aside>
  )
}
