import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ExternalLink, CheckCircle2, ClipboardList } from 'lucide-react'
import toast from 'react-hot-toast'
import { adminConversationReports, adminResolveConversationReport, reportReasonLabel } from '../lib/messaging'
import { Button, Card, Badge, EmptyState } from './ui'
import { PanelLoading, PanelError, OpenResolved, Fact, ResolveForm, resolvedText, MISSING } from './AdminReports'

// /admin → Messages: reports filed on a conversation. Shows who reported
// whom, the listing, the reason, the reporter's own note and counts. It never
// shows what was written in the conversation: admin_conversation_reports()
// does not return message text, and no admin function does. Don't add one.
export default function AdminMessageReports() {
  const navigate = useNavigate()
  const [open, setOpen] = useState(true)
  const [rows, setRows] = useState(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [note, setNote] = useState({})
  const [busy, setBusy] = useState(null)

  useEffect(() => {
    let cancelled = false
    setRows(null)
    setFailed(false)
    adminConversationReports(open).then(({ data, error }) => {
      if (cancelled) return
      if (error) { console.error('Message reports failed:', error); setFailed(true) }
      setRows(Array.isArray(data) ? data : [])
    })
    return () => { cancelled = true }
  }, [open, attempt])

  async function resolve(r) {
    setBusy(r.id)
    const { error } = await adminResolveConversationReport(r.id, note[r.id])
    setBusy(null)
    if (error) { toast.error(error.message || 'Could not resolve that. Try again.'); return }
    setRows(prev => prev.filter(x => x.id !== r.id))
    toast.success('Report resolved')
  }

  return (
    <div className="ad-panel">
      <div className="ad-toolbar">
        <OpenResolved label="Which message reports" open={open} onChange={setOpen} />
      </div>
      <p className="ad-note">
        Reports on conversations. You see who was reported, the listing, the reason and counts. Message text is private to the two people in the conversation and is not shown here.
      </p>
      {rows === null ? (
        <PanelLoading />
      ) : failed ? (
        <PanelError what="the message reports" onRetry={() => setAttempt(n => n + 1)} />
      ) : rows.length === 0 ? (
        open
          ? <EmptyState icon={CheckCircle2} tone="good" title="No open message reports" text="Nobody is waiting on you. Past reports are under Resolved.">
              <Button variant="secondary" onClick={() => setOpen(false)}>See resolved reports</Button>
            </EmptyState>
          : <EmptyState icon={ClipboardList} tone="quiet" title="No resolved message reports yet" text="A report shows here once you mark it resolved.">
              <Button variant="secondary" onClick={() => setOpen(true)}>See open reports</Button>
            </EmptyState>
      ) : (
        <div className="ad-grid">
          {rows.map(r => {
            const openReports = Number(r.reported_open_reports) || 0
            return (
              <Card key={r.id} padding="sm" className="ad-card">
                <div className="ad-card-head">
                  <div>
                    <h2 className="ad-card-title">{r.reported_name || 'No name given'}</h2>
                    <div className="ad-card-sub">{r.reported_email || 'No email on file'}</div>
                    <div className="ad-badges">
                      <Badge>{r.reporter_side === 'renter' ? 'Poster' : 'Renter'}</Badge>
                      {openReports > 1 && <Badge tone="warning">{openReports} open reports</Badge>}
                      {r.closed && <Badge tone="danger">Conversation blocked</Badge>}
                    </div>
                  </div>
                  <Button variant="text" size="sm" iconRight={ExternalLink} onClick={() => navigate('/listing/' + r.listing_id)}>
                    Listing<span className="sr-only"> at {r.address}</span>
                  </Button>
                </div>
                <dl className="ad-facts">
                  <Fact label="Reason">{reportReasonLabel(r.reason)}</Fact>
                  {r.note && <Fact label="Reporter's note">{r.note}</Fact>}
                  <Fact label="About">{r.address}</Fact>
                  <Fact label="Reported by">{[r.reporter_name, r.reporter_email].filter(Boolean).join(' · ')}</Fact>
                  <Fact label="Filed">{new Date(r.created_at).toLocaleString()}</Fact>
                  <Fact label="Counts">
                    {r.message_count} messages in the conversation, {r.reported_message_count} from the reported person
                    {' · '}{r.reported_open_reports} open {Number(r.reported_open_reports) === 1 ? 'report' : 'reports'} against them
                  </Fact>
                  {r.status === 'resolved' && <Fact label="Resolved">{resolvedText(r.resolved_at, r.resolution_note)}</Fact>}
                </dl>
                {r.status === 'open' && (
                  <ResolveForm value={note[r.id]} busy={busy === r.id}
                    onChange={v => setNote(n => ({ ...n, [r.id]: v }))} onResolve={() => resolve(r)} />
                )}
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
