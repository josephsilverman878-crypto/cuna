import { useState } from 'react'
import { usePageTitle } from '../components/shell/ShellContext'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { ChevronLeft, MailCheck } from 'lucide-react'
import AuthLayout, { FormAlert, focusFirstError, friendlyAuthError, readFormErrors } from '../components/AuthLayout'
import { Button, Field } from '../components/ui'

const backToSignIn = (
  <Link to="/login" className="au-link au-link-row"><ChevronLeft size={16} aria-hidden="true" /> Back to sign in</Link>
)

export default function ForgotPassword() {
  usePageTitle('Reset your password | Cuna')
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [sent, setSent] = useState(false)
  const [errors, setErrors] = useState({})
  const [problem, setProblem] = useState('')

  async function handleSubmit(e) {
    e.preventDefault()
    const found = readFormErrors(e.currentTarget)
    setErrors(found)
    setProblem('')
    if (Object.keys(found).length) { focusFirstError(e.currentTarget, found); return }
    setLoading(true)
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/reset-password`,
      })
      if (error) throw error
      setSent(true)
    } catch (err) {
      console.error('Password reset request failed:', err)
      setProblem(friendlyAuthError(err, 'We could not send the email. Please try again in a minute.'))
    } finally {
      setLoading(false)
    }
  }

  if (sent) {
    return (
      <AuthLayout icon={MailCheck} title="Check your email" footer={backToSignIn}>
        <p className="au-text" role="status">
          If there is a Cuna account for {email}, we sent a link to set a new password.
          The link works for one hour.
        </p>
        <p className="au-small">It can take a minute to arrive. Look in spam or promotions if you do not see it.</p>
        <div className="au-actions">
          <Button variant="secondary" block onClick={() => setSent(false)}>Use a different email</Button>
        </div>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout
      title="Reset your password"
      promise="Enter your email and we will send you a link to set a new one."
      footer={backToSignIn}
    >
      <form onSubmit={handleSubmit} className="au-form" noValidate>
        <FormAlert>{problem}</FormAlert>
        <Field
          label="Email" name="email" type="email" required autoComplete="email" placeholder="you@example.com"
          data-missing="Enter your email address."
          value={email} onChange={e => { setEmail(e.target.value); if (errors.email) setErrors({}) }} error={errors.email}
        />
        <Button type="submit" block loading={loading}>{loading ? 'Sending' : 'Send reset link'}</Button>
      </form>
    </AuthLayout>
  )
}
