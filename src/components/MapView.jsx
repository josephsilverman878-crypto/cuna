import { useEffect, useRef, useState } from 'react'
import { loadMapbox, mapsEnabled, applyCunaPalette, BASE_STYLE, NYC_CENTER, NYC_BOUNDS } from '../lib/mapbox'
import '../styles/pages/browse.css'

// A Mapbox GL map in Cuna's palette. Creates the map once, recolours it, hands
// it to onReady(map, mapboxgl) after the style has loaded, and destroys it on
// unmount. Anything passed as children is rendered on top of the map
// (buttons, legends), positioned by the caller.
//
// Mapbox itself is fetched only when the map's box comes near the screen
// (whenNear below).
//
// With no token, or when WebGL is unavailable, it renders a plain sand box
// with a short message instead, so a page never breaks because of the map.
//
// Size it with `className` (preferred) or `style`: the map fills that box.
// The look is the mv- classes in src/styles/pages/browse.css.
// How close to the screen the map's box must be before Mapbox is fetched.
const NEAR = '600px'

// Resolves once `el` is on screen or within NEAR of it. The map library is
// the largest download on the site, so a map further down a page (the
// listing page's Location block) or one that is not drawn yet (hidden behind
// the list on a phone) does not fetch it until a person gets close. The box
// keeps its size the whole time, so nothing moves when the map arrives.
// A browser without IntersectionObserver loads at once, as before.
function whenNear(el) {
  if (typeof IntersectionObserver === 'undefined') return { ready: Promise.resolve(), stop() {} }
  let io = null
  const ready = new Promise((resolve) => {
    io = new IntersectionObserver((entries) => {
      if (entries.some(e => e.isIntersecting)) { io.disconnect(); resolve() }
    }, { rootMargin: NEAR })
    io.observe(el)
  })
  return { ready, stop: () => io.disconnect() }
}

export default function MapView({
  center = NYC_CENTER,
  zoom = 11,
  bounds = null,
  maxBounds = NYC_BOUNDS,
  interactive = true,
  onReady,
  onError,
  style,
  className = '',
  children,
  ariaLabel = 'Map',
}) {
  const containerRef = useRef(null)
  const mapRef = useRef(null)
  const onReadyRef = useRef(onReady)
  const onErrorRef = useRef(onError)
  const [failed, setFailed] = useState(!mapsEnabled())
  onReadyRef.current = onReady
  onErrorRef.current = onError

  useEffect(() => {
    if (!mapsEnabled() || !containerRef.current) return
    let cancelled = false
    let map = null

    const near = whenNear(containerRef.current)

    near.ready.then(loadMapbox).then(mapboxgl => {
      if (cancelled || !containerRef.current) return
      try {
        map = new mapboxgl.Map({
          container: containerRef.current,
          style: BASE_STYLE,
          center,
          zoom,
          maxBounds,
          interactive,
          attributionControl: true,
          cooperativeGestures: false,
          // Mapbox's own logo stays (required by its terms); the compass and
          // pitch controls are noise on a phone.
          pitchWithRotate: false,
          dragRotate: false,
          touchPitch: false,
        })
      } catch (err) {
        console.error('Map could not start:', err)
        setFailed(true)
        onErrorRef.current?.(err)
        return
      }
      mapRef.current = map
      map.touchZoomRotate.disableRotation()
      map.on('error', e => {
        // Tile and style errors are logged, not surfaced: the base map keeps working.
        if (e?.error) console.error('Map error:', e.error.message || e.error)
      })
      map.once('load', () => {
        if (cancelled) return
        applyCunaPalette(map)
        if (bounds) map.fitBounds(bounds, { padding: 24, duration: 0 })
        onReadyRef.current?.(map, mapboxgl)
      })
    }).catch(err => {
      console.error('Mapbox could not load:', err)
      if (!cancelled) {
        setFailed(true)
        onErrorRef.current?.(err)
      }
    })

    return () => {
      cancelled = true
      near.stop()
      if (map) {
        try { map.remove() } catch { /* already gone */ }
      }
      mapRef.current = null
    }
    // The map is created once; later changes to center/zoom are the caller's
    // job through the map instance handed to onReady.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (failed) {
    return (
      <div role="img" aria-label="Map unavailable" className={('mv-root mv-failed ' + className).trim()} style={style}>
        The map is not available on this device.
      </div>
    )
  }

  return (
    <div className={('mv-root ' + className).trim()} style={style}>
      <div ref={containerRef} aria-label={ariaLabel} role="region" className="mv-canvas" />
      {children}
    </div>
  )
}
