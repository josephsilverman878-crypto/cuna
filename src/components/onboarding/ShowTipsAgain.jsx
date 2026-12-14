import { useMemo, useState, useSyncExternalStore } from 'react'
import { RotateCcw } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { Button, Card } from '../ui'
import { ownerKey, readOnboarding, resetOnboarding, canRemember, subscribe, onboardingVersion } from '../../lib/onboarding'
import { TIPS_AGAIN } from '../../lib/tips'
import '../../styles/onboarding.css'

// The Profile row behind "Show tips again": it brings back the welcome tour
// and every one-time tip for the signed-in person, and switches tips back
// on if they were turned off. Nothing is sent anywhere; the state lives in
// this browser (src/lib/onboarding.js). Renders nothing when signed out.
export default function ShowTipsAgain() {
  const { user } = useAuth()
  const [done, setDone] = useState(false)
  useSyncExternalStore(subscribe, onboardingVersion, onboardingVersion)
  const signedIn = Boolean(user)
  const remembers = useMemo(() => (signedIn ? canRemember() : false), [signedIn])
  if (!user) return null

  const owner = ownerKey(user.id)
  const off = readOnboarding(owner).tipsOff

  function again() {
    resetOnboarding(owner)
    setDone(true)
  }

  return (
    <Card className="ob-again" id="tips">
      <div className="ob-again-row">
        <div className="ob-again-words">
          <h2 className="card-title">{TIPS_AGAIN.title}</h2>
          <p className="ob-again-text">{!remembers ? TIPS_AGAIN.blocked : off ? TIPS_AGAIN.textOff : TIPS_AGAIN.text}</p>
        </div>
        {remembers && (
          <Button variant="secondary" icon={RotateCcw} onClick={again}>{TIPS_AGAIN.button}</Button>
        )}
      </div>
      <p className="ob-again-done" role="status">{done ? TIPS_AGAIN.done : ''}</p>
    </Card>
  )
}
