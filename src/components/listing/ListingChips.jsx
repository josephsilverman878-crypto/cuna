import { memo } from 'react'
import { BadgeCheck } from 'lucide-react'
import { listingChips, MAX_CHIPS } from '../../lib/listingChips'
import { ROUTE_COLORS, DARK_TEXT_ROUTES } from '../../lib/subway'
import '../../listings.css'

// The line of notes on a listing card: New, Open house, Price drop,
// No broker fee, Verified, pets, days on Cuna. The order and the cut-off
// are decided in src/lib/listingChips.js; this file only draws them.
// They are drawn as plain words on one line with a dot between them (the
// dot is CSS), not as pills and not as buttons. Facts about the home only.
// Only Verified has an icon, its tick; every other note is a word on its own.
const ICON = { verified: BadgeCheck }

function ListingChips({ listing, extras, size = 'full', max, className = '' }) {
  const chips = listingChips(listing, extras, { max: max ?? MAX_CHIPS[size] ?? MAX_CHIPS.full })
  if (chips.length === 0) return null
  return (
    <ul className={('ls-chips ' + className).trim()} aria-label="About this Cuna">
      {chips.map(c => {
        const Icon = ICON[c.key]
        return (
          <li key={c.key} className={'ls-chip ls-chip-' + c.key}>{Icon && <Icon size={13} aria-hidden="true" />}{c.label}</li>
        )
      })}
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
