import { useMemo } from 'react'
import ListingCard from '../listing/ListingCard'
import { netEffective } from '../../lib/netEffective'

// The listings on a public page (agent, building, neighborhood, quiz
// results): the shared ListingCard, compact, as many columns as fit.
// The card opens the listing. A renter also gets the heart. There is no
// tour or message button here: these pages read narrow rows, and the tour
// request needs the full listing, which the listing page has.
const ACTIONS = { hide: false, message: false, tour: false }

// A narrow row may carry months_free without the stored net effective
// figure. Work it out the same way the database does, so the card's net
// effective line is never blank.
function withNet(l) {
  if (!l || !(Number(l.months_free) > 0) || l.net_effective_price !== undefined) return l
  return { ...l, net_effective_price: netEffective(l.price, l.months_free, l.lease_term_months) }
}

export default function HomesGrid({ listings, saves, extras, headingLevel = 3, className = '' }) {
  const rows = useMemo(() => (listings || []).map(withNet), [listings])
  return (
    <div className={('ls-grid pp-homes ' + className).trim()}>
      {rows.map(l => (
        <ListingCard
          key={l.id} listing={l} size="compact" headingLevel={headingLevel}
          saved={Boolean(saves?.savedIds.has(l.id))}
          onToggleSave={saves?.canSave ? saves.toggle : undefined}
          showActions={ACTIONS} extras={extras?.[l.id]}
        />
      ))}
    </div>
  )
}
