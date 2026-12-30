import { useState } from 'react'
import { ClipboardPaste } from 'lucide-react'
import { aiFeature, aiRequest } from '../lib/ai'
import { buildFill } from '../lib/fillFromNotes'
import AiLabel from './AiLabel'
import { Badge, Button, Field } from './ui'
import { FormCard } from './post/FormBits'
import '../styles/pages/post.css'

// "Fill from notes" at the top of Post your Cuna (poster assistant), under
// the heading "Let Cuna fill this in for you". The poster pastes raw notes; the assistant returns only fields the notes state, each with
// the words it came from (the server throws away anything it cannot find
// in the notes). This component turns that into a patch for the form.
//
// Nothing is saved: the form is filled, every filled field is outlined for
// review, and a field the poster had already typed is never overwritten.
// The notes are sent to the AI provider for this one request and are not
// stored by Cuna.
//
// It never posts. After a fill the card says what is still to do (`left`,
// from the page's own "Still to do" list); posting is the poster's own tap
// on Post Cuna.
//   left: one sentence naming everything still missing, '' when nothing is

export default function FillFromNotes({ form, onApply, onUndo, onDone, left = '', canPost = true }) {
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
    <FormCard title="Let Cuna fill this in for you" icon={ClipboardPaste} aside={<Badge tone="brand">Fill from notes</Badge>}>
      <p className="pl-fill-line">
        {canPost
          ? 'Paste your notes or an old ad. Cuna fills in your Cuna in minutes. You check it and tap Post.'
          : 'Paste your notes or an old ad. Cuna fills in your Cuna in minutes. You check it and save it as a draft.'}
      </p>
      <p className="pl-small">
        Cuna fills in only what your notes say and outlines every field it filled. Anything the notes do not mention stays empty.
      </p>
      {!open ? (
        <div className="pl-actions">
          <Button icon={ClipboardPaste} onClick={() => setOpen(true)}>Paste notes</Button>
        </div>
      ) : (
        <>
          <Field label="Your notes about the Cuna" as="textarea" rows={5} maxLength={6000} value={notes} onChange={e => setNotes(e.target.value)}
            autoFocus
            placeholder={'245 Example St, Apt 3B, Brooklyn 11215\n2 bed 1 bath, 850 sq ft, $3,500/mo, 12 month lease\nNo application fee, deposit $3,500. Cats ok. Dishwasher, elevator.'}
            hint={canPost
              ? "Your notes are sent to Cuna's AI provider to read them, and are not stored. Nothing is saved to your Cuna until you press Post Cuna."
              : "Your notes are sent to Cuna's AI provider to read them, and are not stored. Nothing is posted from here."} />
          <div className="pl-actions">
            <Button loading={busy} disabled={!busy && notes.trim().length < 20} onClick={run}>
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
                  Filled fields are outlined in every part of the form. Open a part to check them. The words under each one here are where it came from in your notes.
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
          {/* What the notes did not cover. Nothing is posted from here. */}
          {result.before && (
            <p className="pl-text">
              {left
                ? <><strong>Still to do.</strong> {left}</>
                : <><strong>Nothing left to fill in.</strong> {canPost ? 'Check it, then tap Post Cuna.' : 'Check it. It stays a draft until you post.'}</>}
            </p>
          )}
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
