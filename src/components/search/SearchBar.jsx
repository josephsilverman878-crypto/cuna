import { Suspense, lazy, useEffect, useRef, useState } from 'react'
import { SlidersHorizontal } from 'lucide-react'
import {
  EMPTY_FILTERS, PETS_OPTIONS, normalizeFilters, countActiveFilters, clearFiltersPatch, switchListingType,
  priceLabel, bedsLabel, bathsLabel,
} from '../../lib/searchFilters'
import { selectionChips } from '../../lib/areaGroups'
import { LISTING_TYPES } from '../../lib/listingTypes'
import { Badge, Button, Popover, Segmented, Sheet } from '../ui'
import FilterSheet from '../FilterSheet'
import LocationFields from './fields/LocationFields'
import PriceFields, { priceError, settlePrice } from './fields/PriceFields'
import BedsBathsFields, { settleBeds } from './fields/BedsBathsFields'
import PetsFields from './fields/PetsFields'
import AmenityFields from './fields/AmenityFields'
import MoreFields, { settleMore } from './fields/MoreFields'
import '../../styles/search.css'

// The ONE search bar. Browse (src/pages/Feed.jsx) draws it in its sticky
// bar, and the home page draws the same component through its thin host
// (src/components/landing/SearchBar.jsx).
//
//   <SearchBar criteria={{ filters, neighborhoodIds, area }} neighborhoods={rows} wide={bool}
//              onChange={(patch) => ...} countFor={fn} end={node} openSignal={n} />
//
// criteria       the search as it stands; the bar never keeps its own copy.
// onChange(patch) one committed change: { filters } (the WHOLE next filter
//                set, because the page replaces filters, it does not merge
//                them), { neighborhoodIds }, { area }, or any mix.
// countFor       optional, ({ filters, neighborhoodIds }) -> Promise<{ count }>:
//                the number on the Filters sheet's button on a phone.
// end            what the page puts at the end of the row (Save search, and
//                on the home page the Search button). Give it the class
//                `sb-end` so it sits at the right.
// openSignal     a number. When it goes up: on a phone the Filters sheet
//                opens; on a wide screen nothing opens and the Location
//                button takes the keyboard.
//
// Wide (the page says so with `wide`, 1024px and up): one row. Rent / Buy,
// then six buttons that each open a small panel (the shared Popover) in
// this order: Location, Price, Beds / baths, Pets, Amenities, More; then
// "Clear all" when any filter is on, then `end`.
// Narrow: Rent / Buy, a Location button and ONE Filters button. Location
// opens a sheet; Filters opens FilterSheet, which stacks the same fields.
//
// Every panel edits a DRAFT. Nothing is committed while a person types:
// "Done" or a press outside commits once (only if the draft differs), Escape
// drops it, "Reset" switches that one filter off in the draft and leaves the
// panel open. A panel whose fields hold a mistake stays open on Done.
//
// The bar fetches nothing, saves nothing and never goes anywhere: the page
// does all of that from onChange. The window with every neighborhood
// (AreaPicker) is loaded only after "See all neighborhoods" was pressed.
const AreaPicker = lazy(() => import('../AreaPicker'))

const TYPE_OPTIONS = LISTING_TYPES.map(t => ({ value: t.id, label: t.label }))

