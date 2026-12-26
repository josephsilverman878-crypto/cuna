import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarCheck, Pencil } from 'lucide-react'
import { Button } from '../../ui'
import { useBottomBar } from '../../shell/ShellContext'
import MessageButton from '../../MessageButton'
import { MESSAGING_ON } from '../../../lib/messaging'
import { isSale, priceText, money } from '../../../lib/listingTypes'
import { hasConcession, netEffective } from '../../../lib/netEffective'
import '../../../styles/pages/listing.css'

// The bar pinned along the bottom of a Cuna's page, at every width: which
// place this is (the address on one line, and the price) beside the two ways
// to reach the person who posted it.
//   phone            two rows: address and price, then the buttons, on top
//                    of the tab bar
//   from 860px wide  one row: address and price on the left, buttons on the
//                    right, no wider than the page
// src/styles/pages/listing.css draws both.
//
// It only shows things and reports presses. The page owns the work:
//   onRequestTour()  opens the page's ONE <RequestTour />
//   onAskQuestion()  opens AskQuestion (only when messaging is off)
// "Message" is the shared MessageButton, which has its own rules; a Cuna
// that is not live has no Message, so the bar must look right with one button.
// The heart is in the page's header beside Share, and the safety line and
// Report are in the page's foot (src/pages/ListingDetail.jsx).
//
// viewer: 'visitor' (signed out), 'renter', or 'other' (a poster or admin
// account, which cannot message or ask for a tour).
export default function StickyActionBar({
  listing, viewer = 'visitor', isOwner = false,
  canRequestTour = true, onRequestTour, onAskQuestion,
}) {
  const bar = useRef(null)
  const [height, setHeight] = useState(0)

  // The bar is fixed along the bottom, so the shell needs its real height:
  // the floating Ask Cuna button and the install card sit above it and the
  // page leaves room. A bar that is not drawn (a posting account on someone
  // else's Cuna) measures 0. The stylesheet decides, so ask the element itself.
  useEffect(() => {
    const node = bar.current
    if (!node) return
    const measure = () => {
      const fixed = window.getComputedStyle(node).position === 'fixed'
      setHeight(fixed ? Math.ceil(node.getBoundingClientRect().height) : 0)
    }
    measure()
    window.addEventListener('resize', measure)
    const watcher = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    watcher?.observe(node)
    return () => { window.removeEventListener('resize', measure); watcher?.disconnect() }
  }, [listing?.id])
  useBottomBar(height)

  if (!listing) return null
  const sale = isSale(listing)
  const hasPrice = Number.isFinite(Number(listing.price)) && listing.price !== null && listing.price !== ''
  const concession = hasPrice && !sale && hasConcession(listing)
  // The stored figure when the row carries it, otherwise the same sum worked out here.
  const net = listing.net_effective_price ?? netEffective(listing.price, listing.months_free, listing.lease_term_months)
  const unreachable = "The agent for this Cuna can't be reached right now"

  return (
    <div ref={bar} className={'ld-actions' + (viewer === 'other' && !isOwner ? ' ld-actions-none' : '')} role="region" aria-label="Contact about this Cuna">
      <div className="ld-actions-in">
        {/* Which place this is. The page's title says the address in full;
            here it is one clipped line that stays in view. */}
        <div className="ld-actions-info">
          <span className="ld-actions-address">{listing.address || 'A Cuna'}</span>
          {hasPrice && <span className="ld-actions-amount">{priceText(listing)}</span>}
          {concession && <span className="ld-actions-net">{money(net)}/mo net effective</span>}
        </div>

        {viewer === 'other' ? (
          <div className="ld-actions-other">
            <p className="ld-fine">
              {isOwner ? `Your Cuna. ${listing.listing_type === 'sale' ? 'Buyers' : 'Renters'} see Message and Request a tour here.` : "Posting accounts can't save, message or request tours."}
            </p>
            {isOwner && <Link className="btn-secondary btn-neutral ld-actions-btn" to={'/edit-listing/' + listing.id}><Pencil size={17} aria-hidden="true" />Edit Cuna</Link>}
          </div>
        ) : (
          <div className="ld-actions-row">
            {/* Message first, then Request a tour: the keyboard goes the way the eye does.
                With messaging on, Message takes the place of "Ask a question". */}
            {MESSAGING_ON ? (
              <MessageButton listing={listing} label="Message" iconSize={17} className="btn-secondary btn-neutral ld-actions-btn ld-actions-msg" />
            ) : (
              <Button
                variant="secondary" className="btn-neutral ld-actions-btn ld-actions-msg"
                onClick={onAskQuestion} disabled={!canRequestTour} title={canRequestTour ? undefined : unreachable}
              >Ask a question</Button>
            )}
            <Button
              variant="primary" icon={CalendarCheck} className="ld-actions-btn ld-actions-tour"
              onClick={onRequestTour} disabled={!canRequestTour} title={canRequestTour ? undefined : unreachable}
            >{canRequestTour ? 'Request a tour' : 'Agent not reachable'}</Button>
          </div>
        )}
      </div>
    </div>
  )
}
