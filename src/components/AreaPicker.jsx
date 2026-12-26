import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { Button, Sheet } from './ui'
import AreaBrowser from './AreaBrowser'
import { BOROUGH_TABS, toggleIds } from '../lib/areaGroups'
import { listAreaCodes } from '../lib/areas'
import { mapsEnabled } from '../lib/mapbox'
import '../styles/pages/public.css'

// The map comes after the list: it is fetched only when this window opens,
// and only when maps are switched on.
const AreaMap = lazy(() => import('./AreaMap'))

// The "Select your neighborhood" window, opened from the search bar's
// Location panel by "See all neighborhoods". The map on the left, the
// borough tabs and their neighborhoods on the right (on a phone: a short map,
// then the tabs and the list). Ticking a name fills its shape; tapping a
// shape ticks its name.
//
// Ticks are a DRAFT: "Apply" hands them back (onApply(ids)) and closes.
// Closing with the X or Escape changes nothing.
//
// The list is passed in. The only thing asked for here is the city's area
// codes (listAreaCodes), which put the neighborhoods in groups; nothing
// waits for them, and without them each borough is one A to Z list.
// With no map (no token, or a device that cannot draw one) the tabs and the
// list work alone.
export default function AreaPicker({ open, onClose, neighborhoods = [], selectedIds = [], onApply }) {
  const [draft, setDraft] = useState(selectedIds || [])
  const [borough, setBorough] = useState(null)
  const [codes, setCodes] = useState(null)
  const [hoverId, setHoverId] = useState(null)
  const [revealId, setRevealId] = useState(null)
  const [mapOff, setMapOff] = useState(false)

  const known = useMemo(() => new Map((neighborhoods || []).filter(n => !n.kind || n.kind === 'neighborhood').map(n => [n.id, n])), [neighborhoods])

  // Each opening starts from what the search holds now, on the tab of the
  // first neighborhood already picked, or else the first tab, so the map
  // and the list open on the same borough.
  useEffect(() => {
    if (!open) return
    setDraft(selectedIds || [])
    const rows = [...known.values()]
    setBorough(known.get((selectedIds || [])[0])?.borough || BOROUGH_TABS.find(b => rows.some(n => n.borough === b)) || null)
    setHoverId(null)
    setRevealId(null)
    let cancelled = false
    listAreaCodes().then(answer => { if (!cancelled) setCodes(answer || null) })
    return () => { cancelled = true }
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  const picked = draft.filter(id => known.has(id)).length

  // A shape was tapped: tick or untick it, and show its row.
  const toggleArea = useCallback((id, props) => {
    const row = known.get(id)
    if (!row && known.size > 0) return
    setDraft(d => toggleIds(d, [id], !d.includes(id)))
    const where = row?.borough || props?.borough
    if (where) setBorough(where)
    setRevealId(id)
  }, [known])

  const apply = () => { onApply?.(draft); onClose?.() }
  const withMap = mapsEnabled() && !mapOff

  return (
    <Sheet
      open={open} onClose={onClose} title="Select your neighborhood" size="xl"
      className="pp-area-sheet"
      footer={<>
        <Button variant="text" onClick={() => setDraft([])} disabled={draft.length === 0}>Reset</Button>
        <Button onClick={apply}>{picked > 0 ? `Apply (${picked})` : 'Apply'}</Button>
      </>}
    >
      {known.size === 0 ? (
        <p>The neighborhoods did not load. Close this and try again.</p>
      ) : (
        <div className="pp-area-win">
          {withMap && (
            <div className="pp-area-win-map">
              <Suspense fallback={<div className="pp-area-map pp-area-map-wait" />}>
                <AreaMap
                  selectedIds={draft} hoverId={hoverId} borough={borough || undefined} onToggleArea={toggleArea}
                  onError={() => setMapOff(true)} hint={picked === 0 ? 'Tap an area on the map to pick it' : ''}
                />
              </Suspense>
            </div>
          )}
          <div className="pp-area-win-list">
            <AreaBrowser
              mode="pick" neighborhoods={neighborhoods} codes={codes} borough={borough || undefined} onBorough={setBorough}
              selectedIds={draft} onChange={setDraft} onHover={setHoverId} revealId={revealId}
            />
          </div>
        </div>
      )}
    </Sheet>
  )
}