// The filter keys each panel owns. A commit writes only its own keys over
// the search as it stands, so one panel can never undo another.
const KEYS = {
  price: ['price_min', 'price_max'],
  beds: ['beds_min', 'beds_max', 'baths_min'],
  pets: ['pets'],
  amenities: ['amenities'],
  more: ['sqft_min', 'move_in', 'price_basis'],
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

// What each button reads. The plain name when its filter is off.
function locationText(ids, rows, area) {
  const labels = selectionChips(ids, rows).map(c => c.label)
  if (area) labels.push('Drawn area')
  if (labels.length === 0) return ids.length ? `Location (${ids.length})` : ''
  return labels.length === 1 ? labels[0] : `${labels[0]} +${labels.length - 1}`
}
function petsText(pets) {
  if (pets.length === 0) return ''
  if (pets.length === 1) return PETS_OPTIONS.find(o => o.value === pets[0])?.label || 'Pets (1)'
  return `Pets (${pets.length})`
}
// "Net effective rent" counts only when it does something: with a price set,
// as filtersForServer() and the address have it.
function moreCount(f) {
  const net = f.price_basis === 'net' && f.listing_type !== 'sale' && (f.price_min !== '' || f.price_max !== '')
  return (f.sqft_min !== '' ? 1 : 0) + (f.move_in ? 1 : 0) + (net ? 1 : 0)
}

export default function SearchBar({ criteria, neighborhoods = [], wide = false, onChange, countFor, end, openSignal = 0, className = '' }) {
  // The search as it stands. Kept in a ref as well, brought up to date at
  // once on every commit: two commits can follow each other before the page
  // has drawn the first (a press on the next button commits the open panel).
  const now = {
    filters: normalizeFilters(criteria?.filters),
    neighborhoodIds: Array.isArray(criteria?.neighborhoodIds) ? criteria.neighborhoodIds : [],
    area: criteria?.area || null,
  }
  const live = useRef(now)
  live.current = now

  // The draft of the one panel (or the Location sheet) that is open.
  const [draft, setDraftState] = useState(now)
  const draftRef = useRef(draft)
  const setDraft = (next) => { draftRef.current = next; setDraftState(next) }

  const [filtersOpen, setFiltersOpen] = useState(false)
  const [placeOpen, setPlaceOpen] = useState(false)
  // The window with every neighborhood: loaded on the first press, kept after.
  const [pickerEver, setPickerEver] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const placePop = useRef(null)
  const placeBtn = useRef(null)

  function change(patch) {
    live.current = { ...live.current, ...patch }
    if (press.current) press.current.changed = true
    onChange?.(patch)
  }

  // A press on a button of the row commits the open panel first, and the
  // commit can change a button's words ("Price" becomes "Up to $4,500"), so
  // the row moves under the pointer and the browser would drop the click.
  // The button that was pressed still gets it. Only when a commit happened
  // during this very press: a press dragged off a button on purpose stays
  // cancelled.
  const press = useRef(null)
  function onPointerDownCapture(e) {
    const el = e.target?.closest?.('button')
    if (!el || el.closest('.pop-panel')) { press.current = null; return }
    const p = { changed: false }
    press.current = p
    const done = (up) => {
      window.removeEventListener('pointerup', done)
      window.removeEventListener('pointercancel', done)
      if (press.current !== p) return
      press.current = null
      if (up.type !== 'pointerup' || !p.changed || !el.isConnected || el.contains(up.target)) return
      el.click()
    }
    window.addEventListener('pointerup', done)
    window.addEventListener('pointercancel', done)
  }

  // ---- the five filter panels ----
  const openDraft = () => setDraft(live.current)
  const editFilters = (changes) => setDraft({ ...draftRef.current, filters: { ...draftRef.current.filters, ...changes } })
  const settled = (filters) => ({ ...filters, ...settlePrice(filters), ...settleBeds(filters), ...settleMore(filters) })
  // Done: false keeps the panel open (a minimum above the maximum).
  function commitFilters(panel) {
    const mine = normalizeFilters(settled(draftRef.current.filters))
    if (panel === 'price' && priceError(mine)) return false
    const next = { ...live.current.filters }
    let changed = false
    for (const k of KEYS[panel]) {
      if (same(next[k], mine[k])) continue
      next[k] = mine[k]
      changed = true
    }
    if (changed) change({ filters: next })
    return true
  }
  const resetFilters = (panel) => editFilters(Object.fromEntries(KEYS[panel].map(k => [k, EMPTY_FILTERS[k]])))

  // ---- Location ----
  const editPlace = (changes) => setDraft({ ...draftRef.current, ...changes })
  function placePatch() {
    const d = draftRef.current
    const patch = {}
    if (!same(d.neighborhoodIds, live.current.neighborhoodIds)) patch.neighborhoodIds = d.neighborhoodIds
    if (!same(d.area, live.current.area)) patch.area = d.area
    return patch
  }
  function commitPlace() {
    const patch = placePatch()
    if (Object.keys(patch).length) change(patch)
    return true
  }
  const resetPlace = () => editPlace({ neighborhoodIds: [], area: null })
  // "See all neighborhoods": the small panel closes (its draft is kept) and
  // the window opens from the draft's picks.
  function seeAll() {
    placePop.current?.close()
    setPlaceOpen(false)
    setPickerEver(true)
    setPickerOpen(true)
  }
  // Apply in the window: the picks, and a drawn area taken off in the small
  // panel just before, in ONE change.
  function applyPicker(ids) {
    const patch = { neighborhoodIds: ids }
    if (!same(draftRef.current.area, live.current.area)) patch.area = draftRef.current.area
    if (same(ids, live.current.neighborhoodIds)) delete patch.neighborhoodIds
    if (Object.keys(patch).length) change(patch)
  }
  // The window took the keyboard; when it closes, the Location button has it.
  const pickerWas = useRef(false)
  useEffect(() => {
    if (pickerWas.current && !pickerOpen) (placePop.current || placeBtn.current)?.focus()
    pickerWas.current = pickerOpen
  }, [pickerOpen])

  // ---- Rent / Buy, Clear all ----
  function pickType(type) {
    const next = switchListingType(live.current.filters, type)
    if (next !== live.current.filters) change({ filters: next })
  }
  const clearAll = () => change(clearFiltersPatch(live.current.filters))

  // ---- the page asks for the filters (an address with ?filters=1) ----
  const seen = useRef(0)
  useEffect(() => {
    const n = Number(openSignal) || 0
    if (n <= seen.current) { seen.current = n; return }
    seen.current = n
    if (wide) placePop.current?.focus()
    else setFiltersOpen(true)
  }, [openSignal]) // eslint-disable-line react-hooks/exhaustive-deps

  // Enter in a box of an open panel is "Done". It must never send the form
  // the bar may sit in (the home page): that would drop what was typed.
  function onKeyDown(e) {
    if (e.key !== 'Enter' || e.defaultPrevented) return
    const el = e.target
    if (el?.tagName !== 'INPUT' || ['button', 'submit', 'checkbox', 'radio'].includes(el.type)) return
    const panel = el.closest('.pop-panel')
    if (!panel) return
    e.preventDefault()
    panel.querySelector('.pop-done')?.click()
  }

  // A phone turned sideways into the wide layout: its sheets go.
  useEffect(() => { if (wide) { setFiltersOpen(false); setPlaceOpen(false) } }, [wide])

  const f = now.filters
  const sale = f.listing_type === 'sale'
  const place = locationText(now.neighborhoodIds, neighborhoods, now.area)
  const price = priceLabel(f)
  const beds = [bedsLabel(f.beds_min, f.beds_max), bathsLabel(f.baths_min)].filter(Boolean).join(', ')
  const pets = petsText(f.pets)
  const amenities = f.amenities.length ? `Amenities (${f.amenities.length})` : ''
  const more = moreCount(f) ? `More (${moreCount(f)})` : ''
  const anyOn = countActiveFilters(f, now.neighborhoodIds, now.area) > 0
  const filtersOn = countActiveFilters(f)

  const rentOrBuy = <Segmented label="Rent or buy" size="sm" value={f.listing_type} onChange={pickType} options={TYPE_OPTIONS} />
  const picker = pickerEver && (
    <Suspense fallback={null}>
      <AreaPicker
        open={pickerOpen} onClose={() => setPickerOpen(false)} neighborhoods={neighborhoods}
        selectedIds={draft.neighborhoodIds} onApply={applyPicker}
      />
    </Suspense>
  )
  const cls = ['sb', wide ? 'sb-wide' : 'sb-narrow', className].filter(Boolean).join(' ')

  if (wide) {
    return (
      <div className={cls} role="group" aria-label="Search filters" onKeyDown={onKeyDown} onPointerDownCapture={onPointerDownCapture}>
        {rentOrBuy}
        <Popover
          ref={placePop} label="Location" text={place || undefined} active={Boolean(place)} width="lg"
          onOpen={openDraft} onDone={commitPlace} onReset={resetPlace}
        >
          <LocationFields draft={draft} onChange={editPlace} neighborhoods={neighborhoods} onSeeAll={seeAll} />
        </Popover>
        <Popover
          label="Price" text={price || undefined} active={Boolean(price)} width="lg"
          onOpen={openDraft} onDone={() => commitFilters('price')} onReset={() => resetFilters('price')}
        >
          <PriceFields draft={draft.filters} onChange={editFilters} sale={sale} />
        </Popover>
        <Popover
          label="Beds / baths" text={beds || undefined} active={Boolean(beds)}
          onOpen={openDraft} onDone={() => commitFilters('beds')} onReset={() => resetFilters('beds')}
        >
          <BedsBathsFields draft={draft.filters} onChange={editFilters} sale={sale} />
        </Popover>
        <Popover
          label="Pets" text={pets || undefined} active={Boolean(pets)}
          onOpen={openDraft} onDone={() => commitFilters('pets')} onReset={() => resetFilters('pets')}
        >
          <PetsFields draft={draft.filters} onChange={editFilters} sale={sale} />
        </Popover>
        <Popover
          label="Amenities" text={amenities || undefined} active={Boolean(amenities)}
          onOpen={openDraft} onDone={() => commitFilters('amenities')} onReset={() => resetFilters('amenities')}
        >
          <AmenityFields draft={draft.filters} onChange={editFilters} sale={sale} />
        </Popover>
        <Popover
          label="More" text={more || undefined} active={Boolean(more)} align="end"
          onOpen={openDraft} onDone={() => commitFilters('more')} onReset={() => resetFilters('more')}
        >
          <MoreFields draft={draft.filters} onChange={editFilters} sale={sale} />
        </Popover>
        {anyOn && <Button variant="text" size="sm" className="sb-clear" onClick={clearAll}>Clear all</Button>}
        {end}
        {picker}
      </div>
    )
  }

  return (
    <div className={cls} role="group" aria-label="Search filters">
      {rentOrBuy}
      <button
        ref={placeBtn} type="button" className={'btn-secondary btn-neutral btn-sm pop-btn' + (place ? ' is-on' : '')}
        aria-haspopup="dialog" aria-label={place ? `Location: ${place}` : undefined}
        onClick={() => { openDraft(); setPlaceOpen(true) }}
      >
        <span className="pop-btn-text" title={place || 'Location'}>{place || 'Location'}</span>
      </button>
      {/* The icon gives its place to the count when filters are on, so the row stays one line on a phone. */}
      <Button variant="secondary" size="sm" className="btn-neutral" icon={filtersOn > 0 ? undefined : SlidersHorizontal} aria-haspopup="dialog" onClick={() => setFiltersOpen(true)}>
        Filters
        {filtersOn > 0 && <Badge tone="brand" className="sb-count"><span aria-hidden="true">{filtersOn}</span><span className="sr-only">, {filtersOn} on</span></Badge>}
      </Button>
      {end}

      <Sheet
        open={placeOpen} onClose={() => setPlaceOpen(false)} title="Location" size="lg"
        footer={(
          <>
            <Button variant="secondary" onClick={resetPlace}>Reset</Button>
            <Button onClick={() => { commitPlace(); setPlaceOpen(false) }}>Done</Button>
          </>
        )}
      >
        <LocationFields draft={draft} onChange={editPlace} neighborhoods={neighborhoods} onSeeAll={seeAll} />
      </Sheet>
      <FilterSheet
        open={filtersOpen} onClose={() => setFiltersOpen(false)} filters={f}
        countFor={countFor ? ({ filters }) => countFor({ filters, neighborhoodIds: live.current.neighborhoodIds }) : undefined}
        onApply={({ filters }) => { if (!same(normalizeFilters(filters), live.current.filters)) change({ filters }) }}
      />
      {picker}
    </div>
  )
}
