import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertCircle, ArrowRight, Eye, EyeOff } from 'lucide-react'
import { Field, IconButton } from './ui'
import { IconBadge } from './EmptyState'
import '../styles/pages/account.css'

// The one calm, centered card every sign-in screen sits in: the logo, a
// title, a one-line promise, the form (children), and the alternate link
// under the card (footer).
//   <AuthLayout title="Welcome back" promise="Sign in to pick up where you left off."
//     footer={<>New to Cuna? <Link className="au-link" to="/register">Create an account</Link></>}>
//     <form>...</form>
//   </AuthLayout>
// icon + tone put a round icon above the title and center the card (the
// "check your email" kind of screen). logoLink={false} keeps the logo as
// plain words on a screen that has nowhere else to go yet.
export default function AuthLayout({ title, promise, icon, tone = 'warm', center = Boolean(icon), wide = false, logoLink = true, footer, children }) {
  return (
    <div className="au-page">
      <div className={'au-col' + (wide ? ' au-col-wide' : '')}>
        {logoLink
          ? <Link to="/" className="au-logo" aria-label="Cuna, home">cuna</Link>
          : <div className="au-logo" aria-label="Cuna">cuna</div>}
        <main className={'card au-card' + (center ? ' au-center' : '')}>
          <div className="au-head">
            {icon && <IconBadge icon={icon} tone={tone} size={56} />}
            <h1 className="au-title">{title}</h1>
            {promise && <p className="au-promise">{promise}</p>}
          </div>
          {children}
        </main>
        {footer && <div className="au-alt">{footer}</div>}
      </div>
    </div>
  )
}

// A problem with the whole form, in plain words, read out when it appears.
export function FormAlert({ children }) {
  if (!children) return null
  return (
    <div className="au-alert" role="alert">
      <AlertCircle size={16} aria-hidden="true" />
      <span>{children}</span>
    </div>
  )
}

// A password box with a labelled show / hide button.
export function PasswordField({ label = 'Password', hint, error, ...rest }) {
  const [shown, setShown] = useState(false)
  return (
    <Field label={label} hint={hint} error={error}>
      {(control) => (
        <div className="au-pass">
          <input className="field-input" type={shown ? 'text' : 'password'} {...rest} {...control} />
          <IconButton
            className="au-pass-btn" size="sm" icon={shown ? EyeOff : Eye}
            label={shown ? 'Hide password' : 'Show password'} aria-pressed={shown ? 'true' : 'false'}
            onClick={() => setShown(s => !s)}
          />
        </div>
      )}
    </Field>
  )
}

// "I am 18 or older and agree to the Terms and the Privacy Policy."
export function TermsCheck({ checked, onChange, error }) {
  return (
    <div className="au-check-wrap">
      <label className="au-check">
        <input
          type="checkbox" name="accepted" checked={checked} onChange={e => onChange(e.target.checked)}
          aria-invalid={error ? 'true' : undefined} aria-describedby={error ? 'terms-error' : undefined}
        />
        <span>
          I am 18 or older and agree to Cuna's{' '}
          <Link to="/terms" target="_blank" className="au-link">Terms of Service</Link>{' '}and{' '}
          <Link to="/privacy" target="_blank" className="au-link">Privacy Policy</Link>.
        </span>
      </label>
      {error && <div className="field-error" id="terms-error" role="alert"><AlertCircle size={14} aria-hidden="true" /><span>{error}</span></div>}
    </div>
  )
}

// The other door: a renter is pointed to the agent sign-up and back.
export function DoorLink({ to, icon: Icon, title, text }) {
  return (
    <Link to={to} className="au-door">
      {Icon && <span className="au-door-icon" aria-hidden="true"><Icon size={18} /></span>}
      <span className="au-door-text"><strong>{title}</strong>{text}</span>
      <ArrowRight size={18} aria-hidden="true" />
    </Link>
  )
}

const MISSING = 'Please fill this in.'

// Reads the browser's own checks (required, a real email address, the
// shortest allowed length) off a form's fields, so the rules stay exactly
// the ones written on the inputs, and returns them as plain sentences by
// field name: { email: 'That does not look like an email address.' }.
// The form is noValidate so these show under the fields, not in a bubble.
export function readFormErrors(form) {
  const errors = {}
  for (const el of form?.elements || []) {
    if (!el.name || !el.validity || el.validity.valid) continue
    const v = el.validity
    if (v.valueMissing) errors[el.name] = el.dataset.missing || MISSING
    else if (v.typeMismatch && el.type === 'email') errors[el.name] = 'That does not look like an email address.'
    else if (v.tooShort) errors[el.name] = `Use at least ${el.minLength} characters.`
    else errors[el.name] = el.validationMessage || MISSING
  }
  return errors
}

// Puts the keyboard on the first field with a problem.
export function focusFirstError(form, errors) {
  const first = [...(form?.elements || [])].find(el => el.name && errors[el.name])
  first?.focus()
}

// What went wrong, in plain words with a next step. Anything not recognised
// keeps the service's own sentence, or the fallback.
export function friendlyAuthError(err, fallback) {
  const text = String(err?.message || '')
  if (/failed to fetch|networkerror|load failed/i.test(text)) return 'We could not reach Cuna. Check your connection and try again in a minute.'
  if (/invalid login credentials/i.test(text)) return 'That email and password do not match. Try again, or reset your password.'
  if (/already registered|already been registered/i.test(text)) return 'There is already an account with that email. Sign in instead.'
  if (/rate limit|too many/i.test(text)) return 'Too many tries in a short time. Wait a minute, then try again.'
  if (/password should be at least/i.test(text)) return 'That password is too short. Use at least 8 characters.'
  return text || fallback
}
