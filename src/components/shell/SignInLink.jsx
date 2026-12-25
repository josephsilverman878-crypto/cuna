import { Link } from 'react-router-dom'
import { User } from 'lucide-react'

// "Sign in" with a person icon before the words. The one place the icon is
// drawn, so every header that offers sign-in looks the same (the top bar,
// the phone visitor header, the front page, the agents' page, a listing).
// `to` is the sign-in address, with its ?next= already on it. The icon is
// decoration: the words are the link's name.
export default function SignInLink({ to, className = '' }) {
  return (
    <Link className={'btn-text signin-link' + (className ? ' ' + className : '')} to={to}><User size={18} aria-hidden="true" /><span>Sign in</span></Link>
  )
}
