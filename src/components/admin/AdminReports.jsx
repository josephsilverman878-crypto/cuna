import { ADMIN_PAGE, moreAdminRows } from '../../lib/bigReads'
import { cutNote } from '../../lib/readAll'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ExternalLink, CheckCircle2, ClipboardList } from 'lucide-react'
import toast from 'react-hot-toast'
import { adminListReports, adminResolveReport, reasonLabel } from '../../lib/reports'
import { Button, Card, EmptyState } from '../ui'
import { MISSING, PanelLoading, PanelError, OpenResolved, Fact, resolvedText, ResolveForm, ShowMore } from './shared'
import '../../styles/pages/admin.css'

// /admin → Reports: every listing report, open or resolved, with a resolve
// button. Reads and writes go through the admin_* functions, which check
// is_admin in the database.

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
