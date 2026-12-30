import { useMemo, useState } from 'react'
import { ClipboardCheck, AlertTriangle } from 'lucide-react'
import { aiFeature, aiRequest } from '../lib/ai'
import { checkupItems } from '../lib/listingCheckup'
import AiLabel from './AiLabel'
import { Button } from './ui'
import { FormCard, Notice } from './post/FormBits'
import '../styles/pages/post.css'

// "Listing checkup" under the four parts of Post your Cuna and Edit Cuna
// (poster assistant). It lists what is missing or weak before the poster
// submits, with one-tap fixes where a fix is possible. The list itself is
// plain rules (src/lib/listingCheckup.js): no model call and no cost. Only
// "Rewrite without it" asks the assistant, and its rewrite is a suggestion
// the poster must accept. Nothing here saves the listing.
// setTab(n) takes the poster to that part of the form (0 details, 1 costs,
// 2 amenities, 3 photos). typeTab is the part that holds a sale's property
// type on this page: 0 on Post your Cuna, 1 (Sale details) on Edit Cuna.
export default function ListingCheckup({ form, photoCount, neighborhoodName, videoOk, tourOk, update, setTab, typeTab = 0 }) {
  const [busy, setBusy] = useState(false)
  const [rewrite, setRewrite] = useState(null)   // { text, removed }
  const [message, setMessage] = useState(null)
  const items = useMemo(
    () => checkupItems({ form, photoCount, neighborhoodName, videoOk, tourOk, typeTab }),
    [form, photoCount, neighborhoodName, videoOk, tourOk, typeTab],
  )
  if (!aiFeature('poster')) return null

  const must = items.filter(i => i.level === 'must')
  const should = items.filter(i => i.level === 'should')

  async function reword() {
    setBusy(true); setMessage(null); setRewrite(null)
    const r = await aiRequest('checkup', { description: form.description })
    setBusy(false)
    if (!r.ok) { setMessage(r.message); return }
    if (r.output?.kind === 'message') { setMessage(r.output.message); return }
    setRewrite({ text: r.output.text, removed: r.output.removed || [] })
  }

  function runFix(fix) {
    if (fix.reword) return reword()
    if (fix.set) { Object.entries(fix.set).forEach(([k, v]) => update(k, v)); return }
    if (typeof fix.tab === 'number') setTab(fix.tab)
  }

  const row = (item) => (
    <li key={item.id} className={item.level === 'must' ? 'is-must' : 'is-should'}>
      <AlertTriangle size={15} aria-hidden="true" />
      <div className="pl-item-body">
        <div>
          <div className="pl-item-title">
            <span className="sr-only">{item.level === 'must' ? 'Fix first: ' : 'Worth a look: '}</span>{item.title}
          </div>
          <p className="pl-sub">{item.detail}</p>
        </div>
        <div className="pl-actions">
          {item.fixes.map(fix => (
            <Button key={fix.label} variant="secondary" size="sm" loading={Boolean(fix.reword && busy)} onClick={() => runFix(fix)}>
              {fix.reword && busy ? 'Rewriting...' : fix.label}
            </Button>
          ))}
        </div>
      </div>
    </li>
  )

  return (
    <FormCard title="Listing checkup" icon={ClipboardCheck}>
      {items.length === 0 ? (
        <Notice tone="success" role="status">Nothing missing. Read it through once more.</Notice>
      ) : (
        <p className="pl-sub" role="status">
          {must.length > 0 ? `${must.length} to fix first` : 'Nothing is blocking'}
          {should.length > 0 ? `${must.length > 0 ? ', ' : '. '}${should.length} worth a look` : ''}.
        </p>
      )}
      {items.length > 0 && <ul className="pl-list">{must.map(row)}{should.map(row)}</ul>}

      {message && <p role="status" className="pl-text">{message}</p>}
      {rewrite && (
        <div className="pl-panel" role="status">
          <div className="pl-item-title">Suggested wording</div>
          <p className="pl-pre">{rewrite.text}</p>
          <p className="pl-small">
            Read it before you use it; you are responsible for the description. It is checked for fair-housing wording again when you post.
          </p>
          <div className="pl-actions">
            <Button variant="secondary" size="sm" onClick={() => { update('description', rewrite.text); setRewrite(null) }}>Use this wording</Button>
            <Button variant="text" size="sm" onClick={() => setRewrite(null)}>Dismiss</Button>
          </div>
        </div>
      )}
      <div className="pl-ai"><AiLabel /></div>
    </FormCard>
  )
}
