import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertCircle, Ban, Check, ChevronLeft, ChevronRight, Contact, Flag, Home, Info, Mail, MoreVertical, Send,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { useBack } from '../shell'
import { Badge, Button, ConfirmDialog, EmptyState, IconButton, Menu } from '../ui'
import { ROUTES } from '../../lib/nav'
import {
  EARLIER_LINE, REPLY_BY_EMAIL_ON, fetchMessages, markRead, messageError, sendMessage, setBlocked,
} from '../../lib/messaging'
import { PHONE_ON, contactShares } from '../../lib/phone'
import { prettyPhone } from '../../lib/phoneShare'
import { factsLine } from '../../lib/listingChips'
import { statusLabel } from '../../lib/listingStatus'
import { messageWarning } from '../../lib/scamWords'
import CardPhoto from '../listing/CardPhoto'
import ShareContact from './ShareContact'
import ReportConversation from './ReportConversation'
import '../../messaging.css'

// One conversation on /inbox/:id (src/pages/Inbox.jsx draws the list and
// picks the conversation): the header with the listing, the messages, the
// composer, and the menu (Share my contact info, Block, Report). The page
// passes `tip`, the id of the welcome tip that points at the menu; the menu
// carries it only while it holds "Share my contact info".
//
// A renter reading a poster's message that asks for money before a viewing,
// a wire / Zelle / gift card payment, or to move off Cuna sees one quiet
// line under it (messageWarning() in src/lib/scamWords.js). It is worked out
// here, in the renter's own browser, from text they can already read:
// nothing is sent, stored or logged, and the message is never blocked.

const MAX_LENGTH = 4000
const NEAR_LIMIT = 200   // start counting down this many characters before the end

const sameDay = (a, b) => a.toDateString() === b.toDateString()

// "Today", "Yesterday", or the full date, for the line between two days.
function dayLabel(iso) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const now = new Date()
  if (sameDay(d, now)) return 'Today'
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (sameDay(d, yesterday)) return 'Yesterday'
  return d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
}

const clock = (iso) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })

function priceLabel(conv) {
  const n = Number(conv.price)
  if (!conv.price || !Number.isFinite(n)) return ''
  return '$' + n.toLocaleString('en-US') + (conv.listing_type === 'sale' ? '' : '/mo')
}

// The other person's name, or what they are when no name is given.
export const nameOf = (c) => c.other_name || (c.outside || c.other_is_poster ? 'Agent' : 'Renter')

// The shape of a thread while it loads: a few bubbles on each side.
// `bare`: only the bubbles, for a thread that already draws its own scroll
// area (OutsideThread), so both kinds of conversation load the same way.
export function ThreadSkeleton({ bare = false }) {
  const bubbles = (
    <>
      <div className="skeleton ms-sk ms-sk-a" />
      <div className="skeleton ms-sk ms-sk-b ms-sk-mine" />
      <div className="skeleton ms-sk ms-sk-c" />
      <div className="skeleton ms-sk ms-sk-a ms-sk-mine" />
    </>
  )
  if (bare) return <div className="ms-scroll-inner" role="status" aria-label="Loading">{bubbles}</div>
  return (
    <div className="ms-scroll" role="status" aria-label="Loading">
      <div className="ms-scroll-inner" aria-hidden="true">{bubbles}</div>
    </div>
  )
}

