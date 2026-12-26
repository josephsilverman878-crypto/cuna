import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowUp, Square, RotateCcw, X, MapPin } from 'lucide-react'
import { useChat } from '../../context/ChatContext'
import { CHAT_SMALL_PRINT, CHAT_FULL_PRINT, CHAT_WAITING, CHAT_RESTING, MAX_INPUT, STARTERS, POSTER_NOTES_STARTER } from '../../lib/chat'
import { ROUTES } from '../../lib/nav'
import { prefsLine } from '../../lib/searchPrefs'
import { Button, IconButton, Sheet } from '../ui'
import UsageRing, { useUsage } from './UsageRing'
import ChatCard, { CopyButton, Sources, useSignIn } from './ChatCards'
import ExamplePrompts from './ExamplePrompts'

// Ask Cuna: the conversation itself. Used full-page (home, feed, the guide
// page) and inside the floating side panel; both show the same chat.
//
// The person's words sit in a tinted bubble on the right; Cuna answers in
// plain text on the left, beside its mark. Styles: src/styles/chat.css.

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

function Dots() {
  return <span className="ck-dots" aria-hidden="true"><i /><i /><i /></span>
}

// What to do when today's questions are used up or Ask Cuna is paused.
// A visitor is offered a free account (a larger daily allowance). Everyone
// but a poster is pointed to Browse, which needs no account: search and
// filters still work there.
function NextSteps({ onSignIn, paused }) {
  const { signedIn, role, closePanel } = useChat()
  if (signedIn && role === 'poster') return null
  return (
    <div className="ck-actions">
      {!signedIn && !paused && <Button size="sm" onClick={onSignIn}>Sign up</Button>}
      <Link className="btn-text btn-sm" to={ROUTES.browse} onClick={closePanel}>Browse Cunas</Link>
    </div>
  )
}

function Answer({ m, last, busy, status, onRetry, onCard }) {
  const hasText = m.content.trim().length > 0
  if (m.error) {
    const limit = m.notice === 'limit'
    return (
      <div className="ck-msg ck-assistant">
        <Mark />
        <div className="ck-body">
          <div className={'ck-notice' + (limit ? ' ck-notice-limit' : '')} role="status">
            <p>{m.content}</p>
            {!limit && last && (
              <div className="ck-actions"><Button variant="secondary" size="sm" icon={RotateCcw} onClick={onRetry}>Try again</Button></div>
            )}
          </div>
        </div>
      </div>
    )
  }
  return (
    <div className="ck-msg ck-assistant">
      <Mark />
      <div className="ck-body">
        <span className="sr-only">Cuna: </span>
        {hasText && <div className="ck-text"><Markdown text={m.content} />{m.streaming && <span className="ck-caret" aria-hidden="true" />}</div>}
        {m.cards.map((card, i) => <div key={i} className="ck-card-slot"><ChatCard card={card} onChange={(patch) => onCard(m.id, i, patch)} /></div>)}
        {status && <div className="ck-status" role="status"><Dots />{status}</div>}
        {!m.streaming && <Sources items={m.sources} />}
        {m.stopped && <div className="ck-fine ck-after">Stopped. Ask again whenever you like.</div>}
        {m.cutOff && <div className="ck-fine ck-after">Cuna could not finish this answer. Ask again whenever you like.</div>}
        {!m.streaming && !m.local && hasText && (
          <div className="ck-tools">
            <CopyButton text={m.content} label="Copy the answer" />
            {last && !busy && <IconButton size="sm" label="Ask again" icon={RotateCcw} onClick={onRetry} />}
          </div>
        )}
      </div>
    </div>
  )
}

// A saved chat is opening: the shape of a conversation, not a bare spinner.
function ThreadSkeleton() {
  return (
    <div className="ck-sk" role="status">
      <span className="sr-only">Opening your chat</span>
      <div className="skeleton ck-sk-bubble" />
      <div className="ck-sk-lines"><i className="skeleton" /><i className="skeleton" /><i className="skeleton" /></div>
      <div className="skeleton ck-sk-bubble ck-sk-short" />
      <div className="ck-sk-lines"><i className="skeleton" /><i className="skeleton" /></div>
    </div>
  )
}

