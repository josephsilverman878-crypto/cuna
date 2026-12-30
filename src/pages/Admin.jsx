import { useState, useEffect, useRef } from 'react'
import { usePageTitle } from '../components/shell/ShellContext'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { ADMIN_PAGE, adminPosters, moreAdminRows } from '../lib/bigReads'
import { cutNote } from '../lib/readAll'
import { useAuth } from '../context/AuthContext'
import AdminReports from '../components/admin/AdminReports'
import { PanelLoading, PanelError, Fact, ShowMore } from '../components/admin/shared'
import AdminMessageReports from '../components/admin/AdminMessageReports'
import AdminToday from '../components/admin/AdminToday'
import { MESSAGING_ON } from '../lib/messaging'
import AdminFlags from '../components/admin/AdminFlags'
import AdminAi from '../components/admin/AdminAi'
import AdminPhone from '../components/admin/AdminPhone'
import { PHONE_ON } from '../lib/phone'
import AdminOutside, { OutsidePausedNotice } from '../components/admin/AdminOutside'
import { OUTSIDE_ON } from '../lib/outside'
import { aiFeature } from '../lib/ai'
import VerificationChecks from '../components/VerificationChecks'
import AdminVerify, { RefuseDialog } from '../components/admin/AdminVerify'
import { VERIFY_ON, adminDecide } from '../lib/verify'
import { ADMIN_DECIDE_ERRORS } from '../lib/verifyCopy'
import toast from 'react-hot-toast'
import { Check, ExternalLink, CheckCircle2, ClipboardList, Lock } from 'lucide-react'
import { Button, Card, Badge, ConfirmDialog, EmptyState } from '../components/ui'
import { PageHeader } from '../components/shell'
import '../styles/pages/admin.css'

const DOS_SEARCH = 'https://dos.ny.gov/licensing/eaccessny.html'

// The tab row. Arrow keys move along it, Home and End jump to the ends;
// on a narrow phone it scrolls sideways inside itself.
function Tabs({ tabs, value, onChange }) {
  const refs = useRef({})
  const go = (i) => {
    const t = tabs[(i + tabs.length) % tabs.length]
    onChange(t.id)
    const el = refs.current[t.id]
    el?.focus()
    el?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }
  const onKeyDown = (e, i) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); go(i + 1) }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(i - 1) }
    else if (e.key === 'Home') { e.preventDefault(); go(0) }
    else if (e.key === 'End') { e.preventDefault(); go(tabs.length - 1) }
  }
  return (
    <div role="tablist" aria-label="Admin sections" className="seg ad-tabs">
      {tabs.map((t, i) => (
        <button
          key={t.id} type="button" role="tab" id={`ad-tab-${t.id}`} className="seg-item"
          ref={el => { refs.current[t.id] = el }}
          aria-selected={t.id === value ? 'true' : 'false'} aria-controls="ad-panel"
          tabIndex={t.id === value ? 0 : -1}
          onClick={() => onChange(t.id)} onKeyDown={e => onKeyDown(e, i)}
        >{t.label}</button>
      ))}
    </div>
  )
}

