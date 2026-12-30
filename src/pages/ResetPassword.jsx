import { useState, useEffect } from 'react'
import { usePageTitle } from '../components/shell/ShellContext'
import { useNavigate, Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import toast from 'react-hot-toast'
import { Hourglass } from 'lucide-react'
import AuthLayout, { FormAlert, PasswordField, focusFirstError, friendlyAuthError, readFormErrors } from '../components/AuthLayout'
import { Bone, Button } from '../components/ui'

export default function ResetPassword() {
  usePageTitle('Set a new password | Cuna')
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [loading, setLoading] = useState(false)
  const [ready, setReady] = useState(false)
  const [invalid, setInvalid] = useState(false)
  const [errors, setErrors] = useState({})
  const [problem, setProblem] = useState('')

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) setReady(true)
      else setInvalid(true)
    })
  }, [])

  async function handleSubmit(e) {
    e.preventDefault()
    const found = readFormErrors(e.currentTarget)
    if (!Object.keys(found).length) {
      if (password !== confirm) found.confirm = 'The two passwords do not match. Type the same one in both boxes.'
      else if (password.length < 8) found.password = 'Use at least 8 characters.'
    }
    setErrors(found)
    setProblem('')
    if (Object.keys(found).length) { focusFirstError(e.currentTarget, found); return }

    setLoading(true)
    try {
      const { error } = await supabase.auth.updateUser({ password })
      if (error) throw error
      toast.success('Password updated. You are signed in.')
      navigate('/')
    } catch (err) {
      console.error('Password update failed:', err)
      setProblem(friendlyAuthError(err, 'We could not update your password. Please try again.'))
    } finally {
      setLoading(false)
    }
  }

  if (invalid) {
    return (
      <AuthLayout icon={Hourglass} tone="quiet" title="This link has expired" logoLink={false}
        footer={<Link to="/login" className="au-link au-link-row">Back to sign in</Link>}>
        <p className="au-text">A reset link works once, for one hour. Ask for a new one and we will email it to you.</p>
        <div className="au-actions">
          <Link to="/forgot-password" className="btn-primary btn-block">Send me a new link</Link>
        </div>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout title="Set a new password" promise="Choose a new password for your Cuna account." logoLink={false}>
      {!ready ? (
        <div className="au-sk" role="status" aria-label="Loading">
          <Bone height={44} radius={12} />
          <Bone height={44} radius={12} />
          <Bone height={44} radius={12} />
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="au-form" noValidate>
          <FormAlert>{problem}</FormAlert>
          <PasswordField
            label="New password" name="password" required minLength={8} autoComplete="new-password" hint="At least 8 characters."
            data-missing="Choose a new password."
            value={password} onChange={e => { setPassword(e.target.value); if (errors.password) setErrors(x => ({ ...x, password: undefined })) }}
            error={errors.password}
          />
          <PasswordField
            label="New password, again" name="confirm" required minLength={8} autoComplete="new-password"
            data-missing="Type the new password once more."
            value={confirm} onChange={e => { setConfirm(e.target.value); if (errors.confirm) setErrors(x => ({ ...x, confirm: undefined })) }}
            error={errors.confirm}
          />
          <Button type="submit" block loading={loading}>{loading ? 'Updating' : 'Update password'}</Button>
        </form>
      )}
    </AuthLayout>
  )
}
