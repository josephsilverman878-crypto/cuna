import { useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, Info, Loader, Upload, X } from 'lucide-react'
import { Card, ConfirmDialog } from '../ui'
import '../../styles/pages/post.css'

// Small presentational pieces shared by Post listing and Edit listing and
// by the helpers that sit inside those forms. None of them reads or writes
// anything; they draw what the page hands them.

const NOTE_ICON = { info: Info, brand: Info, success: CheckCircle2, warning: AlertTriangle, danger: AlertTriangle }

// A tinted box: a fact, a success, a warning or a problem.
//   <Notice tone="danger" title="Address not found" action={<IconButton ... />}>Why</Notice>
export function Notice({ tone = 'info', title, icon, busy = false, action, role, className = '', children }) {
  const Icon = busy ? Loader : icon || NOTE_ICON[tone] || Info
  return (
    <div className={['pl-note', tone !== 'info' && `pl-note-${tone}`, className].filter(Boolean).join(' ')} role={role}>
      <Icon size={16} aria-hidden="true" className={busy ? 'pl-spin' : undefined} />
      <div className="pl-note-body">
        {title && <div className="pl-note-title">{title}</div>}
        {children}
      </div>
      {action}
    </div>
  )
}

// A block with a heading and its cards under it: the last step under the
// four parts (the parts themselves are src/components/post/Parts.jsx).
export function Group({ id, step, of, title, aside, children }) {
  return (
    <section id={`pl-${id}`} className="pl-group" aria-labelledby={`pl-${id}-title`}>
      <div className="pl-group-head">
        <h2 id={`pl-${id}-title`} className="pl-group-title" tabIndex={-1}>{title}</h2>
        {step && <span className="pl-group-step">Part {step} of {of}</span>}
        {aside}
      </div>
      {children}
    </section>
  )
}

// A white card with a small heading.
export function FormCard({ title, icon: Icon, hint, aside, label, children }) {
  return (
    <Card as="section" className="pl-card" aria-label={label || (typeof title === 'string' ? title : undefined)}>
      {(title || aside) && (
        <div className="pl-card-head">
          {title && <h3 className="pl-h">{Icon && <Icon size={17} aria-hidden="true" />}{title}</h3>}
          {aside}
        </div>
      )}
      {hint && <p className="pl-sub">{hint}</p>}
      {children}
    </Card>
  )
}

// Pick one of a few, drawn as rows (a radio group: Tab reaches the chosen
// one, the arrow keys move and choose).
export function ChoiceList({ label, options, value, onChange, filled = false, describedBy, invalid = false }) {
  const refs = useRef([])
  const found = options.findIndex(o => o.value === value)
  const tabStop = found < 0 ? 0 : found
  const pick = (i) => {
    const o = options[(i + options.length) % options.length]
    if (!o) return
    if (o.value !== value) onChange(o.value)
    refs.current[(i + options.length) % options.length]?.focus()
  }
  const onKeyDown = (e, i) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { e.preventDefault(); pick(i + 1) }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); pick(i - 1) }
  }
  return (
    <div role="radiogroup" aria-label={label} aria-describedby={describedBy} aria-invalid={invalid ? 'true' : undefined} className="pl-choices">
      {options.map((o, i) => (
        <button
          key={o.value} type="button" role="radio" ref={el => { refs.current[i] = el }}
          className={'pl-choice' + (filled && i === found ? ' pl-filled-chip' : '')}
          aria-checked={i === found ? 'true' : 'false'} tabIndex={i === tabStop ? 0 : -1}
          onClick={() => pick(i)} onKeyDown={e => onKeyDown(e, i)}
        >
          <span className="pl-choice-dot" aria-hidden="true" />{o.label}
        </button>
      ))}
    </div>
  )
}

// A place to drop or choose image files. A real button, so the keyboard
// reaches it; the file input itself stays hidden.
export function DropZone({ title, sub, onFiles, invalid = false, describedBy }) {
  const input = useRef(null)
  const [over, setOver] = useState(false)
  return (
    <>
      <button
        type="button" className={['pl-drop', over && 'is-over', invalid && 'has-error'].filter(Boolean).join(' ')}
        aria-describedby={describedBy}
        onClick={() => input.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setOver(true) }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); onFiles(e.dataTransfer.files) }}
      >
        <Upload size={26} aria-hidden="true" />
        <span className="pl-drop-title">{title}</span>
        {sub && <span className="pl-drop-sub">{sub}</span>}
      </button>
      <input ref={input} type="file" accept="image/*" multiple hidden
        onChange={e => { onFiles(e.target.files); e.target.value = '' }} />
    </>
  )
}

// A grid of pictures, each with a remove button that asks first.
//   items: [{ key, src, alt, name, isNew, onRemove, onMakeCover }]
// cover marks the first one. plan shows the whole image (a floor plan).
// An item with onMakeCover gets a full-width "Make cover" button under it.
export function Thumbs({ items, cover = false, plan = false, flagNew = false, what = 'photo', saved = 'This takes effect when you save.' }) {
  const [asking, setAsking] = useState(null)
  const item = asking === null ? null : items[asking]
  if (items.length === 0) return null
  const canPick = cover && items.length > 1 && items.some(it => it.onMakeCover)
  return (
    <>
      <ul className={'pl-thumbs' + (plan ? ' pl-thumbs-plan' : '')}>
        {items.map((it, i) => (
          <li key={it.key} className="pl-thumb-cell">
            <div className={'pl-thumb' + (cover && i === 0 ? ' is-cover' : '')}>
            <img src={it.src} alt={it.alt} loading="lazy" />
            {((cover && i === 0) || (flagNew && it.isNew)) && (
              <span className="pl-thumb-flags">
                {cover && i === 0 && <span className="pl-thumb-flag">Cover</span>}
                {flagNew && it.isNew && <span className="pl-thumb-flag is-new">New</span>}
              </span>
            )}
            <button type="button" className="pl-thumb-x" aria-label={`Remove ${it.name}`} title={`Remove ${it.name}`} onClick={() => setAsking(i)}>
              <span><X size={15} aria-hidden="true" /></span>
            </button>
            </div>
            {canPick && (i === 0
              ? <span className="pl-thumb-cover-now">Cover photo</span>
              : it.onMakeCover && <button type="button" className="pl-thumb-cover" aria-label={`Make ${it.name} the cover photo`} onClick={it.onMakeCover}>Make cover</button>)}
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={Boolean(item)} title={`Remove this ${what}?`}
        message={item?.isNew ? `It has not been uploaded yet. You can add it again from your device.` : `It will be taken off the Cuna. ${saved}`}
        confirmLabel={`Remove ${what}`}
        onCancel={() => setAsking(null)}
        onConfirm={() => { const it = item; setAsking(null); it?.onRemove() }}
      />
    </>
  )
}

// One fair-housing finding under the description. Blocking ones must be fixed.
export function FhHit({ hit, blocking }) {
  return (
    <Notice tone={blocking ? 'danger' : 'warning'} title={`${hit.label}: “${hit.phrase}”`}>{hit.explain}</Notice>
  )
}
