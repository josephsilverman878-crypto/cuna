import { useId } from 'react'
import { BEDS_BUTTONS, BATHS_OPTIONS, bedsSelected, pickBeds, stepBeds, stepBaths, cleanBaths } from '../../../lib/searchFilters'
import { Chip, NumberBox } from '../../ui'
import '../../../styles/search.css'

// The Beds / baths fields of the search bar, one panel for both.
//   Bedrooms: Any, Studio, 1, 2, 3, 4+. One press is exactly that many; a
//             second press on another makes the range between them
//             (pickBeds in searchFilters.js). Or type "at least" a number.
//   Bathrooms: Any, 1+, 1.5+, 2+, 3+, one choice. Or type a number; halves
//             work (1.5 is one full bath and one half bath).
//
// props: draft (the filter set being edited), onChange(changes)
// It edits the draft and nothing else.
const BEDS_TOP = 20

// What the typed boxes hold once the person is done: bedrooms a whole
// number from 0 to 20 (a top below the bottom is dropped), bathrooms in
// halves from 1 to 20.
export function settleBeds(draft) {
  const whole = (v) => {
    const text = String(v ?? '').trim()
    if (!/^\d+$/.test(text)) return ''
    return String(Math.min(BEDS_TOP, Number(text)))
  }
  const lo = whole(draft?.beds_min)
  let hi = whole(draft?.beds_max)
  if (lo !== '' && hi !== '' && Number(hi) < Number(lo)) hi = ''
  return { beds_min: lo, beds_max: hi, baths_min: cleanBaths(draft?.baths_min) }
}

export default function BedsBathsFields({ draft, onChange }) {
  const bedsId = useId()
  const bathsId = useId()
  const bedsMin = String(draft?.beds_min ?? '')
  const bedsMax = String(draft?.beds_max ?? '')
  const baths = String(draft?.baths_min ?? '')
  const lit = bedsSelected({ beds_min: bedsMin, beds_max: bedsMax })
  // The "at least" box shows a bottom of 1 or more that has no top; a range
  // or a studio is shown by the buttons alone.
  const atLeast = bedsMax === '' && Number(bedsMin) >= 1 ? bedsMin : ''
  const setAtLeast = (v) => onChange({ beds_min: v === '0' ? '' : v, beds_max: '' })

  return (
    <div className="sb-fields">
      <div className="sb-group" role="group" aria-labelledby={bedsId}>
        <div className="sb-title" id={bedsId}>Bedrooms</div>
        <div className="sb-chips">
          {BEDS_BUTTONS.map(o => (
            <Chip key={o.value || 'any'} selected={lit.includes(o.value)} onClick={() => onChange(pickBeds({ beds_min: bedsMin, beds_max: bedsMax }, o.value))}>{o.label}</Chip>
          ))}
        </div>
        <p className="sb-hint">Pick two to choose a range.</p>
        <NumberBox
          label="Or at least this many bedrooms" placeholder="Any" value={atLeast} maxDigits={2}
          upLabel="One more bedroom" downLabel="One fewer bedroom"
          onChange={setAtLeast} onStep={dir => setAtLeast(stepBeds(atLeast, dir))}
        />
      </div>

      {/* A typed number is put into halves when the person leaves the box. */}
      <div className="sb-group" role="group" aria-labelledby={bathsId} onBlur={() => { if (cleanBaths(baths) !== baths) onChange({ baths_min: cleanBaths(baths) }) }}>
        <div className="sb-title" id={bathsId}>Bathrooms</div>
        <div className="sb-chips">
          {BATHS_OPTIONS.map(o => (
            <Chip key={o.value || 'any'} selected={baths === o.value} onClick={() => onChange({ baths_min: o.value })}>{o.label}</Chip>
          ))}
        </div>
        <NumberBox
          label="Or at least this many bathrooms" placeholder="Any" value={baths} half maxDigits={2}
          upLabel="One more bathroom" downLabel="One fewer bathroom" hint="1.5 means one full bath and one half bath."
          onChange={v => onChange({ baths_min: v })} onStep={dir => onChange({ baths_min: stepBaths(baths, dir) })}
        />
      </div>
    </div>
  )
}
