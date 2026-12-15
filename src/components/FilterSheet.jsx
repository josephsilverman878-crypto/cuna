import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import {
  AMENITY_OPTIONS, PETS_OPTIONS, BEDS_OPTIONS, BATHS_OPTIONS, PRICE_BASIS_OPTIONS, EMPTY_FILTERS, normalizeFilters,
} from '../lib/search'
import { groupByBorough } from '../lib/areas'
import { LISTING_TYPES } from '../lib/listingTypes'
import { Button, Chip, Field, Segmented, Sheet } from './ui'
import '../styles/pages/browse.css'

// The feed's filters, in a sheet (ui/Sheet: bottom sheet on a phone, dialog
// on a desktop). It edits a draft and hands the whole set back on Apply, so
// a half-typed price never fires a search.
//
// props: open, onClose, filters, neighborhoods (list), selectedIds (Set),
//        onApply({ filters, neighborhoodIds }),
//        countFor({ filters, neighborhoodIds }) -> Promise<{ count }>
//
// The Apply button says how many homes the draft would show ("Show 42
// homes"). countFor is the feed's: it asks the same search with the same
// frozen hidden list, so the number is the one the list will have. It is
// asked a moment after the last change, not on every keystroke, and when it
// cannot be read the button simply says "Show homes".
//
// Sort is not here: it is one tap, beside the Filters button (SortMenu).

const COUNT_WAIT_MS = 350

function Section({ title, hint, children }) {
  const id = useId()
  return (
    <section className="fs-section" aria-labelledby={id}>
      <h3 className="fs-title" id={id}>{title}</h3>
      {children}
      {hint && <p className="fs-hint">{hint}</p>}
    </section>
  )
}

function applyLabel(count, sale) {
  if (count === null || count === undefined) return sale ? 'Show homes for sale' : 'Show homes'
  if (count === 1) return 'Show 1 home'
  return `Show ${count.toLocaleString('en-US')} homes`
}

