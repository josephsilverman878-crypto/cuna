import { useState } from 'react'
import { BadgeCheck } from 'lucide-react'
import { Sheet } from '../ui'
import { usePosterBadge } from '../../lib/verify'
import { COPY, pillSheet } from '../../lib/verifyCopy'
import '../../styles/pages/listing.css'

// A press inside the explanation must not reach whatever the pill sits in.
const stop = (e) => e.stopPropagation()

// "Licensed agent" beside an agent's name, with what it means on tap. It
// renders nothing unless the database returns a badge row for this person:
// an agent whose license is on the State's active list and who was tied to
// it by a work email or by a person at Cuna. An owner, or an account still
// finishing its steps, gets no pill (and keeps its page and listings).
// Every word in the sheet comes from that row, never from what was typed.
export default function LicensedAgentPill({ posterId, size = 'md' }) {
  const row = usePosterBadge(posterId)
  const [open, setOpen] = useState(false)
  const info = pillSheet(row)
  if (!info) return null
  const small = size === 'sm'
  return (
    <>
      <button
        type="button" className={'badge badge-success ld-verified is-button' + (small ? ' is-sm' : '')}
        aria-haspopup="dialog" aria-label={`${info.title}. What does this mean?`}
        onClick={e => { e.preventDefault(); e.stopPropagation(); setOpen(true) }}
      ><BadgeCheck size={small ? 12 : 14} aria-hidden="true" /> {COPY.pill.label}</button>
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
