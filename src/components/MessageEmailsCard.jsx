import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { MESSAGING_ON, messageEmailsOff, setMessageEmailsOff } from '../lib/messaging'
import { Bone, Button, Card, Toggle } from './ui'
import '../styles/pages/account.css'

// Profile → Message emails. On by default; the switch writes the person's
// own row in email_opt_outs (the same row the unsubscribe link in the email
// writes). Messages always reach the Cuna inbox either way.
export default function MessageEmailsCard({ userId }) {
  const [off, setOff] = useState(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  function load() {
    setFailed(false)
    messageEmailsOff(userId).then(({ off: isOff, error }) => {
      if (error) { console.error('Message email setting failed:', error); setFailed(true) }
      setOff(isOff)
    })
  }

  useEffect(() => {
    if (!MESSAGING_ON || !userId) return
    load()
  }, [userId])

  if (!MESSAGING_ON || !userId) return null

  async function toggle() {
    const next = !off
    setBusy(true)
    const { error } = await setMessageEmailsOff(userId, next)
    setBusy(false)
    if (error) { console.error('Message email setting failed:', error); toast.error('That did not save. Please try again.'); return }
    setOff(next)
    toast.success(next ? 'Message emails are off' : 'Message emails are on')
  }

  return (
    <Card className="ac-card" id="emails">
      <div>
        <h2 className="ac-h">Message emails</h2>
        <p className="ac-sub">
          When someone writes to you on Cuna you also get an email, one for each burst of messages. Switch it off and messages still reach you on Cuna, under Messages.
        </p>
      </div>
      {off === null ? (
        <div role="status" aria-label="Loading"><Bone height={30} radius={12} /></div>
      ) : failed ? (
        <div className="ac-foot" role="alert">
          <span className="ac-status">We could not load this setting.</span>
          <Button variant="secondary" size="sm" onClick={() => { setOff(null); load() }}>Try again</Button>
        </div>
      ) : (
        <Toggle
          label="Email me new messages" hint={off ? 'Off. You will not get an email.' : 'On. Saved as soon as you switch it.'}
          checked={!off} onChange={toggle} disabled={busy}
        />
      )}
    </Card>
  )
}
