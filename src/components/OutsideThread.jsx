import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AlertCircle, Ban, ChevronLeft, ExternalLink, Globe, Mail, MoreVertical, Send } from 'lucide-react'
import toast from 'react-hot-toast'
import {
  EMAILED_TOMORROW, NOT_EMAILED, fetchOutsideMessages, markOutsideRead, outsideError, outsideListingLink, releaseHeld, retryOutsideEmail, sendOutsideMessage, setOutsideBlocked,
} from '../lib/outside'
import { EARLIER_LINE } from '../lib/messaging'
import { NOW_ON_CUNA } from '../lib/claim'
import { agentStatusLine, isTypedUrl, safeHref } from '../lib/webCards'
import { Badge, Button, ConfirmDialog, EmptyState, IconButton, Menu } from './ui'
import { ThreadSkeleton } from './inbox/Thread'
import '../messaging.css'

// One conversation with an agent who is not on Cuna (a home the renter
// found on the web through Ask Cuna), shown in the inbox in place of the
// usual thread. The agent's side of it is email: Cuna passes messages on
// and files the answers here. The agent's email address is never shown.
//
// How it differs from a conversation about a Cuna listing:
//   - the header links to the listing on the other site, not to a Cuna page
//     (a home the renter typed in has no page, so its header is not a link)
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
    <Badge icon={Globe}>Found on the web</Badge>
  )
}

// Both kinds of conversation in one list, newest first.
export function mergeConversations(cuna, outside) {
  return [...(cuna || []), ...(outside || [])].sort((a, b) => Date.parse(b.last_message_at || 0) - Date.parse(a.last_message_at || 0))
}

