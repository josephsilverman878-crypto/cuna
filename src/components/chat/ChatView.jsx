import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { ArrowUp, Square, RotateCcw, X, MapPin } from 'lucide-react'
import { useChat } from '../../context/ChatContext'
import { CHAT_LABEL, CHAT_DISCLAIMER, MAX_INPUT, STARTERS, POSTER_NOTES_STARTER } from '../../lib/chat'
import UsageRing, { useUsage } from './UsageRing'
import ChatCard, { CopyButton, Sources } from './ChatCards'

// Ask Cuna: the conversation itself. Used full-page (home, feed, the guide
// page) and inside the floating side panel; both show the same chat.

// A small, safe renderer for the assistant's text: paragraphs, "-" and
// numbered lists, **bold**, and https links. Everything else is plain text;
// nothing is ever inserted as HTML.
function inline(text, key) {
  const parts = []
  const re = /\*\*([^*]+)\*\*|\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g
  let last = 0, m, i = 0
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index))
    if (m[1]) parts.push(<strong key={key + 'b' + i++}>{m[1]}</strong>)
    else parts.push(<a key={key + 'a' + i++} href={m[3]} target="_blank" rel="noopener noreferrer nofollow">{m[2]}</a>)
    last = re.lastIndex
  }
  if (last < text.length) parts.push(text.slice(last))
  return parts
}

function Markdown({ text }) {
  const blocks = []
  let list = null
  const flush = () => { if (list) { blocks.push(list); list = null } }
  for (const raw of String(text || '').split('\n')) {
    const line = raw.replace(/^#{1,6}\s+/, '')
    const bullet = line.match(/^\s*[-*•]\s+(.*)$/)
    const numbered = line.match(/^\s*\d+[.)]\s+(.*)$/)
    if (bullet || numbered) {
      const type = bullet ? 'ul' : 'ol'
      if (!list || list.type !== type) { flush(); list = { type, items: [] } }
      list.items.push((bullet || numbered)[1])
    } else if (!line.trim()) flush()
    else { flush(); blocks.push({ type: 'p', text: line }) }
  }
  flush()
  return blocks.map((b, i) => {
    if (b.type === 'p') return <p key={i}>{inline(b.text, 'p' + i)}</p>
    const Tag = b.type
    return <Tag key={i}>{b.items.map((it, j) => <li key={j}>{inline(it, i + 'l' + j)}</li>)}</Tag>
  })
}

function Mark() {
  return <div className="ck-mark" aria-hidden="true">c</div>
}

function Answer({ m, last, busy, onRetry, onCard }) {
  const hasText = m.content.trim().length > 0
  if (m.error) {
    return (
      <div className="ck-msg ck-assistant">
        <Mark />
        <div className="ck-body">
          <div className={'ck-notice' + (m.notice === 'limit' ? ' ck-notice-limit' : '')} role="status">{m.content}</div>
          {m.notice !== 'limit' && last && <div className="ck-tools"><button type="button" className="ck-icon-btn" onClick={onRetry} aria-label="Try again" title="Try again"><RotateCcw size={15} /></button></div>}
        </div>
      </div>
    )
  }
  return (
    <div className="ck-msg ck-assistant">
      <Mark />
      <div className="ck-body">
        {hasText && <div className="ck-text"><Markdown text={m.content} />{m.streaming && <span className="ck-caret" aria-hidden="true" />}</div>}
        {m.cards.map((card, i) => <div key={i} className="ck-card-slot"><ChatCard card={card} onChange={(patch) => onCard(m.id, i, patch)} /></div>)}
        {!m.streaming && <Sources items={m.sources} />}
        {m.stopped && <div className="ck-fine">Stopped.</div>}
        {!m.streaming && !m.local && hasText && (
          <div className="ck-tools">
            <CopyButton text={m.content} label="Copy the answer" />
            {last && !busy && <button type="button" className="ck-icon-btn" onClick={onRetry} aria-label="Ask again" title="Ask again"><RotateCcw size={15} /></button>}
          </div>
        )}
      </div>
    </div>
  )
}

