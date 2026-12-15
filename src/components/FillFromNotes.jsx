import { useState } from 'react'
import { ClipboardPaste } from 'lucide-react'
import { aiFeature, aiRequest } from '../lib/ai'
import { buildFill } from '../lib/fillFromNotes'
import AiLabel from './AiLabel'
import { Button, Field } from './ui'
import { FormCard } from './post/FormBits'
import '../styles/pages/post.css'

// "Fill from notes" on Post listing (poster assistant). The poster pastes
// raw notes; the assistant returns only fields the notes state, each with
// the words it came from (the server throws away anything it cannot find
// in the notes). This component turns that into a patch for the form.
//
// Nothing is saved: the form is filled, every filled field is outlined for
// review, and a field the poster had already typed is never overwritten.
// The notes are sent to the AI provider for this one request and are not
// stored by Cuna.

export default function FillFromNotes({ form, onApply, onUndo, onDone }) {
  const [open, setOpen] = useState(false)
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null)
  const [result, setResult] = useState(null)   // { rows, kept, remarks, before }
  if (!aiFeature('poster')) return null

  async function run() {
    if (notes.trim().length < 20 || busy) return
    setBusy(true); setMessage(null); setResult(null)
    const r = await aiRequest('fill_notes', { notes })
    setBusy(false)
    if (!r.ok) { setMessage(r.message); return }
    if (r.output?.kind === 'message') { setMessage(r.output.message); return }
    const fill = buildFill(r.output, form)
    if (fill.keys.length === 0) {
      setMessage(fill.kept.length
        ? 'Everything the notes state is already filled in. Nothing was changed.'
        : 'The notes did not state anything the form could use. Nothing was changed.')
      if (r.output.remarks?.length) setResult({ rows: [], kept: fill.kept, remarks: r.output.remarks, before: null })
      return
    }
    onApply(fill.patch, fill.keys)
    setResult({ rows: fill.rows, kept: fill.kept, remarks: r.output.remarks || [], before: form })
  }

  return (
    <FormCard title="Fill from notes" icon={ClipboardPaste} tip="post-fill-notes">
      <p className="pl-text">
        In a hurry? Paste your notes about the home: an email, a text, a list. Cuna fills in only what the notes say and outlines every field it filled, so you can check each one. Anything the notes do not mention stays empty.
      </p>
      {!open ? (
        <div className="pl-actions">
          <Button variant="secondary" size="sm" icon={ClipboardPaste} onClick={() => setOpen(true)}>Paste notes</Button>
        </div>
      ) : (
        <>
          <Field label="Your notes about the home" as="textarea" rows={5} maxLength={6000} value={notes} onChange={e => setNotes(e.target.value)}
            autoFocus
            placeholder={'245 Example St, Apt 3B, Brooklyn 11215\n2 bed 1 bath, 850 sq ft, $3,500/mo, 12 month lease\nNo application fee, deposit $3,500. Cats ok. Dishwasher, elevator.'}
            hint="Your notes are sent to Cuna's AI provider to read them, and are not stored. Nothing is saved to your listing until you press Post listing." />
          <div className="pl-actions">
            <Button variant="secondary" size="sm" loading={busy} disabled={!busy && notes.trim().length < 20} onClick={run}>
              {busy ? 'Reading your notes...' : 'Fill the form from my notes'}
            </Button>
          </div>
          {!busy && notes.trim().length > 0 && notes.trim().length < 20 && <p className="pl-small">Add a little more: at least a line or two.</p>}
        </>
      )}

      {message && <p role="status" className="pl-text">{message}</p>}
      {result && (
        <div role="status" className="pl-panel">
          {result.rows.length > 0 && (
            <>
              <div>
                <div className="pl-item-title">
                  Filled {result.rows.length} {result.rows.length === 1 ? 'field' : 'fields'}. Check each one.
                </div>
                <p className="pl-small">
                  Filled fields are outlined in every part of the form. The words under each one are where it came from in your notes.
                </p>
              </div>
              <ul className="pl-fill-rows">
                {result.rows.map((row, i) => (
                  <li key={i}>
                    <span className="pl-muted">{row.label}: </span><strong>{row.value}</strong>
                    <div className="pl-quote">“{row.quote}”</div>
                  </li>
                ))}
              </ul>
            </>
          )}
          {result.kept.length > 0 && <p className="pl-small">Left as you typed it: {result.kept.join(', ')}.</p>}
          {result.remarks.map((t, i) => <p key={i} className="pl-small">{t}</p>)}
          {result.before && (
            <div className="pl-actions">
              <Button variant="secondary" size="sm" onClick={() => { onDone(); setResult(null) }}>I've checked them</Button>
              <Button variant="text" size="sm" onClick={() => { onUndo(result.before); setResult(null) }}>Undo the fill</Button>
            </div>
          )}
        </div>
      )}
      {/* The usage bar shows once on the page, with the listing checkup. */}
      <div className="pl-ai"><AiLabel usage={false} /></div>
    </FormCard>
  )
}
