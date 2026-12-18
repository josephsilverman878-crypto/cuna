import { useState, useEffect } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { getSaveCounts } from '../lib/swipes'
import { listingStats } from '../lib/stats'
import { leadKindCounts, leadKindLine } from '../lib/posterStats'
import { fetchLeads } from '../lib/leads'
import { posterListings } from '../lib/bigReads'
import { cutNote } from '../lib/readAll'
import ListingStats from '../components/ListingStats'
import PostingHelp from '../components/PostingHelp'
import { AskCunaEntry } from '../components/chat/AskCunaLauncher'
import { CHAT_ENABLED } from '../lib/ai'
import toast from 'react-hot-toast'
import {
  Plus, Users, Eye, BedDouble, Bath, Pencil, ShieldCheck, CalendarCheck, BarChart3, Inbox, UsersRound, TrendingUp, Upload,
  Home as HomeIcon, Heart, Clock, AlertTriangle, RefreshCw, ChevronRight, CheckCircle2, ExternalLink, EyeOff, RotateCcw,
} from 'lucide-react'
import { statusesFor, statusLabel, isPublicStatus, formatShortDate, needsPhotosFirst, NEEDS_PHOTOS_MESSAGE } from '../lib/listingStatus'
import { priceText, isSale, propertyTypeLabel } from '../lib/listingTypes'
import { DEST } from '../lib/nav'
import { statusChangeError } from '../lib/friendlyError'
import PageHeader from '../components/shell/PageHeader'
import { useShell } from '../components/shell/ShellContext'
import { Button, Badge, Card, Menu, Segmented, ConfirmDialog, EmptyState, Bone, RowListSkeleton } from '../components/ui'
import VerifyBanner, { useVerifyBanner } from '../components/verify/VerifyBanner'
import { VERIFY_ON } from '../lib/verify'
import { DRAFT_COPY } from '../lib/verifyCopy'
import { browserStorage, draftSummary } from '../lib/listingDraft'
import '../styles/pages/poster.css'

// The tabs of /dashboard. The address bar holds the open one (?tab=listings),
// so the "Listings" tab of the phone bar and the sidebar land on the list.
// No tab in the address means the overview.
// Leads has one home, its own page (/leads, DEST.leads). An old
// /dashboard?tab=leads link goes there.
const TABS = ['overview', 'listings', 'saves']

function statusTone(status) {
  if (status === 'active') return 'success'
  return isPublicStatus(status) ? 'brand' : 'neutral'
}

function placeLine(listing) {
  return `${listing.neighborhood ? `${listing.neighborhood}, ` : ''}${listing.city}, ${listing.state}`
}

