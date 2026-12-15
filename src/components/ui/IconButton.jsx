import { forwardRef } from 'react'

// A button that shows only an icon. `label` is required: it is what a screen
// reader says and what shows when the pointer rests on the button.
const IconButton = forwardRef(function IconButton(
  { label, icon: Icon, size = 'md', solid = false, primary = false, iconSize, className = '', type = 'button', title, children, ...rest }, ref) {
  if (import.meta.env.DEV && !label) console.error('IconButton needs a label (it becomes the aria-label).')
  const cls = ['btn-icon', size === 'sm' && 'btn-sm', solid && 'btn-icon-solid', primary && 'btn-icon-primary', className].filter(Boolean).join(' ')
  return (
    <button ref={ref} type={type} className={cls} aria-label={label} title={title ?? label} {...rest}>
      {Icon ? <Icon size={iconSize || (size === 'sm' ? 17 : 20)} aria-hidden="true" /> : children}
    </button>
  )
})

export default IconButton
