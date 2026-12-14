import { useEffect, useState } from 'react'
import { TrainFront } from 'lucide-react'
import { nearbyStations, addWalkingTimes, formatDistance, ROUTE_COLORS, DARK_TEXT_ROUTES } from '../lib/subway'
import { Button } from './ui'
import '../listings.css'
import '../styles/pages/listing.css'

// One subway line's round bullet. The colour is the MTA's own for that line,
// so it comes from the data (src/lib/subway.js), not from the design tokens;
// a line with no colour on record gets the neutral one from the stylesheet.
export function RouteBullet({ route }) {
  const colour = ROUTE_COLORS[route]
  return (
    <span
      aria-label={`${route} train`}
      className={'ls-route ld-route' + (DARK_TEXT_ROUTES.has(route) ? ' is-dark' : '') + (String(route).length > 1 ? ' is-wide' : '')}
      style={colour ? { '--ls-route': colour } : undefined}
    >{route}</span>
  )
}

// Nearby subway stations with walking time. Stations come from the database
// (MTA list); walking times from one Mapbox Matrix call, with a flat estimate
// when that is unavailable.
export default function NearbySubway({ lat, lng }) {
  const [stations, setStations] = useState(null)
  const [source, setSource] = useState('estimate')
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return
    let cancelled = false
    setFailed(false)
    nearbyStations(lng, lat, { limit: 5, maxM: 1600 })
      .then(async list => {
        if (cancelled) return
        setStations(list)
        const timed = await addWalkingTimes([lng, lat], list)
        if (cancelled) return
        setStations(timed)
        setSource(timed.some(s => s.walk_source === 'mapbox') ? 'mapbox' : 'estimate')
      })
      .catch(err => { console.error('Nearby stations failed:', err); if (!cancelled) { setStations([]); setFailed(true) } })
    return () => { cancelled = true }
  }, [lat, lng, attempt])

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null

  return (
    <div className="ld-block">
      <h3 className="ld-h3"><TrainFront size={15} aria-hidden="true" /> Subway nearby</h3>
      {stations === null ? (
        <div role="status" aria-label="Loading subway stations" className="ld-lines">
          <div className="skeleton ld-line-sk" /><div className="skeleton ld-line-sk" /><div className="skeleton ld-line-sk" />
        </div>
      ) : failed ? (
        <div className="ld-retry" role="alert">
          <p className="ld-muted">We could not load the subway stations.</p>
          <Button variant="text" size="sm" onClick={() => { setStations(null); setAttempt(a => a + 1) }}>Try again</Button>
        </div>
      ) : stations.length === 0 ? (
        <p className="ld-muted">No subway station within a 20-minute walk.</p>
      ) : (
        <ul className="ld-stations">
          {stations.map(s => (
            <li key={s.complex_id} className="ld-station">
              <span className="ld-station-routes">
                {s.routes.map(r => <RouteBullet key={r} route={r} />)}
              </span>
              <span className="ld-station-name">{s.name}</span>
              <span className="ld-station-walk">
                {s.walk_min} min walk · {formatDistance(s.walk_m ?? s.distance_m)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {stations !== null && !failed && (
        <p className="ld-fine">
          Stations: MTA, via NY Open Data. Walking times: {source === 'mapbox' ? 'Mapbox walking directions' : 'estimated from distance'}.
        </p>
      )}
    </div>
  )
}
