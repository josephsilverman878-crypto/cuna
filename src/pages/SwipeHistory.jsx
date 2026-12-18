import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { attachPosterContacts, hasPosterContact } from '../lib/posterContacts'
import { useAuth } from '../context/AuthContext'
import RequestTour from '../components/RequestTour'
import ListingCard from '../components/listing/ListingCard'
import { PageHeader } from '../components/shell'
import { Button, Card, ConfirmDialog, EmptyState, ListingListSkeleton, Segmented, Sheet } from '../components/ui'
import { useListingExtras } from '../lib/listingExtras'
import { getMySwipes, setHidden, removeSwipe } from '../lib/swipes'
import { listingsByIds } from '../lib/bigReads'
import { CHAT_ENABLED } from '../lib/ai'
import { ROUTES, savedSections, savedSubtitle } from '../lib/nav'
import { MESSAGING_ON } from '../lib/messaging'
import { MessagesSection, RequestsSection } from '../components/saved/SearchActivity'
import { recentIds, clearRecent } from '../lib/recentlyViewed'
import { COMPARE_MAX, COMPARE_MIN, compareRows, toggleCompare } from '../lib/compare'
import { PUBLIC_STATUSES } from '../lib/listingStatus'
import toast from 'react-hot-toast'
import { ChevronLeft, CloudOff, Columns3, Eye, EyeOff, Trash2 } from 'lucide-react'
import SavedSearchesCard from '../components/SavedSearchesCard'
import '../styles/pages/browse.css'

// Saved (/history): a renter's one place to keep track of the search. At the
// top, two short summaries that only READ (src/components/saved/
// SearchActivity.jsx, rules in src/lib/mySearch.js): the tour requests and
// questions they sent, with the times asked for and "Add to calendar", and,
// with messaging on, their conversations (unread first; each row opens it in
// the Inbox). Each hides itself when empty or when its read fails. The order
// and names are savedSections() in src/lib/nav.js.
//
// Then the saved part: two parts under one switch. "Homes" is what a renter
// saved with the heart; "Searches" is their saved searches (the shared
// SavedSearchesCard). The homes they hid from Browse are one quiet link at
// the bottom of Homes, "Homes you hid", which opens that list with a way
// back above it. Saved and hidden are two views of the same swipes rows, and
// a home can be in both. Every read and write of swipes goes through
// src/lib/swipes.js.
//
// Under Homes there are two more things, both read-only:
//   Compare       pick 2 or 3 saved homes and see their facts side by side
//                 (src/lib/compare.js). Built from the rows already loaded.
//   Recently      the last homes opened on this device (src/lib/recentlyViewed.js,
//   viewed        ids in localStorage only), read with the same listingsByIds()
//                 as the saved homes. A home no longer live does not come
//                 back; a home that is saved is already in the list above.
//
// The swipes rows are small and ALL of them are read (in pages, by
// getMySwipes), so the counts are right however long the list is. The homes
// themselves are read a screen at a time: SAVED_PAGE cards, then "Show
// more". Reading every home at once failed without a word past a few hundred
// (the id list no longer fits in one request) and every card then said "no
// longer available".
const SAVED_PAGE = 24
const SAVED_VIEWS = ['homes', 'searches', 'hidden']


