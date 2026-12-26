import { useEffect, useId, useRef, useState } from 'react'
import { EMPTY_FILTERS, normalizeFilters } from '../lib/search'
import { Button, Sheet } from './ui'
import PriceFields, { priceError, settlePrice } from './search/fields/PriceFields'
import BedsBathsFields, { settleBeds } from './search/fields/BedsBathsFields'
import PetsFields from './search/fields/PetsFields'
import AmenityFields from './search/fields/AmenityFields'
import MoreFields, { settleMore } from './search/fields/MoreFields'
import '../styles/search.css'

// The search bar's filters on a phone, in a sheet (ui/Sheet: bottom sheet on
// a phone, dialog on a desktop). The search bar's ONE "Filters" button opens
// it (src/components/search/SearchBar.jsx). It stacks the SAME field
// components the bar's panels hold, in the bar's order: Price, Beds and
// baths, Pets, Amenities, then what More holds (size, move-in date and, for
// rentals, which rent the price uses). Location has its own button beside
// Filters, and Rent / Buy is the switch in the bar, so neither is repeated.
//
// It edits a draft and hands the whole set back on its button, so a
// half-typed price never fires a search.
//
// props: open, onClose, filters, onApply({ filters }),
//        countFor({ filters }) -> Promise<{ count }>   (optional)
//
// The button says how many Cunas the draft would show ("Show 42 Cunas").
// countFor is the page's: it asks the same search the list uses, so the
// number is the one the list will have. It is asked a moment after the last
// change, not on every keystroke, and when it cannot be read (or the page
// gives no countFor, as the home page does) the button simply says
// "Show Cunas".
//
// Sort is not here: it is one tap, beside the heading over the list.

const COUNT_WAIT_MS = 350

function Section({ title, children }) {
  const id = useId()
  return (
    <section className="sb-section" aria-labelledby={title ? id : undefined} aria-label={title ? undefined : 'More filters'}>
      {title && <h3 className="sb-section-title" id={id}>{title}</h3>}
      {children}
    </section>
  )
}

function applyLabel(count) {
  if (count === null || count === undefined) return 'Show Cunas'
  if (count === 1) return 'Show 1 Cuna'
  return `Show ${count.toLocaleString('en-US')} Cunas`
}

// The draft as the search takes it: typed numbers tidied (a price is
// digits, bathrooms are in halves).
const settled = (draft) => normalizeFilters({ ...draft, ...settlePrice(draft), ...settleBeds(draft), ...settleMore(draft) })

export default function FilterSheet({ open, onClose, filters, onApply, countFor }) {
  const [draft, setDraft] = useState(() => normalizeFilters(filters))
  const [count, setCount] = useState(null)
  const [counting, setCounting] = useState(false)
  const countSeq = useRef(0)
  const countRef = useRef(countFor)
  countRef.current = countFor
  const top = useRef(null)

  useEffect(() => {
    if (!open) return
    setDraft(normalizeFilters(filters))
    setCount(null)
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  // The live count: asked once the draft has been still for a moment. An
  // answer to an older draft is dropped.
  const draftKey = JSON.stringify(draft)
  useEffect(() => {
    if (!open || !countRef.current) return
    const seq = ++countSeq.current
    setCounting(true)
    const timer = setTimeout(() => {
      Promise.resolve(countRef.current({ filters: settled(draft) }))
        .then(res => { if (seq === countSeq.current) { setCount(Number.isFinite(res?.count) ? res.count : null); setCounting(false) } })
        .catch(() => { if (seq === countSeq.current) { setCount(null); setCounting(false) } })
    }, COUNT_WAIT_MS)
    return () => clearTimeout(timer)
  }, [open, draftKey]) // eslint-disable-line react-hooks/exhaustive-deps

  const edit = (changes) => setDraft(d => ({ ...d, ...changes }))
  // Everything off. Rent / Buy stays: it is a choice, not a filter.
  function reset() {
    setDraft(d => ({ ...EMPTY_FILTERS, listing_type: d.listing_type }))
  }
  // A minimum above the maximum is not applied: the sheet stays open on the
  // line that says so.
  function apply() {
    if (priceError(draft)) { top.current?.scrollIntoView({ block: 'start' }); return }
    onApply({ filters: settled(draft) })
    onClose()
  }

  const sale = draft.listing_type === 'sale'

  return (
    <Sheet
      open={open} onClose={onClose} title="Filters" size="lg" className="sb-sheet"
      footer={(
        <>
          <Button variant="secondary" onClick={reset}>Reset</Button>
          <Button onClick={apply} className="sb-apply">{applyLabel(count)}</Button>
        </>
      )}
    >
      <p className="sr-only" role="status" aria-live="polite">
        {counting ? '' : count === null ? '' : count === 1 ? '1 Cuna matches these filters' : `${count} Cunas match these filters`}
      </p>

      {/* The sheet opens with the keyboard down: this takes the focus, not the first price box. */}
      <div ref={top} tabIndex={-1} data-autofocus />
      <Section title="Price">
        <PriceFields draft={draft} onChange={edit} sale={sale} />
      </Section>
      <Section title="Beds and baths">
        <BedsBathsFields draft={draft} onChange={edit} sale={sale} />
      </Section>
      <Section title="Pets">
        <PetsFields draft={draft} onChange={edit} sale={sale} />
      </Section>
      <Section title="Amenities">
        <AmenityFields draft={draft} onChange={edit} sale={sale} />
      </Section>
      {/* Size, Move-in date and, for rentals, which rent the price uses: each under its own small heading. */}
      <Section>
        <MoreFields draft={draft} onChange={edit} sale={sale} />
      </Section>
    </Sheet>
  )
}
