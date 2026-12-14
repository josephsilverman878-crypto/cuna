import { ArrowUpDown, Check } from 'lucide-react'
import { Menu } from './ui'
import { sortOptions, sortLabel } from '../lib/search'
import '../listings.css'

// Sort in one tap: a button that says the current order and opens the list.
//   <SortMenu value={criteria.sort} listingType={criteria.filters.listing_type}
//     onChange={(sort) => applyCriteria({ sort })} />
// The choices come from SORTS in src/lib/search.js ("Net effective" is left
// out for homes for sale).

// Keeps the words lined up on the rows that have no tick.
function NoTick() { return <span className="ls-sort-gap" aria-hidden="true" /> }

export default function SortMenu({ value, onChange, listingType = 'rent', align = 'end', className = '' }) {
  const options = sortOptions(listingType)
  const current = options.find(o => o.id === value) || options[0]
  return (
    <Menu
      label={`Sort. Now: ${current.label}`}
      text={<><span className="sr-only">Sort: </span>{sortLabel(current.id)}</>}
      icon={ArrowUpDown} align={align} className={('ls-sort ' + className).trim()}
      buttonClassName="btn-secondary btn-sm"
      items={options.map(o => ({
        key: o.id,
        icon: o.id === current.id ? Check : NoTick,
        label: o.id === current.id ? <>{o.label}<span className="sr-only"> (chosen)</span></> : o.label,
        onSelect: () => { if (o.id !== current.id) onChange?.(o.id) },
      }))}
    />
  )
}
