import { useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { LANDING } from '../../lib/landingContent'
import { normalizeFilters, searchToParams, browsePath } from '../../lib/searchFilters'
import { signUpDoor } from '../../lib/keepPlace'
import { useMediaQuery } from '../shell'
import { Button } from '../ui'
import Bar from '../search/SearchBar'

// The search bar under the front page's headline. It is the SAME bar Browse
// has (src/components/search/SearchBar.jsx): Rent / Buy, Location, Price,
// Beds / baths, Pets, Amenities, More on a desktop; Rent / Buy, Location
// and Filters on a phone. This file is only its host: it keeps the search
// the visitor is building, and puts "Save search" and the Search button at
// the end of the row. Nothing is looked up until Search is pressed.
//
// It is a real form (action="/feed", method="get"). The choices ride in
// hidden fields written from searchToParams() in searchFilters.js, so a
// plain submit opens the same address the app goes to; the pre-rendered
// page (scripts/prerender-static.mjs) draws a simpler form with the same
// names until the app has loaded.
// It reads and writes nothing: `hoods` is the list the page already loaded,
// and with none the Location panel simply has nothing to offer.
// `initial` ({ filters, neighborhoodIds, area }) starts the bar from a
// search the page already knows.
const WIDE_QUERY = '(min-width: 1024px)'   // the same line Browse draws

function startFrom(initial) {
  return {
    filters: normalizeFilters(initial?.filters),
    neighborhoodIds: Array.isArray(initial?.neighborhoodIds) ? initial.neighborhoodIds.filter(Boolean) : [],
    area: initial?.area && initial.area.type === 'Polygon' ? initial.area : null,
  }
}

export default function SearchBar({ hoods, initial }) {
  const navigate = useNavigate()
  const wide = useMediaQuery(WIDE_QUERY)
  const [criteria, setCriteria] = useState(() => startFrom(initial))
  // True after Rent / Buy took a chosen price away, so a screen reader says so.
  const [cleared, setCleared] = useState(false)

  // One committed change from the bar. A rent and an asking price share no
  // figures, so Rent / Buy starts the price over (the bar does that).
  const latest = useRef(criteria)
  latest.current = criteria
  function change(patch) {
    const now = latest.current
    const next = { ...now, ...patch }
    if (patch.filters) {
      next.filters = normalizeFilters(patch.filters)
      setCleared(next.filters.listing_type !== now.filters.listing_type && (now.filters.price_min !== '' || now.filters.price_max !== ''))
    }
    latest.current = next
    setCriteria(next)
  }

  // The address of this search, name by name, for the plain form.
  const query = searchToParams(criteria, hoods)
  const fields = useMemo(() => query.replace(/^\?/, '').split('&').filter(Boolean).map(pair => {
    const at = pair.indexOf('=')
    return [pair.slice(0, at), decodeURIComponent(pair.slice(at + 1))]
  }), [query])

  function submit(e) {
    e.preventDefault()
    navigate('/feed' + searchToParams(criteria, hoods))
  }
  // A visitor cannot keep a search yet: the sign-up page, and back to Browse with this search.
  function saveSearch() {
    toast('Sign up to save searches and get alerts.')
    navigate(signUpDoor(browsePath(criteria, hoods)))
  }

  return (
    <form className="lp-search" action="/feed" method="get" role="search" aria-label={LANDING.searchLabel} onSubmit={submit}>
      {fields.map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
      <Bar
        criteria={criteria} neighborhoods={hoods} wide={wide} onChange={change}
        end={(
          <div className="sb-end lp-search-end">
            <Button variant="text" size="sm" onClick={saveSearch}>Save search</Button>
            <Button type="submit" className="lp-search-go">{LANDING.searchCta}</Button>
          </div>
        )}
      />
      {/* Not drawn: read out when switching Rent / Buy clears a chosen price. */}
      <span className="sr-only" role="status">{cleared ? LANDING.priceCleared : ''}</span>
    </form>
  )
}
