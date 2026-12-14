import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AI_ACTIONS_ENABLED } from '../lib/ai'
import { listAiActions } from '../lib/aiActions'
import { Button, Card } from './ui'

// Profile → "What Cuna did for you" (AI phase 5, item 5.3). Every
// action Cuna carried out after a confirmation, newest first.
const KIND = { save_listing: 'Saved a listing', save_search: 'Saved a search', tour_request: 'Sent a tour request' }

export default function AssistantActivity() {
  const [rows, setRows] = useState(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!AI_ACTIONS_ENABLED) return
    let cancelled = false
    listAiActions().then(({ data, error }) => {
      if (cancelled) return
      // A failed read says so; it must not look like "Nothing yet".
      setFailed(Boolean(error))
      setRows(error ? [] : data || [])
    })
    return () => { cancelled = true }
  }, [attempt])
  if (!AI_ACTIONS_ENABLED || rows === null) return null
  return (
    <Card className="ac-card">
      <div>
        <h2 className="ac-h">What Cuna did for you</h2>
        <p className="ac-sub">Cuna only acts when you tap Confirm. Each time it does, it is listed here.</p>
      </div>
      {failed ? (
        <div className="ac-foot" role="alert">
          <span className="ac-sub">This list did not load.</span>
          <Button variant="text" size="sm" onClick={() => setAttempt(n => n + 1)}>Try again</Button>
        </div>
      ) : rows.length === 0 ? (
        <p className="ac-sub">Nothing yet.</p>
      ) : (
        <ul className="ac-activity">
          {rows.map(r => (
            <li key={r.id}>
              <div className="ac-activity-kind">{KIND[r.kind] || r.kind}</div>
              <div className="ac-activity-what">{r.summary}</div>
              <div className="ac-activity-when">
                {new Date(r.created_at).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' })}
                {r.listing_id && <> · <Link to={`/listing/${r.listing_id}`}>View listing</Link></>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
