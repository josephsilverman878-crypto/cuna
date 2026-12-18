import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertCircle } from 'lucide-react'
import toast from 'react-hot-toast'
import { useAuth } from '../../context/AuthContext'
import { Button, Sheet } from '../ui'
import { messageError, notifyMessage } from '../../lib/messaging'
import { myPhone, shareContact } from '../../lib/phone'
import { prettyPhone, shareOptions, shareSelection } from '../../lib/phoneShare'
import '../../messaging.css'

// "Share my contact info": a sheet that lists exactly what will be sent, each
// item tickable. Nothing is ticked for the person. The phone can be ticked
// only when it is verified. It goes to this one conversation and cannot be
// unsent, and the sheet says so before the button is pressed. The database
// reads the values itself (share_contact()); the browser sends two ticks.
export default function ShareContact({ open, conv, userId, otherLabel, onClose, onDone }) {
  const { profile, user } = useAuth()
  const [phoneRow, setPhoneRow] = useState(undefined)
  const [wantPhone, setWantPhone] = useState(false)
  const [wantEmail, setWantEmail] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const email = user?.email || profile?.email || null

  useEffect(() => {
    if (!open) return
    setWantPhone(false); setWantEmail(false); setError(null); setPhoneRow(undefined)
    myPhone(userId).then(({ phone }) => setPhoneRow(phone || null))
  }, [open, userId])

  const options = shareOptions({ phoneRow, email })
  const pick = shareSelection({ phoneRow, email, wantPhone, wantEmail })

  async function submit() {
    if (busy || !pick.canSend) return
    setBusy(true)
    setError(null)
    const { messageId, error: failure } = await shareContact(conv.id, { phone: pick.phone, email: pick.email })
    setBusy(false)
    if (failure) {
      console.error('Share contact failed:', failure)
      setError(messageError(failure, 'Your contact info could not be shared. Please try again.'))
      return
    }
    notifyMessage(messageId)
    toast.success('Contact info shared')
    onClose()
    onDone()
  }

  return (
    <Sheet
      open={open} onClose={onClose} title="Share my contact info" dismissable={!busy}
      footer={phoneRow === undefined ? null : (
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button onClick={submit} loading={busy} disabled={!pick.canSend}>Share with {otherLabel}</Button>
        </>
      )}
    >
      <p className="ms-sub">Choose what {otherLabel} gets. It is sent in this conversation only, about {conv.address}.</p>
      {phoneRow === undefined ? (
        <div className="ms-options" role="status" aria-label="Loading">
          <div className="skeleton ms-sk-option" aria-hidden="true" />
          <div className="skeleton ms-sk-option" aria-hidden="true" />
        </div>
      ) : (
        <>
          <fieldset className="ms-options">
            <legend className="sr-only">What to share</legend>
            <label className={'ms-option' + (wantPhone && options.phone ? ' ms-option-on' : '') + (options.phone ? '' : ' ms-option-off')}>
              <input type="checkbox" checked={wantPhone && !!options.phone} disabled={!options.phone} onChange={e => setWantPhone(e.target.checked)} />
              <span>
                Phone{options.phone ? ': ' + prettyPhone(options.phone) : ''}
                {!options.phone && (
                  <span className="ms-option-why">
                    {options.phoneReason === 'unverified' ? 'Your number is not verified yet. ' : 'You have not added a phone number. '}
                    <Link to="/profile#phone">{options.phoneReason === 'unverified' ? 'Verify it in your profile' : 'Add one in your profile'}</Link>
                  </span>
                )}
              </span>
            </label>
            <label className={'ms-option' + (wantEmail && options.email ? ' ms-option-on' : '') + (options.email ? '' : ' ms-option-off')}>
              <input type="checkbox" checked={wantEmail && !!options.email} disabled={!options.email} onChange={e => setWantEmail(e.target.checked)} />
              <span>Email{options.email ? ': ' + options.email : ''}</span>
            </label>
          </fieldset>
          <div className="ms-note" aria-live="polite">
            {pick.canSend
              ? <>This will be sent to {otherLabel}:<br />{pick.lines.map(l => <span key={l}>{l}<br /></span>)}</>
              : <>Tick what you want to send.<br /></>}
            <strong>This cannot be unsent.</strong> {otherLabel} will see it in this conversation and in the email about it.
          </div>
          {error && <div className="field-error" role="alert"><AlertCircle size={14} aria-hidden="true" /><span>{error}</span></div>}
        </>
      )}
    </Sheet>
  )
}
