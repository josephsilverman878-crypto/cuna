import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { fetchFeatured } from '../../lib/featured'
import { netEffective } from '../../lib/netEffective'
import { pickMostDesirable } from '../../lib/mostDesirable'
import ListingCard from '../listing/ListingCard'
import { ListingCardSkeleton } from '../ui'
import '../../styles/preview/home.css'

// "Most desirable" on the two home page options: up to four Cunas, highest
// priced first, each one the shared ListingCard.
//
// The read is the one today's home page already makes (fetchFeatured in
// src/lib/featured.js: Cuna's own active rentals with a photo, highest rent
// first). pickMostDesirable (src/lib/mostDesirable.js) decides which four.
// Nothing is written here, by anyone: the cards have no heart, no menu and
// no buttons (as on today's home page). A card only opens its Cuna.
//
// While the read is on its way (`found` is undefined) the heading stands
// over four soft placeholders in the same grid, so the page under it does
// not jump when the Cunas arrive. With no Cuna to show (none posted, or the
// read failed) this draws NOTHING: no heading, no box, no line.
//
// `layout`: 'row' is four small cards side by side on a desktop (option A);
// 'large' is two wide cards a row, with bigger pictures (option B).
const ACTIONS = { save: false, hide: false, message: false, tour: false }
const WAITING = [0, 1, 2, 3]

// A narrow row may carry months_free without the stored net effective
// figure; work it out as the public pages do, so that line is never blank.
function withNet(l) {
  if (!(Number(l.months_free) > 0) || l.net_effective_price !== undefined) return l
  return { ...l, net_effective_price: netEffective(l.price, l.months_free, l.lease_term_months) }
}

export default function MostDesirable({ layout = 'row', headingId = 'pvh-most' }) {
  const [found, setFound] = useState(undefined)
  useEffect(() => {
    let live = true
    fetchFeatured(supabase).then(rows => { if (live) setFound(rows || null) }).catch(() => { if (live) setFound(null) })
    return () => { live = false }
  }, [])
  const rows = useMemo(() => pickMostDesirable(found).map(withNet), [found])
  const reading = found === undefined

  if (!reading && rows.length === 0) return null
  const large = layout === 'large'
  const size = large ? 'full' : 'compact'
  return (
    <section className="lp-section pvh-most" aria-labelledby={headingId} aria-busy={reading ? 'true' : undefined}>
      <h2 id={headingId} className="lp-h2 pvh-most-title">Most desirable</h2>
      <p className="lp-lead pvh-most-lead">The highest priced Cunas for rent on Cuna right now.</p>
      <div className={'ls-grid pvh-most-grid ' + (large ? 'pvh-most-large' : 'pvh-most-row')}>
        {reading && WAITING.map(i => <ListingCardSkeleton key={i} size={size} />)}
        {!reading && rows.map((l, i) => (
          <ListingCard key={l.id} listing={l} size={size} headingLevel={3} showActions={ACTIONS} eager={large && i < 2} />
        ))}
      </div>
    </section>
  )
}
