import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Search } from 'lucide-react'
import ListingCard from '../ListingCard'
import { Button } from '../../ui'
import { ListingListSkeleton } from '../../Skeleton'
import { searchListings } from '../../../lib/search'
import { loadSimilar } from '../../../lib/similar'
import { ROUTES } from '../../../lib/nav'
import { useListingExtras } from '../../../lib/listingExtras'
import '../../../styles/pages/listing.css'

// "Similar homes" at the bottom of the listing page: up to six of the one
// shared ListingCard, small. The search and its rules are in
// src/lib/similar.js (the feed's own search, so it works signed out).
// The cards here are links only: saving, messaging and tour requests
// happen on the home's own page.
const ONLY_OPEN = { save: false, hide: false, message: false, tour: false }
const EXTRAS = { subway: false }

export default function SimilarHomes({ listing, canBrowse = false }) {
  const [state, setState] = useState({ status: 'loading', rows: [], widened: false })
  const [attempt, setAttempt] = useState(0)
  const id = listing?.id

  useEffect(() => {
    if (!id) return
    let cancelled = false
    setState({ status: 'loading', rows: [], widened: false })
    loadSimilar(listing, searchListings).then(({ rows, widened, error }) => {
      if (cancelled) return
      if (error) { console.error('Similar homes failed:', error); setState({ status: 'error', rows: [], widened }); return }
      setState({ status: 'ready', rows, widened })
    })
    return () => { cancelled = true }
  }, [id, attempt]) // eslint-disable-line react-hooks/exhaustive-deps

  const extras = useListingExtras(state.rows, EXTRAS)
  if (!id) return null
  const hood = listing.neighborhood_id ? listing.neighborhood : null
  const sale = listing.listing_type === 'sale'

  return (
    <section className="ld-similar" aria-labelledby="ld-similar-title">
      <h2 id="ld-similar-title" className="heading ld-h">Similar homes</h2>
      {state.status === 'ready' && state.rows.length > 0 && (
        <p className="ld-muted">
          {state.widened
            ? `Nothing very close right now, so here are other homes ${sale ? 'for sale' : 'for rent'}${hood ? ` in ${hood}` : ''}.`
            : `About the same size and price${hood ? `, in ${hood}` : ''}.`}
        </p>
      )}

      {state.status === 'loading' && <ListingListSkeleton count={3} size="compact" layout="row" />}

      {state.status === 'error' && (
        <div className="ld-retry" role="alert">
          <p className="ld-muted">We could not load similar homes.</p>
          <Button variant="text" size="sm" onClick={() => setAttempt(a => a + 1)}>Try again</Button>
        </div>
      )}

      {state.status === 'ready' && state.rows.length === 0 && (
        <div className="ld-retry">
          <p className="ld-muted">No similar homes on Cuna right now.</p>
          {canBrowse
            ? <Link className="btn-secondary btn-sm" to={ROUTES.browse}><Search size={15} aria-hidden="true" />Browse all homes</Link>
            : <Link className="btn-secondary btn-sm" to="/">Go to Cuna</Link>}
        </div>
      )}

      {state.status === 'ready' && state.rows.length > 0 && (
        <div className="ls-row ld-similar-row">
          {state.rows.map(row => (
            <ListingCard key={row.id} listing={row} size="compact" showActions={ONLY_OPEN} extras={extras[row.id]} headingLevel={3} />
          ))}
        </div>
      )}
    </section>
  )
}
