import { AMENITY_OPTIONS } from '../../../lib/searchFilters'
import { Chip } from '../../ui'
import '../../../styles/search.css'

// The Amenities fields of the search bar: the eleven stored labels as chips
// (AMENITY_OPTIONS; they match what posting stores, so never rename one
// here). Picking more than one shows Cunas that have ALL of them.
//
// props: draft (the filter set being edited), onChange(changes)
// It edits the draft and nothing else.
export default function AmenityFields({ draft, onChange }) {
  const picked = Array.isArray(draft?.amenities) ? draft.amenities : []
  const toggle = (label) => onChange({ amenities: picked.includes(label) ? picked.filter(a => a !== label) : [...picked, label] })
  return (
    <div className="sb-fields">
      <div className="sb-chips" role="group" aria-label="Amenities">
        {AMENITY_OPTIONS.map(a => (
          <Chip key={a} selected={picked.includes(a)} onClick={() => toggle(a)}>{a}</Chip>
        ))}
      </div>
      <p className="sb-hint">Shows Cunas that have all of the ones you pick.</p>
    </div>
  )
}
