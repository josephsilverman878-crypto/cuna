import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { buildingFacts, isValidBbl } from '../../../lib/building'
import RecordedSales from '../../RecordedSales'
import PastListings from '../../PastListings'
import '../../../styles/pages/listing.css'

// The building a home is in: a few facts from the city's records (the same
// lookup the building page uses), a link to the building page, past Cuna
// listings there, and for a sale the recorded sales.
//
// A listing with no tax lot on record (no BBL) has no building page, so it
// only gets its past listings, matched by address. If the city's records do
// not answer, the facts are simply left out; the link still works.
// `bare` leaves the heading out: the listing page draws it as the button of
// a closed section (Fold.jsx) and mounts this only once that is opened.
export default function BuildingSection({ bbl, address, listingId, sale = false, propertyType, bare = false }) {
  const valid = isValidBbl(bbl)
  const [facts, setFacts] = useState(undefined)   // undefined: loading; null: none

  useEffect(() => {
    if (!valid) { setFacts(null); return }
    let cancelled = false
    setFacts(undefined)
    buildingFacts(bbl)
      .then(f => { if (!cancelled) setFacts(f || null) })
      .catch(err => { console.error('Building facts unavailable:', err); if (!cancelled) setFacts(null) })
    return () => { cancelled = true }
  }, [bbl, valid])

  if (!valid) return <PastListings bbl={null} address={address} excludeId={listingId} />

  const tiles = facts ? [
    ['Built', facts.year_built],
    ['Floors', facts.floors],
    ['Homes', facts.units_res],
    ['Type', facts.class_label],
  ].filter(([, v]) => v !== null && v !== undefined && v !== '') : []

  return (
    <div className="ld-block">
      {!bare && <h2 className="heading ld-h">The building</h2>}
      {facts === undefined ? (
        <div role="status" aria-label="Loading building facts" className="ld-facts">
          <div className="skeleton ld-fact-sk" /><div className="skeleton ld-fact-sk" /><div className="skeleton ld-fact-sk" />
        </div>
      ) : tiles.length > 0 ? (
        <>
          <dl className="ld-facts">
            {tiles.map(([label, value]) => (
              <div key={label} className="ld-fact"><dt>{label}</dt><dd>{value}</dd></div>
            ))}
          </dl>
          <p className="ld-fine">From NYC property records (PLUTO), for the whole tax lot.</p>
        </>
      ) : null}
      <Link className="btn-secondary btn-neutral ld-building-link" to={'/building/' + bbl}>
        See the building <ChevronRight size={17} aria-hidden="true" />
      </Link>
      <PastListings bbl={bbl} address={address} excludeId={listingId} />
      {sale && <RecordedSales bbl={bbl} propertyType={propertyType} />}
    </div>
  )
}
