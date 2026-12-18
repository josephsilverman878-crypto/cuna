import { ADMIN_PAGE, moreAdminRows } from '../../lib/bigReads'
import { cutNote } from '../../lib/readAll'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check, ExternalLink, CheckCircle2, ClipboardList } from 'lucide-react'
import toast from 'react-hot-toast'
import { adminListFlags, adminResolveFlag } from '../../lib/listingFlags'
import { groupFlagsByRisk, reasonLabel, reasonWeight } from '../../lib/flagReview'
import { Badge, Button, Card, EmptyState, Field } from '../ui'
import AdminHolds from './AdminHolds'
import { PanelLoading, PanelError, OpenResolved, ShowMore, resolvedText, MISSING } from './shared'

// /admin → Flags: listings the database flagged as suspicious (price far
// below the area, photos reused from another poster, and any reason a later
// script adds), open or resolved. One card per listing, the riskiest first
// (src/lib/flagReview.js), each reason with its code. The only write is the
// existing admin_resolve_flag(), one reason at a time. Nothing here changes
// the Verified badge directly: listings_verified() reads the open flags.

const LEVEL = {
  high: { tone: 'danger', word: 'High risk' },
  medium: { tone: 'warning', word: 'Some risk' },
  low: { tone: 'neutral', word: 'Low risk' },
}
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
    const { data, error } = await adminResolveFlag(f.id, note[f.listing_id])
    setBusy(null)
    if (error) { toast.error(error.message || 'Could not resolve that. Try again.'); return }
    setRows(prev => prev.filter(x => x.id !== f.id))
    setTotal(t => (t === null ? t : Math.max(0, t - 1)))
    if (!data) toast('Someone already resolved that one')
    else toast.success('Flag resolved')
  }

  // Every open reason on one listing, one after another through the same
  // function. Stops at the first error and says so.
  async function resolveAll(group) {
    for (const f of group.flags) {
      if (f.resolved_at) continue
      setBusy(f.id)
      const { data, error } = await adminResolveFlag(f.id, note[group.listing_id])
      if (error) { setBusy(null); toast.error(error.message || 'Could not resolve that. Try again.'); return }
      setRows(prev => prev.filter(x => x.id !== f.id))
      if (data) setTotal(t => (t === null ? t : Math.max(0, t - 1)))
    }
    setBusy(null)
    toast.success('Flags resolved')
  }

  const groups = useMemo(() => groupFlagsByRisk(rows || []), [rows])

  return (
    <div className="ad-panel">
      {open && <AdminHolds />}
      <div className="ad-toolbar">
        <OpenResolved label="Which flags" open={open} onChange={setOpen} />
      </div>
      <p className="ad-note">
        The database flags a listing when it goes live priced under half the median of five or more comparable live listings in its neighborhood, or with a photo another poster already uses, and for any other reason its checks add. Listings with the most risk come first; each reason shows its code. A flag is a prompt to look, not a verdict. Any open flag already takes the Verified badge away. A second live listing at the same address and unit is blocked outright and never reaches this list.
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
          {groups.map(g => {
            const level = LEVEL[g.level]
            const openFlags = g.flags.filter(f => !f.resolved_at)
            return (
              <Card key={g.listing_id || g.flags[0].id} padding="sm" className="ad-card">
                <div className="ad-card-head">
                  <div>
                    <h2 className="ad-card-title">{g.address}</h2>
                    <div className="ad-card-sub">Listing {g.listing_status} · poster {g.poster_email || MISSING.toLowerCase()}</div>
                    {open && (
                      <div className="ad-badges">
                        <Badge tone={level.tone}>{level.word} · {g.score}</Badge>
                      </div>
                    )}
                  </div>
                  <Button variant="text" size="sm" iconRight={ExternalLink} onClick={() => navigate('/listing/' + g.listing_id)}>
                    Open<span className="sr-only"> the listing at {g.address}</span>
                  </Button>
                </div>
                <ul className="ad-reasons" aria-label="Reasons">
                  {g.flags.map(f => (
                    <li key={f.id} className="ad-reason">
                      <div className="ad-reason-text">
                        <span className="ad-reason-label">
                          {reasonLabel(f.kind, f.detail)} <code className="ad-code">{f.kind}</code>
                          {!f.resolved_at && <span className="ad-reason-weight"> +{reasonWeight(f)}</span>}
                        </span>
                        {f.detail && <span className="ad-reason-detail">{f.detail}</span>}
                        <span className="ad-reason-detail">
                          Flagged {new Date(f.created_at).toLocaleString()}
                          {f.resolved_at && <> · Resolved {resolvedText(f.resolved_at, f.resolution_note)}</>}
                        </span>
                      </div>
                      {!f.resolved_at && (
                        <Button variant="secondary" size="sm" icon={Check} loading={busy === f.id} disabled={busy !== null && busy !== f.id} onClick={() => resolve(f)}>
                          Resolve<span className="sr-only"> {reasonLabel(f.kind, f.detail)}</span>
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
                {openFlags.length > 0 && (
                  <form className="ad-resolve" onSubmit={e => { e.preventDefault(); resolveAll(g) }}>
                    <Field label="Resolution note" optional value={note[g.listing_id] || ''} maxLength={1000}
                      onChange={e => { const v = e.target.value; setNote(n => ({ ...n, [g.listing_id]: v })) }} />
                    {openFlags.length > 1 && (
                      <Button type="submit" variant="secondary" icon={Check} loading={busy !== null && openFlags.some(f => f.id === busy)} block>
                        Resolve all {openFlags.length}
                      </Button>
                    )}
                  </form>
                )}
              </Card>
            )
          })}
        </div>
        <ShowMore shown={rows.length} total={total} noun="flags" busy={moreBusy} onMore={showMore} />
        </>
      )}
    </div>
  )
}
