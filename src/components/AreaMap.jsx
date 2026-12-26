import { useEffect, useRef, useState } from 'react'
import MapView from './MapView'
import { prefersReducedMotion } from './ui'
import { MAP_COLORS } from '../lib/mapbox'
import { loadAreaShapes } from '../lib/areas'
import '../styles/pages/public.css'

// A map of the neighborhoods and nothing else: every area as a shape, the
// picked ones filled. It is the map of the "Select your neighborhood" window
// (AreaPicker.jsx) and of /neighborhoods. It holds no picks of its own: the
// host passes them in and hears about each tap.
//
// props
//   selectedIds   string[] | Set<string>   the areas drawn as picked
//   hoverId       string | null            the area whose name is under the pointer
//   onToggleArea  (id, props) => void      a neighborhood's shape was tapped;
//                                          props = { id, slug, name, borough, kind }
//   borough       'Brooklyn'               the map moves to show that borough
//   onError       (err) => void            the map could not start (no WebGL)
//   hint          one short line over the map ("Tap an area on the map to pick it")
//   className     sizes the map (the box it fills)
//   children      drawn over the map (a hint, a small card)
//
// Only kind 'neighborhood' answers a tap. Parks, cemeteries and airports are
// drawn so the map reads as a map, and are never picked.
//
// The map library is fetched by MapView, on demand. This file is itself
// loaded with lazy() by both hosts, so a page paints its list first.
// The look is the pp-area- classes in src/styles/pages/public.css. The
// colours inside the map are Mapbox paint values from MAP_COLORS
// (src/lib/mapbox.js): a map layer cannot read a CSS variable.

const SRC_AREAS = 'cuna-areas'
const EMPTY_FC = { type: 'FeatureCollection', features: [] }

function eachPoint(coords, fn) {
  if (!Array.isArray(coords)) return
  if (typeof coords[0] === 'number') { fn(coords); return }
  for (const c of coords) eachPoint(c, fn)
}

// { Brooklyn: [[minLng, minLat], [maxLng, maxLat]], ... } from the shapes.
function boroughBoxes(geojson) {
  const boxes = {}
  for (const f of geojson?.features || []) {
    const p = f?.properties || {}
    if (p.kind !== 'neighborhood' || !p.borough || !f.geometry) continue
    const b = boxes[p.borough] || (boxes[p.borough] = [[Infinity, Infinity], [-Infinity, -Infinity]])
    eachPoint(f.geometry.coordinates, ([x, y]) => {
      if (x < b[0][0]) b[0][0] = x
      if (y < b[0][1]) b[0][1] = y
      if (x > b[1][0]) b[1][0] = x
      if (y > b[1][1]) b[1][1] = y
    })
  }
  for (const name of Object.keys(boxes)) if (!Number.isFinite(boxes[name][0][0])) delete boxes[name]
  return boxes
}

