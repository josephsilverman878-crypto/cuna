import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowUp, ArrowRight, MessageSquareText, Search, BellRing, Layers, FileText, ShieldCheck, Receipt, SlidersHorizontal, Heart } from 'lucide-react'
import { useChat } from '../context/ChatContext'
import { CHAT_DISCLAIMER, CHAT_LABEL, MAX_INPUT } from '../lib/chat'
import { listNeighborhoods } from '../lib/areas'
import { LANDING, landingMeta, heroCopy, howSteps, whyPoints, honestLine, pickGrid } from '../lib/landingContent'
import { MESSAGING_ON } from '../lib/growthFlags'
import { ROUTES, DEST, WHAT_CUNA_DOES_READY } from '../lib/nav'
import { PublicHeader } from '../components/shell'
import ChatDemo from '../components/landing/ChatDemo'
import SiteFooter from '../components/landing/SiteFooter'

// The landing page: what a signed-out visitor sees at /. It says in one
// glance what Cuna is ("your AI home-finder"), and the hero holds the real
// Ask Cuna composer: sending from it starts the shared conversation and
// opens the chat page (/ask). Beside it plays ChatDemo, a made-up example
// chat. With Ask Cuna switched off there is no composer and no demo, and
// the words change to ones that are still true (landingContent.js).
// The same words are written into static HTML at build time
// (scripts/prerender-static.mjs) from landingContent.js.
const STEP_ICONS = { chat: [MessageSquareText, Search, BellRing], plain: [SlidersHorizontal, Heart, BellRing] }
const WHY_ICONS = [Layers, FileText, ShieldCheck, Receipt]

