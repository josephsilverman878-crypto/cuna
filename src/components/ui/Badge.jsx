import { countLabel } from '../../lib/nav'

// A small status word or a count. Not pressable (a pressable one is a Chip).
//   <Badge tone="success">Verified</Badge>
//   <Badge count={unread} label="unread" />   shows "9+" past 9, nothing at 0
//   <Badge onPhoto>For sale</Badge>            on top of a photo: solid, with a soft shadow
//   <Badge onPhoto tone="dark">Rented</Badge>
const TONE = { neutral: '', brand: 'badge-brand', success: 'badge-success', danger: 'badge-danger', warning: 'badge-warning', dark: 'badge-dark', count: 'badge-count' }

export default function Badge({ tone = 'neutral', count, max = 9, label, icon: Icon, onPhoto = false, className = '', children }) {
  if (count !== undefined) {
    const text = countLabel(count, max)
    if (!text) return null
    return (
      <span className={('badge badge-count ' + className).trim()}>
        <span aria-hidden={label ? 'true' : undefined}>{text}</span>
        {label && <span className="sr-only">{count} {label}</span>}
      </span>
    )
  }
  return (
    <span className={['badge', onPhoto && 'badge-on-photo', TONE[tone], className].filter(Boolean).join(' ')}>
      {Icon && <Icon size={12} aria-hidden="true" />}{children}
    </span>
  )
}
