import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Lock, AlertTriangle, RefreshCw, MapPin, BedDouble, Wallet, Search } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { demandBuckets } from '../lib/demand'
import { bedsLabel } from '../lib/landingContent'
import { DEST } from '../lib/nav'
import PageHeader from '../components/shell/PageHeader'
import { useShell } from '../components/shell/ShellContext'
import { Button, Card, EmptyState, Bone } from '../components/ui'
import '../styles/pages/poster.css'

// One line of a section: the name, the count, and a bar as long as its share
// of the biggest count in that section.
function Bar({ label, sub, count, max }) {
  // The bar's length is data, so it is the one inline style on this page.
  const width = { '--pd-bar': `${Math.max(4, Math.round((count / max) * 100))}%` }
  return (
    <li className="pd-bar">
      <div className="pd-bar-text">
        <div className="pd-bar-label">{label}</div>
        {sub && <div className="pd-bar-sub">{sub}</div>}
      </div>
      <div className="pd-bar-count">{count}<span className="sr-only"> saved searches</span></div>
      <div className="pd-bar-track" aria-hidden="true"><div className="pd-bar-fill" style={width} /></div>
    </li>
  )
}

function Section({ title, icon: Icon, rows, labelOf, subOf }) {
  const max = Math.max(1, ...rows.map(r => r.count))
  return (
    <Card as="section" className="pd-stack" aria-label={title}>
      <h2 className="pd-h2 pd-h2-icon"><Icon size={18} aria-hidden="true" /> {title}</h2>
      {rows.length === 0 ? (
        <p className="pd-note">Nothing to show yet. A line appears here once 3 or more saved searches match it.</p>
      ) : (
        <ul className="pd-bars">
          {rows.map((r, i) => <Bar key={i} label={labelOf(r)} sub={subOf?.(r)} count={r.count} max={max} />)}
        </ul>
      )}
    </Card>
  )
}

// /demand: what renters are looking for, as counts of saved searches by
// neighborhood, bedrooms and price band. The database returns only buckets
// with 3 or more searches and nothing about who is searching. Verified
// posters only.
export default function Demand() {
  const { profile } = useAuth()
  const navigate = useNavigate()
  const { side } = useShell()
  const [data, setData] = useState(undefined)   // undefined while loading, null when it cannot be shown

  function load() {
    if (!profile?.verified) { setData(null); return }
    setData(undefined)
    demandBuckets().then(({ data: d, error }) => {
      if (error) { console.error('demand_buckets failed:', error); setData(null); return }
      setData(d?.error ? null : d)
    })
  }
  useEffect(() => { load() }, [profile?.verified]) // eslint-disable-line react-hooks/exhaustive-deps

  const nothingYet = data && !(data.neighborhoods || []).length && !(data.bedrooms || []).length && !(data.price_bands || []).length

  return (
    <div className="pd-page">
      <PageHeader title={DEST.demand.label} subtitle="What renters and buyers are saving searches for" back={!side} fallback={DEST.dashboard.path} />

      <div className="pd-body pd-body-wide">
        {data === undefined ? (
          <div className="pd-demand" role="status" aria-label="Loading demand">
            {[0, 1, 2].map(i => (
              <Card key={i} className="pd-stack" aria-hidden="true">
                <Bone width="44%" height={18} />
                <Bone width="80%" /><Bone height={6} radius={999} />
                <Bone width="66%" /><Bone height={6} radius={999} />
                <Bone width="72%" /><Bone height={6} radius={999} />
              </Card>
            ))}
          </div>
        ) : data === null ? (
          profile?.verified ? (
            <EmptyState icon={AlertTriangle} tone="alert" title="We could not load demand" text="Check your connection and try again.">
              <Button variant="secondary" icon={RefreshCw} onClick={load}>Try again</Button>
            </EmptyState>
          ) : (
            <EmptyState icon={Lock} tone="quiet" title="Demand opens once you are verified" text="We are still checking your license. After that you can see what people are searching for, by neighborhood, bedrooms and budget.">
              <Button variant="secondary" onClick={() => navigate(DEST.profile.path)}>View status</Button>
            </EmptyState>
          )
        ) : nothingYet ? (
          <EmptyState icon={Search} title="Not enough searches yet" text="Demand fills in as people save searches on Cuna. A line appears once 3 or more saved searches match it, and nothing here says who is searching.">
            <Button variant="secondary" onClick={() => navigate(DEST.dashboard.path)}>Back to {DEST.dashboard.label}</Button>
          </EmptyState>
        ) : (
          <>
            <p className="pd-text">
              {data.total_saved_searches} saved search{data.total_saved_searches === 1 ? '' : 'es'} on Cuna. A line is shown only once 3 or more searches match it, and nothing here says who is searching.
            </p>
            <div className="pd-demand">
              <Section title="Neighborhoods" icon={MapPin} rows={data.neighborhoods || []} labelOf={r => r.name} subOf={r => r.borough} />
              <Section title="Bedrooms" icon={BedDouble} rows={data.bedrooms || []} labelOf={r => bedsLabel(r.beds_min)} />
              <Section title="Budget" icon={Wallet} rows={data.price_bands || []} labelOf={r => r.band} subOf={r => (r.listing_type === 'sale' ? 'Buying' : 'Renting')} />
            </div>
          </>
        )}
      </div>
    </div>
  )
}
