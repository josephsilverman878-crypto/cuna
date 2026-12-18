import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check, ExternalLink, X } from 'lucide-react'
import toast from 'react-hot-toast'
import { adminListHolds, adminDecideHold, isMissingFunction } from '../../lib/listingFlags'
import { reasonLabel } from '../../lib/flagReview'
import { priceText } from '../../lib/listingTypes'
import { Badge, Button, Card, ConfirmDialog, Field } from '../ui'
import { MISSING } from './shared'

// /admin -> Flags, at the top: listings waiting for a check before they go
// live (68-no-fake-listings.sql: listing_review_holds). One card per hold
// with the reasons, any open flags and the description, and two buttons:
// Approve (admin_decide_hold(..., true): the listing goes Active if it can)
// and Refuse (it stays off market and can never go live; asked first).
// Before 68 is applied the function does not exist and this renders nothing.
// It writes only through admin_decide_hold().
export default function AdminHolds() {
  const navigate = useNavigate()
  const [rows, setRows] = useState(null)
  const [missing, setMissing] = useState(false)
  const [failed, setFailed] = useState(false)
  const [note, setNote] = useState({})
  const [busy, setBusy] = useState(null)
  const [refusing, setRefusing] = useState(null)
  const seqRef = useRef(0)

  useEffect(() => {
    const seq = ++seqRef.current
    adminListHolds(true).then(({ data, error }) => {
      if (seq !== seqRef.current) return
      if (error) {
        if (isMissingFunction(error)) setMissing(true)
        else { console.error('Holds failed:', error); setFailed(true) }
        setRows([])
        return
      }
      setRows(data || [])
    })
    return () => { seqRef.current += 1 }
  }, [])

  async function decide(hold, approve) {
    setBusy(hold.id)
    const { data, error } = await adminDecideHold(hold.id, approve, note[hold.id])
    setBusy(null)
    setRefusing(null)
    if (error) { toast.error(error.message || 'Could not save that. Try again.'); return }
    setRows(prev => prev.filter(r => r.id !== hold.id))
    if (data === 'live') toast.success('Approved. The listing is live.')
    else if (data === 'kept_off_market') toast('Approved, but the listing stays off market (no photos, the poster is not verified, or its address is live elsewhere).', { duration: 8000 })
    else toast.success('Refused. The listing stays off market.')
  }

  if (missing || rows === null) return null
  if (failed) return <p className="ad-note">The listings waiting for a check did not load. Reload the page to try again.</p>
  if (rows.length === 0) return null

  return (
    <section className="ad-section" aria-labelledby="ad-holds-title">
      <h2 id="ad-holds-title" className="ad-section-title">Waiting for a check ({rows.length})</h2>
      <p className="ad-note">
        These listings are off market until you decide. Approve puts the listing live if it has photos, its poster is still verified and no other live listing has its address. Refuse keeps it off market for good.
      </p>
      <div className="ad-grid">
        {rows.map(h => (
          <Card key={h.id} padding="sm" className="ad-card">
            <div className="ad-card-head">
              <div>
                <h3 className="ad-card-title">{h.address}</h3>
                <div className="ad-card-sub">
                  {h.price ? priceText({ price: h.price, listing_type: h.listing_type }) : MISSING} · poster {h.poster_email || MISSING.toLowerCase()}
                </div>
                <div className="ad-badges">
                  <Badge tone="warning">Waiting since {new Date(h.created_at).toLocaleString()}</Badge>
                  {h.poster_verified === false && <Badge tone="danger">Poster not verified</Badge>}
                </div>
              </div>
              <Button variant="text" size="sm" iconRight={ExternalLink} onClick={() => navigate('/listing/' + h.listing_id)}>
                Open<span className="sr-only"> the listing at {h.address}</span>
              </Button>
            </div>
            <ul className="ad-reasons" aria-label="Reasons">
              {(h.reasons || []).map(r => (
                <li key={r} className="ad-reason">
                  <span className="ad-reason-label">{reasonLabel(r)} <code className="ad-code">{r}</code></span>
                </li>
              ))}
              {(h.open_flags || []).map(k => (
                <li key={'flag:' + k} className="ad-reason">
                  <span className="ad-reason-label">Open flag: {reasonLabel(k)} <code className="ad-code">{k}</code></span>
                </li>
              ))}
            </ul>
            {h.description && <p className="ad-reason-detail">{h.description}</p>}
            <form className="ad-resolve" onSubmit={e => { e.preventDefault(); decide(h, true) }}>
              <Field label="Note" optional value={note[h.id] || ''} maxLength={500}
                onChange={e => { const v = e.target.value; setNote(n => ({ ...n, [h.id]: v })) }} />
              <Button type="submit" variant="primary" icon={Check} loading={busy === h.id} disabled={busy !== null && busy !== h.id} block>
                Approve
              </Button>
              <Button type="button" variant="secondary" icon={X} disabled={busy !== null} onClick={() => setRefusing(h)} block>
                Refuse
              </Button>
            </form>
          </Card>
        ))}
      </div>
      <ConfirmDialog
        open={Boolean(refusing)}
        title="Refuse this listing?"
        message="It stays off market and its poster can never put it live. This cannot be undone here."
        confirmLabel="Refuse listing"
        loading={Boolean(refusing) && busy === refusing?.id}
        onConfirm={() => refusing && decide(refusing, false)}
        onCancel={() => setRefusing(null)}
      />
    </section>
  )
}
