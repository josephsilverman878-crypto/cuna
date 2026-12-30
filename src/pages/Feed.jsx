import { useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback, lazy, Suspense } from 'react'
import { Link, useLocation, useNavigate, useNavigationType, useSearchParams } from 'react-router-dom'
import { attachPosterContacts } from '../lib/posterContacts'
import { useAuth } from '../context/AuthContext'
import SmartSearch from '../components/SmartSearch'
import AssistantPanel from '../components/AssistantPanel'
import { logAiAction } from '../lib/aiActions'
import { CHAT_ENABLED, WEB_SEARCH_ENABLED } from '../lib/ai'
import { takeSearch } from '../lib/chat'
import { useChat } from '../context/ChatContext'
import RequestTour from '../components/RequestTour'
import FairHousingNotice from '../components/FairHousingNotice'
import SearchBar from '../components/search/SearchBar'
import ChunkBoundary from '../components/ChunkBoundary'
import ListingCard from '../components/listing/ListingCard'
import ActiveFilterChips from '../components/ActiveFilterChips'
import SortMenu from '../components/SortMenu'
import { PageHeader, PublicHeader, useShell, useMediaQuery } from '../components/shell'
import {
  Button, Celebration, EmptyState, Field, IconButton, ListingListSkeleton, Sheet, prefersReducedMotion,
} from '../components/ui'
import { getNextOpenHouses } from '../lib/openHouses'
import { useListingExtras } from '../lib/listingExtras'
import { getMySwipes, setLiked, setHidden } from '../lib/swipes'
import {
  SORTS, DEFAULT_SORT, EMPTY_FILTERS, normalizeFilters, countActiveFilters,
  searchListings, searchListingPoints, countListings, loadSearchState, saveSearchState, filtersForServer,
  filtersForAlerts, alertsNote, resultsHeading, placeLabel, sameSearchAddress,
  activeFilterChips, clearFiltersPatch, hasSearchParams, searchFromParams, browsePath, kindOnlySearch,
  OTHER_SITES_LABEL, OTHER_SITES_EMPTY_LABEL, OTHER_SITES_BUSY, otherSitesAsk, ASK_CUNA_LABEL, ASK_CUNA_AREA_NOTE, askCunaAsk,
} from '../lib/search'
import { MAP_PIN_LIMIT, mapPinNote } from '../lib/search'
import { listNeighborhoods, idsForNames } from '../lib/areas'
import { selectionChips } from '../lib/areaGroups'
import { createSavedSearch, getSavedSearch, alertKeys } from '../lib/savedSearches'
import { mapsEnabled } from '../lib/mapbox'
import { markFirst } from '../lib/firsts'
import { ROUTES, isKindOnly } from '../lib/nav'
import { browserStorage, rememberTap, signUpDoor, takeTap } from '../lib/keepPlace'
import toast from 'react-hot-toast'
import { Map as MapIcon, List, BookmarkPlus, CloudOff, X } from 'lucide-react'
import '../styles/pages/browse.css'
import { savedSearchError } from '../lib/friendlyError'

// The search is kept in the address (Back works, a link can be shared). Set to
// false to go back to: read once on arrival, then cleared.
const URL_SYNC = true

// The map, its pins and the draw tool are downloaded when the map is first
// shown, not with the list.
const FeedMap = lazy(() => import('../components/FeedMap'))

const PAGE = 10

// Anchors for the one-time tips (src/lib/tips.js). The first card in the
// list carries the heart tip; module scope, so the card's memo
// sees the same object on every render.
const FIRST_CARD_TIPS = { heart: 'feed-heart' }
const SAVE_SEARCH_TIP = { 'data-tip': 'feed-save-search' }
// A tap on the map (a neighborhood, a drawn area, the map's Clear) rewrites
// the address in place: Back should not have to undo every tap.
const MAP_TAP = { address: 'replace' }
// From this width up the list and the map sit side by side.
const WIDE_QUERY = '(min-width: 1024px)'

// What someone who is not a renter starts from: no swipe rows and no
// remembered search, in the shapes getMySwipes() and loadSearchState() give.
const NO_SWIPES = { data: [], error: null }
const NO_SAVED_STATE = { state: null, prefs: null, error: null }

// Keeping your place. When the person opens a listing and comes back, the
// feed is put back exactly as it was (rows, page, scroll position, filters)
// instead of starting again from the top. Module scope, so it lives as long
// as the tab does and is gone on a reload.
//
// hiddenIds is stored AS ORIGINALLY LOADED and put back unchanged: it is the
// frozen server-side exclusion list the .range() paging depends on, and it
// must never be refreshed mid-session (see the note on hiddenIds below).
const CACHE_MS = 30 * 60 * 1000
let feedCache = null
// "Save this to your profile?" in Ask Cuna wrote a new last search: the feed
// that was left belongs to the search before it, so it is not put back.
if (typeof window !== 'undefined') window.addEventListener('cuna:search-saved', () => { feedCache = null })

function readCache(userId, params) {
  const c = feedCache
  if (!c || c.userId !== userId || Date.now() - c.at > CACHE_MS) return null
  // An address that asks for a particular search (a saved search, one handed
  // over by the chat) always wins.
  if (params.get('saved') || params.get('apply')) return null
  // So does a search written in the address, unless it is the very search
  // that was left: with the search kept in the address, coming back from a
  // Cuna lands on exactly that, and the list must be put back, not read again.
  if (hasSearchParams(params) && !(URL_SYNC && sameSearchAddress(params, c.criteria, c.neighborhoods))) return null
  return c
}

const pointsKeyOf = (c) => JSON.stringify([c.filters, c.neighborhoodIds, c.area])

// The search criteria as one object, so a change to any part resets paging
// and (debounced) lands in renter_profiles.search_state.
function criteriaFromState(state) {
  return {
    filters: normalizeFilters(state?.filters),
    sort: SORTS.some(s => s.id === state?.sort) ? state.sort : DEFAULT_SORT,
    neighborhoodIds: Array.isArray(state?.neighborhood_ids) ? state.neighborhood_ids.filter(Boolean) : [],
    area: state?.area && state.area.type === 'Polygon' ? state.area : null,
    view: state?.view === 'map' ? 'map' : 'list',
  }
}

// Seeds the first-ever criteria from the older Profile preferences so a
// renter who set a budget there keeps seeing it applied.
function criteriaFromPrefs(prefs, neighborhoods) {
  if (!prefs) return null
  const filters = { ...EMPTY_FILTERS }
  if (prefs.budget_min > 0) filters.price_min = String(prefs.budget_min)
  if (prefs.budget_max > 0) filters.price_max = String(prefs.budget_max)
  if (prefs.bedrooms > 0) filters.beds_min = String(prefs.bedrooms)
  if (prefs.sqft_min > 0) filters.sqft_min = String(prefs.sqft_min)
  const neighborhoodIds = idsForNames(neighborhoods, prefs.neighborhoods)
  if (countActiveFilters(filters, neighborhoodIds) === 0) return null
  return { filters, sort: DEFAULT_SORT, neighborhoodIds, area: null, view: 'list' }
}

