import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { BellPlus, Check, ExternalLink, Mail, Send, X } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useChat } from '../../context/ChatContext'
import { WEB_WARNING } from '../../lib/chat'
import { MAX_FIRST_MESSAGE, OUTSIDE_ON, findAgentContact, sendOutsideFirst } from '../../lib/outside'
import '../../messaging.css'

// "Message agent" on a web link card in Ask Cuna (a home found on another
// site). Renders nothing unless the feature is on, the card carries the
// server's token (`web.msg`) and the person is not a poster.
//
// What happens, in order, and nothing more:
//   1. The person taps the button. Cuna looks for the agent's published
//      email address (the server decides; see api/_chat-contact.js).
//   2. Found: a confirmation card shows the agent's name and brokerage, the
//      address, the page it came from (linked), the listing, and the exact
//      message, which the person can edit. Nothing is sent until they tap
//      Send.
//   3. Not found: it says so, keeps the "View on [site]" link, and offers an
//      alert for a similar home on Cuna through the usual saved-search card.
// The found contact lives in this component's state only. It is never
// written into the saved chat.
export default function AgentContact({ web }) {
  const { user, profile } = useAuth()
  const chat = useChat()
  const navigate = useNavigate()
  const location = useLocation()
  const [open, setOpen] = useState(false)
  const [phase, setPhase] = useState('idle')     // idle | finding | found | none | no | sent
  const [result, setResult] = useState(null)
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [sentId, setSentId] = useState(null)
  const [dryRun, setDryRun] = useState(false)

  if (!OUTSIDE_ON || !web?.msg || !web?.url) return null
  if (chat?.role === 'poster' || (user && profile && profile.role !== 'renter')) return null

  const site = web.source || 'the other site'
  const listingLine = [web.beds, web.area, web.price].filter(Boolean).join(' · ')
  const starter = `Hi, I found your listing${web.area ? ' in ' + web.area : ''} on ${site}. Is it still available, and when could I see it?`

  async function start() {
    if (!user) {
      // The chat is kept in this tab and carried into the account on sign-in.
      try { if (chat?.panelOpen) sessionStorage.setItem('cuna_chat_panel', '1') } catch { /* private mode */ }
      navigate('/login?next=' + encodeURIComponent(location.pathname + location.search))
      return
    }
    setOpen(true)
    if (phase === 'found' || phase === 'sent') return
    setPhase('finding'); setError('')
    const out = await findAgentContact(web)
    setResult(out)
    if (out.ok) { setText(t => t || starter); setPhase('found'); return }
    setPhase(out.reason === 'not_found' || out.reason === 'do_not_contact' ? 'none' : 'no')
  }

  async function send() {
    const body = text.trim()
    if (!body) { setError('Write a message first.'); return }
    if (sending) return
    setSending(true); setError('')
    const out = await sendOutsideFirst({ card: web, found: result, message: body })
    setSending(false)
    if (!out.ok) {
      // The lookup has to run again before another try (its 30 minutes ran out).
      // 'unconfirmed': Cuna does not know whether the email went out. The
      // conversation is kept, so the card says so and links to it.
      if (out.reason === 'proof' || out.reason === 'card' || out.reason === 'unconfirmed') { setResult(out); setPhase('no'); return }
      setError(out.message || 'Your message could not be sent. Please try again.')
      return
    }
    setSentId(out.conversationId)
    setDryRun(!!out.dryRun)
    setPhase('sent')
  }

  function offerAlert() {
    chat?.addLocalCard?.({ type: 'action', action: 'save_search', search: result.alert })
    setOpen(false)
  }

  const close = () => setOpen(false)
  const contact = result?.ok ? result.contact : null
  const viewLink = (
    <a className="btn-secondary" href={web.url} target="_blank" rel="noopener noreferrer nofollow"
      style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', textDecoration: 'none' }}>
      View on {site} <ExternalLink size={14} aria-hidden="true" />
    </a>
  )

  return (
    <>
      {phase === 'sent' ? (
        <Link className="btn-secondary btn-sm" to={sentId ? '/inbox/' + sentId : '/inbox'}><Check size={13} aria-hidden="true" /> {dryRun ? 'Test send. See it in Messages' : 'Sent. See it in Messages'}</Link>
      ) : (
        <button type="button" className="btn-secondary btn-sm" onClick={start}><Mail size={13} aria-hidden="true" /> Message agent</button>
      )}

      {open && createPortal(
        <div className="ms-modal" onClick={e => { e.stopPropagation(); close() }} role="presentation">
          <div className="ms-modal-box" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="oc-title">
            <div className="ms-modal-head">
              <h2 id="oc-title">
                {phase === 'found' ? 'Message this agent?' : phase === 'sent' ? (dryRun ? 'Test send' : 'Message sent') : phase === 'finding' ? 'Looking for this agent' : 'Message agent'}
              </h2>
              <button type="button" className="ms-round" onClick={close} aria-label="Close"><X size={16} /></button>
            </div>

            {phase === 'finding' && (
              <div aria-live="polite">
                <div className="ms-loading" role="status" aria-label="Loading"><div className="spinner" /></div>
                <p className="ms-sub">Cuna is looking for this agent's contact details on their own page. This can take a few seconds. Nothing is sent.</p>
              </div>
            )}

            {phase === 'found' && contact && (
              <>
                <p className="ms-sub" style={{ marginBottom: '8px' }}>
                  <strong>{contact.name}</strong>{contact.brokerage ? <>, {contact.brokerage}</> : null}<br />
                  To: {contact.email}
                </p>
                <div className="ms-note">
                  Cuna found this address on{' '}
                  <a href={contact.source_url} target="_blank" rel="noopener noreferrer nofollow">{contact.source_site} <ExternalLink size={12} aria-hidden="true" /></a>.
                  {' '}Check it before you send.
                  <br />
                  The listing:{' '}
                  <a href={web.url} target="_blank" rel="noopener noreferrer nofollow">{listingLine ? listingLine + ', on ' + site : 'on ' + site} <ExternalLink size={12} aria-hidden="true" /></a>
                </div>
                <label className="label" htmlFor="oc-text">Your message, exactly as it will be sent</label>
                <textarea
                  id="oc-text"
                  rows={5}
                  maxLength={MAX_FIRST_MESSAGE}
                  value={text}
                  onChange={e => setText(e.target.value)}
                  style={{ marginTop: '8px', marginBottom: '12px', resize: 'vertical', width: '100%' }}
                />
                <div className="ms-note">
                  <strong>What is shared:</strong> your name{profile?.name ? ' (' + profile.name + ')' : ''} and this message, with a link to the listing. Not your email address or phone number.
                  The email says a renter on Cuna asked about the listing. Replies come to your Cuna inbox.
                </div>
                {error && <p role="alert" className="ms-fine" style={{ color: 'var(--terracotta)' }}>{error}</p>}
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <button type="button" className="btn-primary" onClick={send} disabled={sending || !text.trim()}
                    style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '8px', flex: '1 1 160px' }}>
                    <Send size={16} aria-hidden="true" /> {sending ? 'Sending…' : 'Send'}
                  </button>
                  <button type="button" className="btn-ghost" onClick={close} disabled={sending}>Not now</button>
                </div>
                <p className="ms-fine">This agent is not on Cuna. Cuna has not checked who they are. {WEB_WARNING} You can write again once the agent replies.</p>
              </>
            )}

            {phase === 'none' && (
              <>
                <p className="ms-sub">{result?.message || 'Cuna could not find a public email address for this agent.'}</p>
                <div className="ms-note">You can still reach them on {site}, where the home is listed.</div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {viewLink}
                  {result?.alert && (
                    <button type="button" className="btn-primary" onClick={offerAlert}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                      <BellPlus size={15} aria-hidden="true" /> Get an alert for a similar home on Cuna
                    </button>
                  )}
                </div>
                {result?.alert && <p className="ms-fine">Cuna will show you the search first. Nothing is saved until you confirm it.</p>}
              </>
            )}

            {phase === 'no' && (
              <>
                <p className="ms-sub" role="status">{result?.message || 'That did not work just now. Please try again.'}</p>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {result?.conversation_id
                    ? <Link className="btn-primary" to={'/inbox/' + result.conversation_id} onClick={close} style={{ textDecoration: 'none' }}>Open the conversation</Link>
                    : result?.reason === 'proof' || result?.reason === 'error'
                      ? <button type="button" className="btn-primary" onClick={() => { setPhase('idle'); setResult(null); start() }}>Try again</button>
                      : null}
                  {viewLink}
                </div>
              </>
            )}

            {phase === 'sent' && (
              <>
                {dryRun
                  ? <p className="ms-sub" role="status">Test mode: this went to Cuna's test inbox, not to {contact?.name || 'the agent'}. The agent did not get it.</p>
                  : <p className="ms-sub">Sent to {contact?.name || 'the agent'}. When they answer, the reply shows up in Messages and you get an email.</p>}
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <Link className="btn-primary" to={sentId ? '/inbox/' + sentId : '/inbox'} onClick={close} style={{ textDecoration: 'none' }}>Open Messages</Link>
                  <button type="button" className="btn-ghost" onClick={close}>Close</button>
                </div>
              </>
            )}
          </div>
        </div>,
        document.body
      )}
    </>
  )
}
