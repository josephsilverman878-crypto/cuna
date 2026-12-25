import { useEffect, useRef, useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { Search } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import toast from 'react-hot-toast'
import CheckEmail from '../CheckEmail'
import AuthLayout, { DoorLink, FormAlert, PasswordField, TermsCheck, focusFirstError, friendlyAuthError, readFormErrors } from '../AuthLayout'
import { Button, Field, Segmented } from '../ui'
import IsThisYouCard from './IsThisYouCard'
import { WORK_EMAIL_ON, previewLicense } from '../../lib/verify'
import { licenseKey } from '../../lib/verifyRules'
import { COPY } from '../../lib/verifyCopy'
import InviteNote from '../team/InviteNote'

const TERMS_MESSAGE = 'Tick the box to agree to the Terms of Service and Privacy Policy.'
const IDLE = { status: 'idle', snapshot: null, key: '' }

// /register/pro with agent verification on. Name, email, password, and for
// an agent one more field: the license number, read back from the State's
// public record as "Is this you?". Nothing on this signed-out screen says
// whether some Cuna account uses that license, and nothing here verifies anyone:
// that starts on /get-verified after the email is confirmed.
export default function RegisterProVerify() {
  const navigate = useNavigate()
  const { signUp } = useAuth()
  const [loading, setLoading] = useState(false)
  const [accepted, setAccepted] = useState(false)
  const [confirmEmail, setConfirmEmail] = useState('')
  const [form, setForm] = useState({ name: '', email: '', password: '', license_number: '' })
  const [kind, setKind] = useState('agent')
  const [errors, setErrors] = useState({})
  const [problem, setProblem] = useState('')
  const [preview, setPreview] = useState(IDLE)
  const [answered, setAnswered] = useState(false)
  const licenseRef = useRef(null)

  const owner = kind === 'owner'
  const key = owner ? '' : licenseKey(form.license_number)

  function update(field, value) {
    setForm(f => ({ ...f, [field]: value }))
    if (errors[field]) setErrors(e => ({ ...e, [field]: undefined }))
  }

  // Look the number up a moment after the person stops typing a whole one.
  useEffect(() => {
    setAnswered(false)
    if (!key) { setPreview(IDLE); return }
    let cancelled = false
    setPreview({ status: 'loading', snapshot: null, key })
    const t = setTimeout(() => {
      previewLicense(key).then(out => { if (!cancelled) setPreview({ ...out, key }) })
    }, 450)
    return () => { cancelled = true; clearTimeout(t) }
  }, [key])

  function notMe() {
    update('license_number', '')
    licenseRef.current?.focus()
  }

  async function handleSubmit(e) {
    e.preventDefault()
    const found = readFormErrors(e.currentTarget)
    if (!owner) {
      if (!form.license_number.trim()) found.license_number = COPY.signup.licenseMissing
      else if (!key) found.license_number = COPY.signup.licenseShape
      else if (preview.status === 'found' && !answered) found.license_number = COPY.signup.answerFirst
    }
    if (!accepted) found.accepted = TERMS_MESSAGE
    setErrors(found)
    setProblem('')
    if (Object.keys(found).length) { focusFirstError(e.currentTarget, found); return }
    setLoading(true)
    try {
      const data = await signUp({
        name: form.name, email: form.email, password: form.password,
        role: 'poster',
        license_number: owner ? null : key,
        license_type: owner ? 'owner' : null,
        accepted_terms_at: new Date().toISOString(),
        next: '/get-verified',
      })
      if (!data?.session) { setConfirmEmail(form.email); return }
      toast.success(COPY.signup.created)
      navigate('/get-verified')
    } catch (err) {
      setProblem(friendlyAuthError(err, 'Account not created. Try again.'))
    } finally {
      setLoading(false)
    }
  }

  if (confirmEmail) return <CheckEmail email={confirmEmail} note={COPY.signup.checkEmailNote} onWrongAddress={() => setConfirmEmail('')} />

  const note = COPY.preview[preview.status]

  return (
    <AuthLayout
      wide
      title={COPY.signup.title}
      promise={COPY.signup.promise}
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
          data-missing="Enter your name." hint={owner ? undefined : COPY.signup.nameHint}
          value={form.name} onChange={e => update('name', e.target.value)} error={errors.name}
        />
        <Field
          label="Email" name="email" type="email" required autoComplete="email" placeholder="you@yourbrokerage.com"
          data-missing="Enter your email address." hint={WORK_EMAIL_ON ? COPY.signup.emailHint : COPY.signup.emailHintPlain}
          value={form.email} onChange={e => update('email', e.target.value)} error={errors.email}
        />
        <PasswordField
          name="password" required minLength={8} autoComplete="new-password" hint="At least 8 characters."
          data-missing="Choose a password."
          value={form.password} onChange={e => update('password', e.target.value)} error={errors.password}
        />

        <div className="au-kind">
          <div className="au-group-label" aria-hidden="true">{COPY.signup.roleLabel}</div>
          <Segmented
            block label={COPY.signup.roleLabel} value={kind} onChange={setKind} className="au-kind-seg"
            options={[{ value: 'agent', label: COPY.signup.agent }, { value: 'owner', label: COPY.signup.owner }]}
          />
        </div>

        {owner ? (
          <p className="au-note">{COPY.signup.ownerLine}</p>
        ) : (
          <>
            <Field
              ref={licenseRef}
              label={COPY.signup.licenseLabel} name="license_number" placeholder="10401234567"
              inputMode="text" autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={20}
              hint={COPY.signup.licenseHint}
              value={form.license_number} onChange={e => update('license_number', e.target.value)} error={errors.license_number}
            />
            <div aria-live="polite">
              {preview.status === 'loading' && <p className="au-small" role="status">{COPY.card.loading}</p>}
              {preview.status === 'found' && (
                <IsThisYouCard
                  snapshot={preview.snapshot} typedName={form.name} answered={answered}
                  onYes={() => { setAnswered(true); setErrors(e => ({ ...e, license_number: undefined })) }} onNo={notMe}
                />
              )}
              {note && <p className="au-note">{note}</p>}
            </div>
          </>
        )}

        <TermsCheck
          checked={accepted} error={errors.accepted}
          onChange={v => { setAccepted(v); if (v) setErrors(e => ({ ...e, accepted: undefined })) }}
        />
        <Button type="submit" block loading={loading}>{loading ? 'Creating your account' : 'Create account'}</Button>
      </form>
    </AuthLayout>
  )
}
