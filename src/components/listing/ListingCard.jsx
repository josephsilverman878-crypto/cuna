import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { CalendarCheck, EyeOff, Heart } from 'lucide-react'
import { Badge, IconButton, Menu } from '../ui'
import PhotoCarousel from './PhotoCarousel'
import ListingChips, { SubwayRoutes } from './ListingChips'
import { isSale, priceText, money } from '../../lib/listingTypes'
import { hasConcession, netEffective } from '../../lib/netEffective'
import { statusLabel } from '../../lib/listingStatus'
import { cardPhotos, factsLine, locationLine } from '../../lib/listingChips'
import '../../listings.css'

// THE listing card. Every place Cuna shows a home in a list uses this one
// component: the feed, Saved, the chat, building pages, agent pages,
// neighborhood pages and similar homes. Do not draw another.
//
// It only shows things. It reads nothing from the database and writes
// nothing: the page that owns the list does the work and passes handlers.
//   onToggleSave(listing)   the page calls setLiked() in src/lib/swipes.js
//   onHide(listing)         the page calls setHidden() in src/lib/swipes.js
//   onRequestTour(listing)  the page opens its ONE <RequestTour /> modal
//
// What it draws: the photograph, then a few lines of words straight on the
// page (price, facts, address, area, one line of notes). On the photo sit
// the heart and the "..." menu, and nothing else. There is no row of
// buttons. "Request a tour" is the first item of the "..." menu, then
// "Hide this home", then whatever the page adds through `menuItems`.
// The menu button's name says so when the tour request is inside it.
// "Message" is on the listing page, not on a card.
//
// The address is the link to /listing/:id and the photos open it too. The
// heart and the menu sit outside the link, so the HTML is valid and each
// one is its own Tab stop.
//
// Declared at module scope and memoised on purpose: declared inside a page
// it would be a new component on every render and every card would lose
// its photo position. Pass the SAME function for each handler on every
// render (useCallback) or memo cannot help.

const ACTIONS = { save: true, hide: true, tour: true }

