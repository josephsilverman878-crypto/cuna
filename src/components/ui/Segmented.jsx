import { useRef } from 'react'

// Pick one of a few, side by side (Rent / Buy, List / Map). A radio group:
// Tab reaches the chosen one, the arrow keys move and choose.
//   <Segmented label="Rent or buy" value={type} onChange={setType}
//     options={[{ value: 'rent', label: 'Rent' }, { value: 'sale', label: 'Buy' }]} />
// A one-time tip can point at the whole control (`tip="<id>"`) or at one
// choice (`{ value, label, tip: '<id>' }`): each becomes a data-tip
// attribute (src/lib/tips.js).
export default function Segmented({ options = [], value, onChange, label, size = 'md', block = false, className = '', tip }) {
  if (import.meta.env.DEV && !label) console.error('Segmented needs a label (it names the group for screen readers).')
  const refs = useRef([])
  const found = options.findIndex(o => o.value === value)
  const tabStop = found < 0 ? 0 : found
  const pick = (i) => {
    const o = options[i]
    if (!o) return
    if (o.value !== value) onChange?.(o.value)
    refs.current[i]?.focus()
  }
  const onKeyDown = (e, i) => {
    const n = options.length
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); pick((i + 1) % n) }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); pick((i - 1 + n) % n) }
    else if (e.key === 'Home') { e.preventDefault(); pick(0) }
    else if (e.key === 'End') { e.preventDefault(); pick(n - 1) }
  }
  return (
    <div role="radiogroup" aria-label={label} data-tip={tip} className={['seg', size === 'sm' && 'seg-sm', block && 'seg-block', className].filter(Boolean).join(' ')}>
      {options.map((o, i) => (
        <button
          key={o.value} type="button" role="radio" className="seg-item"
          ref={el => { refs.current[i] = el }}
          aria-checked={i === found ? 'true' : 'false'}
          tabIndex={i === tabStop ? 0 : -1}
          data-tip={o.tip}
          onClick={() => pick(i)}
          onKeyDown={e => onKeyDown(e, i)}
        >{o.label}</button>
      ))}
    </div>
  )
}
