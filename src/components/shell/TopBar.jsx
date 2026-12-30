import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Menu as MenuIcon, User } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useChat } from '../../context/ChatContext'
import { CHAT_ENABLED } from '../../lib/ai'
import { useUnreadMessages } from '../../lib/messaging'
import { useOutsideUnread } from '../../lib/outside'
import { useAlertsCount } from '../../lib/alertsCount'
import { topLinks, topActions, topActiveKey, topIsActive, authLinks, inboxCount, homePath, quickSearchSpot, headerBar, headerMenu, linkState } from '../../lib/nav'
import Badge from '../ui/Badge'
import Menu from '../ui/Menu'
import AskBar from './AskBar'
import QuickSearch from './QuickSearch'
import SignInLink from './SignInLink'
import { useMediaQuery } from './ShellContext'

// The desktop top bar, for a renter and for a signed-out visitor (a poster
// and an admin keep the sidebar). Left to right: the logo; Rent and Buy as
// the main links, then Neighborhoods; in the middle one bar that asks Cuna
// a question; on the right a renter's Saved, Inbox (with its one unread
// number) and Profile, or a visitor's Sign in and "Sign up".
//
// The middle is decided by headerBar() in src/lib/nav.js: the Ask Cuna bar
// (AskBar.jsx); with the chat off the quick search (an address or a
// neighborhood), so the header never shows a dead box; nothing on the front
// page, whose hero has its own Ask Cuna box, or on a full chat screen.
//
// A visitor also has "List a property" (the way to the agents' page): a
// quiet link before Sign in from 1000px, and in the menu under that.
// On a narrow desktop (under 1000px) Neighborhoods moves into that one menu
// too. Rent and Buy change only the kind of the search (linkState). It is the ONE logo
// header on a desktop: PublicHeader draws nothing while it shows. The lists
// live in src/lib/nav.js (topLinks, topActions, headerMenu, authLinks).
export default function TopBar() {
  const { user, profile } = useAuth()
  const chat = useChat()
  const navigate = useNavigate()
  const { pathname, search } = useLocation()
  const roomy = useMediaQuery('(min-width: 1000px)')
  const signedIn = Boolean(user && profile)
  const links = topLinks().filter(l => roomy || l.key !== 'neighborhoods')
  const actions = topActions({ signedIn, chat: CHAT_ENABLED, roomy })
  // Conversations with agents who are not on Cuna count too (0 unless outside messaging is on).
  const messages = useUnreadMessages(user?.id)
  const outside = useOutsideUnread(user?.id)
  // Unread updates are asked for only when the bar has an Inbox.
  const alerts = useAlertsCount(actions.some(i => i.count === 'inbox') ? user?.id : null)
  const counts = { inbox: inboxCount({ role: profile?.role, messages, outside, alerts }) }
  const lit = topActiveKey(links, pathname, search)
  const auth = authLinks(pathname, search)
  const middle = headerBar({ chat: CHAT_ENABLED, pathname, inlineChat: Boolean(chat?.inline) })
  const spot = quickSearchSpot({ bar: 'top' })
  // The bar already shows a signed-in person's own places, so the menu holds only what did not fit.
  // On a wide desktop everything is in the bar, "List a property" included.
  const menu = headerMenu({ signedIn, role: profile?.role, own: false, links: !roomy, listInBar: roomy })
    .map(item => ({ key: item.key, label: item.label, onSelect: () => navigate(item.path) }))

  return (
    <header className="tb">
      <Link to={homePath(profile?.role)} className="ck-logo" aria-label="Cuna, home">cuna</Link>
      <nav className="tb-links" aria-label="Main">
        {links.map(item => (
          <Link key={item.key} to={item.path} state={linkState(item)} replace={lit === item.key} className={item.key === 'neighborhoods' ? 'tb-link' : 'tb-link tb-link-main'} aria-current={lit === item.key ? 'page' : undefined}>{item.label}</Link>
        ))}
      </nav>
      <div className="tb-mid">
        {middle === 'ask' && <AskBar />}
        {middle === 'search' && spot && <QuickSearch variant={spot} />}
      </div>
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
            <Link key={item.key} to={item.path} className="tb-link" aria-current={current}>
              {item.label}
              {item.count && <Badge count={counts[item.count]} label="unread" />}
            </Link>
          )
        })}
        {!signedIn && (
          <>
            <SignInLink to={auth.login} />
            <Link className="btn-secondary ck-top-cta" to={auth.register}>Sign up</Link>
          </>
        )}
        {menu.length > 0 && <Menu label="Menu" icon={MenuIcon} items={menu} />}
      </nav>
    </header>
  )
}