export default function ChatView({ variant = 'page', starters, greeting, sub, focusOnMount = false }) {
  const chat = useChat()
  const signIn = useSignIn()
  const navigate = useNavigate()
  const { messages, busy, statusLine, draft, setDraft, send, stop, retry, markCard, listing, role, signedIn, loadingChat, saving, returned } = chat
  const [useListing, setUseListing] = useState(true)
  const [about, setAbout] = useState(false)
  const scroller = useRef(null)
  const input = useRef(null)
  const pinned = useRef(true)
  const seenLocal = useRef(null)
  const inputId = useId()

  const usage = useUsage()
  const usedUp = Boolean(usage?.usedUp)

  const context = listing && useListing ? listing : null
  useEffect(() => { setUseListing(true) }, [listing?.id])

  // The saved search: the server is asked whether it uses one, and which
  // (ChatContext loadPrefs). Only a signed-in renter has one.
  const { loadPrefs } = chat
  useEffect(() => { if (signedIn && role === 'renter') loadPrefs() }, [signedIn, role, loadPrefs])

  // Stay at the bottom while an answer streams, unless the person scrolled up.
  // A card the person just asked for (Save, Request a tour) is always shown.
  useLayoutEffect(() => {
    const el = scroller.current
    const newest = messages[messages.length - 1]
    if (newest?.local && newest.id !== seenLocal.current) { seenLocal.current = newest.id; pinned.current = true }
    if (el && pinned.current) el.scrollTop = el.scrollHeight
  }, [messages, statusLine])
  // Back from creating an account: the confirmation card the person tapped
  // is still in the chat, and its button works now. Bring the newest one
  // that still waits into view, once.
  const jumped = useRef(false)
  useEffect(() => {
    if (!returned || !signedIn || jumped.current) return
    const waiting = scroller.current?.querySelectorAll('[data-ck-pending]')
    const card = waiting?.[waiting.length - 1]
    if (!card) return
    jumped.current = true
    pinned.current = false
    card.scrollIntoView({ block: 'center' })
  }, [returned, signedIn, messages])
  function onScroll() {
    const el = scroller.current
    pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
  }

  // The box grows with what is typed, up to a few lines, then scrolls.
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
  const hello = greeting || (context ? 'Ask about this Cuna' : role === 'poster' ? 'What are we posting today?' : 'Where would you like to live?')
  const helloSub = sub || (context
    ? `${context.address}. Ask about price, fees, pets or the subway.`
    : role === 'poster'
      ? 'Paste notes, draft a description, check a Cuna or ask a posting question.'
      : 'Say it in your own words.')
  const empty = messages.length === 0 && !loadingChat
  // A card the person closed leaves nothing behind.
  const shown = messages.filter(m => !(m.local && m.cards.length > 0 && m.cards.every(c => c.dismissed)))
  const newest = messages[messages.length - 1]
  const lastId = newest?.id
  const working = busy && newest?.role === 'assistant' && newest.streaming
  const status = working ? (statusLine || (!newest.content && newest.cards.length === 0 ? CHAT_WAITING : '')) : ''
  const Hello = variant === 'panel' ? 'h2' : 'h1'
  // "Sign up to save this search." is on screen under the newest answer:
  // the chat's own sign-up hint steps aside, so two never stack.
  const newestHasPrefs = Boolean(newest?.cards?.some(c => c?.type === 'prefs' && !c.dismissed && !c.done))

  // One line at the top: what Ask Cuna is using, as the SERVER said it
  // (never from a browser switch). Not for a visitor, a poster, a chat about
  // one Cuna, or someone with no saved search. "Start fresh" only leaves the
  // saved search out of this chat; nothing in the account changes.
  const show = chat.profileOn && role === 'renter' && !context && chat.prefs
  const usingLine = show ? prefsLine(chat.prefs) : ''
  const mode = chat.profileMode === 'fresh' || chat.profileMode === 'search' ? chat.profileMode : 'saved'
  const editSearch = () => { chat.closePanel(); navigate('/feed?filters=1') }
  const prefsStrip = show && usingLine ? (
    <div className={'ck-prefs' + (empty ? '' : ' ck-prefs-top')} role="status">
      <span>
        {mode === 'saved' ? usingLine
          : mode === 'fresh' ? 'Starting fresh. Your saved search is not used in this chat.'
            : 'Asking about the search you opened. Your saved search is not used in this chat.'}
      </span>
      {mode === 'saved' && <Button variant="text" size="sm" key="edit" onClick={editSearch}>Edit</Button>}
      {/* One button under one key in one place: React keeps the same element
          when its words change, so the keyboard stays on it. */}
      {mode === 'saved'
        ? <Button variant="text" size="sm" key="mode" onClick={() => chat.setProfileMode('fresh')}>Start fresh</Button>
        : <Button variant="text" size="sm" key="mode" onClick={() => chat.setProfileMode('saved')}>Use my saved search</Button>}
    </div>
  ) : null

  const composer = (
    <form className="ck-composer" onSubmit={submit}>
      {usedUp && (
        <div className="ck-notice ck-notice-limit ck-rest" role="status">
          <p>{CHAT_RESTING} {role === 'poster' ? 'Everything else on Cuna still works.' : signedIn ? 'You can still browse, save Cunas and request tours.' : 'You can still browse Cunas and neighborhoods.'}</p>
          <NextSteps onSignIn={signIn} paused={Boolean(usage?.paused)} />
        </div>
      )}
      {context && (
        <div className="ck-context">
          <MapPin size={14} aria-hidden="true" /><span className="ck-clip">About {context.address}</span>
          <button type="button" className="ck-context-x" onClick={() => setUseListing(false)} aria-label="Stop asking about this Cuna" title="Stop asking about this Cuna"><X size={14} aria-hidden="true" /></button>
        </div>
      )}
      <div className="ck-input">
        <label className="sr-only" htmlFor={inputId}>Message Cuna</label>
        <textarea
          id={inputId} ref={input} rows={1} value={draft} maxLength={MAX_INPUT}
          onChange={e => setDraft(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit() } }}
          placeholder={context ? 'Ask about this Cuna' : role === 'poster' ? 'Ask, or paste your notes' : 'What are you looking for?'}
          aria-describedby={inputId + '-print'}
        />
        {busy ? (
          <IconButton label="Stop the answer" className="ck-send ck-stop" onClick={stop}><Square size={14} fill="currentColor" aria-hidden="true" /></IconButton>
        ) : (
          <IconButton type="submit" label={usedUp ? 'Send (resting until midnight)' : 'Send'} icon={ArrowUp} className="ck-send" disabled={!draft.trim() || usedUp} />
        )}
      </div>
      <div className="ck-under">
        <p className="ck-legal" id={inputId + '-print'}>{CHAT_SMALL_PRINT}</p>
        <Button variant="text" size="sm" className="ck-legal-more" aria-haspopup="dialog" aria-label="More about Cuna's answers" onClick={() => setAbout(true)}>More</Button>
        <UsageRing usage={usage} />
      </div>
    </form>
  )

  // The full wording behind the one line of small print.
  const aboutSheet = (
    <Sheet
      open={about} onClose={() => setAbout(false)} title="About Cuna's answers" size="sm"
      footer={<Button onClick={() => setAbout(false)}>Got it</Button>}
    >
      <div className="ck-about">
        {CHAT_FULL_PRINT.map(line => <p key={line}>{line}</p>)}
        <p>Nothing is saved, sent or booked until you confirm it.</p>
      </div>
    </Sheet>
  )

  if (empty) {
    return (
      <div className={`ck-view ck-${variant} ck-empty`}>
        <div className="ck-empty-inner">
          <Hello className="ck-hello">{hello}</Hello>
          <p className="ck-hello-sub">{helloSub}</p>
          {prefsStrip}
          {composer}
          {/* A chat about one home, and a page with its own starters
              (/new-to-ny), keep the short list of starter cards. The general
              chat shows the grouped example prompts, with the "What can Cuna
              do?" link under them. */}
          {starters || context ? (
            <>
              <h2 className="ck-prompts-label" id={inputId + '-try'}>Try asking</h2>
              <ul className="ck-prompts" aria-labelledby={inputId + '-try'}>
                {list.map(s => (
                  <li key={s}>
                    <button type="button" className="ck-prompt" onClick={() => pick(s)}>{s.replace(/:\n$/, '…')}</button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <ExamplePrompts onPick={pick} role={role} disabled={busy} onNavigate={chat.closePanel} />
          )}
        </div>
        {aboutSheet}
      </div>
    )
  }

  return (
    <div className={`ck-view ck-${variant}`}>
      {prefsStrip}
      <div className="ck-scroll" ref={scroller} onScroll={onScroll}>
        <div className="ck-thread" aria-live="polite" aria-busy={busy ? 'true' : undefined}>
          {loadingChat ? <ThreadSkeleton /> : shown.map(m => m.role === 'user' ? (
            <div key={m.id} className="ck-msg ck-user"><div className="ck-bubble"><span className="sr-only">You: </span>{m.content}</div></div>
          ) : (
            <Answer
              key={m.id} m={m} last={m.id === lastId} busy={busy} status={m.id === lastId ? status : ''}
              onRetry={() => retry({ listingId: context?.id })} onCard={markCard}
            />
          ))}
          {!loadingChat && !signedIn && !busy && messages.length >= 2 && !newestHasPrefs && (
            <div className="ck-save-hint">
              <span>This chat is not saved.</span>
              <Button variant="text" size="sm" onClick={signIn}>Sign up to save it</Button>
            </div>
          )}
          {!loadingChat && signedIn && saving === 'off' && messages.length >= 2 && !busy && <div className="ck-save-hint"><span>Saved chats are off. This chat is not kept.</span></div>}
        </div>
      </div>
      <div className="ck-dock">{composer}</div>
      {aboutSheet}
    </div>
  )
}
