import { useState } from 'react'
import { BadgeCheck } from 'lucide-react'
import { Sheet } from './ui'
import { BROKERAGE_MARK, brokerageMarkText } from '../lib/brokerages'
import '../styles/pages/listing.css'

// A press inside the explanation must not reach whatever the mark sits in.
const stop = (e) => e.stopPropagation()

// "Verified brokerage" beside a brokerage's State name, with what it means
// on tap. It decides nothing: draw it only for a brokerage the database
// answered for as live (brokerage_public() gave a page, or
// brokerage_my_state() says `live`). `checkedOn` is that answer's
// checked_on; without it the sheet leaves the "Last checked" sentence out.
// The words are in src/lib/brokerages.js.
export default function BrokerageMark({ checkedOn = null, size = 'md' }) {
  const [open, setOpen] = useState(false)
  const small = size === 'sm'
  return (
    <>
      <button
        type="button" className={'badge badge-success ld-verified is-button' + (small ? ' is-sm' : '')}
        aria-haspopup="dialog" aria-label={`${BROKERAGE_MARK.label}. What does this mean?`}
        onClick={e => { e.preventDefault(); e.stopPropagation(); setOpen(true) }}
      ><BadgeCheck size={small ? 12 : 14} aria-hidden="true" /> {BROKERAGE_MARK.label}</button>
      <span className="ld-contents" onClick={stop} onMouseDown={stop} onKeyDown={stop}>
        <Sheet open={open} onClose={() => setOpen(false)} title={BROKERAGE_MARK.title} size="sm">
          <p>{brokerageMarkText(checkedOn)}</p>
        </Sheet>
      </span>
    </>
  )
}