export default function OutsideThread({ conv, onChanged }) {
  const navigate = useNavigate()
  const [messages, setMessages] = useState(null)
  const [earlier, setEarlier] = useState(false)   // the thread is longer than what was read
  const [failed, setFailed] = useState(false)
  const [askBlock, setAskBlock] = useState(false)
  const [blocking, setBlocking] = useState(false)
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [showing, setShowing] = useState(false)
  // A follow-up that was saved but that no email carried to the agent.
  const [unsent, setUnsent] = useState(null)
  const [retrying, setRetrying] = useState(false)
  // The last follow-up waits for tomorrow's email (the day's limit was reached).
  const [tomorrow, setTomorrow] = useState(false)
  const endRef = useRef(null)
  const countRef = useRef(0)

  const load = useCallback(async () => {
    const { data, error, earlier } = await fetchOutsideMessages(conv.id)
    if (error) { console.error('Outside thread failed:', error); setFailed(true); setMessages(prev => prev || []); return }
    setFailed(false)
    setEarlier(earlier === true)
    setMessages(data || [])
  }, [conv.id])

  useEffect(() => { load() }, [load])
  // The agent posted this home on Cuna ("Add your photos"): one line with a
  // link to it. '' with the flag off, before script 69, and for every
  // conversation whose home is not on Cuna, so then nothing is drawn.
  const [cunaListing, setCunaListing] = useState('')
  useEffect(() => {
    let gone = false
    setCunaListing('')
    outsideListingLink(conv.id).then(id => { if (!gone) setCunaListing(id) })
    return () => { gone = true }
  }, [conv.id])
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
    const { messageId, error, notEmailed, tomorrow: waits } = await sendOutsideMessage(conv.id, body)
    setSending(false)
    if (error) {
      console.error('Send outside message failed:', error)
      toast.error(outsideError(error, 'Your message could not be sent. Please try again.'))
      return
    }
    // Saved, but email is the only way it reaches this agent: say so.
    setUnsent(notEmailed ? messageId : null)
    setTomorrow(waits === true)
    setText('')
    await load()
    onChanged?.()
  }

  // Blocking asks first (the dialog below), as it does in a Cuna conversation.
  async function changeBlock(next) {
    if (blocking) return
    setBlocking(true)
    const { error } = await setOutsideBlocked(conv.id, next)
    setBlocking(false)
    setAskBlock(false)
    if (error) { toast.error(outsideError(error)); return }
    toast.success(next ? 'Blocked. No more messages will be passed on here.' : 'Unblocked')
    onChanged?.()
  }

  async function retryEmail() {
    if (!unsent || retrying) return
    setRetrying(true)
    const { ok, tomorrow: waits } = await retryOutsideEmail(unsent)
    setRetrying(false)
    if (!ok) { toast.error('Still not sent. Please try again in a few minutes.'); return }
    setUnsent(null)
    setTomorrow(waits === true)
    if (!waits) toast.success('Sent to the agent by email.')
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
  // A home the person typed in has no site name to give: "another site" is
  // only the stored stand-in.
  const typedHome = isTypedUrl(conv.listing_url)
  const reachOn = typedHome ? 'the site where you found the home' : site
  const TYPED_TITLE = 'A home you found on another site'
  const ended = conv.delivery_failed || conv.do_not_contact
  const canWrite = !conv.closed && !ended && !conv.waiting
  // Who wrote last, from the messages read. A status, never a badge (agentStatusLine).
  const status = agentStatusLine(messages)

  return (
    <>
      <header className="ms-thread-head">
        <div className="ms-head-row">
          <IconButton className="ms-only-phone" label="Back" icon={ChevronLeft} iconSize={24} onClick={() => navigate('/inbox')} />
          <h2 className="ms-who">{name}{conv.brokerage ? ', ' + conv.brokerage : ''}</h2>
          <Menu
            label="Conversation options" icon={MoreVertical}
            items={[{ label: conv.blocked_by_me ? 'Unblock' : 'Block', icon: Ban, onSelect: () => (conv.blocked_by_me ? changeBlock(false) : setAskBlock(true)) }]}
          />
        </div>
        {/* A home the person typed in has no page: the stand-in address the
            server keeps for it is never drawn as a link. */}
        {isTypedUrl(conv.listing_url) || !safeHref(conv.listing_url) ? (
          <div className="ms-listing ms-listing-plain">
            <span className="ms-thumb ms-thumb-sm"><Globe size={16} aria-hidden="true" /></span>
            <span className="ms-listing-text">
              <span className="ms-listing-addr">{conv.address}</span>
              {conv.address !== TYPED_TITLE && <span className="ms-listing-facts">{TYPED_TITLE}</span>}
            </span>
          </div>
        ) : (
          <a href={conv.listing_url} target="_blank" rel="noopener noreferrer nofollow" className="ms-listing">
            <span className="ms-thumb ms-thumb-sm"><Globe size={16} aria-hidden="true" /></span>
            <span className="ms-listing-text">
              <span className="ms-listing-addr">{conv.address}</span>
              <span className="ms-listing-facts">On {site}<span className="sr-only"> (opens in a new tab)</span></span>
            </span>
            <ExternalLink size={16} aria-hidden="true" className="ms-listing-go" />
          </a>
        )}
        {status && <p className="ms-day">{status}</p>}
        {cunaListing && <p className="ms-day"><Link to={`/listing/${cunaListing}`} className="ms-on-cuna">{NOW_ON_CUNA}</Link></p>}
      </header>

      <div className="ms-scroll" role="log" aria-label={'Messages with ' + name} tabIndex={0}>
        <div className="ms-scroll-inner">
        <div className="ms-note">
          This agent is not on Cuna, and Cuna has not checked who they are. You found this home on {site}. Cuna passes your messages on by email and the answers come back here. Never send money or financial details before you have confirmed who you are dealing with.
        </div>
        {messages === null ? (
          // The same skeleton as a Cuna conversation: the two share one list.
          <ThreadSkeleton bare />
        ) : failed && messages.length === 0 ? (
          <EmptyState icon={AlertCircle} tone="alert" title="These messages did not load" text="This is usually a connection hiccup. Nothing was lost.">
            <Button variant="secondary" onClick={load}>Try again</Button>
          </EmptyState>
        ) : (
          <>
            {failed && (
              <div className="ms-stale" role="status">
                <span>Could not check for new messages.</span>
                <Button variant="text" size="sm" onClick={load}>Try again</Button>
              </div>
            )}
            {earlier && <p className="ms-day">{EARLIER_LINE}</p>}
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
              <div className="ms-note" role="status">
                A reply came from a different address than the one Cuna wrote to. It may be a colleague or a shared inbox. Show it?{' '}
                <Button variant="secondary" size="sm" onClick={showHeld} loading={showing}>Show</Button>
              </div>
            )}
            {unsent && (
              <div className="ms-note" role="alert">
                {NOT_EMAILED}{' '}
                <Button variant="secondary" size="sm" onClick={retryEmail} loading={retrying}>Try again</Button>
              </div>
            )}
            {tomorrow && !unsent && <div className="ms-note" role="status">{EMAILED_TOMORROW}</div>}
            <div ref={endRef} />
          </>
        )}
        </div>
      </div>

      {conv.closed ? (
        <div className="ms-closed">
          {conv.blocked_by_me ? (
            <>
              <span>You blocked this conversation.</span>
              <Button variant="text" size="sm" onClick={() => changeBlock(false)} loading={blocking}>Unblock</Button>
            </>
          ) : <span>This conversation is closed.</span>}
        </div>
      ) : conv.delivery_failed ? (
        <div className="ms-closed">That address did not work, so the agent did not get your message. You can still reach them on {reachOn}.</div>
      ) : conv.do_not_contact ? (
        <div className="ms-closed">This agent has asked not to be contacted through Cuna.</div>
      ) : conv.waiting ? (
        <div className="ms-closed">
          {conv.send_unconfirmed
            ? 'Cuna could not confirm that this message went out. If the agent answers, the reply shows up here. You can also reach them on ' + reachOn + '.'
            : 'Sent. Waiting for an answer. You can write again once the agent replies.'}
        </div>
      ) : null}

      {canWrite && (
        <form className="ms-compose" onSubmit={e => { e.preventDefault(); submit() }}>
          <div className="ms-compose-row">
            <label htmlFor="ms-outside-text" className="sr-only">Write a message to {name}</label>
            <textarea
              id="ms-outside-text"
              rows={1}
              maxLength={4000}
              placeholder={'Write to ' + name}
              value={text}
              onChange={e => setText(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); submit() } }}
            />
            <IconButton type="submit" primary label="Send message" icon={Send} iconSize={18} disabled={sending || !text.trim()} />
          </div>
        </form>
      )}

      <ConfirmDialog
        open={askBlock}
        title="Block this conversation?"
        message={`Cuna will stop passing messages between you and ${name}. You can unblock it any time from the same menu.`}
        confirmLabel="Block"
        loading={blocking}
        onConfirm={() => changeBlock(true)}
        onCancel={() => setAskBlock(false)}
      />
    </>
  )
}
