import { useId } from 'react'
import { PRICE_BASIS_OPTIONS } from '../../../lib/searchFilters'
import { Chip, Field } from '../../ui'
import '../../../styles/search.css'

// The More fields of the search bar: everything that is not its own button.
//   Size          a minimum number of square feet
//   Move-in date  "available by" a day
//   Compare prices by (Rent only): the gross rent or the net effective rent
//
// props: draft (the filter set being edited), onChange(changes), sale
// It edits the draft and nothing else.
const SQFT_TOP = 999999

// What the size box holds once the person is done: digits only, nothing for
// zero, never above the most the search can take.
export function settleMore(draft) {
  const digits = String(draft?.sqft_min ?? '').replace(/\D/g, '').replace(/^0+/, '')
  return { sqft_min: digits ? String(Math.min(SQFT_TOP, Number(digits))) : '' }
}

export default function MoreFields({ draft, onChange, sale = false }) {
  const sizeId = useId()
  const dateId = useId()
  const basisId = useId()
  const basis = draft?.price_basis === 'net' ? 'net' : 'gross'
  return (
    <div className="sb-fields">
      <div className="sb-group" role="group" aria-labelledby={sizeId}>
        <div className="sb-title" id={sizeId}>Size</div>
        <Field
          label="Minimum square feet" type="text" inputMode="numeric" autoComplete="off" placeholder="Any size"
          value={String(draft?.sqft_min ?? '')} onChange={e => onChange({ sqft_min: e.target.value.replace(/\D/g, '').slice(0, 6) })}
          hint="Cunas without a size still show."
        />
      </div>

      <div className="sb-group" role="group" aria-labelledby={dateId}>
        <div className="sb-title" id={dateId}>Move-in date</div>
        <Field
          label="Available by" type="date" value={String(draft?.move_in ?? '')} onChange={e => onChange({ move_in: e.target.value })}
          hint="Cunas without a date still show."
        />
      </div>

      {!sale && (
        <div className="sb-group" role="group" aria-labelledby={basisId}>
          <div className="sb-title" id={basisId}>Compare prices by</div>
          <div className="sb-chips">
            {PRICE_BASIS_OPTIONS.map(o => (
              <Chip key={o.value} selected={basis === o.value} onClick={() => onChange({ price_basis: o.value })}>{o.label}</Chip>
            ))}
          </div>
          <p className="sb-hint">Net effective spreads any free months over the lease. Cards show both when they differ.</p>
        </div>
      )}
    </div>
  )
}
