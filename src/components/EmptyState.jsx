// The quiet "nothing here" screen, and the round icon it uses. One look for
// every empty list, so none of them is a dead end: a line or two of text
// and a next step. The icon is optional: a screen that only says "nothing
// here yet" is plain words and buttons; the icon is kept for the ones that
// say something went wrong or something is waiting (an error, an email).
// Styles: the .empty classes in src/styles/components.css.

const TONES = ['warm', 'good', 'alert', 'quiet']

export function IconBadge({ icon: Icon, tone = 'warm', size = 64, style }) {
  const t = TONES.includes(tone) ? tone : 'warm'
  return (
    <div aria-hidden="true" className={`empty-icon empty-icon-${t}`} style={{ width: size, height: size, ...style }}>
      <Icon size={Math.round(size * 0.44)} strokeWidth={1.75} />
    </div>
  )
}

// `compact` is for an empty list inside a card, where the card already
// gives the room. `padding` is still there for the odd in-between size.
export default function EmptyState({ icon, tone, title, text, children, compact = false, className = '', padding = '56px 0' }) {
  return (
    <div className={['empty', compact && 'empty-compact', className].filter(Boolean).join(' ')} style={padding === '56px 0' ? undefined : { padding }}>
      {icon && <IconBadge icon={icon} tone={tone} />}
      {title && <h2 className="empty-title">{title}</h2>}
      {text && <p className="empty-text">{text}</p>}
      {children && <div className="empty-actions">{children}</div>}
    </div>
  )
}
