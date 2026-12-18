import { useEffect, useState } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import { TrainFront, School, HeartPulse, Home, Landmark, SearchX } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { listNeighborhoods } from '../lib/areas'
import { fetchSchoolsIn, fetchHospitalsIn, fetchStationsIn, fetchListingsIn, listingSummary, dofRowsFor, GROUP_LABELS, MIN_RECORDS, BOROUGH_DIGIT } from '../lib/neighborhoodPage'
import { fetchDofMarket } from '../lib/market'
import { money } from '../lib/listingTypes'
import { ROUTES } from '../lib/nav'
import { useShell } from '../components/shell'
import { useChat } from '../context/ChatContext'
import { CHAT_ENABLED } from '../lib/ai'
import { Badge, Button, Card, EmptyState, Bone, ListingListSkeleton } from '../components/ui'
import { SubwayRoutes } from '../components/listing/ListingChips'
import PublicPage, { PageError, InlineError, LinesSkeleton, useNextStep } from '../components/public/PublicPage'
import HomesGrid from '../components/public/HomesGrid'
import { useSaves } from '../components/public/useSaves'
import NeighborhoodWriteup from '../components/NeighborhoodWriteup'

// /neighborhoods/:slug: the live version of the pre-rendered neighborhood
// page. Same data module as the build script (src/lib/neighborhoodPage.js).
const FAILED = 'failed'
const SHOWN = 12
// Browse opened on this one neighborhood: Feed.jsx reads ?hood= once into
// its filters and then takes it out of the address.
const browseIn = (id) => `${ROUTES.browse}?hood=${encodeURIComponent(id)}`
// Browse is open to everyone, so the same link works signed in or out.

// One part of the page: a card with a heading, its content and its source.
// Declared here, outside the page, so it is the same component on every
// render and its content is not rebuilt each time.
function Part({ icon: Icon, title, count, source, children }) {
  return (
    <Card as="section" className="pp-card">
      <div className="pp-section-head">
        <h2 className="pp-h2">{Icon && <Icon size={19} aria-hidden="true" />}{title}</h2>
        {count !== undefined && count !== null && <span className="pp-count">{count}</span>}
      </div>
      {children}
      {source && <p className="pp-source">Source: {source}</p>}
    </Card>
  )
}

