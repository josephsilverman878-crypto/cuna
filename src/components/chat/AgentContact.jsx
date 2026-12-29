import { useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { BellPlus, Check, HelpCircle, ExternalLink, Search, Send } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useChat } from '../../context/ChatContext'
import { WEB_WARNING } from '../../lib/chat'
import { ASK_AVAILABLE_LABEL } from '../../lib/chatNotes'
import { signUpDoor } from '../../lib/keepPlace'
import { firstMessage, isStockMessage, isTypedUrl, safeHref } from '../../lib/webCards'
import { MAX_FIRST_MESSAGE, OUTSIDE_ON, findAgentContact, sendOutsideFirst } from '../../lib/outside'
import { Button, Field, Sheet } from '../ui'
import '../../messaging.css'

// "Ask if it's still available" on a web link card in Ask Cuna (a home
// found on another site), and "Find the agent" on the card
// for a home the person typed in themselves (`typed`). Renders nothing
// unless the feature is on, the card carries the server's token (`web.msg`)
// and the person is not a poster.
//
// One button on a web card: asking whether the home is still available is
// the most useful first question, and the agent's own answer is the only
// sign Cuna can offer that it is. The confirmation card opens with that
// question, and "Write your own message instead" empties the box for the
// person's own words. Both buttons are ONE flow with one way to send. What
// happens, in order, and nothing more:
//   1. The person taps a button. Cuna looks for the agent's published
//      email address (the server decides; see api/_chat-contact.js).
//   2. Found: a confirmation card shows the agent's name and brokerage, the
//      page their contact details came from (linked), the listing, and the
//      exact message, which the person can edit. The agent's email address
//      is NOT shown, and the server does not send it to the browser. Nothing
//      is sent until they tap Send.
//   3. Not found: nothing is sent. The card says so and its main button is
//      "Contact on the original site" (the listing's own page, in a new
//      tab); "Get an alert" for a similar home on Cuna is the quiet second
//      action. The button on the chat card becomes the same link, so a
//      second tap does not run the search again. A typed-in home with no
//      page keeps the plain text.
// The found contact lives in this component's state only. It is never
// written into the saved chat.
//
//   web     the card's item, handed back to the server unchanged
//   typed   true for a home the person typed in: one "Find the agent" button
//   linked  false when `web.url` is not a page (a typed home with no link):
//           no link to it is drawn anywhere
export default function AgentContact({ web, typed = false, linked = true }) {
  const { user, profile } = useAuth()
  const chat = useChat()
  const navigate = useNavigate()
  const location = useLocation()
  const [open, setOpen] = useState(false)
  const [phase, setPhase] = useState('idle')     // idle | finding | found | none | no | sent
  const [result, setResult] = useState(null)
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [sentId, setSentId] = useState(null)
  const [dryRun, setDryRun] = useState(false)
  // True when the server kept the message to email tomorrow (the day's email limit was reached).
  const [tomorrow, setTomorrow] = useState(false)
  const [intent, setIntent] = useState('')
  // The button pressed last, read when a lookup that is already running comes back.
  const latestIntent = useRef('')
  const field = useRef(null)

  if (!OUTSIDE_ON || !web?.msg || !web?.url) return null
  if (chat?.role === 'poster' || (user && profile && profile.role !== 'renter')) return null

  const site = web.source || 'the other site'
  const listingLine = [web.beds, web.area, web.price].filter(Boolean).join(' · ')
  // The page the home is on, when there is one to open.
  const pageUrl = linked && !isTypedUrl(web.url) ? safeHref(web.url) : ''
  const typedAddress = typeof web.typed?.address === 'string' ? web.typed.address.trim() : ''

  // `why` is '' ("Find the agent") or 'availability'.
  async function start(why = '') {
    if (!user) {
      // The chat is kept in this tab and carried into the account on sign-in.
      try { if (chat?.panelOpen) sessionStorage.setItem('cuna_chat_panel', '1') } catch { /* private mode */ }
      navigate(signUpDoor(location.pathname + location.search))
      return
    }
    setOpen(true)
    if (phase === 'sent') return
    setIntent(why)
    latestIntent.current = why
    // A lookup is already running: it fills in the message for the button
    // pressed last when it comes back.
    if (phase === 'finding') return
    // Already found: the other button only swaps the opening message, and
    // only while the person has not written their own.
    if (phase === 'found') { setText(t => (isStockMessage(t, web) ? firstMessage(web, { intent: why }) : t)); return }
    setPhase('finding'); setError('')
    const out = await findAgentContact(web, { intent: why })
    setResult(out)
    if (out.ok) {
      const now = latestIntent.current
      setText(t => (isStockMessage(t, web) ? firstMessage(web, { intent: now, draft: now === why ? out.draft : '' }) : t)); setPhase('found'); return
    }
    setPhase(out.reason === 'not_found' || out.reason === 'do_not_contact' ? 'none' : 'no')
  }

  async function send() {
    const body = text.trim()
    if (!body) { setError('Write a message first.'); return }
    if (sending) return
    setSending(true); setError('')
    const out = await sendOutsideFirst({ card: web, found: result, message: body })
    setSending(false)
    if (!out.ok) {
      // The lookup has to run again before another try (its 30 minutes ran out).
      // 'unconfirmed': Cuna does not know whether the email went out. The
      // conversation is kept, so the card says so and links to it.
      if (out.reason === 'proof' || out.reason === 'card' || out.reason === 'unconfirmed') { setResult(out); setPhase('no'); return }
      setError(out.message || 'Message not sent. Try again.')
      return
    }
    setSentId(out.conversationId)
    setDryRun(!!out.dryRun)
    setTomorrow(out.tomorrow === true)
    setPhase('sent')
  }

  // The question the card opened with, swapped for the person's own words.
  function writeOwn() {
    setText(''); setIntent(''); latestIntent.current = ''; setError('')
    requestAnimationFrame(() => field.current?.focus())
  }

  function offerAlert() {
    chat?.addLocalCard?.({ type: 'action', action: 'save_search', search: result.alert })
    setOpen(false)
  }

  const close = () => { if (!sending) setOpen(false) }
  const contact = result?.ok ? result.contact : null
  // No address was found for a home that has a page: the way on is that page.
  const notFound = phase === 'none' && result?.reason === 'not_found' && !!pageUrl
  const originalSite = (extra = '') => (
    <a className={'btn-primary' + extra} href={pageUrl} target="_blank" rel="noopener noreferrer nofollow">
      Contact on the original site <ExternalLink size={14} aria-hidden="true" /><span className="sr-only"> (opens in a new tab)</span>
    </a>
  )
  const viewLink = pageUrl ? (
    <a className="btn-secondary" href={pageUrl} target="_blank" rel="noopener noreferrer nofollow">
      View on {site} <ExternalLink size={14} aria-hidden="true" /><span className="sr-only"> (opens in a new tab)</span>
    </a>
  ) : null
  // 'Message the agent' is the title once "Write your own message instead"
  // has cleared the availability question (writeOwn).
  const idleTitle = typed ? 'Find the agent' : intent === 'availability' ? ASK_AVAILABLE_LABEL : 'Message the agent'
  const title = phase === 'found' ? 'Message this agent?' : phase === 'sent' ? (dryRun ? 'Test send' : 'Message sent') : phase === 'finding' ? 'Looking for this agent' : idleTitle

  return (
    <>
      {phase === 'sent' ? (
        <Link className="btn-secondary btn-sm ck-web-act" to={sentId ? '/inbox/' + sentId : '/inbox'}><Check size={13} aria-hidden="true" /> {dryRun ? 'Test send. Open Inbox' : 'Sent. Open Inbox'}</Link>
      ) : notFound ? originalSite(' btn-sm ck-web-act') : (
        typed ? (
          <Button size="sm" icon={Search} onClick={() => start('')}>Find the agent</Button>
        ) : (
          <Button size="sm" icon={HelpCircle} className="ck-web-act" onClick={() => start('availability')}>{ASK_AVAILABLE_LABEL}</Button>
        )
      )}

      {/* ui/Sheet: keeps the keyboard inside, closes on Escape or a press
          outside (not while sending) and hands focus back to the button. */}
      <Sheet open={open} onClose={close} title={title} dismissable={!sending}>
        {phase === 'finding' && (
          <div aria-live="polite">
            <div className="ms-loading" role="status" aria-label="Loading"><div className="spinner" /></div>
            <p className="ms-sub">{typed
              ? "Cuna is looking for this agent's public contact details. Nothing is sent."
              : "Cuna is looking for this agent's contact details on their own page. Nothing is sent."}</p>
          </div>
        )}

        {phase === 'found' && contact && (
          <>
            <p className="ms-sub ms-oc-to">
              {/* An inquiries inbox with no agent's name the server could read
                  carries the brokerage's name as its name: say it once. */}
              <strong>{contact.name}</strong>{contact.brokerage && contact.brokerage !== contact.name ? <>, {contact.brokerage}</> : null}
            </p>
            <div className="ms-note">
              {contact.rule === 'brokerage_inbox'
                ? <>Your message goes to the inquiries inbox {contact.brokerage || 'their brokerage'} publishes on{' '}</>
                : <>Cuna found their contact details on{' '}</>}
              <a href={contact.source_url} target="_blank" rel="noopener noreferrer nofollow">{contact.source_site} <ExternalLink size={12} aria-hidden="true" /></a>.
              {' '}Open that page to check it is the right agent before you send.
              <br />
              {pageUrl ? (
                <>
                  The listing:{' '}
                  <a href={pageUrl} target="_blank" rel="noopener noreferrer nofollow">{listingLine ? listingLine + ', on ' + site : 'on ' + site} <ExternalLink size={12} aria-hidden="true" /></a>
                </>
              ) : (
                <>The home: {listingLine || 'the one you described'}</>
              )}
            </div>
            <Field
              ref={field} as="textarea" id="oc-text" className="ms-oc-field" label="Your message, as it will be sent"
              rows={5} maxLength={MAX_FIRST_MESSAGE} value={text} disabled={sending}
              onChange={e => { setText(e.target.value); setError('') }} error={error || undefined}
            />
            {!typed && text.trim() && isStockMessage(text, web) && (
              <Button variant="text" size="sm" onClick={writeOwn} disabled={sending}>Write your own</Button>
            )}
            <div className="ms-note">
              <strong>What is shared:</strong> your name{profile?.name ? ' (' + profile.name + ')' : ''} and this message{pageUrl ? ', with a link to the listing' : typedAddress ? ', with the address you typed' : ''}. Not your email address or phone number.
              The email says a renter on Cuna asked about the listing. Replies land in your Inbox.
            </div>
            <div className="ms-oc-actions">
              <Button icon={Send} onClick={send} loading={sending} disabled={!sending && !text.trim()}>{sending ? 'Sending…' : 'Send'}</Button>
              <Button variant="text" onClick={close} disabled={sending}>Not now</Button>
            </div>
            <p className="ms-fine">This agent is not on Cuna. Cuna has not checked who they are. {WEB_WARNING} You can write again once the agent replies.</p>
          </>
        )}

        {phase === 'none' && (
          <>
            <p className="ms-sub">{result?.message || 'Cuna could not find a public email address for this agent.'}</p>
            <div className="ms-note">
              {notFound && <>Nothing was sent.{listingLine ? <> The home: {listingLine}, on {site}.</> : null}{' '}</>}
              {pageUrl ? `You can still reach them on ${site}, where the home is listed.` : 'You can still reach them on the site where you found the home.'}
            </div>
            <div className="ms-oc-actions">
              {notFound ? originalSite() : viewLink}
              {result?.alert && <Button variant={notFound ? 'secondary' : 'primary'} icon={BellPlus} onClick={offerAlert}>Get an alert</Button>}
              {!viewLink && !result?.alert && <Button variant="secondary" onClick={close}>Close</Button>}
            </div>
            {result?.alert && <p className="ms-fine">For a similar home on Cuna. Nothing is saved until you confirm.</p>}
          </>
        )}

        {phase === 'no' && (
          <>
            <p className="ms-sub" role="status">{result?.message || 'That did not work just now. Please try again.'}</p>
            <div className="ms-oc-actions">
              {result?.conversation_id
                ? <Link className="btn-primary" to={'/inbox/' + result.conversation_id} onClick={close}>Open conversation</Link>
                : result?.reason === 'proof' || result?.reason === 'error'
                  ? <Button onClick={() => { setPhase('idle'); setResult(null); start(intent) }}>Try again</Button>
                  : null}
              {viewLink}
              {!viewLink && !result?.conversation_id && result?.reason !== 'proof' && result?.reason !== 'error' && <Button variant="secondary" onClick={close}>Close</Button>}
            </div>
          </>
        )}

        {phase === 'sent' && (
          <>
            {dryRun
              ? <p className="ms-sub" role="status">Test mode: this went to Cuna's test inbox, not to {contact?.name || 'the agent'}. The agent did not get it.</p>
              : tomorrow
                ? <p className="ms-sub" role="status">Saved. Cuna emails it to {contact?.name || 'the agent'} tomorrow morning. A reply lands in your Inbox.</p>
                : <p className="ms-sub">Sent to {contact?.name || 'the agent'}. A reply lands in your Inbox.</p>}
            <div className="ms-oc-actions">
              <Link className="btn-primary" to={sentId ? '/inbox/' + sentId : '/inbox'} onClick={close}>Open Inbox</Link>
              <Button variant="text" onClick={close}>Close</Button>
            </div>
          </>
        )}
      </Sheet>
    </>
  )
}
