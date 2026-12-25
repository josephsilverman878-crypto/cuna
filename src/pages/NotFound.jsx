import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { CHAT_ENABLED } from '../lib/ai'
import { ROUTES, homePath } from '../lib/nav'
import { EmptyState } from '../components/ui'
import PublicPage from '../components/public/PublicPage'

// A mistyped or outdated link. It used to drop the person on the front page
// with no word of why; now it says so and offers the ways on: the homes
// first (Browse is open to everyone), then Ask Cuna when the chat is on,
// then the person's own front page.
export default function NotFound() {
  const { user, profile } = useAuth()
  // Search engines are told not to keep this page. The tag goes when the
  // person moves on, so it never follows them to a real page.
  useEffect(() => {
    document.title = 'Page not found | Cuna'
    const tag = document.createElement('meta')
    tag.setAttribute('name', 'robots')
    tag.setAttribute('content', 'noindex')
    document.head.appendChild(tag)
    return () => tag.remove()
  }, [])
  const home = user ? homePath(profile?.role, CHAT_ENABLED) : '/'
  return (
    <PublicPage title="Page not found" heading="hidden" back={false}>
      <EmptyState title="We could not find that page" text="The link may be mistyped, or the page may have moved.">
        <Link to={ROUTES.browse} className="btn-primary">Browse Cunas</Link>
        {CHAT_ENABLED && <Link to={ROUTES.ask} className="btn-secondary">Ask Cuna</Link>}
        {/* A renter's home is Browse, the button above: no second one to the same place. */}
        {home !== ROUTES.browse && <Link to={home} className="btn-secondary">{user ? 'Go home' : 'Go to the front page'}</Link>}
      </EmptyState>
    </PublicPage>
  )
}
