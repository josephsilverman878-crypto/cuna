import { useState } from 'react'
import { AlertCircle, CheckCircle2 } from 'lucide-react'
import { REPORT_REASONS, fileReport } from '../lib/reports'
import { Button, Field, IconBadge, Sheet } from './ui'
import '../styles/pages/contact.css'

// "Report this listing" sheet. Signed-in users only (the caller checks).
// One insert into listing_reports; the database limits it to five a day and
// one per listing per week and answers with a plain-English message.
// Two steps, like a confirm dialog: pick a reason and send (or cancel), then
// a thank-you that only shows once the report is really saved.
export default function ReportListing({ listing, userId, onClose, onDone }) {
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [reasonError, setReasonError] = useState(false)
  const [error, setError] = useState(null)

  async function submit() {
    setError(null)
    if (!reason) { setReasonError(true); return }
    setBusy(true)
    const { error } = await fileReport(userId, listing.id, reason, note.trim())
    setBusy(false)
    if (error) {
      console.error('Report failed:', error)
      const why = String(error.message || 'The report could not be sent').replace(/[.\s]+$/, '')
      setError(why + '. Nothing was sent.')
      return
    }
    setDone(true)
    onDone?.()
  }

  if (done) {
    return (
      <Sheet
        open onClose={onClose} title="Report sent" hideTitle size="sm"
        footer={<Button data-autofocus onClick={onClose}>Done</Button>}
      >
        <div className="ct-done" role="status">
          <IconBadge icon={CheckCircle2} tone="good" />
          <p className="ct-done-title">Thanks for telling us</p>
          <p className="ct-done-text">
            We will take a look at {listing.address}. Your report went to Cuna, not to the poster.
          </p>
        </div>
      </Sheet>
    )
  }

  return (
    <Sheet
      open onClose={onClose} title="Report this listing" dismissable={!busy}
      footer={(
        <div className="ct-foot">
          {error && (
            <p className="ct-alert" role="alert">
              <AlertCircle size={16} aria-hidden="true" />
              <span>{error}</span>
            </p>
          )}
          <div className="ct-foot-row">
            <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
            <Button loading={busy} onClick={submit}>{busy ? 'Sending…' : error ? 'Try again' : 'Send report'}</Button>
          </div>
        </div>
      )}
    >
      <div className="ct-stack">
        <p className="ct-listing">
          <strong>{listing.address}</strong>. Reports go to Cuna, not to the poster.
        </p>

        <fieldset className="ct-group" aria-describedby={reasonError ? 'ct-report-reason-error' : undefined}>
          <legend className="ct-group-label">What is wrong with it?</legend>
          <div className="ct-choices">
            {REPORT_REASONS.map(r => (
              <label key={r.value} className={'ct-choice' + (reason === r.value ? ' is-chosen' : '')}>
                <input
                  type="radio" name="report-reason" value={r.value} checked={reason === r.value}
                  onChange={() => { setReason(r.value); setReasonError(false) }}
                />
                {r.label}
              </label>
            ))}
          </div>
          {reasonError && (
            <div className="field-error" id="ct-report-reason-error" role="alert">
              <AlertCircle size={14} aria-hidden="true" /><span>Pick a reason first.</span>
            </div>
          )}
        </fieldset>

        <Field
          as="textarea" label="Anything else?" optional rows={3} maxLength={1000} inputClassName="ct-textarea"
          placeholder="What should we know?"
          value={note} onChange={e => setNote(e.target.value)}
        />
      </div>
    </Sheet>
  )
}
