import { useMemo, useRef, useState } from 'react'
import { findAreas } from '../../../lib/areaMatch'
import { selectionChips, toggleIds } from '../../../lib/areaGroups'
import { Button, Chip, Field } from '../../ui'
import '../../../styles/search.css'

// The Location fields of the search bar: type a neighborhood or a borough
// and pick it from the matches, see the picks as chips that can be taken
// off, or open the window with every neighborhood ("See all
// neighborhoods").
//
// props: draft ({ neighborhoodIds, area } being edited), onChange(changes),
//        neighborhoods (the list the page already loaded), onSeeAll()
// It edits the draft and nothing else. The matches come from findAreas()
// in src/lib/areaMatch.js, the ONE matcher; a whole borough is offered as
// "All Brooklyn" and shows as one chip (selectionChips in areaGroups.js).
// A drawn area is made on the map; here it can only be taken off.
export default function LocationFields({ draft, onChange, neighborhoods, onSeeAll }) {
  const [text, setText] = useState('')
  const input = useRef(null)
  // Parks, cemeteries and airports are on the map but cannot be searched in.
  const rows = useMemo(() => (neighborhoods || []).filter(n => n && (!n.kind || n.kind === 'neighborhood')), [neighborhoods])
  const ids = Array.isArray(draft?.neighborhoodIds) ? draft.neighborhoodIds : []
  const area = draft?.area || null
  const matches = useMemo(() => findAreas(rows, text, { limit: 8, boroughs: true }), [rows, text])
  const chips = useMemo(() => selectionChips(ids, rows), [ids, rows])
  const typed = text.trim() !== ''

  function pick(row) {
    onChange({ neighborhoodIds: toggleIds(ids, row.whole ? row.ids : [row.id], true) })
    setText('')
    input.current?.focus()
  }
  function onKeyDown(e) {
    // Enter takes the first match; it never sends the form the bar may sit in.
    if (e.key !== 'Enter') return
    e.preventDefault()
    if (matches[0]) pick(matches[0])
  }

  return (
    <div className="sb-fields">
      <Field label="Search by neighborhood or borough">
        {(control) => (
          <input
            {...control} ref={input} type="search" className="field-input" autoComplete="off" enterKeyHint="done"
            placeholder="Park Slope, Astoria, Brooklyn..." value={text}
            onChange={e => setText(e.target.value)} onKeyDown={onKeyDown}
          />
        )}
      </Field>
      {typed && matches.length > 0 && (
        <ul className="sb-suggest" aria-label="Matches">
          {matches.map(row => (
            <li key={row.id}>
              <button type="button" className="sb-suggest-row" onClick={() => pick(row)}>
                <span className="sb-suggest-name">{row.name}</span>
                <span className="sb-suggest-boro">{row.borough}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {typed && matches.length === 0 && <p className="sb-hint" role="status">No neighborhood has that name. Try fewer letters.</p>}

      <div className="sb-group">
        <div className="sb-title">You selected</div>
        {chips.length === 0 && !area
          ? <p className="sb-hint">Nothing picked yet. Cunas from all of New York City are shown.</p>
          : (
            <ul className="sb-chips" aria-label="You selected">
              {chips.map(chip => (
                <li key={chip.key}>
                  <Chip selected onRemove={() => onChange({ neighborhoodIds: toggleIds(ids, chip.ids, false) })}>{chip.label}</Chip>
                </li>
              ))}
              {area && <li><Chip selected onRemove={() => onChange({ area: null })}>Drawn area</Chip></li>}
            </ul>
          )}
        {chips.length > 0 && area && <p className="sb-hint">Cunas in any of these places are shown.</p>}
      </div>

      <Button variant="text" size="sm" className="sb-all" onClick={() => onSeeAll?.()}>See all neighborhoods</Button>
    </div>
  )
}
