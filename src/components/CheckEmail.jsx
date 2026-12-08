import { useState } from 'react'
import { Link } from 'react-router-dom'
import toast from 'react-hot-toast'
import { supabase } from '../lib/supabase'

// Shown after sign-up when Supabase's "Confirm email" is on: the account
// exists but there is no session until the person taps the link in the
// email. With "Confirm email" off, signUp returns a session and this never
// renders. The link in the email signs the person in at the site's home page.
export async function resendConfirmation(email) {
  const { error } = await supabase.auth.resend({ type: 'signup', email })
  if (error) throw error
}

export default function CheckEmail({ email }) {
  const [sending, setSending] = useState(false)

  async function resend() {
    setSending(true)
    try {
      await resendConfirmation(email)
      toast.success('Sent again. Check your inbox.')
    } catch (err) {
      toast.error(err.message || 'Could not send the email. Try again in a minute.')
    } finally {
      setSending(false)
    }
  }

  return (
    <div style={{
      minHeight: '100dvh', display: 'flex', alignItems: 'center',
      justifyContent: 'center', padding: '24px',
      background: 'linear-gradient(160deg, #F5F0E8 0%, #EDE6D6 100%)',
    }}>
      <div style={{ width: '100%', maxWidth: '460px' }}>
        <div style={{ textAlign: 'center', marginBottom: '40px' }}>
          <Link to="/" style={{ fontFamily: 'var(--font-display)', fontSize: '36px', fontWeight: 600, color: 'var(--terracotta)' }}>
            cuna
          </Link>
        </div>
        <div className="card" style={{ padding: '36px', textAlign: 'center' }}>
          <h1 style={{ fontFamily: 'var(--font-display)', fontSize: '28px', fontWeight: 600, marginBottom: '12px' }}>
            Check your email
          </h1>
          <p style={{ color: 'var(--warm-gray)', fontSize: '15px', lineHeight: 1.6 }}>
            We sent a link to <strong style={{ color: 'var(--charcoal, #2C2A26)', wordBreak: 'break-all' }}>{email}</strong>.
            Tap it to confirm your address and finish creating your account.
          </p>
          <p style={{ color: 'var(--warm-gray)', fontSize: '13px', lineHeight: 1.6, marginTop: '12px' }}>
            It can take a minute to arrive. Look in spam or promotions if you do not see it.
          </p>
          <button className="btn-secondary" onClick={resend} disabled={sending} style={{ marginTop: '24px', width: '100%' }}>
            {sending ? 'Sending…' : 'Send the link again'}
          </button>
          <p style={{ marginTop: '20px', fontSize: '14px', color: 'var(--warm-gray)' }}>
            Already confirmed? <Link to="/login" style={{ color: 'var(--terracotta)', fontWeight: 500 }}>Sign in</Link>
          </p>
        </div>
      </div>
    </div>
  )
}
