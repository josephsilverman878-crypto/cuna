import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Search, SearchX, X } from 'lucide-react'
import { listNeighborhoods, listAreaCodes } from '../lib/areas'
import { mapsEnabled } from '../lib/mapbox'
import { Card, Field, IconButton, EmptyState, TileGridSkeleton } from '../components/ui'
import AreaBrowser from '../components/AreaBrowser'
import PublicPage, { PageError } from '../components/public/PublicPage'

// The map is fetched after the page has drawn, so the list paints first.
const AreaMap = lazy(() => import('../components/AreaMap'))

// /neighborhoods: every neighborhood page, to browse. The map on the left;
// on the right, in one box, a field to type a name, the borough tabs and
// that borough's neighborhoods in the city's district groups (AreaBrowser).
// On a phone the map comes first and the list is under it.
//
// Every name is a real link to its own page. Tapping a shape on the map
// chooses it and shows a small card with two next steps. With no map (no
// token, or a device that cannot draw one) it is the list alone.
export default function Neighborhoods() {
  const [all, setAll] = useState(null)       // null while loading
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [codes, setCodes] = useState(null)   // null: one A to Z list per borough
  const [q, setQ] = useState('')
  const [borough, setBorough] = useState(null)
  const [chosenId, setChosenId] = useState(null)
  const [hoverId, setHoverId] = useState(null)
  const [mapOff, setMapOff] = useState(false)

  useEffect(() => {
    document.title = 'New York City neighborhoods | Cuna'
    let cancelled = false
    setFailed(false)
    listNeighborhoods()
      .then(list => { if (!cancelled) setAll(list) })
      .catch(err => { console.error(err); if (!cancelled) setFailed(true) })
    // The groups arrive when they arrive; the list does not wait for them.
    listAreaCodes().then(answer => { if (!cancelled) setCodes(answer || null) })
    return () => { cancelled = true }
  }, [attempt])

  const byId = useMemo(() => new Map((all || []).map(n => [n.id, n])), [all])
  const chosen = chosenId ? byId.get(chosenId) || null : null
  const chosenIds = useMemo(() => (chosen ? [chosen.id] : []), [chosen])

  // A shape was tapped: choose it (or let go of it) and open its borough.
  const toggleArea = useCallback((id) => {
    const row = byId.get(id)
    if (!row) return
    setChosenId(now => (now === id ? null : id))
    setBorough(row.borough)
    setQ('')
  }, [byId])

  const withMap = mapsEnabled() && !mapOff

  return (
    <PublicPage title="Neighborhoods" subtitle="Pick a borough, then a neighborhood" width="wide">
      {failed ? (
        <PageError title="The neighborhoods did not load" onRetry={() => setAttempt(n => n + 1)} />
      ) : all === null ? (
        <TileGridSkeleton count={16} />
      ) : all.length === 0 ? (
        <EmptyState icon={SearchX} tone="quiet" title="No neighborhood matches" text="There are no neighborhood pages yet. Check back soon." />
      ) : (
        <div className={withMap ? 'pp-area-page' : 'pp-area-page pp-area-page-plain'}>
          {withMap && (
            <div className="pp-area-page-map">
              <Suspense fallback={<div className="pp-area-map pp-area-map-wait" />}>
                <AreaMap
                  selectedIds={chosenIds} hoverId={hoverId} borough={borough || undefined} onToggleArea={toggleArea}
                  onError={() => setMapOff(true)} hint={chosen ? '' : 'Pick an area on the map to see it'}
                >
                  {chosen && (
                    <div className="pp-area-card" role="group" aria-label={chosen.name}>
                      <div className="pp-area-card-head">
                        <div>
                          <p className="pp-area-card-name">{chosen.name}</p>
                          <p className="pp-area-card-sub">{chosen.borough}</p>
                        </div>
                        <IconButton label="Close" icon={X} size="sm" onClick={() => setChosenId(null)} />
                      </div>
                      <div className="pp-area-card-actions">
                        <Link className="btn-secondary btn-brand btn-sm" to={'/neighborhoods/' + chosen.slug}>See {chosen.name}</Link>
                        <Link className="btn-secondary btn-brand btn-sm" to={'/feed?type=rent&hood=' + encodeURIComponent(chosen.slug || chosen.id)}>Search Cunas here</Link>
                      </div>
                    </div>
                  )}
                </AreaMap>
              </Suspense>
            </div>
          )}

          <Card className="pp-area-page-list">
            <div className="pp-search">
              <Field label="Find a neighborhood" type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Astoria, Park Slope..." autoComplete="off" />
              <Search size={17} className="pp-search-icon" aria-hidden="true" />
            </div>
            <AreaBrowser
              mode="browse" neighborhoods={all} codes={codes} borough={borough || undefined} onBorough={setBorough}
              selectedIds={chosenIds} onHover={setHoverId} query={q} onClearQuery={() => setQ('')} revealId={chosenId}
            />
          </Card>
        </div>
      )}
    </PublicPage>
  )
}
