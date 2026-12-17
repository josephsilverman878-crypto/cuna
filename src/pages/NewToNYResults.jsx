import { useState, useEffect, useMemo, useRef } from 'react'
import { signUpDoor } from '../lib/keepPlace'
import { Link, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { Train, Clock, Check, Info, Mail, Lock, School, Cross, ChevronDown, ChevronUp, ExternalLink, Compass, SearchX, CheckCircle2 } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabase'
import { QUIZ_PATH } from '../lib/ai'
import { describeAnswers } from '../lib/quizQuestions'
import { quizOwnerId, loadQuizDraft } from '../lib/quizStorage'
import { NEIGHBORHOODS } from '../lib/neighborhoods'
import { matchNeighborhoods, askedPriceRange } from '../lib/neighborhoodMatch'
import { fetchListingsForNeighborhoods } from '../lib/listingsForNeighborhood'
import { nearbyFor, NYC_SCHOOL_SEARCH_URL, SCHOOL_LIST_SCHOOL_YEAR } from '../lib/neighborhoodNearby'
import { Badge, Button, Card, EmptyState, Bone, ListingListSkeleton } from '../components/ui'
import { SubwayRoutes } from '../components/listing/ListingChips'
import PublicPage, { InlineError } from '../components/public/PublicPage'
import HomesGrid from '../components/public/HomesGrid'
import { useSaves } from '../components/public/useSaves'
import { plain } from '../components/public/plain'

const INQUIRY_EMAIL = 'hello@hellocuna.com'
// Top 3 get cards; the rest are candidates for "Nearby with listings".
const SHOWN = 3
const LOOKUP_DEPTH = 10
const RESULTS_PATH = '/new-to-ny/results'
const LOGIN_PATH = `/login?next=${encodeURIComponent(RESULTS_PATH)}`

// A save the visitor asked for before signing in. Survives the trip to /login
// (and to /register, which lands them elsewhere) and completes on return.
const PENDING_SAVE_KEY = 'cuna_newtony_pending_save'
const PENDING_SAVE_TTL_MS = 60 * 60 * 1000 // 1 hour

function readPendingSave() {
  try {
    const raw = window.localStorage.getItem(PENDING_SAVE_KEY)
    if (!raw) return false
    const parsed = JSON.parse(raw)
    const at = Date.parse(parsed?.at || '')
    if (!Number.isFinite(at) || Date.now() - at > PENDING_SAVE_TTL_MS) {
      window.localStorage.removeItem(PENDING_SAVE_KEY)
      return false
    }
    return true
  } catch {
    return false
  }
}

function writePendingSave() {
  try {
    window.localStorage.setItem(PENDING_SAVE_KEY, JSON.stringify({ at: new Date().toISOString() }))
  } catch {
    // Storage blocked: the visitor just presses Save again after signing in.
  }
}

function clearPendingSave() {
  try {
    window.localStorage.removeItem(PENDING_SAVE_KEY)
  } catch {
    // Nothing to do.
  }
}

// Quiz answers only: budget, size, commute and pace. Nothing else goes in.
function mailtoLink(neighborhoodName, answers) {
  const wanted = ['budget', 'size', 'commute_to', 'commute_max', 'pace']
  const rows = describeAnswers(answers).filter(r => wanted.includes(r.id))
  const subject = `Looking in ${neighborhoodName}`
  const body = [
    `I am looking in ${neighborhoodName}. Here is what I told the Cuna quiz:`,
    '',
    ...rows.map(r => `${r.prompt} ${r.value}`),
    '',
    'Please let me know what you have.',
  ].join('\n')
  return `mailto:${INQUIRY_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}

// Ranks 4-10 while signed out: the name and borough are blurred, so the row
// shows that more matches exist without giving them away.
function LockedRow({ result, rank }) {
  const n = result.neighborhood
  return (
    <li>
      <span className="pp-rank" aria-hidden="true">#{rank}</span>
      <span className="pp-locked-text" aria-hidden="true">{n.name}, {n.borough}</span>
      <Lock size={16} aria-hidden="true" />
      <span className="sr-only">Match number {rank}. Sign in to see it.</span>
    </li>
  )
}

function Fallback({ neighborhood, answers, nearby, isBuyer }) {
  return (
    <div className="pp-none">
      <p className="pp-muted">
        {isBuyer
          ? "We don't have homes for sale in this neighborhood yet."
          : 'Nothing listed here right now.'}
      </p>

      <a href={mailtoLink(neighborhood.name, answers)} className="btn-secondary btn-sm">
        <Mail size={15} aria-hidden="true" />
        Tell us what you're looking for
      </a>

      {nearby.length > 0 && (
        <div className="pp-lines">
          <div className="pp-kicker">Nearby with listings</div>
          <ul className="pp-chips">
            {nearby.map(n => (
              <li key={n.id}><Badge>{n.name} · {n.count}</Badge></li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

// Schools, districts and general hospitals inside the neighborhood, from
// src/lib/neighborhoodNearby.js (official NYC/NYS data, static). FAIR HOUSING:
// this section states what is there and nothing about how good it is. Names,
// grade spans, public/charter and district numbers only -- never ratings,
// scores, rankings or demographics. Keep it that way.
function districtLine(nearby) {
  const { primary_district: primary, other_districts: others } = nearby
  if (!primary) return null
  if (!others || others.length === 0) return `School district: District ${primary}`
  const rest = others.length === 1
    ? `District ${others[0]}`
    : `Districts ${others.slice(0, -1).join(', ')} and ${others[others.length - 1]}`
  return `Mostly District ${primary}, part ${rest}`
}

function plural(n, word) {
  return `${n} ${word}${n === 1 ? '' : 's'}`
}

function NearbySection({ neighborhoodId }) {
  const [open, setOpen] = useState(false)
  const nearby = nearbyFor(neighborhoodId)
  if (!nearby) return null

  const schoolCount = nearby.schools.length
  const hospitalCount = nearby.hospitals.length
  const district = districtLine(nearby)
  if (!district && schoolCount === 0 && hospitalCount === 0) return null

  const summary = [plural(schoolCount, 'public school')]
  if (hospitalCount > 0) summary.push(plural(hospitalCount, 'hospital'))
  const listId = 'nearby-' + neighborhoodId

  return (
    <div className="pp-hood-part">
      {district && (
        <div className="pp-hero-line"><School size={15} aria-hidden="true" /><span>{district}</span></div>
      )}

      {(schoolCount > 0 || hospitalCount > 0) && (
        <>
          <div>
            <Button
              variant="text" size="sm" iconRight={open ? ChevronUp : ChevronDown}
              onClick={() => setOpen(o => !o)} aria-expanded={open} aria-controls={listId}
            >
              In this neighborhood: {summary.join(' · ')}
            </Button>
          </div>

          {open && (
            <div id={listId} className="pp-lines">
              {schoolCount > 0 && (
                <>
                  <ul className="pp-places">
                    {nearby.schools.map(s => (
                      <li key={`${s.name}-${s.district}`}>
                        {s.name}
                        <span className="pp-places-sub">
                          {[s.grades, s.kind, `District ${s.district}`].filter(Boolean).join(' · ')}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <p className="pp-source">
                    School list as of the {SCHOOL_LIST_SCHOOL_YEAR} school year.{' '}
                    School assignment depends on your exact address. Check it on{' '}
                    <a href={NYC_SCHOOL_SEARCH_URL} target="_blank" rel="noopener noreferrer" className="pp-link pp-link-ext">
                      the city's school search
                      <ExternalLink size={12} aria-hidden="true" />
                      <span className="sr-only">(opens in a new tab)</span>
                    </a>.
                  </p>
                </>
              )}
              {hospitalCount > 0 && (
                <ul className="pp-places pp-places-icon">
                  {nearby.hospitals.map(h => (
                    <li key={h}><Cross size={14} aria-hidden="true" /><span>{h}</span></li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}

function NeighborhoodCard({ result, answers, rank, listings, listingsLoading, listingsError, onRetryListings, nearby, saves }) {
  const n = result.neighborhood
  const priced = askedPriceRange(answers, n)
  const isBuyer = answers.tenure === 'buy'

  return (
    <Card as="article" padding="none" className="pp-hood">
      <div className="pp-hood-part">
        <div className="pp-hood-head">
          <h2 className="pp-hood-name">{n.name}</h2>
          <span className="pp-rank"><span className="sr-only">Match number </span><span aria-hidden="true">#</span>{rank}</span>
        </div>
        <div className="pp-eyebrow">{n.borough}</div>
        <p className="pp-hood-desc">{plain(n.description)}</p>
      </div>

      {(result.reasons.length > 0 || result.caveats.length > 0) && (
        <div className="pp-hood-two">
          {result.reasons.length > 0 && (
            <div className="pp-hood-part">
              <h3 className="pp-kicker">Why this fits</h3>
              <ul className="pp-checks pp-checks-good">
                {result.reasons.map(reason => (
                  <li key={reason}><Check size={16} aria-hidden="true" /><span>{plain(reason)}</span></li>
                ))}
              </ul>
            </div>
          )}
          {result.caveats.length > 0 && (
            <div className="pp-hood-part">
              <h3 className="pp-kicker">Worth knowing</h3>
              <ul className="pp-checks pp-checks-quiet">
                {result.caveats.map(caveat => (
                  <li key={caveat}><Info size={15} aria-hidden="true" /><span>{plain(caveat)}</span></li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <NearbySection neighborhoodId={n.id} />

      <div className="pp-hood-part">
        <h3 className="pp-kicker">Available on Cuna</h3>
        {listingsLoading ? (
          <ListingListSkeleton count={3} size="compact" layout="grid" />
        ) : listingsError ? (
          <InlineError text="We couldn't load listings just now. The neighborhood match above still stands." onRetry={onRetryListings} />
        ) : listings.length > 0 ? (
          <HomesGrid listings={listings} saves={saves} headingLevel={4} />
        ) : (
          <Fallback neighborhood={n} answers={answers} nearby={nearby} isBuyer={isBuyer} />
        )}
      </div>

      <div className="pp-hood-foot">
        {priced && (
          <div className="pp-hood-price">
            <span>{plain(priced.label)}</span>
            <strong>{plain(priced.text)}</strong>
          </div>
        )}
        <div className="pp-hood-row">
          <Train size={15} aria-hidden="true" />
          <SubwayRoutes routes={n.subway_lines} max={24} />
        </div>
        <div className="pp-hood-row">
          <Clock size={15} aria-hidden="true" />
          <span>
            About {n.commute_minutes.midtown} min to Midtown · about {n.commute_minutes.downtown_fidi} min to the Financial District
          </span>
        </div>
        <p className="pp-source">{plain(n.data_note)}</p>
      </div>
    </Card>
  )
}

export default function NewToNYResults() {
  const navigate = useNavigate()
  const { user, profile, loading } = useAuth()
  const saves = useSaves()
  const [answers, setAnswers] = useState(null)
  const [loaded, setLoaded] = useState(false)
  const [saveState, setSaveState] = useState('idle') // idle | saving | saved | error
  // Guards the deferred save so it runs once, not on every re-render.
  const autoSaveRan = useRef(false)
  const [listingsByHood, setListingsByHood] = useState({})
  const [listingsLoading, setListingsLoading] = useState(false)
  const [listingsError, setListingsError] = useState(false)
  const [listingsTry, setListingsTry] = useState(0)

  // Same owner rule as the quiz itself: wait for auth to resolve, then read
  // only a draft this visitor is allowed to see. Reading while `loading` is
  // true would evaluate a signed-in user as 'anon' and hide their own draft.
  const ownerId = quizOwnerId(user)

  useEffect(() => {
    if (loading) return
    const draft = loadQuizDraft(ownerId)
    const found = draft?.answers
    setAnswers(found && Object.keys(found).length ? found : null)
    setLoaded(true)
  }, [loading, ownerId])

  const results = useMemo(
    () => (answers ? matchNeighborhoods(answers, NEIGHBORHOODS) : []),
    [answers]
  )

  // Success feedback for both ways a save can finish (the button, and the
  // save completed after signing in).
  function saved() {
    setSaveState('saved')
    toast.success('Saved to your account.')
  }

  // Completes a save the visitor asked for before signing in. Nothing is ever
  // written without that earlier button press.
  useEffect(() => {
    if (autoSaveRan.current) return
    if (!answers || !user || profile?.role !== 'renter') return
    if (!readPendingSave()) return
    autoSaveRan.current = true
    clearPendingSave()
    setSaveState('saving')
    const now = new Date().toISOString()
    supabase
      .from('renter_profiles')
      .upsert({ id: user.id, quiz_answers: answers, quiz_saved_at: now, updated_at: now })
      .then(({ error }) => {
        if (error) throw error
        saved()
      })
      .catch(err => {
        console.error('Saving quiz answers failed:', err)
        setSaveState('error')
      })
  }, [answers, user, profile?.role]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!answers || results.length === 0) return
    let cancelled = false
    const ids = results.slice(0, LOOKUP_DEPTH).map(r => r.neighborhood.id)
    setListingsLoading(true)
    setListingsError(false)
    fetchListingsForNeighborhoods(ids, answers)
      .then(map => { if (!cancelled) setListingsByHood(map) })
      .catch(err => {
        // Quiet failure: the neighborhood results are still worth showing.
        console.error('Listings fetch failed:', err)
        if (!cancelled) setListingsError(true)
      })
      .finally(() => { if (!cancelled) setListingsLoading(false) })
    return () => { cancelled = true }
  }, [answers, results, listingsTry])

  const isRenter = profile?.role === 'renter'
  // Posters get every result and no save option; everyone else may save.
  const canSave = !user || isRenter

  async function persist(toSave) {
    setSaveState('saving')
    try {
      const now = new Date().toISOString()
      // Same upsert shape Profile.jsx uses: the row's primary key is the user id.
      const { error } = await supabase.from('renter_profiles').upsert({
        id: user.id,
        quiz_answers: toSave,
        quiz_saved_at: now,
        updated_at: now,
      })
      if (error) throw error
      saved()
    } catch (err) {
      console.error('Saving quiz answers failed:', err)
      setSaveState('error')
    }
  }

  function handleSave() {
    if (saveState === 'saving' || saveState === 'saved') return
    if (!user) {
      // Remember the intent, then go create an account (or sign in, for a
      // browser that has had one) and come back here.
      writePendingSave()
      navigate(signUpDoor(RESULTS_PATH))
      return
    }
    if (!isRenter) return
    clearPendingSave()
    persist(answers)
  }

  if (!loaded) {
    return (
      <PublicPage title="Your neighborhoods" fallback={QUIZ_PATH}>
        <div className="pp-hoods" role="status" aria-label="Loading">
          {[0, 1].map(i => (
            <Card key={i} className="pp-card" aria-hidden="true">
              <Bone width="44%" height={28} /><Bone width="24%" height={12} /><Bone width="92%" /><Bone width="78%" /><Bone height={120} radius={12} />
            </Card>
          ))}
        </div>
      </PublicPage>
    )
  }

  if (!answers) {
    return (
      <PublicPage title="Your neighborhoods" fallback={QUIZ_PATH}>
        <EmptyState icon={Compass} title="No answers saved yet" text="Take the quiz and we'll show you the neighborhoods that fit.">
          <Link className="btn-primary" to={QUIZ_PATH}>Take the quiz</Link>
        </EmptyState>
      </PublicPage>
    )
  }

  const top = results.slice(0, SHOWN)
  const summary = describeAnswers(answers)
  const retryListings = () => setListingsTry(n => n + 1)

  // Any ranked neighborhood that actually has listings, for the fallback block.
  const withListings = results
    .map(r => ({
      id: r.neighborhood.id,
      name: r.neighborhood.name,
      count: (listingsByHood[r.neighborhood.id] || []).length,
    }))
    .filter(x => x.count > 0)

  const card = (result, rank) => (
    <NeighborhoodCard
      key={result.neighborhood.id}
      result={result}
      answers={answers}
      rank={rank}
      listings={listingsByHood[result.neighborhood.id] || []}
      listingsLoading={listingsLoading}
      listingsError={listingsError}
      onRetryListings={retryListings}
      nearby={withListings.filter(x => x.id !== result.neighborhood.id).slice(0, 4)}
      saves={saves}
    />
  )

  return (
    <PublicPage
      title={top.length ? 'Your neighborhoods' : 'No matches yet'}
      subtitle={top.length ? `Based on what you told us, ${top.length === 1 ? 'this is the closest fit' : `these ${top.length} fit best`}.` : undefined}
      fallback={QUIZ_PATH}
    >
      {top.length > 0 ? (
        <>
          {canSave && (
            <div className="pp-lines">
              <div className="pp-results-top">
                {saveState === 'saved' ? (
                  <span className="pp-saved" role="status"><CheckCircle2 size={18} aria-hidden="true" />Saved to your account</span>
                ) : (
                  <Button onClick={handleSave} loading={saveState === 'saving'}>
                    {saveState === 'saving' ? 'Saving' : 'Save my results'}
                  </Button>
                )}
                {!user && saveState !== 'saved' && <span className="pp-muted">You will sign in first. Your answers stay here.</span>}
              </div>
              {saveState === 'error' && (
                <p className="pp-error" role="alert">We couldn't save your results just now. Press the button to try again.</p>
              )}
            </div>
          )}

          <div className="pp-hoods">
            {top.map((result, i) => card(result, i + 1))}
          </div>

          {results.length > SHOWN && (
            <section className="pp-section" aria-labelledby="more-hoods">
              <h2 className="pp-h2" id="more-hoods">See more neighborhoods</h2>

              {user ? (
                <div className="pp-hoods">
                  {results.slice(SHOWN, LOOKUP_DEPTH).map((result, i) => card(result, SHOWN + i + 1))}
                </div>
              ) : (
                <>
                  <ul className="pp-locked">
                    {results.slice(SHOWN, LOOKUP_DEPTH).map((result, i) => (
                      <LockedRow key={result.neighborhood.id} result={result} rank={SHOWN + i + 1} />
                    ))}
                  </ul>
                  <div className="pp-cta">
                    <p className="pp-muted">Sign in to see all your matches.</p>
                    <Link className="btn-secondary" to={LOGIN_PATH}>Sign in</Link>
                  </div>
                </>
              )}
            </section>
          )}
        </>
      ) : (
        <Card>
          <EmptyState icon={SearchX} tone="quiet" compact title="Nothing in our current data fits that budget" text="Try adjusting it. We would rather show you nothing than a place you cannot afford.">
            <Link className="btn-primary" to={QUIZ_PATH}>Adjust your answers</Link>
          </EmptyState>
        </Card>
      )}

      <details className="pp-answers">
        <summary>Your answers<ChevronDown size={18} aria-hidden="true" /></summary>
        <Card padding="none">
          <dl>
            {summary.map(row => (
              <div key={row.id}>
                <dt>{plain(row.prompt)}</dt>
                <dd>{plain(row.value)}</dd>
              </div>
            ))}
          </dl>
        </Card>
      </details>

      {top.length > 0 && (
        <div className="pp-cta">
          <Link className="btn-secondary" to={QUIZ_PATH}>Retake the quiz</Link>
        </div>
      )}
    </PublicPage>
  )
}
