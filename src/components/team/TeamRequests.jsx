import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Building2, Crown, Home as HomeIcon } from 'lucide-react'
import toast from 'react-hot-toast'
import { Button } from '../ui'
import { VERIFY_ON } from '../../lib/verify'
import { DEST } from '../../lib/nav'
import { friendlyDbError } from '../../lib/friendlyError'
import { attentionItems, cleanRequests } from '../../lib/teamRules'
import { answerInvite, answerListingAgent, answerPrincipalOffer, claimKeptInvite, myTeamRequests } from '../../lib/teamInvites'
import '../../styles/pages/poster.css'

// What is waiting for a yes or a no from this agent or owner account: an
// invitation to a brokerage, an offer of the principal broker role, a
// request to be named as a listing agent. Read through my_team_requests()
// (script 70); nothing here writes to `notifications`. Before script 70 it
// asks once, is told the function is not there, and stays empty.
//
// A link opened before sign-up (/register/pro#invite=...) is tied to the
// account here first, so its invitation is in the list.
export function useTeamRequests(profile) {
  const id = profile?.role === 'poster' ? profile.id : null
  const [state, setState] = useState({ requests: cleanRequests(null), loaded: false })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!id) { setState({ requests: cleanRequests(null), loaded: false }); return }
    let cancelled = false
    ;(async () => {
      await claimKeptInvite()
      const { data, error, missing } = await myTeamRequests()
      if (cancelled) return
      if (error && !missing) console.error('Team requests did not load:', error.code || 'error')
      setState({ requests: data, loaded: true })
    })()
    return () => { cancelled = true }
  }, [id, attempt])

  const reload = useCallback(() => setAttempt(n => n + 1), [])
  return { requests: state.requests, items: attentionItems(state.requests, { profile }), loaded: state.loaded, reload }
}

const ICON = { invite: Building2, principal: Crown, listing: HomeIcon }
const DONE = {
  invite: ['You joined the team', 'Invitation declined'],
  principal: ['You are now the principal broker', 'Offer declined'],
  listing: ['You are named on the listing', 'Request declined'],
}

function send(item, accept) {
  if (item.kind === 'invite') return answerInvite(item.id, accept)
  if (item.kind === 'principal') return answerPrincipalOffer(item.id, accept)
  return answerListingAgent(item.id, accept)
}

// The rows, as <li> for a .pd-notices list (the Dashboard's "Needs
// attention" and the Team page). `onDone` runs after an answer was saved.
export default function TeamRequestNotices({ items, onDone }) {
  const [busy, setBusy] = useState('')

  async function answer(item, accept) {
    setBusy(item.key + (accept ? ':yes' : ':no'))
    const { error } = await send(item, accept)
    setBusy('')
    if (error) {
      console.error('Answer not saved:', error.code || 'error')
      toast.error(friendlyDbError(error, 'Not saved. Try again.'))
      onDone?.()
      return
    }
    toast.success(DONE[item.kind][accept ? 0 : 1])
    onDone?.(item, accept)
  }

  if (!items?.length) return null
  return items.map(item => {
    const Icon = ICON[item.kind]
    return (
      <li key={item.key} className="pd-notice pd-notice-warm">
        <span className="pd-notice-icon"><Icon size={20} aria-hidden="true" /></span>
        <div className="pd-notice-text">
          <div className="pd-notice-title">{item.title}</div>
          <div className="pd-notice-sub">{item.sub}</div>
        </div>
        <div className="pd-notice-actions">
          {item.can ? (
            <Button size="sm" aria-label={`Accept: ${item.title}`} loading={busy === item.key + ':yes'} disabled={Boolean(busy)} onClick={() => answer(item, true)}>Accept</Button>
          ) : item.needsVerify ? (
            <Link className="btn-secondary btn-sm" to={VERIFY_ON ? '/get-verified' : DEST.profile.path}>{VERIFY_ON ? 'Get verified' : 'View status'}</Link>
          ) : null}
          <Button variant="text" size="sm" aria-label={`Decline: ${item.title}`} loading={busy === item.key + ':no'} disabled={Boolean(busy)} onClick={() => answer(item, false)}>Decline</Button>
        </div>
      </li>
    )
  })
}
