import { useState } from 'react'
import { createPortal } from 'react-dom'
import { BadgeCheck, X } from 'lucide-react'
import { useVerifiedListing, VERIFIED_EXPLANATION, VERIFIED_AGENT_EXPLANATION } from '../lib/verified'

// "Verified" on a Cuna listing, with a short explanation on tap. Renders
// nothing unless the database says this listing is verified. Listings found
// on the web are never passed to this component, so they never get it.
// `interactive={false}` draws the same pill as plain text, for places where
// the badge sits inside something that is already a button.
export default function VerifiedBadge({ listingId, ...rest }) {
  const verified = useVerifiedListing(listingId)
  if (!verified) return null
  return <VerifiedPill {...rest} />
}

// The pill and its explanation. `kind="agent"` is the agent page's own
// "Verified by Cuna": the page exists only for approved posters.
export function VerifiedPill({ kind = 'listing', label = 'Verified', size = 'md', interactive = true, style }) {
  const [open, setOpen] = useState(false)
  const small = size === 'sm'
  const info = kind === 'agent' ? VERIFIED_AGENT_EXPLANATION : VERIFIED_EXPLANATION
  const pill = {
    display: 'inline-flex', alignItems: 'center', gap: '4px', flexShrink: 0,
    padding: small ? '2px 8px' : '4px 10px', borderRadius: '20px', border: 'none',
    background: 'rgba(76,175,125,0.14)', color: '#2E7D57',
    fontSize: small ? '11px' : '12px', fontWeight: 700, lineHeight: 1.4, ...style,
  }
  if (!interactive) {
    return <span style={pill}><BadgeCheck size={small ? 12 : 14} aria-hidden="true" /> {label}</span>
  }

  return (
    <>
      <button
        type="button"
        onClick={e => { e.preventDefault(); e.stopPropagation(); setOpen(true) }}
        aria-label={`${info.title}. What does this mean?`}
        style={{ ...pill, cursor: 'pointer' }}
      >
        <BadgeCheck size={small ? 12 : 14} aria-hidden="true" /> {label}
      </button>
      {open && createPortal(
        <div
          role="presentation"
          onClick={e => { e.stopPropagation(); setOpen(false) }}
          style={{
            position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 600,
            display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px',
          }}
        >
          <div
            role="dialog" aria-modal="true" aria-labelledby="verified-title"
            onClick={e => e.stopPropagation()}
            style={{ background: 'var(--white)', borderRadius: '20px', width: '100%', maxWidth: '380px', padding: '22px', textAlign: 'left', color: 'var(--charcoal)' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', marginBottom: '10px' }}>
              <h2 id="verified-title" style={{ fontFamily: 'var(--font-display)', fontSize: '22px', fontWeight: 600, margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                <BadgeCheck size={20} color="#2E7D57" aria-hidden="true" /> {info.title}
              </h2>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close" style={{
                background: 'var(--sand)', border: 'none', borderRadius: '50%', width: '32px', height: '32px', flexShrink: 0,
                display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
              }}>
                <X size={16} />
              </button>
            </div>
            <ul style={{ margin: '0 0 12px', paddingLeft: '18px', fontSize: '14px', lineHeight: 1.55, color: 'var(--charcoal-soft)' }}>
              {info.points.map(p => <li key={p} style={{ marginBottom: '4px' }}>{p}</li>)}
            </ul>
            <p style={{ fontSize: '12.5px', lineHeight: 1.5, color: 'var(--warm-gray)', margin: 0 }}>{info.caution}</p>
          </div>
        </div>,
        document.body
      )}
    </>
  )
}
