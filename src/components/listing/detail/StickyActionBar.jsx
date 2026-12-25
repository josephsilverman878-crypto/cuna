import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarCheck, Heart, Pencil } from 'lucide-react'
import { Button } from '../../ui'
import { useBottomBar } from '../../shell/ShellContext'
import MessageButton from '../../MessageButton'
import SafetyNote from './SafetyNote'
import { MESSAGING_ON } from '../../../lib/messaging'
import { isSale, priceText, money } from '../../../lib/listingTypes'
import { hasConcession, netEffective } from '../../../lib/netEffective'
import '../../../styles/pages/listing.css'

// The listing page's price and its three actions, always in reach:
//   phone, narrow window   one row of buttons fixed along the bottom, on top
//                          of the tab bar (the price is on the page above it)
//   wide window            a card in the right-hand column that stays put
// It is ONE element; src/styles/pages/listing.css decides which (at 1200px).
//
// It only shows things and reports presses. The page owns the work:
//   onToggleSave()   setLiked() in src/lib/swipes.js (on and off)
//   onRequestTour()  opens the page's ONE <RequestTour />
//   onAskQuestion()  opens AskQuestion (only when messaging is off)
//   onReport()       the page's Report this listing (under the safety line,
//                    shown in the card on a wide window only)
// "Message" is the shared MessageButton, which has its own rules.
//
// viewer: 'visitor' (signed out), 'renter', or 'other' (a poster or admin
// account, which cannot save, message or ask for a tour).
export default function StickyActionBar({
  listing, viewer = 'visitor', isOwner = false,
  saved = false, saving = false, justSaved = false, onToggleSave,
  canRequestTour = true, onRequestTour, onAskQuestion, onReport,
}) {
  const bar = useRef(null)
  const [height, setHeight] = useState(0)

  // While the bar is fixed along the bottom the shell needs its real height,
  // so the floating Ask Cuna button sits above it and the page leaves room.
  // As a card in the side column it takes no room at the bottom: say 0.
  // The stylesheet decides which, so ask the element itself.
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
  const unreachable = "The agent for this listing can't be reached right now"

  return (
    <div ref={bar} className={'ld-actions' + (viewer === 'other' && !isOwner ? ' ld-actions-none' : '')} role="region" aria-label="Actions for this home">
      <div className="ld-actions-price">
        {hasPrice && <span className="ld-actions-amount">{priceText(listing)}</span>}
        {concession && <span className="ld-actions-net">{money(net)}/mo net effective</span>}
      </div>

      {viewer === 'other' ? (
        <div className="ld-actions-other">
          <p className="ld-fine">
            {isOwner ? `Your listing. ${listing.listing_type === 'sale' ? 'Buyers' : 'Renters'} see Save, Message and Request a tour here.` : "Posting accounts can't save, message or request tours."}
          </p>
          {isOwner && <Link className="btn-secondary btn-neutral ld-actions-btn" to={'/edit-listing/' + listing.id}><Pencil size={17} aria-hidden="true" />Edit listing</Link>}
        </div>
      ) : (
        <div className="ld-actions-row">
          <Button
            variant="primary" icon={CalendarCheck} className="ld-actions-btn ld-actions-tour"
            onClick={onRequestTour} disabled={!canRequestTour} title={canRequestTour ? undefined : unreachable}
          >{canRequestTour ? 'Request a tour' : 'Agent not reachable'}</Button>
          {/* With messaging on, Message takes the place of "Ask a question". */}
          {MESSAGING_ON ? (
            <MessageButton listing={listing} label="Message" iconSize={17} className="btn-secondary btn-neutral ld-actions-btn ld-actions-msg" />
          ) : (
            <Button
              variant="secondary" className="btn-neutral ld-actions-btn ld-actions-msg"
              onClick={onAskQuestion} disabled={!canRequestTour} title={canRequestTour ? undefined : unreachable}
            >Ask a question</Button>
          )}
          <Button
            variant="text" icon={Heart} loading={saving}
            className={['ld-actions-btn ld-save', saved && 'is-saved', justSaved && 'is-pop'].filter(Boolean).join(' ')}
            aria-pressed={saved ? 'true' : 'false'} aria-label="Save this home" title={saved ? 'Saved. Press to remove' : 'Save this home'}
            onClick={onToggleSave}
          ><span className="ld-save-text">{saved ? 'Saved' : 'Save'}</span></Button>
        </div>
      )}
      {!isOwner && <SafetyNote onReport={onReport} />}
    </div>
  )
}
