import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { AlertCircle, Check, CheckCircle2, EyeOff, Mail, MessageCircle } from 'lucide-react'
import { inquiryEmailRequest, newInquiryId } from '../lib/inquiryEmail'
import { Button, Field, IconBadge, Sheet } from './ui'
import '../styles/pages/contact.css'

// A failure before anything was saved, in plain words. The database's own
// limit messages are already plain ("Too many requests in the last hour.
// Please try again later.") and are shown as they are; a dropped connection
// or a technical database message gets a plain sentence instead. `retry`
// says whether pressing the button again right away can help.
function plainError(err, what) {
  const raw = String(err?.message || '').replace(/[.\s]+$/, '')
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(raw)) {
    return { text: 'We could not reach Cuna. Check your connection and try again. Nothing was sent.', retry: true }
  }
  if (!raw || /violates|row-level|jwt|permission denied|relation|column|syntax|typeerror|pgrst|constraint|could not save/i.test(raw)) {
    return { text: `${what} could not be sent. Nothing was sent, so you can try again.`, retry: true }
  }
  return { text: raw + '. Nothing was sent.', retry: !/later|wait/i.test(raw) }
}

// "Ask a question" -- the email twin of RequestTour, for any listing status.
// Stored as an inquiry with kind = 'question' (same table, same RLS). The row
// is inserted FIRST so the database rate limit (34-saved-alerts.sql) gates the
// email; then api/send-inquiry.js mails the poster and copies the renter.
// Only the renter's name and email travel with a question -- none of the
// privacy-toggle details that a tour request can carry.
export default function AskQuestion({ listing, onClose }) {
  const { user, profile } = useAuth()
  const [message, setMessage] = useState('')
  const [sending, setSending] = useState(false)
  // false: the form. 'sent': saved and emailed. 'saved': the question is
  // saved for the agent but the email did not go out.
  const [sent, setSent] = useState(false)
  // False when the agent's email went out but the renter's own copy did not.
  const [copySent, setCopySent] = useState(true)
  const [fieldError, setFieldError] = useState(null)
  const [error, setError] = useState(null)
  // The form and the sent screen share one sheet, so the sheet does not move
  // focus by itself when one replaces the other. Put it on "Done".
  const doneRef = useRef(null)
  useEffect(() => { if (sent) doneRef.current?.focus() }, [sent])

  async function submit() {
    setError(null)
    const text = message.trim()
    if (text.length < 5) { setFieldError('Write your question first.'); return }
    setFieldError(null)
    if (!listing?.profiles?.email) {
      setError({ text: 'The agent for this listing cannot be reached right now.', retry: false })
      return
    }

    // Set once the row is in. From then on a failure is an email failure:
    // the question exists, so the form must not invite a second send.
    let saved = false
    setSending(true)
    try {
      const inquiryId = newInquiryId()
      const { error: dbError } = await supabase.from('inquiries').insert({
        id: inquiryId,
        listing_id: listing.id,
        renter_id: user.id,
        poster_id: listing.poster_id,
        kind: 'question',
        message: text,
        preferred_times: [],
      })
      if (dbError) throw new Error(dbError.message || 'Could not save your question')
      saved = true

      // The email: the sign-in token and the id of the row just saved, and
      // nothing else. The server builds both emails from the database.
      const { data: auth } = await supabase.auth.getSession()
      const resp = await fetch('/api/send-inquiry', inquiryEmailRequest(inquiryId, auth?.session?.access_token))
      if (!resp.ok) throw new Error('Your question was saved for the agent, but the email could not be sent')
      const result = await resp.json().catch(() => ({}))
      setCopySent(result?.renterCopy !== false)
      setSent('sent')
    } catch (err) {
      console.error('Ask a question failed:', err)
      if (saved) setSent('saved')
      else {
        // Nothing was saved and no email left, so sending again is safe.
        setError(plainError(err, 'Your question'))
      }
    } finally {
      setSending(false)
    }
  }

  const sale = listing.listing_type === 'sale'
  const priceText = listing.price ? `$${Number(listing.price).toLocaleString()}${sale ? '' : '/mo'}` : ''

  if (sent) {
    const emailed = sent === 'sent'
    return (
      <Sheet
        open onClose={onClose} title={emailed ? 'Question sent' : 'Question saved'} hideTitle
        footer={(
          <div className="ct-foot">
            <div className="ct-foot-row"><Button ref={doneRef} data-autofocus onClick={onClose}>Done</Button></div>
          </div>
        )}
      >
        <div className="ct-done" role="status">
          <IconBadge icon={emailed ? CheckCircle2 : AlertCircle} tone={emailed ? 'good' : 'warm'} />
          <p className="ct-done-title">{emailed ? 'Question sent' : 'Question saved, email not sent'}</p>
          <p className="ct-done-text">
            {emailed
              ? `Your question about ${listing.address} is on its way to the agent.`
              : `Your question about ${listing.address} is saved and the agent can see it on Cuna, but the email to them did not go out. You do not need to send it again.`}
          </p>
          <ul className="ct-next">
            {emailed && copySent && <li><Mail size={15} aria-hidden="true" /><span>A copy is on its way to {profile?.email || 'your email'}.</span></li>}
            <li><MessageCircle size={15} aria-hidden="true" /><span>The agent replies to you directly by email.</span></li>
          </ul>
        </div>
      </Sheet>
    )
  }

  return (
    <Sheet
      open onClose={onClose} title="Ask a question" dismissable={!sending}
      footer={(
        <div className="ct-foot">
          {error && (
            <p className="ct-alert" role="alert">
              <AlertCircle size={16} aria-hidden="true" />
              <span>{error.text}</span>
            </p>
          )}
          <div className="ct-foot-row">
            <Button icon={MessageCircle} loading={sending} onClick={submit}>
              {sending ? 'Sending…' : error?.retry ? 'Try again' : 'Send question'}
            </Button>
          </div>
        </div>
      )}
    >
      <div className="ct-stack">
        <p className="ct-listing">
          <strong>{listing.address}</strong>{priceText ? ` · ${priceText}` : ''}
        </p>

        <Field
          as="textarea" label="Your question" rows={4} inputClassName="ct-textarea" data-autofocus
          placeholder="Is heat included? Is there a washer in the unit?"
          value={message}
          onChange={e => { setMessage(e.target.value); if (fieldError) setFieldError(null) }}
          error={fieldError}
        />

        <section className="ct-privacy" aria-labelledby="ct-ask-privacy-title">
          <h3 className="ct-privacy-title" id="ct-ask-privacy-title">What the agent will see</h3>
          <ul className="ct-privacy-list">
            <li className="ct-privacy-row is-shared">
              <Check size={15} aria-hidden="true" />
              <span><b>Name:</b> {profile?.name || 'not set'}</span>
            </li>
            <li className="ct-privacy-row is-shared">
              <Check size={15} aria-hidden="true" />
              <span><b>Email:</b> {profile?.email || 'not set'}</span>
            </li>
            <li className="ct-privacy-row is-private">
              <EyeOff size={15} aria-hidden="true" />
              <span><b>Not shared.</b> Your phone, move-in date, pets and credit score range never go with a question.</span>
            </li>
          </ul>
          <p className="ct-privacy-note">The agent replies to your email.</p>
        </section>
      </div>
    </Sheet>
  )
}