export default function Neighborhood() {
  const { slug } = useParams()
  const { chrome } = useShell()
  const next = useNextStep()
  // Who can save a search from here: a renter, and a visitor (after signing up).
  const canSaveHere = next.renter || next.signedOut
  const saves = useSaves()
  const chat = useChat()
  const navigate = useNavigate()
  const [hood, setHood] = useState(undefined)   // undefined loading, null not found, FAILED, or the row
  const [stations, setStations] = useState(null)
  const [schools, setSchools] = useState(null)
  const [hospitals, setHospitals] = useState(null)
  const [listings, setListings] = useState(null)
  const [dof, setDof] = useState(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    const put = (set) => (value) => { if (!cancelled) set(value) }
    const fail = (set) => (e) => { console.error(e); if (!cancelled) set(FAILED) }
    setHood(undefined); setStations(null); setSchools(null); setHospitals(null); setListings(null); setDof(null)
    listNeighborhoods().then(async all => {
      const h = all.find(n => n.slug === slug)
      if (cancelled) return
      if (!h) { setHood(null); return }
      setHood(h)
      document.title = `${h.name}, ${h.borough} | Cuna`
      fetchListingsIn(supabase, h.id).then(put(setListings)).catch(fail(setListings))
      fetchDofMarket(BOROUGH_DIGIT[h.borough]).then(m => put(setDof)(dofRowsFor(h.name, m.rows || []))).catch(fail(setDof))
      const { data: geo, error } = await supabase.rpc('neighborhood_shape', { p_id: h.id })
      if (cancelled) return
      if (error || !geo) { console.error('neighborhood_shape failed:', error); setStations(FAILED); setSchools(FAILED); setHospitals(FAILED); return }
      const geometry = geo.type === 'Feature' ? geo.geometry : geo
      fetchStationsIn(supabase, geometry).then(put(setStations)).catch(fail(setStations))
      fetchSchoolsIn(geometry).then(put(setSchools)).catch(fail(setSchools))
      fetchHospitalsIn(geometry).then(put(setHospitals)).catch(fail(setHospitals))
    }).catch(fail(setHood))
    return () => { cancelled = true }
  }, [slug, attempt])

  const retry = () => setAttempt(n => n + 1)
  // The way out of an empty neighborhood: Cuna looks on other sites.
  const askCuna = (name) => {
    if (chat.busy) { navigate(ROUTES.ask); return }
    chat.send(`Homes for rent in ${name}`)
    navigate(ROUTES.ask)
  }

  if (hood === undefined) {
    return (
      <PublicPage title="Neighborhood" heading="hidden" width="wide" fallback={ROUTES.neighborhoods}>
        <div className="pp-head" aria-hidden="true"><Bone width={120} height={12} /><Bone width="46%" height={36} /><Bone width="80%" /></div>
        <ListingListSkeleton count={4} size="compact" layout="grid" />
      </PublicPage>
    )
  }
  if (hood === FAILED) {
    return (
      <PublicPage title="Neighborhood" heading="hidden" fallback={ROUTES.neighborhoods}>
        <PageError title="This neighborhood did not load" onRetry={retry} />
      </PublicPage>
    )
  }
  if (hood === null) {
    return (
      <PublicPage title="Neighborhood" heading="hidden" fallback={ROUTES.neighborhoods}>
        <EmptyState icon={SearchX} tone="quiet" title="We could not find that neighborhood" text={`There is no neighborhood page for “${slug}”. The full list has every one.`}>
          <Link to={ROUTES.neighborhoods} className="btn-primary">All neighborhoods</Link>
        </EmptyState>
      </PublicPage>
    )
  }

  const rows = Array.isArray(listings) ? listings : []
  const summary = listingSummary(rows)
  const Name = chrome ? 'h2' : 'h1'
  const ready = (v) => Array.isArray(v)

  return (
    <PublicPage title={hood.name} subtitle={hood.borough} heading={false} width="wide" fallback={ROUTES.neighborhoods}>
      <div className="pp-head">
        <div className="pp-eyebrow">
          {!chrome && <><Link to={ROUTES.neighborhoods} className="pp-link">All neighborhoods</Link><span aria-hidden="true">·</span></>}
          <span>{hood.borough}{hood.area_km2 ? ` · ${Number(hood.area_km2).toFixed(1)} km²` : ''}</span>
        </div>
        <Name className="pp-title">{hood.name}</Name>
        <p className="pp-lede">
          Homes on Cuna, how to get around, nearby public schools and hospitals, and what has sold, all from public records and Cuna’s own listings.
        </p>
      </div>

      <NeighborhoodWriteup slug={hood.slug} />

      <section className="pp-section" aria-labelledby="hood-now">
        <div className="pp-section-head">
          <h2 className="pp-h2" id="hood-now"><Home size={19} aria-hidden="true" />On Cuna now</h2>
          {ready(listings) && <span className="pp-count">{summary.count} {summary.count === 1 ? 'home' : 'homes'}</span>}
        </div>
        {listings === null ? (
          <ListingListSkeleton count={4} size="compact" layout="grid" />
        ) : listings === FAILED ? (
          <Card><InlineError text="Cuna's listings here did not load." onRetry={retry} /></Card>
        ) : rows.length === 0 ? (
          // A renter and a visitor can both save a search for this place:
          // Browse opens on it, and its Save button asks a visitor for an
          // account and keeps the place. A poster cannot save one.
          <EmptyState compact title={`Nothing in ${hood.name} on Cuna right now`}
            text={!CHAT_ENABLED
              ? (canSaveHere ? 'Save a search to hear when one is posted here.' : undefined)
              : canSaveHere
                ? 'Ask Cuna to look on other sites, or save a search to hear when one is posted here.'
                : 'Cuna can look on other sites for you.'}>
            {CHAT_ENABLED && <Button onClick={() => askCuna(hood.name)}>Ask Cuna to look in {hood.name}</Button>}
            {canSaveHere
              ? <Link to={browseIn(hood.id)} className={CHAT_ENABLED ? 'btn-secondary' : 'btn-primary'}>Save a search</Link>
              : !CHAT_ENABLED && <Link to={ROUTES.neighborhoods} className="btn-secondary">All neighborhoods</Link>}
          </EmptyState>
        ) : (
          <>
            {(summary.rent_median || summary.sale_median) && (
              <dl className="pp-stats pp-stats-plain">
                {summary.rent_median ? <div className="pp-stat"><dt>Median asking rent ({summary.rent} rentals)</dt><dd>{money(summary.rent_median)}/mo</dd></div> : null}
                {summary.sale_median ? <div className="pp-stat"><dt>Median asking price ({summary.sale} for sale)</dt><dd>{money(summary.sale_median)}</dd></div> : null}
              </dl>
            )}
            <HomesGrid listings={rows.slice(0, SHOWN)} saves={saves} />
            {rows.length > SHOWN && <p><Link to={browseIn(hood.id)} className="btn-secondary">See all {rows.length} in Browse</Link></p>}
          </>
        )}
        <p className="pp-source">Source: Cuna listings marked Active or In contract, read live.</p>
      </section>

      <div className="pp-cols">
        <Part icon={TrainFront} title="Subway" count={ready(stations) && stations.length ? stations.length : undefined}
          source="MTA subway stations (NYC Open Data 39hk-dx4f), stations inside the neighborhood boundary.">
          {stations === null ? <LinesSkeleton /> : stations === FAILED ? <InlineError text="The subway stations did not load." onRetry={retry} /> : stations.length === 0 ? (
            <p className="pp-muted">No subway station inside {hood.name}. The nearest ones show on each listing page.</p>
          ) : (
            <ul className="pp-stations">
              {stations.map(s => (
                <li key={s.name} className="pp-station">
                  <SubwayRoutes routes={s.routes} max={12} />
                  <span>{s.name}</span>
                  {s.ada && <Badge>Accessible</Badge>}
                </li>
              ))}
            </ul>
          )}
        </Part>

        <Part icon={Landmark} title="Recorded sales, last 12 months"
          source="NYC Department of Finance Rolling Sales (NYC Open Data usep-8jbt), by the Department’s own neighborhood names; shown with 10 or more sales.">
          {dof === null ? <LinesSkeleton /> : dof === FAILED ? <InlineError text="The recorded sales did not load." onRetry={retry} /> : dof.length === 0 ? (
            <p className="pp-muted">Fewer than {MIN_RECORDS} recorded sales matched this neighborhood’s name. See the <Link to={ROUTES.market} className="pp-link">Market page</Link> for the borough.</p>
          ) : (
            <table className="pp-table">
              <thead>
                <tr><th scope="col">Kind of home</th><th scope="col">Median sale</th></tr>
              </thead>
              <tbody>
                {dof.map(r => (
                  <tr key={r.neighborhood + r.group}>
                    <th scope="row">{GROUP_LABELS[r.group]}<span className="pp-cell-sub">{r.neighborhood}</span></th>
                    <td><span className="pp-cell-main">{money(r.median)}</span><span className="pp-cell-sub">{r.n} sales · to {r.latest}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Part>

        <Part icon={School} title="Public schools" count={ready(schools) && schools.length ? schools.length : undefined}
          source="NYC Department of Education school locations (NYC Open Data wg9x-4ke6). Names, grades and addresses only.">
          {schools === null ? <LinesSkeleton lines={5} /> : schools === FAILED ? <InlineError text="The school list did not load." onRetry={retry} /> : schools.length === 0 ? (
            <p className="pp-muted">No public school building inside this boundary.</p>
          ) : (
            <ul className="pp-places">
              {schools.map(s => (
                <li key={s.name + s.address}>
                  {s.name}
                  {(s.grades || s.address) && <span className="pp-places-sub">{[s.grades && `Grades ${s.grades}`, s.address].filter(Boolean).join(' · ')}</span>}
                </li>
              ))}
            </ul>
          )}
        </Part>

        <Part icon={HeartPulse} title="Hospitals" count={ready(hospitals) && hospitals.length ? hospitals.length : undefined}
          source="New York State Department of Health facility list (health.data.ny.gov vn5v-hh5r), hospitals inside the boundary.">
          {hospitals === null ? <LinesSkeleton /> : hospitals === FAILED ? <InlineError text="The hospital list did not load." onRetry={retry} /> : hospitals.length === 0 ? (
            <p className="pp-muted">No hospital inside this boundary.</p>
          ) : (
            <ul className="pp-places">
              {hospitals.map(h => (
                <li key={h.name}>{h.name}{h.address && <span className="pp-places-sub">{h.address}</span>}</li>
              ))}
            </ul>
          )}
        </Part>
      </div>

      <p className="pp-note">
        Cuna describes neighborhoods by what is there, never by who lives there. Every home on Cuna is offered in line with federal, New York State and New York City fair housing law.
      </p>
    </PublicPage>
  )
}
