import { forwardRef } from 'react'

// The one button. Three levels and a destructive one:
//   primary   solid terracotta: the ONE main action on a screen
//   secondary outlined
//   text      plain text, for minor actions
//   danger    red, for destructive actions (pair it with ConfirmDialog)
// loading shows a spinner and blocks a second press; it looks different
// from disabled (which is faded).
const VARIANT = { primary: 'btn-primary', secondary: 'btn-secondary', text: 'btn-text', danger: 'btn-danger' }

const Button = forwardRef(function Button(
  { variant = 'primary', size = 'md', loading = false, icon: Icon, iconRight: IconRight, block = false, quiet = false,
    className = '', type = 'button', disabled, children, ...rest }, ref) {
  const cls = [VARIANT[variant] || VARIANT.primary, size === 'sm' && 'btn-sm', block && 'btn-block', quiet && variant === 'danger' && 'btn-quiet', className]
    .filter(Boolean).join(' ')
  const px = size === 'sm' ? 15 : 17
  return (
    <button ref={ref} type={type} className={cls} disabled={disabled || loading} aria-busy={loading ? 'true' : undefined} {...rest}>
      {Icon && !loading && <Icon size={px} aria-hidden="true" />}
      {children}
      {IconRight && <IconRight size={px} aria-hidden="true" />}
    </button>
  )
})

export default Button