export default function ChatView({ variant = 'page', starters, greeting, sub, focusOnMount = false }) {
  const chat = useChat()
  const navigate = useNavigate()
  const location = useLocation()
  const { messages, busy, statusLine, draft, setDraft, send, stop, retry, markCard, listing, role, signedIn, loadingChat, saving } = chat
  const [useListing, setUseListing] = useState(true)
  const scroller = useRef(null)
  const input = useRef(null)
  const pinned = useRef(true)

  const usage = useUsage()
  const usedUp = Boolean(usage?.usedUp)

  const context = listing && useListing ? listing : null
  useEffect(() => { setUseListing(true) }, [listing?.id])

  // Stay at the bottom while an answer streams, unless the person scrolled up.
  useLayoutEffect(() => {
    const el = scroller.current
    if (el && pinned.current) el.scrollTop = el.scrollHeight
  }, [messages, statusLine])
  function onScroll() {
    const el = scroller.current
    pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
  }

  useLayoutEffect(() => {
    const el = input.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = Math.min(el.scrollHeight, 168) + 'px'
  }, [draft])
  useEffect(() => { if (focusOnMount) input.current?.focus() }, [focusOnMount])

  function submit(e) {
    e?.preventDefault()
    if (busy || usedUp) return
    const text = draft.trim()
    if (!text) return
    pinned.current = true
    send(text, { listingId: context?.id })
  }
  function pick(text) {
    if (text.endsWith('\n')) { setDraft(text); input.current?.focus(); return }
    if (usedUp) { setDraft(text); return }
    pinned.current = true
    send(text, { listingId: context?.id })
  }

  const list = starters || (context ? STARTERS.listing : role === 'poster' ? [POSTER_NOTES_STARTER, ...STARTERS.poster] : STARTERS.home)
  const hello = greeting || (context ? 'Ask about this home' : role === 'poster' ? 'What are we posting today?' : 'Where would you like to live?')
  const helloSub = sub || (context
    ? `${context.address}. Ask about the price, fees, pets, the subway, or request a tour.`
    : role === 'poster'
      ? 'Paste your notes and Cuna fills the listing form, drafts a description, checks a listing, or answers a posting question.'
      : 'Tell Cuna what you are looking for. It suggests neighborhoods, finds homes on Cuna, and looks on the web when Cuna has no match.')
  const empty = messages.length === 0 && !loadingChat
  const lastId = messages[messages.length - 1]?.id
  const waiting = busy && messages[messages.length - 1]?.streaming && !messages[messages.length - 1].content

  const composer = (
    <form className="ck-composer" onSubmit={submit}>
      {context && (
        <div className="ck-context">
          <MapPin size={13} aria-hidden="true" /><span className="ck-clip">About {context.address}</span>
          <button type="button" onClick={() => setUseListing(false)} aria-label="Stop asking about this listing"><X size={13} /></button>
        </div>
      )}
      <div className="ck-input">
        <textarea
          ref={input} rows={1} value={draft} maxLength={MAX_INPUT}
          onChange={e => setDraft(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit() } }}
          placeholder={context ? 'Ask about this home' : role === 'poster' ? 'Ask, or paste your notes' : 'What are you looking for?'}
          aria-label="Message Cuna"
        />
        {busy ? (
          <button type="button" className="ck-send ck-stop" onClick={stop} aria-label="Stop the answer" title="Stop"><Square size={14} fill="currentColor" /></button>
        ) : (
          <button type="submit" className="ck-send" disabled={!draft.trim() || usedUp} aria-label="Send" title={usedUp ? "Today's AI is used up" : 'Send'}><ArrowUp size={18} /></button>
        )}
      </div>
      <div className="ck-under">
        <p className="ck-legal"><strong>{CHAT_DISCLAIMER}</strong></p>
        <UsageRing usage={usage} />
      </div>
      <p className="ck-legal ck-legal-wide">{CHAT_LABEL}</p>
    </form>
  )

  if (empty) {
    return (
      <div className={`ck-view ck-${variant} ck-empty`}>
        <div className="ck-empty-inner">
          <div className="ck-eyebrow">Ask Cuna</div>
          <h1 className="ck-hello">{hello}</h1>
          <p className="ck-hello-sub">{helloSub}</p>
          {composer}
          <div className="ck-starters" aria-label="Things to ask">
            {list.map(s => (
              <button key={s} type="button" className="ck-starter" onClick={() => pick(s)}>{s.replace(/:\n$/, '…')}</button>
            ))}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className={`ck-view ck-${variant}`}>
      <div className="ck-scroll" ref={scroller} onScroll={onScroll}>
        <div className="ck-thread" aria-live="polite">
          {loadingChat && <div className="center" style={{ padding: '40px 0' }}><div className="spinner" /></div>}
          {messages.map(m => m.role === 'user' ? (
            <div key={m.id} className="ck-msg ck-user"><div className="ck-bubble">{m.content}</div></div>
          ) : (
            <Answer key={m.id} m={m} last={m.id === lastId} busy={busy} onRetry={() => retry({ listingId: context?.id })} onCard={markCard} />
          ))}
          {waiting && (
            <div className="ck-status" role="status"><span className="ck-dots" aria-hidden="true"><i /><i /><i /></span>{statusLine || 'Cuna running command'}</div>
          )}
          {busy && !waiting && statusLine && <div className="ck-status" role="status"><span className="ck-dots" aria-hidden="true"><i /><i /><i /></span>{statusLine}</div>}
          {!signedIn && !busy && messages.length >= 2 && (
            <div className="ck-save-hint">
              This chat is kept in this browser tab only.{' '}
              <button type="button" onClick={() => navigate('/login?next=' + encodeURIComponent(location.pathname + location.search))}>Sign in to save this chat</button>
            </div>
          )}
          {signedIn && saving === 'off' && messages.length >= 2 && !busy && <div className="ck-save-hint">Saved chats are not switched on yet, so this chat is not kept.</div>}
        </div>
      </div>
      <div className="ck-dock">{composer}</div>
    </div>
  )
}
