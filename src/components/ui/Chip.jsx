import { X } from 'lucide-react'

// A pressable pill.
//   Selectable:  <Chip selected={on} onClick={toggle}>Pets allowed</Chip>
//   Removable:   <Chip onRemove={clear}>Astoria</Chip>   (the x says "Remove Astoria")
//   Both, or neither (a plain pill).
export default function Chip({ selected, onClick, onRemove, removeLabel, icon: Icon, disabled = false, className = '', children }) {
  const inner = <>{Icon && <Icon size={14} aria-hidden="true" />}{children}</>
  const name = typeof children === 'string' ? children : ''
  const pressed = selected === undefined ? undefined : selected ? 'true' : 'false'
  if (onRemove) {
    return (
      <span className={['chip chip-removable', selected && 'is-selected', className].filter(Boolean).join(' ')}>
        {onClick
          ? <button type="button" className="chip-label" disabled={disabled} aria-pressed={pressed} onClick={onClick}>{inner}</button>
          : <span>{inner}</span>}
        <button type="button" className="chip-x" disabled={disabled} aria-label={removeLabel || ('Remove ' + name).trim()} onClick={(e) => { e.stopPropagation(); onRemove() }}>
          <X size={14} aria-hidden="true" />
        </button>
      </span>
    )
  }
  if (onClick) {
    return (
      <button type="button" className={('chip ' + className).trim()} disabled={disabled} aria-pressed={pressed} onClick={onClick}>
        {inner}
      </button>
    )
  }
  return <span className={['chip', selected && 'is-selected', className].filter(Boolean).join(' ')}>{inner}</span>
}
