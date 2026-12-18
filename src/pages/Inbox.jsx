import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  AlertCircle, Ban, Check, ChevronLeft, ChevronRight, Contact, Flag, Home, Mail, MessageCircle, MoreVertical, Send,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { useAuth } from '../context/AuthContext'
import { useChat } from '../context/ChatContext'
import { PageHeader, useBack } from '../components/shell'
import { Badge, Button, ConfirmDialog, EmptyState, Field, IconButton, Menu, RowListSkeleton, Segmented, Sheet, Toggle } from '../components/ui'
import UpdatesList, { MarkAllRead, useUpdates } from '../components/inbox/UpdatesList'
import { CHAT_ENABLED } from '../lib/ai'
import { ROUTES, inboxOpensOn, inboxSections } from '../lib/nav'
import {
  EARLIER_LINE, MESSAGING_ON, REPLY_BY_EMAIL_ON, REPORT_REASONS, fetchMessages, markRead, messageError, myConversations, reportConversation,
  notifyMessage, sendMessage, setBlocked, timeLabel,
} from '../lib/messaging'
import { PHONE_ON, contactShares, myPhone, shareContact } from '../lib/phone'
import { OUTSIDE_ON, myOutsideConversations } from '../lib/outside'
import OutsideThread, { OutsideRowTag, mergeConversations } from '../components/OutsideThread'
import { prettyPhone, shareOptions, shareSelection } from '../lib/phoneShare'
import { factsLine } from '../lib/listingChips'
import { statusLabel } from '../lib/listingStatus'
import CardPhoto from '../components/listing/CardPhoto'
import '../messaging.css'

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

const nameOf = (c) => c.other_name || (c.outside || c.other_is_poster ? 'Agent' : 'Renter')

