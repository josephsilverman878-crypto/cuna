import { Check } from 'lucide-react'
import { Badge, Card } from '../ui'
import VerifyBanner from '../verify/VerifyBanner'
import { useMyVerification } from '../../lib/verify'
import { licenseTypeLabel } from '../../lib/verifyRules'
import { bannerFor } from '../../lib/verifyCopy'
import '../../styles/pages/account.css'

// Used on Profile (src/pages/Profile.jsx).
// "License and verification" with agent verification on: what New York
// State has for this license, read only, and the banner that leads to
// /get-verified. There are no license fields to edit here; a different
// number is entered on that screen and checked with the State again.
export default function VerifiedLicenseCard({ profile }) {
  const { v, loaded } = useMyVerification(profile)
  const done = loaded && v?.level >= 2 && v?.state === 'open'
  return (
    <Card className="ac-card">
      <div className="ac-card-head">
        <h2 className="ac-h">License and verification</h2>
        {done && <Badge tone="success" icon={Check}>Verified</Badge>}
      </div>
      {v?.license_tail && (
        <dl className="ac-dl">
          <div className="ac-dl-row"><dt>Name</dt><dd>{v.holder_name}</dd></div>
          <div className="ac-dl-row"><dt>License</dt><dd>{licenseTypeLabel(v.license_type)}, ending {v.license_tail}</dd></div>
          {v.business_name && <div className="ac-dl-row"><dt>Brokerage</dt><dd>{v.business_name}</dd></div>}
        </dl>
      )}
      {v?.license_tail && <p className="ac-sub">This is what New York State lists for your license. It can't be edited here.</p>}
      {done && !v?.license_tail && <p className="ac-sub">A person at Cuna checked your account. You can post listings.</p>}
      {/* One request for the card and its banner. */}
      <VerifyBanner banner={loaded || !profile?.verified ? bannerFor(profile, v) : null} />
    </Card>
  )
}
