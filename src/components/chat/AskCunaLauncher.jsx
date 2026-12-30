import { Suspense, useEffect, useId, useState } from 'react'
import { X, PenSquare, ArrowUp } from 'lucide-react'
import { useChat } from '../../context/ChatContext'
import { ChatView, groups } from '../../routes'
import ChunkBoundary from '../ChunkBoundary'
import { useShell } from '../shell/ShellContext'
import { Button, Chip, IconButton, RowListSkeleton } from '../ui'

// The floating "Ask Cuna" button, on every page that is not itself a chat
// screen. It opens the same conversation in a side panel (a full-screen
// sheet on a phone). On a listing page the panel starts with that listing
// as its context.
//
// Where it may show, and how high it sits, comes from the app shell
// (src/components/shell/AppShell.jsx, rules in shellMode() in src/lib/nav.js):
// not on the quiet pages, not where the phone tab bar already has an Ask
// Cuna tab, not on a desktop where the top bar has its Ask Cuna bar, and
// always above the tab bar and a page's own bottom bar
// (--shell-bottom-h and --page-bar-h, read by .ck-fab in src/styles/chat.css).
//
// The button and the panel's frame are in the first download, so the button
// is there at once. The conversation inside the panel (ChatView and the
// cards it draws) is downloaded when the chat is first opened; pointing at
// or focusing the button starts that download early, so a tap rarely waits.
// While it arrives the panel shows row skeletons, and a short message with
// a button if it cannot be fetched (ChunkBoundary).

const warmChat = () => { groups.chat().catch(() => {}) }

export default function AskCunaLauncher() {
  const chat = useChat()
  const shell = useShell()
  // Back from signing in with the panel open: open it again. The tab's own
  // flag covers a sign-in in this tab; ChatContext opens it in the new tab a
  // confirmation link opens, when it takes the carried chat.
  useEffect(() => {
    let reopen = false
    try {
      if (sessionStorage.getItem('cuna_chat_panel') === '1') { sessionStorage.removeItem('cuna_chat_panel'); reopen = true }
    } catch { /* private mode */ }
    if (reopen) chat?.openPanel()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!chat?.panelOpen) return
    const onKey = (e) => { if (e.key === 'Escape') chat.closePanel() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [chat?.panelOpen]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!chat?.enabled || chat.inline || shell.quiet) return null

  if (!chat.panelOpen) {
    // The panel can still be opened from a page (the "Ask Cuna" boxes) where the button is not shown.
    if (!shell.fab) return null
    return (
      <Button variant="secondary" className="ck-fab" onClick={chat.openPanel} onPointerEnter={warmChat} onFocus={warmChat} aria-haspopup="dialog">
        <span className="ck-mark" aria-hidden="true">c</span> Ask Cuna
      </Button>
    )
  }
  return (
    <aside className="ck-panel-wrap" role="dialog" aria-label="Ask Cuna">
      <div className="ck-panel-head">
        <div className="ck-panel-title"><span className="ck-mark" aria-hidden="true">c</span> Ask Cuna</div>
        <div className="ck-panel-tools">
          <IconButton label="New chat" icon={PenSquare} onClick={chat.newChat} />
          <IconButton label="Close Ask Cuna" icon={X} onClick={chat.closePanel} />
        </div>
      </div>
      <ChunkBoundary compact className="ck-panel-wait">
        <Suspense fallback={<div className="ck-panel-wait"><RowListSkeleton count={3} avatar={false} /></div>}>
          <ChatView variant="panel" focusOnMount />
        </Suspense>
      </ChunkBoundary>
    </aside>
  )
}

// A small "Ask Cuna" box inside a page (the listing page, the poster
// dashboard). Typing in it opens the panel and sends the question there.
// `plain` draws it as a section of the page (no white box, no round mark,
// a serif heading) for the listing page; the styles are .ck-entry.is-plain.
export function AskCunaEntry({ title, text, placeholder, suggestions = [], listingId, plain = false }) {
  const chat = useChat()
  const [q, setQ] = useState('')
  const inputId = useId()
  if (!chat?.enabled) return null
  const ask = (value) => {
    const v = String(value || '').trim()
    chat.openPanel()
    // Cuna is still answering: the question waits in the panel's message box.
    if (v && chat.busy) chat.setDraft(v)
    else if (v) chat.send(v, { listingId })
    setQ('')
  }
  return (
    <section className={'card ck-entry' + (plain ? ' is-plain' : '')} aria-label={title}>
      <h2>{!plain && <><span className="ck-mark" aria-hidden="true">c</span>{' '}</>}{title}</h2>
      {text && <p>{text}</p>}
      <form className="ck-input" onSubmit={e => { e.preventDefault(); ask(q) }}>
        <label className="sr-only" htmlFor={inputId}>{placeholder || title}</label>
        <textarea
          id={inputId} rows={1} value={q} maxLength={1000} onChange={e => setQ(e.target.value)} placeholder={placeholder}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); ask(q) } }}
        />
        <IconButton type="submit" label="Ask Cuna" icon={ArrowUp} className="ck-send" disabled={chat.busy} />
      </form>
      {suggestions.length > 0 && (
        <div className="ck-suggest" role="group" aria-label="Things to ask">
          {suggestions.map(s => <Chip key={s} disabled={chat.busy} onClick={() => ask(s)}>{s}</Chip>)}
        </div>
      )}
    </section>
  )
}
