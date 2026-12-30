import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { Badge, Button, Card } from '../ui'
import ListingCard from '../listing/ListingCard'
import { jumpToSection } from './FormShell'
import { partMark } from './partRules'
import '../../styles/pages/post.css'

// The closed-up layout of Post your Cuna and Edit Cuna: each part of the
// form is one row that says in a line what it holds and whether it is ready,
// and one part is open at a time. Beside the parts (under them on a phone) a
// short summary says what is still to do.
//
// These only draw and remember which part is open. The page owns the form,
// the checks and every read and write.

// Which part is open, and which parts the poster has closed with "Done".
//   ids: the part ids on the page. Anything else (the block under the parts,
//   'review') is scrolled to without opening or closing a part.
export function useParts(ids, first = null) {
  const [open, setOpen] = useState(first)
  // Parts closed with "Done": those show what is missing next to each field.
  const [tried, setTried] = useState({})
  const [tick, setTick] = useState(0)
  const target = useRef(null)
  const idsRef = useRef(ids)
  idsRef.current = ids

  // After the part has been drawn open: bring it into view.
  useEffect(() => {
    if (!target.current) return
    const id = target.current
    target.current = null
    jumpToSection(id)
  }, [tick])

  const jump = useCallback((id) => {
    target.current = id
    if (idsRef.current.includes(id)) setOpen(id)
    setTick(t => t + 1)
  }, [])
  const toggle = useCallback((id) => setOpen(o => (o === id ? null : id)), [])
  // "Done with this part": show what it still needs, or move on to `next`.
  const done = useCallback((id, stillNeeds, next) => {
    setTried(t => ({ ...t, [id]: true }))
    // Back to the part's header, where the "to do" count is: the fields that
    // need something can be screens above the button on a phone.
    if (stillNeeds) { jump(id); return }
    if (next) jump(next)
    else setOpen(null)
  }, [jump])
  const reset = useCallback(() => { setOpen(first); setTried({}) }, [first])

  return { open, tried, jump, toggle, done, reset }
}

export function Parts({ children }) {
  return <ol className="pl-parts">{children}</ol>
}

// One part. Its fields stay on the page while it is closed (hidden, not
// removed), so what they look up, like the address on the map, keeps going.
//   count    how many things it still needs; null for a part with no mark
//   warn     the poster has tried this part, so "N to do" is shown as a warning
//   marked   it holds fields filled from the poster's notes, not yet checked
export function Part({ id, n, label, summary, count = null, warn = false, marked = false, open, onToggle, onDone, children }) {
  const ready = count === 0
  return (
    <li id={`pl-${id}`} className={'pl-part' + (open ? ' is-open' : '') + (ready ? ' is-done' : '')}>
      <h2 className="pl-part-h">
        <button type="button" id={`pl-${id}-title`} className="pl-part-btn"
          aria-expanded={open ? 'true' : 'false'} aria-controls={`pl-${id}-body`} onClick={onToggle}>
          <span className="pl-part-mark" aria-hidden="true">{ready ? <Check size={15} /> : n}</span>
          <span className="pl-part-text">
            <span className="pl-part-title">{label}</span>
            <span className="pl-part-sum">{summary}</span>
            {marked && <span className="pl-part-filled">Filled from your notes. Check it.</span>}
          </span>
          {count !== null && <Badge tone={ready ? 'success' : warn ? 'warning' : 'neutral'}>{partMark(count)}</Badge>}
          <ChevronDown size={18} aria-hidden="true" className="pl-part-chev" />
        </button>
      </h2>
      <div id={`pl-${id}-body`} role="region" aria-labelledby={`pl-${id}-title`} className="pl-part-body" hidden={!open}>
        {children}
        {onDone && (
          <div className="pl-part-foot">
            <Button variant="secondary" onClick={onDone}>Done with this part</Button>
          </div>
        )}
      </div>
    </li>
  )
}

// The card a person browsing would see, drawn by the one ListingCard. No
// heart, no menu and no link: there is no posted Cuna behind it yet.
const NO_ACTIONS = { save: false, hide: false, tour: false }

// "Your Cuna so far": the card, what is still to do, the total due at
// signing of a rental, and every detail behind a fold.
//   listing  cardListing(form, ...)
//   note     a line under the card (why it has no photo yet)
//   rows     todoRows(): [{ id, label, what }]
//   total    the total due at signing in dollars, or null for a sale
//   children the full review table, shown under "See every detail"
export function SummaryCard({ listing, note, rows, onJump, total = null, emptyText = 'Nothing left to fill in', children }) {
  return (
    <Card className="pl-rail-card">
      <h2 id="pl-summary-title" className="pl-rail-title">Your Cuna so far</h2>
      <div className="pl-look">
        <ListingCard listing={listing} size="compact" showActions={NO_ACTIONS} headingLevel={3} />
        {note && <p className="pl-small">{note}</p>}
      </div>

      <div className="pl-rail-block" role="status">
        <h3 className="pl-rail-h">{rows.length > 0 ? 'Still to do' : emptyText}</h3>
        {rows.length > 0 && (
          <ul className="pl-todo">
            {rows.map(row => (
              <li key={row.key || row.id}>
                <button type="button" className="pl-todo-btn" onClick={() => onJump(row.id)}>
                  <span className="pl-todo-name">{row.label}</span>
                  <span className="pl-todo-what">{row.what}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {total !== null && (
        <div className="pl-rail-block">
          <div className="pl-rail-total">
            <span>Total due at signing</span>
            <strong>${total.toLocaleString('en-US')}</strong>
          </div>
          <p className="pl-small">FARE Act: every fee a renter pays is shown. The renter is never charged a broker fee.</p>
        </div>
      )}

      {children && (
        <details className="pl-more">
          <summary>See every detail</summary>
          {children}
        </details>
      )}
    </Card>
  )
}
