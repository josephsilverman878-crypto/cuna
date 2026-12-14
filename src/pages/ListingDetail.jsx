import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { PageSkeleton } from '../components/Skeleton'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { hasPosterContact } from '../lib/posterContacts'
import { statusBadge, availabilityBox, lastPriceChangeText, formatPriceDelta, withinDays } from '../lib/listingStatus'
import RequestTour from '../components/RequestTour'
import AskQuestion from '../components/AskQuestion'
import MessageButton from '../components/MessageButton'
import { MESSAGING_ON } from '../lib/messaging'
import AskAboutListing from '../components/AskAboutListing'
import { AskCunaEntry } from '../components/chat/AskCunaLauncher'
import { useChat } from '../context/ChatContext'
import { CHAT_ENABLED } from '../lib/ai'
import NotificationBell from '../components/NotificationBell'
import { useBottomBarRef } from '../components/shell/ShellContext'
import { formatOpenHouse } from '../lib/openHouses'
import FairHousingNotice from '../components/FairHousingNotice'
import ListingMap from '../components/ListingMap'
import NearbySubway from '../components/NearbySubway'
import CommuteCalculator from '../components/CommuteCalculator'
import ListingMedia from '../components/ListingMedia'
import ShareButton from '../components/ShareButton'
import VerifiedBadge from '../components/VerifiedBadge'
import ReportListing from '../components/ReportListing'
import SaleDetails from '../components/SaleDetails'
import RecordedSales from '../components/RecordedSales'
import PastListings from '../components/PastListings'
import { isSale, priceText, propertyTypeLabel } from '../lib/listingTypes'
import { hasConcession, concessionText } from '../lib/netEffective'
import { petsPolicyLabel } from '../lib/petsPolicy'
import { getMySwipe, setLiked } from '../lib/swipes'
import { recordView } from '../lib/stats'
import toast from 'react-hot-toast'
import { MapPin, BedDouble, Bath, Maximize2, ChevronLeft, ChevronRight, Heart, CalendarDays, Clock, TrendingUp, MessageCircle, CalendarClock, Flag, BadgeCheck, Building2, Home as HomeIcon } from 'lucide-react'
import EmptyState from '../components/EmptyState'

