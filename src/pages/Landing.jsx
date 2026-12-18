import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowUp, Search, MessageCircle, HelpCircle, CalendarDays, Heart } from 'lucide-react'
import toast from 'react-hot-toast'
import { useChat } from '../context/ChatContext'
import { CHAT_SMALL_PRINT, CHAT_FULL_PRINT, MAX_INPUT } from '../lib/chat'
import { supabase } from '../lib/supabase'
import { listNeighborhoods } from '../lib/areas'
import { fetchFeatured } from '../lib/featured'
import { signUpDoor } from '../lib/keepPlace'
import { LANDING, landingMeta, landingPhotos, heroCopy, landingSteps, pickGrid, searchHref, askCopy, bridgeLine } from '../lib/landingContent'
import { OTHER_SITES_EMPTY_LABEL, OTHER_SITES_BUSY, otherSitesAsk } from '../lib/searchFilters'
import { WEB_SEARCH_ENABLED } from '../lib/ai'
import { OUTSIDE_ON } from '../lib/outside'
import { MESSAGING_ON } from '../lib/messaging'
import { ROUTES } from '../lib/nav'
import { PublicHeader } from '../components/shell'
import { Button, Sheet } from '../components/ui'
import HomesGrid from '../components/public/HomesGrid'
import SearchBar from '../components/landing/SearchBar'
import SiteFooter from '../components/landing/SiteFooter'

// The front page: what a signed-out visitor sees at /. It is about homes,
// and it is written for someone on their first visit.
// Top to bottom: the headline (no broker to hire) and a plain search bar
// that opens Browse (/feed); "How Cuna helps", four big steps with an icon
// and a link each (landingSteps(): find, message or ask, tour, keep track,
// honest for MESSAGING_ON); Cuna's own homes (FeaturedHomes); the
// neighborhoods as a list; then Ask Cuna as a helper (only while the chat
// is switched on); then one row for agents and owners.
// No made-up home anywhere: with no homes the featured section says so in
// one line and draws no card.
// The same words are written into static HTML at build time
// (scripts/prerender-static.mjs), so keep the two in step.
// With the chat and its web search on (webOn: WEB_SEARCH_ENABLED in
// src/lib/ai.js, the browser twin of AI_WEB_SEARCH_ENABLED), one quiet line
// under the search bar says Cuna can also look on other sites (bridgeLine),
// and an empty "On Cuna now" offers "Look on other sites". Without web
// search neither is drawn and the Ask Cuna words leave other sites out
// (askCopy). The wordings follow OUTSIDE_ON, so the page never promises to
// reach an agent while that is switched off.
// Photographs come from LANDING_PHOTOS in landingContent.js, which is empty
// until the owner adds his own; with none, the page is finished as it is.
const PHOTOS = landingPhotos()
const STEPS = landingSteps({ messagingOn: MESSAGING_ON })
// The picture for each step's icon key. Decoration: the title says it.
const STEP_ICONS = { search: Search, message: MessageCircle, question: HelpCircle, calendar: CalendarDays, heart: Heart }

