import { useState } from 'react'
import { Copy, UserPlus } from 'lucide-react'
import toast from 'react-hot-toast'
import { Badge, Button, Field } from '../ui'
import { friendlyDbError } from '../../lib/friendlyError'
import { inviteEmailProblem, inviteLink } from '../../lib/teamRules'
import { cancelInvite, confirmInvite, inviteByEmail, inviteNewLink } from '../../lib/teamInvites'
import '../../styles/pages/poster.css'

async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast.success('Link copied') }
  catch { toast.error('Not copied. Select the link and copy it.') }
}

// The link, shown once after an invitation is made (or a new link asked
// for). Cuna does not email the invited person: the team owner sends
// the link themselves.
function LinkBox({ link, who, onCuna }) {
  return (
    <div className="pd-invite" role="status">
      <p className="pd-invite-title">
        {onCuna ? `${who || 'They'} will see the invitation on their Dashboard.` : 'Copy this link and send it to them.'}
      </p>
      <p className="pd-note">
        {onCuna ? 'You can also send them this link. ' : 'Cuna does not email them. '}
        They join only after they accept. The link works for one person and for 30 days. It does not verify anyone.
      </p>
      <div className="pd-invite-row">
        <input className="field-input pd-invite-link" readOnly value={link} aria-label="Invitation link" onFocus={e => e.target.select()} />
        <Button variant="secondary" size="sm" icon={Copy} onClick={() => copy(link)}>Copy link</Button>
      </div>
    </div>
  )
}

function inviteState(i) {
  if (i.status === 'declined') return { tone: 'neutral', label: 'Declined' }
  if (i.needs_confirm) return { tone: 'warning', label: 'Needs your yes' }
  if (i.expired) return { tone: 'neutral', label: 'Link ran out' }
  return { tone: 'brand', label: 'Waiting for their yes' }
}

// Team page, the team owner only: "Invite an agent" by email, the
// link to send, and the invitations still open (script 70). It takes the
// place of the old "Add an agent", which added a person without asking them.
export default function TeamInvites({ invites = [], ownEmail, onChanged }) {
  const [email, setEmail] = useState('')
  const [emailError, setEmailError] = useState('')
  const [busy, setBusy] = useState('')
  const [made, setMade] = useState(null)   // { link, who, onCuna }

  async function invite(e) {
    e?.preventDefault()
    const problem = inviteEmailProblem(email, ownEmail)
    if (problem) { setEmailError(problem); return }
    setEmailError('')
    setBusy('invite')
    const { data, error } = await inviteByEmail(email)
    setBusy('')
    if (error || !data?.token) {
      if (error) console.error('Invitation not made:', error.code || 'error')
      setEmailError(friendlyDbError(error, 'Not invited. Try again.'))
      return
    }
    setMade({ link: inviteLink(window.location.origin, data.token), who: data.name || email.trim(), onCuna: Boolean(data.on_cuna) })
    setEmail('')
    onChanged?.()
  }

  async function newLink(i) {
    setBusy('link:' + i.id)
    const { data, error } = await inviteNewLink(i.id)
    setBusy('')
    if (error || !data?.token) { if (error) console.error('New link not made:', error.code || 'error'); toast.error(friendlyDbError(error, 'No new link. Try again.')); return }
    setMade({ link: inviteLink(window.location.origin, data.token), who: i.name || i.email, onCuna: false })
    onChanged?.()
  }

  async function cancel(i) {
    setBusy('cancel:' + i.id)
    const { data, error } = await cancelInvite(i.id)
    setBusy('')
    if (error || !data) { if (error) console.error('Invitation not cancelled:', error.code || 'error'); toast.error(friendlyDbError(error, 'Not cancelled. Try again.')); return }
    toast.success('Invitation cancelled')
    setMade(null)
    onChanged?.()
  }

  // A link made for one address was opened by an account with another.
  async function confirm(i, ok) {
    setBusy((ok ? 'yes:' : 'no:') + i.id)
    const { error } = await confirmInvite(i.id, ok)
    setBusy('')
    if (error) { console.error('Not saved:', error.code || 'error'); toast.error(friendlyDbError(error, 'Not saved. Try again.')); return }
    toast.success(ok ? 'Confirmed. They can accept now.' : 'Refused. The invitation is closed.')
    onChanged?.()
  }

  return (
    <div className="pd-stack-sm">
      <form className="pd-form-row" onSubmit={invite} noValidate>
        <Field
          label="Invite an agent" type="email" placeholder="agent@example.com" value={email} autoComplete="off"
          onChange={e => { setEmail(e.target.value); if (emailError) setEmailError('') }}
          error={emailError}
          hint="They must accept. New to Cuna? They sign up and get verified first. You see and update their listings. They post under their own name. If someone with another email opens the link, you are asked to confirm them."
        />
        <Button type="submit" icon={UserPlus} loading={busy === 'invite'}>Invite</Button>
      </form>

      {made?.link && <LinkBox {...made} />}

      {invites.length > 0 && (
        <ul className="pd-members" aria-label="Invitations">
          {invites.map(i => {
            const st = inviteState(i)
            const open = i.status === 'pending'
            const who = i.name || i.email || 'this invitation'
            return (
              <li key={i.id}>
                <div className="pd-member">
                  <div className="pd-member-text">
                    <div className="pd-member-name">{i.email || i.name || 'Invited'}</div>
                    {i.needs_confirm
                      ? <div className="pd-member-meta is-flag">Opened by {i.name || 'someone'} (different email). Confirm?</div>
                      : i.name && i.email && <div className="pd-member-email">{i.name}</div>}
                  </div>
                  <Badge tone={st.tone}>{st.label}</Badge>
                  {open && (
                    <span className="pd-member-actions">
                      {i.needs_confirm && (
                        <>
                          <Button size="sm" aria-label={`Confirm ${i.name || 'this person'} for the invitation to ${i.email || 'this address'}`} loading={busy === 'yes:' + i.id} onClick={() => confirm(i, true)}>Confirm</Button>
                          <Button variant="text" size="sm" aria-label={`Refuse ${i.name || 'this person'} and close the invitation to ${i.email || 'this address'}`} loading={busy === 'no:' + i.id} onClick={() => confirm(i, false)}>Refuse</Button>
                        </>
                      )}
                      <Button variant="text" size="sm" aria-label={`New link for ${who}`} loading={busy === 'link:' + i.id} onClick={() => newLink(i)}>New link</Button>
                      <Button variant="text" size="sm" aria-label={`Cancel the invitation to ${who}`} loading={busy === 'cancel:' + i.id} onClick={() => cancel(i)}>Cancel</Button>
                    </span>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
