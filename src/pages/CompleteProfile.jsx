import { useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import toast from 'react-hot-toast'
import { AlertCircle, Building2, Search } from 'lucide-react'
import AuthLayout, { FormAlert, TermsCheck, focusFirstError, friendlyAuthError, readFormErrors } from '../components/AuthLayout'
import { Button, Field } from '../components/ui'
import { afterCompleteProfile } from '../lib/nav'

const ROLES = [
  { value: 'renter', label: 'Renter', sub: 'Looking for a home', icon: Search },
  { value: 'poster', label: 'Agent or owner', sub: 'Listing a property', icon: Building2 },
]

export default function CompleteProfile() {
  const { user, fetchProfile, signOut } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [loading, setLoading] = useState(false)
  const [accepted, setAccepted] = useState(false)
  const [form, setForm] = useState({ role: '', name: user?.user_metadata?.full_name || user?.user_metadata?.name || '' })
  const [errors, setErrors] = useState({})
  const [problem, setProblem] = useState('')
  const roleRefs = useRef([])

  function update(field, value) {
    setForm(f => ({ ...f, [field]: value }))
    if (errors[field]) setErrors(e => ({ ...e, [field]: undefined }))
  }

  // The two roles are one radio group: Tab reaches it once, arrows choose.
  function onRoleKey(e, i) {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    e.preventDefault()
    const to = (i + step + ROLES.length) % ROLES.length
    update('role', ROLES[to].value)
    roleRefs.current[to]?.focus()
  }

  async function handleSubmit(e) {
    e.preventDefault()
    const found = readFormErrors(e.currentTarget)
    if (!form.role) found.role = 'Choose one to continue.'
    if (!accepted) found.accepted = 'Please tick the box to agree to the Terms of Service and Privacy Policy.'
    setErrors(found)
    setProblem('')
    if (Object.keys(found).length) {
      if (found.role) roleRefs.current[0]?.focus()
      else focusFirstError(e.currentTarget, found)
      return
    }
    setLoading(true)
    try {
      // A plain INSERT, deliberately not an upsert.
      //
      // PostgREST compiles `.upsert()` into
      //   INSERT ... ON CONFLICT (id) DO UPDATE SET <every payload column>
      // and Postgres checks UPDATE privilege on every column in that SET list
      // when it plans the statement -- whether or not any row actually
      // conflicts. Stage 2c narrows the `authenticated` UPDATE grant on
      // profiles to exclude id, email, role and accepted_terms_at, so the
      // upsert form would fail with 42501 on EVERY submit once 2c lands, not
      // just on a conflict. A plain INSERT needs only INSERT privilege on the
      // columns it names, which 2c grants, so this works before and after.
      //
      // `role` stays in the payload. This page renders only when there is no
      // profile row (src/main.jsx:41), so this is an insert, the guard allows
      // role on insert, and these users have no signup metadata for
      // handle_new_user to have read -- which is exactly why they have no row.
      //
      // No `phone` key. Sign-up asks only for name, email and password; a
      // phone is optional and is added later in Profile. The key is left out
      // (not sent as an empty string) so the column stays NULL, which
      // 56-signup-no-phone.sql (applied 2026-12-13) allows.
      const { error } = await supabase.from('profiles').insert({
        id: user.id,
        name: form.name.trim(),
        email: user.email,
        role: form.role,
        accepted_terms_at: new Date().toISOString(),
      })
      // 23505 unique_violation means the row already exists, which is a
      // success for this page, not a failure: it means CompleteProfile was
      // shown to someone who DOES have a profile. That happens in the ~400ms
      // window after sign-in while fetchProfile is still in flight and
      // main.jsx:41 sees `user && !profile` (followup 10). Their row is
      // already correct -- load it and carry on rather than showing them an
      // error for a race they did not cause.
      const alreadyExisted = error?.code === '23505'
      if (error && !alreadyExisted) throw error

      // Only when WE created the profile row. If it already existed, so does
      // whatever renter_profiles row belongs with it -- handle_new_user
      // creates the pair together, and an earlier submit of this form would
      // have too. Re-running the upsert in that case would be a write on
      // behalf of someone whose setup is already finished, during a race they
      // did not cause. Nothing needs repairing, so nothing is written.
      if (!alreadyExisted && form.role === 'renter') {
        const { error: renterError } = await supabase
          .from('renter_profiles')
          .upsert({ id: user.id }, { onConflict: 'id' })
        if (renterError) console.error('Renter profile creation failed:', renterError)
      }

      await fetchProfile(user.id)
      toast.success('All set!')
      // This form is drawn in place of the page that was asked for
      // (main.jsx), so stay there when that page is for the role just picked:
      // it now opens. Otherwise "/" sends each kind of account to its own
      // home (afterCompleteProfile in src/lib/nav.js).
      if (afterCompleteProfile(location.pathname, form.role) === 'stay') {
        navigate(location.pathname + location.search + location.hash, { replace: true })
      } else {
        navigate('/', { replace: true })
      }
    } catch (err) {
      console.error('Profile completion failed:', err)
      // A database message is not plain words: only "no connection" is passed on.
      const offline = /failed to fetch|networkerror|load failed/i.test(String(err?.message || ''))
      setProblem(offline ? friendlyAuthError(err) : 'We could not save that. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  const roleTab = Math.max(0, ROLES.findIndex(r => r.value === form.role))

  return (
    <AuthLayout
      wide logoLink={false}
      title="One last step"
      promise={`Tell us who you are and you are in. Signed in as ${user?.email}.`}
      footer={<Button variant="text" size="sm" onClick={signOut}>Sign out</Button>}
    >
      <form onSubmit={handleSubmit} className="au-form" noValidate>
        <FormAlert>{problem}</FormAlert>
        <div>
          <div className="au-group-label" id="role-label">I am a</div>
          <div className="au-roles" role="radiogroup" aria-labelledby="role-label" aria-describedby={errors.role ? 'role-error' : undefined}>
            {ROLES.map((r, i) => (
              <button
                key={r.value} type="button" role="radio" className="au-role"
                ref={el => { roleRefs.current[i] = el }}
                aria-checked={form.role === r.value ? 'true' : 'false'}
                tabIndex={i === roleTab ? 0 : -1}
                onClick={() => update('role', r.value)}
                onKeyDown={e => onRoleKey(e, i)}
              >
                <r.icon size={20} aria-hidden="true" />
                <span className="au-role-name">{r.label}</span>
                <span className="au-role-sub">{r.sub}</span>
              </button>
            ))}
          </div>
          {errors.role && <div className="field-error" id="role-error" role="alert"><AlertCircle size={14} aria-hidden="true" /><span>{errors.role}</span></div>}
        </div>
        <p className="au-small">This cannot be changed later, so pick the one that fits.</p>
        <Field
          label="Full name" name="name" type="text" required autoComplete="name" placeholder="Your full name"
          data-missing="Enter your name."
          value={form.name} onChange={e => update('name', e.target.value)} error={errors.name}
        />
        <TermsCheck
          checked={accepted} error={errors.accepted}
          onChange={v => { setAccepted(v); if (v) setErrors(e => ({ ...e, accepted: undefined })) }}
        />
        <Button type="submit" block loading={loading}>{loading ? 'Saving' : 'Continue'}</Button>
      </form>
    </AuthLayout>
  )
}
