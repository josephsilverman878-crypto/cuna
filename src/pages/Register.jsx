import { useState } from 'react'
import { useNavigate, useSearchParams, Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { safeNextPath } from '../lib/safeNext'
import toast from 'react-hot-toast'
import OAuthButtons from '../components/OAuthButtons'
import CheckEmail from '../components/CheckEmail'

export default function Register() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { signUp } = useAuth()
  // Same contract as Login: return the new account to where they started.
  const next = safeNextPath(searchParams.get('next'))
  const [loading, setLoading] = useState(false)
  const [accepted, setAccepted] = useState(false)
  // Set when the account needs its email confirmed before it can sign in.
  const [confirmEmail, setConfirmEmail] = useState('')
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '' })

  function update(field, value) {
    setForm(f => ({ ...f, [field]: value }))
  }

  async function handleSubmit(e) {
    e.preventDefault()
    if (!accepted) { toast.error('Please accept the Terms of Service and Privacy Policy'); return }
    setLoading(true)
    try {
      const data = await signUp({ ...form, role: 'renter', accepted_terms_at: new Date().toISOString(), next })
      if (!data?.session) { setConfirmEmail(form.email); return }
      toast.success('Welcome to Cuna!')
      navigate(next)
    } catch (err) {
      toast.error(err.message || 'Sign up failed')
    } finally {
      setLoading(false)
    }
  }

  if (confirmEmail) return <CheckEmail email={confirmEmail} onWrongAddress={() => setConfirmEmail('')} />

  return (
    <div style={{
      minHeight: '100dvh', display: 'flex', alignItems: 'center',
      justifyContent: 'center', padding: '24px',
      background: 'linear-gradient(160deg, #F5F0E8 0%, #EDE6D6 100%)',
    }}>
      <div style={{ width: '100%', maxWidth: '460px' }}>
        <div style={{ textAlign: 'center', marginBottom: '40px' }}>
          <Link to="/" style={{ fontFamily: 'var(--font-display)', fontSize: '36px', fontWeight: 600, color: 'var(--terracotta)' }}>
            cuna
          </Link>
          <p style={{ marginTop: '8px', color: 'var(--warm-gray)', fontSize: '15px' }}>
            Create your account and find your perfect place
          </p>
        </div>

        <div className="card" style={{ padding: '36px' }}>
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div>
              <label className="label">Full name *</label>
              <input type="text" required placeholder="Your full name"
                value={form.name} onChange={e => update('name', e.target.value)} />
            </div>
            <div>
              <label className="label">Email *</label>
              <input type="email" required placeholder="you@example.com"
                value={form.email} onChange={e => update('email', e.target.value)} />
            </div>
            <div>
              <label className="label">Cell phone *</label>
              <input type="tel" required placeholder="(555) 000-0000"
                value={form.phone} onChange={e => update('phone', e.target.value)} />
            </div>
            <div>
              <label className="label">Password *</label>
              <input type="password" required placeholder="At least 8 characters" minLength={8}
                value={form.password} onChange={e => update('password', e.target.value)} />
            </div>

            <label style={{
              display: 'flex', alignItems: 'flex-start', gap: '10px',
              marginTop: '8px', cursor: 'pointer',
            }}>
              <input
                type="checkbox"
                checked={accepted}
                onChange={e => setAccepted(e.target.checked)}
                style={{ marginTop: '3px', width: '16px', height: '16px', flexShrink: 0, cursor: 'pointer' }}
              />
              <span style={{ fontSize: '13px', color: 'var(--warm-gray)', lineHeight: 1.5 }}>
                I am 18 or older and agree to Cuna's{' '}
                <Link to="/terms" target="_blank" style={{ color: 'var(--terracotta)', fontWeight: 500 }}>
                  Terms of Service
                </Link>{' '}
                and{' '}
                <Link to="/privacy" target="_blank" style={{ color: 'var(--terracotta)', fontWeight: 500 }}>
                  Privacy Policy
                </Link>.
              </span>
            </label>

            <button
              type="submit" className="btn-primary w-full"
              style={{ marginTop: '8px', opacity: loading ? 0.7 : 1 }}
              disabled={loading || !accepted}
            >
              {loading ? 'Creating account...' : 'Create account'}
            </button>
          </form>
          <OAuthButtons next={next} />

          <div style={{ textAlign: 'center', marginTop: '20px', paddingTop: '20px', borderTop: '1px solid var(--sand-dark)' }}>
            <Link to="/register/pro" style={{ color: 'var(--terracotta)', fontSize: '14px', fontWeight: 600 }}>
              I'm a real estate professional →
            </Link>
          </div>
        </div>

        <p style={{ textAlign: 'center', marginTop: '24px', color: 'var(--warm-gray)', fontSize: '14px' }}>
          Already have an account?{' '}
          <Link to="/login" style={{ color: 'var(--terracotta)', fontWeight: 500 }}>Sign in</Link>
        </p>
      </div>
    </div>
  )
}
