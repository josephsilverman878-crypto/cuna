import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { attachPosterContacts, hasPosterContact } from '../lib/posterContacts'
import { useAuth } from '../context/AuthContext'
import BottomNav from '../components/BottomNav'
import { PageSkeleton } from '../components/Skeleton'
import RequestTour from '../components/RequestTour'
import NotificationBell from '../components/NotificationBell'
import MessageButton from '../components/MessageButton'
import { getMySwipes, setHidden, removeSwipe } from '../lib/swipes'
import { isPublicStatus, statusLabel } from '../lib/listingStatus'
import toast from 'react-hot-toast'
import { MapPin, BedDouble, Bath, RotateCcw, EyeOff, CalendarCheck, Heart } from 'lucide-react'
import EmptyState from '../components/EmptyState'

export default function SwipeHistory() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [tab, setTab] = useState('saved')
  const [swipes, setSwipes] = useState([])
  const [loading, setLoading] = useState(true)
  const [tourListing, setTourListing] = useState(null)

  useEffect(() => { fetchSwipes() }, [])

  async function fetchSwipes() {
    setLoading(true)
    const { data: swipeData, error } = await getMySwipes(user.id, '*', { orderBy: 'swiped_at', ascending: false })

    if (error) { toast.error('Could not load history'); setLoading(false); return }

    let enriched = []
    if (swipeData?.length > 0) {
      const listingIds = [...new Set(swipeData.map(s => s.listing_id))]
      const { data: listingData } = await supabase
        .from('listings')
        .select('*')
        .in('id', listingIds)

      const withContacts = await attachPosterContacts(listingData || [])

      // Keep the swipe even when its listing can no longer be read. After 2c a
      // paused or delisted listing is not readable by a renter, and silently
      // dropping the card would make a listing they deliberately saved vanish
      // with no explanation. Render it as unavailable instead.
      enriched = swipeData
        .map(s => ({ ...s, listing: withContacts.find(l => l.id === s.listing_id) || null }))
    }

    setSwipes(enriched)
    setLoading(false)
  }

  // Only ever touches `hidden`. liked and hidden are independent now — a renter
  // can save a listing and also keep it out of their feed, and hiding must not
  // quietly unsave it.
  async function handleSetHidden(swipe, value) {
    const { error } = await setHidden(user.id, swipe.listing_id, value)
    if (!error) {
      setSwipes(prev => prev.map(s => s.id === swipe.id ? { ...s, hidden: value } : s))
      toast.success(value ? 'Hidden from your feed' : 'Unhidden')
    } else {
      toast.error(value ? 'Could not hide listing' : 'Could not unhide listing')
    }
  }

  async function handleRemoveSwipe(swipe) {
    const { error } = await removeSwipe(user.id, swipe.listing_id)
    if (!error) {
      setSwipes(prev => prev.filter(s => s.id !== swipe.id))
      toast.success('Removed — it will show up in Discover again')
    } else {
      toast.error('Could not remove')
    }
  }

  const filtered = swipes.filter(s => tab === 'saved' ? s.liked : s.hidden)
  const likedCount = swipes.filter(s => s.liked).length
  const passedCount = swipes.filter(s => s.hidden).length

  if (loading) return <PageSkeleton nav />

  return (
    <div className="gutter-page" style={{ minHeight: '100dvh', background: 'var(--sand)', paddingBottom: '80px', '--gutter-max': '640px' }}>
      <div style={{
        background: 'var(--white)', borderBottom: '1px solid var(--sand-dark)',
        padding: '20px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px',
      }}>
        <div>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: '28px', fontWeight: 600, color: 'var(--terracotta)' }}>
            Saved
          </div>
          <div style={{ fontSize: '13px', color: 'var(--warm-gray)', marginTop: '2px' }}>
            Listings you've saved or passed on
          </div>
        </div>
        <NotificationBell />
      </div>

      <div style={{ display: 'flex', padding: '20px 24px 0', gap: '8px' }}>
        {[
          { id: 'saved', icon: Heart, label: `Saved (${likedCount})` },
          { id: 'passed', icon: EyeOff, label: `Hidden (${passedCount})` },
        ].map(t => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            style={{
              padding: '8px 16px', borderRadius: '20px', fontSize: '13px', fontWeight: 500,
              background: tab === t.id ? 'var(--terracotta)' : 'var(--white)',
              color: tab === t.id ? 'white' : 'var(--warm-gray)',
              border: 'none', cursor: 'pointer', transition: 'all 0.2s',
              boxShadow: 'var(--shadow-sm)',
              display: 'inline-flex', alignItems: 'center', gap: '6px',
            }}
          >
            <t.icon size={14} aria-hidden="true" /> {t.label}
          </button>
        ))}
      </div>

      <div style={{ padding: '16px 24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {filtered.length === 0 ? (
          tab === 'saved' ? (
            <EmptyState icon={Heart} title="No saved listings yet" text="Tap the heart on a home you like and it is kept here, privately.">
              <button className="btn-primary" onClick={() => navigate('/feed?view=browse')}>Browse listings</button>
            </EmptyState>
          ) : (
            <EmptyState icon={EyeOff} tone="quiet" title="No hidden listings" text="A listing you hide from your feed shows up here, so you can bring it back." />
          )
        ) : filtered.map(swipe => {
          const listing = swipe.listing

          // The listing row itself can be gone: delisted, or no longer readable
          // once the broad read policy is removed. Show the saved item rather
          // than dropping it, and offer only the action that still makes sense.
          if (!listing) {
            return (
              <div key={swipe.id} className="card" style={{ padding: '18px' }}>
                <div style={{ fontWeight: 600, fontSize: '15px', color: 'var(--warm-gray)' }}>
                  This listing is no longer available
                </div>
                <div style={{ fontSize: '13px', color: 'var(--warm-gray)', marginTop: '4px' }}>
                  It is rented, off-market or de-listed. You can still open it, or remove it from your list.
                </div>
                <button
                  onClick={() => navigate('/listing/' + swipe.listing_id)}
                  style={{
                    marginTop: '12px', marginRight: '8px', padding: '9px 14px', background: 'none',
                    border: '1px solid var(--sand-dark)', borderRadius: '8px', cursor: 'pointer',
                    fontSize: '12px', fontWeight: 600, color: 'var(--charcoal)',
                  }}
                >
                  View listing
                </button>
                <button
                  onClick={() => handleRemoveSwipe(swipe)}
                  style={{
                    marginTop: '12px', padding: '9px 14px', background: 'none',
                    border: '1px solid var(--sand-dark)', borderRadius: '8px', cursor: 'pointer',
                    fontSize: '12px', fontWeight: 600, color: 'var(--terracotta)',
                    display: 'flex', alignItems: 'center', gap: '6px',
                  }}
                >
                  <RotateCcw size={13} />
                  Remove
                </button>
              </div>
            )
          }

          // Rented / off-market / de-listed rows are not readable from the table
          // (they arrive as null and take the branch above); a saved in-contract
          // listing is still open to tour requests.
          const unavailable = !isPublicStatus(listing.status)
          const canRequestTour = hasPosterContact(listing)
          const cover = listing.photos?.length > 0
            ? listing.photos[0]
            : 'https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?w=600&q=80'
          return (
            <div key={swipe.id} className="card" style={{ padding: 0, overflow: 'hidden' }}>
              <div
                style={{ display: 'flex', cursor: 'pointer' }}
                onClick={() => navigate('/listing/' + listing.id)}
              >
                <img src={cover} alt="" style={{ width: '110px', height: '110px', objectFit: 'cover', flexShrink: 0 }} />
                <div style={{ padding: '12px 16px', flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: '15px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {listing.address}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px', marginTop: '2px', color: 'var(--warm-gray)', fontSize: '12px' }}>
                    <MapPin size={11} />
                    <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {listing.neighborhood ? `${listing.neighborhood}, ` : ''}{listing.city}
                    </span>
                  </div>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: '16px', color: 'var(--terracotta)', fontWeight: 600, marginTop: '4px' }}>
                    ${listing.price?.toLocaleString()}/mo
                  </div>
                  <div style={{ display: 'flex', gap: '10px', marginTop: '4px', fontSize: '12px', color: 'var(--charcoal-soft)' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '3px' }}><BedDouble size={12} /> {listing.bedrooms}</span>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '3px' }}><Bath size={12} /> {listing.bathrooms}</span>
                  </div>
                </div>
              </div>
              {tab === 'saved' && listing.status === 'in_contract' && (
                <div style={{
                  padding: '8px 10px', borderTop: '1px solid var(--sand-dark)',
                  background: 'rgba(180,74,54,0.06)', fontSize: '12px', fontWeight: 600,
                  color: 'var(--terracotta)', textAlign: 'center',
                }}>
                  {statusLabel(listing.status)}
                </div>
              )}
              {tab === 'saved' && unavailable && (
                <div style={{
                  padding: '10px', borderTop: '1px solid var(--sand-dark)',
                  background: 'rgba(155,142,136,0.08)', fontSize: '12px',
                  color: 'var(--warm-gray)', textAlign: 'center',
                }}>
                  {statusLabel(listing.status)} — not currently available.
                </div>
              )}
              {tab === 'saved' && canRequestTour && (
                <button
                  onClick={() => setTourListing(listing)}
                  style={{
                    width: '100%', padding: '11px', border: 'none', cursor: 'pointer',
                    borderTop: '1px solid var(--sand-dark)',
                    background: 'rgba(180,74,54,0.06)',
                    fontSize: '13px', fontWeight: 600, color: 'var(--terracotta)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
                  }}
                >
                  <CalendarCheck size={14} />
                  Request a tour
                </button>
              )}
              {tab === 'saved' && canRequestTour && (
                <MessageButton
                  listing={listing}
                  iconSize={14}
                  style={{
                    width: '100%', padding: '11px', border: 'none', cursor: 'pointer',
                    borderTop: '1px solid var(--sand-dark)', background: 'var(--white)',
                    fontSize: '13px', fontWeight: 600, color: 'var(--terracotta)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
                  }}
                />
              )}
              <div style={{ display: 'flex', borderTop: '1px solid var(--sand-dark)' }}>
                <button
                  onClick={() => handleSetHidden(swipe, tab === 'saved')}
                  style={{
                    flex: 1, padding: '10px', background: 'none', border: 'none', cursor: 'pointer',
                    fontSize: '12px', fontWeight: 600, color: 'var(--warm-gray)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
                  }}
                >
                  <EyeOff size={13} />
                  {tab === 'saved' ? 'Hide from feed' : 'Unhide'}
                </button>
                <div style={{ width: '1px', background: 'var(--sand-dark)' }} />
                <button
                  onClick={() => handleRemoveSwipe(swipe)}
                  style={{
                    flex: 1, padding: '10px', background: 'none', border: 'none', cursor: 'pointer',
                    fontSize: '12px', fontWeight: 600, color: 'var(--terracotta)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
                  }}
                >
                  <RotateCcw size={13} />
                  Remove & re-discover
                </button>
              </div>
            </div>
          )
        })}
      </div>

      {tourListing && (
        <RequestTour listing={tourListing} onClose={() => setTourListing(null)} />
      )}

      <BottomNav />
    </div>
  )
}
