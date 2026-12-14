import { useId } from 'react'

// A switch. `label` is required: it is shown beside the switch, or only read
// out when hideLabel is set. onChange gets the new true / false.
export default function Toggle({ checked = false, onChange, label, hint, disabled = false, hideLabel = false, id, className = '' }) {
  const auto = useId()
  const base = id || `t${auto}`
  const flip = () => { if (!disabled) onChange?.(!checked) }
  const button = (
    <button
      type="button" role="switch" id={base} className="toggle" disabled={disabled}
      aria-checked={checked ? 'true' : 'false'}
      aria-label={hideLabel ? label : undefined}
      aria-labelledby={hideLabel ? undefined : `${base}-label`}
      aria-describedby={hint && !hideLabel ? `${base}-hint` : undefined}
      onClick={(e) => { e.stopPropagation(); flip() }}
    />
  )
  if (hideLabel) return button
  return (
    <div className={['toggle-row', disabled && 'is-disabled', className].filter(Boolean).join(' ')} onClick={flip}>
      <span className="toggle-text">
        <span className="toggle-label" id={`${base}-label`}>{label}</span>
        {hint && <span className="toggle-hint" id={`${base}-hint`}>{hint}</span>}
      </span>
      {button}
    </div>
  )
}
