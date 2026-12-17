import { memo } from 'react'
import { BadgeCheck, CalendarDays, Clock, PawPrint, TrendingDown, Wallet } from 'lucide-react'
import { Badge } from '../ui'
import { listingChips, MAX_CHIPS } from '../../lib/listingChips'
import { ROUTE_COLORS, DARK_TEXT_ROUTES } from '../../lib/subway'
import '../../listings.css'

// The row of small facts on a listing card: New, Open house, Price drop,
// No broker fee, Verified, pets, days on Cuna. The order and the cut-off
// are decided in src/lib/listingChips.js; this file only draws them.
// They are labels, not buttons (ui/Badge), and facts about the home only.
// "New" is a word on its own: no icon.
const ICON = {
  open_house: CalendarDays, price_drop: TrendingDown, no_fee: Wallet,
  verified: BadgeCheck, pets: PawPrint, days: Clock,
}

function ListingChips({ listing, extras, size = 'full', max, className = '' }) {
  const chips = listingChips(listing, extras, { max: max ?? MAX_CHIPS[size] ?? MAX_CHIPS.full })
  if (chips.length === 0) return null
  return (
    <ul className={('ls-chips ' + className).trim()} aria-label="About this home">
      {chips.map(c => (
        <li key={c.key}><Badge tone={c.tone} icon={ICON[c.key]}>{c.label}</Badge></li>
      ))}
    </ul>
  )
}

export default memo(ListingChips)

// The round bullets of the nearest subway lines ("N", "W"). The colours are
// the MTA's own, one per line, so they come from the data (src/lib/subway.js)
// and not from the design tokens.
export const SubwayRoutes = memo(function SubwayRoutes({ routes, max = 5 }) {
  const list = (routes || []).slice(0, max)
  if (list.length === 0) return null
  return (
    <span className="ls-routes" role="img" aria-label={`Subway nearby: ${list.join(', ')}`}>
      {list.map(r => (
        <span
          key={r} aria-hidden="true"
          className={'ls-route' + (DARK_TEXT_ROUTES.has(r) ? ' is-dark' : '') + (String(r).length > 1 ? ' is-wide' : '')}
          style={{ '--ls-route': ROUTE_COLORS[r] || ROUTE_COLORS.S }}
        >{r}</span>
      ))}
    </span>
  )
})
