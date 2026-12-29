import { useEffect, useState } from 'react'
import { Navigate, useNavigate, useSearchParams, Link } from 'react-router-dom'
import { Building2 } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useChat } from '../context/ChatContext'
import { safeNextPath } from '../lib/safeNext'
import { browserStorage, doorFor, hasAccount, rememberReturn } from '../lib/keepPlace'
import toast from 'react-hot-toast'
import OAuthButtons from '../components/OAuthButtons'
import CheckEmail from '../components/CheckEmail'
import AuthLayout, { DoorLink, FormAlert, PasswordField, TermsCheck, focusFirstError, friendlyAuthError, readFormErrors } from '../components/AuthLayout'
import { Button, Field } from '../components/ui'
import { usePageTitle } from '../components/shell/ShellContext'

const TERMS_MESSAGE = 'Tick the box to agree to the Terms of Service and Privacy Policy.'

export default function Register() {
  usePageTitle('Sign up | Cuna')
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { signUp } = useAuth()
  const chat = useChat()
  // Same contract as Login: return the new account to where they started.
  const next = safeNextPath(searchParams.get('next'))
  const loginHref = next === '/' ? '/login' : `/login?next=${encodeURIComponent(next)}`
  // Someone who has signed in on this browser before and tapped something
  // that needs an account wants the sign-in page. Read once, so the flag
  // being set by this very sign-up does not move the page.
  const [door] = useState(() => doorFor({
    hasNext: next !== '/', known: hasAccount(browserStorage()), wantsNew: searchParams.get('new') === '1',
  }))
  const [loading, setLoading] = useState(false)
  const [accepted, setAccepted] = useState(false)
  // Set when the account needs its email confirmed before it can sign in.
  const [confirmEmail, setConfirmEmail] = useState('')
  const [form, setForm] = useState({ name: '', email: '', password: '' })
  const [errors, setErrors] = useState({})
  const [problem, setProblem] = useState('')

  // A new person is coming back to a page: no one-time tip pops up over
  // it on that visit (OnboardingHost reads this once).
  useEffect(() => { if (door === 'register' && next !== '/') rememberReturn(browserStorage(), next) }, [door, next])

  function update(field, value) {
    setForm(f => ({ ...f, [field]: value }))
    if (errors[field]) setErrors(e => ({ ...e, [field]: undefined }))
  }

  async function handleSubmit(e) {
    e.preventDefault()
    const found = readFormErrors(e.currentTarget)
    if (!accepted) found.accepted = TERMS_MESSAGE
    setErrors(found)
    setProblem('')
    if (Object.keys(found).length) { focusFirstError(e.currentTarget, found); return }
    setLoading(true)
    try {
      const data = await signUp({ ...form, role: 'renter', accepted_terms_at: new Date().toISOString(), next })
      // A confirmation link opens a new tab: keep the chat for this address
      // so it is there after the link (src/lib/chatCarry.js).
      if (!data?.session) { chat?.keepForSignUp?.(form.email); setConfirmEmail(form.email); return }
      toast.success("You're in.")
      navigate(next)
    } catch (err) {
      setProblem(friendlyAuthError(err, 'Account not created. Try again.'))
    } finally {
      setLoading(false)
    }
  }

  if (door === 'login') return <Navigate to={loginHref} replace />
  if (confirmEmail) return <CheckEmail email={confirmEmail} next={next} onWrongAddress={() => setConfirmEmail('')} />

  return (
    <AuthLayout
      wide
      title="Create your account"
      promise="It takes a minute."
      footer={(
        <>
          <span>Already have an account? <Link to={loginHref} className="au-link">Sign in</Link></span>
          <DoorLink to="/register/pro" icon={Building2} title="Listing a property?" text="Create an agent or owner account" />
        </>
      )}
    >
      <OAuthButtons next={next} first />
      <form onSubmit={handleSubmit} className="au-form" noValidate>
        <FormAlert>{problem}</FormAlert>
        <Field
          label="Full name" name="name" type="text" required autoComplete="name" placeholder="Your full name"
          data-missing="Enter your name."
          value={form.name} onChange={e => update('name', e.target.value)} error={errors.name}
        />
        <Field
          label="Email" name="email" type="email" required autoComplete="email" placeholder="you@example.com"
          data-missing="Enter your email address."
          value={form.email} onChange={e => update('email', e.target.value)} error={errors.email}
        />
        <PasswordField
          name="password" required minLength={8} autoComplete="new-password" hint="At least 8 characters."
          data-missing="Choose a password."
          value={form.password} onChange={e => update('password', e.target.value)} error={errors.password}
        />
        <TermsCheck
          checked={accepted} error={errors.accepted}
          onChange={v => { setAccepted(v); if (v) setErrors(e => ({ ...e, accepted: undefined })) }}
        />
        <Button type="submit" block loading={loading}>{loading ? 'Creating' : 'Create account'}</Button>
      </form>
    </AuthLayout>
  )
}
