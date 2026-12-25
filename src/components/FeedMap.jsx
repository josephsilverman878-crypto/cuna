import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { Pencil, Check, X, Eraser, Undo2 } from 'lucide-react'
import MapView from './MapView'
import { Button } from './ui'
import '../styles/pages/browse.css'
import { MAP_COLORS, ringToPolygon, bboxOf } from '../lib/mapbox'
import { loadAreaShapes } from '../lib/areas'
import { shortMoney } from '../lib/listingTypes'

// The feed's map: every Cuna area as a tappable shape, one pin per matching
// listing, and a draw-your-own-area mode. Selection state lives in the feed;
// this component only draws it and reports taps.
//
// props
//   points        [{ id, lat, lng, price }]  pins, synced to the list
//   selectedIds   Set<string>                 selected area ids
//   onToggleArea  (id) => void
//   area          GeoJSON Polygon | null      the drawn area
//   onAreaChange  (polygon | null) => void
//   onClear       () => void                  clears areas + drawn polygon
//   onSelectPin   (id) => void                a pin was pressed (the feed scrolls
//                                             to its card or shows a small card)
//   onOpenListing (id) => void                used when onSelectPin is not given
//   onHoverPin    (id | null) => void         the pointer is over a pin, or left
//   note          a short line shown beside the map's buttons ("12 homes on the map")
//   quietHint     leave out the "Tap a neighborhood" line (something else is there)
//   className     sizes the map (default: the fm-map class, 62vh tall)
//   children      drawn over the map (the feed's small card for a pressed pin)
//
// Through its ref the feed can light up one pin WITHOUT a render:
//   mapRef.current.highlight(id | null)   the card under the pointer
//   mapRef.current.select(id | null)      the pin that was pressed
//   mapRef.current.resize()               after the map was hidden and shown
// The look is the fm- classes in src/styles/pages/browse.css. The colours
// inside the map itself are Mapbox paint values from MAP_COLORS (src/lib/mapbox.js),
// which mirror the tokens: a map layer cannot read a CSS variable.

const SRC_AREAS = 'cuna-areas'
const SRC_PINS = 'cuna-pins'
const SRC_DRAW = 'cuna-draw'
const SRC_AREA = 'cuna-area'
const EMPTY_FC = { type: 'FeatureCollection', features: [] }

function pinsToGeoJSON(points) {
  return {
    type: 'FeatureCollection',
    features: (points || [])
      .filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lng))
      .map(p => ({
        type: 'Feature',
        id: p.id,
        properties: { id: p.id, price: p.price, label: p.price ? (Number(p.price) < 10000 ? '$' + Number(p.price).toLocaleString() : shortMoney(p.price)) : '' },
        geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
      })),
  }
}

function draftToGeoJSON(pts) {
  const features = pts.map(c => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: c } }))
  if (pts.length >= 2) features.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: pts } })
  if (pts.length >= 3) {
    features.push({ type: 'Feature', properties: { closing: true }, geometry: { type: 'LineString', coordinates: [pts[pts.length - 1], pts[0]] } })
  }
  return { type: 'FeatureCollection', features }
}

function areaToGeoJSON(area) {
  return area ? { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: area }] } : EMPTY_FC
}

const NO_PIN = '__none__'

