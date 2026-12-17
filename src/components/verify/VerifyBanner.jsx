import { Link } from 'react-router-dom'
import { ShieldCheck } from 'lucide-react'
import { VERIFY_ON, useMyVerification } from '../../lib/verify'
import { bannerFor } from '../../lib/verifyCopy'
import '../../styles/pages/account.css'

// Should the banner show for this poster? Shared with the dashboard, which
// needs the answer to decide whether it is "all caught up". While the
// answer is loading, an account that can already publish sees nothing (no
// flash for a verified agent); one that cannot sees the banner at once.
export function useVerifyBanner(profile) {
  const { v, loaded } = useMyVerification(profile)
  if (!VERIFY_ON || profile?.role !== 'poster') return null
  if (!loaded && profile.verified) return null
  return bannerFor(profile, v)
}

// One sentence about where the poster's verification stands, and one button
// to /get-verified. Renders nothing with the flag off, for a renter, and for
// a verified poster. `as="li"` for the dashboard's list of notices.
export default function VerifyBanner({ profile, banner, as: Tag = 'div', className = '' }) {
  const own = useVerifyBanner(banner === undefined ? profile : null)
  const b = banner === undefined ? own : banner
  if (!VERIFY_ON || !b) return null
  return (
    <Tag className={('ac-vbanner ' + className).trim()}>
      <span className="ac-vbanner-icon"><ShieldCheck size={20} aria-hidden="true" /></span>
      <span className="ac-vbanner-text">{b.text}</span>
      <Link className="btn-secondary btn-sm ac-vbanner-btn" to="/get-verified">{b.button}</Link>
    </Tag>
  )
}
