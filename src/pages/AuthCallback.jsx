import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { safeNextPath } from '../lib/safeNext'
import { AlertCircle } from 'lucide-react'
import AuthLayout from '../components/AuthLayout'
import { Button } from '../components/ui'

// /auth/callback: where Google / Apple send the browser back. supabase-js
// exchanges the code in the URL for a session on load (PKCE); this page
// only waits for the session and then goes to ?next=. A new user has no
// profile yet, so main.jsx shows CompleteProfile (role + terms) first.
export default function AuthCallback() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { user, loading } = useAuth()
  const [waited, setWaited] = useState(false)
  const next = safeNextPath(params.get('next'))

  useEffect(() => {
    const t = setTimeout(() => setWaited(true), 8000)
    return () => clearTimeout(t)
  }, [])

  useEffect(() => {
    if (!loading && user) navigate(next, { replace: true })
  }, [loading, user, next])

  const failed = params.get('error') || params.get('error_description')

  if (failed || (waited && !user)) {
    return (
      <AuthLayout icon={AlertCircle} tone="alert" title="Sign-in did not finish">
        <p className="au-text">We did not get a sign-in back. Try again, or sign in with your email and password.</p>
        {failed && <p className="au-small">What we were told: {String(failed).slice(0, 200)}</p>}
        <div className="au-actions">
          <Button block onClick={() => navigate('/login', { replace: true })}>Back to sign in</Button>
        </div>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout title="Finishing sign-in" center>
      <div className="au-wait" role="status">
        <div className="spinner" aria-hidden="true" />
        <p className="au-small">This takes a few seconds.</p>
      </div>
    </AuthLayout>
  )
}