export default function SwipeHistory() {
  const { user } = useAuth()
  const navigate = useNavigate()
  // 'homes' | 'searches' | 'hidden'. Kept in the address (?view=searches,
  // ?view=hidden), so an email or a toast can open a view and the browser's
  // Back button returns to Saved homes instead of leaving Saved.
  const [params, setParams] = useSearchParams()
  const view = SAVED_VIEWS.includes(params.get('view')) ? params.get('view') : 'homes'
  const setView = useCallback((next) => {
    setParams(prev => {
      const p = new URLSearchParams(prev)
      if (next === 'homes') p.delete('view'); else p.set('view', next)
      return p
    })
  }, [setParams])
  const tab = view === 'hidden' ? 'passed' : 'saved'
  const [swipes, setSwipes] = useState([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  // listing id -> the home, or null when it can no longer be read. An id that
  // is not in the map yet has not been asked for.
  const [homes, setHomes] = useState(() => new Map())
  const [limit, setLimit] = useState(SAVED_PAGE)
  const [homesFailed, setHomesFailed] = useState(false)
  const [homesTry, setHomesTry] = useState(0)
  const asked = useRef(new Set())
  const rowCache = useRef(new Map())
  const [tourListing, setTourListing] = useState(null)
  // Bumped when a tour request is sent from this page, so the requests
  // summary at the top reads again and shows it.
  const [requestsRead, setRequestsRead] = useState(0)
  const [removing, setRemoving] = useState(null)   // the swipe waiting for "Remove?"
  const [busy, setBusy] = useState(false)
  // Compare: whether the picking is on, the ids picked (in tap order), and
  // whether the table is open.
  const [comparing, setComparing] = useState(false)
  const [picked, setPicked] = useState([])
  const [showCompare, setShowCompare] = useState(false)
  // Recently viewed: the live homes, newest first. null until read.
  const [recent, setRecent] = useState(null)

  useEffect(() => { fetchSwipes() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Recently viewed, once per visit to this page. A failed read just leaves
  // the row out: it is a convenience, not the person's data.
  useEffect(() => {
    const ids = recentIds(user.id)
    if (ids.length === 0) { setRecent([]); return }
    let cancelled = false
    ;(async () => {
      const { data, error } = await listingsByIds(supabase, ids)
      if (cancelled) return
      if (error) { console.error('Recently viewed did not load:', error); setRecent([]); return }
      const byId = new Map((data || []).filter(l => PUBLIC_STATUSES.includes(l.status)).map(l => [String(l.id), l]))
      setRecent(ids.map(id => byId.get(id)).filter(Boolean))
    })()
    return () => { cancelled = true }
  }, [user.id])

  async function fetchSwipes() {
    setLoading(true)
    setFailed(false)
    const { data: swipeData, error } = await getMySwipes(user.id, '*', { orderBy: 'swiped_at', ascending: false })

    if (error) { console.error('Saved homes did not load:', error); setFailed(true); setLoading(false); return }

    asked.current = new Set()
    rowCache.current = new Map()
    setHomes(new Map())
    setHomesFailed(false)
    setSwipes(swipeData || [])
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
      toast.error("That didn't work. Try again.")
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
      toast.error("That didn't work. Try again.")
    }
  }

  const openTour = useCallback((listing) => setTourListing(listing), [])
  // Stable (no dependencies), so ticking one box does not re-render every
  // saved card: the current picks are read from a ref, not the closure.
  const pickedRef = useRef(picked)
  pickedRef.current = picked
  const pickForCompare = useCallback((listing) => {
    const now = pickedRef.current
    if (!now.includes(listing.id) && now.length >= COMPARE_MAX) {
      toast(`You can compare up to ${COMPARE_MAX} homes at once.`)
      return
    }
    setPicked(prev => toggleCompare(prev, listing.id))
  }, [])
  function stopComparing() { setComparing(false); setPicked([]); setShowCompare(false) }

  const matching = useMemo(() => swipes.filter(s => tab === 'saved' ? s.liked : s.hidden), [swipes, tab])
  const passedCount = swipes.filter(s => s.hidden).length
  const visible = useMemo(() => matching.slice(0, limit), [matching, limit])

  // Each view starts again at one screen.
  useEffect(() => { setLimit(SAVED_PAGE); setComparing(false); setPicked([]); setShowCompare(false) }, [tab])

  // The homes for the cards on screen that have not been asked for yet. A
  // failed read is shown as a failure, never as "no longer available".
  useEffect(() => {
    const ids = [...new Set(visible.map(s => s.listing_id))].filter(id => !asked.current.has(id))
    if (ids.length === 0) return
    ids.forEach(id => asked.current.add(id))
    setHomesFailed(false)
    ;(async () => {
      const { data, error } = await listingsByIds(supabase, ids)
      if (error) {
        console.error('Saved homes did not load:', error)
        ids.forEach(id => asked.current.delete(id))
        // Not tied to this run of the effect: if the list changed meanwhile,
        // the failure still has to show, or the cards would wait for ever.
        setHomesFailed(true)
        return
      }
      const withContacts = await attachPosterContacts(data || [])
      const byId = new Map(withContacts.map(l => [l.id, l]))
      // Keep the swipe even when its listing can no longer be read. After 2c a
      // paused or delisted listing is not readable by a renter, and silently
      // dropping the card would make a listing they deliberately saved vanish
      // with no explanation. It is rendered as unavailable instead.
      setHomes(prev => {
        const next = new Map(prev)
        ids.forEach(id => next.set(id, byId.get(id) || null))
        return next
      })
    })()
  }, [visible, homesTry])

  // The swipe with its home. The same object comes back while neither has
  // changed, so a card keeps its place (and its photo) when more are loaded.
  const filtered = useMemo(() => visible.filter(s => homes.has(s.listing_id)).map(s => {
    const listing = homes.get(s.listing_id)
    const kept = rowCache.current.get(s.id)
    if (kept && kept.swipe === s && kept.listing === listing) return kept.row
    const row = { ...s, listing }
    rowCache.current.set(s.id, { swipe: s, listing, row })
    return row
  }), [visible, homes])
  const waiting = visible.length - filtered.length
  const shownListings = useMemo(() => filtered.map(s => s.listing).filter(Boolean), [filtered])
  // Open houses and Verified for the cards. Subway lines are left out: a
  // saved list can be long, and they cost one small call per home.
  const extras = useListingExtras(shownListings, { subway: false })

  // Compare works on homes that are on screen and still readable.
  const comparable = tab === 'saved' ? shownListings : []
  const pickedHomes = useMemo(() => picked.map(id => shownListings.find(l => l.id === id)).filter(Boolean), [picked, shownListings])
  const tableRows = useMemo(() => (showCompare ? compareRows(pickedHomes, extras) : []), [showCompare, pickedHomes, extras])

  // Recently viewed, without the homes already saved (they are in the list above).
  const savedIds = useMemo(() => new Set(swipes.filter(s => s.liked).map(s => String(s.listing_id))), [swipes])
  const recentShown = useMemo(() => (recent || []).filter(l => !savedIds.has(String(l.id))), [recent, savedIds])
  const recentExtras = useListingExtras(recentShown, { subway: false })
  function clearRecentRow() { clearRecent(user.id); setRecent([]) }

  const removeText = removing?.liked && removing?.hidden
    ? 'This home is saved and hidden. Removing it clears both, and it shows in Browse again.'
    : removing?.hidden
      ? 'It will show in Browse again.'
      : 'It leaves your saved homes. You can save it again any time.'

  const sections = savedSections({ messaging: MESSAGING_ON })
  const sectionOf = (key) => sections.find(s => s.key === key)

  return (
    <div className="br-screen">
      <PageHeader title="Saved" subtitle={savedSubtitle({ messaging: MESSAGING_ON })} back={false} large />

      <div className="br-saved">
        {view !== 'hidden' && (
          <>
            <RequestsSection key={requestsRead} userId={user.id} title={sectionOf('requests').label} />
            {sectionOf('messages') && <MessagesSection title={sectionOf('messages').label} more={sectionOf('messages').more} />}
          </>
        )}

        {loading ? (
          <ListingListSkeleton layout="grid" size="compact" count={3} />
        ) : failed ? (
          <EmptyState icon={CloudOff} tone="alert" title="Your saved homes didn't load" text="Check your connection and try again.">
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
            ) : matching.length === 0 ? (
              tab === 'saved' ? (
                <EmptyState title="No saved homes yet" text="Tap the heart on a home and it waits for you here.">
                  <Button onClick={() => navigate(ROUTES.browse)}>Browse homes</Button>
                  {CHAT_ENABLED && <Button variant="secondary" onClick={() => navigate(ROUTES.ask)}>Ask Cuna</Button>}
                </EmptyState>
              ) : (
                <EmptyState title="Nothing hidden" text="A home you hide from Browse waits here, so you can bring it back any time.">
                  <Button variant="secondary" onClick={() => setView('homes')}>Back to saved homes</Button>
                </EmptyState>
              )
            ) : (
              <>
              {tab === 'saved' && comparable.length >= COMPARE_MIN && (
                <div className="br-compare-bar" role={comparing ? 'region' : undefined} aria-label={comparing ? 'Compare homes' : undefined}>
                  {comparing ? (
                    <>
                      <span className="br-compare-count" role="status">
                        {picked.length === 0 ? `Pick ${COMPARE_MIN} or ${COMPARE_MAX} homes` : `${picked.length} of ${COMPARE_MAX} picked`}
                      </span>
                      <Button size="sm" disabled={pickedHomes.length < COMPARE_MIN} onClick={() => setShowCompare(true)}>Compare</Button>
                      <Button variant="text" size="sm" onClick={stopComparing}>Cancel</Button>
                    </>
                  ) : (
                    <Button variant="secondary" size="sm" icon={Columns3} onClick={() => setComparing(true)}>Compare homes</Button>
                  )}
                </div>
              )}
              <div className="ls-grid">
                {filtered.map(swipe => {
                  const listing = swipe.listing

                  // The listing row itself can be gone: delisted, or no longer readable
                  // once the broad read policy is removed. Show the saved item rather
                  // than dropping it, and offer only the action that still makes sense.
                  if (!listing) {
                    return (
                      <Card key={swipe.id} variant="outline" padding="sm" className="br-gone">
                        <h2 className="card-title">This home is no longer available</h2>
                        <p className="br-gone-text">It was rented, taken off the market or removed. You can still try to open it, or remove it from this list.</p>
                        <div className="br-card-foot">
                          <Button variant="secondary" size="sm" className="btn-neutral" onClick={() => navigate('/listing/' + swipe.listing_id)}>View home</Button>
                          <Button variant="text" size="sm" onClick={() => setRemoving(swipe)}>Remove</Button>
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
                      comparing={comparing && tab === 'saved'}
                      picked={picked.includes(listing.id)}
                      onPick={pickForCompare}
                    />
                  )
                })}
              </div>
              </>
            )}

            {view !== 'searches' && waiting > 0 && !homesFailed && (
              <ListingListSkeleton layout="grid" size="compact" count={Math.min(waiting, 3)} />
            )}

            {view !== 'searches' && matching.length > 0 && homesFailed && (
              <EmptyState icon={CloudOff} tone="alert" title="Some homes didn't load" text="Your list is safe. Try again.">
                <Button variant="secondary" onClick={() => setHomesTry(n => n + 1)}>Try again</Button>
              </EmptyState>
            )}

            {view !== 'searches' && matching.length > limit && (
              <div className="br-saved-more">
                <span>Showing {Math.min(limit, matching.length).toLocaleString('en-US')} of {matching.length.toLocaleString('en-US')}.</span>
                <Button variant="secondary" size="sm" onClick={() => setLimit(n => n + SAVED_PAGE)}>Show more</Button>
              </div>
            )}

            {view === 'homes' && passedCount > 0 && (
              <div className="page-quiet-row">
                <button type="button" className="btn-text btn-sm" data-tip="saved-hidden" onClick={() => setView('hidden')}>
                  Homes you hid ({passedCount})
                </button>
              </div>
            )}

            {view === 'homes' && recentShown.length > 0 && (
              <section className="br-recent" aria-labelledby="br-recent-h">
                <div className="br-recent-head">
                  <h2 id="br-recent-h" className="br-recent-title">{sectionOf('recent').label}</h2>
                  <Button variant="text" size="sm" onClick={clearRecentRow}>Clear</Button>
                </div>
                <div className="br-recent-row">
                  {recentShown.map(l => (
                    <ListingCard
                      key={l.id} listing={l} size="compact" headingLevel={3}
                      extras={recentExtras[l.id]} showActions={NO_CONTACT}
                    />
                  ))}
                </div>
                <p className="br-recent-note">Kept on this device only.</p>
              </section>
            )}
          </>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(removing)}
        title={removing?.liked ? 'Remove this home from Saved?' : 'Remove this home?'}
        message={removeText}
        confirmLabel="Remove home"
        loading={busy}
        onConfirm={handleRemoveSwipe}
        onCancel={() => setRemoving(null)}
      />

      <Sheet
        open={showCompare && pickedHomes.length >= COMPARE_MIN} onClose={() => setShowCompare(false)}
        title="Compare homes" size="lg"
        footer={(
          <div className="br-compare-foot">
            <Button variant="secondary" onClick={() => setShowCompare(false)}>Back to Saved</Button>
          </div>
        )}
      >
        <div className="br-compare-scroll">
          <table className="br-compare">
            <thead>
              <tr>
                <td />
                {pickedHomes.map(l => (
                  <th key={l.id} scope="col">
                    <Link to={'/listing/' + l.id} onClick={() => setShowCompare(false)}>{l.address || 'Home on Cuna'}</Link>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {tableRows.map(row => (
                <tr key={row.key}>
                  <th scope="row">{row.label}</th>
                  {row.values.map((v, i) => <td key={pickedHomes[i]?.id || i}>{v}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="br-compare-note">As entered by each home's agent or owner. Total due at signing is first month's rent, the security deposit and the listed fees.</p>
      </Sheet>

      {tourListing && (
        <RequestTour listing={tourListing} onClose={() => setTourListing(null)} onSent={() => setRequestsRead(n => n + 1)} />
      )}
    </div>
  )
}

// One saved or hidden home: the shared ListingCard, compact. This page's own
// two actions (hide or show in Browse, remove) are rows in the card's "..."
// menu, after Request a tour when the agent can be reached. The list is
// memoised and the component sits at module scope, so the card keeps its
// photo position when the list changes.
const NO_CONTACT = { save: false, hide: false, message: false, tour: false }
const CONTACT = { save: false, hide: false }

function SavedCard({ swipe, tab, canContact, extras, onRequestTour, onSetHidden, onRemove, comparing, picked, onPick }) {
  // A saved home can also be hidden, so the Saved view offers whichever applies.
  const hideNow = tab === 'saved' && !swipe.hidden
  const menuItems = useMemo(() => [
    {
      key: 'hide',
      label: hideNow ? 'Hide from Browse' : 'Show in Browse again',
      icon: hideNow ? EyeOff : Eye,
      onSelect: () => onSetHidden(swipe, hideNow),
    },
    { key: 'remove', label: 'Remove', icon: Trash2, danger: true, onSelect: () => onRemove(swipe) },
  ], [swipe, hideNow, onSetHidden, onRemove])
  // While comparing, a box under the card's words picks it. The card itself
  // only shows it; the page keeps what is picked.
  const listing = swipe.listing
  const footer = useMemo(() => (comparing ? (
    <label className={'br-compare-pick' + (picked ? ' is-on' : '')}>
      <input type="checkbox" checked={picked} onChange={() => onPick(listing)} />
      <span>Compare</span>
    </label>
  ) : undefined), [comparing, picked, onPick, listing])
  return (
    <ListingCard
      listing={swipe.listing}
      size="compact"
      headingLevel={2}
      saved={Boolean(swipe.liked)}
      extras={extras}
      showActions={canContact ? CONTACT : NO_CONTACT}
      onRequestTour={canContact ? onRequestTour : undefined}
      menuItems={menuItems}
      footer={footer}
    />
  )
}
