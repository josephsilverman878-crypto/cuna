import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { MESSAGING_ON, messageEmailsOff, setMessageEmailsOff } from '../lib/messaging'

// Profile → Message emails. On by default; the switch writes the person's
// own row in email_opt_outs (the same row the unsubscribe link in the email
// writes). Messages always reach the Cuna inbox either way.
export default function MessageEmailsCard({ userId }) {
  const [off, setOff] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!MESSAGING_ON || !userId) return
    messageEmailsOff(userId).then(({ off: isOff, error }) => {
      if (error) console.error('Message email setting failed:', error)
      setOff(isOff)
    })
  }, [userId])

  if (!MESSAGING_ON || !userId || off === null) return null

  async function toggle() {
    const next = !off
    setBusy(true)
    const { error } = await setMessageEmailsOff(userId, next)
    setBusy(false)
    if (error) { console.error('Message email setting failed:', error); toast.error('Could not change that. Please try again.'); return }
    setOff(next)
    toast.success(next ? 'Message emails are off' : 'Message emails are on')
  }

  return (
    <div className="card" id="emails">
      <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '20px', marginBottom: '4px' }}>Message emails</h2>
      <p style={{ fontSize: '12px', color: 'var(--warm-gray)', marginBottom: '8px', lineHeight: 1.5 }}>
        When someone writes to you on Cuna you also get an email, one for each burst of messages. Switch it off and messages still reach your Cuna inbox, with the bell.
      </p>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 0' }}>
        <span style={{ fontSize: '14px', color: 'var(--charcoal-soft)' }}>Email me new messages</span>
        <button
          type="button" role="switch" aria-checked={!off} aria-label="Email me new messages" onClick={toggle} disabled={busy}
          style={{
            width: '44px', height: '24px', borderRadius: '12px', background: !off ? 'var(--terracotta)' : 'var(--warm-gray-light)',
            border: 'none', cursor: 'pointer', position: 'relative', transition: 'background 0.2s',
          }}
        >
          <span style={{
            width: '18px', height: '18px', borderRadius: '50%', background: 'white', position: 'absolute', top: '3px',
            left: !off ? '23px' : '3px', transition: 'left 0.2s', boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
          }} />
        </button>
      </div>
    </div>
  )
}
