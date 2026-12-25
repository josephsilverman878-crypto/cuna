import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { MailCheck } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { RESEND_KEY, resendOutcome, resendWaitSeconds } from '../lib/confirmFlow'
import AuthLayout from './AuthLayout'
import { Button } from './ui'

// Asks Supabase for a new confirmation email. Throws only when the request
// could not be made; see resendOutcome() for why nothing else is reported.
export async function resendConfirmation(email) {
  const { error } = await supabase.auth.resend({ type: 'signup', email })
  if (error) throw error
}

const lastSent = () => { try { return Number(sessionStorage.getItem(RESEND_KEY)) || 0 } catch { return 0 } }
const markSent = () => { try { sessionStorage.setItem(RESEND_KEY, String(Date.now())) } catch { /* private mode */ } }

// The "send again" button with its one-minute wait, shared by the "Check
// your email" screen and /auth/confirm. `notice` is what the person is told.
export function useResend(email) {
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [wait, setWait] = useState(() => resendWaitSeconds(lastSent(), Date.now()))

  useEffect(() => {
    if (wait <= 0) return
    const t = setInterval(() => setWait(resendWaitSeconds(lastSent(), Date.now())), 1000)
    return () => clearInterval(t)
  }, [wait > 0])

  async function resend(address = email) {
    if (busy || wait > 0 || !address) return
    setBusy(true)
    let error = null
    try { await resendConfirmation(address) } catch (err) { error = err }
    const out = resendOutcome(error)
    if (out.sent) { markSent(); setWait(resendWaitSeconds(Date.now(), Date.now())) }
    setNotice(out.message)
    setBusy(false)
  }

  return { busy, wait, notice, resend }
}

// The frame every confirmation screen sits in: the shared sign-in card
// (src/components/AuthLayout.jsx), centered, with a round icon on top.
export function ConfirmFrame({ icon, tone, title, children }) {
  return <AuthLayout icon={icon} tone={tone} title={title} wide>{children}</AuthLayout>
}

// Shown after sign-up when Supabase's "Confirm email" is on: the account
// exists but there is no session until the person presses "Confirm email"
// on /auth/confirm, which the email's button opens. With "Confirm email"
// off, signUp returns a session and this never renders.
// `note` is one optional extra line (agent sign-up says what comes next).
export default function CheckEmail({ email, next = '/', onWrongAddress, note }) {
  const loginHref = next && next !== '/' ? `/login?next=${encodeURIComponent(next)}` : '/login'
  const { busy, wait, notice, resend } = useResend(email)

  return (
    <ConfirmFrame icon={MailCheck} title="Check your email">
      <p className="au-text">We sent a link to</p>
      <p className="au-email">{email}</p>
      <p className="au-text">Open it and tap <strong>Confirm my email</strong>. Any device works.</p>
      {note && <p className="au-text">{note}</p>}
      {next && next !== '/' && <p className="au-text">Open the link in this browser to pick up where you left off.</p>}
      <p className="au-small">It can take a minute. Check spam or promotions.</p>

      <div className="au-actions">
        <Button variant="secondary" block onClick={() => resend()} loading={busy} disabled={wait > 0}>
          {busy ? 'Sending' : wait > 0 ? `Resend in ${wait}s` : 'Resend'}
        </Button>
      </div>
      {notice && <p role="status" className="au-note">{notice}</p>}

      <div className="au-actions au-small">
        <span>
          Wrong address?{' '}
          {onWrongAddress
            ? <button type="button" className="au-link au-link-row" onClick={onWrongAddress}>Go back and change it</button>
            : <Link to="/register" className="au-link au-link-row">Go back and change it</Link>}
        </span>
        <span>
          No email after a few minutes? You may already have an account.{' '}
          <Link to={loginHref} className="au-link au-link-row">Sign in</Link> or{' '}
          <Link to="/forgot-password" className="au-link au-link-row">reset your password</Link>
        </span>
      </div>
    </ConfirmFrame>
  )
}
