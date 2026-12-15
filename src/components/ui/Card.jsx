import { forwardRef } from 'react'

// A white panel. variant: 'raised' (soft shadow, the default), 'outline',
// 'flat' (sunken sand). padding: 'md' (24px), 'sm' (16px), 'lg' (32px),
// 'none' (for a card with a photo edge to edge). interactive adds a hover
// lift for a card that is itself a link or a button (pass as="a" or "button").
const Card = forwardRef(function Card({ as: Tag = 'div', variant = 'raised', padding = 'md', interactive = false, className = '', children, ...rest }, ref) {
  const cls = ['card', variant === 'outline' && 'card-outline', variant === 'flat' && 'card-flat',
    padding !== 'md' && `card-pad-${padding}`, interactive && 'card-interactive', className].filter(Boolean).join(' ')
  return <Tag ref={ref} className={cls} {...(Tag === 'button' ? { type: 'button' } : {})} {...rest}>{children}</Tag>
})

export default Card
