import { PETS_OPTIONS } from '../../../lib/searchFilters'
import { Chip } from '../../ui'
import '../../../styles/search.css'

// The Pets fields of the search bar: the pet policies a Cuna can have, as
// chips. Picking more than one shows Cunas with ANY of them.
//
// props: draft (the filter set being edited), onChange(changes)
// It edits the draft and nothing else.
export default function PetsFields({ draft, onChange }) {
  const picked = Array.isArray(draft?.pets) ? draft.pets : []
  const toggle = (value) => onChange({ pets: picked.includes(value) ? picked.filter(v => v !== value) : [...picked, value] })
  return (
    <div className="sb-fields">
      <div className="sb-chips" role="group" aria-label="Pet policy">
        {PETS_OPTIONS.map(o => (
          <Chip key={o.value} selected={picked.includes(o.value)} onClick={() => toggle(o.value)}>{o.label}</Chip>
        ))}
      </div>
      <p className="sb-hint">Shows Cunas with any policy you pick.</p>
    </div>
  )
}
