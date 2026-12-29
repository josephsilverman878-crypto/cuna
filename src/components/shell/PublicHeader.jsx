import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Menu as MenuIcon } from 'lucide-react'
import { ROUTES, authLinks, quickSearchSpot, topLinks, topActiveKey, headerBar, headerMenu } from '../../lib/nav'
import { CHAT_ENABLED } from '../../lib/ai'
import { useAuth } from '../../context/AuthContext'
import { useChat } from '../../context/ChatContext'
import Menu from '../ui/Menu'
import { useShell } from './ShellContext'
import AskBar from './AskBar'
import QuickSearch from './QuickSearch'
import SignInLink from './SignInLink'

// The one header for a signed-out visitor on a phone. The logo with Rent and
// Buy beside it, Sign in (one press, and it comes back to this page), and
// one menu that holds the rest: Neighborhoods, "List a property" (the way to
// the agents' page) and Sign up. Right under them the Ask Cuna bar is its
// own row, always open, never behind a button.
// What that row is comes from headerBar() in src/lib/nav.js: with the chat
// off there is no row and the bar has the quick search's icon instead (the
// same address or neighborhood search, in a sheet); on the front page and on
// a full chat screen there is no row either, since the page has its own box.
//
// (A signed-in person gets the app shell instead.) On a desktop the shell's
// top bar (TopBar.jsx) is the visitor's header, so this draws nothing there:
// never two logo headers. `next` is where to come back to after signing in
// or signing up; without it that is the page being shown (authLinks()).
// `children` is a page's own link for someone who is signed in (a page
// outside the shell, "Finish your profile"): it is drawn in the bar in place
// of Sign in, and the menu then leaves out Sign up. While the sign-in check runs on
// a desktop it holds the top bar's height instead, so the header does not
// jump when the top bar takes over.
export default function PublicHeader({ next, children }) {
  const { top, desktop } = useShell()
  const { user, loading } = useAuth()
  const chat = useChat()
  const navigate = useNavigate()
  const { pathname, search } = useLocation()
  if (top) return null
  if (desktop && loading) return <div className="tb-wait" aria-hidden="true" />
  const back = next ? `?next=${encodeURIComponent(next)}` : ''
  const auth = next ? { login: ROUTES.login + back, register: ROUTES.register + back } : authLinks(pathname, search)
  // Rent and Buy stay in the bar; Neighborhoods is in the menu.
  const links = topLinks().filter(l => l.key !== 'neighborhoods')
  const lit = topActiveKey(links, pathname, search)
  const middle = headerBar({ chat: CHAT_ENABLED, pathname, inlineChat: Boolean(chat?.inline) })
  const own = Boolean(children)
  const go = (path) => () => navigate(path)
  const items = [
    ...headerMenu({ signedIn: Boolean(user), own: false }).map(item => ({ key: item.key, label: item.label, onSelect: go(item.path) })),
    ...(own || user ? [] : [
      { separator: true, key: 'sep' },
      { key: 'signup', label: 'Sign up', onSelect: go(auth.register) },
    ]),
  ]
  return (
    <header className="ck-top ck-top-two">
      <div className="ck-top-bar">
        <Link to="/" className="ck-logo" aria-label="Cuna, home">cuna</Link>
        <nav className="tb-links" aria-label="Main">
          {links.map(item => (
            <Link key={item.key} to={item.path} className="tb-link tb-link-main" aria-current={lit === item.key ? 'page' : undefined}>{item.label}</Link>
          ))}
        </nav>
        <nav className="ck-top-nav" aria-label="Account">
          {middle === 'search' && quickSearchSpot({ bar: 'public' }) === 'sheet' && <QuickSearch variant="sheet" />}
          {own ? <span className="ck-top-own">{children}</span> : !user && <SignInLink to={auth.login} />}
          <Menu label="Menu" icon={MenuIcon} items={items} />
        </nav>
      </div>
      {middle === 'ask' && (
        <div className="tb-row">
          <AskBar row />
        </div>
      )}
    </header>
  )
}
