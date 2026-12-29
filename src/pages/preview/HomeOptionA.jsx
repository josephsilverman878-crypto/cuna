import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { listNeighborhoods } from '../../lib/areas'
import { LANDING, landingMeta, landingPhotos, heroCopy } from '../../lib/landingContent'
import { ROUTES } from '../../lib/nav'
import { PublicHeader, SignInLink, useShell } from '../../components/shell'
import SearchBar from '../../components/landing/SearchBar'
import SiteFooter from '../../components/landing/SiteFooter'
import MostDesirable from '../../components/preview/MostDesirable'
import '../../styles/preview/home.css'

// Home page, option A (a preview for review, never the live page).
// The idea: search first, almost nothing else.
// The first screen is the skyline with the headline and the one search bar,
// and it is taller than today's so nothing else crowds it. Under it: "Most
// desirable" (up to four Cunas drawn by ListingCard, in MostDesirable, and
// nothing at all when there are none), then one line about how Cuna started,
// then the footer. Gone compared with today: the two white boxes, the
// neighborhood row, the Ask Cuna line and the agents' line (the footer still
// links to neighborhoods and to the page for agents and owners, and the
// floating Ask Cuna button is left on, since no line here replaces it).
// Every piece is today's: PublicHeader, the search bar host, the skyline
// from landingContent.js, the lp- type classes and the footer.
const PHOTOS = landingPhotos()
// These options say nothing about what Cuna costs, so the button is plain
// "Sign up" here. The live page's own wording (LANDING.signUp) is not changed.
const SIGN_UP = 'Sign up'

export default function HomeOptionA() {
  const { chrome } = useShell()
  const [hoods, setHoods] = useState([])
  useEffect(() => { document.title = landingMeta().title }, [])
  useEffect(() => {
    let live = true
    listNeighborhoods().then(all => { if (live) setHoods(all || []) }).catch(err => console.error('Neighborhoods could not load:', err))
    return () => { live = false }
  }, [])
  const hero = heroCopy()

  return (
    <div className="lp lp-home pvh pvh-a">
      {/* The live home page is only ever seen signed out. Here a signed-in person
          can look too, and they already have the shell's own bars. */}
      {!chrome && (
        <PublicHeader>
          <SignInLink to={ROUTES.login} />
          <Link className="btn-secondary ck-top-cta" to={ROUTES.register}>{SIGN_UP}</Link>
        </PublicHeader>
      )}

      {/* For the person reviewing: the way back to the list of options. */}
      <p className="pvh-back"><Link className="lp-link" to="/preview">All options for review</Link></p>

      <main>
        <section className={'lp-hero pvh-a-hero' + (PHOTOS.hero ? ' lp-hero-photo' : '')} aria-labelledby="pvh-a-title">
          {PHOTOS.hero && <img className="lp-hero-img" src={PHOTOS.hero.src} alt={PHOTOS.hero.alt} />}
          <div className="lp-hero-in">
            <h1 id="pvh-a-title" className="lp-h1">{hero.headline}</h1>
            <p className="lp-sub">{hero.sub}</p>
            <SearchBar hoods={hoods} />
            <p className="lp-note">{LANDING.searchNote}</p>
          </div>
        </section>

        <MostDesirable layout="row" headingId="pvh-a-most" />

        <section className="lp-section pvh-story" aria-label="How Cuna started">
          <p className="lp-line pvh-story-line">Cuna was started by a New Yorker who thought finding a home should feel easier.</p>
        </section>
      </main>

      <SiteFooter />
    </div>
  )
}
