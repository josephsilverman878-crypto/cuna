import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Building2, Home, SearchX } from 'lucide-react'
import { buildingFacts, buildingListings, isValidBbl } from '../lib/building'
import { useShell } from '../components/shell'
import { Card, EmptyState, Bone, ListingListSkeleton } from '../components/ui'
import PublicPage, { PageError, InlineError, useNextStep } from '../components/public/PublicPage'
import HomesGrid from '../components/public/HomesGrid'
import { useSaves } from '../components/public/useSaves'
import RecordedSales from '../components/RecordedSales'
import PastListings from '../components/PastListings'
import { buildingPageTitle } from '../lib/pageTitles'

// /building/:bbl: one tax lot: facts from PLUTO, every Cuna listing in it
// (live and past) and the recorded sales. Public, works signed out.
const FAILED = 'failed'

function Fact({ label, value }) {
  if (!value) return null
  return <div className="pp-stat"><dt>{label}</dt><dd>{value}</dd></div>
}

export default function Building() {
  const { bbl } = useParams()
  const { chrome } = useShell()
  const next = useNextStep()
  const saves = useSaves()
  const valid = isValidBbl(bbl)
  const [facts, setFacts] = useState(undefined)       // undefined loading, null no record, FAILED, or the facts
  const [listings, setListings] = useState(undefined) // undefined loading, FAILED, or the rows
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    setFacts(undefined)
    setListings(undefined)
    if (!valid) { setFacts(null); setListings([]); return }
    buildingFacts(bbl).then(f => { if (!cancelled) setFacts(f) }).catch(err => { console.error('PLUTO failed:', err); if (!cancelled) setFacts(FAILED) })
    buildingListings(bbl).then(({ data, error }) => {
      if (cancelled) return
      if (error) { console.error('Building listings failed:', error); setListings(FAILED); return }
      setListings(data || [])
    }).catch(err => { console.error('Building listings failed:', err); if (!cancelled) setListings(FAILED) })
    return () => { cancelled = true }
  }, [bbl, valid, attempt])

  const retry = () => setAttempt(n => n + 1)

  // The tab's title: the building's address, once the city's record is read.
  const tabTitle = buildingPageTitle(facts && facts !== FAILED ? facts : null)
  useEffect(() => { if (tabTitle) document.title = tabTitle }, [tabTitle])

  if (!valid) {
    return (
      <PublicPage title="Building" heading="hidden">
        <EmptyState icon={SearchX} tone="quiet" title="We could not find that building" text="The link may be wrong. Every Cuna links to its building page.">
          <Link className="btn-primary" to={next.home.to}>{next.home.label}</Link>
        </EmptyState>
      </PublicPage>
    )
  }

  if (facts === undefined) {
    return (
      <PublicPage title="Building" heading="hidden" width="wide">
        <Card className="pp-card" aria-hidden="true">
          <Bone width="30%" height={12} /><Bone width="60%" height={30} /><Bone width="40%" />
          <div className="pp-stats"><Bone height={64} radius={12} /><Bone height={64} radius={12} /><Bone height={64} radius={12} /></div>
        </Card>
        <ListingListSkeleton count={3} size="compact" layout="grid" />
      </PublicPage>
    )
  }

  if (facts === FAILED && listings === FAILED) {
    return (
      <PublicPage title="Building" heading="hidden">
        <PageError title="This building did not load" text="The city's records and the Cunas here did not answer. Try again in a minute." onRetry={retry} />
      </PublicPage>
    )
  }

  const known = facts && facts !== FAILED ? facts : null
  const Name = chrome ? 'h2' : 'h1'
  const count = Array.isArray(listings) ? listings.length : null

  return (
    <PublicPage title={known?.address || 'Building'} heading={known ? false : 'hidden'} width="wide">
      {facts === FAILED ? (
        <Card><InlineError text="The city's building record did not load. NYC Open Data may be busy." onRetry={retry} /></Card>
      ) : !known ? (
        <Card>
          <EmptyState icon={Building2} tone="quiet" compact title="No building record" text={`The city has no record for this tax lot (BBL ${bbl}). Any Cuna here still shows below.`} />
        </Card>
      ) : (
        <Card className="pp-card">
          <div className="pp-eyebrow"><Building2 size={15} aria-hidden="true" /><span>Building · {known.borough}{known.zip ? ` ${known.zip}` : ''}</span></div>
          <Name className="pp-hero-name">{known.address}</Name>
          {known.class_label && <p className="pp-lede">{known.class_label}</p>}
          <dl className="pp-stats">
            <Fact label="Built" value={known.year_built} />
            <Fact label="Apartments" value={known.units_res} />
            <Fact label="Floors" value={known.floors} />
            {known.units_total && known.units_total !== known.units_res ? <Fact label="Units in all" value={known.units_total} /> : null}
          </dl>
          <p className="pp-source">
            Source: NYC Department of City Planning PLUTO (tax lot {known.bbl}), read live from NYC Open Data.
          </p>
        </Card>
      )}

      <section className="pp-section" aria-labelledby="building-now">
        <div className="pp-section-head">
          <h2 className="pp-h2" id="building-now">On Cuna now</h2>
          {count !== null && <span className="pp-count">{count} {count === 1 ? 'Cuna' : 'Cunas'}</span>}
        </div>
        {listings === undefined ? (
          <ListingListSkeleton count={3} size="compact" layout="grid" />
        ) : listings === FAILED ? (
          <Card><InlineError text="The Cunas in this building did not load." onRetry={retry} /></Card>
        ) : listings.length === 0 ? (
          <Card>
            <EmptyState icon={Home} tone="quiet" compact title="No Cunas here right now" text="No Cuna is live in this building at the moment. There are others to see.">
              <Link className="btn-secondary" to={next.browse.to}>{next.browse.label}</Link>
            </EmptyState>
          </Card>
        ) : (
          <HomesGrid listings={listings} saves={saves} />
        )}
      </section>

      <PastListings bbl={bbl} />
      <RecordedSales bbl={bbl} />

      <p className="pp-note">
        Public building facts and public sale records are here so you can judge a Cuna by the building, never by who lives there.
      </p>
    </PublicPage>
  )
}