export default function PosterDashboard() {
  const { user, profile } = useAuth()
  const navigate = useNavigate()
  const { side } = useShell()
  const [listings, setListings] = useState([])
  const [saves, setSaves] = useState({})
  const [stats, setStats] = useState({})
  const [inquiries, setInquiries] = useState([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [leadsFailed, setLeadsFailed] = useState(false)   // the lead count could not be read
  // Set only when a list is longer than the dashboard reads: { shown, total }.
  const [listingsCut, setListingsCut] = useState(null)
  const [leadsCut, setLeadsCut] = useState(null)
  const [openStats, setOpenStats] = useState(null)
  const [changing, setChanging] = useState(null)   // id of the listing whose status is being saved
  const [asking, setAsking] = useState(null)       // { listing, status } waiting for "are you sure?"
  // A listing this person started on this device and has not posted
  // (src/lib/listingDraft.js). It is not in the database, so it is not a row below.
  const [draft] = useState(() => draftSummary(browserStorage(), user?.id))
  const [searchParams, setSearchParams] = useSearchParams()
  const wanted = searchParams.get('tab')
  const tab = TABS.includes(wanted) ? wanted : 'overview'

  function setTab(next) {
    setSearchParams(prev => {
      const params = new URLSearchParams(prev)
      if (next === 'overview') params.delete('tab')
      else params.set('tab', next)
      return params
    })
  }

  useEffect(() => { fetchData() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  async function fetchData() {
    setFailed(false)
    setLoading(true)
    // Every listing, read in pages: one request stops at 1,000 rows without
    // saying so, and the tiles below are counted from this list.
    const { data: listingData, error: listingError, truncated: listingsTruncated, count: listingTotal } = await posterListings(supabase, user.id)

    if (listingError) {
      console.error('Listings fetch error:', listingError)
      setFailed(true)
      setLoading(false)
      return
    }

    setListings(listingData || [])
    setListingsCut(listingsTruncated ? { shown: (listingData || []).length, total: listingTotal } : null)

    if (listingData?.length > 0) {
      const ids = listingData.map(l => l.id)

      // Saves are deliberately aggregate-only: posters see interest counts, never
      // who saved. Renter identity is shared only when the renter sends a tour
      // request. listing_save_counts() returns { listing_id, saves } per listing
      // and nothing else; posters can no longer read swipes rows at all.
      const { data: swipeData, error: swipeError } = await getSaveCounts(ids)
      if (swipeError) console.error('Saves fetch error:', swipeError)
      const counts = {}
      ;(swipeData || []).forEach(s => { counts[s.listing_id] = s.saves })
      setSaves(counts)

      // Views (deduped per visitor per day), saves and leads per listing.
      const { data: statRows, error: statError } = await listingStats(ids)
      if (statError) console.error('Stats fetch error:', statError)
      const byId = {}
      ;(statRows || []).forEach(r => { byId[r.listing_id] = r })
      setStats(byId)
    }

    // The lead list itself lives in LeadInbox (poster_inquiry_contacts(), a
    // SECURITY DEFINER function pinned to auth.uid()). This page only needs the
    // count for the tiles and the per-listing badge.
    const { data: inquiryData, error: inqError, truncated: leadsTruncated, count: leadTotal } = await fetchLeads()
    if (inqError) console.error('Inquiries fetch error:', inqError)
    setLeadsFailed(Boolean(inqError))
    setInquiries(inquiryData || [])
    setLeadsCut(leadsTruncated ? { shown: (inquiryData || []).length, total: leadTotal } : null)

    setLoading(false)
  }

  // Posters move a listing between the five statuses here, including back to
  // active. There is no delete: a listing is a record, and "De-listed" is the
  // end of the road. Every failure is shown: the old handlers swallowed
  // errors and left the poster looking at a status that had not changed.
  async function setStatus(listing, newStatus) {
    if (!newStatus || newStatus === listing.status) return
    // Never live with no photos: Edit listing is where they are added, and it
    // turns the listing Active itself once they are saved.
    if (needsPhotosFirst(listing, newStatus)) { toast.error(NEEDS_PHOTOS_MESSAGE); navigate(`/edit-listing/${listing.id}`); return }
    setChanging(listing.id)
    const { data, error } = await supabase
      .from('listings')
      .update({ status: newStatus })
      .eq('id', listing.id)
      .select('id, status, status_changed_at, listed_at')
      .maybeSingle()
    setChanging(null)
    if (error || !data) {
      if (error) console.error('Status change failed:', error)
      toast.error(statusChangeError(error))
      return
    }
    setListings(prev => prev.map(l => l.id === listing.id ? { ...l, ...data } : l))
    toast.success(`Marked ${statusLabel(newStatus).toLowerCase()}`)
  }

  // De-listing takes a home off Cuna for good in most cases, so it asks first.
  function pickStatus(listing, newStatus) {
    if (newStatus === 'delisted') setAsking({ listing, status: newStatus })
    else setStatus(listing, newStatus)
  }

  async function confirmStatus() {
    const { listing, status } = asking
    await setStatus(listing, status)
    setAsking(null)
  }

  const firstName = profile?.name?.trim() ? profile.name.trim().split(' ')[0] : ''
  const title = tab === 'listings' ? DEST.listings.label : DEST.dashboard.label
  const header = (
    <PageHeader
      title={title}
      back={false}
      subtitle={firstName ? `Welcome, ${firstName}` : 'Welcome'}
      right={<Button size="sm" icon={Plus} onClick={() => navigate(DEST.post.path)}>{DEST.post.label}</Button>}
    />
  )

  // With agent verification on, the notice is the verify banner (one
  // sentence for the step the poster is on). Off: null, and today's notice.
  // A hook, so it sits above the early returns below.
  const verifyBanner = useVerifyBanner(profile)

  if (loading) {
    return (
      <div className="pd-page">
        {header}
        <div className="pd-body pd-body-wide" role="status" aria-label="Loading your dashboard">
          <div className="pd-stats" aria-hidden="true">
            {[0, 1, 2, 3].map(i => (
              <Card key={i} padding="sm" className="pd-sk-stat"><Bone width="60%" height={12} /><Bone width="36%" height={28} /></Card>
            ))}
          </div>
          <RowListSkeleton count={4} avatar={false} />
        </div>
      </div>
    )
  }

  if (failed) {
    return (
      <div className="pd-page">
        {header}
        <div className="pd-body">
          <EmptyState icon={AlertTriangle} tone="alert" title="We could not load your dashboard" text="Your listings are safe. Check your connection and try again.">
            <Button variant="secondary" icon={RefreshCw} onClick={fetchData}>Try again</Button>
          </EmptyState>
        </div>
      </div>
    )
  }

  const totalSaves = Object.values(saves).reduce((sum, n) => sum + n, 0)
  const totalViews = listings.reduce((sum, l) => sum + (l.views || 0), 0)
  const views7d = Object.values(stats).reduce((sum, r) => sum + (r.views_7d || 0), 0)
  const newLeads = inquiries.filter(i => i.status === 'new').length
  const activeCount = listings.filter(l => l.status === 'active').length
  const offMarket = listings.filter(l => l.status === 'off_market')
  const unverified = Boolean(profile && !profile.verified)
  const calm = !(VERIFY_ON ? verifyBanner : unverified) && !draft && !leadsFailed && newLeads === 0 && offMarket.length === 0
  // Before the account can publish, the first listing is written as a draft.
  // A refused account is the exception: Post a listing is shut for it
  // (draftGate), so nothing here invites it in or says "soon".
  const refused = VERIFY_ON && verifyBanner?.stage === 'refused'
  const empty = unverified && !refused
    ? { title: DRAFT_COPY.emptyTitle, text: DRAFT_COPY.emptyText, button: DRAFT_COPY.emptyButton }
    : null
  // With a draft on this device, the empty Listings tab talks about the draft.
  const emptyListings = draft
    ? { title: DRAFT_COPY.dashTitle(draft.address), text: refused ? DRAFT_COPY.dashRefused : unverified ? DRAFT_COPY.dashWaiting : DRAFT_COPY.dashReady, button: DRAFT_COPY.dashOpen }
    : empty
  // Where an empty state's button goes: the form, or the reason for a refused account.
  const emptyGo = () => navigate(refused ? '/get-verified' : DEST.post.path)
  const emptyButton = (e) => (refused ? verifyBanner.button : e?.button || DEST.post.label)

  // Tour requests and questions are counted apart: a question is not a tour.
  const allKinds = leadKindCounts(inquiries)

  const statCards = [
    { label: 'Active listings', value: activeCount, sub: listingsCut ? cutNote({ ...listingsCut, noun: 'listings' }) : listings.length > activeCount ? `${listings.length} in total` : null },
    { label: 'Views, 7 days', value: views7d, sub: `${totalViews} all time` },
    { label: 'Saves', value: totalSaves },
    {
      label: DEST.leads.label, value: inquiries.length, to: DEST.leads.path, tip: unverified ? undefined : 'dashboard-leads',
      sub: leadsFailed ? 'Could not load' : leadsCut ? cutNote({ ...leadsCut, noun: 'leads' })
        : inquiries.length ? [leadKindLine(allKinds), newLeads ? `${newLeads} new` : ''].filter(Boolean).join(' · ') : null,
    },
  ]

  // The sidebar already lists these on a desktop. A phone's tab bar has no
  // room for them, so they sit here as a short list.
  const tools = [
    { ...DEST.leads, icon: Inbox, count: newLeads },
    { ...DEST.team, icon: UsersRound },
    { ...DEST.demand, icon: TrendingUp },
    { ...DEST.bulk, icon: Upload },
    profile?.is_admin && { ...DEST.admin, icon: ShieldCheck },
  ].filter(Boolean)

  function rowMenu(listing) {
    const open = openStats === listing.id
    return [
      { label: 'Edit listing', icon: Pencil, onSelect: () => navigate(`/edit-listing/${listing.id}`) },
      { label: 'See the public page', icon: ExternalLink, onSelect: () => navigate('/listing/' + listing.id) },
      { label: open ? 'Hide stats' : 'Show stats', icon: BarChart3, onSelect: () => setOpenStats(open ? null : listing.id) },
      { separator: true },
      ...statusesFor(listing.listing_type).filter(st => st.id !== listing.status).map(st => ({
        key: 'status-' + st.id,
        label: `Mark ${st.label.toLowerCase()}`,
        icon: st.id === 'active' ? RotateCcw : st.id === 'delisted' ? EyeOff : undefined,
        danger: st.id === 'delisted',
        disabled: changing === listing.id,
        onSelect: () => pickStatus(listing, st.id),
      })),
    ]
  }

  if (wanted === 'leads') return <Navigate to={DEST.leads.path} replace />

  return (
    <div className="pd-page">
      {header}
      <div className="pd-body pd-body-wide">
        <div className="pd-tabs">
          <Segmented
            label="Dashboard sections"
            value={tab}
            onChange={setTab}
            options={[
              { value: 'overview', label: 'Overview' },
              { value: 'listings', label: DEST.listings.label },
              { value: 'saves', label: `Saves (${totalSaves})` },
            ]}
          />
        </div>

        {tab === 'overview' && (
          <>
            <section className="pd-stack-sm" aria-labelledby="pd-attention">
              <h2 className="pd-h2" id="pd-attention">Needs your attention</h2>
              {calm ? (
                <p className="pd-calm"><CheckCircle2 size={16} aria-hidden="true" /> You are all caught up.</p>
              ) : (
                <ul className="pd-notices">
                  {VERIFY_ON && <VerifyBanner as="li" banner={verifyBanner} />}
                  {!VERIFY_ON && unverified && (
                    <li className="pd-notice pd-notice-warm">
                      <span className="pd-notice-icon"><Clock size={20} aria-hidden="true" /></span>
                      <div className="pd-notice-text">
                        <div className="pd-notice-title">We are checking your license</div>
                        <div className="pd-notice-sub">You can publish listings as soon as your account is verified.</div>
                      </div>
                      <Button variant="secondary" size="sm" onClick={() => navigate(DEST.profile.path)}>View status</Button>
                    </li>
                  )}
                  {draft && (
                    <li className="pd-notice">
                      <span className="pd-notice-icon"><Pencil size={20} aria-hidden="true" /></span>
                      <div className="pd-notice-text">
                        <div className="pd-notice-title">{DRAFT_COPY.dashTitle(draft.address)}</div>
                        <div className="pd-notice-sub">{refused ? DRAFT_COPY.dashRefused : unverified ? DRAFT_COPY.dashWaiting : DRAFT_COPY.dashReady}</div>
                      </div>
                      {!refused && <Button variant="secondary" size="sm" onClick={() => navigate(DEST.post.path)}>{DRAFT_COPY.dashOpen}</Button>}
                    </li>
                  )}
                  {leadsFailed && (
                    // The same failure looks the same as on the Leads page (LeadInbox).
                    <li>
                      <EmptyState compact icon={AlertTriangle} tone="alert" title="Couldn't load your leads" text="Your leads are safe. Try again.">
                        <Button variant="secondary" size="sm" icon={RefreshCw} onClick={fetchData}>Try again</Button>
                      </EmptyState>
                    </li>
                  )}
                  {newLeads > 0 && (
                    <li className="pd-notice">
                      <span className="pd-notice-icon"><Inbox size={20} aria-hidden="true" /></span>
                      <div className="pd-notice-text">
                        <div className="pd-notice-title">{newLeads === 1 ? '1 new lead' : `${newLeads} new leads`}</div>
                        <div className="pd-notice-sub">A quick reply makes a tour much more likely.</div>
                      </div>
                      <Button variant="secondary" size="sm" onClick={() => navigate(DEST.leads.path)}>See leads</Button>
                    </li>
                  )}
                  {offMarket.map(listing => (
                    <li key={listing.id} className="pd-notice">
                      <span className="pd-notice-icon"><EyeOff size={20} aria-hidden="true" /></span>
                      <div className="pd-notice-text">
                        <div className="pd-notice-title">{listing.address}</div>
                        <div className="pd-notice-sub">
                          {needsPhotosFirst(listing, 'active')
                            ? 'Off-market because it has no photos. Add at least 3 and it goes live.'
                            : `Off-market${formatShortDate(listing.status_changed_at) ? ` since ${formatShortDate(listing.status_changed_at)}` : ''}. Nobody can find it in search. Still available?`}
                        </div>
                      </div>
                      {needsPhotosFirst(listing, 'active') ? (
                        <Button variant="secondary" size="sm" onClick={() => navigate(`/edit-listing/${listing.id}`)}>
                          Add photos<span className="sr-only"> to {listing.address}</span>
                        </Button>
                      ) : (
                      <Button variant="secondary" size="sm" icon={RotateCcw} loading={changing === listing.id} onClick={() => setStatus(listing, 'active')}>
                        Relist<span className="sr-only"> {listing.address}</span>
                      </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <ul className="pd-stats" aria-label="Your numbers">
              {statCards.map(stat => (
                <Card as="li" key={stat.label} padding="sm" className="pd-stat">
                  {stat.to ? (
                    // Leads opens its own page, the one place for leads.
                    <Link to={stat.to} className="pd-stat pd-stat-link" data-tip={stat.tip}>
                      <span className="pd-stat-label">{stat.label}</span>
                      <span className="pd-stat-value">{stat.value}</span>
                      {stat.sub && <span className="pd-stat-sub">{stat.sub}</span>}
                    </Link>
                  ) : (
                    <>
                      <span className="pd-stat-label">{stat.label}</span>
                      <span className="pd-stat-value">{stat.value}</span>
                      {stat.sub && <span className="pd-stat-sub">{stat.sub}</span>}
                    </>
                  )}
                </Card>
              ))}
            </ul>

            {listings.length === 0 && !draft && (
              <EmptyState icon={HomeIcon} title={empty?.title || 'No listings yet'} text={empty?.text || 'Post your first listing and it shows up here, with its views, saves and leads.'}>
                <Button variant="secondary" onClick={emptyGo}>{emptyButton(empty)}</Button>
              </EmptyState>
            )}

            {CHAT_ENABLED ? (
              <AskCunaEntry
                title="Ask Cuna"
                text="Paste your notes about a home and Cuna fills the listing form for you to review. It also drafts a description, checks one of your listings, and answers posting questions."
                placeholder="Ask a posting question, or paste your notes"
                suggestions={['How many photos does a listing need?', 'Check one of my listings', 'Which fees do I have to disclose?']}
              />
            ) : <PostingHelp />}

            {!side && (
              <nav className="pd-stack-sm" aria-labelledby="pd-more">
                <h2 className="pd-h2" id="pd-more">More tools</h2>
                <ul className="pd-tools">
                  {tools.map(t => (
                    <li key={t.key}>
                      <Link to={t.path} className="pd-tool">
                        <t.icon size={18} aria-hidden="true" />
                        <span className="pd-tool-label">{t.label}</span>
                        {t.count > 0 && <Badge tone="brand">{t.count} new</Badge>}
                        <ChevronRight size={18} className="pd-tool-chevron" aria-hidden="true" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            )}
          </>
        )}

        {tab === 'listings' && (
          listings.length === 0 ? (
            <EmptyState icon={HomeIcon} title={emptyListings?.title || 'No listings yet'} text={emptyListings?.text || 'Post your first listing to start hearing from renters and buyers.'}>
              <Button variant="secondary" onClick={emptyGo}>{emptyButton(emptyListings)}</Button>
            </EmptyState>
          ) : (
            <ul className="pd-rows">
              {listings.map(listing => (
                <Card as="li" key={listing.id} padding="sm" className="pd-row">
                  <div className="pd-row-top">
                    <div className="pd-row-main">
                      <Link to={'/listing/' + listing.id} className="pd-row-title">{listing.address}</Link>
                      <div className="pd-row-sub">{placeLine(listing)}</div>
                    </div>
                    <div className="pd-row-side">
                      <Badge tone={statusTone(listing.status)}>{statusLabel(listing.status)}</Badge>
                    </div>
                  </div>

                  <div className="pd-facts">
                    <span className="pd-price">{priceText(listing)}</span>
                    {isSale(listing) && (
                      <Badge>For sale{propertyTypeLabel(listing.property_type) ? ` · ${propertyTypeLabel(listing.property_type)}` : ''}</Badge>
                    )}
                    <span><BedDouble size={14} aria-hidden="true" /> {listing.bedrooms} bed</span>
                    <span><Bath size={14} aria-hidden="true" /> {listing.bathrooms} bath</span>
                  </div>

                  <div className="pd-counts">
                    <span><Eye size={14} aria-hidden="true" /> {listing.views || 0} views</span>
                    <span><Users size={14} aria-hidden="true" /> {saves[listing.id] || 0} saves</span>
                    <span><CalendarCheck size={14} aria-hidden="true" /> {leadKindLine(leadKindCounts(inquiries, listing.id))}</span>
                  </div>

                  <div className="pd-actions">
                    <Button variant="secondary" size="sm" icon={Pencil} onClick={() => navigate(`/edit-listing/${listing.id}`)}>
                      Edit<span className="sr-only"> {listing.address}</span>
                    </Button>
                    <Button
                      variant="text" size="sm" icon={BarChart3}
                      aria-expanded={openStats === listing.id}
                      onClick={() => setOpenStats(openStats === listing.id ? null : listing.id)}
                    >
                      Stats<span className="sr-only"> for {listing.address}</span>
                    </Button>
                    <Menu label={`More for ${listing.address}`} items={rowMenu(listing)} />
                  </div>
                  {openStats === listing.id && (
                    <div className="pd-row-extra"><ListingStats listingId={listing.id} stats={stats[listing.id]} listing={listing} /></div>
                  )}
                </Card>
              ))}
            </ul>
          )
        )}

        {tab === 'saves' && (
          totalSaves === 0 ? (
            <EmptyState icon={Heart} title="No saves yet" text="When someone saves one of your listings it is counted here. Only active listings can be found and saved.">
              <Button variant="secondary" onClick={() => setTab('listings')}>See your listings</Button>
            </EmptyState>
          ) : (
            <>
              <p className="pd-text">
                Saves show interest in a listing. You see who someone is only when they send you a tour request or a question.
              </p>
              <ul className="pd-rows">
                {listings.map(listing => {
                  const count = saves[listing.id] || 0
                  if (count === 0) return null
                  return (
                    <Card as="li" key={listing.id} padding="sm" className="pd-save-row">
                      <div className="pd-row-main">
                        <Link to={'/listing/' + listing.id} className="pd-row-title">{listing.address}</Link>
                        <div className="pd-row-sub">{placeLine(listing)}</div>
                      </div>
                      <div className="pd-save-count">
                        <strong>{count}</strong>
                        <span>{count === 1 ? 'save' : 'saves'}</span>
                      </div>
                    </Card>
                  )
                })}
              </ul>
            </>
          )
        )}

      </div>

      <ConfirmDialog
        open={Boolean(asking)}
        title="De-list this home?"
        message={asking ? `${asking.listing.address} comes off Cuna. Its page stays up for people who have the link, marked as de-listed. You can change the status again later.` : ''}
        confirmLabel="De-list"
        loading={Boolean(asking) && changing === asking.listing.id}
        onConfirm={confirmStatus}
        onCancel={() => setAsking(null)}
      />
    </div>
  )
}
