import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Ban, ChevronLeft, ExternalLink, Globe, Mail, MoreVertical, Send } from 'lucide-react'
import toast from 'react-hot-toast'
import {
  NOT_EMAILED, fetchOutsideMessages, markOutsideRead, outsideError, releaseHeld, retryOutsideEmail, sendOutsideMessage, setOutsideBlocked,
} from '../lib/outside'
import '../messaging.css'

// One conversation with an agent who is not on Cuna (a home the renter
// found on the web through Ask Cuna), shown in the inbox in place of the
// usual thread. The agent's side of it is email: Cuna passes messages on
// and files the answers here. The agent's email address is never shown.
//
// How it differs from a conversation about a Cuna listing:
//   - the header links to the listing on the other site, not to a Cuna page
//   - until the agent answers, the renter cannot write a second message
//   - a reply from an address Cuna did not write to is kept back until the
//     renter taps Show
//   - an address that bounced, or an agent who asked not to be contacted,
//     ends the conversation
//
// Props: conv (a row from myOutsideConversations()), onChanged (reload the list).

// The small tag for a conversation row in the inbox list.
export function OutsideRowTag() {
  return (
    <span className="ms-time" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
      <Globe size={11} aria-hidden="true" /> Found on the web
    </span>
  )
}

// Both kinds of conversation in one list, newest first.
export function mergeConversations(cuna, outside) {
  return [...(cuna || []), ...(outside || [])].sort((a, b) => Date.parse(b.last_message_at || 0) - Date.parse(a.last_message_at || 0))
}

