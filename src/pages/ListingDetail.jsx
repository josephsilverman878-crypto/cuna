import { useState, useEffect, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { hasPosterContact } from '../lib/posterContacts'
import { statusBadge, lastPriceChangeText, formatPriceDelta, withinDays } from '../lib/listingStatus'
import RequestTour from '../components/RequestTour'
import AskQuestion from '../components/AskQuestion'
import AskAboutListing from '../components/AskAboutListing'
import { AskCunaEntry } from '../components/chat/AskCunaLauncher'
import { useChat } from '../context/ChatContext'
import { CHAT_ENABLED, WEB_SEARCH_ENABLED } from '../lib/ai'
import { PageHeader, SignInLink } from '../components/shell'
import { Badge, Button, Celebration, EmptyState, Bone, IconButton } from '../components/ui'
import { formatOpenHouse } from '../lib/openHouses'
import FairHousingNotice from '../components/FairHousingNotice'
import ListingMap from '../components/ListingMap'
import NearbySubway from '../components/NearbySubway'
import CommuteCalculator from '../components/CommuteCalculator'
import ShareButton from '../components/ShareButton'
import VerifiedBadge from '../components/VerifiedBadge'
import ReportListing from '../components/ReportListing'
import SaleDetails from '../components/SaleDetails'
import ListingChips from '../components/listing/ListingChips'
import Gallery from '../components/listing/detail/Gallery'
import StickyActionBar from '../components/listing/detail/StickyActionBar'
import FactsGrid from '../components/listing/detail/FactsGrid'
import FeesSection from '../components/listing/detail/FeesSection'
import HistorySection, { listingHistory } from '../components/listing/detail/HistorySection'
import Fold from '../components/listing/detail/Fold'
import { isValidBbl } from '../lib/building'
import AgentCard from '../components/listing/detail/AgentCard'
import SafetyNote from '../components/listing/detail/SafetyNote'
import BuildingSection from '../components/listing/detail/BuildingSection'
import SimilarHomes from '../components/listing/detail/SimilarHomes'
import { isSale, priceText, propertyTypeLabel, money } from '../lib/listingTypes'
import { hasConcession, concessionText, netEffective } from '../lib/netEffective'
import { factsLine, locationLine } from '../lib/listingChips'
import { getMySwipe, setLiked } from '../lib/swipes'
import { recordView } from '../lib/stats'
import { recordView as recordRecentView } from '../lib/recentlyViewed'
import AddToCalendar from '../components/AddToCalendar'
import { icsFileName, openHouseEvent } from '../lib/calendarFile'
import { markFirst } from '../lib/firsts'
import { ROUTES, homePath } from '../lib/nav'
import { browserStorage, rememberTap, signUpDoor, takeTap } from '../lib/keepPlace'
import toast from 'react-hot-toast'
import { Heart, Home as HomeIcon, WifiOff } from 'lucide-react'
import '../styles/pages/listing.css'

// What the summary's facts line (factsLine(): type, beds, baths, size)
// already says, so the facts grid under it does not say it again.
const IN_SUMMARY_LINE = ['type', 'beds', 'baths', 'sqft']

// Why a visitor's tap went to sign-up, in Browse's words (Feed.jsx).
const ACCOUNT_REASON = {
  save: 'Sign up to save Cunas.',
  tour: 'Sign up to request a tour.',
  question: 'Sign up to ask a question.',
  report: 'Sign up to report a Cuna.',
}
// A signed-in account that posts listings tapped Save, tour or question.
// The same words for a rental and a sale: the account type is "posts
// listings", never "renter", so a buyer is never told it needs a renter account.
const POSTER_CANT = (what) => `Posting accounts can't ${what}`

// /listing/:id, the one public page for a home. It is what emails link to.
// Do not build a second listing view.
//
// Top to bottom: the header (the address, the heart, Share), photos (and
// the full-screen gallery they open), the price, facts, fees and total due
// at signing, amenities, description, the agent, Ask Cuna, then three
// sections that start closed (Fold.jsx; nothing inside loads until one is
// opened): getting around (map, subway, commute), the building, price
// history. Then the fair housing notice, the safety line and Report, and
// similar homes. Pinned along the bottom at every width: the bar with the
// address, the price, Message and Request a tour (StickyActionBar.jsx).
//
// The page owns the work; the pieces under src/components/listing/detail
// only draw. Saving goes through src/lib/swipes.js, and the ONE RequestTour
// modal is rendered here.

// Placeholder shapes in the layout that is coming.
function LoadingPage() {
  return (
    <div className="ld-page">
      <PageHeader title="Loading" />
      <div className="ld-wrap" role="status" aria-label="Loading this Cuna">
        <div className="skeleton ld-sk-photo" />
        <div className="ld-cols">
          <div className="ld-main ld-sk-main" aria-hidden="true">
            <Bone width="34%" height={30} />
            <Bone width="52%" />
            <Bone width="70%" />
            <div className="ld-facts">
              <div className="skeleton ld-fact-sk" /><div className="skeleton ld-fact-sk" /><div className="skeleton ld-fact-sk" /><div className="skeleton ld-fact-sk" />
            </div>
            <Bone /><Bone width="92%" /><Bone width="64%" />
          </div>
        </div>
      </div>
    </div>
  )
}

export default function ListingDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user, profile } = useAuth()
  const [listing, setListing] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [showTour, setShowTour] = useState(false)
  const [showQuestion, setShowQuestion] = useState(false)
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  const [justSaved, setJustSaved] = useState(false)
  const [party, setParty] = useState(false)
  const [showReport, setShowReport] = useState(false)

  useEffect(() => { fetchListing() }, [id, user]) // eslint-disable-line react-hooks/exhaustive-deps
  // A different home (from Similar homes or Past listings) starts at the top.
  useEffect(() => { window.scrollTo(0, 0) }, [id])

  // The tab names the home: its address and price, never a person.
  useEffect(() => {
    if (listing?.address) document.title = `${listing.address}, ${priceText(listing)} | Cuna`
  }, [listing?.id, listing?.address, listing?.price]) // eslint-disable-line react-hooks/exhaustive-deps

  // Ask Cuna opens on this page knowing which listing is on screen.
  const chat = useChat()
  useEffect(() => {
    if (!CHAT_ENABLED || !listing?.id) return
    chat.setListing({ id: listing.id, address: listing.address })
    return () => chat.setListing(null)
  }, [listing?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  function handleReport() {
    if (!user) { requireAccount('report'); return }
    setShowReport(true)
  }

  async function fetchListing() {
    setLoading(true)
    setLoadError(false)
    // get_listing_public() returns ONE listing by id in ANY status, with the
    // public columns plus days_on_market, last_price_change and the poster's
    // contact. The table itself only shows active and in-contract rows to the
    // public, so this page must not read the table directly.
    const { data, error } = await supabase.rpc('get_listing_public', { p_id: id })
    if (error || !data) {
      if (error) console.error('get_listing_public failed:', error)
      // An error is not the same as "this home is gone": say which, and
      // offer to try again when it was the connection or the database.
      setLoadError(Boolean(error))
      setListing(null)
      setLoading(false)
      return
    }

    // RequestTour and hasPosterContact read listing.profiles.{name,email,phone}.
    const withContacts = { ...data, profiles: data.poster?.email ? data.poster : null }

    // The owner looking at their own listing: their own profile is the
    // authoritative contact, and it keeps the block even if the view lags.
    const isOwner = user && data.poster_id === user.id
    if (isOwner && !withContacts.profiles && profile) {
      withContacts.profiles = { name: profile.name, email: profile.email, phone: profile.phone }
    }

    setListing(withContacts)
    setLoading(false)

    // One view per visitor per New York day, keyed by an anonymous session
    // string (src/lib/stats.js). The poster's own visits are not counted.
    if (!isOwner) recordView(id).then(({ error }) => { if (error) console.error('record_listing_view failed:', error) })
    // Recently viewed on Saved: this listing's id, in this browser only
    // (src/lib/recentlyViewed.js). Signed out counts too (for that tab only);
    // it moves into the account at a sign-in in the same tab. Signed in, only
    // a renter's views count: while the profile is still loading the role is
    // unknown, so nothing is recorded rather than a poster's view by mistake.
    if (!isOwner && (!user || profile?.role === 'renter')) recordRecentView(user?.id || null, data.id)

    if (user) {
      const { data: swipe } = await getMySwipe(user.id, id)
      setSaved(swipe?.liked === true)
    } else {
      setSaved(false)
    }
  }

  // A visitor tapped something that needs an account. The tap is remembered
  // in this browser (src/lib/keepPlace.js) and they go to Create account,
  // or to Sign in when this browser has had an account. When they are back
  // on this page, the effect below opens the same thing again.
  // A short line says why first, as on Browse (Feed.jsx).
  function requireAccount(action) {
    const here = '/listing/' + id
    if (action) rememberTap(browserStorage(), { path: here, action, id: String(id) })
    if (ACCOUNT_REASON[action]) toast(ACCOUNT_REASON[action])
    navigate(signUpDoor(here))
  }

  // Back from creating an account or signing in: open what was tapped. It
  // only opens a form (each still waits for its own Send); a save is the
  // renter's own private row. An action in the address bar does nothing:
  // only a tap this browser remembered counts. Report is open to any
  // account (handleReport), so it reopens for any role; the other three are
  // a renter's only.
  const reopened = useRef('')
  useEffect(() => {
    if (!user || !profile?.role || !listing || String(listing.id) !== String(id)) return
    if (reopened.current === id) return
    reopened.current = id
    const actions = profile.role === 'renter' ? ['tour', 'question', 'save', 'report'] : ['report']
    const tap = takeTap(browserStorage(), '/listing/' + id, { actions, id: String(id) })
    if (!tap) return
    if (tap.action === 'report') setShowReport(true)
    else if (tap.action === 'tour') handleRequestTour()
    else if (tap.action === 'question') handleAskQuestion()
    else if (tap.action === 'save') saveAfterSignUp()
  }, [user?.id, profile?.role, listing?.id, id]) // eslint-disable-line react-hooks/exhaustive-deps

  async function saveAfterSignUp() {
    const { error } = await setLiked(user.id, id, true)
    if (error) { console.error('Save failed:', error); toast.error("Couldn't save this Cuna. Try again."); return }
    setSaved(true)
    setJustSaved(true)
    markFirst(user.id, 'first_save')
    toast.success('Saved. Find it under Saved.')
  }

  // The heart saves and unsaves. Both go through setLiked() in
  // src/lib/swipes.js, which is an upsert of `liked` alone: unsaving is
  // setLiked(..., false), never a delete, so a hide the renter set elsewhere
  // survives (`hidden` is deliberately not passed either way). An upsert also
  // means two fast taps cannot race into a UNIQUE(renter_id, listing_id) error.
  async function handleToggleSave() {
    if (!user) { requireAccount('save'); return }
    if (profile?.role !== 'renter') { toast.error(POSTER_CANT('save Cunas')); return }
    if (saving) return
    const next = !saved
    setSaving(true)
    try {
      const { error } = await setLiked(user.id, id, next)
      if (error) throw error
      setSaved(next)
      if (next) {
        setJustSaved(true)
        if (markFirst(user.id, 'first_save')) {
          setParty(true)
          toast.success('First Cuna saved. Find it under Saved.')
        } else {
          toast.success('Saved. Find it under Saved.')
        }
      } else {
        setJustSaved(false)
        toast.success('Removed from Saved')
      }
    } catch (err) {
      console.error('Save failed:', err)
      toast.error(next ? "Couldn't save this Cuna. Try again." : "Couldn't remove this Cuna from Saved. Try again.")
    } finally {
      setSaving(false)
    }
  }

  // A tour needs a reachable poster. api/send-inquiry.js sends nothing for a
  // listing whose poster has no address, so the button is disabled rather than letting the renter
  // fill the whole form and then fail on submit. Status is NOT a condition:
  // tour requests stay on in every status (rented, off-market, de-listed).
  const canRequestTour = hasPosterContact(listing)

  function handleRequestTour() {
    if (!user) { requireAccount('tour'); return }
    if (profile?.role !== 'renter') { toast.error(POSTER_CANT('request tours')); return }
    if (!canRequestTour) { toast.error("The agent for this Cuna can't be reached right now"); return }
    setShowTour(true)
  }

  // Same gates as a tour: signed in, renter, reachable agent. Any status.
  function handleAskQuestion() {
    if (!user) { requireAccount('question'); return }
    if (profile?.role !== 'renter') { toast.error(POSTER_CANT('ask questions')); return }
    if (!canRequestTour) { toast.error("The agent for this Cuna can't be reached right now"); return }
    setShowQuestion(true)
  }

  if (loading) return <LoadingPage />

  if (!listing) return (
    <div className="ld-page">
      <PageHeader title="Cuna" />
      <div className="ld-gone">
        {loadError ? (
          <EmptyState icon={WifiOff} tone="alert" title="Couldn't load this Cuna" text="Check your connection.">
            <Button onClick={fetchListing}>Try again</Button>
            <Button variant="secondary" onClick={() => navigate(homePath(profile?.role, CHAT_ENABLED))}>Go home</Button>
          </EmptyState>
        ) : (
          <EmptyState icon={HomeIcon} tone="quiet" title="No longer available" text="Rented, sold or taken down.">
            {/* Browse is open to everyone, signed in or not, and comes first, as on the "page not found" screen. */}
            <Button onClick={() => navigate(ROUTES.browse)}>Browse Cunas</Button>
            {CHAT_ENABLED && <Button variant="secondary" onClick={() => navigate(ROUTES.ask)}>Ask Cuna</Button>}
          </EmptyState>
        )}
      </div>
    </div>
  )

  const sale = isSale(listing)
  const isOwner = Boolean(user && listing.poster_id === user.id)
  // 'other' only once the profile says so: while it is still loading, a
  // signed-in person keeps the buttons (the handlers above check the role).
  const viewer = !user ? 'visitor' : profile && profile.role !== 'renter' ? 'other' : 'renter'
  const where = locationLine(listing)
  const facts = factsLine(listing)
  const change = listing.last_price_change
  // A recent price cut is one of the chips below; a recent rise is said here.
  const rise = change && Number(change.amount) > 0 && withinDays(change.date, 30) ? formatPriceDelta(change.amount) : ''
  const status = statusBadge(listing)
  const nextOpenHouse = listing.open_houses?.[0] || null
  const loginHref = ROUTES.login + '?next=' + encodeURIComponent('/listing/' + id)
  // A home with no readable price shows no price line, never a dash.
  const hasPrice = listing.price !== null && listing.price !== undefined && listing.price !== '' && Number.isFinite(Number(listing.price))
  // The stored figure when the row carries it, otherwise the same sum worked out here.
  const net = listing.net_effective_price ?? netEffective(listing.price, listing.months_free, listing.lease_term_months)

  return (
    <div className="ld-page">
      <PageHeader
        title={listing.address || 'A Cuna'}
        right={(
          <>
            {!user && <SignInLink to={loginHref} className="btn-sm" />}
            {/* The heart: a private save (handleToggleSave). A posting account cannot save, so it has none. */}
            {viewer !== 'other' && (
              <IconButton
                icon={Heart} label="Save this Cuna" title={saved ? 'Saved. Press to remove' : 'Save this Cuna'}
                aria-pressed={saved ? 'true' : 'false'}
                className={['ld-save', saved && 'is-saved', justSaved && 'is-pop'].filter(Boolean).join(' ')}
                onClick={handleToggleSave} disabled={saving}
              />
            )}
            <ShareButton
              title={`${listing.address} on Cuna`}
              text={[priceText(listing), facts, listing.neighborhood || listing.city].filter(Boolean).join(' · ')}
              label="Share this Cuna"
            />
          </>
        )}
      />

      <div className="ld-wrap">
        <Gallery listing={listing} />

        <div className="ld-cols">
          {/* First in the page so the keyboard reaches the actions early;
              the stylesheet pins it along the bottom at every width. */}
          <aside className="ld-side">
            <StickyActionBar
              listing={listing} viewer={viewer} isOwner={isOwner}
              canRequestTour={canRequestTour} onRequestTour={handleRequestTour} onAskQuestion={handleAskQuestion}
            />
          </aside>

          <div className="ld-main">
            <section className="ld-section ld-summary" aria-label="Price and address">
              <div className="ld-price-row">
                {hasPrice && <span className="ld-price">{priceText(listing)}</span>}
                {sale && <Badge tone="brand">For sale{propertyTypeLabel(listing.property_type) ? ` · ${propertyTypeLabel(listing.property_type)}` : ''}</Badge>}
                {rise && (
                  <Badge tone="warning">
                    <span aria-hidden="true">{rise}</span>
                    <span className="sr-only">Price change: {lastPriceChangeText(change)}</span>
                  </Badge>
                )}
                {status && <Badge>{status}</Badge>}
              </div>
              {hasConcession(listing) && (
                <p className="ld-net">
                  <strong>{money(net)}/mo net effective</strong>
                  <span> · {concessionText(listing)}. You pay the gross rent above in each month you're charged.</span>
                </p>
              )}
              {facts && <p className="ld-facts-line">{facts}</p>}
              {/* The address is the page title above; this line only says where. */}
              {where && <p className="ld-where">{where}</p>}
              <div className="ld-flags">
                <VerifiedBadge listingId={listing.id} />
                <ListingChips listing={listing} extras={{ nextOpenHouse, priceChange: change }} max={4} />
              </div>
            </section>

            <section className="ld-section" aria-label="Facts">
              <FactsGrid listing={listing} omit={facts ? IN_SUMMARY_LINE : undefined} />
            </section>

            {listing.open_houses?.length > 0 && (
              <section className="ld-section">
                <h2 className="heading ld-h">Open houses</h2>
                <ul className="ld-openhouses">
                  {listing.open_houses.map(oh => (
                    <li key={oh.id} className="ld-openhouse">
                      <span>{formatOpenHouse(oh.starts_at, oh.ends_at)}</span>
                      <AddToCalendar
                        events={[openHouseEvent(listing, oh, window.location.origin)]}
                        fileName={icsFileName('open-house', listing)}
                        label={`Add the open house on ${formatOpenHouse(oh.starts_at, oh.ends_at)} to your calendar`}
                      />
                    </li>
                  ))}
                </ul>
                <p className="ld-fine">Times are New York time. No appointment needed.</p>
              </section>
            )}

            <section className="ld-section">
              {sale ? <SaleDetails listing={listing} /> : <FeesSection listing={listing} />}
            </section>

            {listing.amenities?.length > 0 && (
              <section className="ld-section">
                <h2 className="heading ld-h">Amenities</h2>
                <ul className="ld-amenities">
                  {listing.amenities.map(a => <li key={a}>{a}</li>)}
                </ul>
              </section>
            )}

            {listing.description && (
              <section className="ld-section">
                <h2 className="heading ld-h">About this Cuna</h2>
                <p className="ld-description">{listing.description}</p>
              </section>
            )}

            {listing.poster?.name && (
              <section className="ld-section">
                <AgentCard posterId={listing.poster_id} name={listing.poster.name} listingId={listing.id} />
              </section>
            )}

            <section className="ld-section ld-ask">
              {CHAT_ENABLED ? (
                <AskCunaEntry
                  plain
                  title="Ask about this Cuna"
                  text={'Answers come from this Cuna and nearby subway stations.' + (WEB_SEARCH_ENABLED ? ' Cuna may also search the web and link its sources.' : '')}
                  placeholder="Are cats allowed? What are the fees?"
                  suggestions={['What does it cost to move in?', 'Which subway stations are nearby?']}
                  listingId={listing.id}
                />
              ) : (
                <AskAboutListing listingId={listing.id} onAskAgent={handleAskQuestion} />
              )}
            </section>

            {Number.isFinite(listing.lat) && Number.isFinite(listing.lng) && (
              <section className="ld-section ld-section-fold">
                <Fold title="Getting around">
                  <ListingMap lat={listing.lat} lng={listing.lng} neighborhoodId={listing.neighborhood_id} neighborhoodName={listing.neighborhood_id ? listing.neighborhood : null} address={listing.address} />
                  <NearbySubway lat={listing.lat} lng={listing.lng} />
                  <CommuteCalculator lat={listing.lat} lng={listing.lng} />
                </Fold>
              </section>
            )}

            {/* A home with no tax lot on record has no building facts: only
                its past listings by address, which draw nothing when there are none. */}
            {isValidBbl(listing.bbl) ? (
              <section className="ld-section ld-section-fold">
                <Fold title="The building">
                  <BuildingSection bare bbl={listing.bbl} address={listing.address} listingId={listing.id} sale={sale} propertyType={listing.property_type} />
                </Fold>
              </section>
            ) : (
              <section className="ld-section ld-section-quiet">
                <BuildingSection bbl={listing.bbl} address={listing.address} listingId={listing.id} sale={sale} propertyType={listing.property_type} />
              </section>
            )}

            {/* "Listed on Cuna" alone is already the "On Cuna" fact: no fold for it. */}
            {listingHistory(listing).length > 1 && (
              <section className="ld-section ld-section-fold">
                <Fold title="Price history">
                  <HistorySection bare listing={listing} />
                </Fold>
              </section>
            )}

            <section className="ld-section ld-foot" aria-label="Fair housing and reporting">
              <FairHousingNotice plain />
              {!isOwner && <SafetyNote onReport={handleReport} />}
            </section>
          </div>
        </div>

        <SimilarHomes listing={listing} canBrowse />
      </div>

      {/* The page owns the ONE tour request modal. */}
      {showTour && (
        <RequestTour listing={listing} onClose={() => setShowTour(false)} />
      )}
      {showQuestion && (
        <AskQuestion listing={listing} onClose={() => setShowQuestion(false)} />
      )}
      {showReport && user && (
        <ReportListing listing={listing} userId={user.id} onClose={() => setShowReport(false)} />
      )}
      <Celebration active={party} onDone={() => setParty(false)} />
    </div>
  )
}
