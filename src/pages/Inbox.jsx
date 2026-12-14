import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Ban, ChevronLeft, Contact, Flag, Home, Mail, MessageCircle, MoreVertical, Send, X } from 'lucide-react'
import toast from 'react-hot-toast'
import { useAuth } from '../context/AuthContext'
import { useChat } from '../context/ChatContext'
import BottomNav from '../components/BottomNav'
import EmptyState from '../components/EmptyState'
import {
  REPORT_REASONS, fetchMessages, markRead, messageError, myConversations, reportConversation,
  notifyMessage, sendMessage, setBlocked, timeLabel,
} from '../lib/messaging'
import { PHONE_ON, contactShares, myPhone, shareContact } from '../lib/phone'
import { prettyPhone, shareOptions, shareSelection } from '../lib/phoneShare'
import '../messaging.css'

// /inbox and /inbox/:id — the conversation list and one thread. On a phone
// they are two screens; from 900px they sit side by side. Only the two people
// in a conversation can read it (RLS on the tables; the list comes from
// my_conversations(), which is pinned to the caller).
export default function Inbox() {
  const { id } = useParams()
  const { user, profile } = useAuth()
  const navigate = useNavigate()
  const [rows, setRows] = useState(null)
  const [failed, setFailed] = useState(false)

  const load = useCallback(async () => {
    const { data, error } = await myConversations()
    if (error) { console.error('Inbox failed:', error); setFailed(true); setRows(prev => prev || []); return }
    setFailed(false)
    setRows(Array.isArray(data) ? data : [])
  }, [])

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

  const current = id && rows ? rows.find(r => r.id === id) : null
  const poster = profile?.role === 'poster'

  return (
    <div className={'ms-page' + (id ? ' ms-has-thread' : '')}>
      <header className="ms-top">
        <button type="button" className="ms-back" aria-label="Back" onClick={() => navigate(poster ? '/dashboard' : '/feed')}>
          <ChevronLeft size={24} />
        </button>
        <div>
          <h1>Messages</h1>
          <div className="ms-top-sub">{poster ? 'Conversations about your listings' : 'Your conversations with agents and owners'}</div>
        </div>
      </header>

      <div className="ms-cols">
        <aside className="ms-list" aria-label="Conversations">
          {rows === null ? (
            <div className="ms-loading"><div className="spinner" /></div>
          ) : failed && rows.length === 0 ? (
            <EmptyState icon={MessageCircle} tone="quiet" title="Messages could not load" text="Check your connection and try again." padding="44px 16px">
              <button type="button" className="btn-secondary" onClick={load}>Try again</button>
            </EmptyState>
          ) : rows.length === 0 ? (
            <EmptyState
              icon={MessageCircle}
              title="No messages yet"
              text={poster
                ? 'When a renter or buyer writes to you about a listing, the conversation shows up here and in your email.'
                : 'Tap Message on a listing to write to its agent. The conversation shows up here.'}
              padding="44px 16px"
            >
              {!poster && <button type="button" className="btn-primary" onClick={() => navigate('/feed')}>Browse listings</button>}
            </EmptyState>
          ) : rows.map(c => (
            <Link key={c.id} to={'/inbox/' + c.id} className={'ms-row' + (c.id === id ? ' ms-row-on' : '')} aria-current={c.id === id ? 'page' : undefined}>
              <span className="ms-thumb">
                {c.photo ? <img src={c.photo} alt="" loading="lazy" /> : <Home size={18} aria-hidden="true" />}
              </span>
              <span className="ms-row-main">
                <span className="ms-row-top">
                  <span className={'ms-name' + (c.unread ? ' ms-strong' : '')}>{c.other_name || (c.other_is_poster ? 'Agent' : 'Renter')}</span>
                  <span className="ms-time">{timeLabel(c.last_message_at)}</span>
                </span>
                <span className="ms-addr">{c.address}</span>
                <span className={'ms-preview' + (c.unread ? ' ms-strong' : '')}>
                  {c.last_from_me ? 'You: ' : ''}{c.preview || ''}
                </span>
              </span>
              {c.unread && <span className="ms-dot" aria-label="Unread" />}
            </Link>
          ))}
        </aside>

        <section className="ms-thread" aria-label="Conversation">
          {!id ? (
            <div className="ms-pick"><EmptyState icon={MessageCircle} tone="quiet" text="Choose a conversation to read it." padding="0" /></div>
          ) : rows === null ? (
            <div className="ms-loading"><div className="spinner" /></div>
          ) : !current ? (
            <div className="ms-pick">
              <EmptyState icon={MessageCircle} tone="quiet" title="Conversation not found" text="It may belong to a different account." padding="0">
                <button type="button" className="btn-secondary" onClick={() => navigate('/inbox')}>All messages</button>
              </EmptyState>
            </div>
          ) : (
            <Thread key={current.id} conv={current} userId={user.id} onChanged={load} />
          )}
        </section>
      </div>

      <div className="ms-nav"><BottomNav /></div>
    </div>
  )
}

