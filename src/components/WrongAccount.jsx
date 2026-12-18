import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { wrongAccount } from '../lib/nav'
import { useShell } from './shell'
import { EmptyState } from './ui'
import PublicPage from './public/PublicPage'

// Shown in place of a page made for the other kind of account (main.jsx),
// instead of a silent jump to the front page. The words and the way home
// are wrongAccount() in src/lib/nav.js. The renter's words say "sign out",
// so a Sign out button sits under them. On a quiet page (/register/pro,
// no app shell) the header shows the way home, not Sign in / Sign up.
export default function WrongAccount({ pageRole }) {
  const copy = wrongAccount(pageRole)
  const { signOut } = useAuth()
  const { chrome } = useShell()
  useEffect(() => { document.title = 'Not for this account | Cuna' }, [])
  const home = <Link to={copy.action.path} replace className="btn-text">{copy.action.label}</Link>
  return (
    <PublicPage title={copy.title} heading="hidden" back={false} headerRight={chrome ? undefined : home}>
      <EmptyState title={copy.title} text={copy.text}>
        <Link to={copy.action.path} replace className="btn-primary">{copy.action.label}</Link>
        {pageRole === 'poster' && <button type="button" className="btn-text" onClick={() => signOut()}>Sign out</button>}
      </EmptyState>
    </PublicPage>
  )
}
