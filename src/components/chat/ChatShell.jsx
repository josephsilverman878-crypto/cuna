import { useEffect, useState } from 'react'
import { PanelLeft, PenSquare } from 'lucide-react'
import { useChat } from '../../context/ChatContext'
import ChatSidebar from './ChatSidebar'
import ChatView from './ChatView'
import { useShell } from '../shell/ShellContext'
import NotificationBell from '../NotificationBell'

// The full chat screen: the chat list on the left (a drawer on a phone) and
// the conversation in the middle. It fills whatever height its parent gives it.
// When the app shell's desktop sidebar is showing, the chat list lives there
// (SideNav.jsx) and this screen draws no list of its own.
export default function ChatShell({ starters, greeting, sub, footer }) {
  const { chats, chatId, newChat, showInline, hideInline } = useChat()
  const [drawer, setDrawer] = useState(false)
  const shell = useShell()
  const ownList = !shell.side
  // While a full chat screen is showing, the floating button stays away.
  useEffect(() => { showInline(); return hideInline }, [showInline, hideInline])
  const title = chats.find(c => c.id === chatId)?.title || ''

  return (
    <div className="ck-shell">
      {ownList && (
        <aside className={'ck-side' + (drawer ? ' ck-open' : '')}>
          <ChatSidebar onPick={() => setDrawer(false)} />
          {footer && <div className="ck-side-foot">{footer}</div>}
        </aside>
      )}
      {ownList && drawer && <div className="ck-scrim" onClick={() => setDrawer(false)} />}
      <section className="ck-main">
        <div className="ck-bar">
          <button type="button" className="ck-icon-btn ck-only-narrow" onClick={() => setDrawer(true)} aria-label="Open your chats"><PanelLeft size={18} /></button>
          <span className="ck-bar-title ck-clip">{title}</span>
          <button type="button" className="ck-icon-btn ck-only-narrow" onClick={newChat} aria-label="New chat" title="New chat"><PenSquare size={17} /></button>
          {/* A phone has no Alerts tab: the bell and its unread count sit here. */}
          {shell.tabs && <NotificationBell />}
        </div>
        <ChatView variant="page" starters={starters} greeting={greeting} sub={sub} />
      </section>
    </div>
  )
}
