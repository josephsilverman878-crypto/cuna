import { useEffect, useState } from 'react'
import { AlertCircle } from 'lucide-react'
import toast from 'react-hot-toast'
import { Button, Field, Sheet, Toggle } from '../ui'
import { REPORT_REASONS, messageError, reportConversation, setBlocked } from '../../lib/messaging'
import '../../messaging.css'

// "Report": the reason, an optional note and "Also block". Cuna sees who was
// reported, the listing and the reason, never the messages.
export default function ReportConversation({ open, conv, onClose, onDone }) {
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  const [alsoBlock, setAlsoBlock] = useState(!conv.blocked_by_me)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (!open) return
    setReason(''); setNote(''); setError(null); setAlsoBlock(!conv.blocked_by_me)
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  async function submit() {
    if (busy) return
    if (!reason) { setError('Choose a reason first.'); return }
    setBusy(true)
    setError(null)
    const { error: failure } = await reportConversation(conv.id, reason, note.trim())
    if (failure) {
      setBusy(false)
      setError(messageError(failure, 'Report not sent. Try again.'))
      return
    }
    // The report is saved either way. If the block was asked for and did
    // not go through, say so instead of letting it pass as done.
    let blockFailed = false
    if (alsoBlock && !conv.blocked_by_me) {
      const blocked = await setBlocked(conv.id, true)
      if (blocked.error) { console.error('Block after report failed:', blocked.error); blockFailed = true }
    }
    setBusy(false)
    if (blockFailed) toast('Report sent. Blocking failed. Try Block from the menu.', { duration: 7000 })
    else toast.success(alsoBlock && !conv.blocked_by_me ? 'Reported and blocked.' : 'Report sent.')
    onDone()
    onClose()
  }

  return (
    <Sheet
      open={open} onClose={onClose} title="Report this conversation" dismissable={!busy}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button onClick={submit} loading={busy}>Send report</Button>
        </>
      )}
    >
      <p className="ms-sub">Your report says who you reported, which Cuna it is about and your reason. Cuna does not read the messages.</p>
      <fieldset className="ms-options" aria-describedby={error ? 'ms-report-error' : undefined}>
        <legend className="field-label">Reason</legend>
        {REPORT_REASONS.map(r => (
          <label key={r.value} className={'ms-option' + (reason === r.value ? ' ms-option-on' : '')}>
            <input type="radio" name="ms-reason" value={r.value} checked={reason === r.value} onChange={() => { setReason(r.value); setError(null) }} />
            <span>{r.label}</span>
          </label>
        ))}
      </fieldset>
      {error && <div id="ms-report-error" className="field-error ms-gap" role="alert"><AlertCircle size={14} aria-hidden="true" /><span>{error}</span></div>}
      <Field
        as="textarea" className="ms-gap" label="Anything to add" optional rows={3} maxLength={1000}
        value={note} onChange={e => setNote(e.target.value)}
      />
      {!conv.blocked_by_me && (
        <Toggle
          className="ms-gap" label="Also block this conversation" hint="Neither of you can send messages after that."
          checked={alsoBlock} onChange={setAlsoBlock} disabled={busy}
        />
      )}
    </Sheet>
  )
}
