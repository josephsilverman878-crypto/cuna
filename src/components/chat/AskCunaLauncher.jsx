import { useEffect, useState } from 'react'
import { X, PenSquare, ArrowUp } from 'lucide-react'
import { useChat } from '../../context/ChatContext'
import ChatView from './ChatView'
import { useShell } from '../shell/ShellContext'

// The floating "Ask Cuna" button, on every page that is not itself a chat
// screen. It opens the same conversation in a side panel (a full-screen
// sheet on a phone). On a listing page the panel starts with that listing
// as its context.
//
// Where it may show, and how high it sits, comes from the app shell
// (src/components/shell/AppShell.jsx, rules in shellMode() in src/lib/nav.js):
// not on the quiet pages, not where the phone tab bar already has an Ask
// Cuna tab, and always above the tab bar and a page's own bottom bar
// (--shell-bottom-h and --page-bar-h, read by .ck-fab in src/styles/chat.css).

export default function AskCunaLauncher() {
  const chat = useChat()
  const shell = useShell()
  // Back from signing in with the panel open: open it again.
  useEffect(() => {
    try {
      if (sessionStorage.getItem('cuna_chat_panel') === '1') { sessionStorage.removeItem('cuna_chat_panel'); chat?.openPanel() }
    } catch { /* private mode */ }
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
      <button type="button" className="ck-fab" onClick={chat.openPanel} aria-label="Ask Cuna">
        <span className="ck-mark" aria-hidden="true">c</span> Ask Cuna
      </button>
    )
  }
  return (
    <aside className="ck-panel-wrap" role="dialog" aria-label="Ask Cuna">
      <div className="ck-panel-head">
        <div className="ck-panel-title"><span className="ck-mark" aria-hidden="true">c</span> Ask Cuna</div>
        <div>
          <button type="button" className="ck-icon-btn" onClick={chat.newChat} aria-label="New chat" title="New chat"><PenSquare size={17} /></button>
          <button type="button" className="ck-icon-btn" onClick={chat.closePanel} aria-label="Close Ask Cuna" title="Close"><X size={19} /></button>
        </div>
      </div>
      <ChatView variant="panel" focusOnMount />
    </aside>
  )
}

// A small "Ask Cuna" box inside a page (the listing page, the poster
// dashboard). Typing in it opens the panel and sends the question there.
export function AskCunaEntry({ title, text, placeholder, suggestions = [], listingId }) {
  const chat = useChat()
  const [q, setQ] = useState('')
  if (!chat?.enabled) return null
  const ask = (value) => {
    const v = String(value || '').trim()
    chat.openPanel()
    if (v) chat.send(v, { listingId })
    setQ('')
  }
  return (
    <section className="card ck-entry" aria-label={title}>
      <h2><span className="ck-mark" aria-hidden="true">c</span> {title}</h2>
      {text && <p>{text}</p>}
      <form className="ck-input" onSubmit={e => { e.preventDefault(); ask(q) }}>
        <textarea rows={1} value={q} maxLength={1000} onChange={e => setQ(e.target.value)} placeholder={placeholder} aria-label={placeholder}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask(q) } }} />
        <button type="submit" className="ck-send" aria-label="Ask Cuna" disabled={chat.busy}><ArrowUp size={18} /></button>
      </form>
      {suggestions.length > 0 && (
        <div className="ck-starters ck-starters-left">
          {suggestions.map(s => <button key={s} type="button" className="ck-starter" disabled={chat.busy} onClick={() => ask(s)}>{s}</button>)}
        </div>
      )}
    </section>
  )
}