// Browse. Three kinds of people open it:
//   a visitor (signed out)  looks around freely. Nothing is written: Save,
//                           Hide, Request a tour and Save search each ask for
//                           a free account and bring the person back here.
//   a renter                the full page.
//   a poster or an admin    may look, with no heart, Hide, tour or Save search.
// src/main.jsx mounts this once sign-in is known, with the person as its
// key, so `uid`, `isRenter` and `visitor` never change during one life of it.
export default function Feed() {
  const { user, profile } = useAuth()
  const uid = user?.id || null
  const isRenter = Boolean(user) && profile?.role === 'renter'
  const visitor = !user
  const navigate = useNavigate()
  const location = useLocation()
  const navigationType = useNavigationType()
  const chat = useChat()
  const shell = useShell()
  const wide = useMediaQuery(WIDE_QUERY)
  const [searchParams, setSearchParams] = useSearchParams()
  // The feed as it was left, when there is one to go back to (see feedCache).
  const [cached] = useState(() => readCache(uid, searchParams))
  const [listings, setListings] = useState(() => cached?.listings || [])
  const [page, setPage] = useState(() => cached?.page || 0)
  const [hasMore, setHasMore] = useState(() => cached?.hasMore || false)
  const [loading, setLoading] = useState(!cached)
  const [loadError, setLoadError] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [moreError, setMoreError] = useState(false)
  const [likedIds, setLikedIds] = useState(() => cached?.likedIds || new Set())
  // Loaded once in init() and then NEVER modified. This is the server-side
  // exclusion list baked into every page query (p_exclude), so it has to stay
  // frozen for the whole session: adding an id mid-session shifts every later
  // row down one, so the next page starts one row late and silently skips a
  // listing. Listings hidden during the session go in sessionHidden and are
  // filtered client-side. Do NOT "fix" this by keeping it in sync with what
  // the renter hides. Coming back from a listing restores the SAME list from
  // feedCache; it is not read again. For a visitor, a poster or an admin it
  // is an empty list, set once, and just as frozen.
  const [hiddenIds, setHiddenIds] = useState(() => cached?.hiddenIds || [])
  // Hidden during this session. Filtered out of every incoming page so a listing
  // hidden earlier cannot reappear further down the feed.
  const [sessionHidden, setSessionHidden] = useState(() => cached?.sessionHidden || new Set())
  const [tourListing, setTourListing] = useState(null)

  const [criteria, setCriteria] = useState(() => {
    if (!cached) return criteriaFromState(null)
    // The address says which view: /feed?map=1 is the map, /feed the list.
    return { ...cached.criteria, view: mapsEnabled() && searchParams.get('map') === '1' ? 'map' : 'list' }
  })
  const [neighborhoods, setNeighborhoods] = useState(() => cached?.neighborhoods || [])
  const [points, setPoints] = useState(() => cached?.points || [])
  const [pointsCount, setPointsCount] = useState(() => cached?.pointsCount ?? null)
  // How many Cunas the whole search has, by the database's own count. null
  // until it is known (and when it could not be read): the heading then
  // carries no number, never a guessed one.
  const [total, setTotal] = useState(() => cached?.total ?? null)
  // Going up by one asks the search bar for the filters (/feed?filters=1).
  const [openSignal, setOpenSignal] = useState(0)
  const [saveOpen, setSaveOpen] = useState(false)
  // Which of the newer filters saved-search alerts understand (alertKeys()
  // in src/lib/savedSearches.js). null until a search that needs it is saved.
  const [saveKeys, setSaveKeys] = useState(null)
  const [saveName, setSaveName] = useState('')
  const [saveError, setSaveError] = useState('')
  const [saving, setSaving] = useState(false)
  const [ready, setReady] = useState(Boolean(cached))
  const [party, setParty] = useState(false)
  // The pin that was pressed, when its home is shown as a small card on the map.
  const [peekId, setPeekId] = useState(null)
  const peekIdRef = useRef(null)
  peekIdRef.current = peekId
  // The map is created the first time it is shown and then kept, so its
  // pan and zoom survive switching to the list and back.
  const [mapEver, setMapEver] = useState(false)

  // setState is async, so a second observer firing before loadingMore lands in
  // state would start a duplicate page fetch. The ref is the real guard.
  const loadingMoreRef = useRef(false)
  const sentinelRef = useRef(null)
  const requestSeq = useRef(0)
  const totalSeq = useRef(0)
  const totalWaiting = useRef(false)
  const persistTimer = useRef(null)
  const criteriaRef = useRef(criteria)
  const tourFromAssistant = useRef(null)
  criteriaRef.current = criteria

  const pageRef = useRef(null)
  const headRef = useRef(null)
  const barRef = useRef(null)
  const chipsRef = useRef(null)
  const listRef = useRef(null)
  const mapApi = useRef(null)
  const scrollYRef = useRef(cached?.scrollY || 0)   // where the LIST was last scrolled to
  const pointsKey = useRef(cached?.pointsKey || null)
  const likePending = useRef(new Set())
  const savingRef = useRef(false)
  const wideRef = useRef(wide)
  wideRef.current = wide
  const likedRef = useRef(likedIds)
  likedRef.current = likedIds
  const hiddenRef = useRef(hiddenIds)
  hiddenRef.current = hiddenIds
  const sessionHiddenRef = useRef(sessionHidden)
  sessionHiddenRef.current = sessionHidden
  const listingsRef = useRef(listings)
  listingsRef.current = listings
  const hoodsRef = useRef(neighborhoods)
  hoodsRef.current = neighborhoods
  // The address, for writeAddress() below. Refs, because toggleArea keeps the
  // first render's copy of applyCriteria.
  const navigateRef = useRef(navigate)
  navigateRef.current = navigate
  const locationRef = useRef(location)
  locationRef.current = location
  // The address this page last wrote, or last took a search from. A change
  // of address that is not this one came from Back, Forward or a link.
  const ownAddress = useRef(location.pathname + location.search)
  // Everything the cache needs, as of the last render.
  const snap = useRef(null)
  snap.current = { listings, page, hasMore, likedIds, hiddenIds, sessionHidden, criteria, neighborhoods, points, pointsCount, total, ready, loading, loadError }

  useEffect(() => {
    if (cached) {
      // Put back from the cache at an address without the search in it (the
      // menu's Browse or Map link): the address is brought up to date.
      if (URL_SYNC && searchParams.get('filters') !== '1') writeAddress(criteriaRef.current, 'replace')
      refreshSwipes()
    } else init()
    return () => {
      const s = snap.current
      // Left in the middle of a search: nothing whole to come back to.
      if (!s.ready || s.loading || s.loadError) { feedCache = null; return }
      feedCache = {
        userId: uid, at: Date.now(), scrollY: scrollYRef.current,
        // Pins still on their way (or that failed) are not remembered as read,
        // so the map asks for them again on the way back.
        pointsKey: typeof s.pointsCount === 'number' ? pointsKey.current : null,
        listings: s.listings, page: s.page, hasMore: s.hasMore, likedIds: s.likedIds,
        hiddenIds: s.hiddenIds, sessionHidden: s.sessionHidden, criteria: s.criteria,
        neighborhoods: s.neighborhoods, points: s.points, pointsCount: s.pointsCount, total: s.total,
      }
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Back from a listing: put the list where it was, before the first paint.
  useLayoutEffect(() => {
    if (cached && (wideRef.current || criteriaRef.current.view !== 'map')) window.scrollTo(0, cached.scrollY || 0)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Remember how far down the list is, but only while the list is what is
  // showing (on a phone the map view scrolls to the top on its own).
  useEffect(() => {
    const onScroll = () => {
      if (wideRef.current || criteriaRef.current.view !== 'map' || !mapsEnabled()) scrollYRef.current = window.scrollY
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // The bar under the header sticks to the top; the map needs its height,
  // and on a phone the height of everything above it.
  useEffect(() => {
    const root = pageRef.current
    if (!root || typeof ResizeObserver === 'undefined') return
    const parts = [headRef.current, barRef.current, chipsRef.current].filter(Boolean)
    const tall = (el) => Math.ceil(el.getBoundingClientRect().height)
    const measure = () => {
      if (barRef.current) root.style.setProperty('--br-bar-h', tall(barRef.current) + 'px')
      root.style.setProperty('--br-head-h', parts.reduce((sum, el) => sum + tall(el), 0) + 'px')
    }
    measure()
    const watcher = new ResizeObserver(measure)
    parts.forEach(el => watcher.observe(el))
    return () => watcher.disconnect()
  }, [])

  // The ONE place the address is written. It reads only refs, so an older
  // render's copy does the same thing. Nothing here spells the address by
  // hand: browsePath() (src/lib/searchFilters.js) does, the same way for the
  // front page's bar, the way back from sign-up and a shared link.
  function writeAddress(crit, mode) {                 // mode 'push' | 'replace'
    if (!URL_SYNC) return
    const to = browsePath(crit, hoodsRef.current, { map: crit.view === 'map' && mapsEnabled() })
    const here = locationRef.current.pathname + locationRef.current.search
    if (to === here) return
    ownAddress.current = to
    navigateRef.current(to, { replace: mode !== 'push' })
    // Until the next render reads the real one: a second write in the same
    // moment must compare with where the address is about to be.
    const at = to.indexOf('?')
    locationRef.current = { ...locationRef.current, pathname: at < 0 ? to : to.slice(0, at), search: at < 0 ? '' : to.slice(at) }
  }

  async function init() {
    setLoading(true)

    // Only a renter has swipes and a remembered search. Nobody else asks
    // the database for either.
    const [{ data: swipeRows }, hoods, saved] = await Promise.all([
      isRenter ? getMySwipes(uid, 'listing_id, liked, hidden') : NO_SWIPES,
      listNeighborhoods().catch(err => { console.error('Neighborhoods could not load:', err); return [] }),
      isRenter ? loadSearchState(uid) : NO_SAVED_STATE,
    ])
    setNeighborhoods(hoods)
    hoodsRef.current = hoods   // writeAddress() below runs before the next render

    setLikedIds(new Set((swipeRows || []).filter(s => s.liked).map(s => s.listing_id)))
    // Held in a local as well as state: the first fetchPage below needs it in
    // this same tick, before the state update has been applied.
    const hidden = (swipeRows || []).filter(s => s.hidden).map(s => s.listing_id)
    setHiddenIds(hidden)

    // Back from creating an account: the home whose heart was tapped while
    // signed out is saved now. Only a tap this browser remembered counts
    // (src/lib/keepPlace.js), it is taken once, and it does not hold up the
    // first page of homes.
    if (isRenter) saveRememberedTap()

    // Last-used criteria, or a first seed from the Profile preferences.
    let next = saved.state ? criteriaFromState(saved.state) : (criteriaFromPrefs(saved.prefs, hoods) || criteriaFromState(null))

    // ?saved=<id> from Profile applies that saved search. A saved search is
    // a renter's own (src/main.jsx sends a visitor to sign in first).
    const savedId = isRenter ? searchParams.get('saved') : null
    if (savedId) {
      const { data: ss } = await getSavedSearch(uid, savedId)
      if (ss) {
        next = criteriaFromState({ filters: ss.filters, sort: next.sort, neighborhood_ids: ss.neighborhood_ids, area: ss.area_geojson, view: next.view })
        toast.success(`Showing "${ss.name}"`)
      }
    }

    // A search written in the address: the search bar on the front page and
    // here (/feed?type=rent&hood=tribeca&price_max=6000&beds_min=1&beds_max=2),
    // a shared link, a neighborhood page's or the chat's older link
    // (?hood=<id>), and the way back for a visitor who went to create an
    // account. Only what the address names is applied; every other filter is
    // off. With the search kept in the address, a link that names no order
    // means the usual one; otherwise the order used last time stays.
    // The header's Rent and Buy links are the one exception (isKindOnly in
    // src/lib/nav.js): pressed inside the app they change only the kind, so
    // the search remembered above stays, for rent or for sale.
    const fromAddress = searchFromParams(searchParams, hoods)
    if (fromAddress && navigationType !== 'POP' && isKindOnly(location.state)) {
      next = kindOnlySearch(next, fromAddress.filters.listing_type)
    } else if (fromAddress) {
      next = criteriaFromState({
        filters: fromAddress.filters, sort: fromAddress.sort || (URL_SYNC ? DEFAULT_SORT : next.sort),
        neighborhood_ids: fromAddress.neighborhoodIds, area: fromAddress.area, view: next.view,
      })
    }
    // The address named a place and the list of them did not load: say so,
    // because the search is now wider than what was asked for.
    if ((searchParams.get('hood') || searchParams.get('boro')) && hoods.length === 0) toast("Neighborhoods didn't load, so this search covers all of New York City.")

    // Without the search in the address, each of these is used once and
    // then taken out of it.
    if (!URL_SYNC) {
      if (searchParams.get('saved') || hasSearchParams(searchParams)) setSearchParams({}, { replace: true })
    }

    // The address says which view, as it does when the page is restored from
    // its cache: /feed?map=1 (the sidebar's "Map") opens on the map and /feed
    // (Browse) on the list, whichever one was used last time.
    if (!searchParams.get('hood')) next = { ...next, view: searchParams.get('map') === '1' && mapsEnabled() ? 'map' : 'list' }

    setCriteria(next)
    criteriaRef.current = next
    // With the search in the address: the address now says exactly this
    // search, in its one form (a saved search's id, an older link's id and a
    // name in another order are all rewritten). `apply` and `filters` are
    // left for their own effects below, which write it when they are done.
    if (URL_SYNC && !searchParams.get('apply') && searchParams.get('filters') !== '1') writeAddress(next, 'replace')
    setReady(true)
    await runSearch(next, hidden)
  }

  async function saveRememberedTap() {
    const tap = takeTap(browserStorage(), '/feed', { actions: ['save'] })
    if (!tap?.id) return
    try {
      // `hidden` is deliberately not passed: this touches `liked` alone.
      const { error } = await setLiked(uid, tap.id, true)
      if (error) { console.error('Save after sign-up failed:', error); return }
      setLikedIds(prev => new Set(prev).add(tap.id))
      toast.success('Saved. Find it under Saved.')
    } catch (err) {
      console.error('Save after sign-up failed:', err)
    }
  }

  // After coming back to a restored feed: the hearts may have changed on the
  // listing page, so they are read again. hiddenIds is NOT touched. A home
  // hidden meanwhile is treated like any other hide made this session: it
  // goes into sessionHidden and is filtered here in the browser.
  async function refreshSwipes() {
    if (!isRenter) return
    const { data, error } = await getMySwipes(uid, 'listing_id, liked, hidden')
    if (error || !data) return
    // A home un-hidden or removed in Saved meanwhile has to come back. The
    // frozen list cannot be edited in place (paging depends on it), so the
    // restored feed is dropped and loaded again from the top, with a newly
    // read list. That is what every visit to Browse did before the cache.
    const stillHidden = new Set(data.filter(s => s.hidden).map(s => s.listing_id))
    const cameBack = [...hiddenRef.current, ...sessionHiddenRef.current].some(id => !stillHidden.has(id))
    if (cameBack) {
      feedCache = null
      sessionHiddenRef.current = new Set()
      setSessionHidden(new Set())
      window.scrollTo(0, 0)
      await init()
      return
    }
    setLikedIds(new Set(data.filter(s => s.liked).map(s => s.listing_id)))
    const frozen = new Set(hiddenRef.current)
    const fresh = data.filter(s => s.hidden && !frozen.has(s.listing_id) && !sessionHiddenRef.current.has(s.listing_id)).map(s => s.listing_id)
    if (fresh.length === 0) return
    setSessionHidden(prev => { const next = new Set(prev); fresh.forEach(id => next.add(id)); return next })
    setListings(prev => prev.filter(l => !fresh.includes(l.id)))
    setPoints(prev => prev.filter(p => !fresh.includes(p.id)))
    // The number in the heading leaves these out too. Whether each one was
    // part of this search is not known here, so the database is asked again.
    sessionHiddenRef.current = new Set([...sessionHiddenRef.current, ...fresh])
    readTotal(criteriaRef.current, hiddenRef.current)
  }

  async function fetchPage(pageNum, crit, hidden) {
    const { data, error } = await searchListings({
      filters: crit.filters, neighborhoodIds: crit.neighborhoodIds, area: crit.area, sort: crit.sort,
      exclude: hidden, page: pageNum, pageSize: PAGE,
    })
    if (error) {
      console.error('Feed fetch failed:', error)
      return { rows: [], more: false, failed: true }
    }
    // hasMore is computed from the RAW row count, before contacts are attached,
    // so it still reflects what the server returned.
    const more = (data || []).length === PAGE
    // An agent's name, email and phone are read for a renter only: the tour
    // form is the one thing here that uses them, and only a renter gets it.
    // A visitor, a poster or an admin is never handed them.
    const withContacts = isRenter ? await attachPosterContacts(data || []) : (data || []).map(l => ({ ...l, profiles: null }))
    // Next upcoming open house per card, for the "Open house Sat" chip.
    const nextOpenHouse = await getNextOpenHouses(withContacts.map(l => l.id))
    return { rows: withContacts.map(l => ({ ...l, next_open_house: nextOpenHouse[l.id] || null })), more, failed: false }
  }

  // The map shows pins when it is on screen: always beside the list on a
  // wide screen, and in the map view on a phone.
  const wantsPoints = (crit) => mapsEnabled() && (wideRef.current || crit.view === 'map')

  // A new search from page 0. Later responses to an older search are dropped.
  async function runSearch(crit, hidden) {
    const seq = ++requestSeq.current
    setLoading(true)
    setLoadError(false)
    setMoreError(false)
    setPeekId(null)
    mapApi.current?.select(null)
    setListings([])
    setPage(0)
    setHasMore(false)
    // The number for the heading: asked beside the first page and not waited
    // for. The pages and the pins take only the frozen list (`hidden`); the
    // count also leaves out what was hidden in this visit, so it is the
    // number of Cunas the list can show.
    setTotal(null)
    readTotal(crit, hidden)
    if (wantsPoints(crit)) ensurePoints(crit, hidden)
    const { rows, more, failed } = await fetchPage(0, crit, hidden)
    if (seq !== requestSeq.current) return
    setListings(rows.filter(l => !sessionHiddenRef.current.has(l.id)))
    setPage(0)
    setHasMore(more)
    setLoadError(failed)
    setLoading(false)
    if (failed) return
    window.scrollTo(0, 0)
  }

  // How many Cunas the search has (countListings in src/lib/search.js: the
  // same search as the list, counted by the database). An answer that comes
  // back after a newer search has started, or after a newer count was asked
  // for, is dropped. It reads only refs, so any render's copy will do.
  function readTotal(crit, hidden) {
    const seq = requestSeq.current
    const mine = ++totalSeq.current
    totalWaiting.current = true
    countListings({
      filters: crit.filters, neighborhoodIds: crit.neighborhoodIds, area: crit.area,
      exclude: [...hidden, ...sessionHiddenRef.current],
    }).then(({ count, error }) => {
      if (seq !== requestSeq.current || mine !== totalSeq.current) return
      totalWaiting.current = false
      if (error) console.error('Count failed:', error)
      setTotal(!error && Number.isFinite(count) ? count : null)
    })
  }

  // Pins for one set of criteria, asked once. An answer for criteria that
  // have since changed is dropped.
  async function ensurePoints(crit, hidden) {
    const key = pointsKeyOf(crit)
    if (pointsKey.current === key) return
    pointsKey.current = key
    const { data, error } = await searchListingPoints({
      filters: crit.filters, neighborhoodIds: crit.neighborhoodIds, area: crit.area, exclude: hidden,
    })
    if (pointsKey.current !== key) return
    if (error) {
      console.error('Map points failed:', error)
      // Forgotten, so the next time the map comes on screen it asks again.
      pointsKey.current = null
      setPoints([]); setPointsCount(null)
      return
    }
    const pts = (data || []).filter(p => !sessionHiddenRef.current.has(p.id))
    setPoints(pts)
    // How many rows the read gave back, before this visit's hidden homes
    // came off: a full read is what tells the map it is not everything.
    setPointsCount((data || []).length)
  }

  async function loadMore({ retry = false } = {}) {
    if (loadingMoreRef.current || loading || !hasMore) return
    // After a failed page the list waits for "Try again" instead of asking
    // over and over while the sentinel sits on screen.
    if (moreError && !retry) return
    loadingMoreRef.current = true
    setLoadingMore(true)
    setMoreError(false)

    const next = page + 1
    const seq = requestSeq.current
    const { rows, more, failed } = await fetchPage(next, criteriaRef.current, hiddenIds)
    if (seq !== requestSeq.current) { loadingMoreRef.current = false; setLoadingMore(false); return }

    if (failed) {
      // Nothing moves: the same page is asked for again on "Try again".
      setMoreError(true)
      setLoadingMore(false)
      loadingMoreRef.current = false
      return
    }

    // `more` is the RAW row count from fetchPage, deliberately not the filtered
    // length: a page that filters down to 9 would otherwise end the feed early.
    setListings(prev => [...prev, ...rows.filter(l => !sessionHidden.has(l.id))])
    setPage(next)
    setHasMore(more)
    setLoadingMore(false)
    loadingMoreRef.current = false
  }

  // Sentinel at the bottom of the list. rootMargin gives it a head start so the
  // next page is usually already in flight by the time the user reaches the end.
  useEffect(() => {
    const el = sentinelRef.current
    if (!el) return
    const observer = new IntersectionObserver(
      entries => { if (entries[0].isIntersecting) loadMore() },
      { rootMargin: '300px' }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [hasMore, loading, page, criteria, hiddenIds, sessionHidden, listings.length, moreError]) // eslint-disable-line react-hooks/exhaustive-deps

  // Every criteria change: new search, and the state is remembered (debounced).
  // `address` says what the change does to the address when the search is
  // kept there: 'push' adds a step that Back undoes (a change made with the
  // bar, a chip, Clear all, the sort, Rent / Buy), 'replace' rewrites the
  // step in place (a tap on the map, List / Map), 'none' leaves it alone
  // (the change came FROM the address).
  function applyCriteria(patch, { refetch = true, refit = false, address = 'push' } = {}) {
    const next = { ...criteriaRef.current, ...patch }
    // "Net effective" means nothing for a sale: fall back to the default order.
    if (next.filters.listing_type === 'sale' && next.sort === 'net_asc') next.sort = DEFAULT_SORT
    setCriteria(next)
    // At once, not at the next render: a second change in the same moment
    // builds on this one, and writeAddress() reads it.
    criteriaRef.current = next
    if (address !== 'none') writeAddress(next, address)
    // The frozen list, read through its ref: toggleArea below keeps the first
    // render's copy of this function, and that render's `hiddenIds` is the
    // empty list from before init() read the real one.
    // A search made with the filters moves the map to its new pins. A tap on
    // a neighborhood or a drawn area leaves the map where the person put it.
    // Only when new pins are on their way: with the same pins nothing would
    // use the refit up, and a later neighborhood tap would move the map.
    if (refit && pointsKeyOf(next) !== pointsKey.current) mapApi.current?.refit()
    if (refetch) runSearch(next, hiddenRef.current)
    // The last search is remembered on a renter's own profile. A visitor's
    // lives in this page only; nothing is written for them.
    if (!isRenter) return
    clearTimeout(persistTimer.current)
    persistTimer.current = setTimeout(() => {
      saveSearchState(uid, {
        filters: filtersForServer(next.filters), sort: next.sort,
        neighborhood_ids: next.neighborhoodIds, area: next.area, view: next.view,
      }).then(({ error }) => { if (error) console.error('Search state not saved:', error) })
    }, 800)
  }

  // A search offered in the chat ("Show these homes", "See homes")
  // arrives as /feed?apply=<n> (older links add view=browse) with the criteria stashed for
  // this tab. Only what the card showed is applied.
  const applyKey = searchParams.get('apply')
  useEffect(() => {
    if (!applyKey || !ready) return
    const s = takeSearch()
    if (s) {
      applyCriteria({
        filters: normalizeFilters({ ...EMPTY_FILTERS, ...(s.filters || {}) }),
        neighborhoodIds: Array.isArray(s.neighborhoodIds) ? s.neighborhoodIds.filter(id => neighborhoods.some(n => n.id === id)) : [],
        area: null,
        ...(SORTS.some(x => x.id === s.sort) ? { sort: s.sort } : {}),
      }, { refit: true, address: 'none' })
    }
    // `apply` leaves the address. With the search kept there, the step it
    // arrived on becomes the search itself, so Back does not run it twice.
    if (URL_SYNC) writeAddress(criteriaRef.current, 'replace')
    else setSearchParams({}, { replace: true })
  }, [applyKey, ready]) // eslint-disable-line react-hooks/exhaustive-deps

  // /feed?filters=1 asks the search bar for the filters once, so beds, area
  // and budget come first: on a phone the Filters sheet opens; on a wide
  // screen nothing opens and the Location button takes the keyboard. The
  // param is then taken out of the address.
  const wantsFilters = searchParams.get('filters') === '1'
  useEffect(() => {
    if (!wantsFilters || !ready) return
    setOpenSignal(n => n + 1)
    if (URL_SYNC) { writeAddress(criteriaRef.current, 'replace'); return }
    const rest = new URLSearchParams(searchParams)
    rest.delete('filters')
    setSearchParams(rest, { replace: true })
  }, [wantsFilters, ready]) // eslint-disable-line react-hooks/exhaustive-deps

  const toggleArea = useCallback((id) => {
    // A tap on the map while a pin's card is open only closes the card.
    if (peekIdRef.current) { setPeekId(null); mapApi.current?.select(null); return }
    const ids = criteriaRef.current.neighborhoodIds
    const next = ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]
    applyCriteria({ neighborhoodIds: next }, MAP_TAP)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  function clearAreas() { applyCriteria({ neighborhoodIds: [], area: null }, MAP_TAP) }
  function setView(view) { applyCriteria({ view }, { refetch: false, address: 'replace' }) }

  // "Save this to your profile?" was tapped in Ask Cuna while Browse is on
  // screen (the chat panel floats over it). The search just saved is applied
  // here at once, so the next filter change in Browse cannot write the older
  // search back over it. The view stays as it is. Like toggleArea, this keeps
  // the first render's applyCriteria, which reads only refs; the frozen list
  // of hidden Cunas is used as it is.
  useEffect(() => {
    const onSaved = (e) => {
      const state = e.detail?.state
      if (!isRenter || !snap.current?.ready || !state || typeof state !== 'object') return
      const { filters, neighborhoodIds, area, sort } = criteriaFromState({ ...state, view: criteriaRef.current.view })
      // 'replace': a tap in the chat adds no Browse step, so Back cannot
      // bring the older search back and save it over this one.
      applyCriteria({ filters, neighborhoodIds, area, sort }, { refit: true, address: 'replace' })
    }
    window.addEventListener('cuna:search-saved', onSaved)
    return () => window.removeEventListener('cuna:search-saved', onSaved)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // The address changed and this page did not write it: Back, Forward, the
  // menu's Browse or Map link, or a link opened while Browse is on screen.
  // (Only with the search kept in the address.)
  //   a search in the address        -> that search, and the view it names
  //   the header's Rent or Buy link  -> only the kind changes; the rest of the
  //                                     search stays, and the lit link is no
  //                                     change (isKindOnly, kindOnlySearch)
  //   none, by Back or Forward       -> Rent with nothing chosen
  //   none, by a link                -> the search stays; only the view follows
  // The list is read again only when the search or its order really differs.
  // The frozen hidden list is used as it is. An address with `apply`, `saved`
  // or `filters` is left to the code that handles those.
  const here = location.pathname + location.search
  useEffect(() => {
    if (!URL_SYNC || !ready) return
    if (here === ownAddress.current) return
    // One of this page's own writes is on its way: wait for it to land.
    if (here !== locationRef.current.pathname + locationRef.current.search) return
    if (searchParams.get('apply') || searchParams.get('saved') || searchParams.get('filters') === '1') return
    ownAddress.current = here
    const now = criteriaRef.current
    const hoods = hoodsRef.current
    const asked = searchFromParams(searchParams, hoods)
    // Not by Back or Forward: a step in the history is the search it was.
    const kindLink = asked && navigationType !== 'POP' && isKindOnly(location.state) ? kindOnlySearch(now, asked.filters.listing_type) : null
    // The header's Rent or Buy changes the kind only: someone on the map stays on the map.
    const view = kindLink ? now.view : (searchParams.get('map') === '1' && mapsEnabled() ? 'map' : 'list')
    const want = kindLink
      ? { filters: kindLink.filters, neighborhoodIds: kindLink.neighborhoodIds, area: kindLink.area, sort: kindLink.sort }
      : asked
      ? { filters: asked.filters, neighborhoodIds: asked.neighborhoodIds, area: asked.area, sort: asked.sort || DEFAULT_SORT }
      : navigationType === 'POP' ? { ...criteriaFromState(null) } : null
    // Compared as addresses, the one form both are written in.
    const changed = Boolean(want) && browsePath(want, hoods) !== browsePath(now, hoods)
    const next = changed ? { ...want, view } : { ...now, view }
    applyCriteria(next, { refetch: changed, refit: changed, address: 'none' })
    writeAddress(next, 'replace')
  }, [here, ready]) // eslint-disable-line react-hooks/exhaustive-deps

  // The address and the view agree: /feed?map=1 is the map, /feed the list,
  // so the sidebar's Browse and Map both work and the right one is lit.
  // Pressing Map or Browse in the sidebar changes the address, and the view
  // follows; the List / Map button on this page changes the view, and the
  // address follows. Only the view changes: no new search, paging untouched.
  const mapParam = searchParams.get('map') === '1'
  const lastMapParam = useRef(mapParam)
  const mapShowing = criteria.view === 'map' && mapsEnabled()
  useEffect(() => {
    if (URL_SYNC) return   // the effect above follows the whole address, the view included
    if (!ready) { lastMapParam.current = mapParam; return }
    if (lastMapParam.current === mapParam) return
    lastMapParam.current = mapParam
    if (!mapsEnabled()) return
    const want = mapParam ? 'map' : 'list'
    if (criteriaRef.current.view !== want) setView(want)
  }, [mapParam, ready]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!ready || mapShowing === mapParam) return
    lastMapParam.current = mapShowing
    // With the search kept in the address, the one writer puts the view
    // beside it, so the search is never wiped from here.
    if (URL_SYNC) { writeAddress(criteriaRef.current, 'replace'); return }
    // Otherwise every other parameter this page takes (saved, hood, apply)
    // is used once and cleared, so the address is only ever /feed or /feed?map=1.
    setSearchParams(mapShowing ? { map: '1' } : {}, { replace: true })
  }, [mapShowing, ready]) // eslint-disable-line react-hooks/exhaustive-deps

  // The map pane is on screen: beside the list (wide) or instead of it (phone).
  const mapOnScreen = mapsEnabled() && (wide || mapShowing)
  useEffect(() => { if (mapOnScreen) setMapEver(true) }, [mapOnScreen])
  // Pins are fetched when the map comes on screen with criteria it has no
  // pins for yet (the first time, or after a search made from the list).
  useEffect(() => {
    if (ready && mapOnScreen) ensurePoints(criteriaRef.current, hiddenRef.current)
  }, [ready, mapOnScreen, criteria.filters, criteria.neighborhoodIds, criteria.area]) // eslint-disable-line react-hooks/exhaustive-deps

  // Phone: List and Map are both kept mounted and swapped with CSS. Going to
  // the map scrolls to the top; coming back puts the list where it was.
  const wasMapShowing = useRef(mapShowing)
  useLayoutEffect(() => {
    const was = wasMapShowing.current
    wasMapShowing.current = mapShowing
    if (wide || !ready) return
    if (mapShowing) window.scrollTo(0, 0)
    else if (was) window.scrollTo(0, scrollYRef.current)
  }, [mapShowing, wide, ready])
  // A map that was hidden, or whose box changed size, has to be told.
  useEffect(() => {
    if (!mapOnScreen) return
    mapApi.current?.resize()
    const timer = setTimeout(() => mapApi.current?.resize(), 260)   // after the sidebar has finished sliding
    return () => clearTimeout(timer)
  }, [mapOnScreen, wide, shell.collapsed])

  // The card handlers are the same functions on every render, so a card
  // (memoised) does not redraw, and lose its photo position, when another
  // card changes.
  const toggleLike = useCallback(async (listing) => {
    if (likePending.current.has(listing.id)) return
    likePending.current.add(listing.id)
    const wasLiked = likedRef.current.has(listing.id)
    const firstEver = !wasLiked && likedRef.current.size === 0

    // `hidden` is deliberately not passed: liking must not disturb a hide.
    const { error } = await setLiked(uid, listing.id, !wasLiked)
    likePending.current.delete(listing.id)

    if (error) {
      console.error('Like failed:', error)
      toast.error("That didn't save. Try again.")
      return
    }

    setLikedIds(prev => {
      const next = new Set(prev)
      if (wasLiked) next.delete(listing.id)
      else next.add(listing.id)
      return next
    })
    // The first saved home, once ever for this person on this device.
    if (firstEver && markFirst(uid, 'first_save')) {
      setParty(true)
      toast.success('Saved. Find it under Saved.')
    }
  }, [uid])

  const hideListing = useCallback(async (listing) => {
    // `liked` is deliberately not passed: hiding preserves an existing like,
    // so un-hiding later restores it to Saved intact.
    const { error } = await setHidden(uid, listing.id, true)

    if (error) {
      console.error('Hide failed:', error)
      toast.error("That didn't work. Try again.")
      return
    }

    setSessionHidden(prev => new Set(prev).add(listing.id))
    setListings(prev => prev.filter(l => l.id !== listing.id))
    setPoints(prev => prev.filter(p => p.id !== listing.id))
    setPeekId(id => (id === listing.id ? null : id))
    // One fewer in the heading. It was in the list, so it was in the count.
    // A count still on its way was asked with this Cuna in it: asked again.
    sessionHiddenRef.current = new Set(sessionHiddenRef.current).add(listing.id)
    if (totalWaiting.current) readTotal(criteriaRef.current, hiddenRef.current)
    else setTotal(n => (typeof n === 'number' && n > 0 ? n - 1 : n))
    toast.success('Hidden. Bring it back under Saved.')
  }, [uid])

  const openTour = useCallback((listing) => setTourListing(listing), [])

  // A visitor: each of these needs an account. Nothing is written. The tap
  // is remembered in this browser (src/lib/keepPlace.js), a short line says
  // why, and the person goes to Create account and comes back to the same
  // search. They read criteriaRef, so they are the same functions on every
  // render, like the renter's handlers above.
  // The way back is plain /feed when nothing was chosen (browsePath), so a
  // renter who signs in from here gets their own remembered search back.
  const feedAddress = () => browsePath(criteriaRef.current, hoodsRef.current)
  const askToSave = useCallback((listing) => {
    const here = feedAddress()
    rememberTap(browserStorage(), { path: here, action: 'save', id: String(listing.id) })
    toast('Sign up to save Cunas.')
    navigate(signUpDoor(here))
  }, [navigate]) // eslint-disable-line react-hooks/exhaustive-deps
  // The tour form is on the listing page, which opens it again once the
  // person is back (ListingDetail.jsx). It is never opened here for a visitor.
  const askToTour = useCallback((listing) => {
    rememberTap(browserStorage(), { path: '/listing/' + listing.id, action: 'tour', id: String(listing.id) })
    toast('Sign up to request a tour.')
    navigate(signUpDoor('/listing/' + listing.id))
  }, [navigate])

  // What a card is given. A visitor cannot hide a home, so their menu holds
  // only Request a tour. A poster or an admin gets none of the three, and
  // the card then draws no heart and no menu.
  const onCardSave = isRenter ? toggleLike : visitor ? askToSave : undefined
  const onCardHide = isRenter ? hideListing : undefined
  const onCardTour = isRenter ? openTour : visitor ? askToTour : undefined
  const canSaveSearch = isRenter || visitor

  // Hovering a card lights up its pin, and the other way round. Both go
  // straight to the map and the DOM: no state, so the list does not redraw.
  const hoverCard = useCallback((id) => mapApi.current?.highlight(id), [])
  const cardNode = (id) => {
    try { return listRef.current?.querySelector(`[data-listing-id="${CSS.escape(String(id))}"]`) || null } catch { return null }
  }
  const unlightCards = () => {
    listRef.current?.querySelectorAll('.ls-card.is-highlighted').forEach(el => el.classList.remove('is-highlighted'))
  }
  const hoverPin = useCallback((id) => {
    unlightCards()
    if (id) cardNode(id)?.classList.add('is-highlighted')
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  // Pressing a pin: beside the list, scroll to its card when that card is
  // loaded; otherwise (and always on a phone) show the home as a small card
  // on the map.
  const selectPin = useCallback((id) => {
    mapApi.current?.select(id)
    const node = wideRef.current ? cardNode(id) : null
    if (node) {
      setPeekId(null)
      unlightCards()   // only one card is lit at a time (a touch screen never sends "pointer left")
      node.scrollIntoView({ block: 'center', behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
      node.classList.add('is-highlighted')
      node.querySelector('.ls-link')?.focus({ preventScroll: true })
      return
    }
    setPeekId(id)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const closePeek = useCallback(() => { setPeekId(null); mapApi.current?.select(null) }, [])

  async function openSave() {
    if (visitor) {
      toast('Sign up to save searches and get alerts.')
      navigate(signUpDoor(feedAddress()))
      return
    }
    if (!isRenter) return
    // A search with a top number of bedrooms or a move-in date: ask once
    // what alerts understand (alertKeys() makes the request, in
    // src/lib/savedSearches.js), so the sheet says what will really be saved.
    const asked = filtersForServer(criteria.filters)
    const keys = asked.beds_max !== undefined || asked.move_in !== undefined ? await alertKeys() : saveKeys
    setSaveKeys(keys)
    setSaveName(summaryOf(activeFilterChips(filtersForAlerts(criteria.filters, keys), placeChips, criteria.area)).slice(0, 60))
    setSaveError('')
    setSaveOpen(true)
  }

  async function saveSearch() {
    // Enter in the name field comes straight here, not through the button,
    // so the button's own "busy" guard does not cover it.
    if (savingRef.current || !isRenter) return
    const name = saveName.trim()
    if (!name) { setSaveError('Give the search a name so you can find it later.'); return }
    savingRef.current = true
    setSaving(true)
    setSaveError('')
    const { error } = await createSavedSearch(uid, {
      name, filters: criteria.filters, neighborhoodIds: criteria.neighborhoodIds, area: criteria.area,
    })
    savingRef.current = false
    setSaving(false)
    if (error) {
      console.error('Save search failed:', error)
      setSaveError(savedSearchError(error))
      return
    }
    setSaveOpen(false)
    toast.success('Search saved. Alerts are on.')
  }

  // The live number on the Filters sheet's button ("Show 42 Cunas"). The
  // same search as the list, and the same exclude as the heading's number
  // (the frozen hidden list plus what was hidden in this visit), so the two
  // numbers agree.
  const countFor = useCallback(({ filters, neighborhoodIds }) => countListings({
    filters, neighborhoodIds, area: criteriaRef.current.area, exclude: [...hiddenRef.current, ...sessionHiddenRef.current],
  }), [])

  const extras = useListingExtras(listings, { openHouses: false })   // fetchPage already attached the open houses
  const hoodById = useMemo(() => new Map(neighborhoods.map(n => [n.id, n])), [neighborhoods])
  const chosenHoods = useMemo(
    () => criteria.neighborhoodIds.map(id => hoodById.get(id)).filter(Boolean).map(n => ({ id: n.id, name: n.name })),
    [criteria.neighborhoodIds, hoodById],
  )
  // The picked places as chips: a wholly picked borough is ONE chip, "All Brooklyn".
  const placeChips = useMemo(() => selectionChips(criteria.neighborhoodIds, neighborhoods), [criteria.neighborhoodIds, neighborhoods])
  const chips = useMemo(() => activeFilterChips(criteria.filters, placeChips, criteria.area), [criteria.filters, placeChips, criteria.area])
  const activeCount = countActiveFilters(criteria.filters, criteria.neighborhoodIds, criteria.area)
  const sale = criteria.filters.listing_type === 'sale'
  // The browser tab says which page this is (it is a public page now, and a
  // shared link or a second tab should not carry the front page's name).
  useEffect(() => {
    document.title = sale ? 'Cunas for sale in New York City | Cuna' : 'Cunas for rent in New York City | Cuna'
  }, [sale])
  const summaryOf = (chips) => [sale ? 'Cunas for sale' : 'Cunas for rent', ...chips.map(c => c.label)].join(', ')
  // The Save sheet describes the search as it will be STORED: what alerts
  // cannot match yet is left out (filtersForAlerts), and one plain line says
  // so (alertsNote). When alerts understand everything the two are the same.
  const summary = summaryOf(activeFilterChips(filtersForAlerts(criteria.filters, saveKeys), placeChips, criteria.area))
  const saveNote = alertsNote(criteria.filters, saveKeys)
  // Over the list: "214 Cunas for rent in Brooklyn". No number until the
  // database has given one, and none when the list itself did not load.
  const heading = resultsHeading(loadError ? null : total, criteria.filters.listing_type, placeLabel(criteria.neighborhoodIds, neighborhoods, criteria.area))
  const selectedSet = useMemo(() => new Set(criteria.neighborhoodIds), [criteria.neighborhoodIds])
  const clearAll = () => applyCriteria(clearFiltersPatch(criteria.filters), { refit: true })
  const sideBySide = wide && mapsEnabled()
  // An empty list with no filter on. "Cuna is new" is said only when that is
  // the reason: Rent is chosen and no home is being held back by a hide.
  const heldBack = hiddenIds.length > 0 || sessionHidden.size > 0
  const cunaIsNew = !sale && !heldBack

  // The home behind the pressed pin: its full row when the list has it,
  // otherwise the little the pin knows (no photo, so the card hides its photo).
  const peek = useMemo(() => {
    if (!peekId) return null
    const row = listings.find(l => l.id === peekId)
    if (row) return { row, full: true }
    const p = points.find(x => x.id === peekId)
    if (!p) return null
    return { row: { id: p.id, address: p.address, price: p.price, bedrooms: p.bedrooms, neighborhood: p.neighborhood, listing_type: criteria.filters.listing_type }, full: false }
  }, [peekId, listings, points, criteria.filters.listing_type])

  // pointsCount is null until the pins have been read (or when they could
  // not be). After that it is how many rows that read gave back; the line
  // counts the pins on the map right now (points).
  const mapNote = typeof pointsCount !== 'number' ? null
    : mapPinNote(points.length, MAP_PIN_LIMIT, pointsCount, total, { area: Boolean(criteria.area) })

  const pageClass = ['br-page', sideBySide && 'br-wide', shell.fab && 'br-has-fab'].filter(Boolean).join(' ')

  // The one quiet way out of the list. It sits after the homes (or after an
  // empty screen), never above the first photo.
  const exploreLink = (
    <p className="br-explore"><Link to={ROUTES.neighborhoods} className="br-link">Explore neighborhoods</Link></p>
  )

  // The bridge to homes on other sites, in every empty screen and at the end
  // of the list, only while Ask Cuna AND its web search are on
  // (WEB_SEARCH_ENABLED in src/lib/ai.js, the browser twin of the server's
  // AI_WEB_SEARCH_ENABLED): without web search the button would promise
  // something the chat cannot do. The renter taps it: it puts one plain
  // sentence about this search into the chat (otherSitesAsk in
  // src/lib/searchFilters.js) and opens it. Nothing is sent without the tap.
  // A tap while Cuna is still answering says so instead of being dropped.
  const bridgeOn = WEB_SEARCH_ENABLED && Boolean(chat?.enabled)
  const askOtherSites = () => {
    if (chat.busy) toast(OTHER_SITES_BUSY)
    else chat.send(otherSitesAsk(criteria.filters, chosenHoods.map(n => n.name)))
    navigate(ROUTES.ask)
  }
  const bridge = (variant = 'primary', size, label = OTHER_SITES_EMPTY_LABEL) => (bridgeOn
    ? <Button variant={variant} size={size} onClick={askOtherSites}>{label}</Button>
    : null)

  // "Ask Cuna about this search", under the results heading, for a visitor
  // and a renter whenever the chat is on (it needs no web search). The same
  // tap as the bridge: one plain sentence about the search on screen
  // (askCunaAsk in src/lib/searchFilters.js) goes into the chat as the
  // person's own message, then Ask Cuna opens. A drawn area cannot be put
  // into words, so it is left out and the line under the button says so.
  const askOn = Boolean(chat?.enabled) && (visitor || isRenter)
  const askAboutSearch = () => {
    const text = askCunaAsk(criteria.filters, chosenHoods.map(n => n.name))
    if (chat.busy) toast(OTHER_SITES_BUSY)
    else (chat.askAbout ? chat.askAbout : chat.send)(text)
    navigate(ROUTES.ask)
  }

  // "Save search" closes the search bar's row. A visitor is asked for an
  // account; a poster or an admin has no button.
  const saveButton = ready && canSaveSearch && (
    wide
      ? <Button variant="text" size="sm" icon={BookmarkPlus} className="sb-end" onClick={openSave} {...SAVE_SEARCH_TIP}>Save search</Button>
      : <IconButton label="Save this search" icon={BookmarkPlus} className="sb-end" onClick={openSave} {...SAVE_SEARCH_TIP} />
  )

  return (
    <div ref={pageRef} className={pageClass} data-view={mapShowing ? 'map' : 'list'}>
      <div ref={headRef}>
        {/* A visitor on a phone: the one public header, carrying the way back to this search. On a desktop the shell's top bar is the header and this draws nothing. */}
        {visitor && <PublicHeader next={browsePath(criteria, neighborhoods)} />}
        <PageHeader title="Browse" back={false} large sticky={false} className="br-head" />
      </div>
      {/* A direct child of the page, so it stays stuck to the top all the way down the list.
          The ONE search bar, the same component the front page draws: Rent / Buy, the
          filters, then Save search. Each change it hands over is one new search. */}
      <div ref={barRef} className="br-bar">
        <SearchBar
          criteria={criteria} neighborhoods={neighborhoods} wide={wide}
          onChange={(patch) => applyCriteria(patch, { refit: true })}
          countFor={countFor} openSignal={openSignal} end={saveButton}
        />
      </div>
      <div ref={chipsRef}>
        {ready && (
          <ActiveFilterChips
            className="br-chips" chips={chips}
            onRemove={(patch) => applyCriteria(patch, { refit: true })} onClear={clearAll}
          />
        )}
      </div>

      <div className="br-split">
        <section className="br-list" aria-label={sale ? 'Cunas for sale' : 'Cunas for rent'}>
          {ready && (
            <div className="br-results-head">
              <h2 className="br-count">{heading}</h2>
              <SortMenu
                value={criteria.sort} listingType={criteria.filters.listing_type} className="br-sort"
                onChange={(sort) => applyCriteria({ sort })}
              />
            </div>
          )}
          {ready && askOn && (
            <p className="br-ask">
              <Button variant="text" size="sm" onClick={askAboutSearch}>{ASK_CUNA_LABEL}</Button>
              {criteria.area && <span className="br-ask-note">{ASK_CUNA_AREA_NOTE}</span>}
            </p>
          )}
          {ready && !CHAT_ENABLED && isRenter && (
            <SmartSearch currentType={criteria.filters.listing_type} currentSort={criteria.sort} onApply={(next) => applyCriteria(next, { refit: true })} />
          )}
          {ready && !CHAT_ENABLED && isRenter && (
            <AssistantPanel
              user={user}
              onSavedListing={(id) => setLikedIds(prev => new Set(prev).add(id))}
              onRequestTour={(l) => { tourFromAssistant.current = l.id; setTourListing(l) }}
            />
          )}

          {loading ? (
            <ListingListSkeleton layout="grid" count={sideBySide ? 4 : 3} />
          ) : loadError ? (
            <>
              <EmptyState icon={CloudOff} tone="alert" title="Cunas didn't load" text="Check your connection. Your filters are kept.">
                <Button variant="secondary" onClick={() => runSearch(criteriaRef.current, hiddenIds)}>Try again</Button>
              </EmptyState>
              {exploreLink}
            </>
          ) : listings.length === 0 ? (
            // Nothing to show is never a dead end: one solid next step, one quiet one.
            activeCount > 0 ? (
              <>
                <EmptyState
                  title="No matches"
                  text={canSaveSearch
                    ? 'Widen the price or add neighborhoods. Or save this search for an alert.'
                    : 'Widen the price or add neighborhoods.'}
                >
                  {bridge()}
                  <Button variant={bridgeOn ? 'secondary' : 'primary'} onClick={clearAll}>Clear filters</Button>
                  {canSaveSearch && <Button variant={bridgeOn ? 'text' : 'secondary'} onClick={openSave}>Save this search</Button>}
                </EmptyState>
                {exploreLink}
              </>
            ) : cunaIsNew ? (
              // No filter is on, nothing is held back and there is still no
              // rental: say so plainly. Never a stand-in card, never a number.
              <>
                <EmptyState title="No Cunas here yet" text="Cuna is new. The first Cunas are being posted now.">
                  {bridge()}
                  {canSaveSearch && <Button variant={bridgeOn ? 'secondary' : 'primary'} onClick={openSave}>Get alerts</Button>}
                </EmptyState>
                {exploreLink}
              </>
            ) : (
              // Buy with nothing for sale, or every home hidden: "Cuna is
              // new" would be a guess here, so the title only says what is so.
              <>
                <EmptyState
                  title={sale ? 'No Cunas for sale right now' : 'No Cunas for rent right now'}
                  text={heldBack ? 'Hidden Cunas are under Saved.' : undefined}
                >
                  {bridge()}
                  {canSaveSearch && <Button variant={bridgeOn ? 'secondary' : 'primary'} onClick={openSave}>Get alerts</Button>}
                </EmptyState>
                {exploreLink}
              </>
            )
          ) : (
            <>
              <div ref={listRef} className="ls-grid br-cards">
                {listings.map((listing, i) => (
                  <ListingCard
                    key={listing.id}
                    listing={listing}
                    saved={likedIds.has(listing.id)}
                    eager={i === 0}
                    tipIds={i === 0 ? FIRST_CARD_TIPS : undefined}
                    headingLevel={2}
                    onToggleSave={onCardSave}
                    onHide={onCardHide}
                    onRequestTour={onCardTour}
                    onHover={sideBySide ? hoverCard : undefined}
                    extras={extras[listing.id]}
                  />
                ))}
              </div>

              <div ref={sentinelRef} className="br-sentinel" aria-hidden="true" />

              {loadingMore && <ListingListSkeleton layout="grid" count={1} />}

              {moreError && !loadingMore && (
                <div className="br-more" role="alert">
                  <p>More Cunas didn't load.</p>
                  <Button variant="secondary" size="sm" className="btn-neutral" onClick={() => loadMore({ retry: true })}>Try again</Button>
                </div>
              )}

              {!hasMore && !loadingMore && (
                <div className="br-end">
                  <p>
                    {activeCount > 0
                      ? (canSaveSearch
                        ? 'That is every match. Save this search for an alert.'
                        : 'That is every match.')
                      : 'That is every Cuna for now.'}
                  </p>
                  {bridge('secondary', 'sm', OTHER_SITES_LABEL)}
                </div>
              )}

              {/* Only once the list has ended, so it does not move down with each page. */}
              {!hasMore && !loadingMore && exploreLink}

              <FairHousingNotice compact plain />
            </>
          )}
        </section>

        {mapsEnabled() && (mapEver || mapOnScreen) && (
          <aside className="br-map" aria-label="Map">
            {/* Downloaded when the map is first shown. If that download fails, the list stays. */}
            <ChunkBoundary compact className="br-map-box br-map-failed">
            <Suspense fallback={<div className="br-map-box" />}>
            <FeedMap
              ref={mapApi}
              className="br-map-box"
              points={points}
              selectedIds={selectedSet}
              onToggleArea={toggleArea}
              area={criteria.area}
              onAreaChange={polygon => applyCriteria({ area: polygon }, MAP_TAP)}
              onClear={clearAreas}
              onSelectPin={selectPin}
              onHoverPin={sideBySide ? hoverPin : undefined}
              quietHint={Boolean(peek)}
              note={mapNote}
            >
              {peek && (
                <div className={'br-peek' + (peek.full ? '' : ' br-peek-bare')} role="region" aria-label="The Cuna at this pin">
                  <IconButton label="Close this Cuna" icon={X} size="sm" solid className="br-peek-close" onClick={closePeek} />
                  <ListingCard
                    listing={peek.row}
                    size="compact"
                    headingLevel={2}
                    saved={likedIds.has(peek.row.id)}
                    onToggleSave={peek.full ? onCardSave : undefined}
                    onRequestTour={peek.full ? onCardTour : undefined}
                    showActions={peek.full ? { hide: false } : { save: false, hide: false, message: false, tour: false }}
                    extras={extras[peek.row.id]}
                  />
                </div>
              )}
            </FeedMap>
            </Suspense>
            </ChunkBoundary>
          </aside>
        )}
      </div>

      {mapsEnabled() && !wide && ready && (
        <div className="br-viewpill">
          <Button
            variant="secondary" icon={mapShowing ? List : MapIcon} className="br-viewpill-btn"
            aria-label={mapShowing ? 'Show the list' : 'Show the map'}
            onClick={() => setView(mapShowing ? 'list' : 'map')}
          >{mapShowing ? 'List' : 'Map'}</Button>
        </div>
      )}

      <Sheet
        open={saveOpen} onClose={() => setSaveOpen(false)} title="Save this search" size="sm" dismissable={!saving}
        footer={(
          <>
            <Button variant="secondary" onClick={() => setSaveOpen(false)} disabled={saving}>Cancel</Button>
            <Button loading={saving} onClick={saveSearch}>Save search</Button>
          </>
        )}
      >
        <p className="br-save-text">{summary}. You get an alert when a new Cuna matches.</p>
        {saveNote && <p className="br-save-text">{saveNote}</p>}
        <form onSubmit={e => { e.preventDefault(); saveSearch() }}>
          <Field
            label="Name" data-autofocus maxLength={80} placeholder="Two beds in Astoria"
            value={saveName} onChange={e => { setSaveName(e.target.value); if (saveError) setSaveError('') }}
            error={saveError || undefined}
          />
        </form>
      </Sheet>

      {tourListing && isRenter && (
        <RequestTour
          listing={tourListing}
          onClose={() => { tourFromAssistant.current = null; setTourListing(null) }}
          onSent={(l) => {
            // Logged only when the form was opened from the assistant panel.
            if (tourFromAssistant.current === l.id) logAiAction({ kind: 'tour_request', listingId: l.id, summary: `Sent a tour request for ${l.address}.` })
          }}
        />
      )}

      <Celebration active={party} onDone={() => setParty(false)} />
    </div>
  )
}