export default function Thread({ conv, userId, onChanged, tip }) {
  // The shared back rule: the page they came from, else the inbox list.
  const goBack = useBack(ROUTES.inbox)
  const [messages, setMessages] = useState(null)
  const [earlier, setEarlier] = useState(false)   // the thread is longer than what was read
  const [failed, setFailed] = useState(false)
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  // Messages on their way, or that the database refused: { key, body, status, error }.
  const [pending, setPending] = useState([])
  const [askBlock, setAskBlock] = useState(false)
  const [blocking, setBlocking] = useState(false)
  const [reporting, setReporting] = useState(false)
  const [sharing, setSharing] = useState(false)
  // Contact cards: the messages in this thread that are a contact share.
  const [shares, setShares] = useState({})
  const endRef = useRef(null)
  const boxRef = useRef(null)
  const countRef = useRef(0)

  const load = useCallback(async () => {
    const { data, error, earlier } = await fetchMessages(conv.id)
    if (error) { console.error('Thread failed:', error); setFailed(true); setMessages(prev => prev || []); return }
    if (PHONE_ON) setShares(await contactShares(conv.id))
    setFailed(false)
    setEarlier(earlier === true)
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
      if (conv.unread || (last && last.sender_id !== userId)) markRead(conv.id).then(onChanged)
    }
  }, [messages]) // eslint-disable-line react-hooks/exhaustive-deps

  // Keep the newest thing in view while a message is on its way.
  useEffect(() => {
    if (pending.length) endRef.current?.scrollIntoView({ block: 'end' })
  }, [pending])

  // The message box grows with what is typed, up to the height set in the
  // stylesheet (max-height), then scrolls.
  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = (el.scrollHeight + el.offsetHeight - el.clientHeight) + 'px'
  }, [text])

  async function deliver(item) {
    setSending(true)
    setPending(list => list.map(p => p.key === item.key ? { ...p, status: 'sending', error: null } : p))
    const { error } = await sendMessage(conv.id, item.body)
    if (error) {
      console.error('Send message failed:', error)
      const why = messageError(error, 'Your message could not be sent. Check your connection and try again.')
      setPending(list => list.map(p => p.key === item.key ? { ...p, status: 'failed', error: why } : p))
      setSending(false)
      return
    }
    await load()
    setPending(list => list.filter(p => p.key !== item.key))
    setSending(false)
    onChanged()
  }

  function submit() {
    const body = text.trim()
    if (!body || sending) return
    const item = { key: 'p' + Date.now(), body, status: 'sending', error: null }
    setPending(list => [...list, item])
    setText('')
    deliver(item)
  }

  const dropPending = (key) => setPending(list => list.filter(p => p.key !== key))

  async function changeBlock(next) {
    setBlocking(true)
    const { error } = await setBlocked(conv.id, next)
    setBlocking(false)
    setAskBlock(false)
    if (error) { toast.error(messageError(error)); return }
    toast.success(next ? 'Blocked. Neither of you can send messages here.' : 'Unblocked. You can both write here again.')
    onChanged()
  }

  // Notes under the poster's messages, for the renter only.
  const cautions = useMemo(() => {
    const out = {}
    if (!conv.other_is_poster || !messages) return out
    for (const m of messages) {
      if (m.sender_id === userId || shares[m.id]) continue
      const w = messageWarning(m.body)
      if (w) out[m.id] = w
    }
    return out
  }, [messages, shares, userId, conv.other_is_poster])

  const otherLabel = nameOf(conv)
  const price = priceLabel(conv)
  const facts = [price, factsLine(conv), conv.neighborhood].filter(Boolean).join(' · ')
  // Anything but a live listing gets its status named (the same words as everywhere else).
  const status = conv.listing_status && conv.listing_status !== 'active' ? statusLabel(conv.listing_status) : ''
  const refusal = [...pending].reverse().find(p => p.status === 'failed')?.error || null
  const left = MAX_LENGTH - text.length
  // A message on its way belongs to today: give it the "Today" line when
  // the newest saved message is from an earlier day.
  const newest = messages?.[messages.length - 1]
  const pendingNewDay = pending.length > 0 && (!newest || !sameDay(new Date(newest.created_at), new Date()))

  const menuItems = [
    PHONE_ON && !conv.closed && { label: 'Share my contact info', icon: Contact, onSelect: () => setSharing(true) },
    conv.blocked_by_me
      ? { label: 'Unblock', icon: Ban, onSelect: () => changeBlock(false) }
      : { label: 'Block', icon: Ban, onSelect: () => setAskBlock(true) },
    { label: 'Report', icon: Flag, danger: true, onSelect: () => setReporting(true) },
  ]

  return (
    <>
      <header className="ms-thread-head">
        <div className="ms-head-row">
          <IconButton className="ms-only-phone" label="Back" icon={ChevronLeft} iconSize={24} onClick={goBack} />
          <h2 className="ms-who">
            {conv.other_is_poster
              ? <Link to={'/agent/' + conv.other_id}>{otherLabel}</Link>
              : otherLabel}
          </h2>
          <Menu
            label="Conversation options" icon={MoreVertical} items={menuItems}
            tip={PHONE_ON && !conv.closed ? tip : undefined}
          />
        </div>
        <Link to={'/listing/' + conv.listing_id} className="ms-listing" aria-label={'See the listing: ' + conv.address}>
          <span className="ms-thumb ms-thumb-sm">
            <CardPhoto src={conv.photo} fallback={<Home size={16} aria-hidden="true" />} />
          </span>
          <span className="ms-listing-text">
            <span className="ms-listing-addr">{conv.address}</span>
            {facts && <span className="ms-listing-facts">{facts}</span>}
          </span>
          {status && <Badge>{status}</Badge>}
          <ChevronRight size={18} aria-hidden="true" className="ms-listing-go" />
        </Link>
      </header>

      {messages === null ? (
        <ThreadSkeleton />
      ) : failed && messages.length === 0 ? (
        <div className="ms-pick">
          <EmptyState icon={AlertCircle} tone="alert" title="These messages did not load" text="This is usually a connection hiccup. Nothing was lost.">
            <Button variant="secondary" onClick={load}>Try again</Button>
          </EmptyState>
        </div>
      ) : (
        <>
        {failed && (
          <div className="ms-stale" role="status">
            <span>Could not check for new messages.</span>
            <Button variant="text" size="sm" onClick={load}>Try again</Button>
          </div>
        )}
        <div className="ms-scroll" role="log" aria-label={'Messages with ' + otherLabel} tabIndex={0}>
          <div className="ms-scroll-inner">
            {!conv.closed && (
              <p className="ms-email-note">
                <Mail size={14} aria-hidden="true" />
                <span>
                  {REPLY_BY_EMAIL_ON
                    ? 'Messages here also go out by email. You can answer here or straight from that email, and your email address stays private.'
                    : `Messages here also go out by email. If you answer from your email, it goes to ${otherLabel} directly and shows your email address. Answer here to keep it on Cuna.`}
                </span>
              </p>
            )}

            {messages.length === 0 && pending.length === 0 && (
              <p className="ms-day">No messages here yet. Say hello below.</p>
            )}

            {earlier && <p className="ms-day">{EARLIER_LINE}</p>}
            {messages.map((m, i) => {
              const mine = m.sender_id === userId
              const prev = messages[i - 1]
              const newDay = !prev || !sameDay(new Date(prev.created_at), new Date(m.created_at))
              const share = shares[m.id]
              return (
                <div key={m.id}>
                  {newDay && <div className="ms-day">{dayLabel(m.created_at)}</div>}
                  <div className={'ms-bubble-row' + (mine ? ' ms-mine' : '')}>
                    <div className="ms-bubble">
                      <span className="sr-only">{mine ? 'You: ' : otherLabel + ': '}</span>
                      {share ? (
                        <div className="ms-contact">
                          <div className="ms-contact-head"><Contact size={14} aria-hidden="true" /> {mine ? 'You shared your contact info' : otherLabel + ' shared contact info'}</div>
                          {share.phone && <div className="ms-contact-row"><span>Phone:</span> <a href={'tel:' + share.phone}>{prettyPhone(share.phone)}</a></div>}
                          {share.email && <div className="ms-contact-row"><span>Email:</span> <a href={'mailto:' + share.email}>{share.email}</a></div>}
                        </div>
                      ) : (
                        <div className="ms-body">{m.body}</div>
                      )}
                      <div className="ms-meta">
                        {m.via === 'email' && <><Mail size={11} aria-hidden="true" /> by email · </>}
                        {clock(m.created_at)}
                        {mine && <><Check size={12} aria-hidden="true" /><span className="sr-only">Sent</span></>}
                      </div>
                    </div>
                  </div>
                  {cautions[m.id] && (
                    <p className="ms-caution">
                      <Info size={14} aria-hidden="true" />
                      <span>
                        <span className="sr-only">A note from Cuna about this message: </span>
                        {cautions[m.id].text}{' '}
                        <Button variant="text" size="sm" className="ms-caution-report" onClick={() => setReporting(true)}>Report</Button>
                      </span>
                    </p>
                  )}
                </div>
              )
            })}

            {pendingNewDay && <div className="ms-day">Today</div>}
            {pending.map(p => (
              <div key={p.key} className={'ms-pending' + (p.status === 'failed' ? ' ms-failed' : '')}>
                <div className="ms-bubble-row ms-mine">
                  <div className="ms-bubble">
                    <span className="sr-only">You: </span>
                    <div className="ms-body">{p.body}</div>
                    {p.status === 'sending' && <div className="ms-meta">Sending</div>}
                  </div>
                </div>
                {p.status === 'failed' && (
                  <div className="ms-failed-row">
                    <span className="ms-failed-text"><AlertCircle size={14} aria-hidden="true" /> Not sent</span>
                    <Button variant="text" size="sm" onClick={() => deliver(p)} disabled={sending || conv.closed}>Try again</Button>
                    <Button variant="text" size="sm" onClick={() => dropPending(p.key)}>Remove</Button>
                  </div>
                )}
              </div>
            ))}
            <div ref={endRef} />
          </div>
        </div>
        </>
      )}

      {conv.closed ? (
        <div className="ms-closed">
          {conv.blocked_by_me ? (
            <>
              <span>You blocked this conversation.</span>
              <Button variant="text" size="sm" onClick={() => changeBlock(false)} loading={blocking}>Unblock</Button>
            </>
          ) : <span>This conversation is closed, so no new messages can be sent here.</span>}
        </div>
      ) : (
        <form className="ms-compose" onSubmit={e => { e.preventDefault(); submit() }}>
          <div className="ms-compose-row">
            <label htmlFor="ms-compose-text" className="sr-only">Write a message to {otherLabel}</label>
            <textarea
              ref={boxRef}
              id="ms-compose-text"
              rows={1}
              maxLength={MAX_LENGTH}
              placeholder={'Write to ' + otherLabel}
              value={text}
              aria-describedby="ms-compose-hint"
              onChange={e => setText(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); submit() } }}
            />
            <IconButton type="submit" primary label="Send message" icon={Send} iconSize={18} disabled={sending || !text.trim()} />
          </div>
          <div id="ms-compose-hint" className="ms-compose-hint">
            {refusal ? (
              <span className="ms-refusal" role="alert"><AlertCircle size={14} aria-hidden="true" /> <span>{refusal}</span></span>
            ) : left <= NEAR_LIMIT ? (
              <span aria-live="polite">{left === 0 ? 'That is the longest a message can be.' : left.toLocaleString('en-US') + ' characters left'}</span>
            ) : (
              <span className="ms-keys">Ctrl or Cmd + Enter sends</span>
            )}
          </div>
        </form>
      )}

      <ConfirmDialog
        open={askBlock}
        title="Block this conversation?"
        message={`Neither you nor ${otherLabel} will be able to send messages here. You can unblock it any time from the same menu.`}
        confirmLabel="Block"
        loading={blocking}
        onConfirm={() => changeBlock(true)}
        onCancel={() => setAskBlock(false)}
      />

      <ShareContact
        open={sharing}
        conv={conv}
        userId={userId}
        otherLabel={otherLabel}
        onClose={() => setSharing(false)}
        onDone={async () => { await load(); onChanged() }}
      />

      <ReportConversation
        open={reporting}
        conv={conv}
        onClose={() => setReporting(false)}
        onDone={onChanged}
      />
    </>
  )
}
