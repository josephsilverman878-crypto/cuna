import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { CheckCircle2, Clock, MailCheck, MailQuestion } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { ConfirmFrame, confirmStyles as s, useResend } from '../components/CheckEmail'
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
    return <div className="center" style={{ height: '100dvh' }}><div className="spinner" /></div>
  }

  if (view === 'done') {
    return (
      <ConfirmFrame>
        <div style={s.badge} aria-hidden="true"><CheckCircle2 size={28} /></div>
        <h1 style={s.heading}>You're in</h1>
        <p role="status" style={s.body}>Your email is confirmed. Taking you to Cuna…</p>
      </ConfirmFrame>
    )
  }

  if (view === 'bad_link') {
    return (
      <ConfirmFrame>
        <div style={s.badge} aria-hidden="true"><MailQuestion size={26} /></div>
        <h1 style={s.heading}>This link isn't complete</h1>
        <p style={s.body}>Part of the link is missing. Open the email again and tap <strong style={{ color: 'var(--charcoal, #2C2420)' }}>Confirm my email</strong>, or copy the whole link under the button.</p>
        <Link to="/login" className="btn-primary" style={{ display: 'block', marginTop: '22px', textAlign: 'center' }}>Go to sign in</Link>
        <p style={s.small}>Already confirmed? Signing in is all you need.</p>
      </ConfirmFrame>
    )
  }

  if (view === 'expired') {
    return (
      <ConfirmFrame>
        <div style={s.badge} aria-hidden="true"><Clock size={26} /></div>
        <h1 style={s.heading}>This link has expired</h1>
        <p style={s.body}>A confirmation link works once and for a limited time. If you already confirmed, just sign in. Otherwise we can send a new one.</p>
        {link.email
          ? <p style={s.email}>{link.email}</p>
          : (
            <div style={{ marginTop: '16px', textAlign: 'left' }}>
              <label className="label" htmlFor="confirm-email">Your email</label>
              <input id="confirm-email" type="email" autoComplete="email" placeholder="you@example.com" value={typed} onChange={e => setTyped(e.target.value)} />
            </div>
          )}
        <button className="btn-primary" onClick={() => resend(address)} disabled={busy || wait > 0 || !address} style={{ marginTop: '18px', width: '100%' }}>
          {busy ? 'Sending…' : wait > 0 ? `Send me a new link in ${wait}s` : 'Send me a new link'}
        </button>
        {notice && <p role="status" style={s.notice}>{notice}</p>}
        <p style={{ marginTop: '18px', fontSize: '14px', color: 'var(--warm-gray)' }}>
          Already confirmed? <Link to="/login" style={s.link}>Sign in</Link>
        </p>
      </ConfirmFrame>
    )
  }

  // 'ask', 'working' and 'failed' share one screen.
  return (
    <ConfirmFrame>
      <div style={s.badge} aria-hidden="true"><MailCheck size={26} /></div>
      <h1 style={s.heading}>Please confirm your email</h1>
      {link.email
        ? <><p style={s.body}>You are confirming</p><p style={s.email}>{link.email}</p></>
        : <p style={s.body}>One tap confirms the address you signed up with.</p>}
      <button className="btn-primary" onClick={confirm} disabled={view === 'working'} style={{ marginTop: '18px', width: '100%', opacity: view === 'working' ? 0.7 : 1 }}>
        {view === 'working' ? 'Confirming…' : 'Confirm email'}
      </button>
      {view === 'failed' && (
        <p role="alert" style={s.notice}>That did not go through. Check your connection and press the button again.</p>
      )}
      <p style={s.small}>This confirms your address and signs you in on this device. If you did not create a Cuna account, close this page.</p>
    </ConfirmFrame>
  )
}