export default function OutsideThread({ conv, onChanged }) {
  const navigate = useNavigate()
  const [messages, setMessages] = useState(null)
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [menu, setMenu] = useState(false)
  const [showing, setShowing] = useState(false)
  // A follow-up that was saved but that no email carried to the agent.
  const [unsent, setUnsent] = useState(null)
  const [retrying, setRetrying] = useState(false)
  const endRef = useRef(null)
  const countRef = useRef(0)

  const load = useCallback(async () => {
    const { data, error } = await fetchOutsideMessages(conv.id)
    if (error) { console.error('Outside thread failed:', error); setMessages(prev => prev || []); return }
    setMessages(data || [])
  }, [conv.id])

  useEffect(() => { load() }, [load])
  useEffect(() => {
    const timer = setInterval(() => { if (!document.hidden) load() }, 20000)
    return () => clearInterval(timer)
  }, [load])

  // Opening the thread, and every new message while it is open, counts as read.
  useEffect(() => {
    if (!messages) return
    const grew = messages.length !== countRef.current
    countRef.current = messages.length
    if (grew) {
      endRef.current?.scrollIntoView({ block: 'end' })
      const last = messages[messages.length - 1]
      if (conv.unread || (last && last.sender !== 'renter')) markOutsideRead(conv.id).then(onChanged)
    }
  }, [messages]) // eslint-disable-line react-hooks/exhaustive-deps

  async function submit() {
    const body = text.trim()
    if (!body || sending) return
    setSending(true)
    const { messageId, error, notEmailed } = await sendOutsideMessage(conv.id, body)
    setSending(false)
    if (error) {
      console.error('Send outside message failed:', error)
      toast.error(outsideError(error, 'Your message could not be sent. Please try again.'))
      return
    }
    // Saved, but email is the only way it reaches this agent: say so.
    setUnsent(notEmailed ? messageId : null)
    setText('')
    await load()
    onChanged?.()
  }

  async function toggleBlock() {
    setMenu(false)
    const next = !conv.blocked_by_me
    const { error } = await setOutsideBlocked(conv.id, next)
    if (error) { toast.error(outsideError(error)); return }
    toast.success(next ? 'Blocked. No more messages will be passed on here.' : 'Unblocked')
    onChanged?.()
  }

  async function retryEmail() {
    if (!unsent || retrying) return
    setRetrying(true)
    const ok = await retryOutsideEmail(unsent)
    setRetrying(false)
    if (ok) { setUnsent(null); toast.success('Sent to the agent by email.') } else toast.error('Still not sent. Please try again in a few minutes.')
  }

  async function showHeld() {
    if (showing) return
    setShowing(true)
    const { error } = await releaseHeld(conv.id)
    setShowing(false)
    if (error) { toast.error(outsideError(error)); return }
    await load()
    onChanged?.()
  }

  const name = conv.other_name || 'Agent'
  const site = conv.listing_site || 'the web'
  const ended = conv.delivery_failed || conv.do_not_contact
  const canWrite = !conv.closed && !ended && !conv.waiting

  return (
    <>
      <div className="ms-thread-head">
        <button type="button" className="ms-back ms-only-phone" aria-label="All messages" onClick={() => navigate('/inbox')}>
          <ChevronLeft size={22} />
        </button>
        <div className="ms-thread-who">
          <div className="ms-name ms-strong">{name}{conv.brokerage ? ', ' + conv.brokerage : ''}</div>
          <a href={conv.listing_url} target="_blank" rel="noopener noreferrer nofollow" className="ms-addr">
            {conv.address} <ExternalLink size={11} aria-hidden="true" />
          </a>
        </div>
        <div style={{ position: 'relative' }}>
          <button type="button" className="ms-round" aria-label="More" aria-expanded={menu} onClick={() => setMenu(m => !m)}>
            <MoreVertical size={18} />
          </button>
          {menu && (
            <>
              <div className="ms-scrim" onClick={() => setMenu(false)} />
              <div className="ms-menu" role="menu">
                <button type="button" role="menuitem" onClick={toggleBlock}>
                  <Ban size={15} aria-hidden="true" /> {conv.blocked_by_me ? 'Unblock' : 'Block'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      <div className="ms-scroll">
        <div className="ms-note" style={{ margin: '12px' }}>
          This agent is not on Cuna, and Cuna has not checked who they are. You found this home on {site}. Cuna passes your messages on by email and the answers come back here. Never send money or financial details before you have confirmed who you are dealing with.
        </div>
        {messages === null ? (
          <div className="ms-loading"><div className="spinner" /></div>
        ) : (
          <>
            {messages.map((m, i) => {
              const mine = m.sender === 'renter'
              const prev = messages[i - 1]
              const newDay = !prev || new Date(prev.created_at).toDateString() !== new Date(m.created_at).toDateString()
              return (
                <div key={m.id}>
                  {newDay && (
                    <div className="ms-day">{new Date(m.created_at).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</div>
                  )}
                  <div className={'ms-bubble-row' + (mine ? ' ms-mine' : '')}>
                    <div className="ms-bubble">
                      <div className="ms-body">{m.body}</div>
                      <div className="ms-meta">
                        {m.via === 'email' && <><Mail size={11} aria-hidden="true" /> by email · </>}
                        {new Date(m.created_at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
                      </div>
                    </div>
                  </div>
                </div>
              )
            })}
            {Number(conv.held_count) > 0 && !conv.closed && (
              <div className="ms-note" style={{ margin: '12px' }} role="status">
                A reply came from a different address than the one Cuna wrote to. It may be a colleague or a shared inbox. Show it?{' '}
                <button type="button" className="btn-secondary" onClick={showHeld} disabled={showing} style={{ marginLeft: '6px' }}>
                  {showing ? 'One moment…' : 'Show'}
                </button>
              </div>
            )}
            {unsent && (
              <div className="ms-note" style={{ margin: '12px' }} role="alert">
                {NOT_EMAILED}{' '}
                <button type="button" className="btn-secondary" onClick={retryEmail} disabled={retrying} style={{ marginLeft: '6px' }}>
                  {retrying ? 'One moment…' : 'Try again'}
                </button>
              </div>
            )}
            <div ref={endRef} />
          </>
        )}
      </div>

      {conv.closed ? (
        <div className="ms-closed">
          {conv.blocked_by_me
            ? <>You blocked this conversation. <button type="button" onClick={toggleBlock}>Unblock</button></>
            : 'This conversation is closed.'}
        </div>
      ) : conv.delivery_failed ? (
        <div className="ms-closed">That address did not work, so the agent did not get your message. You can still reach them on {site}.</div>
      ) : conv.do_not_contact ? (
        <div className="ms-closed">This agent has asked not to be contacted through Cuna.</div>
      ) : conv.waiting ? (
        <div className="ms-closed">
          {conv.send_unconfirmed
            ? 'Cuna could not confirm that this message went out. If the agent answers, the reply shows up here. You can also reach them on ' + site + '.'
            : 'Sent. Waiting for an answer. You can write again once the agent replies.'}
        </div>
      ) : null}

      {canWrite && (
        <form className="ms-compose" onSubmit={e => { e.preventDefault(); submit() }}>
          <label htmlFor="ms-outside-text" className="ms-hidden">Write a message</label>
          <textarea
            id="ms-outside-text"
            rows={1}
            maxLength={4000}
            placeholder={'Write to ' + name}
            value={text}
            onChange={e => setText(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); submit() } }}
          />
          <button type="submit" className="ms-send" disabled={sending || !text.trim()} aria-label="Send">
            <Send size={18} />
          </button>
        </form>
      )}
    </>
  )
}