function ListingCard({
  listing,
  size = 'full',            // 'full' (feed, Saved) | 'compact' (chat rows, building, agent, similar homes)
  saved = false,
  onToggleSave,
  onHide,
  onRequestTour,
  onOpen,                   // (listing, event) just before the listing opens; event.preventDefault() stops it
  highlighted = false,      // the map pin for this card is hovered
  onHover,                  // (listingId | null) when the pointer or keyboard focus enters or leaves
  extras,                   // { nextOpenHouse, priceChange, subwayRoutes, verified }
  footer,                   // anything the page wants under the card's words
  showActions,              // { save, hide, tour }: switch the heart or a menu item off
  menuItems,                // more items for the "..." menu: [{ label, icon, onSelect, danger }]
  // `tourVariant` and `showActions.message` are still accepted from older
  // callers and ignored: a card draws no Message or tour button any more.
  photoMode,                // 'swipe' | 'static'; compact cards default to 'static'
  eager = false,            // load the first photo at once (the first card on a page)
  tipIds,                   // { heart, menu }: data-tip ids for one-time tips (src/lib/tips.js). One card on a page at most, and the same object on every render
  headingLevel = 3,
  href,
  className = '',
}) {
  const navigate = useNavigate()
  const [pop, setPop] = useState(false)
  const wasSaved = useRef(saved)
  useEffect(() => {
    // A small pop when the heart fills, never when it empties or first draws.
    if (saved && !wasSaved.current) setPop(true)
    wasSaved.current = saved
  }, [saved])

  const id = listing?.id
  const to = href || (id ? `/listing/${id}` : null)

  const openFromPhoto = useCallback((e) => {
    if (!to) return
    onOpen?.(listing, e)
    if (e.defaultPrevented) return
    if (e.metaKey || e.ctrlKey) { window.open(to, '_blank', 'noopener'); return }
    navigate(to)
  }, [to, listing, onOpen, navigate])

  if (!listing) return null

  const compact = size === 'compact'
  const sale = isSale(listing)
  const show = { ...ACTIONS, ...(showActions || {}) }
  const canSave = show.save && typeof onToggleSave === 'function'
  const canHide = show.hide && typeof onHide === 'function'
  const canTour = show.tour && typeof onRequestTour === 'function'
  const address = listing.address || 'Home on Cuna'
  const facts = factsLine(listing)
  const where = locationLine(listing)
  const routes = extras?.subwayRoutes || []
  // A row read without a price shows no price, never a placeholder.
  const hasPrice = listing.price !== null && listing.price !== undefined && listing.price !== '' && Number.isFinite(Number(listing.price))
  const concession = hasPrice && !sale && hasConcession(listing)
  // The row's own figure when it carries one; otherwise the same sum the
  // concession check used, so the line never prints a dash or "$0".
  const net = listing.net_effective_price ?? netEffective(listing.price, listing.months_free, listing.lease_term_months)
  const notActive = listing.status && listing.status !== 'active'
  const Heading = `h${Math.min(6, Math.max(2, Number(headingLevel) || 3))}`
  const menu = [
    canTour && { key: 'tour', label: 'Request a tour', icon: CalendarCheck, onSelect: () => onRequestTour(listing) },
    canHide && { key: 'hide', label: 'Hide this home', icon: EyeOff, onSelect: () => onHide(listing) },
    ...(menuItems || []),
  ].filter(Boolean)

  const hover = onHover ? {
    onMouseEnter: () => onHover(id), onMouseLeave: () => onHover(null),
    onFocus: () => onHover(id),
    onBlur: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) onHover(null) },
  } : null

  return (
    <article
      className={['ls-card', compact ? 'ls-card-compact' : 'ls-card-full', highlighted && 'is-highlighted', className].filter(Boolean).join(' ')}
      data-listing-id={id}
      {...hover}
    >
      <div className="ls-media">
        <PhotoCarousel
          photos={cardPhotos(listing)} alt={address} eager={eager} small
          mode={photoMode || (compact ? 'static' : 'swipe')}
          onActivate={to ? openFromPhoto : undefined}
        />
        {(sale || notActive) && (
          <div className="ls-flags">
            {sale && <Badge onPhoto>For sale</Badge>}
            {notActive && <Badge onPhoto tone="dark">{statusLabel(listing.status)}</Badge>}
          </div>
        )}
        {(canSave || menu.length > 0) && (
          <div className="ls-media-actions">
            {menu.length > 0 && (
              <Menu label={`${canTour ? 'Request a tour and more options' : 'More options'} for ${address}`} items={menu} buttonClassName="btn-icon btn-icon-solid btn-sm ls-round" tip={tipIds?.menu} />
            )}
            {canSave && (
              <IconButton
                solid size="sm" icon={Heart}
                label={`Save ${address}`}
                title={saved ? 'Saved. Press to remove' : 'Save'}
                aria-pressed={saved ? 'true' : 'false'}
                data-tip={tipIds?.heart}
                className={['ls-round ls-heart', saved && 'is-saved', pop && 'is-pop'].filter(Boolean).join(' ')}
                onAnimationEnd={() => setPop(false)}
                onClick={() => onToggleSave(listing)}
              />
            )}
          </div>
        )}
      </div>

      <div className="ls-body">
        {/* Everything in ls-main is covered by the address link, so a press
            anywhere on the words opens the listing. */}
        <div className="ls-main">
          <div className="ls-price-row">
            {hasPrice && <span className="ls-price">{priceText(listing)}</span>}
            {concession && <span className="ls-net">{money(net)}/mo net effective</span>}
          </div>

          {facts && <p className="ls-facts">{facts}</p>}

          <Heading className="ls-address">
            {to
              ? <Link to={to} className="ls-link" onClick={onOpen ? (e) => onOpen(listing, e) : undefined}>{address}</Link>
              : address}
          </Heading>

          {(where || routes.length > 0) && (
            <p className="ls-where">
              {where && <span className="ls-where-text">{where}</span>}
              <SubwayRoutes routes={routes} max={compact ? 4 : 6} />
            </p>
          )}

          <ListingChips listing={listing} extras={extras} max={compact ? 2 : 3} />
        </div>

        {footer && <div className="ls-footer">{footer}</div>}
      </div>
    </article>
  )
}

export default memo(ListingCard)
