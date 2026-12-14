import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import ChatShell from '../components/chat/ChatShell'
import PublicHeader from '../components/shell/PublicHeader'
import { useShell } from '../components/shell/ShellContext'
import { STARTERS } from '../lib/chat'
import { LEGAL_LINKS, ROUTES } from '../lib/nav'

// Ask Cuna as a page: /ask, and /new-to-ny (which opens with the
// neighborhood starters). A signed-in person sees it inside the app shell
// (the tab bar or the sidebar, no second header). A visitor gets the public
// header and the chat list column with the small links under it. Someone
// signed in whose profile is not finished yet gets one link to finish it.
export default function AskCuna({ mode = 'home' }) {
  const { chrome } = useShell()
  const { user, profile, loading } = useAuth()
  const location = useLocation()
  const guide = mode === 'neighborhoods'
  const footer = (
    <nav className="ck-foot-links" aria-label="About Cuna">
      {[...LEGAL_LINKS.slice(0, 2), { label: 'Help', path: ROUTES.help }, ...LEGAL_LINKS.slice(2)].map(l => <Link key={l.path} to={l.path}>{l.label}</Link>)}
      {guide && <Link to="/new-to-ny/classic">Take the quiz instead</Link>}
      <span>© 2026 Cuna</span>
    </nav>
  )
  return (
    <div className="ck-page">
      {!chrome && (
        <PublicHeader next={location.pathname}>
          {user ? (loading || profile ? <span /> : <Link className="btn-secondary btn-sm" to={ROUTES.profile}>Finish your profile</Link>) : null}
        </PublicHeader>
      )}
      <ChatShell
        starters={guide ? STARTERS.neighborhoods : undefined}
        greeting={guide ? 'New to New York?' : 'Find the space where you belong'}
        sub={guide
          ? 'Tell Cuna your budget, the size you need and where you have to get to. It suggests neighborhoods from public data, with the source of every figure.'
          : 'Tell Cuna what you are looking for. It suggests neighborhoods, finds homes on Cuna, and looks on the web when Cuna has no match.'}
        footer={footer}
      />
    </div>
  )
}
