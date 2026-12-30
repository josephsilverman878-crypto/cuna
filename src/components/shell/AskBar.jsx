import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowUp, MessageCircle } from 'lucide-react'
import { useChat } from '../../context/ChatContext'
import { ROUTES } from '../../lib/nav'
import IconButton from '../ui/IconButton'
import { useMediaQuery } from './ShellContext'

// The header's Ask Cuna bar: one form, one field with a name a screen reader
// says, and a send button. It is NOT a second chat. Return does what every
// other way into Ask Cuna does (the front page's box, AskCunaEntry): the
// words go into the one shared conversation with chat.send()
// (src/context/ChatContext.jsx), then Ask Cuna (/ask) opens. While Cuna is
// in the middle of an answer the words wait in Ask Cuna's own message box
// (chat.setDraft), so a question is never dropped. It reads and writes
// nothing itself.
//
// On a listing page (chat.listing is set while one is open) the page stays:
// the question opens the Ask Cuna panel beside it and goes with that
// listing's id, as the page's own "Ask Cuna" box does (AskCunaEntry), so
// "is this one pet friendly?" is about the home on screen.
//
// Drawn by the two headers (TopBar.jsx in the bar, PublicHeader.jsx as its
// own row on a phone: `row`), and only where headerBar() in src/lib/nav.js
// says 'ask'. With the chat off there is no /ask, and the headers draw the
// quick search instead.
export const ASK_BAR_COPY = {
  label: 'Ask Cuna a question',
  // The long example needs a long bar; anywhere tighter gets the short one,
  // so the words are never cut off mid-sentence.
  placeholder: 'Ask Cuna: 2 beds near a park under $4,000',
  placeholderShort: 'Ask Cuna anything',
  send: 'Ask Cuna',
}
const COPY = ASK_BAR_COPY

export default function AskBar({ row = false }) {
  const chat = useChat()
  const navigate = useNavigate()
  const roomy = useMediaQuery('(min-width: 1200px)')
  const [text, setText] = useState('')
  if (!chat?.enabled) return null

  function onSubmit(e) {
    e.preventDefault()
    const words = text.trim()
    const listingId = chat.listing?.id
    const open = () => { if (listingId) chat.openPanel(); else navigate(ROUTES.ask) }
    // Nothing typed: Ask Cuna opens, empty.
    if (!words) { open(); return }
    if (chat.busy) chat.setDraft(words)
    else chat.send(words, listingId ? { listingId } : undefined)
    setText('')
    open()
  }

  return (
    <form role="search" className="tb-ask" onSubmit={onSubmit}>
      <MessageCircle className="tb-ask-mark" size={18} aria-hidden="true" />
      <input
        type="text" className="tb-ask-input" autoComplete="off" enterKeyHint="send" maxLength={500}
        aria-label={COPY.label} placeholder={roomy && !row ? COPY.placeholder : COPY.placeholderShort}
        value={text} onChange={(e) => setText(e.target.value)}
      />
      <IconButton primary size="sm" type="submit" className="tb-ask-send" label={COPY.send} icon={ArrowUp} />
    </form>
  )
}
