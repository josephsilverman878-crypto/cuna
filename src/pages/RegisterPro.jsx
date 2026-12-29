import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { Search } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import toast from 'react-hot-toast'
import CheckEmail from '../components/CheckEmail'
import AuthLayout, { DoorLink, FormAlert, PasswordField, TermsCheck, focusFirstError, friendlyAuthError, readFormErrors } from '../components/AuthLayout'
import { Button, Field } from '../components/ui'
import RegisterProVerify from '../components/verify/RegisterProVerify'
import { VERIFY_ON } from '../lib/verify'
import InviteNote from '../components/team/InviteNote'
import { usePageTitle } from '../components/shell/ShellContext'

const TERMS_MESSAGE = 'Tick the box to agree to the Terms of Service and Privacy Policy.'

// With agent verification on (VERIFY_ON) the sign-up is the shorter form in
// RegisterProVerify. With it off, this is today's form, unchanged.
export default function RegisterPro() {
  usePageTitle('Agent or owner sign-up | Cuna')
  return VERIFY_ON ? <RegisterProVerify /> : <RegisterProClassic />
}

function RegisterProClassic() {
  const navigate = useNavigate()
  const { signUp } = useAuth()
  const [loading, setLoading] = useState(false)
  const [accepted, setAccepted] = useState(false)
  // Set when the account needs its email confirmed before it can sign in.
  const [confirmEmail, setConfirmEmail] = useState('')
  const [form, setForm] = useState({
    name: '', email: '', password: '',
    license_name: '', license_number: '', license_type: '', brokerage_name: '',
  })
  const [errors, setErrors] = useState({})
  const [problem, setProblem] = useState('')

  function update(field, value) {
    setForm(f => ({ ...f, [field]: value }))
    if (errors[field]) setErrors(e => ({ ...e, [field]: undefined }))
  }

  async function handleSubmit(e) {
    e.preventDefault()
    const found = readFormErrors(e.currentTarget)
    // Licensed name, license number and license type are required (spaces
    // alone do not count).
    if (!form.license_name.trim() && !found.license_name) found.license_name = 'Enter your name as it appears on your license.'
    if (!form.license_number.trim() && !found.license_number) found.license_number = 'Enter your license number.'
    if (!form.license_type && !found.license_type) found.license_type = 'Choose your license type.'
    if (!accepted) found.accepted = TERMS_MESSAGE
    setErrors(found)
    setProblem('')
    if (Object.keys(found).length) { focusFirstError(e.currentTarget, found); return }
    setLoading(true)
    try {
      const data = await signUp({
        name: form.name, email: form.email, password: form.password,
        role: 'poster',
        license_name: form.license_name.trim(),
        license_number: form.license_number.trim(),
        license_type: form.license_type,
        brokerage_name: form.brokerage_name.trim() || null,
        accepted_terms_at: new Date().toISOString(),
      })
      if (!data?.session) { setConfirmEmail(form.email); return }
      toast.success('Account created. We are reviewing your license details. You can post once verified.', { duration: 6000 })
      navigate('/')
    } catch (err) {
      setProblem(friendlyAuthError(err, 'Account not created. Try again.'))
    } finally {
      setLoading(false)
    }
  }

  if (confirmEmail) return <CheckEmail email={confirmEmail} onWrongAddress={() => setConfirmEmail('')} />

  return (
    <AuthLayout
      wide
      title="Post your Cunas"
      promise="An agent or owner account, to post Cunas."
      footer={(
        <>
          <span>Already have an account? <Link to="/login" className="au-link">Sign in</Link></span>
          <DoorLink to="/register" icon={Search} title="Looking for a Cuna instead?" text="Create a renter account" />
        </>
      )}
    >
      <form onSubmit={handleSubmit} className="au-form" noValidate>
        <FormAlert>{problem}</FormAlert>
        <InviteNote />
        <Field
          label="Full name" name="name" type="text" required autoComplete="name" placeholder="Your full name"
          data-missing="Enter your name."
          value={form.name} onChange={e => update('name', e.target.value)} error={errors.name}
        />
        <Field
          label="Work email" name="email" type="email" required autoComplete="email" placeholder="you@yourbrokerage.com"
          data-missing="Enter your work email address."
          value={form.email} onChange={e => update('email', e.target.value)} error={errors.email}
        />
        <PasswordField
          name="password" required minLength={8} autoComplete="new-password" hint="At least 8 characters."
          data-missing="Choose a password."
          value={form.password} onChange={e => update('password', e.target.value)} error={errors.password}
        />

        <div className="au-section">
          <h2 className="au-section-title">License details</h2>
          <p className="au-small">
            To post, you must be registered with the New York Department of State, Division of
            Licensing Services. You can post once we have reviewed these details. Cuna may ask
            for official documents.
          </p>
          <Field
            label="Full name as licensed" name="license_name" required placeholder="As it appears on your license"
            data-missing="Enter your name as it appears on your license."
            value={form.license_name} onChange={e => update('license_name', e.target.value)} error={errors.license_name}
          />
          <div className="au-row2">
            <Field
              label="License number" name="license_number" required placeholder="10401234567"
              data-missing="Enter your license number."
              value={form.license_number} onChange={e => update('license_number', e.target.value)} error={errors.license_number}
            />
            <Field
              label="License type" as="select" name="license_type" required data-missing="Choose your license type."
              value={form.license_type} onChange={e => update('license_type', e.target.value)} error={errors.license_type}
            >
              <option value="">Select one</option>
              <option value="salesperson">Salesperson</option>
              <option value="associate_broker">Associate broker</option>
              <option value="broker">Broker</option>
              <option value="owner">Owner (not licensed)</option>
            </Field>
          </div>
          <Field
            label="Brokerage" optional name="brokerage_name" placeholder="Your brokerage name"
            value={form.brokerage_name} onChange={e => update('brokerage_name', e.target.value)}
          />
        </div>

        <TermsCheck
          checked={accepted} error={errors.accepted}
          onChange={v => { setAccepted(v); if (v) setErrors(e => ({ ...e, accepted: undefined })) }}
        />
        <Button type="submit" block loading={loading}>{loading ? 'Creating your account' : 'Create account'}</Button>
      </form>
    </AuthLayout>
  )
}
