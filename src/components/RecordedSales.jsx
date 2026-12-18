import { useEffect, useState } from 'react'
import { Landmark } from 'lucide-react'
import { money } from '../lib/listingTypes'
import { Button } from './ui'
import '../styles/pages/listing.css'

// Recorded sales for the building's tax lot, from NYC public records only
// (DOF Rolling Sales + ACRIS, through /api/recorded-sales). Shown on sale
// listing pages that carry a BBL. Co-op sales usually do not appear in
// these records; the note below says so instead of pretending.
export default function RecordedSales({ bbl, propertyType }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(false)
  // 404: the server only looks up lots that have a home on Cuna. Nothing to
  // show, and trying again cannot change that.
  const [none, setNone] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!bbl) return
    let cancelled = false
    setError(false)
    setNone(false)
    fetch(`/api/recorded-sales?bbl=${encodeURIComponent(bbl)}`)
      .then(r => {
        if (r.status === 404) { if (!cancelled) setNone(true); return null }
        return r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))
      })
      .then(d => { if (!cancelled && d) setData(d) })
      .catch(err => { console.error('Recorded sales failed:', err); if (!cancelled) setError(true) })
    return () => { cancelled = true }
  }, [bbl, attempt])

  if (!bbl || none) return null

  // One list: DOF rows first (they carry the unit), then ACRIS deeds not
  // already covered by a DOF row on the same date and price.
  const rows = []
  if (data) {
    const seen = new Set()
    for (const s of data.dof || []) { rows.push(s); seen.add(`${s.date}|${s.price}`) }
    for (const s of data.acris || []) { if (!seen.has(`${s.date}|${s.price}`)) rows.push(s) }
    rows.sort((a, b) => (b.date || '').localeCompare(a.date || ''))
  }
  const asOf = data ? [data.dof_as_of, data.acris_as_of].filter(Boolean).sort().pop() : null

  const day = (iso) => new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })

  return (
    <div className="ld-block">
      <h3 className="ld-h3"><Landmark size={15} aria-hidden="true" /> Recorded sales in this building</h3>
      {error ? (
        <div className="ld-retry" role="alert">
          <p className="ld-muted">We could not load the city's sales records.</p>
          <Button variant="text" size="sm" onClick={() => setAttempt(a => a + 1)}>Try again</Button>
        </div>
      ) : !data ? (
        <div role="status" aria-label="Checking NYC records" className="ld-lines">
          <div className="skeleton ld-line-sk" /><div className="skeleton ld-line-sk" /><div className="skeleton ld-line-sk" />
        </div>
      ) : rows.length === 0 ? (
        <p className="ld-muted">No recorded sales found for this lot in the city's records.</p>
      ) : (
        <ul className="ld-table">
          {rows.slice(0, 12).map((s, i) => (
            <li key={`${s.source}-${s.date}-${s.price}-${i}`} className="ld-table-row">
              <span className="ld-table-main">
                {s.date ? day(s.date) : 'Date not recorded'}
                {s.unit ? <span className="ld-table-sub"> · unit {s.unit}</span> : null}
              </span>
              <strong className="ld-table-end">{Number.isFinite(Number(s.price)) ? money(s.price) : 'Price not recorded'}</strong>
            </li>
          ))}
          {rows.length > 12 && (
            <li className="ld-table-row ld-table-note">Showing the 12 most recent of {rows.length}.</li>
          )}
        </ul>
      )}
      <p className="ld-fine">
        Source: NYC Department of Finance (Rolling Sales and ACRIS), via NYC Open Data{asOf ? `, as of ${day(asOf)}` : ''}.
        Whole-building transfers appear alongside unit sales.
        {propertyType === 'coop' ? ' Co-op sales are share transfers and often are not in these records, so a short or empty list here is normal for a co-op.' : ''}
      </p>
    </div>
  )
}
