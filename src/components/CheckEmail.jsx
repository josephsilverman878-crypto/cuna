import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { MailCheck } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { RESEND_KEY, resendOutcome, resendWaitSeconds } from '../lib/confirmFlow'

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

// The frame every confirmation screen sits in: sand background, wordmark, one card.
export function ConfirmFrame({ children }) {
  return (
    <div style={{
      minHeight: '100dvh', display: 'flex', alignItems: 'center',
      justifyContent: 'center', padding: '24px',
      background: 'linear-gradient(160deg, #F5F0E8 0%, #EDE6D6 100%)',
    }}>
      <div style={{ width: '100%', maxWidth: '460px' }}>
        <div style={{ textAlign: 'center', marginBottom: '28px' }}>
          <Link to="/" style={{ fontFamily: 'var(--font-display)', fontSize: '36px', fontWeight: 600, color: 'var(--terracotta)' }}>
            cuna
          </Link>
        </div>
        <div className="card" style={{ padding: '36px 28px', textAlign: 'center' }}>
          {children}
        </div>
      </div>
    </div>
  )
}

export const confirmStyles = {
  badge: {
    width: '56px', height: '56px', borderRadius: '50%', margin: '0 auto 16px',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    background: 'rgba(196, 113, 74, 0.12)', color: 'var(--terracotta)',
  },
  heading: { fontFamily: 'var(--font-display)', fontSize: '30px', fontWeight: 600, lineHeight: 1.15, marginBottom: '12px' },
  body: { color: 'var(--warm-gray)', fontSize: '15px', lineHeight: 1.6 },
  email: {
    display: 'inline-block', maxWidth: '100%', margin: '14px 0 4px', padding: '8px 14px',
    borderRadius: '999px', background: '#F5F0E8', color: 'var(--charcoal, #2C2420)',
    fontWeight: 600, fontSize: '15px', wordBreak: 'break-all',
  },
  small: { color: 'var(--warm-gray)', fontSize: '13px', lineHeight: 1.6, marginTop: '14px' },
  notice: {
    marginTop: '14px', padding: '10px 12px', borderRadius: '10px', background: '#F5F0E8',
    color: 'var(--charcoal, #2C2420)', fontSize: '13px', lineHeight: 1.5,
  },
  link: { color: 'var(--terracotta)', fontWeight: 500, background: 'none', border: 0, padding: 0, cursor: 'pointer', font: 'inherit' },
}

// Shown after sign-up when Supabase's "Confirm email" is on: the account
// exists but there is no session until the person presses "Confirm email"
// on /auth/confirm, which the email's button opens. With "Confirm email"
// off, signUp returns a session and this never renders.
export default function CheckEmail({ email, onWrongAddress }) {
  const { busy, wait, notice, resend } = useResend(email)
  const s = confirmStyles

  return (
    <ConfirmFrame>
      <div style={s.badge} aria-hidden="true"><MailCheck size={26} /></div>
      <h1 style={s.heading}>Check your email</h1>
      <p style={s.body}>We sent a confirmation email to</p>
      <p style={s.email}>{email}</p>
      <p style={s.body}>Open it and tap <strong style={{ color: 'var(--charcoal, #2C2420)' }}>Confirm my email</strong> to finish creating your account. It works on any device.</p>
      <p style={s.small}>It can take a minute to arrive. Look in spam or promotions if you do not see it.</p>

      <button className="btn-secondary" onClick={() => resend()} disabled={busy || wait > 0} style={{ marginTop: '22px', width: '100%' }}>
        {busy ? 'Sending…' : wait > 0 ? `Resend email in ${wait}s` : 'Resend email'}
      </button>
      {notice && <p role="status" style={s.notice}>{notice}</p>}

      <p style={{ marginTop: '20px', fontSize: '14px', color: 'var(--warm-gray)' }}>
        Wrong address?{' '}
        {onWrongAddress
          ? <button type="button" style={s.link} onClick={onWrongAddress}>Go back and change it</button>
          : <Link to="/register" style={s.link}>Go back and change it</Link>}
      </p>
      <p style={{ marginTop: '8px', fontSize: '14px', color: 'var(--warm-gray)' }}>
        Already confirmed? <Link to="/login" style={s.link}>Sign in</Link>
      </p>
    </ConfirmFrame>
  )
}
