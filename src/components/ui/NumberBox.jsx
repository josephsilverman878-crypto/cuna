import { useId, useLayoutEffect, useRef } from 'react'
import { AlertCircle, ChevronDown, ChevronUp } from 'lucide-react'

// A box for a number a person may type OR step with arrows (a price, a
// number of bedrooms).
//   <NumberBox label="Minimum" prefix="$" placeholder="No min" value={v}
//              onChange={setV} onStep={(dir) => setV(priceStep(type, v, dir))}
//              upLabel="Raise the minimum" downLabel="Lower the minimum" />
// `value` is a string of digits ('' = nothing). It is shown with commas;
// onChange gets digits only (and one '.' when `half`, for 1.5 bathrooms).
// The two arrow buttons, and ArrowUp / ArrowDown on the keyboard, call
// onStep(+1) or onStep(-1). The box holds NO stepping rule: the host
// decides what one step is. A text input on purpose: a native number input
// cannot change its step part way up.
function withCommas(value) {
  const [whole, ...rest] = String(value ?? '').split('.')
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return rest.length ? grouped + '.' + rest.join('') : grouped
}

function clean(text, half, maxDigits) {
  let s = String(text ?? '').replace(half ? /[^\d.]/g : /\D/g, '')
  let dec = ''
  if (half && s.includes('.')) {
    const at = s.indexOf('.')
    dec = '.' + s.slice(at + 1).replace(/\./g, '').slice(0, 1)
    s = s.slice(0, at)
  }
  s = s.replace(/^0+(?=\d)/, '').slice(0, maxDigits)
  return s + dec
}

export default function NumberBox({
  label, value, onChange, onStep, prefix, placeholder, half = false, upLabel = 'More', downLabel = 'Less',
  hint, error, maxDigits = 10, id, className = '',
}) {
  const auto = useId()
  const fieldId = id || `n${auto}`
  const hintId = hint ? `${fieldId}-hint` : undefined
  const errorId = error ? `${fieldId}-error` : undefined
  const input = useRef(null)
  // How many digits sit before the caret, so adding a comma does not throw it to the end.
  const caret = useRef(null)
  const shown = withCommas(value)

  useLayoutEffect(() => {
    const el = input.current
    if (caret.current === null || !el || document.activeElement !== el) { caret.current = null; return }
    let at = 0
    for (let left = caret.current; left > 0 && at < shown.length; at++) if (shown[at] !== ',') left--
    caret.current = null
    try { el.setSelectionRange(at, at) } catch { /* not every input type has a caret */ }
  }, [shown])

  const type = (e) => {
    const el = e.target
    const before = el.value.slice(0, el.selectionStart ?? el.value.length)
    caret.current = clean(before, half, maxDigits + 2).length
    const now = String(value ?? '')
    let next = clean(el.value, half, maxDigits)
    // Backspace over a comma: take the digit before it, so the key does something.
    if (next === now && el.value.length < shown.length && caret.current > 0) {
      next = now.slice(0, caret.current - 1) + now.slice(caret.current)
      caret.current -= 1
    }
    if (next !== now) onChange?.(next)
    else caret.current = null
  }
  const onKeyDown = (e) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
    e.preventDefault()
    onStep?.(e.key === 'ArrowUp' ? 1 : -1)
  }

  return (
    <div className={('field nbox ' + className).trim()}>
      {label && <label className="field-label" htmlFor={fieldId}>{label}</label>}
      <div className={'nbox-row' + (prefix ? ' has-prefix' : '')}>
        {prefix && <span className="nbox-prefix" aria-hidden="true">{prefix}</span>}
        <input
          ref={input} id={fieldId} type="text" inputMode={half ? 'decimal' : 'numeric'} autoComplete="off"
          className="field-input nbox-input" value={shown} placeholder={placeholder}
          aria-describedby={[hintId, errorId].filter(Boolean).join(' ') || undefined} aria-invalid={error ? 'true' : undefined}
          onChange={type} onKeyDown={onKeyDown}
        />
        <span className="nbox-arrows">
          <button type="button" tabIndex={-1} className="nbox-arrow" aria-label={upLabel} title={upLabel} onClick={() => onStep?.(1)}>
            <ChevronUp size={14} aria-hidden="true" />
          </button>
          <button type="button" tabIndex={-1} className="nbox-arrow" aria-label={downLabel} title={downLabel} onClick={() => onStep?.(-1)}>
            <ChevronDown size={14} aria-hidden="true" />
          </button>
        </span>
      </div>
      {hint && <div className="field-hint" id={hintId}>{hint}</div>}
      {error && <div className="field-error" id={errorId} role="alert"><AlertCircle size={14} aria-hidden="true" /><span>{error}</span></div>}
    </div>
  )
}
