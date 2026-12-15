import { Button, Chip } from './ui'
import '../listings.css'

// The filters that are on, as removable chips above the list. One press on
// a chip's x switches that one filter off.
//
//   const chips = activeFilterChips(criteria.filters, selectedHoods, criteria.area)   // src/lib/search.js
//   <ActiveFilterChips chips={chips}
//     onRemove={(patch) => applyCriteria(patch)}
//     onClear={() => applyCriteria(clearFiltersPatch(criteria.filters))} />
//
// Shows nothing when no filter is on. `children` go at the end of the row
// (for example a "Save search" button).
export default function ActiveFilterChips({ chips = [], onRemove, onClear, label = 'Filters that are on', className = '', children }) {
  if (chips.length === 0 && !children) return null
  return (
    <div className={('ls-filterchips ' + className).trim()}>
      {chips.length > 0 && (
        <ul className="ls-filterchips-list" aria-label={label}>
          {chips.map(chip => (
            <li key={chip.key}>
              <Chip selected removeLabel={`Remove filter: ${chip.label}`} onRemove={() => onRemove?.(chip.patch, chip)}>{chip.label}</Chip>
            </li>
          ))}
        </ul>
      )}
      {chips.length > 1 && onClear && <Button variant="text" size="sm" onClick={onClear}>Clear all</Button>}
      {children}
    </div>
  )
}
