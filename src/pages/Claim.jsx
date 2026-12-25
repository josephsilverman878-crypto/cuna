import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { CLAIM_ON, POST_NOTE, checkClaim, claimStorage, homeLine, rememberClaim } from '../lib/claim'
import { AGENT_PITCH } from '../lib/landingContent'
import { ROUTES } from '../lib/nav'
import { Card, EmptyState } from '../components/ui'
import PublicPage from '../components/public/PublicPage'
import NotFound from './NotFound'

// /claim#t=<token>: where "Add your photos to this listing on Cuna" in a
// lead email lands (api/_claim.js). An agent who is not on Cuna sees which
// home the lead was about, as far as Cuna holds it (bedrooms, area, rent or
// sale: never the other site's words or photos), and one button to the
// ordinary agent sign-up. Nothing is created here and nothing goes live
// from here: sign-up, verification and the post form are the usual ones.
//
// The token is read once, checked with the server and kept in this browser
// (src/lib/claim.js), then taken out of the address bar. With
// VITE_OUTSIDE_CLAIM_ENABLED off this address is "Page not found".
export default function Claim() {
  if (!CLAIM_ON) return <NotFound />
  return <ClaimPage />
}

function ClaimPage() {
  const { user, profile } = useAuth()
  const [state, setState] = useState({ step: 'checking' })
  const asked = useRef(false)

  useEffect(() => {
    document.title = 'Add your photos | Cuna'
    if (asked.current) return
    asked.current = true
    // The token is in the fragment (#t=...), which is never sent to a server.
    const token = new URLSearchParams(window.location.hash.replace(/^#/, '')).get('t') || ''
    // It does not stay in the address bar or the history.
    try { window.history.replaceState(window.history.state, '', ROUTES.claim) } catch { /* the address stays; nothing else changes */ }
    checkClaim(token).then(out => {
      if (!out.ok) { setState({ step: 'no', message: out.message }); return }
      rememberClaim(claimStorage(), { token, home: out.home })
      setState({ step: 'ok', home: out.home })
    })
  }, [])

  if (state.step === 'checking') {
    return (
      <PublicPage title="Add your photos" heading="hidden" back={false} width="prose">
        <div className="center" role="status" aria-label="Checking the link"><span className="spinner" aria-hidden="true" /></div>
      </PublicPage>
    )
  }

  if (state.step === 'no') {
    return (
      <PublicPage title="Add your photos" heading="hidden" back={false} width="prose">
        <EmptyState title="This link cannot be used" text={state.message}>
          <Link to={ROUTES.forBrokers} className="btn-primary">Post a listing on Cuna</Link>
        </EmptyState>
      </PublicPage>
    )
  }

  const renter = Boolean(user) && profile?.role === 'renter'
  const poster = Boolean(user) && profile?.role === 'poster'
  return (
    <PublicPage title="Add your photos to this listing on Cuna" subtitle={`${AGENT_PITCH.headline} ${AGENT_PITCH.text}`} back={false} width="prose">
      <Card className="pp-card">
        <p className="pp-muted">The lead was about</p>
        <p className="pp-lede"><strong>{homeLine(state.home)}</strong></p>
        <p className="pp-muted">That is all Cuna holds about this home. You decide what the listing says.</p>
      </Card>
      <Card className="pp-card">
        <ol className="pp-steps">
          <li>Create your agent account with the email address this lead came to.</li>
          <li>Cuna checks your license. Nothing goes live before that.</li>
          <li>{POST_NOTE}</li>
        </ol>
        {renter ? (
          <p className="pp-muted">You are signed in with a renter account. Sign out, then open this link again to create an agent account.</p>
        ) : poster ? (
          <div><Link to={ROUTES.post} className="btn-primary">Add your listing</Link></div>
        ) : (
          <div><Link to={ROUTES.registerPro} className="btn-primary">Create your agent account</Link></div>
        )}
        {!user && <p className="pp-muted">Already have an agent account? <Link to={ROUTES.login + '?next=' + encodeURIComponent(ROUTES.post)} className="pp-link">Sign in</Link></p>}
      </Card>
    </PublicPage>
  )
}
