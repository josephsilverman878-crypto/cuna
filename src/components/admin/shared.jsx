import { Check, AlertTriangle, RefreshCw } from 'lucide-react'
import { cutNote } from '../../lib/readAll'
import { Button, Field, Segmented, EmptyState, ListingCardSkeleton } from '../ui'
import '../../styles/pages/admin.css'

// Pieces every /admin panel shares (src/pages/Admin.jsx and the panels in
// this folder import them from here). Looks only: no reads, no writes.

// What shows where a value is missing.
export const MISSING = 'Not given'

// While a list of review cards loads: cards in the same grid.
export function PanelLoading({ count = 3 }) {
  return (
    <div role="status" aria-label="Loading" className="ad-grid">
      {Array.from({ length: count }, (_, i) => <ListingCardSkeleton key={i} photo={false} />)}
    </div>
  )
}

// A panel that could not load: plain words and a way to try again.
export function PanelError({ what = 'this', onRetry }) {
  return (
    <EmptyState icon={AlertTriangle} tone="alert" title="That did not load"
      text={`Cuna could not load ${what}. Check your connection, then try again.`}>
      {onRetry && <Button variant="secondary" icon={RefreshCw} onClick={onRetry}>Try again</Button>}
    </EmptyState>
  )
}

// Open / Resolved, the same switch on three panels.
export function OpenResolved({ open, onChange, label }) {
  return (
    <Segmented label={label} value={open ? 'open' : 'resolved'} onChange={v => onChange(v === 'open')}
      options={[{ value: 'open', label: 'Open' }, { value: 'resolved', label: 'Resolved' }]} />
  )
}

// One line of a card's facts: <dl className="ad-facts"><Fact label="Reason">...</Fact></dl>
export function Fact({ label, children }) {
  const missing = children === null || children === undefined || children === ''
  return (
    <>
      <dt>{label}</dt>
      <dd className={missing ? 'is-missing' : undefined}>{missing ? MISSING : children}</dd>
    </>
  )
}

// "Resolved Jan 3, 10:02 AM: the note"
export function resolvedText(at, note) {
  return [at ? new Date(at).toLocaleString() : '', note].filter(Boolean).join(': ')
}

// The optional note and the Mark resolved button under an open item.
export function ResolveForm({ value, onChange, onResolve, busy }) {
  return (
    <form className="ad-resolve" onSubmit={e => { e.preventDefault(); onResolve() }}>
      <Field label="Resolution note" optional value={value || ''} maxLength={1000}
        onChange={e => onChange(e.target.value)} />
      <Button type="submit" variant="secondary" icon={Check} loading={busy} block>
        {busy ? 'Resolving' : 'Mark resolved'}
      </Button>
    </form>
  )
}

// Under a list that shows one screen of a longer one: how many are shown and
// a button that reads the next 200 as well. Without it the rows past the
// first screen could not be opened at all. Renders nothing when the list is
// whole. Posters, Reports and Flags share it.
export function ShowMore({ shown, total, noun, busy, onMore }) {
  if (total === null || total === undefined || total <= shown) return null
  return (
    <div className="ad-more">
      <span>{cutNote({ shown, total, noun })}</span>
      <Button variant="secondary" size="sm" loading={busy} onClick={onMore}>Show more</Button>
    </div>
  )
}

// ---- Numbers: the Today, AI, Phone and Outside panels. ----

// Dollar amounts appear on /admin only.
export function usd(n) {
  const v = Number(n) || 0
  return '$' + (v >= 100 ? v.toFixed(0) : v >= 0.1 ? v.toFixed(2) : v.toFixed(3))
}
export function dayLabel(iso) {
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

// One number with its name under a heading.
export function Stat({ label, value, big = false }) {
  return (
    <div className="ad-stat">
      <div className="ad-stat-label">{label}</div>
      <div className={'ad-stat-value' + (big ? ' is-big' : '')}>{value}</div>
    </div>
  )
}

// A table of numbers. The first column names the row. On a phone each row
// stacks into a small card with the column names beside the numbers (the
// data-label attributes; see .ad-table in admin.css).
//   columns: [{ label, title, cell: (row) => node }]
export function StatTable({ caption, columns, rows, rowKey }) {
  const [first, ...rest] = columns
  return (
    <table className="ad-table">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr>{columns.map(c => <th key={c.label} scope="col" title={c.title}>{c.label}</th>)}</tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={rowKey ? rowKey(r) : i}>
            <th scope="row">{first.cell(r)}</th>
            {rest.map(c => <td key={c.label} data-label={c.label}>{c.cell(r)}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
