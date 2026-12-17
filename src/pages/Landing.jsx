import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowUp } from 'lucide-react'
import { useChat } from '../context/ChatContext'
import { CHAT_SMALL_PRINT, CHAT_FULL_PRINT, MAX_INPUT } from '../lib/chat'
import { supabase } from '../lib/supabase'
import { listNeighborhoods } from '../lib/areas'
import { fetchFeatured } from '../lib/featured'
import { LANDING, landingMeta, landingPhotos, heroCopy, countOn, pickGrid } from '../lib/landingContent'
import { ROUTES } from '../lib/nav'
import { PublicHeader } from '../components/shell'
import { Button, Sheet } from '../components/ui'
import HomesGrid from '../components/public/HomesGrid'
import SiteFooter from '../components/landing/SiteFooter'

// The front page: what a signed-out visitor sees at /. One idea per screen.
// The first screen is the real Ask Cuna box on a plain dark field: sending
// from it starts the shared conversation and opens the chat page (/ask).
// Under it: Cuna's own homes (FeaturedHomes, which draws nothing when there
// are none), four plain lines, the neighborhoods as a list, one row for
// agents and owners. No made-up home anywhere.
// With Ask Cuna switched off there is no box, and the words change to ones
// that are still true (landingContent.js). The same words are written into
// static HTML at build time (scripts/prerender-static.mjs).
// Photographs come from LANDING_PHOTOS in landingContent.js, which is empty
// until the owner adds his own; with none, the page is finished as it is.
const PHOTOS = landingPhotos()

export default function Landing() {
  const navigate = useNavigate()
  const chat = useChat()
  const chatOn = Boolean(chat?.enabled)
  const [text, setText] = useState('')
  const [hoods, setHoods] = useState([])
  const [about, setAbout] = useState(false)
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

  return (
    <div className="lp">
      <PublicHeader>
        <Link className="btn-text ck-only-wide" to="/for-brokers">For agents and owners</Link>
        <Link className="btn-text" to={ROUTES.login}>Sign in</Link>
        {/* Outlined: the one solid button on the first screen is in the hero. */}
        <Link className="btn-secondary ck-top-cta" to={ROUTES.register}>{LANDING.signUp}</Link>
      </PublicHeader>

      <main>
        <section className={'lp-hero' + (PHOTOS.hero ? ' lp-hero-photo' : '')} aria-labelledby="lp-title">
          {PHOTOS.hero && <img className="lp-hero-img" src={PHOTOS.hero.src} alt={PHOTOS.hero.alt} />}
          <div className="lp-hero-in">
            <h1 id="lp-title" className="lp-h1">{hero.headline}</h1>
            <p className="lp-sub">{hero.sub}</p>
            {chatOn ? (
              <div className="lp-ask">
                <form className="ck-composer lp-composer" onSubmit={e => { e.preventDefault(); ask(text) }}>
                  <div className="ck-input">
                    <textarea
                      ref={input} rows={1} value={text} maxLength={MAX_INPUT}
                      onChange={e => setText(e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); ask(text) } }}
                      placeholder={LANDING.placeholder} aria-label="Message Cuna"
                    />
                    <button type="submit" className="ck-send" disabled={!text.trim() || chat.busy} aria-label="Send"><ArrowUp size={20} aria-hidden="true" /></button>
                  </div>
                  <p className="lp-print">
                    {CHAT_SMALL_PRINT}{' '}
                    <button type="button" className="lp-print-more" aria-haspopup="dialog" aria-label={LANDING.aboutMoreLabel} onClick={() => setAbout(true)}>{LANDING.aboutMore}</button>
                  </p>
                </form>
                <div className="lp-examples" role="group" aria-label={LANDING.examplesLabel}>
                  {LANDING.examples.map(s => <button key={s} type="button" className="lp-example" disabled={chat.busy} onClick={() => ask(s)}>{s}</button>)}
                </div>
                {ongoing && <p className="lp-continue"><Link to="/ask">{LANDING.continueChat}</Link></p>}
              </div>
            ) : (
              <div className="lp-cta-row">
                <Link className="btn-primary" to="/new-to-ny">{hero.primaryCta}</Link>
                <Link className="btn-secondary" to={ROUTES.register}>{hero.secondaryCta}</Link>
              </div>
            )}
          </div>
        </section>

        <FeaturedHomes />

        {PHOTOS.bands.map(p => (
          <figure key={p.src} className="lp-band-photo">
            <img src={p.src} alt={p.alt} loading="lazy" />
            {p.caption && <figcaption>{p.caption}</figcaption>}
          </figure>
        ))}

        <section className="lp-section" aria-labelledby="lp-count">
          <h2 id="lp-count" className="lp-h2">{LANDING.countTitle}</h2>
          <ul className="lp-lines">
            {countOn(chatOn).map(line => <li key={line}>{line}</li>)}
          </ul>
        </section>

        <section className="lp-section" aria-labelledby="lp-hoods">
          <h2 id="lp-hoods" className="lp-h2">{LANDING.hoodsTitle}</h2>
          <p className="lp-lead">{LANDING.hoodsText}</p>
          <ul className="lp-hoods">
            {hoods.map(n => (
              <li key={n.slug}><Link to={'/neighborhoods/' + n.slug} className="lp-hood"><span>{n.name}</span> <small>{n.borough}</small></Link></li>
            ))}
            <li><Link to="/neighborhoods" className="lp-hood lp-hood-all"><span>{LANDING.hoodsAll}</span></Link></li>
          </ul>
        </section>

        <section className="lp-section" aria-labelledby="lp-agents">
          {/* A smaller heading: this row is for agents and owners, not the renter the page is for. */}
          <h2 id="lp-agents" className="lp-h2-quiet">{LANDING.brokersHeadline}</h2>
          <p className="lp-lead lp-lead-flush">{LANDING.brokersText}</p>
          <Link to="/for-brokers" className="btn-secondary">{LANDING.brokersCta}</Link>
        </section>
      </main>

      <SiteFooter />

      {/* The full wording behind the one line of small print, as in the chat. */}
      <Sheet
        open={about} onClose={() => setAbout(false)} title={LANDING.aboutTitle} size="sm"
        footer={<Button onClick={() => setAbout(false)}>{LANDING.aboutClose}</Button>}
      >
        <div className="ck-about">
          {CHAT_FULL_PRINT.map(line => <p key={line}>{line}</p>)}
          <p>{LANDING.aboutLast}</p>
        </div>
      </Sheet>
    </div>
  )
}

// "On Cuna now": Cuna's own active rentals, highest rent first, through the
// shared ListingCard. Until there is at least one row the whole section,
// heading included, is not drawn: no stand-in home, no skeleton.
function FeaturedHomes() {
  const [rows, setRows] = useState([])
  useEffect(() => {
    let live = true
    fetchFeatured(supabase).then(found => { if (live) setRows(found) })
    return () => { live = false }
  }, [])
  if (rows.length === 0) return null
  return (
    <section className="lp-section" aria-labelledby="lp-featured">
      <h2 id="lp-featured" className="lp-h2">{LANDING.featuredTitle}</h2>
      <HomesGrid listings={rows} className="lp-homes" />
      <p className="lp-more"><Link to="/neighborhoods">{LANDING.featuredMore}</Link></p>
    </section>
  )
}
