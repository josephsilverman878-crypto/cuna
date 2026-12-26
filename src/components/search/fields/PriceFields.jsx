import { useId } from 'react'
import { AlertCircle } from 'lucide-react'
import { PRICE_CEILING, pricePresets, priceStep } from '../../../lib/searchFilters'
import { NumberBox } from '../../ui'
import '../../../styles/search.css'

// The Price fields of the search bar: a minimum and a maximum. Each is a
// box that takes any whole number, with arrows that step it (priceStep in
// searchFilters.js: $1,000 at a time up to $10,000 for a rent, then $10,000
// at a time; $100,000 and $1,000,000 for a sale), and under it a list of
// the same amounts to pick from. The maximum has no top: the list ends, and
// typing or the arrow goes past it.
//
// props: draft (the filter set being edited), onChange(changes), sale
// It edits the draft and nothing else: no search, no address, no storage.
// The search bar puts it in a Popover; the Filters sheet stacks it.
const usd = (n) => '$' + Number(n).toLocaleString('en-US')

// What the two boxes hold once the person is done: digits only, nothing for
// zero, never above the most the search can take.
export function settlePrice(draft) {
  const one = (v) => {
    const digits = String(v ?? '').replace(/\D/g, '').replace(/^0+/, '')
    if (!digits) return ''
    return String(Math.min(PRICE_CEILING, Number(digits)))
  }
  return { price_min: one(draft?.price_min), price_max: one(draft?.price_max) }
}

// The one mistake these fields can hold. '' when there is none.
export function priceError(draft) {
  const { price_min: lo, price_max: hi } = settlePrice(draft)
  return lo !== '' && hi !== '' && Number(lo) > Number(hi) ? 'The minimum is above the maximum, so nothing can match.' : ''
}

function Amount({ label, none, value, presets, upLabel, downLabel, onValue, onStep }) {
  const pickId = useId()
  const typed = value !== '' && !presets.includes(Number(value))
  const options = typed ? [...presets, Number(value)].sort((a, b) => a - b) : presets
  return (
    <div className="sb-col" role="group" aria-label={label}>
      <NumberBox
        label={label} prefix="$" placeholder={none} value={value}
        upLabel={upLabel} downLabel={downLabel} onChange={onValue} onStep={onStep}
      />
      <label className="sr-only" htmlFor={pickId}>Pick an amount</label>
      <select id={pickId} className="field-input" value={value} onChange={e => onValue(e.target.value)}>
        <option value="">{none}</option>
        {options.map(n => <option key={n} value={String(n)}>{usd(n)}</option>)}
      </select>
    </div>
  )
}

export default function PriceFields({ draft, onChange, sale = false }) {
  const type = sale ? 'sale' : 'rent'
  const presets = pricePresets(type)
  const min = String(draft?.price_min ?? '')
  const max = String(draft?.price_max ?? '')
  const error = priceError(draft)
  return (
    <div className="sb-fields">
      <div className="sb-title">{sale ? 'Asking price' : 'Monthly rent'}</div>
      <div className="sb-pair">
        <Amount
          label="Minimum" none="No min" value={min} presets={presets}
          upLabel="Raise the minimum" downLabel="Lower the minimum"
          onValue={v => onChange({ price_min: v })}
          onStep={dir => onChange({ price_min: priceStep(type, min, dir) })}
        />
        <Amount
          label="Maximum" none="No max" value={max} presets={presets}
          upLabel="Raise the maximum" downLabel="Lower the maximum"
          onValue={v => onChange({ price_max: v })}
          onStep={dir => onChange({ price_max: priceStep(type, max, dir) })}
        />
      </div>
      {/* Under both boxes, at the panel's full width, and read out when it appears. */}
      {error && <div className="field-error" role="alert"><AlertCircle size={14} aria-hidden="true" /><span>{error}</span></div>}
    </div>
  )
}
