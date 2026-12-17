import { Link } from 'react-router-dom'
import { ROUTES } from '../../lib/nav'

// The one header for a signed-out visitor: the logo, Sign in, Sign up free.
// (A signed-in person gets the app shell instead.) `next` is where to come
// back to after signing in or signing up; `children` replaces the buttons on
// the right. "Sign up free" is outlined, so the page under it keeps the one
// solid button on the screen.
export default function PublicHeader({ next, showListLink = true, children }) {
  const back = next ? `?next=${encodeURIComponent(next)}` : ''
  const login = ROUTES.login + back
  return (
    <header className="ck-top">
      <Link to="/" className="ck-logo" aria-label="Cuna, home">cuna</Link>
      <nav className="ck-top-nav" aria-label="Account">
        {children || (
          <>
            {showListLink && <Link className="btn-text ck-only-wide" to={ROUTES.registerPro}>List a property</Link>}
            <Link className="btn-text" to={login}>Sign in</Link>
            <Link className="btn-secondary ck-top-cta" to={ROUTES.register + back}>Sign up free</Link>
          </>
        )}
      </nav>
    </header>
  )
}
