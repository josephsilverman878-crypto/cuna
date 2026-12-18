import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { PanelLeft, PenSquare, User } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { DEST, headerButton } from '../../lib/nav'
import { useChat } from '../../context/ChatContext'
import ChatSidebar from './ChatSidebar'
import ChatView from './ChatView'
import { useShell } from '../shell/ShellContext'
import { IconButton, Sheet } from '../ui'
import NotificationBell from '../NotificationBell'

// The full chat screen: the chat list and the conversation. It fills
// whatever height its parent gives it.
//
// Where the chat list lives:
//   desktop, sidebar      in the app shell's sidebar (SideNav.jsx, a poster
//                         or an admin); this screen draws no list of its own
//   desktop, top bar      a column on the left of this screen (a renter, a
//                         visitor)
//   a phone               a sheet (ui/Sheet: focus stays inside it, Escape
//                         closes it), opened from the bar above the chat
export default function ChatShell({ starters, greeting, sub, footer }) {
  const { chats, chatId, messages, newChat, showInline, hideInline } = useChat()
  const [listOpen, setListOpen] = useState(false)
  const shell = useShell()
  const { profile } = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  // The same round button a page header has on a phone: Profile for a
  // renter, the alerts bell for a poster (headerButton in src/lib/nav.js).
  const corner = headerButton({ role: profile?.role, tabs: shell.tabs, pathname })
  const ownList = !shell.side
  const column = ownList && shell.desktop
  // While a full chat screen is showing, the floating button stays away.
  useEffect(() => { showInline(); return hideInline }, [showInline, hideInline])
  // Turning a phone on its side into a wide window closes the sheet.
  useEffect(() => { if (shell.desktop) setListOpen(false) }, [shell.desktop])
  const title = chats.find(c => c.id === chatId)?.title || 'Ask Cuna'

  return (
    <div className="ck-shell">
      {column && (
        <aside className="ck-side">
          <ChatSidebar />
          {footer && <div className="ck-side-foot">{footer}</div>}
        </aside>
      )}
      <section className="ck-main" aria-label="Ask Cuna">
        {!shell.desktop && (
          <div className="ck-bar">
            <IconButton label="Your chats" icon={PanelLeft} aria-haspopup="dialog" onClick={() => setListOpen(true)} />
            <span className="ck-bar-title ck-clip">{title}</span>
            {/* Nothing to replace in an empty chat: one icon fewer to guess at. */}
            {messages.length > 0 && <IconButton label="New chat" icon={PenSquare} onClick={newChat} />}
            {corner === 'bell' && <NotificationBell />}
            {corner === 'profile' && <IconButton className="hd-profile" label={DEST.profile.label} icon={User} onClick={() => navigate(DEST.profile.path)} />}
          </div>
        )}
        <ChatView variant="page" starters={starters} greeting={greeting} sub={sub} />
      </section>
      {ownList && !shell.desktop && (
        <Sheet open={listOpen} onClose={() => setListOpen(false)} title="Your chats" className="ck-list-sheet">
          <ChatSidebar onPick={() => setListOpen(false)} />
          {footer && <div className="ck-side-foot">{footer}</div>}
        </Sheet>
      )}
    </div>
  )
}
