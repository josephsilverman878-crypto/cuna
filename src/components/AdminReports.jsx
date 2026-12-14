import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check, ExternalLink, CheckCircle2, ClipboardList, AlertTriangle, RefreshCw } from 'lucide-react'
import toast from 'react-hot-toast'
import { adminListReports, adminResolveReport, reasonLabel } from '../lib/reports'
import { Button, Card, Field, Segmented, EmptyState, ListingCardSkeleton } from './ui'
import '../styles/pages/admin.css'

// ---- Pieces every /admin panel shares (Flags, Messages, AI and Phone
// ---- import them from here). Looks only: no reads, no writes.

// What shows where a value is missing.
export const MISSING = 'Not given'

// While a list of review cards loads: cards in the same grid.
export function PanelLoading({ count = 3 }) {
  return (
    <div role="status" aria-label="Loading" className="ad-grid">
      {Array.from({ length: count }, (_, i) => <ListingCardSkeleton key={i} photo={false} />)}
    </div>
  )
}

// A panel that could not load: plain words and a way to try again.
export function PanelError({ what = 'this', onRetry }) {
  return (
    <EmptyState icon={AlertTriangle} tone="alert" title="That did not load"
      text={`Cuna could not load ${what}. Check your connection, then try again.`}>
      {onRetry && <Button variant="secondary" icon={RefreshCw} onClick={onRetry}>Try again</Button>}
    </EmptyState>
  )
}

// Open / Resolved, the same switch on three panels.
export function OpenResolved({ open, onChange, label }) {
  return (
    <Segmented label={label} value={open ? 'open' : 'resolved'} onChange={v => onChange(v === 'open')}
      options={[{ value: 'open', label: 'Open' }, { value: 'resolved', label: 'Resolved' }]} />
  )
}

// One line of a card's facts: <dl className="ad-facts"><Fact label="Reason">...</Fact></dl>
export function Fact({ label, children }) {
  const missing = children === null || children === undefined || children === ''
  return (
    <>
      <dt>{label}</dt>
      <dd className={missing ? 'is-missing' : undefined}>{missing ? MISSING : children}</dd>
    </>
  )
}

// "Resolved Jan 3, 10:02 AM: the note"
export function resolvedText(at, note) {
  return [at ? new Date(at).toLocaleString() : '', note].filter(Boolean).join(': ')
}

// The optional note and the Mark resolved button under an open item.
export function ResolveForm({ value, onChange, onResolve, busy }) {
  return (
    <form className="ad-resolve" onSubmit={e => { e.preventDefault(); onResolve() }}>
      <Field label="Resolution note" optional value={value || ''} maxLength={1000}
        hint="Only admins see this note."
        onChange={e => onChange(e.target.value)} />
      <Button type="submit" variant="secondary" icon={Check} loading={busy} block>
        {busy ? 'Resolving' : 'Mark resolved'}
      </Button>
    </form>
  )
}

// /admin → Reports: every listing report, open or resolved, with a resolve
// button. Reads and writes go through the admin_* functions, which check
// is_admin in the database.
export default function AdminReports() {
  const navigate = useNavigate()
  const [status, setStatus] = useState('open')
  const [rows, setRows] = useState(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [note, setNote] = useState({})
  const [busy, setBusy] = useState(null)

  useEffect(() => {
    let cancelled = false
    setRows(null)
    setFailed(false)
    adminListReports(status).then(({ data, error }) => {
      if (cancelled) return
      if (error) { console.error('Reports failed:', error); setFailed(true) }
      setRows(data || [])
    })
    return () => { cancelled = true }
  }, [status, attempt])

  async function resolve(r) {
    setBusy(r.id)
    const { data, error } = await adminResolveReport(r.id, note[r.id])
    setBusy(null)
    if (error) { toast.error(error.message || 'Could not resolve that. Try again.'); return }
    setRows(prev => prev.filter(x => x.id !== r.id))
    if (!data) toast('Someone already resolved that one')
    else toast.success('Report resolved')
  }

  return (
    <div className="ad-panel">
      <div className="ad-toolbar">
        <OpenResolved label="Which reports" open={status === 'open'} onChange={o => setStatus(o ? 'open' : 'resolved')} />
      </div>
      <p className="ad-note">
        Reports people filed on a listing. Open the listing, decide, then mark the report resolved.
      </p>
      {rows === null ? (
        <PanelLoading />
      ) : failed ? (
        <PanelError what="the reports" onRetry={() => setAttempt(n => n + 1)} />
      ) : rows.length === 0 ? (
        status === 'open'
          ? <EmptyState icon={CheckCircle2} tone="good" title="No open reports" text="You are all caught up. Past reports are under Resolved.">
              <Button variant="secondary" onClick={() => setStatus('resolved')}>See resolved reports</Button>
            </EmptyState>
          : <EmptyState icon={ClipboardList} tone="quiet" title="No resolved reports yet" text="A report shows here once you mark it resolved.">
              <Button variant="secondary" onClick={() => setStatus('open')}>See open reports</Button>
            </EmptyState>
      ) : (
        <div className="ad-grid">
          {rows.map(r => (
            <Card key={r.id} padding="sm" className="ad-card">
              <div className="ad-card-head">
                <div>
                  <h2 className="ad-card-title">{r.address}</h2>
                  <div className="ad-card-sub">Listing {r.listing_status} · poster {r.poster_email || MISSING.toLowerCase()}</div>
                </div>
                <Button variant="text" size="sm" iconRight={ExternalLink} onClick={() => navigate('/listing/' + r.listing_id)}>
                  Open<span className="sr-only"> the listing at {r.address}</span>
                </Button>
              </div>
              <dl className="ad-facts">
                <Fact label="Reason">{reasonLabel(r.reason)}</Fact>
                {r.note && <Fact label="Note">{r.note}</Fact>}
                <Fact label="From">{r.reporter_email}</Fact>
                <Fact label="Filed">{new Date(r.created_at).toLocaleString()}</Fact>
                {r.status === 'resolved' && <Fact label="Resolved">{resolvedText(r.resolved_at, r.resolution_note)}</Fact>}
              </dl>
              {r.status === 'open' && (
                <ResolveForm value={note[r.id]} busy={busy === r.id}
                  onChange={v => setNote(n => ({ ...n, [r.id]: v }))} onResolve={() => resolve(r)} />
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
