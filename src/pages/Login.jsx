import { useState, useEffect } from 'react'
import { useNavigate, useSearchParams, Link } from 'react-router-dom'
import { Building2 } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { safeNextPath } from '../lib/safeNext'
import toast from 'react-hot-toast'
import OAuthButtons from '../components/OAuthButtons'
import { resendConfirmation } from '../components/CheckEmail'
import AuthLayout, { DoorLink, FormAlert, PasswordField, focusFirstError, friendlyAuthError, readFormErrors } from '../components/AuthLayout'
import { Button, Field } from '../components/ui'
import { usePageTitle } from '../components/shell/ShellContext'

export default function Login() {
  usePageTitle('Sign in | Cuna')
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { user, signIn } = useAuth()
  const [loading, setLoading] = useState(false)
  const [form, setForm] = useState({ email: '', password: '' })
  // True after a sign-in was refused because the email is not confirmed yet.
  const [unconfirmed, setUnconfirmed] = useState(false)
  const [errors, setErrors] = useState({})
  const [problem, setProblem] = useState('')
  const [resending, setResending] = useState(false)

  // Was unvalidated: any absolute URL in `next` would have been followed.
  const next = safeNextPath(searchParams.get('next'))
  // new=1: this person asked for a new account, so the sign-up page must not
  // send them back here (it does that for a browser that has had a sign-in).
  const registerHref = next === '/' ? '/register' : `/register?next=${encodeURIComponent(next)}&new=1`

  useEffect(() => {
    if (user) navigate(next, { replace: true })
  }, [user])

  function update(field, value) {
    setForm(f => ({ ...f, [field]: value }))
    if (errors[field]) setErrors(e => ({ ...e, [field]: undefined }))
  }

  async function handleSubmit(e) {
    e.preventDefault()
    const found = readFormErrors(e.currentTarget)
    setErrors(found)
    setProblem('')
    setUnconfirmed(false)
    if (Object.keys(found).length) { focusFirstError(e.currentTarget, found); return }
    setLoading(true)
    try {
      await signIn(form)
      navigate(next, { replace: true })
    } catch (err) {
      if (err?.code === 'email_not_confirmed' || /not confirmed/i.test(err?.message || '')) {
        setUnconfirmed(true)
      } else {
        setProblem(friendlyAuthError(err, 'Could not sign you in. Try again.'))
      }
    } finally {
      setLoading(false)
    }
  }

  async function sendAgain() {
    setResending(true)
    try { await resendConfirmation(form.email); toast.success('Sent again. Check your inbox.') }
    catch (err) { toast.error(friendlyAuthError(err, 'Email not sent. Try again in a minute.')) }
    finally { setResending(false) }
  }

  return (
    <AuthLayout
      title="Sign in"
      promise="Pick up where you left off."
      footer={(
        <>
          <span>New to Cuna? <Link to={registerHref} className="au-link">Sign up</Link></span>
          <DoorLink to="/register/pro" icon={Building2} title="Listing a property?" text="Create an agent or owner account" />
        </>
      )}
    >
      <form onSubmit={handleSubmit} className="au-form" noValidate>
        {unconfirmed ? (
          <div className="au-note" role="alert">
            Email not confirmed. Tap the link we sent to {form.email}.
            <div><Button variant="text" size="sm" loading={resending} onClick={sendAgain}>Send again</Button></div>
          </div>
        ) : <FormAlert>{problem}</FormAlert>}
        <Field
          label="Email" name="email" type="email" required autoComplete="email" placeholder="you@example.com"
          data-missing="Enter your email address."
          value={form.email} onChange={e => update('email', e.target.value)} error={errors.email}
        />
        <PasswordField
          name="password" required autoComplete="current-password" data-missing="Enter your password."
          value={form.password} onChange={e => update('password', e.target.value)} error={errors.password}
        />
        <Button type="submit" block loading={loading}>{loading ? 'Signing in' : 'Sign in'}</Button>
        <Link to="/forgot-password" className="au-link au-link-row">Forgot your password?</Link>
      </form>
      <OAuthButtons next={next} />
    </AuthLayout>
  )
}