export default function Landing() {
  const navigate = useNavigate()
  const chat = useChat()
  const chatOn = Boolean(chat?.enabled)
  const [text, setText] = useState('')
  const [hoods, setHoods] = useState([])
  const input = useRef(null)

  // The hero is the chat's entry point here, so the floating button stays away.
  const showInline = chat?.showInline, hideInline = chat?.hideInline
  useEffect(() => {
    if (!chatOn) return undefined
    showInline(); return hideInline
  }, [chatOn]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { document.title = landingMeta(chatOn).title }, [chatOn])

  useEffect(() => {
    listNeighborhoods().then(all => setHoods(pickGrid(all))).catch(err => console.error('Neighborhoods could not load:', err))
  }, [])

  useLayoutEffect(() => {
    const el = input.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = Math.min(el.scrollHeight, 168) + 'px'
  }, [text])

  function ask(value) {
    const v = String(value || '').trim()
    if (!v || chat.busy) return
    chat.send(v)
    navigate('/ask')
  }

  const ongoing = chatOn && chat.messages.length > 0
  const hero = heroCopy(chatOn)
  const stepIcons = chatOn ? STEP_ICONS.chat : STEP_ICONS.plain

  return (
    <div className="lp">
      <PublicHeader>
        <Link className="btn-text ck-only-wide" to="/for-brokers">For brokers</Link>
        <Link className="btn-text" to={ROUTES.login}>Sign in</Link>
        {/* One solid button on the first screen: with the chat off the hero
            has its own, so this one is outlined. */}
        <Link className={(chatOn ? 'btn-primary' : 'btn-secondary') + ' ck-top-cta'} to={ROUTES.register}>Get started</Link>
      </PublicHeader>

      <main>
        <section className={'lp-hero' + (chatOn ? ' lp-hero-split' : '')} aria-labelledby="lp-title">
          <div className="lp-hero-text">
            <p className="lp-eyebrow">{hero.eyebrow}</p>
            <h1 id="lp-title" className="lp-h1">{hero.headline}</h1>
            <p className="lp-sub">{hero.sub}</p>
            {chatOn ? (
              <>
                <form className="ck-composer lp-composer" onSubmit={e => { e.preventDefault(); ask(text) }}>
                  <div className="ck-input">
                    <textarea
                      ref={input} rows={1} value={text} maxLength={MAX_INPUT}
                      onChange={e => setText(e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); ask(text) } }}
                      placeholder={LANDING.placeholder} aria-label="Message Cuna"
                    />
                    <button type="submit" className="ck-send" disabled={!text.trim() || chat.busy} aria-label="Send"><ArrowUp size={18} aria-hidden="true" /></button>
                  </div>
                  <p className="ck-legal"><strong>{CHAT_DISCLAIMER}</strong></p>
                  <p className="ck-legal">{CHAT_LABEL}</p>
                </form>
                <div className="lp-starters" role="group" aria-label={LANDING.startersLabel}>
                  {LANDING.starters.map(s => <button key={s} type="button" className="lp-starter" disabled={chat.busy} onClick={() => ask(s)}>{s}</button>)}
                </div>
                {(ongoing || WHAT_CUNA_DOES_READY) && (
                  <p className="lp-continue">
                    {ongoing && <Link to="/ask">{LANDING.continueChat} <ArrowRight size={14} aria-hidden="true" /></Link>}
                    {WHAT_CUNA_DOES_READY && <Link to={ROUTES.whatCunaDoes}>{DEST.whatCunaDoes.label} <ArrowRight size={14} aria-hidden="true" /></Link>}
                  </p>
                )}
              </>
            ) : (
              <div className="lp-cta-row">
                <Link className="btn-primary" to="/new-to-ny">{hero.primaryCta}</Link>
                <Link className="btn-secondary" to={ROUTES.register}>{hero.secondaryCta}</Link>
              </div>
            )}
          </div>
          {chatOn && <ChatDemo />}
        </section>

        <section className="lp-section" aria-labelledby="lp-how">
          <h2 id="lp-how" className="lp-h2">{LANDING.howTitle}</h2>
          <ol className="lp-grid lp-grid3">
            {howSteps(MESSAGING_ON, chatOn).map((s, i) => {
              const Icon = stepIcons[i]
              return (
                <li key={s.title} className="lp-tile">
                  <div className="lp-tile-top"><span className="lp-num" aria-hidden="true">{i + 1}</span><span className="lp-icon"><Icon size={20} aria-hidden="true" /></span></div>
                  <h3>{s.title}</h3>
                  <p>{s.text}</p>
                </li>
              )
            })}
          </ol>
        </section>

        <section className="lp-section lp-band" aria-labelledby="lp-why">
          <div className="lp-section-in">
            <h2 id="lp-why" className="lp-h2">{LANDING.whyTitle}</h2>
            <ul className="lp-grid lp-grid4">
              {whyPoints(chatOn).map((w, i) => {
                const Icon = WHY_ICONS[i]
                return (
                  <li key={w.title} className="lp-why">
                    <span className="lp-icon"><Icon size={20} aria-hidden="true" /></span>
                    <h3>{w.title}</h3>
                    <p>{w.text}</p>
                  </li>
                )
              })}
            </ul>
            <p className="lp-honest">{honestLine(chatOn)}</p>
          </div>
        </section>

        <section className="lp-section" aria-labelledby="lp-brokers">
          <div className="lp-brokers">
            <div>
              <p className="lp-eyebrow">{LANDING.brokersEyebrow}</p>
              <h2 id="lp-brokers" className="lp-h2 lp-left">{LANDING.brokersHeadline}</h2>
              <p>{LANDING.brokersText}</p>
            </div>
            <Link to="/for-brokers" className="btn-primary lp-link-btn">{LANDING.brokersCta} <ArrowRight size={16} aria-hidden="true" /></Link>
          </div>
        </section>

        <section className="lp-section" aria-labelledby="lp-hoods">
          <h2 id="lp-hoods" className="lp-h2">{LANDING.hoodsTitle}</h2>
          <p className="lp-lead">{LANDING.hoodsText}</p>
          <div className="lp-hoods">
            {hoods.map(n => (
              <Link key={n.slug} to={'/neighborhoods/' + n.slug} className="lp-hood">
                <span>{n.name}</span><small>{n.borough}</small>
              </Link>
            ))}
            <Link to="/neighborhoods" className="lp-hood lp-hood-all"><span>{LANDING.hoodsAll}</span><small>{LANDING.hoodsAllSub} <ArrowRight size={12} aria-hidden="true" /></small></Link>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  )
}
