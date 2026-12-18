import { ADMIN_PAGE, moreAdminRows } from '../../lib/bigReads'
import { cutNote } from '../../lib/readAll'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ExternalLink, CheckCircle2, ClipboardList } from 'lucide-react'
import toast from 'react-hot-toast'
import { adminListFlags, adminResolveFlag, flagLabel } from '../../lib/listingFlags'
import { Button, Card, EmptyState } from '../ui'
import { PanelLoading, PanelError, OpenResolved, Fact, ResolveForm, ShowMore, resolvedText, MISSING } from './shared'

// /admin → Flags: listings the database flagged as suspicious (price far
// below the area, photos reused from another poster), open or resolved.
export default function AdminFlags() {
  const navigate = useNavigate()
  const [open, setOpen] = useState(true)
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
    adminListFlags(open).then(({ data, error, count }) => {
      if (seq !== loadSeq.current) return
      setTotal(Number.isFinite(count) ? count : null)
      if (error) { console.error('Flags failed:', error); setFailed(true) }
      setRows(data || [])
    })
    return () => { loadSeq.current += 1 }
  }, [open, attempt])

  // The same list, 200 rows longer. The rows on screen stay until the longer
  // list is here; a failed read leaves them as they are and says so.
  async function showMore() {
    const seq = ++loadSeq.current
    const next = moreAdminRows(limit)
    setMoreBusy(true)
    const { data, error, count } = await adminListFlags(open, next)
    if (seq !== loadSeq.current) return
    setMoreBusy(false)
    if (error) { console.error('Flags failed:', error); toast.error('Could not load more. Try again.'); return }
    setLimit(next)
    setTotal(Number.isFinite(count) ? count : null)
    setRows(data || [])
  }

  async function resolve(f) {
    setBusy(f.id)
    const { data, error } = await adminResolveFlag(f.id, note[f.id])
    setBusy(null)
    if (error) { toast.error(error.message || 'Could not resolve that. Try again.'); return }
    setRows(prev => prev.filter(x => x.id !== f.id))
    setTotal(t => (t === null ? t : Math.max(0, t - 1)))
    if (!data) toast('Someone already resolved that one')
    else toast.success('Flag resolved')
  }

  return (
    <div className="ad-panel">
      <div className="ad-toolbar">
        <OpenResolved label="Which flags" open={open} onChange={setOpen} />
      </div>
      <p className="ad-note">
        The database flags a listing when it goes live priced under half the median of five or more comparable live listings in its neighborhood, or with a photo another poster already uses. A flag is a prompt to look, not a verdict. A second live listing at the same address and unit is blocked outright and never reaches this list.
      </p>
      {rows !== null && !failed && total !== null && total > rows.length && total > ADMIN_PAGE - 1 && (
        <p className="ad-note">{cutNote({ shown: rows.length, total, noun: 'flags' })}</p>
      )}
      {rows === null ? (
        <PanelLoading />
      ) : failed ? (
        <PanelError what="the flags" onRetry={() => setAttempt(n => n + 1)} />
      ) : rows.length === 0 ? (
        open
          ? <EmptyState icon={CheckCircle2} tone="good" title="No open flags" text="Nothing needs a look right now. Past flags are under Resolved.">
              <Button variant="secondary" onClick={() => setOpen(false)}>See resolved flags</Button>
            </EmptyState>
          : <EmptyState icon={ClipboardList} tone="quiet" title="No resolved flags yet" text="A flag shows here once you mark it resolved.">
              <Button variant="secondary" onClick={() => setOpen(true)}>See open flags</Button>
            </EmptyState>
      ) : (
        <>
        <div className="ad-grid">
          {rows.map(f => (
            <Card key={f.id} padding="sm" className="ad-card">
              <div className="ad-card-head">
                <div>
                  <h2 className="ad-card-title">{f.address}</h2>
                  <div className="ad-card-sub">Listing {f.listing_status} · poster {f.poster_email || MISSING.toLowerCase()}</div>
                </div>
                <Button variant="text" size="sm" iconRight={ExternalLink} onClick={() => navigate('/listing/' + f.listing_id)}>
                  Open<span className="sr-only"> the listing at {f.address}</span>
                </Button>
              </div>
              <dl className="ad-facts">
                <Fact label="Why">{flagLabel(f.kind)}</Fact>
                {f.detail && <Fact label="Detail">{f.detail}</Fact>}
                <Fact label="Flagged">{new Date(f.created_at).toLocaleString()}</Fact>
                {f.resolved_at && <Fact label="Resolved">{resolvedText(f.resolved_at, f.resolution_note)}</Fact>}
              </dl>
              {!f.resolved_at && (
                <ResolveForm value={note[f.id]} busy={busy === f.id}
                  onChange={v => setNote(n => ({ ...n, [f.id]: v }))} onResolve={() => resolve(f)} />
              )}
            </Card>
          ))}
        </div>
        <ShowMore shown={rows.length} total={total} noun="flags" busy={moreBusy} onMore={showMore} />
        </>
      )}
    </div>
  )
}