const FeedMap = forwardRef(function FeedMap(
  { points, selectedIds, onToggleArea, area, onAreaChange, onClear, onOpenListing, onSelectPin, onHoverPin, quietHint = false, note, className = '', children }, ref) {
  const mapRef = useRef(null)
  const hoverId = useRef(null)
  const pressedId = useRef(null)
  const [ready, setReady] = useState(false)
  const [drawing, setDrawing] = useState(false)
  const [draft, setDraft] = useState([])
  const [areasError, setAreasError] = useState(false)
  const drawingRef = useRef(false)
  const propsRef = useRef({})
  propsRef.current = { onToggleArea, onOpenListing, onSelectPin, onHoverPin, selectedIds }
  const fittedRef = useRef(false)
  const refitAsked = useRef(false)

  // One pin drawn larger and darker: the one under the pointer (or whose
  // card is), else the one that was pressed.
  function paintLit() {
    const map = mapRef.current
    if (!map?.getLayer('pins-lit')) return
    map.setFilter('pins-lit', ['==', ['get', 'id'], hoverId.current ?? pressedId.current ?? NO_PIN])
  }
  useImperativeHandle(ref, () => ({
    highlight(id) { hoverId.current = id || null; paintLit() },
    select(id) { pressedId.current = id || null; paintLit() },
    resize() { try { mapRef.current?.resize() } catch { /* the map is gone */ } },
    // A new search: the next pins are fitted on screen again.
    refit() { fittedRef.current = false; refitAsked.current = true },
  }), [])

  function handleReady(map) {
    mapRef.current = map
    map.addSource(SRC_AREAS, { type: 'geojson', data: EMPTY_FC })
    map.addSource(SRC_AREA, { type: 'geojson', data: areaToGeoJSON(area) })
    map.addSource(SRC_PINS, { type: 'geojson', data: pinsToGeoJSON(points) })
    map.addSource(SRC_DRAW, { type: 'geojson', data: EMPTY_FC })

    // Parks, cemeteries, airports and special areas: drawn, never selectable.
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
      paint: { 'fill-color': MAP_COLORS.terracotta, 'fill-opacity': 0.03 },
    })
    map.addLayer({
      id: 'areas-selected-fill', type: 'fill', source: SRC_AREAS,
      filter: ['in', ['get', 'id'], ['literal', []]],
      paint: { 'fill-color': MAP_COLORS.terracotta, 'fill-opacity': 0.32 },
    })
    map.addLayer({
      id: 'areas-line', type: 'line', source: SRC_AREAS,
      paint: {
        'line-color': ['case', ['get', 'custom'], MAP_COLORS.clay, MAP_COLORS.warmGray],
        'line-width': ['case', ['get', 'custom'], 1.4, 0.8],
        'line-opacity': 0.8,
      },
    })
    map.addLayer({
      id: 'areas-selected-line', type: 'line', source: SRC_AREAS,
      filter: ['in', ['get', 'id'], ['literal', []]],
      paint: { 'line-color': MAP_COLORS.terracottaDark, 'line-width': 2.2 },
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
    // Drawn area
    map.addLayer({ id: 'area-fill', type: 'fill', source: SRC_AREA, paint: { 'fill-color': MAP_COLORS.terracotta, 'fill-opacity': 0.18 } })
    map.addLayer({ id: 'area-line', type: 'line', source: SRC_AREA, paint: { 'line-color': MAP_COLORS.terracottaDark, 'line-width': 2, 'line-dasharray': [2, 1.5] } })
    // Draft while drawing
    map.addLayer({
      id: 'draw-line', type: 'line', source: SRC_DRAW,
      filter: ['==', ['geometry-type'], 'LineString'],
      paint: {
        'line-color': MAP_COLORS.terracottaDark, 'line-width': 2,
        'line-dasharray': ['case', ['boolean', ['get', 'closing'], false], ['literal', [1, 2]], ['literal', [1, 0]]],
      },
    })
    map.addLayer({
      id: 'draw-points', type: 'circle', source: SRC_DRAW,
      filter: ['==', ['geometry-type'], 'Point'],
      paint: { 'circle-radius': 6, 'circle-color': MAP_COLORS.white, 'circle-stroke-color': MAP_COLORS.terracottaDark, 'circle-stroke-width': 2 },
    })
    // Pins
    map.addLayer({
      id: 'pins', type: 'circle', source: SRC_PINS,
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 5, 14, 9],
        'circle-color': MAP_COLORS.terracotta, 'circle-stroke-color': MAP_COLORS.white, 'circle-stroke-width': 2,
      },
    })
    map.addLayer({
      id: 'pins-lit', type: 'circle', source: SRC_PINS,
      filter: ['==', ['get', 'id'], hoverId.current ?? pressedId.current ?? NO_PIN],
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 8, 14, 13],
        'circle-color': MAP_COLORS.charcoal, 'circle-stroke-color': MAP_COLORS.white, 'circle-stroke-width': 3,
      },
    })
    map.addLayer({
      id: 'pins-label', type: 'symbol', source: SRC_PINS, minzoom: 13,
      layout: {
        'text-field': ['get', 'label'], 'text-size': 11, 'text-offset': [0, -1.4],
        'text-font': ['DIN Pro Bold', 'Arial Unicode MS Bold'], 'text-allow-overlap': false,
      },
      paint: { 'text-color': MAP_COLORS.charcoal, 'text-halo-color': MAP_COLORS.white, 'text-halo-width': 1.4 },
    })

    map.on('click', e => {
      if (drawingRef.current) {
        setDraft(prev => [...prev, [e.lngLat.lng, e.lngLat.lat]])
        return
      }
      const pin = map.queryRenderedFeatures(e.point, { layers: ['pins'] })[0]
      if (pin) {
        const { onSelectPin: pick, onOpenListing: open } = propsRef.current
        if (pick) pick(pin.properties.id)
        else open?.(pin.properties.id)
        return
      }
      const hood = map.queryRenderedFeatures(e.point, { layers: ['areas-fill'] })[0]
      if (hood) propsRef.current.onToggleArea?.(hood.properties.id)
    })
    for (const layer of ['pins', 'areas-fill']) {
      map.on('mouseenter', layer, () => { map.getCanvas().style.cursor = 'pointer' })
      map.on('mouseleave', layer, () => { map.getCanvas().style.cursor = '' })
    }
    // The pin under the pointer lights up, and the feed is told so it can
    // light up the matching card.
    map.on('mousemove', 'pins', e => {
      const id = e.features?.[0]?.properties?.id || null
      if (id === hoverId.current) return
      hoverId.current = id
      paintLit()
      propsRef.current.onHoverPin?.(id)
    })
    map.on('mouseleave', 'pins', () => {
      if (hoverId.current === null) return
      hoverId.current = null
      paintLit()
      propsRef.current.onHoverPin?.(null)
    })

    loadAreaShapes()
      .then(({ geojson }) => { if (map.getSource(SRC_AREAS)) map.getSource(SRC_AREAS).setData(geojson) })
      .catch(err => { console.error('Areas could not load:', err); setAreasError(true) })

    setReady(true)
  }

  // Pins follow the list.
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map?.getSource(SRC_PINS)) return
    map.getSource(SRC_PINS).setData(pinsToGeoJSON(points))
    if (!fittedRef.current && points?.length) {
      const b = bboxOf(points.filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lng)).map(p => [p.lng, p.lat]))
      if (b) {
        map.fitBounds(b, { padding: 48, maxZoom: 14, duration: 0 })
        fittedRef.current = true
      }
    } else if (refitAsked.current) {
      // The search that asked for a refit found no pins: the refit is used
      // up, so a later neighborhood tap does not move the map.
      fittedRef.current = true
    }
    refitAsked.current = false
  }, [points, ready])

  // Selection highlight.
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map?.getLayer('areas-selected-fill')) return
    const ids = [...(selectedIds || [])]
    const filter = ['in', ['get', 'id'], ['literal', ids]]
    map.setFilter('areas-selected-fill', filter)
    map.setFilter('areas-selected-line', filter)
  }, [selectedIds, ready])

  // Drawn area and the in-progress draft.
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map?.getSource(SRC_AREA)) return
    map.getSource(SRC_AREA).setData(areaToGeoJSON(area))
  }, [area, ready])
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map?.getSource(SRC_DRAW)) return
    map.getSource(SRC_DRAW).setData(drawing ? draftToGeoJSON(draft) : EMPTY_FC)
  }, [draft, drawing, ready])

  function startDrawing() {
    drawingRef.current = true
    setDrawing(true)
    setDraft([])
  }
  function cancelDrawing() {
    drawingRef.current = false
    setDrawing(false)
    setDraft([])
  }
  function finishDrawing() {
    const polygon = ringToPolygon(draft)
    drawingRef.current = false
    setDrawing(false)
    setDraft([])
    if (polygon) onAreaChange?.(polygon)
  }
  function undoPoint() {
    setDraft(prev => prev.slice(0, -1))
  }

  const hasSelection = (selectedIds && selectedIds.size > 0) || Boolean(area)

  return (
    <MapView onReady={handleReady} className={('fm-map ' + className).trim()} ariaLabel="Map of homes and neighborhoods">
      <div className="fm-tools">
        {!drawing ? (
          <>
            <Button variant="secondary" size="sm" icon={Pencil} className="fm-btn" onClick={startDrawing}>Draw area</Button>
            {hasSelection && (
              <Button variant="secondary" size="sm" icon={Eraser} className="fm-btn" onClick={onClear} aria-label="Clear the chosen areas">Clear</Button>
            )}
          </>
        ) : (
          <>
            <Button size="sm" icon={Check} disabled={draft.length < 3} onClick={finishDrawing} aria-label="Finish drawing">
              Done{draft.length ? ` (${draft.length})` : ''}
            </Button>
            {draft.length > 0 && (
              <Button variant="secondary" size="sm" icon={Undo2} className="fm-btn" onClick={undoPoint} aria-label="Remove the last corner">Undo</Button>
            )}
            <Button variant="secondary" size="sm" icon={X} className="fm-btn" onClick={cancelDrawing} aria-label="Cancel drawing">Cancel</Button>
          </>
        )}
        {note && <p className="fm-note" role="status">{note}</p>}
      </div>
      {drawing && (
        <div className="fm-hint fm-hint-dark" role="status">
          {draft.length < 3 ? 'Tap the map to add corners (at least 3)' : 'Add more corners or tap Done'}
        </div>
      )}
      {!drawing && !hasSelection && !areasError && !quietHint && (
        <div className="fm-hint">Tap a neighborhood to search inside it</div>
      )}
      {areasError && (
        <div className="fm-hint fm-hint-error" role="status">
          Neighborhood outlines did not load. Pins and drawing still work.
        </div>
      )}
      {children}
    </MapView>
  )
})

export default FeedMap
