import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ShieldCheck, Building2, CalendarDays, UserX, Home } from 'lucide-react'
import { VerifiedPill } from '../components/VerifiedBadge'
import { getAgentPublic, LICENSE_TYPE_LABELS } from '../lib/agents'
import { useListingExtras } from '../lib/listingExtras'
import { useShell } from '../components/shell'
import { Card, EmptyState, Bone, ListingListSkeleton } from '../components/ui'
import PublicPage, { PageError, useNextStep } from '../components/public/PublicPage'
import HomesGrid from '../components/public/HomesGrid'
import { useSaves } from '../components/public/useSaves'
import LicensedAgentPill from '../components/verify/LicensedAgentPill'
import { VERIFY_ON, usePosterBadge } from '../lib/verify'
import { badgeLicenseLine } from '../lib/verifyCopy'

// /agent/:id: a verified poster's public page: photo, bio, brokerage,
// license, and their active and past Cuna listings. Works signed out.
// agent_public() returns null for anyone who is not a verified poster.
const FAILED = 'failed'
// Only the Verified chip is asked for here, the same check the page always
// made per listing (listings_verified()). No open-house or subway lookups.
const EXTRAS = { openHouses: false, subway: false, verified: true }
const NONE = []

export default function AgentPage() {
  const { id } = useParams()
  const { chrome } = useShell()
  const next = useNextStep()
  const saves = useSaves()
  const [agent, setAgent] = useState(undefined)   // undefined loading, null not found, FAILED, or the row
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    setAgent(undefined)
    getAgentPublic(id).then(({ data, error }) => {
      if (cancelled) return
      if (error) {
        console.error('agent_public failed:', error)
        // A link that is not an id at all (Postgres 22P02) is a wrong link, not an outage.
        setAgent(error.code === '22P02' ? null : FAILED)
        return
      }
      setAgent(data || null)
    }).catch(err => { console.error('agent_public failed:', err); if (!cancelled) setAgent(FAILED) })
    return () => { cancelled = true }
  }, [id, attempt])

  const found = agent && agent !== FAILED ? agent : null
  const active = found?.active_listings || NONE
  const past = found?.past_listings || NONE
  const extras = useListingExtras(active, EXTRAS)
  // With agent verification on, the pill and the brokerage and license lines
  // come from the badge row (State data), when there is one. Off: null.
  const badge = usePosterBadge(VERIFY_ON && found ? id : null)

  if (agent === undefined) {
    return (
      <PublicPage title="Agent" heading="hidden">
        <Card className="pp-hero" aria-hidden="true">
          <Bone width={72} height={72} radius="50%" />
          <div className="pp-hero-body"><Bone width="52%" height={28} /><Bone width="36%" /><Bone width="44%" /></div>
        </Card>
        <ListingListSkeleton count={3} size="compact" layout="grid" />
      </PublicPage>
    )
  }

  if (agent === FAILED) {
    return (
      <PublicPage title="Agent" heading="hidden">
        <PageError title="This page did not load" onRetry={() => setAttempt(n => n + 1)} />
      </PublicPage>
    )
  }

  if (agent === null) {
    return (
      <PublicPage title="Agent" heading="hidden">
        <EmptyState icon={UserX} tone="quiet" title="This page is not available" text="The person may no longer be listing on Cuna, or the link may be wrong.">
          <Link className="btn-primary" to={next.home.to}>{next.home.label}</Link>
        </EmptyState>
      </PublicPage>
    )
  }

  const initials = (agent.name || '?').split(' ').map(w => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase()
  const since = agent.member_since ? new Date(agent.member_since).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) : null
  const Name = chrome ? 'h2' : 'h1'

  return (
    <PublicPage title={agent.name || 'Agent'} heading={false} width="wide">
      <Card className="pp-hero">
        <div className="pp-avatar">
          {agent.avatar_url ? <img src={agent.avatar_url} alt="" /> : <span aria-hidden="true">{initials}</span>}
        </div>
        <div className="pp-hero-body">
          <Name className="pp-hero-name">{agent.name}</Name>
          {VERIFY_ON
            ? (badge ? <div><LicensedAgentPill posterId={id} /></div> : null)
            : <div><VerifiedPill kind="agent" label="Verified by Cuna" /></div>}
          {(badge?.brokerage_name || agent.brokerage_name) && (
            <div className="pp-hero-line"><Building2 size={15} aria-hidden="true" /><span>{badge?.brokerage_name || agent.brokerage_name}</span></div>
          )}
          <div className="pp-hero-line">
            <ShieldCheck size={15} aria-hidden="true" />
            {badge ? <span>{badgeLicenseLine(badge)}</span> : (
            <span>
              {LICENSE_TYPE_LABELS[agent.license_type] || 'Licensed'}
              {agent.license_type !== 'owner' && agent.license_number ? ` · NY DOS #${agent.license_number}` : ''}
            </span>
            )}
          </div>
          {since && <div className="pp-hero-line"><CalendarDays size={15} aria-hidden="true" /><span>On Cuna since {since}</span></div>}
        </div>
      </Card>

      {agent.bio && (
        <Card className="pp-card">
          <h2 className="pp-h2">About</h2>
          <p className="pp-bio">{agent.bio}</p>
        </Card>
      )}

      <section className="pp-section" aria-labelledby="agent-current">
        <div className="pp-section-head">
          <h2 className="pp-h2" id="agent-current">Current listings</h2>
          <span className="pp-count">{active.length} {active.length === 1 ? 'home' : 'homes'}</span>
        </div>
        {active.length === 0 ? (
          <Card>
            <EmptyState icon={Home} tone="quiet" compact title="No listings right now" text="Nothing from this person is live on Cuna at the moment. There are other homes to see.">
              <Link className="btn-secondary" to={next.browse.to}>{next.browse.label}</Link>
            </EmptyState>
          </Card>
        ) : (
          <HomesGrid listings={active} saves={saves} extras={extras} />
        )}
      </section>

      {past.length > 0 && (
        <section className="pp-section" aria-labelledby="agent-past">
          <div className="pp-section-head">
            <h2 className="pp-h2" id="agent-past">Past listings on Cuna</h2>
            <span className="pp-count">{past.length}</span>
          </div>
          <HomesGrid listings={past} />
        </section>
      )}

      <p className="pp-note">
        Cuna checks license details against the New York Department of State before verifying an agent. Every listing on Cuna follows fair housing law.
      </p>
    </PublicPage>
  )
}
