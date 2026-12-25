import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { useChat } from '../context/ChatContext'
import { supabase } from '../lib/supabase'
import { listNeighborhoods } from '../lib/areas'
import { fetchFeatured } from '../lib/featured'
import { signUpDoor } from '../lib/keepPlace'
import { LANDING, landingMeta, landingPhotos, heroCopy, pickGrid, searchHref } from '../lib/landingContent'
import { OTHER_SITES_EMPTY_LABEL, OTHER_SITES_BUSY, otherSitesAsk } from '../lib/searchFilters'
import { WEB_SEARCH_ENABLED } from '../lib/ai'
import { ROUTES } from '../lib/nav'
import { PublicHeader, SignInLink } from '../components/shell'
import { Button, Card } from '../components/ui'
import HomesGrid from '../components/public/HomesGrid'
import SearchBar from '../components/landing/SearchBar'
import SiteFooter from '../components/landing/SiteFooter'

// The front page: what a signed-out visitor sees at /. It is about homes,
// and it is written for someone on their first visit, so it is short.
// Top to bottom: the headline and a plain search bar that opens Browse
// (/feed), over the skyline drawing; Cuna's own homes (FeaturedHomes); ONE
// row of neighborhoods and, at the foot of the same box, one line for Ask
// Cuna with one link (only while the chat is switched on) and one line for
// agents and owners with one link; the footer.
// The two sections under the picture are each ONE shared Card (lp-box), the
// same box for both. The page's own words have the home page's own serif
// (lp-home, in landing.css); the header, the search bar, the buttons and
// the cards do not.
// No made-up home anywhere: with no homes the featured section says so in
// one line and draws no card.
// The same words are written into static HTML at build time
// (scripts/prerender-static.mjs), so keep the two in step.
// Homes from other sites show only when someone asks: with the chat and
// its web search on (webOn: WEB_SEARCH_ENABLED in src/lib/ai.js, the browser
// twin of AI_WEB_SEARCH_ENABLED), an empty "On Cuna now" offers "Look on
// other sites". Nothing else on this page names other sites.
// Pictures come from LANDING_PHOTOS in landingContent.js: today the skyline
// drawing behind the headline (HERO_SKYLINE there switches it off). With
// none, the hero is a light band and the page is finished as it is.
const PHOTOS = landingPhotos()

export default function Landing() {
  const navigate = useNavigate()
  const chat = useChat()
  const chatOn = Boolean(chat?.enabled)
  const webOn = chatOn && WEB_SEARCH_ENABLED
  // Every neighborhood, for the search bar; the row further down shows a chosen few.
  const [allHoods, setAllHoods] = useState([])
  const hoods = useMemo(() => pickGrid(allHoods), [allHoods])

  // The Ask Cuna line further down is the chat's entry point here, so the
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

  // "Look on other sites too" under an empty "On Cuna now": the visitor
  // taps it, and only then does one plain sentence go into the chat.
  function askOtherSites() {
    if (chat.busy) toast(OTHER_SITES_BUSY)
    else chat.send(otherSitesAsk({}))
    navigate(ROUTES.ask)
  }

  const hero = heroCopy(chatOn)
  // The owner's wide photographs: the first under the featured homes, the rest under the neighborhoods.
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
          </div>
        </section>

        <FeaturedHomes onOtherSites={webOn ? askOtherSites : null} />

        {bands[0]}

        <section className="lp-section" aria-labelledby="lp-hoods">
          <Card className="lp-box">
            {/* "All neighborhoods" sits beside the heading, outside the row that scrolls, so it is never cut off. */}
            <div className="lp-hoods-head">
              <h2 id="lp-hoods" className="lp-h2">{LANDING.hoodsTitle}</h2>
              <Link to="/neighborhoods" className="lp-link">{LANDING.hoodsAll}</Link>
            </div>
            <ul className="lp-hoods">
              {hoods.map(n => (
                <li key={n.slug}><Link to={'/neighborhoods/' + n.slug} className="lp-hood">{n.name}</Link></li>
              ))}
            </ul>
            {/* One line each, under a hairline at the foot of this box: Ask Cuna is a helper, and this page is for the person looking for a home. */}
            <div className="lp-lines">
              {chatOn && <p className="lp-line">{LANDING.askLine} <Link className="lp-link" to={ROUTES.ask}>{LANDING.askCta}</Link></p>}
              <p className="lp-line">{LANDING.brokersLine} <Link className="lp-link" to={ROUTES.forBrokers}>{LANDING.brokersCta}</Link></p>
            </div>
          </Card>
        </section>

        {bands.slice(1)}
      </main>

      <SiteFooter />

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
      <Card className="lp-box">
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
      </Card>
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