export default function AreaMap({ selectedIds, hoverId = null, onToggleArea, borough, onError, hint, className = '', children }) {
  const mapRef = useRef(null)
  const boxesRef = useRef(null)
  const litRef = useRef(null)       // the area outlined now
  const pointerRef = useRef(null)   // the area under the pointer, on the map itself
  const hoverRef = useRef(hoverId)
  const watchRef = useRef(null)
  const movedRef = useRef(false)
  const propsRef = useRef({})
  propsRef.current = { onToggleArea }
  hoverRef.current = hoverId
  const [ready, setReady] = useState(false)
  const [shapes, setShapes] = useState(false)
  const [areasError, setAreasError] = useState(false)

  // One area outlined: the one whose name is under the pointer in the list,
  // else the one under the pointer on the map.
  function paintLit() {
    const map = mapRef.current
    if (!map?.getSource(SRC_AREAS)) return
    const next = hoverRef.current ?? pointerRef.current ?? null
    if (next === litRef.current) return
    try {
      if (litRef.current !== null) map.setFeatureState({ source: SRC_AREAS, id: litRef.current }, { hover: false })
      if (next !== null) map.setFeatureState({ source: SRC_AREAS, id: next }, { hover: true })
    } catch { /* the map is gone */ }
    litRef.current = next
  }

  function handleReady(map) {
    mapRef.current = map
    // promoteId: the ids are text, and a map source only keeps number ids
    // unless it is told which property to use.
    map.addSource(SRC_AREAS, { type: 'geojson', data: EMPTY_FC, promoteId: 'id' })

    // Parks, cemeteries, airports and special areas: drawn, never picked.
    map.addLayer({
      id: 'areas-other-fill', type: 'fill', source: SRC_AREAS,
      filter: ['!=', ['get', 'kind'], 'neighborhood'],
      paint: {
        'fill-color': ['match', ['get', 'kind'], ['park', 'cemetery'], MAP_COLORS.green, MAP_COLORS.sandDark],
        'fill-opacity': 0.55,
      },
    })
    map.addLayer({
      id: 'areas-fill', type: 'fill', source: SRC_AREAS,
      filter: ['==', ['get', 'kind'], 'neighborhood'],
      paint: { 'fill-color': MAP_COLORS.brick, 'fill-opacity': 0.03 },
    })
    map.addLayer({
      id: 'areas-selected-fill', type: 'fill', source: SRC_AREAS,
      filter: ['in', ['get', 'id'], ['literal', []]],
      paint: { 'fill-color': MAP_COLORS.brick, 'fill-opacity': 0.34 },
    })
    map.addLayer({
      id: 'areas-line', type: 'line', source: SRC_AREAS,
      paint: { 'line-color': MAP_COLORS.warmGray, 'line-width': 0.8, 'line-opacity': 0.8 },
    })
    map.addLayer({
      id: 'areas-selected-line', type: 'line', source: SRC_AREAS,
      filter: ['in', ['get', 'id'], ['literal', []]],
      paint: { 'line-color': MAP_COLORS.brickDark, 'line-width': 2.2 },
    })
    // The outline of the one area being pointed at. It is always there and
    // only shows for the feature whose state says so, so nothing is redrawn
    // when the pointer moves.
    map.addLayer({
      id: 'areas-hover-line', type: 'line', source: SRC_AREAS,
      filter: ['==', ['get', 'kind'], 'neighborhood'],
      paint: {
        'line-color': MAP_COLORS.charcoal, 'line-width': 2.4,
        'line-opacity': ['case', ['boolean', ['feature-state', 'hover'], false], 1, 0],
      },
    })
    map.addLayer({
      id: 'areas-label', type: 'symbol', source: SRC_AREAS, minzoom: 11.5,
      filter: ['==', ['get', 'kind'], 'neighborhood'],
      layout: {
        'text-field': ['get', 'name'], 'text-size': 11,
        'text-font': ['DIN Pro Medium', 'Arial Unicode MS Regular'],
        'text-max-width': 8, 'text-padding': 4,
      },
      paint: { 'text-color': MAP_COLORS.charcoalSoft, 'text-halo-color': MAP_COLORS.white, 'text-halo-width': 1.2 },
    })

    map.on('click', e => {
      const hood = map.queryRenderedFeatures(e.point, { layers: ['areas-fill'] })[0]
      if (hood?.properties?.id) propsRef.current.onToggleArea?.(hood.properties.id, hood.properties)
    })
    map.on('mousemove', 'areas-fill', e => {
      map.getCanvas().style.cursor = 'pointer'
      const id = e.features?.[0]?.properties?.id ?? null
      if (id === pointerRef.current) return
      pointerRef.current = id
      paintLit()
    })
    map.on('mouseleave', 'areas-fill', () => {
      map.getCanvas().style.cursor = ''
      if (pointerRef.current === null) return
      pointerRef.current = null
      paintLit()
    })

    loadAreaShapes()
      .then(({ geojson }) => {
        if (!map.getSource(SRC_AREAS)) return
        map.getSource(SRC_AREAS).setData(geojson)
        boxesRef.current = boroughBoxes(geojson)
        setShapes(true)
      })
      .catch(err => { console.error('Areas could not load:', err); setAreasError(true) })

    // The map fills its box. When the box changes size (the window opens,
    // the screen turns, a column appears) the map is told.
    if (typeof ResizeObserver !== 'undefined') {
      const watch = new ResizeObserver(() => { try { map.resize() } catch { /* the map is gone */ } })
      watch.observe(map.getContainer())
      watchRef.current = watch
    }

    setReady(true)
  }

  useEffect(() => () => { watchRef.current?.disconnect(); watchRef.current = null; mapRef.current = null }, [])

  // The picked areas, filled.
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map?.getLayer('areas-selected-fill')) return
    const filter = ['in', ['get', 'id'], ['literal', [...(selectedIds || [])]]]
    map.setFilter('areas-selected-fill', filter)
    map.setFilter('areas-selected-line', filter)
  }, [selectedIds, ready])

  // The outline follows the name under the pointer.
  useEffect(() => { if (ready) paintLit() }, [hoverId, ready, shapes]) // eslint-disable-line react-hooks/exhaustive-deps

  // A borough tab was chosen: the map moves to show that borough.
  useEffect(() => {
    const map = mapRef.current
    const box = borough && boxesRef.current?.[borough]
    if (!ready || !shapes || !map || !box) return
    // The first move is a jump; later ones glide, unless motion is turned down.
    const duration = !movedRef.current || prefersReducedMotion() ? 0 : 400
    movedRef.current = true
    try { map.fitBounds(box, { padding: 24, duration }) } catch { /* the map is gone */ }
  }, [borough, ready, shapes])

  return (
    <MapView onReady={handleReady} onError={onError} className={('pp-area-map ' + className).trim()} ariaLabel="Map of New York City neighborhoods">
      {areasError && (
        <div className="pp-area-hint pp-area-hint-error" role="status">
          Neighborhood outlines did not load. The list still works.
        </div>
      )}
      {hint && !areasError && <div className="pp-area-hint">{hint}</div>}
      {children}
    </MapView>
  )
}
