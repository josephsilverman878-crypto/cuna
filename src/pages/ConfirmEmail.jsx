import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { CheckCircle2, Clock, MailCheck, MailQuestion } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { ConfirmFrame, useResend } from '../components/CheckEmail'
import AuthLayout, { FormAlert } from '../components/AuthLayout'
import { Bone, Button, Field } from '../components/ui'
import {
  NEXT_KEY, afterConfirmPath, confirmErrorKind, confirmView, looksLikeEmail, parseConfirmLink,
} from '../lib/confirmFlow'

// /auth/confirm: where the button in the confirmation email leads.
//
// Opening this page verifies nothing. It shows the address and one button;
// only pressing the button calls Supabase with the token hash, which
// confirms the address and signs the person in. So a mail system that opens
// links to scan them cannot use the link up, and the link works on any
// device or browser, not only the one used to sign up (the token hash needs
// nothing stored in the browser).
export default function ConfirmEmail() {
  const location = useLocation()
  const navigate = useNavigate()
  const { user, loading } = useAuth()
  const link = useMemo(() => parseConfirmLink(location.search), [location.search])
  const [phase, setPhase] = useState('idle')
  const [typed, setTyped] = useState('')
  const went = useRef(false)

  const address = link.email || (looksLikeEmail(typed) ? typed.trim() : '')
  const { busy, wait, notice, resend } = useResend(address)

  const destination = () => {
    let stored = ''
    try { stored = localStorage.getItem(NEXT_KEY) || '' } catch { /* private mode */ }
    return afterConfirmPath(link.next, stored)
  }
  const go = (delay = 0) => {
    if (went.current) return
    went.current = true
    const to = destination()
    try { localStorage.removeItem(NEXT_KEY) } catch { /* private mode */ }
    setTimeout(() => navigate(to, { replace: true }), delay)
  }

  const view = confirmView({ link, signedIn: !!user, authLoading: loading, phase })

  // Already signed in (confirmed earlier, or the button was just pressed in
  // another tab): straight on.
  useEffect(() => { if (view === 'go') go() }, [view])

  async function confirm() {
    if (phase === 'working') return
    setPhase('working')
    const { data, error } = await supabase.auth.verifyOtp({ token_hash: link.tokenHash, type: link.type })
    if (!error && data?.session) { setPhase('done'); go(1100); return }
    const kind = confirmErrorKind(error || { message: 'invalid' })
    setPhase(kind === 'expired' ? 'expired' : 'failed')
  }

  if (view === 'loading' || view === 'go') {
    return (
      <AuthLayout title="One moment" center wide>
        <div className="au-sk" role="status" aria-label="Loading">
          <Bone height={16} width="70%" />
          <Bone height={44} radius={12} />
        </div>
      </AuthLayout>
    )
  }

  if (view === 'done') {
    return (
      <ConfirmFrame icon={CheckCircle2} tone="good" title="You're in">
        <p role="status" className="au-text">Your email is confirmed. Taking you to Cuna now.</p>
      </ConfirmFrame>
    )
  }

  if (view === 'bad_link') {
    return (
      <ConfirmFrame icon={MailQuestion} tone="quiet" title="This link is not complete">
        <p className="au-text">Part of the link is missing. Open the email again and tap <strong>Confirm my email</strong>, or copy the whole link under the button.</p>
        <div className="au-actions">
          <Link to="/login" className="btn-primary btn-block">Go to sign in</Link>
        </div>
        <p className="au-small">Already confirmed? Signing in is all you need.</p>
      </ConfirmFrame>
    )
  }

  if (view === 'expired') {
    return (
      <ConfirmFrame icon={Clock} tone="quiet" title="This link has expired">
        <p className="au-text">A confirmation link works once and for a limited time. If you already confirmed, just sign in. Otherwise we can send a new one.</p>
        {link.email
          ? <p className="au-email">{link.email}</p>
          : (
            <Field
              className="au-left" label="Your email" id="confirm-email" type="email" autoComplete="email" placeholder="you@example.com"
              value={typed} onChange={e => setTyped(e.target.value)}
              hint="The address you signed up with."
            />
          )}
        <div className="au-actions">
          <Button block onClick={() => resend(address)} loading={busy} disabled={wait > 0 || !address}>
            {busy ? 'Sending' : wait > 0 ? `Send me a new link in ${wait}s` : 'Send me a new link'}
          </Button>
        </div>
        {notice && <p role="status" className="au-note">{notice}</p>}
        <p className="au-small">Already confirmed? <Link to="/login" className="au-link au-link-row">Sign in</Link></p>
      </ConfirmFrame>
    )
  }

  // 'ask', 'working' and 'failed' share one screen.
  return (
    <ConfirmFrame icon={MailCheck} title="Please confirm your email">
      {link.email
        ? <><p className="au-text">You are confirming</p><p className="au-email">{link.email}</p></>
        : <p className="au-text">One tap confirms the address you signed up with.</p>}
      <div className="au-actions">
        {view === 'failed' && <FormAlert>That did not go through. Check your connection and press the button again.</FormAlert>}
        <Button block onClick={confirm} loading={view === 'working'}>
          {view === 'working' ? 'Confirming' : 'Confirm email'}
        </Button>
      </div>
      <p className="au-small">This confirms your address and signs you in on this device. If you did not create a Cuna account, close this page.</p>
    </ConfirmFrame>
  )
}
