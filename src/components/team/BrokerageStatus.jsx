import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Copy } from 'lucide-react'
import toast from 'react-hot-toast'
import { Button, Card, ConfirmDialog } from '../ui'
import { VERIFY_ON } from '../../lib/verify'
import { DEST } from '../../lib/nav'
import { friendlyDbError } from '../../lib/friendlyError'
import { openBrokerage, closeBrokerage, showMe } from '../../lib/brokerages'
import { SIGNUP_LINK, closeAsk, memberCard, noTeamCard, ownerCard, showDoneLine } from '../../lib/brokerageTeam'
import '../../styles/pages/poster.css'

// The Team page's part for State-verified brokerages (script 72). It draws
// what src/lib/brokerageTeam.js picked from the database's answer and sends
// the three writes through src/lib/brokerages.js. The brokerage's name is
// the State's: nothing here has a text field. The database decides who may
// open, who is live and who is shown; a refusal is shown in its own words.
//
// Draw it only when script 72 answered. Before that the Team page is the
// old one and this file is not on screen.

const verifyTo = () => (VERIFY_ON ? '/get-verified' : DEST.profile.path)
const DONE = { open: 'Saved. Your brokerage is on Cuna.', hide: 'You are off the public page', close: 'Brokerage closed' }

async function copyLink() {
  try { await navigator.clipboard.writeText(SIGNUP_LINK); toast.success('Link copied') }
  catch { toast.error('Not copied. The link is ' + SIGNUP_LINK) }
}

function StatusCard({ card, busy, onAction }) {
  return (
    <Card className="pd-stack">
      {card.heading && <h2 className="pd-h2">{card.heading}</h2>}
      <p className={card.heading ? 'pd-text' : 'pd-note'}>{card.text}</p>
      {(card.action || card.link) && (
        <div className="pd-firm-actions">
          {card.action?.kind === 'copy' && <Button variant="secondary" size="sm" icon={Copy} onClick={copyLink}>{card.action.label}</Button>}
          {card.action && card.action.kind !== 'copy' && <Button loading={busy} onClick={() => onAction(card.action.kind)}>{card.action.label}</Button>}
          {card.link && <Link className="btn-secondary btn-sm" to={card.link.to}>{card.link.label}</Link>}
        </div>
      )}
    </Card>
  )
}

// state: the database's answer about this person. onTeam / isOwner: what
// the roster says. onChanged runs after a write was saved.
export default function BrokerageStatus({ state, onTeam = false, isOwner = false, userId, onChanged }) {
  const [busy, setBusy] = useState(false)

  async function act(kind) {
    setBusy(true)
    const { error } = kind === 'open' ? await openBrokerage() : await showMe(true)
    setBusy(false)
    if (error) {
      console.error('Brokerage not saved:', error.code || 'error')
      toast.error(friendlyDbError(error, 'Not saved. Try again.'))
      onChanged?.()
      return
    }
    toast.success(kind === 'show' ? showDoneLine(state) : DONE.open)
    onChanged?.()
  }

  const opts = { verifyTo: verifyTo() }
  const card = !onTeam ? noTeamCard(state, opts) : isOwner ? ownerCard(state, opts) : memberCard(state, userId)
  if (!card) return null
  return <StatusCard card={card} busy={busy} onAction={act} />
}

// "Hide me", in a member's own row once they are on the public page.
export function HideMe({ onChanged }) {
  const [busy, setBusy] = useState(false)
  async function hide() {
    setBusy(true)
    const { error } = await showMe(false)
    setBusy(false)
    if (error) { console.error('Not hidden:', error.code || 'error'); toast.error(friendlyDbError(error, 'Not saved. Try again.')); return }
    toast.success(DONE.hide)
    onChanged?.()
  }
  return <Button variant="text" size="sm" loading={busy} onClick={hide}>Hide me</Button>
}

// "Close this brokerage", for an owner who is its only member.
export function CloseBrokerage({ state, name, onChanged }) {
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const ask = closeAsk(state, name)
  if (!ask) return null

  async function close() {
    setBusy(true)
    const { data, error } = await closeBrokerage()
    setBusy(false)
    setAsking(false)
    // The database answers true only when it closed one. Anything else (it
    // answers false when this person owns none any more) is not a success.
    if (error || data !== true) {
      console.error('Not closed:', error?.code || 'nothing closed')
      toast.error(error ? friendlyDbError(error, 'Not closed. Try again.') : 'Not closed. Try again.')
      onChanged?.()
      return
    }
    toast.success(DONE.close)
    onChanged?.()
  }

  return (
    <div>
      <Button variant="text" size="sm" onClick={() => setAsking(true)}>{ask.link}</Button>
      <ConfirmDialog
        open={asking} title={ask.title} message={ask.message} confirmLabel={ask.confirmLabel}
        loading={busy} onConfirm={close} onCancel={() => setAsking(false)}
      />
    </div>
  )
}
