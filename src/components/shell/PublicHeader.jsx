import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Menu as MenuIcon } from 'lucide-react'
import { ROUTES, authLinks, quickSearchSpot, topLinks, topActiveKey, headerBar, headerMenu, linkState, publicAskRow } from '../../lib/nav'
import { CHAT_ENABLED } from '../../lib/ai'
import { useAuth } from '../../context/AuthContext'
import { useChat } from '../../context/ChatContext'
import Menu from '../ui/Menu'
import { useShell, useHeaderAsk, useMediaQuery } from './ShellContext'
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
// While the row is in view the floating Ask Cuna button stays away
// (useHeaderAsk; fabShows() in nav.js), and someone signed in inside the
// shell gets no row at all (publicAskRow): one Ask Cuna entry on a screen.
// With the chat off the search icon takes room in the logo row, so under
// 430px "Sign in" moves into the menu (above Sign up) and nothing wraps.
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
  const { top, desktop, chrome } = useShell()
  const narrow = useMediaQuery('(max-width: 429.98px)')
  const { user, loading } = useAuth()
  const chat = useChat()
  const navigate = useNavigate()
  const { pathname, search } = useLocation()
  const inlineChat = Boolean(chat?.inline)
  const middle = top ? null : headerBar({ chat: CHAT_ENABLED, pathname, inlineChat })
  const askRow = !top && !(desktop && loading) && publicAskRow({ chrome, chat: CHAT_ENABLED, pathname, inlineChat })
  useHeaderAsk(askRow)
  if (top) return null
  if (desktop && loading) return <div className="tb-wait" aria-hidden="true" />
  const back = next ? `?next=${encodeURIComponent(next)}` : ''
  const auth = next ? { login: ROUTES.login + back, register: ROUTES.register + back } : authLinks(pathname, search)
  // Rent and Buy stay in the bar; Neighborhoods is in the menu.
  const links = topLinks().filter(l => l.key !== 'neighborhoods')
  const lit = topActiveKey(links, pathname, search)
  const own = Boolean(children)
  const searchIcon = middle === 'search' && quickSearchSpot({ bar: 'public' }) === 'sheet'
  const signIn = !own && !user
  // No room for the words beside the search icon on a small phone.
  const signInInMenu = signIn && searchIcon && narrow
  const go = (path) => () => navigate(path)
  const items = [
    ...headerMenu({ signedIn: Boolean(user), own: false }).map(item => ({ key: item.key, label: item.label, onSelect: go(item.path) })),
    ...(own || user ? [] : [
      { separator: true, key: 'sep' },
      ...(signInInMenu ? [{ key: 'signin', label: 'Sign in', onSelect: go(auth.login) }] : []),
      { key: 'signup', label: 'Sign up', onSelect: go(auth.register) },
    ]),
  ]
  return (
    <header className="ck-top ck-top-two">
      <div className="ck-top-bar">
        <Link to="/" className="ck-logo" aria-label="Cuna, home">cuna</Link>
        <nav className="tb-links" aria-label="Main">
          {links.map(item => (
            <Link key={item.key} to={item.path} state={linkState(item)} replace={lit === item.key} className="tb-link tb-link-main" aria-current={lit === item.key ? 'page' : undefined}>{item.label}</Link>
          ))}
        </nav>
        <nav className="ck-top-nav" aria-label="Account">
          {searchIcon && <QuickSearch variant="sheet" />}
          {own ? <span className="ck-top-own">{children}</span> : signIn && !signInInMenu && <SignInLink to={auth.login} />}
          <Menu label="Menu" icon={MenuIcon} items={items} />
        </nav>
      </div>
      {askRow && (
        <div className="tb-row">
          <AskBar row />
        </div>
      )}
    </header>
  )
}
