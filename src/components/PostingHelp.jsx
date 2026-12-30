import { useState } from 'react'
import { Link } from 'react-router-dom'
import { LifeBuoy } from 'lucide-react'
import { aiFeature, aiRequest } from '../lib/ai'
import AiLabel from './AiLabel'

// "Posting help" on the poster dashboard (poster assistant). Answers come
// only from the Help page and the rules the posting forms enforce. When
// they do not hold the answer the box says so and gives the address a
// person reads. Nothing is kept: the question and answer live here only.
const CONTACT = 'support@hellocuna.com'

export default function PostingHelp() {
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const [res, setRes] = useState(null)   // { text, answered }
  if (!aiFeature('poster')) return null

  async function submit(e) {
    e.preventDefault()
    if (q.trim().length < 3 || busy) return
    setBusy(true); setRes(null)
    const r = await aiRequest('posting_help', { question: q.trim() })
    setBusy(false)
    if (!r.ok) { setRes({ text: r.message, answered: true }); return }
    if (r.output?.kind === 'message') { setRes({ text: r.output.message, answered: true }); return }
    setRes({ text: r.output.answer, answered: r.output.answered })
  }

  return (
    <section className="card" style={{ padding: '18px 20px' }} aria-label="Posting help">
      <h2 style={{ fontFamily: 'var(--font-body)', fontSize: 'var(--text-lg)', fontWeight: 600, margin: '0 0 4px', display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
        <LifeBuoy size={18} color="var(--color-primary)" aria-hidden="true" /> Posting help
      </h2>
      <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)', lineHeight: 1.5, margin: '0 0 10px' }}>
        Ask how posting works on Cuna. Answers come from the <Link to="/help" style={{ color: 'var(--color-primary-text)' }}>Help page</Link> and the posting rules.
      </p>
      <form onSubmit={submit} style={{ display: 'flex', gap: 'var(--space-2)' }}>
        <input value={q} onChange={e => setQ(e.target.value)} maxLength={300} aria-label="Your question about posting"
          placeholder="How many photos do I need?"
          style={{ flex: 1, minWidth: 0, padding: '11px 14px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--color-border)', background: 'var(--color-surface)', fontSize: 'var(--text-sm)', fontFamily: 'var(--font-body)' }} />
        <button type="submit" className="btn btn-primary" disabled={q.trim().length < 3 || busy} style={{ padding: '0 16px', fontSize: 'var(--text-sm)' }}>
          {busy ? '…' : 'Ask'}
        </button>
      </form>
      {res && (
        <div role="status" style={{ marginTop: 'var(--space-3)' }}>
          <p style={{ fontSize: 'var(--text-sm)', lineHeight: 1.6, margin: 0 }}>{res.text}</p>
          {!res.answered && (
            <a href={`mailto:${CONTACT}`} className="btn btn-secondary" style={{ display: 'inline-block', padding: '9px 14px', fontSize: 'var(--text-sm)', marginTop: '10px', textDecoration: 'none' }}>
              Write to {CONTACT}
            </a>
          )}
        </div>
      )}
      <AiLabel style={{ marginTop: 'var(--space-3)' }} />
    </section>
  )
}
