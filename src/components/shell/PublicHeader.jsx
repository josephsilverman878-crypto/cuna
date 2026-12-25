import { Link } from 'react-router-dom'
import { ROUTES, quickSearchSpot } from '../../lib/nav'
import { useAuth } from '../../context/AuthContext'
import { useShell } from './ShellContext'
import QuickSearch from './QuickSearch'
import SignInLink from './SignInLink'

// The one header for a signed-out visitor on a phone: the logo, the search
// icon (the quick search as a sheet, whose first rows are the way to Browse
// and Neighborhoods), Sign in, Sign up free. The icon is drawn before the
// buttons, so a page that passes its own `children` has it too.
// (A signed-in person gets the app shell instead.) On a
// desktop the shell's top bar (TopBar.jsx) is the visitor's header, so this
// draws nothing there: never two logo headers. `next` is where to come
// back to after signing in or signing up; `children` replaces the buttons on
// the right. "Sign up free" is outlined, so the page under it keeps the one
// solid button on the screen. While the sign-in check runs on a desktop
// it holds the top bar's height instead, so the header does not jump when
// the top bar takes over.
export default function PublicHeader({ next, showListLink = true, children }) {
  const { top, desktop } = useShell()
  const { loading } = useAuth()
  if (top) return null
  if (desktop && loading) return <div className="tb-wait" aria-hidden="true" />
  const back = next ? `?next=${encodeURIComponent(next)}` : ''
  const login = ROUTES.login + back
  return (
    <header className="ck-top">
      <Link to="/" className="ck-logo" aria-label="Cuna, home">cuna</Link>
      <nav className="ck-top-nav" aria-label="Account">
        {quickSearchSpot({ bar: 'public' }) === 'sheet' && <QuickSearch variant="sheet" />}
        {children || (
          <>
            {showListLink && <Link className="btn-text ck-only-wide" to={ROUTES.forBrokers}>List a property</Link>}
            <SignInLink to={login} />
            <Link className="btn-secondary ck-top-cta" to={ROUTES.register + back}>Sign up free</Link>
          </>
        )}
      </nav>
    </header>
  )
}
