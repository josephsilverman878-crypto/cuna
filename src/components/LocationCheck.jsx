import { useEffect, useRef, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { geocodeAddress, neighborhoodForPoint, GeocodeError, formatAddressQuery } from '../lib/geocode'
import MapView from './MapView'
import { mapsEnabled, MAP_COLORS } from '../lib/mapbox'
import { Field, IconButton } from './ui'
import { Notice } from './post/FormBits'
import '../styles/pages/post.css'

// Address -> map point for the post/edit listing forms. Looks the typed
// address up with NYC GeoSearch (debounced), shows the matched address, the
// neighborhood it lands in and a small map, and hands the result up through
// onChange(geo | null). The neighborhood is read-only: it comes from the map.
// When the lookup fails the poster sees why and may type a neighborhood by
// hand (manualNeighborhood), so a bad address never blocks posting.
//
// geo = { lat, lng, bbl, bin, label, neighborhoodName, neighborhoodKind }

// MapView takes its size through a style prop (it has no className); the
// box around it (.pl-map) sets the real height.
const MAP_FILL = { height: '100%' }

export default function LocationCheck({
  address, city, state, zip_code,
  value, onChange,
  manualNeighborhood, onManualNeighborhood,
}) {
  const [status, setStatus] = useState(value ? 'found' : 'idle')   // idle | looking | found | error
  const [message, setMessage] = useState('')
  const query = formatAddressQuery({ address, city, state, zip_code })
  const lastQuery = useRef(value ? query : null)
  const timer = useRef(null)
  const seq = useRef(0)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  async function lookup(q) {
    const mySeq = ++seq.current
    setStatus('looking')
    setMessage('')
    try {
      const g = await geocodeAddress({ address, city, state, zip_code })
      let hood = null
      try { hood = await neighborhoodForPoint(g.lng, g.lat) } catch (err) { console.error('Neighborhood lookup failed:', err) }
      if (mySeq !== seq.current) return
      const geo = {
        ...g,
        neighborhoodName: hood && hood.kind === 'neighborhood' ? hood.name : null,
        neighborhoodKind: hood ? hood.kind : null,
        neighborhoodLabel: hood ? hood.name : null,
      }
      lastQuery.current = q
      onChangeRef.current?.(geo)
      setStatus('found')
    } catch (err) {
      if (mySeq !== seq.current) return
      lastQuery.current = q
      onChangeRef.current?.(null)
      setStatus('error')
      setMessage(err instanceof GeocodeError ? err.message : 'The address lookup failed. Try again in a moment.')
    }
  }

  // Debounced auto-lookup whenever the typed address changes.
  useEffect(() => {
    clearTimeout(timer.current)
    if (!String(address || '').trim() || String(address || '').trim().length < 4) {
      if (value) onChangeRef.current?.(null)
      setStatus('idle')
      return
    }
    if (query === lastQuery.current) return
    timer.current = setTimeout(() => lookup(query), 900)
    return () => clearTimeout(timer.current)
  }, [query]) // eslint-disable-line react-hooks/exhaustive-deps

  const again = (label) => <IconButton label={label} icon={RefreshCw} size="sm" onClick={() => lookup(query)} />

  return (
    <div className="pl-stack">
      <div>
        <div className="field-label">Neighborhood</div>
        <p className="field-hint">Cuna sets it from the map once the address is found. It cannot be typed in.</p>
      </div>

      {status === 'idle' && (
        <p className="pl-sub">Type the street address above to place this listing on the map.</p>
      )}

      {status === 'looking' && <Notice busy role="status">Finding that address...</Notice>}

      {status === 'found' && value && (
        <>
          <Notice tone="success" role="status" title={value.label || 'Address found'} action={again('Look the address up again')}>
            {value.neighborhoodName
              ? <>Neighborhood: <strong>{value.neighborhoodName}</strong></>
              : value.neighborhoodLabel
                ? <>This point is in <strong>{value.neighborhoodLabel}</strong>, not inside a residential neighborhood, so no neighborhood is set.</>
                : 'This point is outside every neighborhood we know, so no neighborhood is set.'}
            {value.bbl ? <span className="pl-muted"> · BBL {value.bbl}</span> : null}
          </Notice>
          {mapsEnabled() && (
            <div className="pl-map">
              <MapView
                key={`${value.lng},${value.lat}`}
                center={[value.lng, value.lat]}
                zoom={14.5}
                interactive={false}
                style={MAP_FILL}
                ariaLabel="Map showing the listing location"
                onReady={(map, mapboxgl) => {
                  new mapboxgl.Marker({ color: MAP_COLORS.terracotta }).setLngLat([value.lng, value.lat]).addTo(map)
                }}
              />
            </div>
          )}
        </>
      )}

      {status === 'error' && (
        <>
          <Notice tone="danger" role="alert" title="We could not find that address on the map" action={again('Try the lookup again')}>
            {message} Check the spelling, or press the arrows to try again.
          </Notice>
          <Field label="Neighborhood" placeholder="Park Slope" value={manualNeighborhood || ''}
            onChange={e => onManualNeighborhood?.(e.target.value)}
            hint="Type it here, since the map lookup failed. The listing will post without a map pin. Fix the address later and it will be placed automatically." />
        </>
      )}
    </div>
  )
}
