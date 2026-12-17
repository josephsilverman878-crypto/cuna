import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { CHAT_ENABLED } from '../lib/ai'
import { ROUTES, homePath } from '../lib/nav'
import { EmptyState } from '../components/ui'
import PublicPage from '../components/public/PublicPage'

// A mistyped or outdated link. It used to drop the person on the front page
// with no word of why; now it says so and offers the two ways on.
export default function NotFound() {
  const { user, profile } = useAuth()
  useEffect(() => { document.title = 'Page not found | Cuna' }, [])
  const home = user ? homePath(profile?.role, CHAT_ENABLED) : '/'
  return (
    <PublicPage title="Page not found" heading="hidden" back={false}>
      <EmptyState title="We could not find that page" text="The link may be mistyped, or the page may have moved.">
        {CHAT_ENABLED && <Link to={ROUTES.ask} className="btn-primary">Ask Cuna</Link>}
        <Link to={home} className={CHAT_ENABLED ? 'btn-secondary' : 'btn-primary'}>{user ? 'Go home' : 'Go to the front page'}</Link>
      </EmptyState>
    </PublicPage>
  )
}
