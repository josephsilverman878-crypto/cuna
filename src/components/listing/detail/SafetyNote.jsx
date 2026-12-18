import { ShieldCheck } from 'lucide-react'
import { Button } from '../../ui'
import { SAFETY_LINE } from '../../../lib/scamWords'
import '../../../styles/pages/listing.css'

// One calm "stay safe" line and "Report this listing". It shows on every
// listing, with or without the Verified badge: it is advice about money,
// not a judgement of this home. The page places it twice and the stylesheet
// shows one: in the foot on a phone, in the actions card on a wide window.
// onReport is the page's own handler (sign in first, then ReportListing).
export default function SafetyNote({ onReport }) {
  return (
    <p className="ld-safety">
      <ShieldCheck size={14} aria-hidden="true" />
      <span>
        {SAFETY_LINE}{' '}
        {onReport && <Button variant="text" size="sm" className="ld-report" onClick={onReport}>Report this listing</Button>}
      </span>
    </p>
  )
}
