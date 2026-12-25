import { useEffect, useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { fetchDofMarket, cunaListingMedians, prettyDofName, DOF_GROUP_LABELS, BOROUGH_NAMES, BOROUGH_DIGITS, MIN_RECORDS } from '../lib/market'
import { money } from '../lib/listingTypes'
import { PAGE_META } from '../lib/landingContent'
import { Button, Card, Chip, Field, Bone } from '../components/ui'
import PublicPage, { InlineError, LinesSkeleton } from '../components/public/PublicPage'

// /market: medians and counts by neighborhood from two sources only: NYC
// Department of Finance recorded sales (last 12 months) and the listings
// on Cuna right now. Every figure says where it comes from and as of when;
// anything resting on fewer than 10 records is not shown at all.
const GROUPS = Object.entries(DOF_GROUP_LABELS)   // [['houses', '1–3 family houses'], ...]

// One figure in the recorded-sales table. On a phone the table stacks and
// the column name is shown beside the figure (data-label); an empty cell
// is left out there.
function SaleCell({ label, v }) {
  if (!v) return <td data-label={label} className="is-empty"><span className="pp-cell-none" aria-hidden="true">–</span><span className="sr-only">Not enough sales</span></td>
  return (
    <td data-label={label}>
      <span className="pp-cell-main">{money(v.median)}</span>
      <span className="pp-cell-sub">{v.n} sales</span>
    </td>
  )
}

export default function Market() {
  const [borough, setBorough] = useState('3')
  const [q, setQ] = useState('')
  const [dof, setDof] = useState(undefined)
  const [cuna, setCuna] = useState(undefined)
  const [dofTry, setDofTry] = useState(0)
  const [cunaTry, setCunaTry] = useState(0)

  useEffect(() => { document.title = PAGE_META['/market'].title }, [])

  useEffect(() => {
    let cancelled = false
    setDof(undefined)
    fetchDofMarket(borough).then(d => { if (!cancelled) setDof(d) }).catch(err => { console.error(err); if (!cancelled) setDof(null) })
    return () => { cancelled = true }
  }, [borough, dofTry])

  useEffect(() => {
    let cancelled = false
    setCuna(undefined)
    cunaListingMedians().then(c => { if (!cancelled) setCuna(c) }).catch(err => { console.error(err); if (!cancelled) setCuna(null) })
    return () => { cancelled = true }
  }, [cunaTry])

  const needle = q.trim().toLowerCase()

  const table = useMemo(() => {
    if (!dof?.rows) return []
    const byHood = {}
    dof.rows.forEach(r => {
      const h = (byHood[r.neighborhood] ||= { neighborhood: r.neighborhood, borough: r.borough, houses: null, coops: null, condos: null })
      h[r.group] = { n: r.n, median: r.median }
    })
    return Object.values(byHood)
      .filter(h => !needle || h.neighborhood.toLowerCase().includes(needle))
      .sort((a, b) => a.neighborhood.localeCompare(b.neighborhood))
  }, [dof, needle])

  const cunaRows = (cuna?.rows || []).filter(r => !needle || r.neighborhood.toLowerCase().includes(needle))
    .filter(r => !borough || BOROUGH_DIGITS[r.borough] === borough || !BOROUGH_DIGITS[r.borough])

  // Three plain figures for the top of the page, counted from what is shown.
  const salesCounted = table.reduce((sum, h) => sum + (h.houses?.n || 0) + (h.coops?.n || 0) + (h.condos?.n || 0), 0)
  const boroughName = BOROUGH_NAMES[borough]

  return (
    <PublicPage title="Market" subtitle="Medians by neighborhood, from public records and Cuna" width="wide">
      <div className="pp-tools">
        <div className="pp-chips pp-chips-scroll" role="group" aria-label="Borough">
          {Object.entries(BOROUGH_NAMES).map(([d, name]) => (
            <Chip key={d} selected={borough === d} onClick={() => setBorough(d)}>{name}</Chip>
          ))}
        </div>
        <div className="pp-search">
          <Field label="Find a neighborhood" type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Park Slope, Harlem..." autoComplete="off" />
          <Search size={17} className="pp-search-icon" aria-hidden="true" />
        </div>
      </div>

      <dl className="pp-stats pp-stats-plain" aria-label={`${boroughName} at a glance`}>
        <div className="pp-stat">
          <dt>Neighborhoods with recorded sales{needle ? ' (matching)' : ''}</dt>
          <dd>{dof === undefined ? <Bone width={56} height={24} /> : dof === null ? '–' : table.length.toLocaleString('en-US')}</dd>
        </div>
        <div className="pp-stat">
          <dt>Recorded sales counted, last 12 months</dt>
          <dd>{dof === undefined ? <Bone width={72} height={24} /> : dof === null ? '–' : salesCounted.toLocaleString('en-US')}</dd>
        </div>
        <div className="pp-stat">
          <dt>Live listings on Cuna, all boroughs</dt>
          <dd>{cuna === undefined ? <Bone width={48} height={24} /> : cuna === null ? '–' : Number(cuna.total || 0).toLocaleString('en-US')}</dd>
        </div>
      </dl>

      <Card as="section" className="pp-card" aria-labelledby="market-sales">
        <h2 className="pp-h2" id="market-sales">Recorded sales, last 12 months</h2>
        <p className="pp-muted">
          Median recorded sale price and the number of sales in {boroughName}, by the Department of Finance’s own neighborhood names.
          {dof?.window ? ` Sales from ${dof.window.from} through ${dof.window.to || 'the latest filing'}.` : ''} A neighborhood is listed only with {MIN_RECORDS} or more sales in that column.
        </p>
        {dof === undefined ? (
          <LinesSkeleton lines={5} />
        ) : dof === null ? (
          <InlineError text="NYC Open Data did not answer. Try again in a minute." onRetry={() => setDofTry(n => n + 1)} />
        ) : table.length === 0 ? (
          <p className="pp-muted">
            {needle ? `No neighborhood in ${boroughName} matches “${q.trim()}”. ` : `No neighborhood in ${boroughName} has ${MIN_RECORDS} or more recorded sales yet. `}
            {needle && <Button variant="text" size="sm" onClick={() => setQ('')}>Clear the search</Button>}
          </p>
        ) : (
          <table className="pp-table pp-table-stack">
            <thead>
              <tr>
                <th scope="col">Neighborhood</th>
                {GROUPS.map(([key, label]) => <th key={key} scope="col">{label}</th>)}
              </tr>
            </thead>
            <tbody>
              {table.map(h => (
                <tr key={h.neighborhood}>
                  <th scope="row">{prettyDofName(h.neighborhood)}</th>
                  {GROUPS.map(([key, label]) => <SaleCell key={key} label={label} v={h[key]} />)}
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="pp-source">
          Source: {dof?.source || 'NYC Department of Finance Rolling Sales (NYC Open Data usep-8jbt)'}. Sales under $100,000 are left out as non-market transfers. Co-op sales reach this file only when they are recorded.
        </p>
      </Card>

      <Card as="section" className="pp-card" aria-labelledby="market-cuna">
        <h2 className="pp-h2" id="market-cuna">On Cuna right now</h2>
        <p className="pp-muted">
          Median asking price of live Cuna listings by neighborhood{cuna?.asOf ? `, as of ${cuna.asOf}` : ''}. Shown once a neighborhood has {MIN_RECORDS} or more live listings of a kind.
        </p>
        {cuna === undefined ? (
          <LinesSkeleton lines={4} />
        ) : cuna === null ? (
          <InlineError text="Cuna's listings did not load." onRetry={() => setCunaTry(n => n + 1)} />
        ) : cunaRows.length === 0 ? (
          <p className="pp-muted">
            Not enough live listings yet for a median here ({cuna.total} live listing{cuna.total === 1 ? '' : 's'} on Cuna in all).
          </p>
        ) : (
          <table className="pp-table pp-table-stack">
            <thead>
              <tr><th scope="col">Neighborhood</th><th scope="col">Kind</th><th scope="col">Median asking</th></tr>
            </thead>
            <tbody>
              {cunaRows.map(r => (
                <tr key={`${r.neighborhood}|${r.listing_type}`}>
                  <th scope="row">{r.neighborhood}<span className="pp-cell-sub">{r.borough}</span></th>
                  <td data-label="Kind" className="pp-td-left">{r.listing_type === 'sale' ? 'For sale' : 'For rent'}</td>
                  <td data-label="Median asking">
                    <span className="pp-cell-main">{money(r.median)}{r.listing_type === 'sale' ? '' : '/mo'}</span>
                    <span className="pp-cell-sub">{r.n} listings</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="pp-source">Source: Cuna listings marked Active, read live.</p>
      </Card>
    </PublicPage>
  )
}
