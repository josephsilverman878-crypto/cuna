import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { AlertCircle, MessageCircle } from 'lucide-react'
import toast from 'react-hot-toast'
import { useAuth } from '../context/AuthContext'
import {
  MESSAGING_ON, REPLY_BY_EMAIL_ON, conversationForListing, messageError, startConversation,
} from '../lib/messaging'
import { browserStorage, rememberTap, signUpDoor, takeTap } from '../lib/keepPlace'
import { Button, Field, Sheet } from './ui'
import '../messaging.css'
import '../styles/pages/contact.css'

// "Message" on a Cuna listing: the one way a conversation starts. Used on
// the listing page (the bar with Request a tour). A listing card does not
// draw it: a card is the photo, a few lines and the heart, and it opens the
// listing page, where this button is.
// Renders nothing when messaging is off, and nothing for a poster account
// (a conversation about a listing starts from a renter).
//
// Signed out: create an account first (sign-in for a browser that has had
// one), then back to this page with the message box open again
// (src/lib/keepPlace.js). Signed in: if a conversation for this listing
// exists it opens; otherwise the person writes the first message here and
// lands in the thread. Nothing is sent until they press Send.
//
// The button itself takes its look from the caller (className, or a style
// object the caller owns) so it can sit in a card, a chip row or a bar. With
// neither, it is the shared secondary button.
// A listing with no status (an older row, a card built elsewhere) is not
// second-guessed here; the database still decides.
export function takesMessages(listing) {
  const s = listing?.status
  return !s || s === 'active' || s === 'in_contract'
}

export default function MessageButton({ listing, className, style, label = 'Message', iconSize = 15, onDone }) {
  const { user, profile } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const reopened = useRef(false)

  // Back from creating an account: the message box they tapped opens again.
  const canReopen = MESSAGING_ON && Boolean(listing?.id) && Boolean(user) && profile?.role === 'renter'
  useEffect(() => {
    if (!canReopen || reopened.current) return
    reopened.current = true
    if (takeTap(browserStorage(), location.pathname, { actions: ['message'], id: String(listing.id) })) start()
  }, [canReopen]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!MESSAGING_ON || !listing?.id) return null
  if (user && profile && profile.role !== 'renter') return null
  // start_conversation (53-growth.sql) only takes a new conversation on an
  // active or in-contract listing. Say so on the button instead of letting
  // someone write a message the database will refuse. A conversation that
  // already exists still opens from the Inbox.
  if (!takesMessages(listing)) {
    return (
      <button type="button" className={className || (style ? undefined : 'btn-secondary')} style={style} disabled
        title="This home is off the market, so it isn't taking new messages">
        <MessageCircle size={iconSize} aria-hidden="true" />{label ? ' Messages closed' : null}
      </button>
    )
  }

  async function start() {
    if (!user) {
      const here = location.pathname + location.search
      rememberTap(browserStorage(), { path: here, action: 'message', id: String(listing.id) })
      toast('Create an account to message the agent.')
      navigate(signUpDoor(here))
      return
    }
    setBusy(true)
    const { data, error } = await conversationForListing(user.id, listing.id)
    setBusy(false)
    if (error) console.error('Conversation lookup failed:', error)
    if (data?.id) { onDone?.(); navigate('/inbox/' + data.id); return }
    setOpen(true)
  }

  return (
    <>
      <button type="button" className={className || (style ? undefined : 'btn-secondary')} style={style} onClick={start} disabled={busy}
        aria-busy={busy ? 'true' : undefined}
        aria-label={label ? undefined : 'Message the agent'} title={label ? undefined : 'Message the agent'}>
        <MessageCircle size={iconSize} aria-hidden="true" />{label ? ' ' + label : null}
      </button>
      {open && (
        // The sheet is drawn in a portal, but React still passes a click up
        // to whatever this button sits in (a card, a row that opens a page).
        // This hidden wrapper stops it there.
        <span hidden onClick={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}>
          <FirstMessage
            listing={listing}
            name={profile?.name}
            email={profile?.email}
            onClose={() => setOpen(false)}
            onSent={(id) => { setOpen(false); onDone?.(); navigate('/inbox/' + id) }}
          />
        </span>
      )}
    </>
  )
}

function FirstMessage({ listing, name, email, onClose, onSent }) {
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [fieldError, setFieldError] = useState(null)
  const [error, setError] = useState(null)
  const sale = listing.listing_type === 'sale'

  async function submit() {
    setError(null)
    const body = text.trim()
    if (body.length < 2) { setFieldError('Write your message first.'); return }
    setFieldError(null)
    setSending(true)
    const { conversationId, error } = await startConversation(listing.id, body)
    setSending(false)
    if (error || !conversationId) {
      console.error('Start conversation failed:', error)
      setError(messageError(error, 'Your message could not be sent. Please try again.'))
      return
    }
    toast.success('Message sent')
    onSent(conversationId)
  }

  return (
    <Sheet
      open onClose={onClose} title="Message the agent" dismissable={!sending}
      footer={(
        <div className="ct-foot">
          {error && (
            <p className="ct-alert" role="alert">
              <AlertCircle size={16} aria-hidden="true" />
              <span>{error}</span>
            </p>
          )}
          <div className="ct-foot-row">
            <Button icon={MessageCircle} loading={sending} onClick={submit}>
              {sending ? 'Sending…' : error ? 'Try again' : 'Send message'}
            </Button>
          </div>
        </div>
      )}
    >
      <div className="ct-stack">
        <p className="ct-listing">
          <strong>{listing.address}</strong>{listing.price ? ` · $${Number(listing.price).toLocaleString()}${sale ? '' : '/mo'}` : ''}
        </p>

        <Field
          as="textarea" label="Your message" rows={4} maxLength={4000} inputClassName="ct-textarea" data-autofocus
          placeholder="Is this still available? When could I see it?"
          value={text}
          onChange={e => { setText(e.target.value); if (fieldError) setFieldError(null) }}
          error={fieldError}
        />

        <section className="ct-privacy" aria-labelledby="ct-msg-how-title">
          <h3 className="ct-privacy-title" id="ct-msg-how-title">How this works</h3>
          <p className="ct-privacy-note">
            Sent as <strong>{name || 'you'}</strong>.{' '}
            {REPLY_BY_EMAIL_ON
              ? 'The agent gets your message on Cuna and by email. Their answer shows up in your Inbox, and you get an email too.'
              : <>The agent gets your message on Cuna and by email. If they reply to that email, the reply goes to your own address{email ? <> ({email})</> : null}, so the agent will see it.</>}
          </p>
        </section>

        <p className="ct-fine">Never send money or financial details before you have checked who you are dealing with. Cuna never processes payments.</p>
      </div>
    </Sheet>
  )
}
