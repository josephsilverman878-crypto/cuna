import { useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { RefreshCw } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { aiRequest } from '../../lib/ai'
import { Button, Card, Badge, Field, Bone } from '../ui'

// /admin → AI → Neighborhood write-ups: write, rewrite, hide or show the
// assistant's summary for each neighborhood (admin_neighborhood_writeups,
// admin_set_writeup_hidden, 49-ai.sql). Writing one is one model call.
export default function AdminWriteups() {
  const [rows, setRows] = useState(null)
  const [missing, setMissing] = useState(false)
  const [failed, setFailed] = useState(false)
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(null)
  const [preview, setPreview] = useState(null)

  async function load() {
    const { data, error } = await supabase.rpc('admin_neighborhood_writeups')
    if (error) {
      const notApplied = error.code === 'PGRST202' || error.code === '42883'
      setMissing(notApplied)
      setFailed(!notApplied)
      if (!notApplied) console.error('Write-ups failed:', error)
    } else {
      setMissing(false)
      setFailed(false)
    }
    setRows(data || [])
  }
  useEffect(() => { load() }, [])

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const list = (rows || []).filter(r => !needle || r.name.toLowerCase().includes(needle) || r.borough.toLowerCase().includes(needle))
    return list.slice(0, 40)
  }, [rows, q])
  const written = (rows || []).filter(r => r.has_writeup).length

  async function write(r) {
    setBusy(r.slug)
    const res = await aiRequest('writeup', { slug: r.slug })
    setBusy(null)
    if (!res.ok) { toast.error(res.message || 'Could not write it. Try again.'); return }
    setPreview(res.output)
    if (res.output.saved) { toast.success(`Saved for ${r.name}`); load() }
    else toast.error(res.output.save_error === 'tables_missing' ? 'Written, but not saved: run 49-ai.sql first' : 'Written, but it could not be saved')
  }

  async function setHidden(r, hidden) {
    setBusy(r.slug)
    const { error } = await supabase.rpc('admin_set_writeup_hidden', { p_neighborhood: r.neighborhood_id, p_hidden: hidden })
    setBusy(null)
    if (error) { toast.error(error.message || 'Could not change it. Try again.'); return }
    toast.success(hidden ? 'Hidden from the page' : 'Shown on the page')
    load()
  }

  return (
    <Card padding="sm" className="ad-section">
      <h2 className="ad-section-title">Neighborhood write-ups</h2>
      <p className="ad-note">
        A short factual summary shown on a neighborhood's page, written from Cuna's data and labelled as Cuna's. Writing one makes one model call; opening a page makes none.
        {rows && !missing && !failed ? ` ${written} of ${rows.length} written.` : ''}
      </p>
      {rows === null ? (
        <div role="status" aria-label="Loading" className="ad-bones">
          <Bone height={44} radius={10} /><Bone width="60%" /><Bone width="72%" /><Bone width="48%" />
        </div>
      ) : missing ? (
        <p className="ad-note">The write-up table is not in the database yet. Run <strong>49-ai.sql</strong> in the Supabase SQL editor, then reload.</p>
      ) : failed ? (
        <div className="ad-resolve">
          <p className="ad-quiet">Cuna could not load the write-ups. Check your connection, then try again.</p>
          <div className="ad-buttons">
            <Button variant="secondary" size="sm" icon={RefreshCw} onClick={() => { setRows(null); load() }}>Try again</Button>
          </div>
        </div>
      ) : rows.length === 0 ? (
        <p className="ad-quiet">No neighborhoods are in the database yet, so there is nothing to write about.</p>
      ) : (
        <>
          <Field label="Find a neighborhood" type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Astoria, Brooklyn" />
          {shown.length === 0 && (
            <div className="ad-resolve">
              <p className="ad-quiet">No neighborhood matches "{q.trim()}".</p>
              <div className="ad-buttons"><Button variant="secondary" size="sm" onClick={() => setQ('')}>Clear the search</Button></div>
            </div>
          )}
          <div>
            {shown.map(r => (
              <div key={r.slug} className="ad-wu-row">
                <div className="ad-wu-name">
                  <strong>{r.name}</strong>
                  <div className="ad-wu-meta">
                    <span>{r.borough}</span>
                    {!r.has_writeup ? <Badge>Not written</Badge> : r.hidden ? <Badge tone="warning">Hidden</Badge> : <Badge tone="success">On the page</Badge>}
                    {r.generated_at && <span>{new Date(r.generated_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>}
                  </div>
                </div>
                <div className="ad-buttons">
                  <Button variant="secondary" size="sm" loading={busy === r.slug} onClick={() => write(r)}>
                    {busy === r.slug ? 'Working' : r.has_writeup ? 'Rewrite' : 'Write'}
                    <span className="sr-only"> the write-up for {r.name}</span>
                  </Button>
                  {r.has_writeup && (
                    <Button variant="text" size="sm" disabled={busy === r.slug} onClick={() => setHidden(r, !r.hidden)}>
                      {r.hidden ? 'Show' : 'Hide'}<span className="sr-only"> the write-up for {r.name}</span>
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
          {rows.length > shown.length && !q && (
            <p className="ad-quiet">Showing the first {shown.length}. Type a name to find the rest.</p>
          )}
        </>
      )}
      {preview && (
        <div className="ad-wu-preview" role="status">
          <strong className="ad-stat-label">{preview.name}{preview.fallback ? ' (plain facts: the wording check failed twice)' : ''}</strong>
          <p>{preview.body}</p>
        </div>
      )}
    </Card>
  )
}
