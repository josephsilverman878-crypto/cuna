import { useEffect, useMemo, useState } from 'react'
import { listNeighborhoods } from '../lib/areas'
import { addName, matchHoods, removeName, unknownNames, MAX_HOODS } from '../lib/neighborhoodPicks'
import { Chip, Field } from './ui'
import '../styles/pages/account.css'

// Profile -> Search preferences: pick neighborhoods from Cuna's own list
// instead of typing them. `value` and `onChange` are the same text[] of
// names renter_profiles.neighborhoods has always held (src/lib/neighborhoodPicks.js),
// so Browse reads them exactly as before, and now every name matches.
// If the list cannot be read, the old comma box comes back, writing the
// same array.
export default function NeighborhoodPicker({ value, onChange }) {
  const names = value || []
  const [list, setList] = useState(null)       // null while loading
  const [failed, setFailed] = useState(false)
  const [query, setQuery] = useState('')
  // The comma box's own text, once the person types in it.
  const [typed, setTyped] = useState(null)

  useEffect(() => {
    let cancelled = false
    listNeighborhoods()
      .then(rows => { if (!cancelled) setList(rows || []) })
      .catch(err => { console.error('Neighborhood list did not load:', err); if (!cancelled) setFailed(true) })
    return () => { cancelled = true }
  }, [])

  const matches = useMemo(() => matchHoods(list || [], query, names), [list, query, names])
  const unknown = useMemo(() => new Set(unknownNames(list, names)), [list, names])

  if (failed) {
    return (
      <Field
        label="Neighborhoods" hint="Separate them with commas." placeholder="Park Slope, Carroll Gardens, Cobble Hill"
        value={typed ?? names.join(', ')}
        onChange={e => {
          setTyped(e.target.value)
          onChange(e.target.value.split(',').map(n => n.trim()).filter(Boolean))
        }}
      />
    )
  }

  const full = names.length >= MAX_HOODS
  return (
    <div className="ac-hoods">
      {names.length > 0 && (
        <ul className="ac-hood-chips" aria-label="Chosen neighborhoods">
          {names.map(n => (
            <li key={n}>
              <Chip selected={!unknown.has(n)} onRemove={() => onChange(removeName(names, n))}>{n}</Chip>
            </li>
          ))}
        </ul>
      )}
      {unknown.size > 0 && (
        <p className="ac-sub">Browse can't match {unknown.size === 1 ? 'one name' : 'some names'} above. Remove {unknown.size === 1 ? 'it' : 'them'} and pick from the list.</p>
      )}
      <Field
        label="Add a neighborhood" type="search" placeholder={list ? 'Astoria, Park Slope...' : 'Loading neighborhoods'}
        value={query} onChange={e => setQuery(e.target.value)} disabled={!list || full}
        hint={full ? `Up to ${MAX_HOODS}.` : undefined}
        autoComplete="off"
      />
      {query.trim() && list && (
        matches.length > 0 ? (
          <ul className="ac-hood-results" aria-label="Matching neighborhoods">
            {matches.map(n => (
              <li key={n.id}>
                <Chip onClick={() => { onChange(addName(names, n.name)); setQuery('') }}>
                  {n.name}{n.borough ? `, ${n.borough}` : ''}
                </Chip>
              </li>
            ))}
          </ul>
        ) : (
          <p className="ac-sub" role="status">No neighborhood has that name. Try fewer letters.</p>
        )
      )}
    </div>
  )
}
