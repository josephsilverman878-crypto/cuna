import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import ChatShell from '../components/chat/ChatShell'
import { STARTERS } from '../lib/chat'

// Ask Cuna as a page: the home page for a visitor, and /new-to-ny (which
// opens with the neighborhood starters). A signed-in renter gets the same
// chat inside the feed.
const LINKS = [['/neighborhoods', 'Neighborhoods'], ['/market', 'Market'], ['/help', 'Help'], ['/terms', 'Terms'], ['/privacy', 'Privacy']]

export default function AskCuna({ mode = 'home' }) {
  const navigate = useNavigate()
  const { user, profile } = useAuth()
  const guide = mode === 'neighborhoods'
  const footer = (
    <div className="ck-foot-links">
      {LINKS.map(([to, label]) => <Link key={to} to={to}>{label}</Link>)}
      {guide && <Link to="/new-to-ny/classic">Take the quiz instead</Link>}
      <span>© 2026 Cuna</span>
    </div>
  )
  return (
    <div className="ck-page">
      <header className="ck-top">
        <Link to="/" className="ck-logo">cuna</Link>
        <div className="ck-top-nav">
          {user ? (
            <button className="btn-ghost" onClick={() => navigate(profile?.role === 'poster' ? '/dashboard' : '/feed')}>{profile?.role === 'poster' ? 'Dashboard' : 'Your feed'}</button>
          ) : (
            <>
              <button className="btn-ghost ck-only-wide" onClick={() => navigate('/register/pro')}>List a property</button>
              <button className="btn-ghost" onClick={() => navigate('/login')}>Sign in</button>
              <button className="btn-primary ck-top-cta" onClick={() => navigate('/register')}>Get started</button>
            </>
          )}
        </div>
      </header>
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
