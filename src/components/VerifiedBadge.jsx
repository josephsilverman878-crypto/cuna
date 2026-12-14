import { useState } from 'react'
import { BadgeCheck } from 'lucide-react'
import { Sheet } from './ui'
import { useVerifiedListing, VERIFIED_EXPLANATION, VERIFIED_AGENT_EXPLANATION } from '../lib/verified'
import '../styles/pages/listing.css'

// "Verified" on a Cuna listing, with a short explanation on tap. Renders
// nothing unless the database says this listing is verified
// (listings_verified(), asked through useVerifiedListing; never worked out
// in the browser). Listings found on the web are never passed to this
// component, so they never get it.
// `interactive={false}` draws the same pill as plain text, for places where
// the badge sits inside something that is already a button.
export default function VerifiedBadge({ listingId, ...rest }) {
  const verified = useVerifiedListing(listingId)
  if (!verified) return null
  return <VerifiedPill {...rest} />
}

// A press inside the explanation must not reach whatever the pill sits in
// (a card that opens a listing): React passes events up from a sheet to the
// component that opened it.
const stop = (e) => e.stopPropagation()

// The pill and its explanation. `kind="agent"` is the agent's own
// "Verified by Cuna": show it only when agent_public() returned that person.
// `style` is for the caller's own spacing (a margin), nothing else.
export function VerifiedPill({ kind = 'listing', label = 'Verified', size = 'md', interactive = true, style, className = '' }) {
  const [open, setOpen] = useState(false)
  const small = size === 'sm'
  const info = kind === 'agent' ? VERIFIED_AGENT_EXPLANATION : VERIFIED_EXPLANATION
  const cls = ['badge badge-success ld-verified', small && 'is-sm', className].filter(Boolean).join(' ')
  const inner = <><BadgeCheck size={small ? 12 : 14} aria-hidden="true" /> {label}</>
  if (!interactive) return <span className={cls} style={style}>{inner}</span>

  return (
    <>
      <button
        type="button" className={cls + ' is-button'} style={style}
        aria-haspopup="dialog" aria-label={`${info.title}. What does this mean?`}
        onClick={e => { e.preventDefault(); e.stopPropagation(); setOpen(true) }}
      >{inner}</button>
      <span className="ld-contents" onClick={stop} onMouseDown={stop} onKeyDown={stop}>
        <Sheet open={open} onClose={() => setOpen(false)} title={info.title} size="sm">
          <ul className="ld-verified-points">
            {info.points.map(p => <li key={p}>{p}</li>)}
          </ul>
          <p className="ld-fine">{info.caution}</p>
        </Sheet>
      </span>
    </>
  )
}
