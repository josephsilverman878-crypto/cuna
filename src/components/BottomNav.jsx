import { useNavigate, useLocation } from 'react-router-dom'
import { Home, Heart, User, Inbox, MessageCircle } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { MESSAGING_ON, useUnreadMessages } from '../lib/messaging'

export default function BottomNav() {
  const navigate = useNavigate()
  const location = useLocation()
  const { user, profile } = useAuth()
  const unread = useUnreadMessages(user?.id)
  const messages = MESSAGING_ON ? [{ path: '/inbox', icon: MessageCircle, label: 'Messages', dot: unread > 0 }] : []

  const renterTabs = [
    { path: '/feed', icon: Home, label: 'Discover' },
    { path: '/history', icon: Heart, label: 'Saved' },
    ...messages,
    { path: '/profile', icon: User, label: 'Profile' },
  ]
  const posterTabs = [
    { path: '/dashboard', icon: Home, label: 'Listings' },
    { path: '/leads', icon: Inbox, label: 'Leads' },
    ...messages,
    { path: '/profile', icon: User, label: 'Profile' },
  ]
  const tabs = profile?.role === 'poster' ? posterTabs : renterTabs

  return (
    <nav className="bar-center" style={{
      '--bar-max': '520px',
      position: 'fixed', bottom: 0, left: 0, right: 0,
      background: 'var(--white)',
      borderTop: '1px solid var(--sand-dark)',
      display: 'flex',
      padding: '8px 0 max(8px, env(safe-area-inset-bottom))',
      zIndex: 100,
      boxShadow: '0 -4px 20px rgba(44,36,32,0.08)',
    }}>
      {tabs.map(({ path, icon: Icon, label, dot }) => {
        const active = location.pathname === path || (path === '/inbox' && location.pathname.startsWith('/inbox/'))
        return (
          <button
            key={path}
            onClick={() => navigate(path)}
            style={{
              flex: 1, display: 'flex', flexDirection: 'column',
              alignItems: 'center', gap: '4px',
              background: 'transparent', border: 'none', cursor: 'pointer',
              padding: '6px 0',
              color: active ? 'var(--terracotta)' : 'var(--warm-gray)',
              transition: 'color 0.2s',
            }}
          >
            <div style={{ position: 'relative', display: 'flex' }}>
              <Icon size={22} strokeWidth={active ? 2.5 : 1.8} />
              {dot && (
                <span aria-label="Unread messages" style={{
                  position: 'absolute', top: '-2px', right: '-4px', width: '9px', height: '9px', borderRadius: '50%',
                  background: 'var(--terracotta)', border: '2px solid var(--white)',
                }} />
              )}
            </div>
            <span style={{ fontSize: '11px', fontWeight: active ? 600 : 400, letterSpacing: '0.3px' }}>
              {label}
            </span>
          </button>
        )
      })}
    </nav>
  )
}
