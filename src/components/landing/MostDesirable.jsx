import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { fetchFeatured } from '../../lib/featured'
import { netEffective } from '../../lib/netEffective'
import { pickMostDesirable } from '../../lib/mostDesirable'
import { LANDING } from '../../lib/landingContent'
import { staticMost } from '../../lib/staticPage'
import ListingCard from '../listing/ListingCard'
import { ListingCardSkeleton } from '../ui'

// "Most desirable" on the front page: up to four Cunas for rent, highest
// priced first, each one the shared ListingCard.
//
// The read is fetchFeatured (src/lib/featured.js: Cuna's own active rentals
// with a photo, highest rent first). pickMostDesirable
// (src/lib/mostDesirable.js) decides which four. Nothing is written here,
// by anyone: the cards have no heart, no menu and no buttons. A card only
// opens its Cuna.
//
// While the read is on its way (`found` is undefined) the heading stands
// over four soft placeholders in the same grid, so the page under it does
// not jump when the Cunas arrive; the pre-rendered page draws the same
// (scripts/prerender-static.mjs) when the build found a Cuna for it. When
// the build found none, the pre-rendered page leaves the section out, and so
// does this while it reads (staticMost() is false): a front page with no
// Cuna to show never flashes a heading over empty boxes. With no Cuna to show (none posted, or the
// read failed) this draws NOTHING: no heading, no box, no line, and never a
// stand-in home.
const ACTIONS = { save: false, hide: false, message: false, tour: false }
const WAITING = [0, 1, 2, 3]

// A narrow row may carry months_free without the stored net effective
// figure; work it out as the public pages do, so that line is never blank.
function withNet(l) {
  if (!(Number(l.months_free) > 0) || l.net_effective_price !== undefined) return l
  return { ...l, net_effective_price: netEffective(l.price, l.months_free, l.lease_term_months) }
}

export default function MostDesirable() {
  const [found, setFound] = useState(undefined)
  useEffect(() => {
    let live = true
    fetchFeatured(supabase).then(rows => { if (live) setFound(rows || null) }).catch(() => { if (live) setFound(null) })
    return () => { live = false }
  }, [])
  const rows = useMemo(() => pickMostDesirable(found).map(withNet), [found])
  const reading = found === undefined

  if (!reading && rows.length === 0) return null
  if (reading && staticMost() === false) return null
  return (
    <section className="lp-section lp-most" aria-labelledby="lp-most" aria-busy={reading ? 'true' : undefined}>
      <h2 id="lp-most" className="lp-h2 lp-most-title">{LANDING.mostTitle}</h2>
      <p className="lp-lead lp-most-lead">{LANDING.mostLead}</p>
      <div className="ls-grid lp-most-grid">
        {reading && WAITING.map(i => <ListingCardSkeleton key={i} size="compact" />)}
        {!reading && rows.map(l => (
          <ListingCard key={l.id} listing={l} size="compact" headingLevel={3} showActions={ACTIONS} />
        ))}
      </div>
    </section>
  )
}
