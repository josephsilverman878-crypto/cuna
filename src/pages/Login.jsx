import { useState, useEffect } from 'react'
import { useNavigate, useSearchParams, Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { safeNextPath } from '../lib/safeNext'
import toast from 'react-hot-toast'
import OAuthButtons from '../components/OAuthButtons'
import { resendConfirmation } from '../components/CheckEmail'

export default function Login() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { user, signIn } = useAuth()
  const [loading, setLoading] = useState(false)
  const [form, setForm] = useState({ email: '', password: '' })
  // True after a sign-in was refused because the email is not confirmed yet.
  const [unconfirmed, setUnconfirmed] = useState(false)

  // Was unvalidated: any absolute URL in `next` would have been followed.
  const next = safeNextPath(searchParams.get('next'))
  const registerHref = next === '/' ? '/register' : `/register?next=${encodeURIComponent(next)}`

  useEffect(() => {
    if (user) navigate(next, { replace: true })
  }, [user])

  async function handleSubmit(e) {
    e.preventDefault()
    setLoading(true)
    try {
      await signIn(form)
      navigate(next, { replace: true })
    } catch (err) {
      if (err?.code === 'email_not_confirmed' || /not confirmed/i.test(err?.message || '')) {
        setUnconfirmed(true)
        toast.error('Confirm your email first. Tap the link we sent you.')
      } else {
        toast.error(err.message || 'Sign in failed')
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <div style={{
      minHeight: '100dvh', display: 'flex', alignItems: 'center',
      justifyContent: 'center', padding: '24px',
      background: 'linear-gradient(160deg, #F5F0E8 0%, #EDE6D6 100%)',
    }}>
      <div style={{ width: '100%', maxWidth: '420px' }}>
        <div style={{ textAlign: 'center', marginBottom: '40px' }}>
          <Link to="/" style={{ fontFamily: 'var(--font-display)', fontSize: '36px', fontWeight: 600, color: 'var(--terracotta)' }}>
            cuna
          </Link>
          <p style={{ marginTop: '8px', color: 'var(--warm-gray)', fontSize: '15px' }}>Welcome back</p>
        </div>

        <div className="card" style={{ padding: '36px' }}>
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div>
              <label className="label">Email</label>
              <input
                type="email" required placeholder="you@example.com"
                value={form.email}
                onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
              />
            </div>
            <div>
              <label className="label">Password</label>
              <input
                type="password" required placeholder="••••••••"
                value={form.password}
                onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
              />
            </div>
            <button
              type="submit" className="btn-primary w-full"
              style={{ marginTop: '8px', opacity: loading ? 0.7 : 1 }}
              disabled={loading}
            >
              {loading ? 'Signing in...' : 'Sign in'}
            </button>

            <div style={{ textAlign: 'center', marginTop: '4px' }}>
              <Link to="/forgot-password" style={{ color: 'var(--warm-gray)', fontSize: '13px' }}>
                Forgot your password?
              </Link>
            </div>
          </form>
          {unconfirmed && (
            <div style={{ marginTop: '16px', padding: '14px', borderRadius: '12px', background: 'var(--sand, #F5F0E8)', fontSize: '14px', lineHeight: 1.5 }}>
              Your email address is not confirmed yet. Tap the link in the email we sent to {form.email}.
              <button
                type="button" className="btn-ghost" style={{ display: 'block', marginTop: '8px', padding: 0, color: 'var(--terracotta)', fontWeight: 500 }}
                onClick={async () => {
                  try { await resendConfirmation(form.email); toast.success('Sent again. Check your inbox.') }
                  catch (err) { toast.error(err.message || 'Could not send the email. Try again in a minute.') }
                }}
              >
                Send the link again
              </button>
            </div>
          )}
          <OAuthButtons next={next} />
        </div>

        <p style={{ textAlign: 'center', marginTop: '24px', color: 'var(--warm-gray)', fontSize: '14px' }}>
          Don't have an account?{' '}
          <Link to={registerHref} style={{ color: 'var(--terracotta)', fontWeight: 500 }}>Sign up</Link>
        </p>
      </div>
    </div>
  )
}
