import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useChat } from '../context/ChatContext'
import { listNeighborhoods } from '../lib/areas'
import { LANDING, landingMeta, landingPhotos, heroCopy } from '../lib/landingContent'
import { ROUTES } from '../lib/nav'
import { PublicHeader, SignInLink } from '../components/shell'
import SearchBar from '../components/landing/SearchBar'
import AskBox from '../components/landing/AskBox'
import MostDesirable from '../components/landing/MostDesirable'
import SiteFooter from '../components/landing/SiteFooter'

// The front page: what a signed-out visitor sees at /. Search first, almost
// nothing else. Top to bottom: the skyline drawing with the headline, the
// one search bar that opens Browse (/feed) and, right under it, the Ask
// Cuna box (AskBox, only while the chat is switched on); "Most desirable"
// (up to four Cunas drawn by the shared listing card, in MostDesirable, and
// nothing at all when there are none); one line about how Cuna started;
// the footer, which links to the neighborhoods and to the page for agents
// and owners.
// The page's own words have the home page's own serif (lp-home, in
// landing.css); the header, the search bar, the buttons and the cards do not.
// No made-up home anywhere: with no Cunas the homes section is not drawn.
// The same words are written into static HTML at build time
// (scripts/prerender-static.mjs), so keep the two in step.
// Homes from other sites: the only words about them are in the Ask Cuna
// box's sentence, and only while the chat's web search is on for the
// browser (AskBox reads that switch from src/lib/ai.js).
// Pictures come from LANDING_PHOTOS in landingContent.js: today the skyline
// drawing behind the headline (HERO_SKYLINE there switches it off). With
// none, the hero is a light band and the page is finished as it is.
const PHOTOS = landingPhotos()

export default function Landing() {
  const chat = useChat()
  const chatOn = Boolean(chat?.enabled)
  // Every neighborhood, for the search bar's Location panel.
  const [allHoods, setAllHoods] = useState([])

  // The Ask Cuna box under the search bar is the chat's entry point here,
  // so the floating button stays away.
  const showInline = chat?.showInline, hideInline = chat?.hideInline
  useEffect(() => {
    if (!chatOn) return undefined
    showInline(); return hideInline
  }, [chatOn]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { document.title = landingMeta(chatOn).title }, [chatOn])

  useEffect(() => {
    let live = true
    listNeighborhoods().then(all => { if (live) setAllHoods(all || []) }).catch(err => console.error('Neighborhoods could not load:', err))
    return () => { live = false }
  }, [])

  const hero = heroCopy(chatOn)
  // The owner's wide photographs: the first under the homes, the rest under the line about Cuna.
  const bands = PHOTOS.bands.map(p => (
    <figure key={p.src} className="lp-band-photo">
      <img src={p.src} alt={p.alt} loading="lazy" />
      {p.caption && <figcaption>{p.caption}</figcaption>}
    </figure>
  ))

  return (
    <div className="lp lp-home">
      <PublicHeader>
        <SignInLink to={ROUTES.login} />
        {/* Outlined: the solid buttons on the first screen are Search and the Ask Cuna box's send arrow, in the hero. */}
        <Link className="btn-secondary ck-top-cta" to={ROUTES.register}>{LANDING.signUp}</Link>
      </PublicHeader>

      <main>
        <section className={'lp-hero' + (PHOTOS.hero ? ' lp-hero-photo' : '')} aria-labelledby="lp-title">
          {PHOTOS.hero && <img className="lp-hero-img" src={PHOTOS.hero.src} alt={PHOTOS.hero.alt} />}
          <div className="lp-hero-in">
            <h1 id="lp-title" className="lp-h1">{hero.headline}</h1>
            <p className="lp-sub">{hero.sub}</p>
            <SearchBar hoods={allHoods} />
            {/* Directly under the search bar; draws nothing with the chat off. */}
            <AskBox />
            <p className="lp-note">{LANDING.searchNote}</p>
          </div>
        </section>

        <MostDesirable />

        {bands[0]}

        <div className="lp-section lp-story">
          <p className="lp-line lp-story-line">{LANDING.story}</p>
        </div>

        {bands.slice(1)}
      </main>

      <SiteFooter />

    </div>
  )
}