export default function Landing() {
  const navigate = useNavigate()
  const chat = useChat()
  const chatOn = Boolean(chat?.enabled)
  const webOn = chatOn && WEB_SEARCH_ENABLED
  const [text, setText] = useState('')
  // Every neighborhood, for the search bar; the grid further down shows a chosen few.
  const [allHoods, setAllHoods] = useState([])
  const hoods = useMemo(() => pickGrid(allHoods), [allHoods])
  const [about, setAbout] = useState(false)
  const input = useRef(null)

  // The Ask Cuna section further down is the chat's entry point here, so the
  // floating button stays away and the first screen is homes only.
  const showInline = chat?.showInline, hideInline = chat?.hideInline
  useEffect(() => {
    if (!chatOn) return undefined
    showInline(); return hideInline
  }, [chatOn]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { document.title = landingMeta(chatOn).title }, [chatOn])

  useEffect(() => {
    listNeighborhoods().then(all => setAllHoods(all || [])).catch(err => console.error('Neighborhoods could not load:', err))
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

  // "Look on other sites too" under an empty "On Cuna now": the visitor
  // taps it, and only then does one plain sentence go into the chat.
  function askOtherSites() {
    if (chat.busy) toast(OTHER_SITES_BUSY)
    else chat.send(otherSitesAsk({}))
    navigate(ROUTES.ask)
  }

  const ongoing = chatOn && chat.messages.length > 0
  const hero = heroCopy(chatOn)
  // The owner's wide photographs: the first under the featured homes, the rest under the neighborhoods.
  const bands = PHOTOS.bands.map(p => (
    <figure key={p.src} className="lp-band-photo">
      <img src={p.src} alt={p.alt} loading="lazy" />
      {p.caption && <figcaption>{p.caption}</figcaption>}
    </figure>
  ))

  return (
    <div className="lp">
      <PublicHeader>
        <Link className="btn-text ck-only-wide" to="/for-brokers">For agents and owners</Link>
        <Link className="btn-text" to={ROUTES.login}>Sign in</Link>
        {/* Outlined: the one solid button on the first screen is Search, in the hero. */}
        <Link className="btn-secondary ck-top-cta" to={ROUTES.register}>{LANDING.signUp}</Link>
      </PublicHeader>

      <main>
        <section className={'lp-hero' + (PHOTOS.hero ? ' lp-hero-photo' : '')} aria-labelledby="lp-title">
          {PHOTOS.hero && <img className="lp-hero-img" src={PHOTOS.hero.src} alt={PHOTOS.hero.alt} />}
          <div className="lp-hero-in">
            <h1 id="lp-title" className="lp-h1">{hero.headline}</h1>
            <p className="lp-sub">{hero.sub}</p>
            <SearchBar hoods={allHoods} />
            <p className="lp-note">{LANDING.searchNote}</p>
            {webOn && <p className="lp-note">{bridgeLine(OUTSIDE_ON)} <Link className="lp-link" to={ROUTES.ask}>{LANDING.askCta}</Link></p>}
          </div>
        </section>

        <section className="lp-section" aria-labelledby="lp-steps">
          <h2 id="lp-steps" className="lp-h2">{LANDING.stepsTitle}</h2>
          <ol className="lp-steps">
            {STEPS.map(step => {
              const Icon = STEP_ICONS[step.icon]
              return (
                <li key={step.key} className="lp-step">
                  <span className="lp-step-icon" aria-hidden="true"><Icon size={28} strokeWidth={1.75} /></span>
                  <h3 className="lp-step-title">{step.title}</h3>
                  <p className="lp-step-text">{step.text}</p>
                  <Link className="lp-link" to={step.to}>{step.cta}</Link>
                </li>
              )
            })}
          </ol>
        </section>

        <FeaturedHomes onOtherSites={webOn ? askOtherSites : null} />

        {bands[0]}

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

        {bands.slice(1)}

        {chatOn && (
          <section className="lp-ask" aria-labelledby="lp-ask-title">
            <div className="lp-ask-in">
              {/* Two halves: the words, then the box. Side by side on a desktop. */}
              <div className="lp-ask-words">
                <h2 id="lp-ask-title" className="lp-h2">{LANDING.askTitle}</h2>
                <p className="lp-lead">{askCopy(OUTSIDE_ON, webOn)}</p>
              </div>
              <div className="lp-ask-box">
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
            </div>
          </section>
        )}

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
// shared ListingCard. The heading is always there. Under it, one of:
//   still reading     one plain line and the way into Browse: exactly what
//                     the pre-rendered page shows, so nothing moves when the
//                     app takes over (no skeleton, no stand-in home)
//   homes             the grid, then the way into Browse
//   no homes at all   one honest line and two ways forward (FeaturedEmpty)
//   could not tell    the same as still reading, never a guess that Cuna is empty
// fetchFeatured (src/lib/featured.js) says which: rows, [] or null.
function FeaturedHomes({ onOtherSites }) {
  const [rows, setRows] = useState(undefined)
  useEffect(() => {
    let live = true
    fetchFeatured(supabase).then(found => { if (live) setRows(found) })
    return () => { live = false }
  }, [])
  const reading = rows === undefined
  const none = Array.isArray(rows) && rows.length === 0
  const some = Array.isArray(rows) && rows.length > 0
  return (
    <section className="lp-section" aria-labelledby="lp-featured" aria-busy={reading ? 'true' : undefined}>
      <h2 id="lp-featured" className="lp-h2">{LANDING.featuredTitle}</h2>
      {some && <HomesGrid listings={rows} className="lp-homes" />}
      {none && <FeaturedEmpty onOtherSites={onOtherSites} />}
      {!some && !none && <p className="lp-lead">{LANDING.featuredLead}</p>}
      {!none && (
        <p className={'lp-cta-row' + (some ? ' lp-after-homes' : '')}>
          <Link className="btn-secondary" to={searchHref({ type: 'rent' })}>{LANDING.featuredAll}</Link>
          <Link className="lp-link" to={searchHref({ type: 'sale' })}>{LANDING.featuredSales}</Link>
        </p>
      )}
    </section>
  )
}

// Cuna has no active home yet, for rent or for sale. Words and outlined buttons, nothing
// that looks like a home: the alert button goes to sign-up and comes back
// to Browse, where the same button saves the search. With the chat on,
// "Look on other sites" comes first (onOtherSites).
function FeaturedEmpty({ onOtherSites }) {
  return (
    <>
      <p className="lp-lead">{LANDING.featuredEmpty}</p>
      <p className="lp-cta-row">
        {onOtherSites && <Button variant="secondary" onClick={onOtherSites}>{OTHER_SITES_EMPTY_LABEL}</Button>}
        <Link className="btn-secondary" to={signUpDoor('/feed')}>{LANDING.alertCta}</Link>
        <Link className="btn-secondary" to={ROUTES.registerPro}>{LANDING.postCta}</Link>
      </p>
    </>
  )
}
