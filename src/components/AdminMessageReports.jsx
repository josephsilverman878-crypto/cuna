import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check, ExternalLink, CheckCircle2, ClipboardList } from 'lucide-react'
import EmptyState from './EmptyState'
import toast from 'react-hot-toast'
import { adminConversationReports, adminResolveConversationReport, reportReasonLabel } from '../lib/messaging'

// /admin → Messages: reports filed on a conversation. Shows who reported
// whom, the listing, the reason, the reporter's own note and counts. It never
// shows what was written in the conversation: admin_conversation_reports()
// does not return message text, and no admin function does. Don't add one.
export default function AdminMessageReports() {
  const navigate = useNavigate()
  const [open, setOpen] = useState(true)
  const [rows, setRows] = useState(null)
  const [note, setNote] = useState({})
  const [busy, setBusy] = useState(null)

  useEffect(() => {
    let cancelled = false
    setRows(null)
    adminConversationReports(open).then(({ data, error }) => {
      if (cancelled) return
      if (error) { console.error('Message reports failed:', error); toast.error('Could not load message reports') }
      setRows(Array.isArray(data) ? data : [])
    })
    return () => { cancelled = true }
  }, [open])

  async function resolve(r) {
    setBusy(r.id)
    const { error } = await adminResolveConversationReport(r.id, note[r.id])
    setBusy(null)
    if (error) { toast.error(error.message || 'Could not resolve'); return }
    setRows(prev => prev.filter(x => x.id !== r.id))
    toast.success('Resolved')
  }

  const pill = (on) => ({
    padding: '8px 16px', borderRadius: '20px', fontSize: '13px', fontWeight: 500,
    background: on ? 'var(--terracotta)' : 'var(--white)', color: on ? 'white' : 'var(--warm-gray)',
    border: 'none', cursor: 'pointer', boxShadow: 'var(--shadow-sm)',
  })
  const dim = { color: 'var(--warm-gray)' }

  return (
    <div>
      <p style={{ fontSize: '12px', color: 'var(--warm-gray)', lineHeight: 1.5, marginBottom: '14px' }}>
        Reports on conversations. You see who was reported, the listing, the reason and counts. Message text is private to the two people in the conversation and is not shown here.
      </p>
      <div style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
        <button onClick={() => setOpen(true)} style={pill(open)}>Open</button>
        <button onClick={() => setOpen(false)} style={pill(!open)}>Resolved</button>
      </div>
      {rows === null ? (
        <div className="center" style={{ padding: '40px' }}><div className="spinner" /></div>
      ) : rows.length === 0 ? (
        open
          ? <EmptyState icon={CheckCircle2} tone="good" text="No open message reports." />
          : <EmptyState icon={ClipboardList} tone="quiet" text="No resolved message reports yet." />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {rows.map(r => (
            <div key={r.id} className="card" style={{ padding: '20px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', alignItems: 'flex-start' }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: '16px' }}>{r.reported_name || 'Unnamed'} <span style={{ ...dim, fontWeight: 400, fontSize: '13px' }}>({r.reporter_side === 'renter' ? 'poster' : 'renter'})</span></div>
                  <div style={{ fontSize: '12px', ...dim }}>{r.reported_email || '—'}</div>
                </div>
                <button onClick={() => navigate('/listing/' + r.listing_id)} className="btn-ghost" style={{ padding: '6px 8px', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
                  Listing <ExternalLink size={12} />
                </button>
              </div>
              <div style={{ borderTop: '1px solid var(--sand-dark)', marginTop: '12px', paddingTop: '12px', fontSize: '13px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <div><span style={dim}>Reason </span><strong>{reportReasonLabel(r.reason)}</strong></div>
                {r.note && <div><span style={dim}>Reporter's note </span>{r.note}</div>}
                <div><span style={dim}>About </span>{r.address}</div>
                <div><span style={dim}>Reported by </span>{r.reporter_name || '—'} · {r.reporter_email || '—'} · {new Date(r.created_at).toLocaleString()}</div>
                <div>
                  <span style={dim}>Counts </span>
                  {r.message_count} messages in the conversation, {r.reported_message_count} from the reported person
                  {' · '}{r.reported_open_reports} open {Number(r.reported_open_reports) === 1 ? 'report' : 'reports'} against them
                  {r.closed ? ' · conversation blocked' : ''}
                </div>
                {r.status === 'resolved' && (
                  <div><span style={dim}>Resolved </span>{r.resolved_at ? new Date(r.resolved_at).toLocaleString() : ''}{r.resolution_note ? ` — ${r.resolution_note}` : ''}</div>
                )}
              </div>
              {r.status === 'open' && (
                <div style={{ marginTop: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <input placeholder="Resolution note (optional)" value={note[r.id] || ''} maxLength={1000}
                    onChange={e => setNote(n => ({ ...n, [r.id]: e.target.value }))} style={{ padding: '10px 12px', fontSize: '14px' }} />
                  <button className="btn-primary" onClick={() => resolve(r)} disabled={busy === r.id}
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', opacity: busy === r.id ? 0.7 : 1 }}>
                    <Check size={16} /> {busy === r.id ? 'Resolving…' : 'Mark resolved'}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
