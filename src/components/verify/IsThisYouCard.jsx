import { Check } from 'lucide-react'
import { Button } from '../ui'
import { licenseTypeLabel, typedNameMatches, nameTokens } from '../../lib/verifyRules'
import { COPY } from '../../lib/verifyCopy'
import '../../styles/pages/account.css'

// "Is this you?" on the sign-up screen: the State's public record for the
// number just typed, read back so the person can say yes or no. It proves
// nothing (license numbers are public); the server reads the record again
// after sign-in. snapshot is the shape of snapshotFromRow().
export default function IsThisYouCard({ snapshot, typedName, answered = false, onYes, onNo }) {
  if (!snapshot) return null
  const where = [snapshot.business_name, snapshot.business_city].filter(Boolean).join(', ')
  // Only once a full name has been typed; half a name is not a mismatch yet.
  const differs = nameTokens(typedName).length >= 2 && !typedNameMatches(typedName, snapshot.holder_name)
  return (
    <div className="au-you" role="group" aria-label={COPY.card.title}>
      <div className="au-you-title">{COPY.card.title}</div>
      <div className="au-you-name">{snapshot.holder_name}</div>
      <div className="au-you-line">{licenseTypeLabel(snapshot.license_type)}</div>
      {where && <div className="au-you-line">{where}</div>}
      {differs && <p className="au-you-note">{COPY.card.nameDiffers}</p>}
      {answered ? (
        <p className="au-you-done" role="status"><Check size={16} aria-hidden="true" /><span>{COPY.card.confirmed}</span></p>
      ) : (
        <div className="au-you-actions">
          <Button variant="secondary" block onClick={onYes}>{COPY.card.yes}</Button>
          <Button variant="text" block onClick={onNo}>{COPY.card.no}</Button>
        </div>
      )}
    </div>
  )
}
