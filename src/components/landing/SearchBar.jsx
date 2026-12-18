import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { LANDING, hoodGroups, priceChoices, priceChoiceLabel, searchHref } from '../../lib/landingContent'
import { LISTING_TYPES } from '../../lib/listingTypes'
import { BEDS_OPTIONS } from '../../lib/searchFilters'
import { Button, Field, Segmented } from '../ui'

// The search bar under the front page's headline: Rent or Buy, a
// neighborhood, a top price, bedrooms, Search. On a desktop Rent / Buy is a
// small switch above one rounded bar that holds the other three and Search;
// on a phone they are one simple card (the bar's wrapper drops out of the
// layout there, see .lp-search-bar in src/styles/landing.css). It opens Browse (/feed) with
// those four choices in the address (searchHref in landingContent.js).
//
// It is a real form (action="/feed", method="get") whose field names are
// the same four the address uses, so it also works as a plain page load;
// the pre-rendered page (scripts/prerender-static.mjs) draws the same form.
// It reads and writes nothing: `hoods` is the list the page already loaded,
// and with none the picker simply offers "Any neighborhood".
const TYPE_OPTIONS = LISTING_TYPES.map(t => ({ value: t.id, label: t.label }))

export default function SearchBar({ hoods }) {
  const navigate = useNavigate()
  const [type, setType] = useState('rent')
  const [hood, setHood] = useState('')
  const [priceMax, setPriceMax] = useState('')
  const [bedsMin, setBedsMin] = useState('')
  // True after Rent / Buy took a chosen price away, so a screen reader says so.
  const [cleared, setCleared] = useState(false)
  const groups = useMemo(() => hoodGroups(hoods), [hoods])

  // A rent and an asking price share no figures, so the list starts over.
  function pickType(next) {
    setCleared(next !== type && priceMax !== '')
    setType(next)
    setPriceMax('')
  }

  function submit(e) {
    e.preventDefault()
    navigate(searchHref({ type, hood, priceMax, bedsMin }))
  }

  return (
    <form className="lp-search" action="/feed" method="get" role="search" aria-label={LANDING.searchLabel} onSubmit={submit}>
      <div className="lp-search-type">
        <Segmented label={LANDING.typeLabel} options={TYPE_OPTIONS} value={type} onChange={pickType} block />
        <input type="hidden" name="type" value={type} />
      </div>
      <div className="lp-search-bar">
        <Field as="select" className="lp-search-hood" name="hood" label={LANDING.hoodLabel} value={hood} onChange={e => setHood(e.target.value)}>
          <option value="">{LANDING.hoodAny}</option>
          {groups.map(g => (
            <optgroup key={g.borough} label={g.borough}>
              {g.hoods.map(n => <option key={n.slug} value={n.slug}>{n.name}</option>)}
            </optgroup>
          ))}
        </Field>
        <Field as="select" name="price_max" label={LANDING.priceLabel} value={priceMax} onChange={e => { setPriceMax(e.target.value); setCleared(false) }}>
          <option value="">{LANDING.priceAny}</option>
          {priceChoices(type).map(n => <option key={n} value={n}>{priceChoiceLabel(n)}</option>)}
        </Field>
        <Field as="select" name="beds_min" label={LANDING.bedroomsLabel} value={bedsMin} onChange={e => setBedsMin(e.target.value)}>
          {BEDS_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </Field>
        <Button type="submit" className="lp-search-go">{LANDING.searchCta}</Button>
      </div>
      {/* Not drawn: read out when switching Rent / Buy clears a chosen price. */}
      <span className="sr-only" role="status">{cleared ? LANDING.priceCleared : ''}</span>
    </form>
  )
}
