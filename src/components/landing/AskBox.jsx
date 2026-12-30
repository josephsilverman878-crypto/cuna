import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowUp } from 'lucide-react'
import { useChat } from '../../context/ChatContext'
import { WEB_SEARCH_ENABLED } from '../../lib/ai'
import { LANDING, askBoxLine } from '../../lib/landingContent'
import { ROUTES } from '../../lib/nav'
import { staticAsk, forgetStaticAsk } from '../../lib/staticPage'
import { IconButton } from '../ui'

// The Ask Cuna box under the front page's search bar: one sentence, one
// field and a send button. It is NOT a second chat. What is typed goes into
// the one shared conversation with chat.send() (src/context/ChatContext.jsx)
// and Ask Cuna (/ask) opens. It starts a chat the way AskCunaEntry does.
//
// Drawn only while the chat is switched on (chat.enabled: the browser flags
// read in src/lib/ai.js); with it off this is nothing at all. The sentence
// says "and the wider web" only while the chat's web search is on for the
// browser (WEB_SEARCH_ENABLED); see askBoxLine() in landingContent.js.
// The pre-rendered page draws the same box (scripts/prerender-static.mjs).
// Words typed into that static field before the app loaded are carried into
// this one, with the cursor (src/lib/staticPage.js), so nothing typed is lost
// when the app takes the page over. They are forgotten at the first key or
// send, not when the box first appears: the front page is drawn twice while
// the sign-in check runs, and the second box must get them too. It reads and
// writes nothing itself.
//
// Sending with nothing typed opens Ask Cuna, empty. That is on purpose: the
// arrow is named "Ask Cuna", and it never starts a chat with no words.
export default function AskBox() {
  const chat = useChat()
  const navigate = useNavigate()
  const [carried] = useState(staticAsk)
  const [text, setText] = useState(carried?.text || '')
  if (!chat?.enabled) return null

  function onSubmit(e) {
    e.preventDefault()
    forgetStaticAsk()
    const words = text.trim()
    // Nothing typed: Ask Cuna opens, empty.
    if (!words) { navigate(ROUTES.ask); return }
    // Cuna is in the middle of an answer: the question waits in Ask Cuna's
    // own message box (as AskCunaEntry does), so it is never dropped.
    if (chat.busy) chat.setDraft(words)
    else chat.send(words)
    setText('')
    navigate(ROUTES.ask)
  }

  return (
    <div className="lp-ask">
      <p id="lp-ask-line" className="lp-line lp-ask-line">{askBoxLine(WEB_SEARCH_ENABLED)}</p>
      <form className="lp-ask-form" action={ROUTES.ask} method="get" aria-label={LANDING.askLabel} onSubmit={onSubmit}>
        <input
          type="text" className="lp-ask-input" autoComplete="off" enterKeyHint="send" maxLength={500}
          aria-label={LANDING.askLabel} aria-describedby="lp-ask-line" placeholder={LANDING.askPlaceholder}
          value={text} onChange={(e) => { forgetStaticAsk(); setText(e.target.value) }} autoFocus={Boolean(carried?.focused)}
        />
        <IconButton primary size="sm" type="submit" className="lp-ask-send" label={LANDING.askSend} icon={ArrowUp} />
      </form>
    </div>
  )
}
