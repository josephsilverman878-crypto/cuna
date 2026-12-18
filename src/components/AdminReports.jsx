import { ADMIN_PAGE, moreAdminRows } from '../lib/bigReads'
import { cutNote } from '../lib/readAll'
import { useEffect, useRef, useState } from 'react'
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

// Under a list that shows one screen of a longer one: how many are shown and
// a button that reads the next 200 as well. Without it the rows past the
// first screen could not be opened at all. Renders nothing when the list is
// whole. Posters, Reports and Flags share it.
export function ShowMore({ shown, total, noun, busy, onMore }) {
  if (total === null || total === undefined || total <= shown) return null
  return (
    <div className="ad-more">
      <span>{cutNote({ shown, total, noun })}</span>
      <Button variant="secondary" size="sm" loading={busy} onClick={onMore}>Show more</Button>
    </div>
  )
}

export default function AdminReports() {
  const navigate = useNavigate()
  const [status, setStatus] = useState('open')
  const [rows, setRows] = useState(null)
  const [failed, setFailed] = useState(false)
  const [total, setTotal] = useState(null)   // the database's own count; the list shows the newest 200
  const [limit, setLimit] = useState(ADMIN_PAGE)   // how many rows were asked for; "Show more" raises it
  const [moreBusy, setMoreBusy] = useState(false)
  const loadSeq = useRef(0)   // only the newest read may fill the list
  const [attempt, setAttempt] = useState(0)
  const [note, setNote] = useState({})
  const [busy, setBusy] = useState(null)

  useEffect(() => {
    const seq = ++loadSeq.current
    setRows(null)
    setFailed(false)
    setLimit(ADMIN_PAGE)
    setMoreBusy(false)
    adminListReports(status).then(({ data, error, count }) => {
      if (seq !== loadSeq.current) return
      setTotal(Number.isFinite(count) ? count : null)
      if (error) { console.error('Reports failed:', error); setFailed(true) }
      setRows(data || [])
    })
    return () => { loadSeq.current += 1 }
  }, [status, attempt])

  // The same list, 200 rows longer. The rows on screen stay until the longer
  // list is here; a failed read leaves them as they are and says so.
  async function showMore() {
    const seq = ++loadSeq.current
    const next = moreAdminRows(limit)
    setMoreBusy(true)
    const { data, error, count } = await adminListReports(status, next)
    if (seq !== loadSeq.current) return
    setMoreBusy(false)
    if (error) { console.error('Reports failed:', error); toast.error('Could not load more. Try again.'); return }
    setLimit(next)
    setTotal(Number.isFinite(count) ? count : null)
    setRows(data || [])
  }

  async function resolve(r) {
    setBusy(r.id)
    const { data, error } = await adminResolveReport(r.id, note[r.id])
    setBusy(null)
    if (error) { toast.error(error.message || 'Could not resolve that. Try again.'); return }
    setRows(prev => prev.filter(x => x.id !== r.id))
    setTotal(t => (t === null ? t : Math.max(0, t - 1)))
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
      {rows !== null && !failed && total !== null && total > rows.length && total > ADMIN_PAGE - 1 && (
        <p className="ad-note">{cutNote({ shown: rows.length, total, noun: 'reports' })}</p>
      )}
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
        <>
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
        <ShowMore shown={rows.length} total={total} noun="reports" busy={moreBusy} onMore={showMore} />
        </>
      )}
    </div>
  )
}