export default function FilterSheet({ open, onClose, filters, neighborhoods, selectedIds, onApply, countFor }) {
  const [draft, setDraft] = useState(() => normalizeFilters(filters))
  const [draftIds, setDraftIds] = useState(() => new Set(selectedIds || []))
  const [hoodQuery, setHoodQuery] = useState('')
  const [count, setCount] = useState(null)
  const [counting, setCounting] = useState(false)
  const countSeq = useRef(0)
  const countRef = useRef(countFor)
  countRef.current = countFor

  useEffect(() => {
    if (!open) return
    setDraft(normalizeFilters(filters))
    setDraftIds(new Set(selectedIds || []))
    setHoodQuery('')
    setCount(null)
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  // The live count: asked once the draft has been still for a moment. An
  // answer to an older draft is dropped.
  const idsKey = [...draftIds].sort().join(',')
  const draftKey = JSON.stringify(draft)
  useEffect(() => {
    if (!open || !countRef.current) return
    const seq = ++countSeq.current
    setCounting(true)
    const timer = setTimeout(() => {
      Promise.resolve(countRef.current({ filters: normalizeFilters(draft), neighborhoodIds: [...draftIds] }))
        .then(res => { if (seq === countSeq.current) { setCount(Number.isFinite(res?.count) ? res.count : null); setCounting(false) } })
        .catch(() => { if (seq === countSeq.current) { setCount(null); setCounting(false) } })
    }, COUNT_WAIT_MS)
    return () => clearTimeout(timer)
  }, [open, draftKey, idsKey]) // eslint-disable-line react-hooks/exhaustive-deps

  const grouped = useMemo(() => {
    const q = hoodQuery.trim().toLowerCase()
    const list = q ? (neighborhoods || []).filter(n => n.name.toLowerCase().includes(q)) : (neighborhoods || [])
    return groupByBorough(list)
  }, [neighborhoods, hoodQuery])

  const byId = useMemo(() => new Map((neighborhoods || []).map(n => [n.id, n])), [neighborhoods])

  function set(k, v) { setDraft(d => ({ ...d, [k]: v })) }
  function toggleIn(k, v) {
    setDraft(d => {
      const list = d[k].includes(v) ? d[k].filter(x => x !== v) : [...d[k], v]
      return { ...d, [k]: list }
    })
  }
  function toggleHood(id) {
    setDraftIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }
  // Everything off. Rent / Buy stays: it is a choice, not a filter.
  function reset() {
    setDraft(d => ({ ...EMPTY_FILTERS, listing_type: d.listing_type }))
    setDraftIds(new Set())
    setHoodQuery('')
  }
  function apply() {
    onApply({ filters: normalizeFilters(draft), neighborhoodIds: [...draftIds] })
    onClose()
  }

  const sale = draft.listing_type === 'sale'
  const min = draft.price_min === '' ? null : Number(draft.price_min)
  const max = draft.price_max === '' ? null : Number(draft.price_max)
  const priceError = min !== null && max !== null && Number.isFinite(min) && Number.isFinite(max) && min > max
    ? 'The minimum is above the maximum, so nothing can match.' : undefined
  const chosen = [...draftIds].map(id => byId.get(id)).filter(Boolean)

  return (
    <Sheet
      open={open} onClose={onClose} title="Filters" size="lg" className="fs-sheet"
      footer={(
        <>
          <Button variant="secondary" onClick={reset}>Reset</Button>
          <Button onClick={apply} className="fs-apply">{applyLabel(count, sale)}</Button>
        </>
      )}
    >
      <p className="sr-only" role="status" aria-live="polite">
        {counting ? '' : count === null ? '' : count === 1 ? '1 home matches these filters' : `${count} homes match these filters`}
      </p>

      <Section title="Looking to">
        <Segmented
          label="Rent or buy" block value={draft.listing_type} onChange={v => set('listing_type', v)}
          options={LISTING_TYPES.map(t => ({ value: t.id, label: t.label }))}
        />
      </Section>

      <Section title={sale ? 'Price' : 'Monthly rent'}>
        <div className="fs-pair">
          <Field
            label="Minimum" type="number" inputMode="numeric" min="0" placeholder="No minimum"
            value={draft.price_min} onChange={e => set('price_min', e.target.value)}
          />
          <Field
            label="Maximum" type="number" inputMode="numeric" min="0" placeholder="No maximum"
            value={draft.price_max} onChange={e => set('price_max', e.target.value)} error={priceError}
          />
        </div>
        {!sale && (
          <>
            <div className="fs-chips fs-gap" role="group" aria-label="Which rent the price range uses">
              {PRICE_BASIS_OPTIONS.map(o => (
                <Chip key={o.value} selected={draft.price_basis === o.value} onClick={() => set('price_basis', o.value)}>{o.label}</Chip>
              ))}
            </div>
            <p className="fs-hint">Net effective spreads any free months over the lease. Cards show both when they differ.</p>
          </>
        )}
      </Section>

      <Section title="Bedrooms">
        <div className="fs-chips">
          {BEDS_OPTIONS.map(o => (
            <Chip key={o.value || 'any'} selected={draft.beds_min === o.value} onClick={() => set('beds_min', o.value)}>{o.label}</Chip>
          ))}
        </div>
      </Section>

      <Section title="Bathrooms">
        <div className="fs-chips">
          {BATHS_OPTIONS.map(o => (
            <Chip key={o.value || 'any'} selected={draft.baths_min === o.value} onClick={() => set('baths_min', o.value)}>{o.label}</Chip>
          ))}
        </div>
      </Section>

      <Section title="Size">
        <Field
          label="Minimum square feet" type="number" inputMode="numeric" min="0" placeholder="Any size"
          value={draft.sqft_min} onChange={e => set('sqft_min', e.target.value)}
          hint="Homes without a size still show."
        />
      </Section>

      <Section title="Pets">
        <div className="fs-chips">
          {PETS_OPTIONS.map(o => (
            <Chip key={o.value} selected={draft.pets.includes(o.value)} onClick={() => toggleIn('pets', o.value)}>{o.label}</Chip>
          ))}
        </div>
      </Section>

      <Section title="Amenities">
        <div className="fs-chips">
          {AMENITY_OPTIONS.map(a => (
            <Chip key={a} selected={draft.amenities.includes(a)} onClick={() => toggleIn('amenities', a)}>{a}</Chip>
          ))}
        </div>
      </Section>

      <Section title={`Neighborhoods${draftIds.size ? ` (${draftIds.size})` : ''}`} hint="You can also tap neighborhoods on the map.">
        {chosen.length > 0 && (
          <ul className="fs-chips fs-chosen" aria-label="Chosen neighborhoods">
            {chosen.map(n => (
              <li key={n.id}><Chip selected onRemove={() => toggleHood(n.id)}>{n.name}</Chip></li>
            ))}
          </ul>
        )}
        <Field label="Search neighborhoods" className="fs-search">
          {(control) => (
            <div className="fs-search-box">
              <Search size={16} aria-hidden="true" />
              <input
                {...control} type="search" className="field-input" placeholder="Astoria, Park Slope..."
                value={hoodQuery} onChange={e => setHoodQuery(e.target.value)}
              />
            </div>
          )}
        </Field>
        <div className="fs-hoods" role="group" aria-label="Neighborhoods">
          {grouped.length === 0 && (
            <p className="fs-none">No neighborhood has that name. Try fewer letters.</p>
          )}
          {grouped.map(([borough, items]) => (
            <div key={borough}>
              <div className="fs-borough">{borough}</div>
              {items.map(n => (
                <label key={n.id} className={'fs-hood' + (draftIds.has(n.id) ? ' is-on' : '')}>
                  <input type="checkbox" checked={draftIds.has(n.id)} onChange={() => toggleHood(n.id)} />
                  {n.name}
                </label>
              ))}
            </div>
          ))}
        </div>
      </Section>
    </Sheet>
  )
}
