// The quiet "nothing here" screen, and the round icon it uses. One look for
// every empty list, so none of them is a dead end: an icon in a soft circle,
// a line or two of text, and (where there is one) a next step.

const TONES = {
  warm: ['rgba(196,113,74,0.12)', 'var(--terracotta)'],
  good: ['rgba(76,175,125,0.14)', 'var(--like-green)'],
  alert: ['rgba(224,85,85,0.12)', 'var(--pass-red)'],
  quiet: ['var(--sand-dark)', 'var(--clay)'],
}

export function IconBadge({ icon: Icon, tone = 'warm', size = 64, style }) {
  const [bg, fg] = TONES[tone] || TONES.warm
  return (
    <div aria-hidden="true" style={{
      width: size, height: size, borderRadius: '50%', background: bg, color: fg,
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center', ...style,
    }}>
      <Icon size={Math.round(size * 0.44)} strokeWidth={1.75} />
    </div>
  )
}

export default function EmptyState({ icon, tone, title, text, children, padding = '56px 0' }) {
  return (
    <div style={{ textAlign: 'center', padding }}>
      <IconBadge icon={icon} tone={tone} style={{ marginBottom: '16px' }} />
      {title && (
        <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '24px', lineHeight: 1.2, marginBottom: text ? '8px' : 0 }}>{title}</h2>
      )}
      {text && (
        <p style={{ color: 'var(--warm-gray)', fontSize: '14.5px', lineHeight: 1.55, maxWidth: '360px', margin: '0 auto' }}>{text}</p>
      )}
      {children && (
        <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap', marginTop: '22px' }}>{children}</div>
      )}
    </div>
  )
}
