import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation, useNavigate } from 'react-router-dom'
import { MessageCircle, X } from 'lucide-react'
import toast from 'react-hot-toast'
import { useAuth } from '../context/AuthContext'
import {
  MESSAGING_ON, REPLY_BY_EMAIL_ON, conversationForListing, messageError, startConversation,
} from '../lib/messaging'
import '../messaging.css'

// "Message" on a Cuna listing: the one way a conversation starts. Used on
// the listing page, the feed and saved cards, and Ask Cuna's listing cards.
// Renders nothing when messaging is off, and nothing for a poster account
// (a conversation about a listing starts from a renter).
//
// Signed out: sign-in first, then back to this page. Signed in: if a
// conversation for this listing exists it opens; otherwise the person writes
// the first message here and lands in the thread.
export default function MessageButton({ listing, className, style, label = 'Message', iconSize = 15, onDone }) {
  const { user, profile } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)

  if (!MESSAGING_ON || !listing?.id) return null
  if (user && profile && profile.role !== 'renter') return null

  async function start() {
    if (!user) {
      navigate('/login?next=' + encodeURIComponent(location.pathname + location.search))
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
      <button type="button" className={className} style={style} onClick={start} disabled={busy}
        aria-label={label ? undefined : 'Message the agent'} title={label ? undefined : 'Message the agent'}>
        <MessageCircle size={iconSize} aria-hidden="true" />{label ? ' ' + label : null}
      </button>
      {open && (
        <FirstMessage
          listing={listing}
          name={profile?.name}
          email={profile?.email}
          onClose={() => setOpen(false)}
          onSent={(id) => { setOpen(false); onDone?.(); navigate('/inbox/' + id) }}
        />
      )}
    </>
  )
}

function FirstMessage({ listing, name, email, onClose, onSent }) {
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const sale = listing.listing_type === 'sale'

  async function submit() {
    const body = text.trim()
    if (body.length < 2) { toast.error('Write your message first'); return }
    setSending(true)
    const { conversationId, error } = await startConversation(listing.id, body)
    setSending(false)
    if (error || !conversationId) {
      console.error('Start conversation failed:', error)
      toast.error(messageError(error, 'Your message could not be sent. Please try again.'))
      return
    }
    toast.success('Message sent')
    onSent(conversationId)
  }

  // A portal, because the button often sits inside a fixed bar or a card
  // that would otherwise trap the dialog under other floating elements.
  return createPortal(
    <div className="ms-modal" onClick={e => { e.stopPropagation(); onClose() }} role="presentation">
      <div className="ms-modal-box" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="ms-first-title">
        <div className="ms-modal-head">
          <h2 id="ms-first-title">Message the agent</h2>
          <button type="button" className="ms-round" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </div>
        <p className="ms-sub">
          {listing.address}{listing.price ? ` · $${Number(listing.price).toLocaleString()}${sale ? '' : '/mo'}` : ''}
        </p>
        <div className="ms-note">
          Sent as <strong>{name || 'you'}</strong>.{' '}
          {REPLY_BY_EMAIL_ON
            ? 'The agent gets your message on Cuna and by email. Their answer shows up in your Cuna inbox, and you get an email too.'
            : <>The agent gets your message on Cuna and by email. If they reply to that email, the reply goes to your own address{email ? <> ({email})</> : null}, so the agent will see it.</>}
        </div>
        <label className="label" htmlFor="ms-first-text">Your message</label>
        <textarea
          id="ms-first-text"
          rows={4}
          maxLength={4000}
          placeholder="Is this still available? When could I see it?"
          value={text}
          onChange={e => setText(e.target.value)}
          style={{ marginTop: '8px', marginBottom: '16px', resize: 'vertical', width: '100%' }}
        />
        <button type="button" className="btn-primary w-full" onClick={submit} disabled={sending}
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
          <MessageCircle size={16} aria-hidden="true" />
          {sending ? 'Sending…' : 'Send message'}
        </button>
        <p className="ms-fine">Never send money or financial details before you have checked who you are dealing with. Cuna never processes payments.</p>
      </div>
    </div>,
    document.body
  )
}
