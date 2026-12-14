import { Link } from 'react-router-dom'
import { ROUTES } from '../../lib/nav'

// The one header for a signed-out visitor: the logo, Sign in, Get started.
// (A signed-in person gets the app shell instead.) `next` is where to come
// back to after signing in; `children` replaces the buttons on the right.
export default function PublicHeader({ next, showListLink = true, children }) {
  const login = next ? `${ROUTES.login}?next=${encodeURIComponent(next)}` : ROUTES.login
  return (
    <header className="ck-top">
      <Link to="/" className="ck-logo" aria-label="Cuna, home">cuna</Link>
      <nav className="ck-top-nav" aria-label="Account">
        {children || (
          <>
            {showListLink && <Link className="btn-text ck-only-wide" to={ROUTES.registerPro}>List a property</Link>}
            <Link className="btn-text" to={login}>Sign in</Link>
            <Link className="btn-primary ck-top-cta" to={ROUTES.register}>Get started</Link>
          </>
        )}
      </nav>
    </header>
  )
}
