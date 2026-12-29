import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { listNeighborhoods } from '../../lib/areas'
import { LANDING, landingMeta, landingPhotos, heroCopy, searchHref } from '../../lib/landingContent'
import { ROUTES } from '../../lib/nav'
import { PublicHeader, SignInLink, useShell } from '../../components/shell'
import SearchBar from '../../components/landing/SearchBar'
import SiteFooter from '../../components/landing/SiteFooter'
import MostDesirable from '../../components/preview/MostDesirable'
import '../../styles/preview/home.css'

// Home page, option B (a preview for review, never the live page).
// The idea: Cunas first, led by their pictures.
// No picture band at the top. A short headline on the plain page, then
// straight into "Most desirable" as large cards, two a row on a desktop, so
// the first thing a visitor sees is real Cunas (ListingCard, in
// MostDesirable; nothing at all when there are none). The search bar comes
// after them, and the skyline closes the page as a low band behind the one
// line about how Cuna started. Gone compared with today: the picture hero,
// the two white boxes, the neighborhood row, the Ask Cuna line and the
// agents' line (the footer still links to neighborhoods and to the page for
// agents and owners, and the floating Ask Cuna button is left on).
// Every piece is today's: PublicHeader, the search bar host, the skyline
// from landingContent.js, the lp- type classes and the footer.
const PHOTOS = landingPhotos()
// These options say nothing about what Cuna costs, so the button is plain
// "Sign up" here. The live page's own wording (LANDING.signUp) is not changed.
const SIGN_UP = 'Sign up'

export default function HomeOptionB() {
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
    <div className="lp lp-home pvh pvh-b">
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
        <section className="lp-section pvh-b-intro" aria-labelledby="pvh-b-title">
          <h1 id="pvh-b-title" className="lp-h1">{hero.headline}</h1>
          <p className="lp-sub">{hero.sub}</p>
        </section>

        <MostDesirable layout="large" headingId="pvh-b-most" />

        <section className="lp-section pvh-b-find" aria-labelledby="pvh-b-find">
          <h2 id="pvh-b-find" className="lp-h2">Search all Cunas</h2>
          <SearchBar hoods={hoods} />
          <p className="lp-note pvh-b-note">
            {LANDING.searchNote}{' '}
            <Link className="lp-link" to={searchHref({ type: 'rent' })}>{LANDING.featuredAll}</Link>
          </p>
        </section>

        <section className={'pvh-b-story' + (PHOTOS.hero ? ' pvh-b-story-photo' : '')} aria-label="How Cuna started">
          {PHOTOS.hero && <img className="pvh-b-story-img" src={PHOTOS.hero.src} alt={PHOTOS.hero.alt} loading="lazy" />}
          <p className="lp-line pvh-story-line">Cuna was started by a New Yorker who thought finding a home should feel easier.</p>
        </section>
      </main>

      <SiteFooter />
    </div>
  )
}
