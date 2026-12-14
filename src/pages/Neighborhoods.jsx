import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Search, SearchX } from 'lucide-react'
import { listNeighborhoods, groupByBorough } from '../lib/areas'
import { Button, Chip, Field, EmptyState, TileGridSkeleton } from '../components/ui'
import PublicPage, { PageError } from '../components/public/PublicPage'

// /neighborhoods: every neighborhood page, as a grid to browse. Pick a
// borough with the chips or type a name.
const ALL = 'all'

export default function Neighborhoods() {
  const [all, setAll] = useState(null)       // null while loading
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [q, setQ] = useState('')
  const [borough, setBorough] = useState(ALL)

  useEffect(() => {
    document.title = 'New York City neighborhoods | Cuna'
    let cancelled = false
    setFailed(false)
    listNeighborhoods()
      .then(list => { if (!cancelled) setAll(list) })
      .catch(err => { console.error(err); if (!cancelled) setFailed(true) })
    return () => { cancelled = true }
  }, [attempt])

  const boroughs = useMemo(() => groupByBorough(all || []).map(([name]) => name), [all])

  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return groupByBorough((all || []).filter(n =>
      (borough === ALL || n.borough === borough) && (!needle || n.name.toLowerCase().includes(needle))))
  }, [all, q, borough])

  const shown = groups.reduce((sum, [, items]) => sum + items.length, 0)
  const clear = () => { setQ(''); setBorough(ALL) }

  return (
    <PublicPage title="Neighborhoods" subtitle="Every New York City neighborhood on Cuna" width="wide">
      {failed ? (
        <PageError title="The neighborhoods did not load" onRetry={() => setAttempt(n => n + 1)} />
      ) : (
        <>
          <div className="pp-tools">
            <div className="pp-search">
              <Field label="Find a neighborhood" type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Astoria, Park Slope..." autoComplete="off" />
              <Search size={17} className="pp-search-icon" aria-hidden="true" />
            </div>
            {boroughs.length > 1 && (
              <div className="pp-chips pp-chips-scroll" role="group" aria-label="Borough">
                <Chip selected={borough === ALL} onClick={() => setBorough(ALL)}>All boroughs</Chip>
                {boroughs.map(b => <Chip key={b} selected={borough === b} onClick={() => setBorough(b)}>{b}</Chip>)}
              </div>
            )}
          </div>

          {all === null ? (
            <TileGridSkeleton count={16} />
          ) : (
            <>
              <p className="sr-only" role="status">{shown} {shown === 1 ? 'neighborhood' : 'neighborhoods'} shown</p>
              {shown === 0 ? (
                <EmptyState icon={SearchX} tone="quiet" title="No neighborhood matches" text={all.length === 0 ? 'There are no neighborhood pages yet. Check back soon.' : 'Try a shorter name, or look across all boroughs.'}>
                  {all.length > 0 && <Button variant="secondary" onClick={clear}>Clear the search</Button>}
                </EmptyState>
              ) : groups.map(([name, items]) => (
                <section key={name} className="pp-section" aria-labelledby={'hood-' + name.replace(/\s+/g, '-')}>
                  <div className="pp-section-head">
                    <h2 className="pp-h2" id={'hood-' + name.replace(/\s+/g, '-')}>{name}</h2>
                    <span className="pp-count">{items.length}</span>
                  </div>
                  <ul className="pp-tiles">
                    {items.map(n => (
                      <li key={n.id}>
                        <Link className="pp-tile" to={'/neighborhoods/' + n.slug}>
                          <span className="pp-tile-name">{n.name}</span>
                          <span className="pp-tile-sub">{n.borough}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </>
          )}
        </>
      )}
    </PublicPage>
  )
}