function Thread({ conv, userId, onChanged }) {
  const navigate = useNavigate()
  const [messages, setMessages] = useState(null)
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [menu, setMenu] = useState(false)
  const [reporting, setReporting] = useState(false)
  const [sharing, setSharing] = useState(false)
  // Contact cards: the messages in this thread that are a contact share.
  const [shares, setShares] = useState({})
  const endRef = useRef(null)
  const countRef = useRef(0)

  const load = useCallback(async () => {
    const { data, error } = await fetchMessages(conv.id)
    if (error) { console.error('Thread failed:', error); setMessages(prev => prev || []); return }
    if (PHONE_ON) setShares(await contactShares(conv.id))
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

  async function submit() {
    const body = text.trim()
    if (!body || sending) return
    setSending(true)
    const { error } = await sendMessage(conv.id, body)
    setSending(false)
    if (error) {
      console.error('Send message failed:', error)
      toast.error(messageError(error, 'Your message could not be sent. Please try again.'))
      return
    }
    setText('')
    await load()
    onChanged()
  }

  async function toggleBlock() {
    setMenu(false)
    const next = !conv.blocked_by_me
    const { error } = await setBlocked(conv.id, next)
    if (error) { toast.error(messageError(error)); return }
    toast.success(next ? 'Blocked. Neither of you can send messages here.' : 'Unblocked')
    onChanged()
  }

  const otherLabel = conv.other_name || (conv.other_is_poster ? 'Agent' : 'Renter')

  return (
    <>
      <div className="ms-thread-head">
        <button type="button" className="ms-back ms-only-phone" aria-label="All messages" onClick={() => navigate('/inbox')}>
          <ChevronLeft size={22} />
        </button>
        <div className="ms-thread-who">
          <div className="ms-name ms-strong">
            {conv.other_is_poster
              ? <Link to={'/agent/' + conv.other_id}>{otherLabel}</Link>
              : otherLabel}
          </div>
          <Link to={'/listing/' + conv.listing_id} className="ms-addr">{conv.address}</Link>
        </div>
        <div style={{ position: 'relative' }}>
          <button type="button" className="ms-round" aria-label="More" aria-expanded={menu} onClick={() => setMenu(m => !m)}>
            <MoreVertical size={18} />
          </button>
          {menu && (
            <>
              <div className="ms-scrim" onClick={() => setMenu(false)} />
              <div className="ms-menu" role="menu">
                {PHONE_ON && !conv.closed && (
                  <button type="button" role="menuitem" onClick={() => { setMenu(false); setSharing(true) }}>
                    <Contact size={15} aria-hidden="true" /> Share my contact info
                  </button>
                )}
                <button type="button" role="menuitem" onClick={toggleBlock}>
                  <Ban size={15} aria-hidden="true" /> {conv.blocked_by_me ? 'Unblock' : 'Block'}
                </button>
                <button type="button" role="menuitem" onClick={() => { setMenu(false); setReporting(true) }}>
                  <Flag size={15} aria-hidden="true" /> Report
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      <div className="ms-scroll">
        {messages === null ? (
          <div className="ms-loading"><div className="spinner" /></div>
        ) : (
          <>
            {messages.map((m, i) => {
              const mine = m.sender_id === userId
              const prev = messages[i - 1]
              const newDay = !prev || new Date(prev.created_at).toDateString() !== new Date(m.created_at).toDateString()
              return (
                <div key={m.id}>
                  {newDay && (
                    <div className="ms-day">{new Date(m.created_at).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</div>
                  )}
                  <div className={'ms-bubble-row' + (mine ? ' ms-mine' : '')}>
                    <div className="ms-bubble">
                      {shares[m.id] ? (
                        <div className="ms-contact">
                          <div className="ms-contact-head"><Contact size={14} aria-hidden="true" /> {mine ? 'You shared your contact info' : otherLabel + ' shared contact info'}</div>
                          {shares[m.id].phone && <div>Phone: <a href={'tel:' + shares[m.id].phone}>{prettyPhone(shares[m.id].phone)}</a></div>}
                          {shares[m.id].email && <div>Email: <a href={'mailto:' + shares[m.id].email}>{shares[m.id].email}</a></div>}
                        </div>
                      ) : (
                        <div className="ms-body">{m.body}</div>
                      )}
                      <div className="ms-meta">
                        {m.via === 'email' && <><Mail size={11} aria-hidden="true" /> by email · </>}
                        {new Date(m.created_at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
                      </div>
                    </div>
                  </div>
                </div>
              )
            })}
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
      ) : (
        <form className="ms-compose" onSubmit={e => { e.preventDefault(); submit() }}>
          <label htmlFor="ms-compose-text" className="ms-hidden">Write a message</label>
          <textarea
            id="ms-compose-text"
            rows={1}
            maxLength={4000}
            placeholder={'Write to ' + otherLabel}
            value={text}
            onChange={e => setText(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); submit() } }}
          />
          <button type="submit" className="ms-send" disabled={sending || !text.trim()} aria-label="Send">
            <Send size={18} />
          </button>
        </form>
      )}

      {sharing && (
        <ShareContact
          conv={conv}
          userId={userId}
          otherLabel={otherLabel}
          onClose={() => setSharing(false)}
          onDone={async () => { await load(); onChanged() }}
        />
      )}

      {reporting && (
        <ReportConversation
          conv={conv}
          onClose={() => setReporting(false)}
          onDone={onChanged}
        />
      )}
    </>
  )
}

// "Share my contact info": a card that lists exactly what will be sent, each
// item tickable. Nothing is ticked for the person. The phone can be ticked
// only when it is verified. It goes to this one conversation and cannot be
// unsent, and the card says so before the button is pressed. The database
// reads the values itself (share_contact()); the browser sends two ticks.
function ShareContact({ conv, userId, otherLabel, onClose, onDone }) {
  const { profile, user } = useAuth()
  const [phoneRow, setPhoneRow] = useState(undefined)
  const [wantPhone, setWantPhone] = useState(false)
  const [wantEmail, setWantEmail] = useState(false)
  const [busy, setBusy] = useState(false)
  const email = user?.email || profile?.email || null

  useEffect(() => {
    myPhone(userId).then(({ phone }) => setPhoneRow(phone || null))
  }, [userId])

  const options = shareOptions({ phoneRow, email })
  const pick = shareSelection({ phoneRow, email, wantPhone, wantEmail })

  async function submit() {
    if (busy || !pick.canSend) return
    setBusy(true)
    const { messageId, error } = await shareContact(conv.id, { phone: pick.phone, email: pick.email })
    setBusy(false)
    if (error) {
      console.error('Share contact failed:', error)
      toast.error(messageError(error, 'Your contact info could not be shared. Please try again.'))
      return
    }
    notifyMessage(messageId)
    toast.success('Contact info shared')
    onClose()
    onDone()
  }

  return (
    <div className="ms-modal" onClick={onClose} role="presentation">
      <div className="ms-modal-box" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="ms-share-title">
        <div className="ms-modal-head">
          <h2 id="ms-share-title">Share my contact info</h2>
          <button type="button" className="ms-round" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </div>
        <p className="ms-sub">Choose what {otherLabel} gets. It is sent in this conversation only, about {conv.address}.</p>
        {phoneRow === undefined ? (
          <div className="ms-loading"><div className="spinner" /></div>
        ) : (
          <>
            <div className="ms-reasons">
              <label className={'ms-reason' + (wantPhone ? ' ms-reason-on' : '') + (options.phone ? '' : ' ms-reason-off')}>
                <input type="checkbox" checked={wantPhone && !!options.phone} disabled={!options.phone} onChange={e => setWantPhone(e.target.checked)} />
                <span>
                  Phone{options.phone ? ': ' + prettyPhone(options.phone) : ''}
                  {!options.phone && (
                    <span className="ms-reason-why">
                      {options.phoneReason === 'unverified' ? 'Your number is not verified yet. ' : 'You have not added a phone number. '}
                      <Link to="/profile#phone">{options.phoneReason === 'unverified' ? 'Verify it in your profile' : 'Add one in your profile'}</Link>
                    </span>
                  )}
                </span>
              </label>
              <label className={'ms-reason' + (wantEmail ? ' ms-reason-on' : '') + (options.email ? '' : ' ms-reason-off')}>
                <input type="checkbox" checked={wantEmail && !!options.email} disabled={!options.email} onChange={e => setWantEmail(e.target.checked)} />
                <span>Email{options.email ? ': ' + options.email : ''}</span>
              </label>
            </div>
            <div className="ms-note" aria-live="polite">
              {pick.canSend
                ? <>This will be sent to {otherLabel}:<br />{pick.lines.map(l => <span key={l}>{l}<br /></span>)}</>
                : 'Tick what you want to send.'}
              <strong>This cannot be unsent.</strong> {otherLabel} will see it in this conversation and in the email about it.
            </div>
            <button type="button" className="btn-primary" style={{ width: '100%' }} disabled={busy || !pick.canSend} onClick={submit}>
              {busy ? 'Sharing…' : 'Share with ' + otherLabel}
            </button>
          </>
        )}
      </div>
    </div>
  )
}

function ReportConversation({ conv, onClose, onDone }) {
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  const [alsoBlock, setAlsoBlock] = useState(!conv.blocked_by_me)
  const [busy, setBusy] = useState(false)

  async function submit() {
    if (!reason) { toast.error('Choose a reason'); return }
    setBusy(true)
    const { error } = await reportConversation(conv.id, reason, note.trim())
    if (error) {
      setBusy(false)
      toast.error(messageError(error, 'Your report could not be sent. Please try again.'))
      return
    }
    if (alsoBlock && !conv.blocked_by_me) {
      const blocked = await setBlocked(conv.id, true)
      if (blocked.error) console.error('Block after report failed:', blocked.error)
    }
    setBusy(false)
    toast.success('Report sent. Cuna will look at it.')
    onDone()
    onClose()
  }

  return (
    <div className="ms-modal" onClick={onClose} role="presentation">
      <div className="ms-modal-box" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="ms-report-title">
        <div className="ms-modal-head">
          <h2 id="ms-report-title">Report this conversation</h2>
          <button type="button" className="ms-round" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </div>
        <p className="ms-sub">Cuna sees who you reported, the listing and your reason. Cuna does not read the messages.</p>
        <div role="radiogroup" aria-label="Reason" className="ms-reasons">
          {REPORT_REASONS.map(r => (
            <label key={r.value} className={'ms-reason' + (reason === r.value ? ' ms-reason-on' : '')}>
              <input type="radio" name="ms-reason" value={r.value} checked={reason === r.value} onChange={() => setReason(r.value)} />
              {r.label}
            </label>
          ))}
        </div>
        <label className="label" htmlFor="ms-report-note">Anything to add (optional)</label>
        <textarea id="ms-report-note" rows={3} maxLength={1000} value={note} onChange={e => setNote(e.target.value)}
          style={{ marginTop: '8px', marginBottom: '12px', resize: 'vertical', width: '100%' }} />
        {!conv.blocked_by_me && (
          <label className="ms-check">
            <input type="checkbox" checked={alsoBlock} onChange={e => setAlsoBlock(e.target.checked)} />
            Also block this conversation
          </label>
        )}
        <button type="button" className="btn-primary w-full" onClick={submit} disabled={busy}>
          {busy ? 'Sending…' : 'Send report'}
        </button>
      </div>
    </div>
  )
}
