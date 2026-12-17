import { useState, useEffect, useMemo, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { attachPosterContacts, hasPosterContact } from '../lib/posterContacts'
import { useAuth } from '../context/AuthContext'
import RequestTour from '../components/RequestTour'
import ListingCard from '../components/listing/ListingCard'
import { PageHeader } from '../components/shell'
import { Button, Card, ConfirmDialog, EmptyState, ListingListSkeleton, Segmented } from '../components/ui'
import { useListingExtras } from '../lib/listingExtras'
import { getMySwipes, setHidden, removeSwipe } from '../lib/swipes'
import { CHAT_ENABLED } from '../lib/ai'
import { ROUTES } from '../lib/nav'
import toast from 'react-hot-toast'
import { ChevronLeft, Eye, EyeOff, Trash2 } from 'lucide-react'
import SavedSearchesCard from '../components/SavedSearchesCard'
import '../styles/pages/browse.css'

// Saved (/history): two parts under one switch. "Homes" is what a renter
// saved with the heart; "Searches" is their saved searches (the shared
// SavedSearchesCard). The homes they hid from Browse are one quiet link at
// the bottom of Homes, "Homes you hid", which opens that list with a way
// back above it. Saved and hidden are two views of the same swipes rows, and
// a home can be in both. Every read and write of swipes goes through
// src/lib/swipes.js.

// Small drawings for the empty screens (they sit in ui/EmptyState's badge).
function HeartHomeArt({ size = 28 }) {
  return (
    <svg className="br-art" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path className="br-art-fill" d="M4 11 12 4l8 7v9H4z" />
      <path className="br-art-door" d="M12 17.6s-3-1.8-3-3.9a1.6 1.6 0 0 1 3-.8 1.6 1.6 0 0 1 3 .8c0 2.1-3 3.9-3 3.9z" />
    </svg>
  )
}
function TuckedArt({ size = 28 }) {
  return (
    <svg className="br-art" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path className="br-art-fill" d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z" />
      <circle cx="12" cy="12" r="2.6" />
      <path d="M4.5 19.5 19.5 4.5" />
    </svg>
  )
}
function CloudArt({ size = 28 }) {
  return (
    <svg className="br-art" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path className="br-art-fill" d="M7 18a4 4 0 0 1-.6-7.95A5.5 5.5 0 0 1 17 9.5a4.25 4.25 0 0 1 .5 8.5z" />
      <path d="M12 9.5v3.5" /><path d="M12 15.6v.1" />
    </svg>
  )
}

export default function SwipeHistory() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [view, setView] = useState('homes')   // 'homes' | 'searches' | 'hidden'
  const tab = view === 'hidden' ? 'passed' : 'saved'
  const [swipes, setSwipes] = useState([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [tourListing, setTourListing] = useState(null)
  const [removing, setRemoving] = useState(null)   // the swipe waiting for "Remove?"
  const [busy, setBusy] = useState(false)

  useEffect(() => { fetchSwipes() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  async function fetchSwipes() {
    setLoading(true)
    setFailed(false)
    const { data: swipeData, error } = await getMySwipes(user.id, '*', { orderBy: 'swiped_at', ascending: false })

    if (error) { console.error('Saved homes did not load:', error); setFailed(true); setLoading(false); return }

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

  // Only ever touches `hidden`. liked and hidden are independent: a renter
  // can save a listing and also keep it out of their feed, and hiding must not
  // quietly unsave it.
  const handleSetHidden = useCallback(async (swipe, value) => {
    const { error } = await setHidden(user.id, swipe.listing_id, value)
    if (!error) {
      setSwipes(prev => prev.map(s => s.id === swipe.id ? { ...s, hidden: value } : s))
      toast.success(value ? 'Hidden from Browse. It is under "Homes you hid" on this page.' : 'Back in Browse.')
    } else {
      toast.error('That did not work. Please try again.')
    }
  }, [user.id])

  // Deletes the row, which clears both flags (saved and hidden).
  async function handleRemoveSwipe() {
    const swipe = removing
    if (!swipe) return
    setBusy(true)
    const { error } = await removeSwipe(user.id, swipe.listing_id)
    setBusy(false)
    if (!error) {
      setSwipes(prev => prev.filter(s => s.id !== swipe.id))
      setRemoving(null)
      toast.success('Removed. You can find it again in Browse.')
    } else {
      toast.error('That did not work. Please try again.')
    }
  }

  const openTour = useCallback((listing) => setTourListing(listing), [])

  const filtered = useMemo(() => swipes.filter(s => tab === 'saved' ? s.liked : s.hidden), [swipes, tab])
  const passedCount = swipes.filter(s => s.hidden).length
  const shownListings = useMemo(() => filtered.map(s => s.listing).filter(Boolean), [filtered])
  // Open houses and Verified for the cards. Subway lines are left out: a
  // saved list can be long, and they cost one small call per home.
  const extras = useListingExtras(shownListings, { subway: false })

  const removeText = removing?.liked && removing?.hidden
    ? 'This home is saved and hidden. Removing it clears both, and it shows in Browse again.'
    : removing?.hidden
      ? 'It will show in Browse again.'
      : 'It leaves your saved homes. You can save it again any time.'

  return (
    <div className="br-screen">
      <PageHeader title="Saved" subtitle="Homes and searches you saved" back={false} large />

      <div className="br-saved">
        {loading ? (
          <ListingListSkeleton layout="grid" size="compact" count={3} />
        ) : failed ? (
          <EmptyState icon={CloudArt} tone="alert" title="Your saved homes did not load" text="Check your connection and try again.">
            <Button variant="secondary" onClick={fetchSwipes}>Try again</Button>
          </EmptyState>
        ) : (
          <>
            {view === 'hidden' ? (
              <div className="page-back-row">
                <Button variant="text" size="sm" icon={ChevronLeft} onClick={() => setView('homes')}>Back to saved homes</Button>
                <h2>Homes you hid</h2>
              </div>
            ) : (
              <Segmented
                label="Saved homes or saved searches" value={view} onChange={setView} className="br-saved-tabs"
                options={[{ value: 'homes', label: 'Homes' }, { value: 'searches', label: 'Searches' }]}
              />
            )}

            {view === 'searches' ? (
              <SavedSearchesCard userId={user.id} />
            ) : filtered.length === 0 ? (
              tab === 'saved' ? (
                <EmptyState icon={HeartHomeArt} title="No saved homes yet" text="Tap the heart on a home and it waits for you here.">
                  <Button onClick={() => navigate(ROUTES.browse)}>Browse homes</Button>
                  {CHAT_ENABLED && <Button variant="secondary" onClick={() => navigate(ROUTES.ask)}>Ask Cuna</Button>}
                </EmptyState>
              ) : (
                <EmptyState icon={TuckedArt} tone="quiet" title="Nothing hidden" text="A home you hide from Browse waits here, so you can bring it back any time.">
                  <Button variant="secondary" onClick={() => setView('homes')}>Back to saved homes</Button>
                </EmptyState>
              )
            ) : (
              <div className="ls-grid">
                {filtered.map(swipe => {
                  const listing = swipe.listing

                  // The listing row itself can be gone: delisted, or no longer readable
                  // once the broad read policy is removed. Show the saved item rather
                  // than dropping it, and offer only the action that still makes sense.
                  if (!listing) {
                    return (
                      <Card key={swipe.id} padding="sm" className="br-gone">
                        <h2 className="card-title">This home is no longer available</h2>
                        <p className="br-gone-text">It was rented, taken off the market or removed. You can still try to open it, or remove it from this list.</p>
                        <div className="br-card-foot">
                          <Button variant="secondary" size="sm" onClick={() => navigate('/listing/' + swipe.listing_id)}>View listing</Button>
                          <Button variant="text" size="sm" icon={Trash2} onClick={() => setRemoving(swipe)}>Remove</Button>
                        </div>
                      </Card>
                    )
                  }

                  // Rented / off-market / de-listed rows are not readable from the table
                  // (they arrive as null and take the branch above); a saved in-contract
                  // listing is still open to tour requests. The card itself shows the
                  // status when it is not active.
                  const canContact = tab === 'saved' && hasPosterContact(listing)
                  return (
                    <SavedCard
                      key={swipe.id}
                      swipe={swipe}
                      tab={tab}
                      canContact={canContact}
                      extras={extras[listing.id]}
                      onRequestTour={openTour}
                      onSetHidden={handleSetHidden}
                      onRemove={setRemoving}
                    />
                  )
                })}
              </div>
            )}

            {view === 'homes' && passedCount > 0 && (
              <div className="page-quiet-row">
                <button type="button" className="btn-text btn-sm" data-tip="saved-hidden" onClick={() => setView('hidden')}>
                  Homes you hid ({passedCount})
                </button>
              </div>
            )}
          </>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(removing)}
        title={removing?.liked ? 'Remove this home from Saved?' : 'Remove this home?'}
        message={removeText}
        confirmLabel="Remove"
        loading={busy}
        onConfirm={handleRemoveSwipe}
        onCancel={() => setRemoving(null)}
      />

      {tourListing && (
        <RequestTour listing={tourListing} onClose={() => setTourListing(null)} />
      )}
    </div>
  )
}

// One saved or hidden home: the shared ListingCard, compact, with this
// page's own two actions underneath. Module scope so the card keeps its
// photo position when the list changes.
const NO_CONTACT = { save: false, hide: false, message: false, tour: false }
const CONTACT = { save: false, hide: false }

function SavedCard({ swipe, tab, canContact, extras, onRequestTour, onSetHidden, onRemove }) {
  // A saved home can also be hidden, so the Saved view offers whichever applies.
  const hideNow = tab === 'saved' && !swipe.hidden
  const footer = useMemo(() => (
    <div className="br-card-foot">
      <Button variant="text" size="sm" icon={hideNow ? EyeOff : Eye} onClick={() => onSetHidden(swipe, hideNow)}>
        {hideNow ? 'Hide from Browse' : 'Show in Browse again'}
      </Button>
      <Button variant="text" size="sm" icon={Trash2} onClick={() => onRemove(swipe)}>Remove</Button>
    </div>
  ), [swipe, hideNow, onSetHidden, onRemove])
  return (
    <ListingCard
      listing={swipe.listing}
      size="compact"
      headingLevel={2}
      saved={Boolean(swipe.liked)}
      extras={extras}
      showActions={canContact ? CONTACT : NO_CONTACT}
      onRequestTour={canContact ? onRequestTour : undefined}
      footer={footer}
    />
  )
}
