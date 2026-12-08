import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowUp, ArrowRight, MessageSquareText, Search, BellRing, Layers, Sparkles, ShieldCheck } from 'lucide-react'
import { useChat } from '../context/ChatContext'
import { CHAT_DISCLAIMER, CHAT_LABEL, MAX_INPUT } from '../lib/chat'
import { listNeighborhoods } from '../lib/areas'
import { LANDING, howSteps, pickGrid, FOOTER_LINKS, CONTACT_EMAIL } from '../lib/landingContent'
import { MESSAGING_ON } from '../lib/growthFlags'

// The landing page: what a signed-out visitor sees at /. The hero holds the
// real Ask Cuna composer; sending from it starts the shared conversation
// and opens the chat page (/ask). The same words are written into static
// HTML at build time (scripts/prerender-static.mjs) from landingContent.js.
const STEP_ICONS = [MessageSquareText, Search, BellRing]
const WHY_ICONS = [Layers, Sparkles, ShieldCheck]

export function SiteFooter() {
  return (
    <footer className="lp-footer">
      <div className="lp-footer-in">
        <div>© 2026 Cuna LLC</div>
        <nav aria-label="Footer">
          {FOOTER_LINKS.map(([to, label]) => <Link key={to} to={to}>{label}</Link>)}
          <a href={'mailto:' + CONTACT_EMAIL}>Contact</a>
        </nav>
      </div>
    </footer>
  )
}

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

  useEffect(() => {
    document.title = LANDING.title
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

  return (
    <div className="lp">
      <header className="ck-top">
        <Link to="/" className="ck-logo">cuna</Link>
        <div className="ck-top-nav">
          <button className="btn-ghost ck-only-wide" onClick={() => navigate('/for-brokers')}>For brokers</button>
          <button className="btn-ghost" onClick={() => navigate('/login')}>Sign in</button>
          <button className="btn-primary ck-top-cta" onClick={() => navigate('/register')}>Get started</button>
        </div>
      </header>

      <main>
        <section className="lp-hero">
          <div className="ck-eyebrow">{LANDING.eyebrow}</div>
          <h1 className="lp-h1">{LANDING.headline}</h1>
          <p className="lp-sub">{LANDING.sub}</p>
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
                  <button type="submit" className="ck-send" disabled={!text.trim() || chat.busy} aria-label="Send"><ArrowUp size={18} /></button>
                </div>
                <p className="ck-legal"><strong>{CHAT_DISCLAIMER}</strong></p>
                <p className="ck-legal">{CHAT_LABEL}</p>
              </form>
              <div className="ck-starters" aria-label="Things to ask">
                {LANDING.starters.map(s => <button key={s} type="button" className="ck-starter" disabled={chat.busy} onClick={() => ask(s)}>{s}</button>)}
              </div>
              {ongoing && <p className="lp-continue"><Link to="/ask">Continue your chat <ArrowRight size={14} aria-hidden="true" /></Link></p>}
            </>
          ) : (
            <div className="lp-cta-row">
              <button className="btn-primary" onClick={() => navigate('/new-to-ny')}>Find your neighborhood</button>
              <button className="btn-secondary" onClick={() => navigate('/register')}>Create a free account</button>
            </div>
          )}
        </section>

        <section className="lp-section" aria-labelledby="lp-how">
          <h2 id="lp-how" className="lp-h2">{LANDING.howTitle}</h2>
          <ol className="lp-grid3 lp-steps">
            {howSteps(MESSAGING_ON).map((s, i) => {
              const Icon = STEP_ICONS[i]
              return (
                <li key={s.title} className="lp-tile">
                  <div className="lp-tile-top"><span className="lp-num">{i + 1}</span><Icon size={20} aria-hidden="true" /></div>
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
            <div className="lp-grid3">
              {LANDING.why.map((w, i) => {
                const Icon = WHY_ICONS[i]
                return (
                  <div key={w.title} className="lp-why">
                    <Icon size={22} aria-hidden="true" />
                    <h3>{w.title}</h3>
                    <p>{w.text}</p>
                  </div>
                )
              })}
            </div>
            <p className="lp-honest">{LANDING.honest}</p>
          </div>
        </section>

        <section className="lp-section" aria-labelledby="lp-brokers">
          <div className="lp-brokers">
            <div>
              <div className="ck-eyebrow">For brokers and owners</div>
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
            <Link to="/neighborhoods" className="lp-hood lp-hood-all"><span>All neighborhoods</span><small>Every borough <ArrowRight size={12} aria-hidden="true" /></small></Link>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  )
}