// /inbox and /inbox/:id.
//
// A renter's Inbox holds two sections under ONE unread number (the rule is
// inboxSections() and inboxCount() in src/lib/nav.js): "Messages", their
// conversations with agents, and "Updates", the rows of `notifications`
// (what the bell used to show). With messaging off the page is Updates
// alone, with no switch and no word about messages. /inbox?tab=updates
// opens Updates, which is where /alerts sends a renter.
//
// A poster's /inbox is "Messages" only, as before; their alerts keep their
// own page. With messaging off a poster has nothing here and goes to Alerts.
//
// Messages: the conversation list and one thread. On a phone they are two
// screens (the shell hides the tab bar inside a conversation); when the page
// is wide enough they sit side by side. Only the two people in a
// conversation can read it (RLS on the tables; the list comes from
// my_conversations(), which is pinned to the caller).
export default function Inbox() {
  const { id } = useParams()
  const { user, profile } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [rows, setRows] = useState(null)
  const [failed, setFailed] = useState(false)
  const [retrying, setRetrying] = useState(false)
  const [picked, setPicked] = useState(null)   // the section chosen on this visit

  const poster = profile?.role === 'poster'
  const sections = inboxSections({ role: profile?.role, messaging: MESSAGING_ON })
  const hasMessages = sections.includes('messages')
  const hasUpdates = sections.includes('updates')
  const both = hasMessages && hasUpdates
  const updates = useUpdates(hasUpdates ? user?.id : null)

  const load = useCallback(async () => {
    // Messaging is off: there are no conversations to ask for.
    if (!hasMessages) { setRows([]); return }
    // Conversations with agents who are not on Cuna (homes found on the web)
    // join the list only when outside messaging is on. With it off nothing
    // extra is asked for and the list is exactly Cuna's own conversations.
    const [{ data, error }, outside] = await Promise.all([
      myConversations(),
      OUTSIDE_ON ? myOutsideConversations() : null,
    ])
    if (error) { console.error('Inbox failed:', error); setFailed(true); setRows(prev => prev || []); return }
    const mine = Array.isArray(data) ? data : []
    // The web conversations did not load: keep the ones already on screen
    // and say so, instead of letting them drop out of the list unnoticed.
    if (outside?.error) {
      console.error('Outside conversations failed:', outside.error)
      setFailed(true)
      setRows(prev => mergeConversations(mine, (prev || []).filter(r => r.outside)))
      return
    }
    setFailed(false)
    setRows(outside ? mergeConversations(mine, outside.data) : mine)
  }, [hasMessages])

  const retry = useCallback(async () => {
    setRetrying(true)
    await load()
    setRetrying(false)
  }, [load])

  // The floating Ask Cuna button would sit on top of the composer.
  const chat = useChat()
  const showInline = chat?.showInline, hideInline = chat?.hideInline
  useEffect(() => {
    if (!showInline || !hideInline) return
    showInline(); return hideInline
  }, [showInline, hideInline])

  useEffect(() => { load() }, [load])
  useEffect(() => {
    const timer = setInterval(() => { if (!document.hidden) load() }, 30000)
    return () => clearInterval(timer)
  }, [load])

  // Which section shows. Inside a conversation it is Messages. Otherwise
  // the one named in the address, then the one picked on this visit, then
  // (once both lists have loaded) Messages, or Updates when only updates
  // are unread. Until that is known the page shows its loading rows.
  const unreadMessages = rows ? rows.filter(r => r.unread).length : 0
  const unreadUpdates = Math.max(updates.unread, (updates.items || []).filter(n => !n.read_at).length)
  const asked = params.get('tab') || ''
  const known = rows !== null && (!hasUpdates || updates.items !== null)
  useEffect(() => {
    if (!both || picked || !known) return
    setPicked(inboxOpensOn({ sections, unreadMessages, unreadUpdates }))
  }, [both, picked, known]) // eslint-disable-line react-hooks/exhaustive-deps
  const tab = id ? 'messages' : both ? (sections.includes(asked) ? asked : picked) : sections[0]
  const choose = (next) => {
    setPicked(next)
    if (id || asked) navigate(ROUTES.inbox, { replace: !id })
  }

  if (sections.length === 0) return <Navigate to={ROUTES.alerts} replace />
  if (id && !hasMessages) return <Navigate to={ROUTES.inbox} replace />

  const current = id && rows ? rows.find(r => r.id === id) : null
  const none = rows !== null && rows.length === 0
  const pageClass = ['ms-page', id && 'ms-has-thread', none && !id && 'ms-none'].filter(Boolean).join(' ')
  const counted = (label, n) => <>{label}<Badge count={n} label="unread" /></>

  return (
    <div className={pageClass}>
      <PageHeader
        className="ms-top"
        title={poster ? 'Messages' : 'Inbox'}
        subtitle={poster ? 'Conversations about your listings'
          : tab === 'updates' ? 'Changes to homes you saved, and new matches'
            : 'Your conversations with agents and owners'}
        back={false}
        sticky={false}
        right={tab === 'updates' ? <MarkAllRead updates={updates} /> : undefined}
      />

      {both && (
        <div className="ms-tabs">
          <Segmented
            label="Messages or updates" value={tab || 'messages'} onChange={choose}
            options={[
              { value: 'messages', label: counted('Messages', unreadMessages) },
              { value: 'updates', label: counted('Updates', unreadUpdates) },
            ]}
          />
        </div>
      )}

      {!tab ? (
        <div className="ms-updates"><div className="page-body"><RowListSkeleton count={5} /></div></div>
      ) : tab === 'updates' ? (
        <div className="ms-updates"><div className="page-body"><UpdatesList updates={updates} renter /></div></div>
      ) : (
      <div className="ms-cols">
        <nav className="ms-list" aria-label="Conversations">
          {rows === null ? (
            <RowListSkeleton count={6} />
          ) : failed && none ? (
            <div className="ms-empty">
              <EmptyState icon={AlertCircle} tone="alert" title="Your messages did not load" text="This is usually a connection hiccup. Nothing was lost.">
                <Button variant="secondary" onClick={retry} loading={retrying}>Try again</Button>
              </EmptyState>
            </div>
          ) : none ? (
            <div className="ms-empty">
              {poster ? (
                <EmptyState
                  icon={MessageCircle}
                  title="No leads yet"
                  text="When a renter or buyer taps Message on one of your listings, the conversation shows up here and in your email. Listings that are live get messages."
                >
                  <Button variant="secondary" onClick={() => navigate('/dashboard?tab=listings')}>See your listings</Button>
                </EmptyState>
              ) : (
                <EmptyState
                  title="No messages yet"
                  text="When you message an agent about a home on Cuna, the conversation shows here. Tour requests go to the agent by email and are not listed here."
                >
                  {CHAT_ENABLED
                    ? <Button onClick={() => navigate(ROUTES.ask)}>Ask Cuna</Button>
                    : <Button onClick={() => navigate(ROUTES.browse)}>Browse homes</Button>}
                </EmptyState>
              )}
            </div>
          ) : (
            <>
              {failed && (
                <div className="ms-stale" role="status">
                  <span>Could not check for new messages.</span>
                  <Button variant="text" size="sm" onClick={retry} loading={retrying}>Try again</Button>
                </div>
              )}

              <ul className="ms-rows">
                {rows.map(c => (
                  <li key={c.id}>
                    <Link to={'/inbox/' + c.id} className={'ms-row' + (c.id === id ? ' ms-row-on' : '')} aria-current={c.id === id ? 'page' : undefined}>
                      <span className="ms-thumb">
                        <CardPhoto src={c.photo} fallback={<Home size={18} aria-hidden="true" />} />
                      </span>
                      <span className="ms-row-main">
                        <span className="ms-row-top">
                          <span className={'ms-name' + (c.unread ? ' ms-strong' : '')}>{nameOf(c)}</span>
                          <span className="ms-time">{timeLabel(c.last_message_at)}</span>
                        </span>
                        <span className="ms-addr">{c.address}</span>
                        {c.outside && <OutsideRowTag />}
                        <span className="ms-row-bottom">
                          <span className={'ms-preview' + (c.unread ? ' ms-strong' : '')}>
                            {c.last_from_me ? 'You: ' : ''}{c.preview || ''}
                          </span>
                          {c.unread && <Badge tone="brand">New</Badge>}
                          {c.closed && <Badge>{c.blocked_by_me ? 'Blocked' : 'Closed'}</Badge>}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </nav>

        <section className="ms-thread" aria-label="Conversation">
          {!id ? (
            <div className="ms-pick">
              <EmptyState icon={MessageCircle} tone="quiet" title="Pick a conversation" text="Choose one from the list to read it and reply." />
            </div>
          ) : rows === null ? (
            <ThreadSkeleton />
          ) : !current ? (
            <div className="ms-pick">
              {failed ? (
                <EmptyState icon={AlertCircle} tone="alert" title="This conversation did not load" text="This is usually a connection hiccup. Nothing was lost.">
                  <Button variant="secondary" onClick={retry} loading={retrying}>Try again</Button>
                </EmptyState>
              ) : (
                <EmptyState icon={MessageCircle} tone="quiet" title="We could not find that conversation" text="It may belong to a different account.">
                  <Button variant="secondary" onClick={() => navigate('/inbox')}>All messages</Button>
                </EmptyState>
              )}
            </div>
          ) : (
            current.outside
              ? <OutsideThread key={current.id} conv={current} onChanged={load} />
              : <Thread key={current.id} conv={current} userId={user.id} onChanged={load} />
          )}
        </section>
      </div>
      )}
    </div>
  )
}

// The shape of a thread while it loads: a few bubbles on each side.
function ThreadSkeleton() {
  return (
    <div className="ms-scroll" role="status" aria-label="Loading">
      <div className="ms-scroll-inner" aria-hidden="true">
        <div className="skeleton ms-sk ms-sk-a" />
        <div className="skeleton ms-sk ms-sk-b ms-sk-mine" />
        <div className="skeleton ms-sk ms-sk-c" />
        <div className="skeleton ms-sk ms-sk-a ms-sk-mine" />
      </div>
    </div>
  )
}

function Thread({ conv, userId, onChanged }) {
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
            tip={PHONE_ON && !conv.closed ? 'inbox-share-contact' : undefined}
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

// "Share my contact info": a sheet that lists exactly what will be sent, each
// item tickable. Nothing is ticked for the person. The phone can be ticked
// only when it is verified. It goes to this one conversation and cannot be
// unsent, and the sheet says so before the button is pressed. The database
// reads the values itself (share_contact()); the browser sends two ticks.
function ShareContact({ open, conv, userId, otherLabel, onClose, onDone }) {
  const { profile, user } = useAuth()
  const [phoneRow, setPhoneRow] = useState(undefined)
  const [wantPhone, setWantPhone] = useState(false)
  const [wantEmail, setWantEmail] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const email = user?.email || profile?.email || null

  useEffect(() => {
    if (!open) return
    setWantPhone(false); setWantEmail(false); setError(null); setPhoneRow(undefined)
    myPhone(userId).then(({ phone }) => setPhoneRow(phone || null))
  }, [open, userId])

  const options = shareOptions({ phoneRow, email })
  const pick = shareSelection({ phoneRow, email, wantPhone, wantEmail })

  async function submit() {
    if (busy || !pick.canSend) return
    setBusy(true)
    setError(null)
    const { messageId, error: failure } = await shareContact(conv.id, { phone: pick.phone, email: pick.email })
    setBusy(false)
    if (failure) {
      console.error('Share contact failed:', failure)
      setError(messageError(failure, 'Your contact info could not be shared. Please try again.'))
      return
    }
    notifyMessage(messageId)
    toast.success('Contact info shared')
    onClose()
    onDone()
  }

  return (
    <Sheet
      open={open} onClose={onClose} title="Share my contact info" dismissable={!busy}
      footer={phoneRow === undefined ? null : (
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button onClick={submit} loading={busy} disabled={!pick.canSend}>Share with {otherLabel}</Button>
        </>
      )}
    >
      <p className="ms-sub">Choose what {otherLabel} gets. It is sent in this conversation only, about {conv.address}.</p>
      {phoneRow === undefined ? (
        <div className="ms-options" role="status" aria-label="Loading">
          <div className="skeleton ms-sk-option" aria-hidden="true" />
          <div className="skeleton ms-sk-option" aria-hidden="true" />
        </div>
      ) : (
        <>
          <fieldset className="ms-options">
            <legend className="sr-only">What to share</legend>
            <label className={'ms-option' + (wantPhone && options.phone ? ' ms-option-on' : '') + (options.phone ? '' : ' ms-option-off')}>
              <input type="checkbox" checked={wantPhone && !!options.phone} disabled={!options.phone} onChange={e => setWantPhone(e.target.checked)} />
              <span>
                Phone{options.phone ? ': ' + prettyPhone(options.phone) : ''}
                {!options.phone && (
                  <span className="ms-option-why">
                    {options.phoneReason === 'unverified' ? 'Your number is not verified yet. ' : 'You have not added a phone number. '}
                    <Link to="/profile#phone">{options.phoneReason === 'unverified' ? 'Verify it in your profile' : 'Add one in your profile'}</Link>
                  </span>
                )}
              </span>
            </label>
            <label className={'ms-option' + (wantEmail && options.email ? ' ms-option-on' : '') + (options.email ? '' : ' ms-option-off')}>
              <input type="checkbox" checked={wantEmail && !!options.email} disabled={!options.email} onChange={e => setWantEmail(e.target.checked)} />
              <span>Email{options.email ? ': ' + options.email : ''}</span>
            </label>
          </fieldset>
          <div className="ms-note" aria-live="polite">
            {pick.canSend
              ? <>This will be sent to {otherLabel}:<br />{pick.lines.map(l => <span key={l}>{l}<br /></span>)}</>
              : <>Tick what you want to send.<br /></>}
            <strong>This cannot be unsent.</strong> {otherLabel} will see it in this conversation and in the email about it.
          </div>
          {error && <div className="field-error" role="alert"><AlertCircle size={14} aria-hidden="true" /><span>{error}</span></div>}
        </>
      )}
    </Sheet>
  )
}

function ReportConversation({ open, conv, onClose, onDone }) {
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  const [alsoBlock, setAlsoBlock] = useState(!conv.blocked_by_me)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (!open) return
    setReason(''); setNote(''); setError(null); setAlsoBlock(!conv.blocked_by_me)
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  async function submit() {
    if (busy) return
    if (!reason) { setError('Choose a reason first.'); return }
    setBusy(true)
    setError(null)
    const { error: failure } = await reportConversation(conv.id, reason, note.trim())
    if (failure) {
      setBusy(false)
      setError(messageError(failure, 'Your report could not be sent. Please try again.'))
      return
    }
    // The report is saved either way. If the block was asked for and did
    // not go through, say so instead of letting it pass as done.
    let blockFailed = false
    if (alsoBlock && !conv.blocked_by_me) {
      const blocked = await setBlocked(conv.id, true)
      if (blocked.error) { console.error('Block after report failed:', blocked.error); blockFailed = true }
    }
    setBusy(false)
    if (blockFailed) toast('Report sent. The conversation could not be blocked. Try Block from the menu.', { duration: 7000 })
    else toast.success(alsoBlock && !conv.blocked_by_me ? 'Report sent and conversation blocked. Cuna will look at it.' : 'Report sent. Cuna will look at it.')
    onDone()
    onClose()
  }

  return (
    <Sheet
      open={open} onClose={onClose} title="Report this conversation" dismissable={!busy}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button onClick={submit} loading={busy}>Send report</Button>
        </>
      )}
    >
      <p className="ms-sub">Cuna sees who you reported, the listing and your reason. Cuna does not read the messages.</p>
      <fieldset className="ms-options" aria-describedby={error ? 'ms-report-error' : undefined}>
        <legend className="field-label">Reason</legend>
        {REPORT_REASONS.map(r => (
          <label key={r.value} className={'ms-option' + (reason === r.value ? ' ms-option-on' : '')}>
            <input type="radio" name="ms-reason" value={r.value} checked={reason === r.value} onChange={() => { setReason(r.value); setError(null) }} />
            <span>{r.label}</span>
          </label>
        ))}
      </fieldset>
      {error && <div id="ms-report-error" className="field-error ms-gap" role="alert"><AlertCircle size={14} aria-hidden="true" /><span>{error}</span></div>}
      <Field
        as="textarea" className="ms-gap" label="Anything to add" optional rows={3} maxLength={1000}
        hint="Up to 1,000 characters." value={note} onChange={e => setNote(e.target.value)}
      />
      {!conv.blocked_by_me && (
        <Toggle
          className="ms-gap" label="Also block this conversation" hint="Neither of you can send messages here after that."
          checked={alsoBlock} onChange={setAlsoBlock} disabled={busy}
        />
      )}
    </Sheet>
  )
}