export default function Admin() {
  usePageTitle('Admin | Cuna')
  const { profile } = useAuth()
  const navigate = useNavigate()
  const [posters, setPosters] = useState([])
  const [postersTotal, setPostersTotal] = useState(null)   // the database's own count for this tab
  const [postersLimit, setPostersLimit] = useState(ADMIN_PAGE)   // how many were asked for; "Show more" raises it
  const [moreBusy, setMoreBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [loadedTab, setLoadedTab] = useState(null)   // which tab the rows in `posters` belong to
  const fetchSeq = useRef(0)
  const [approving, setApproving] = useState(null)
  const [revoking, setRevoking] = useState(null)   // the poster the "Revoke?" dialog is about
  // /admin opens on Today, the morning page. It loads its own numbers.
  // Until 64-admin-today.sql is run there are none: the first time Today
  // says so, the page opens the review queue, which is where /admin opened
  // before this tab existed. Once only, so tapping Today afterwards still
  // shows its "not available yet" card.
  const [tab, setTab] = useState('today')
  const leftToday = useRef(false)
  function todayMissing() {
    if (leftToday.current) return
    leftToday.current = true
    setTab(t => (t === 'today' ? 'pending' : t))
  }

  // The two poster lists are the only tabs this page loads itself; every
  // other tab is a panel that loads its own numbers.
  // With agent verification on (VERIFY_ON) the Pending tab is the Review
  // queue (AdminVerify), which loads itself.
  const posterTab = (tab === 'pending' && !VERIFY_ON) || tab === 'verified'
  useEffect(() => { if (profile?.is_admin && posterTab) fetchPosters() }, [profile, tab])

  async function fetchPosters() {
    // Only the newest answer counts: a slow answer for the tab the admin
    // just left must not fill the list under the other tab's buttons.
    const seq = ++fetchSeq.current
    setLoading(true)
    setLoadFailed(false)
    // One screen (the newest 200) and the database's own total, so the list
    // says when it is not everyone. It was an open read that stopped at
    // 1,000 rows without a word.
    const { data, error, count } = await adminPosters(supabase, { verified: tab === 'verified' })
    if (seq !== fetchSeq.current) return
    if (error) {
      console.error('Admin fetch error:', error)
      setLoadFailed(true)
    }
    setPosters(data || [])
    setPostersTotal(count)
    setPostersLimit(ADMIN_PAGE)
    setMoreBusy(false)
    setLoadedTab(tab)
    setLoading(false)
  }

  // The same list, 200 people longer, so nobody past the first screen is out
  // of reach (the person who has waited longest is the last row). The rows
  // on screen stay until the longer list is here.
  async function showMorePosters() {
    const seq = ++fetchSeq.current
    const next = moreAdminRows(postersLimit)
    setMoreBusy(true)
    const { data, error, count } = await adminPosters(supabase, { verified: tab === 'verified', limit: next })
    if (seq !== fetchSeq.current) return
    setMoreBusy(false)
    if (error) { console.error('Admin fetch error:', error); toast.error('Could not load more. Try again.'); return }
    setPosters(data || [])
    setPostersTotal(count)
    setPostersLimit(next)
  }

  // A person who left this list (approved, refused, revoked) leaves the
  // total too, or the line under the list would say one is not shown.
  function dropPoster(id) {
    setPosters(prev => prev.filter(p => p.id !== id))
    setPostersTotal(t => (t === null ? t : Math.max(0, t - 1)))
  }

  async function approve(poster) {
    // Never reached with agent verification on: approval goes through the
    // Review queue, where the database records who decided.
    if (VERIFY_ON) return
    setApproving(poster.id)
    const { error } = await supabase
      .from('profiles')
      .update({ verified: true, verified_at: new Date().toISOString() })
      .eq('id', poster.id)
    if (error) {
      console.error('Approve error:', error)
      toast.error(error.message || 'Could not approve. Try again.')
    } else {
      toast.success((poster.name || 'Poster') + ' is approved')
      dropPoster(poster.id)
    }
    setApproving(null)
  }

  // With agent verification on, Revoke is a refusal with a reason: recorded
  // by the database, and the person is emailed.
  async function refuse(poster, reason) {
    setApproving(poster.id)
    const out = await adminDecide(poster.id, 'refuse', reason)
    if (!out.ok) {
      toast.error(ADMIN_DECIDE_ERRORS[out.code] || out.message)
    } else {
      toast.success('Verification removed' + (out.emailed ? '. They have been emailed.' : '. No email went out.'))
      dropPoster(poster.id)
    }
    setApproving(null)
    setRevoking(null)
  }

  // Runs only after the admin confirms in the dialog.
  async function revoke(poster) {
    if (VERIFY_ON) return
    setApproving(poster.id)
    const { error } = await supabase
      .from('profiles')
      .update({ verified: false, verified_at: null })
      .eq('id', poster.id)
    if (error) {
      toast.error(error.message || 'Could not revoke. Try again.')
    } else {
      toast.success('Verification revoked')
      dropPoster(poster.id)
    }
    setApproving(null)
    setRevoking(null)
  }

  if (!profile?.is_admin) {
    return (
      <div className="ad-page">
        <PageHeader title="Admin" />
        <div className="ad-gate">
          <EmptyState icon={Lock} tone="quiet" title="This page is for Cuna admins"
            text="Your account does not have admin access. If you think it should, write to support@hellocuna.com.">
            <Button onClick={() => navigate('/')}>Go home</Button>
          </EmptyState>
        </div>
      </div>
    )
  }

  const tabs = [
    { id: 'today', label: 'Today' },
    { id: 'pending', label: VERIFY_ON ? 'Review' : 'Pending' },
    { id: 'verified', label: 'Verified' },
    { id: 'reports', label: 'Reports' },
    { id: 'flags', label: 'Flags' },
    ...(MESSAGING_ON ? [{ id: 'messages', label: 'Messages' }] : []),
    ...(PHONE_ON ? [{ id: 'phone', label: 'Phone' }] : []),
    // Messages to agents who are not on Cuna; only with outside messaging on
    // (its admin functions come with 57-outside-messaging.sql).
    ...(OUTSIDE_ON ? [{ id: 'outside', label: 'Outside agents' }] : []),
    ...(aiFeature('admin') ? [{ id: 'ai', label: 'AI' }] : []),
  ]

  return (
    <div className="ad-page">
      <PageHeader title="Admin" subtitle="Today, posters, reports and usage" />

      <div className="ad-body">
        <Tabs tabs={tabs} value={tab} onChange={setTab} />
        {/* The automatic pause of messages to web agents is flagged on every
            other tab too, so it is seen without opening that one. Only with
            outside messaging on; with it off nothing is asked for. */}
        {OUTSIDE_ON && tab !== 'outside' && <OutsidePausedNotice />}

        <div role="tabpanel" id="ad-panel" aria-labelledby={`ad-tab-${tab}`}>
          {tab === 'today' ? <AdminToday tabIds={tabs.map(t => t.id)} onOpenTab={setTab} onMissing={todayMissing} />
            : tab === 'reports' ? <AdminReports />
            : tab === 'messages' ? <AdminMessageReports />
            : tab === 'flags' ? <AdminFlags />
            : tab === 'ai' ? <AdminAi />
            : tab === 'phone' ? <AdminPhone />
            : tab === 'outside' ? <AdminOutside />
            : VERIFY_ON && tab === 'pending' ? <AdminVerify />
            : (
              <div className="ad-panel">
                <div className="ad-toolbar">
                  <p className="ad-note">
                    {tab === 'pending'
                      ? 'Posters waiting for a person to check them. Look at the license and the checks, then approve. Nothing is approved automatically.'
                      : 'Posters you have approved. They can publish listings.'}
                  </p>
                  <a className="btn-text btn-sm" href={DOS_SEARCH} target="_blank" rel="noopener noreferrer">
                    Open NY DOS license search <ExternalLink size={15} aria-hidden="true" />
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                </div>

                {loading || loadedTab !== tab ? (
                  <PanelLoading />
                ) : loadFailed ? (
                  <PanelError what="the posters" onRetry={fetchPosters} />
                ) : posters.length === 0 ? (
                  tab === 'pending'
                    ? <EmptyState icon={CheckCircle2} tone="good" title="No posters waiting for review" text="You are all caught up. New sign-ups from agents and owners show here.">
                        <Button variant="secondary" onClick={() => setTab('verified')}>See verified posters</Button>
                      </EmptyState>
                    : <EmptyState icon={ClipboardList} tone="quiet" title="No verified posters yet" text="A poster shows here once you approve them.">
                        <Button variant="secondary" onClick={() => setTab('pending')}>See who is waiting</Button>
                      </EmptyState>
                ) : (
                  <>
                  {postersTotal !== null && postersTotal > posters.length && (
                    <p className="ad-note">{cutNote({ shown: posters.length, total: postersTotal, noun: 'posters' })}</p>
                  )}
                  <div className="ad-grid">
                    {posters.map(p => (
                      <Card key={p.id} padding="sm" className="ad-card">
                        <div className="ad-card-head">
                          <div>
                            <h2 className="ad-card-title">{p.name || 'No name given'}</h2>
                            <div className="ad-card-sub">{p.email}</div>
                            <div className="ad-badges">
                              {tab === 'pending' ? <Badge tone="warning">Waiting for review</Badge> : <Badge tone="success">Verified</Badge>}
                              {p.license_type === 'owner' && <Badge>Owner</Badge>}
                            </div>
                          </div>
                        </div>

                        <dl className="ad-facts">
                          <Fact label="Brokerage">{p.brokerage_name}</Fact>
                          <Fact label="Licensed name">{p.license_name}</Fact>
                          <Fact label="License no.">{p.license_number}</Fact>
                          <Fact label="License type">{p.license_type}</Fact>
                          <Fact label="Phone">{p.phone}</Fact>
                          <Fact label="Signed up">{p.created_at ? new Date(p.created_at).toLocaleDateString() : null}</Fact>
                        </dl>

                        {/* The email-domain line and the on-demand public-record checks. Information only. */}
                        <VerificationChecks poster={p} />

                        {tab === 'pending' ? (
                          <Button block icon={Check} loading={approving === p.id} onClick={() => approve(p)}>
                            {approving === p.id ? 'Approving' : 'Approve'}<span className="sr-only"> {p.name}</span>
                          </Button>
                        ) : (
                          <Button block variant="danger" quiet disabled={approving === p.id} onClick={() => setRevoking(p)}>
                            Revoke verification<span className="sr-only"> for {p.name}</span>
                          </Button>
                        )}
                      </Card>
                    ))}
                  </div>
                  <ShowMore shown={posters.length} total={postersTotal} noun="posters" busy={moreBusy} onMore={showMorePosters} />
                  </>
                )}
              </div>
            )}
        </div>
      </div>

      {VERIFY_ON && (
        <RefuseDialog
          person={revoking ? { profile_id: revoking.id, name: revoking.name, track: revoking.license_type === 'owner' ? 'owner' : 'agent' } : null}
          loading={!!revoking && approving === revoking.id}
          onConfirm={reason => refuse(revoking, reason)} onCancel={() => setRevoking(null)}
        />
      )}
      <ConfirmDialog
        open={!!revoking && !VERIFY_ON}
        title={`Revoke verification for ${revoking?.name || 'this poster'}?`}
        message="They will not be able to publish listings until you approve them again. You can approve them again from the Pending tab."
        confirmLabel="Revoke verification"
        loading={!!revoking && approving === revoking.id}
        onConfirm={() => revoke(revoking)}
        onCancel={() => setRevoking(null)}
      />
    </div>
  )
}