export default function ListingDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user, profile } = useAuth()
  const [listing, setListing] = useState(null)
  const [loading, setLoading] = useState(true)
  const [photoIndex, setPhotoIndex] = useState(0)
  const [showTour, setShowTour] = useState(false)
  const [showQuestion, setShowQuestion] = useState(false)
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  const [showReport, setShowReport] = useState(false)

  useEffect(() => { fetchListing() }, [id, user])

  // Ask Cuna opens on this page knowing which listing is on screen.
  const chat = useChat()
  // The shell lifts the floating Ask Cuna button above this page's action bar.
  const barRef = useBottomBarRef()
  useEffect(() => {
    if (!CHAT_ENABLED || !listing?.id) return
    chat.setListing({ id: listing.id, address: listing.address })
    return () => chat.setListing(null)
  }, [listing?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  function handleReport() {
    if (!user) { requireLogin(); return }
    setShowReport(true)
  }

  async function fetchListing() {
    setLoading(true)
    // get_listing_public() returns ONE listing by id in ANY status, with the
    // public columns plus days_on_market, last_price_change and the poster's
    // contact. The table itself only shows active and in-contract rows to the
    // public, so this page must not read the table directly.
    const { data, error } = await supabase.rpc('get_listing_public', { p_id: id })
    if (error || !data) {
      if (error) console.error('get_listing_public failed:', error)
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

    if (user) {
      const { data: swipe } = await getMySwipe(user.id, id)
      setSaved(swipe?.liked === true)
    }
  }

  function requireLogin() {
    navigate('/login?next=' + encodeURIComponent('/listing/' + id))
  }

  async function handleSave() {
    if (!user) { requireLogin(); return }
    if (profile?.role !== 'renter') { toast.error('Only renter accounts can save listings'); return }
    setSaving(true)
    try {
      // upsert rather than check-then-act: two fast taps could both see no row
      // and race into a UNIQUE(renter_id, listing_id) violation. `hidden` is
      // deliberately not passed, so a hide the renter set elsewhere survives.
      const { error } = await setLiked(user.id, id, true)
      if (error) throw error
      setSaved(true)
      toast.success('Saved to your liked listings')
    } catch (err) {
      console.error('Save failed:', err)
      toast.error(err.message || 'Could not save')
    } finally {
      setSaving(false)
    }
  }

  // A tour needs a reachable poster. api/send-inquiry.js rejects a payload with
  // no posterEmail, so the button is disabled rather than letting the renter
  // fill the whole form and then fail on submit. Status is NOT a condition:
  // tour requests stay on in every status (rented, off-market, de-listed).
  const canRequestTour = hasPosterContact(listing)

  function handleRequestTour() {
    if (!user) { requireLogin(); return }
    if (profile?.role !== 'renter') { toast.error('Only renter accounts can request tours'); return }
    if (!canRequestTour) { toast.error('The agent for this listing cannot be reached right now'); return }
    setShowTour(true)
  }

  // Same gates as a tour: signed in, renter, reachable agent. Any status.
  function handleAskQuestion() {
    if (!user) { requireLogin(); return }
    if (profile?.role !== 'renter') { toast.error('Only renter accounts can ask questions'); return }
    if (!canRequestTour) { toast.error('The agent for this listing cannot be reached right now'); return }
    setShowQuestion(true)
  }

  function totalDueAtSigning(l) {
    if (!l) return 0
    const other = (l.other_fees || []).reduce((sum, f) => sum + (parseInt(f.amount) || 0), 0)
    return (l.price || 0) + (l.security_deposit || 0) + (l.application_fee || 0) + (l.move_in_fee || 0) + other
  }

  if (loading) return <PageSkeleton photo count={1} maxWidth="680px" />

  if (!listing) return (
    <div className="center" style={{ height: '100dvh', padding: '0 24px' }}>
      <EmptyState icon={HomeIcon} tone="quiet" title="This listing is no longer available" text="It may have been rented, sold or taken down.">
        <button className="btn-primary" onClick={() => navigate('/')}>Go to Cuna</button>
      </EmptyState>
    </div>
  )

  const photos = listing.photos?.length > 0
    ? listing.photos
    : ['https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?w=600&q=80']

  return (
    <div style={{ minHeight: '100dvh', background: 'var(--sand)', paddingBottom: '170px' }}>
      <div className="bar-center" style={{
        background: 'var(--white)', borderBottom: '1px solid var(--sand-dark)',
        padding: '14px 24px', position: 'sticky', top: 0, zIndex: 50,
        display: 'flex', alignItems: 'center', gap: '12px',
      }}>
        <button onClick={() => navigate(-1)} style={{
          background: 'none', border: 'none', cursor: 'pointer', color: 'var(--warm-gray)', display: 'flex',
        }}>
          <ChevronLeft size={22} />
        </button>
        <span style={{ fontFamily: 'var(--font-display)', fontSize: '22px', fontWeight: 600, color: 'var(--terracotta)', flex: 1 }}>
          cuna
        </span>
        <ShareButton
          title={`${listing.address} on Cuna`}
          text={`${priceText(listing)} · ${listing.bedrooms} bed · ${listing.neighborhood || listing.city}`}
          label="Share this listing"
        />
        <NotificationBell />
      </div>

      <div style={{ maxWidth: '680px', margin: '0 auto', padding: '24px' }}>
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ position: 'relative', height: '320px', background: 'var(--sand-dark)' }}>
            <img
              src={photos[photoIndex]}
              alt="Listing"
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              onError={e => { e.target.src = 'https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?w=600&q=80' }}
            />
            {photos.length > 1 && (
              <>
                <button onClick={() => setPhotoIndex(i => Math.max(0, i - 1))} style={{
                  position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)',
                  background: 'rgba(255,255,255,0.85)', border: 'none', borderRadius: '50%',
                  width: '34px', height: '34px', display: 'flex', alignItems: 'center', justifyContent: 'center',
                  cursor: 'pointer', opacity: photoIndex === 0 ? 0.3 : 1,
                }}>
                  <ChevronLeft size={18} />
                </button>
                <button onClick={() => setPhotoIndex(i => Math.min(photos.length - 1, i + 1))} style={{
                  position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)',
                  background: 'rgba(255,255,255,0.85)', border: 'none', borderRadius: '50%',
                  width: '34px', height: '34px', display: 'flex', alignItems: 'center', justifyContent: 'center',
                  cursor: 'pointer', opacity: photoIndex === photos.length - 1 ? 0.3 : 1,
                }}>
                  <ChevronRight size={18} />
                </button>
                <div style={{
                  position: 'absolute', bottom: '12px', left: '50%', transform: 'translateX(-50%)',
                  background: 'rgba(0,0,0,0.5)', color: 'white', fontSize: '12px',
                  padding: '3px 10px', borderRadius: '12px',
                }}>
                  {photoIndex + 1} / {photos.length}
                </div>
              </>
            )}
          </div>

          <div style={{
            display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1px',
            background: 'var(--sand-dark)', borderBottom: '1px solid var(--sand-dark)',
          }}>
            {[
              { icon: CalendarDays, ...availabilityBox(listing) },
              { icon: Clock, label: 'Days on market', value: `${listing.days_on_market ?? 0} ${listing.days_on_market === 1 ? 'day' : 'days'}` },
              { icon: TrendingUp, label: 'Last price change', value: lastPriceChangeText(listing.last_price_change) },
            ].map(box => (
              <div key={box.label} style={{ background: 'var(--white)', padding: '12px 10px', textAlign: 'center' }}>
                <div style={{ display: 'flex', justifyContent: 'center', gap: '5px', alignItems: 'center', fontSize: '11px', color: 'var(--warm-gray)' }}>
                  <box.icon size={12} /> {box.label}
                </div>
                <div style={{ fontSize: '13px', fontWeight: 600, marginTop: '4px', color: 'var(--charcoal)', lineHeight: 1.3 }}>
                  {box.value}
                </div>
              </div>
            ))}
          </div>

          <div style={{ padding: '24px' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', flexWrap: 'wrap' }}>
              <div style={{
                fontFamily: 'var(--font-display)', fontSize: '30px', fontWeight: 600, color: 'var(--terracotta)',
              }}>
                ${listing.price?.toLocaleString()}{!isSale(listing) && <span style={{ fontSize: '16px', color: 'var(--warm-gray)' }}>/mo</span>}
              </div>
              {isSale(listing) && (
                <span style={{ fontSize: '12px', fontWeight: 600, padding: '3px 9px', borderRadius: '12px', background: 'rgba(196,113,74,0.12)', color: 'var(--terracotta)' }}>
                  For sale{propertyTypeLabel(listing.property_type) ? ` · ${propertyTypeLabel(listing.property_type)}` : ''}
                </span>
              )}
              {listing.last_price_change && withinDays(listing.last_price_change.date, 30) && formatPriceDelta(listing.last_price_change.amount) && (
                <span
                  title={lastPriceChangeText(listing.last_price_change)}
                  style={{
                    fontSize: '12px', fontWeight: 600, padding: '3px 9px', borderRadius: '12px',
                    background: Number(listing.last_price_change.amount) < 0 ? 'rgba(76,175,125,0.15)' : 'rgba(180,74,54,0.12)',
                    color: Number(listing.last_price_change.amount) < 0 ? 'var(--like-green)' : 'var(--terracotta)',
                  }}
                >
                  {formatPriceDelta(listing.last_price_change.amount)}
                </span>
              )}
            </div>
            {hasConcession(listing) && (
              <div style={{ marginTop: '4px', fontSize: '14px', color: 'var(--charcoal-soft)', lineHeight: 1.5 }}>
                <strong style={{ color: 'var(--like-green)' }}>${Number(listing.net_effective_price).toLocaleString()}/mo net effective</strong>
                <span style={{ color: 'var(--warm-gray)' }}> · {concessionText(listing)}. The gross rent above is what you pay each month you are charged.</span>
              </div>
            )}
            {statusBadge(listing) && (
              <div style={{
                display: 'inline-block', marginTop: '6px', padding: '4px 10px', borderRadius: '12px',
                background: 'rgba(155,142,136,0.15)', color: 'var(--warm-gray)', fontSize: '12px', fontWeight: 600,
              }}>
                {statusBadge(listing)}
              </div>
            )}
            <h1 style={{ fontFamily: 'var(--font-display)', fontSize: '24px', fontWeight: 600, margin: '6px 0 4px' }}>
              {listing.address}
            </h1>
            <VerifiedBadge listingId={listing.id} style={{ marginBottom: '6px' }} />
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', color: 'var(--warm-gray)' }}>
              <MapPin size={14} />
              <span style={{ fontSize: '14px' }}>
                {listing.neighborhood ? listing.neighborhood + ', ' : ''}{listing.city}, {listing.state}
              </span>
            </div>

            <div style={{
              display: 'flex', gap: '18px', margin: '18px 0', padding: '14px 0',
              borderTop: '1px solid var(--sand-dark)', borderBottom: '1px solid var(--sand-dark)',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--charcoal-soft)' }}>
                <BedDouble size={17} />
                <span style={{ fontSize: '15px', fontWeight: 500 }}>{listing.bedrooms} bed</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--charcoal-soft)' }}>
                <Bath size={17} />
                <span style={{ fontSize: '15px', fontWeight: 500 }}>{listing.bathrooms} bath</span>
              </div>
              {listing.sqft && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--charcoal-soft)' }}>
                  <Maximize2 size={17} />
                  <span style={{ fontSize: '15px', fontWeight: 500 }}>{listing.sqft?.toLocaleString()} sqft</span>
                </div>
              )}
            </div>

            {listing.description && (
              <p style={{ fontSize: '15px', color: 'var(--charcoal-soft)', lineHeight: 1.7, marginBottom: '20px' }}>
                {listing.description}
              </p>
            )}

            <ListingMedia floorPlans={listing.floor_plans} videoUrl={listing.video_url} tour3dUrl={listing.tour_3d_url} />

            {petsPolicyLabel(listing.pets_policy) && (
              <div style={{ marginBottom: '20px' }}>
                <p style={{ fontSize: '14px', fontWeight: 600, marginBottom: '8px' }}>Pets</p>
                <span className="tag">🐾 {petsPolicyLabel(listing.pets_policy)}</span>
              </div>
            )}

            {listing.open_houses?.length > 0 && (
              <div style={{ marginBottom: '20px' }}>
                <p style={{ fontSize: '14px', fontWeight: 600, marginBottom: '8px' }}>Open houses</p>
                <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {listing.open_houses.map(oh => (
                    <li key={oh.id} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '14px', color: 'var(--charcoal)' }}>
                      <CalendarClock size={15} color="var(--terracotta)" />
                      <span>{formatOpenHouse(oh.starts_at, oh.ends_at)}</span>
                    </li>
                  ))}
                </ul>
                <p style={{ fontSize: '12px', color: 'var(--warm-gray)', margin: '8px 0 0' }}>Times are New York time. No appointment needed.</p>
              </div>
            )}

            {listing.amenities?.length > 0 && (
              <div style={{ marginBottom: '20px' }}>
                <p style={{ fontSize: '14px', fontWeight: 600, marginBottom: '8px' }}>Amenities</p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {listing.amenities.map(a => <span key={a} className="tag">{a}</span>)}
                </div>
              </div>
            )}

            <ListingMap lat={listing.lat} lng={listing.lng} neighborhoodId={listing.neighborhood_id} neighborhoodName={listing.neighborhood_id ? listing.neighborhood : null} address={listing.address} />
            <NearbySubway lat={listing.lat} lng={listing.lng} />
            <CommuteCalculator lat={listing.lat} lng={listing.lng} />
            {CHAT_ENABLED ? (
              <AskCunaEntry
                title="Ask Cuna about this home"
                text="Answers come from this listing's details and the subway stations near it. If those do not cover your question, Cuna may search the web and link its sources."
                placeholder="Are cats allowed? What are the fees?"
                suggestions={['What does it cost to move in?', 'Which subway stations are nearby?']}
                listingId={listing.id}
              />
            ) : (
              <AskAboutListing listingId={listing.id} onAskAgent={handleAskQuestion} />
            )}

            {isSale(listing) && <SaleDetails listing={listing} />}
            {isSale(listing) && <RecordedSales bbl={listing.bbl} propertyType={listing.property_type} />}
            <PastListings bbl={listing.bbl} address={listing.address} excludeId={listing.id} />

            {!isSale(listing) && (<>
            <div style={{
              background: 'rgba(180,74,54,0.06)', border: '1px solid rgba(180,74,54,0.2)',
              borderRadius: '10px', padding: '12px 14px', marginBottom: '18px',
            }}>
              <p style={{ fontSize: '12px', lineHeight: 1.5, margin: 0 }}>
                Under the FARE Act, you can't be charged a broker fee unless you hired the broker yourself.
              </p>
            </div>

            <p style={{ fontSize: '16px', fontWeight: 600, marginBottom: '10px' }}>Costs & fees</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px' }}>
                <span style={{ color: 'var(--warm-gray)' }}>Monthly rent (gross)</span>
                <span style={{ fontWeight: 500 }}>${listing.price?.toLocaleString()}</span>
              </div>
              {hasConcession(listing) && (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px' }}>
                    <span style={{ color: 'var(--warm-gray)' }}>Lease term</span>
                    <span style={{ fontWeight: 500 }}>{listing.lease_term_months} months, {Number(listing.months_free)} free</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px' }}>
                    <span style={{ color: 'var(--warm-gray)' }}>Net effective rent</span>
                    <span style={{ fontWeight: 500, color: 'var(--like-green)' }}>${Number(listing.net_effective_price).toLocaleString()}/mo</span>
                  </div>
                </>
              )}
              {listing.security_deposit > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px' }}>
                  <span style={{ color: 'var(--warm-gray)' }}>Security deposit</span>
                  <span style={{ fontWeight: 500 }}>${listing.security_deposit.toLocaleString()}</span>
                </div>
              )}
              {listing.application_fee > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px' }}>
                  <span style={{ color: 'var(--warm-gray)' }}>Application fee</span>
                  <span style={{ fontWeight: 500 }}>${listing.application_fee.toLocaleString()}</span>
                </div>
              )}
              {listing.move_in_fee > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px' }}>
                  <span style={{ color: 'var(--warm-gray)' }}>Move-in fee</span>
                  <span style={{ fontWeight: 500 }}>${listing.move_in_fee.toLocaleString()}</span>
                </div>
              )}
              {(listing.other_fees || []).map((f, i) => (
                <div key={i} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px' }}>
                  <span style={{ color: 'var(--warm-gray)' }}>{f.description}</span>
                  <span style={{ fontWeight: 500 }}>${parseInt(f.amount || 0).toLocaleString()}</span>
                </div>
              ))}
              <div style={{
                display: 'flex', justifyContent: 'space-between', fontSize: '15px',
                paddingTop: '10px', borderTop: '1px solid var(--sand-dark)', fontWeight: 700,
              }}>
                <span>Total due at signing</span>
                <span style={{ color: 'var(--terracotta)' }}>${totalDueAtSigning(listing).toLocaleString()}</span>
              </div>
            </div>
            </>)}
          </div>
        </div>

        {listing.bbl && (
          <button type="button" onClick={() => navigate('/building/' + listing.bbl)} className="btn-ghost" style={{
            marginTop: '16px', fontSize: '13px', padding: '9px 14px', display: 'inline-flex', alignItems: 'center', gap: '6px',
          }}>
            <Building2 size={14} /> See the building: facts, other homes in it, recorded sales
          </button>
        )}

        {listing.poster?.name && (
          <button type="button" onClick={() => navigate('/agent/' + listing.poster_id)} className="card" style={{
            marginTop: '16px', padding: '14px 16px', display: 'flex', alignItems: 'center', gap: '12px', width: '100%',
            textAlign: 'left', cursor: 'pointer', border: 'none',
          }}>
            <div style={{
              width: '44px', height: '44px', borderRadius: '50%', background: 'var(--terracotta)', color: 'white', flexShrink: 0,
              display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'var(--font-display)', fontSize: '18px', fontWeight: 600,
            }}>
              {listing.poster.name.split(' ').map(w => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase()}
            </div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontSize: '12px', color: 'var(--warm-gray)' }}>Listed by</div>
              <div style={{ fontWeight: 600, fontSize: '15px', display: 'flex', alignItems: 'center', gap: '5px' }}>
                {listing.poster.name} <BadgeCheck size={14} color="var(--like-green)" />
              </div>
            </div>
            <ChevronRight size={18} color="var(--warm-gray)" />
          </button>
        )}

        <div style={{ marginTop: '16px' }}>
          <FairHousingNotice />
        </div>

        {!(user && listing.poster_id === user.id) && (
          <div style={{ textAlign: 'center', marginTop: '14px' }}>
            <button type="button" onClick={handleReport} style={{
              background: 'none', border: 'none', cursor: 'pointer', color: 'var(--warm-gray)', fontSize: '13px',
              display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '6px 10px',
            }}>
              <Flag size={14} /> Report this listing
            </button>
          </div>
        )}
      </div>

      <div ref={barRef} className="bar-center" style={{
        position: 'fixed', bottom: 0, left: 0, right: 0,
        background: 'var(--white)', borderTop: '1px solid var(--sand-dark)',
        padding: '12px 24px', display: 'flex', flexWrap: 'wrap', gap: '12px', zIndex: 99,
      }}>
        <button
          onClick={handleSave}
          disabled={saving || saved}
          style={{
            flex: 1, padding: '14px', borderRadius: '12px', fontWeight: 600, fontSize: '15px',
            cursor: saved ? 'default' : 'pointer',
            background: saved ? 'rgba(76,175,125,0.12)' : 'var(--sand)',
            border: 'none',
            color: saved ? 'var(--like-green)' : 'var(--charcoal)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
            opacity: saving ? 0.7 : 1,
          }}
        >
          <Heart size={16} />
          {saved ? 'Saved' : saving ? 'Saving…' : 'Save'}
        </button>
        <button
          className="btn-primary"
          onClick={handleRequestTour}
          disabled={!canRequestTour}
          title={canRequestTour ? undefined : 'The agent for this listing cannot be reached right now'}
          style={{
            flex: 2, padding: '14px', fontSize: '15px',
            opacity: canRequestTour ? 1 : 0.5,
            cursor: canRequestTour ? 'pointer' : 'not-allowed',
          }}
        >
          {canRequestTour ? 'Request a tour' : 'Agent not reachable'}
        </button>
        {/* With messaging on, Message takes the place of "Ask a question". */}
        {MESSAGING_ON && (
          <MessageButton
            listing={listing}
            label="Message the agent"
            iconSize={16}
            style={{
              flexBasis: '100%', padding: '11px', borderRadius: '12px', fontWeight: 600, fontSize: '14px',
              background: 'var(--white)', border: '1px solid var(--sand-dark)', color: 'var(--charcoal)',
              cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
            }}
          />
        )}
        {!MESSAGING_ON && (!user || profile?.role === 'renter') && (
          <button
            onClick={handleAskQuestion}
            disabled={!canRequestTour}
            style={{
              flexBasis: '100%', padding: '11px', borderRadius: '12px', fontWeight: 600, fontSize: '14px',
              background: 'var(--white)', border: '1px solid var(--sand-dark)', color: 'var(--charcoal)',
              cursor: canRequestTour ? 'pointer' : 'not-allowed', opacity: canRequestTour ? 1 : 0.5,
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
            }}
          >
            <MessageCircle size={16} />
            Ask a question
          </button>
        )}
      </div>

      {showTour && (
        <RequestTour listing={listing} onClose={() => setShowTour(false)} />
      )}
      {showQuestion && (
        <AskQuestion listing={listing} onClose={() => setShowQuestion(false)} />
      )}
      {showReport && user && (
        <ReportListing listing={listing} userId={user.id} onClose={() => setShowReport(false)} />
      )}
    </div>
  )
}
