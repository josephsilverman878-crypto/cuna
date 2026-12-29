import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ShieldCheck, Building2, CalendarDays, UserX, Home, ExternalLink, CalendarCheck, KeyRound } from 'lucide-react'
import { VerifiedPill } from '../components/VerifiedBadge'
import MessageButton from '../components/MessageButton'
import { useAuth } from '../context/AuthContext'
import { MESSAGING_ON } from '../lib/messaging'
import { getAgentPublic } from '../lib/agents'
import {
  NY_LICENSE_LOOKUP_URL, brokerageName, contactListing, firstName, licenseFacts, memberSince, trackRecordLine,
} from '../lib/agentPage'
import { useListingExtras } from '../lib/listingExtras'
import { useShell } from '../components/shell'
import { Card, EmptyState, Bone, ListingListSkeleton } from '../components/ui'
import PublicPage, { PageError, useNextStep } from '../components/public/PublicPage'
import HomesGrid from '../components/public/HomesGrid'
import { useSaves } from '../components/public/useSaves'
import LicensedAgentPill from '../components/verify/LicensedAgentPill'
import { VERIFY_ON, usePosterBadge } from '../lib/verify'
import { badgeLicenseLine } from '../lib/verifyCopy'
import { withCoListings } from '../lib/teamRules'
import { agentCoListings } from '../lib/teamInvites'
import { useBrokerageOf } from '../lib/brokerages'
import { brokerageLink } from '../lib/brokerageLink'
import { agentPageTitle } from '../lib/pageTitles'

// /agent/:id: a verified poster's public page: photo, bio, brokerage,
// license, and their active and past Cuna listings. Works signed out.
// agent_public() returns null for anyone who is not a verified poster.
// The rules for what is shown are pure, in src/lib/agentPage.js.
//
// Contact goes through Cuna's existing paths only, about one of their live
// homes: the shared MessageButton (messaging on, renters and visitors) and
// "Request a tour", which opens that home's page, where the ONE RequestTour
// form is. No new way to write anything, and never an email address or a
// phone number on this page.
const FAILED = 'failed'
// Only the Verified chip is asked for here, the same check the page always
// made per listing (listings_verified()). No open-house or subway lookups.
const EXTRAS = { openHouses: false, subway: false, verified: true }
const NONE = []

export default function AgentPage() {
  const { id } = useParams()
  const { chrome } = useShell()
  const { user, profile } = useAuth()
  const next = useNextStep()
  const saves = useSaves()
  const [agent, setAgent] = useState(undefined)   // undefined loading, null not found, FAILED, or the row
  const [attempt, setAttempt] = useState(0)
  // Live homes this person is an accepted listing agent on (script 70). []
  // before the script, and for most people.
  const [coListed, setCoListed] = useState(NONE)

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
  const foundId = found ? id : null
  // The tab's title: the person's name, once the page has them.
  const tabTitle = agentPageTitle(found)
  useEffect(() => { if (tabTitle) document.title = tabTitle }, [tabTitle])
  useEffect(() => {
    setCoListed(NONE)
    if (!foundId) return
    let cancelled = false
    agentCoListings(foundId).then(rows => { if (!cancelled && rows.length) setCoListed(rows) }).catch(() => {})
    return () => { cancelled = true }
  }, [foundId])
  // Their own homes first, then the ones they are a listing agent on. The
  // contact buttons above stay about their OWN homes (contactListing reads
  // agent.active_listings): a request about a co-listed home goes to its
  // poster, from that home's page.
  const active = useMemo(() => withCoListings(found?.active_listings || NONE, coListed), [found, coListed])
  const past = found?.past_listings || NONE
  const extras = useListingExtras(active, EXTRAS)
  // With agent verification on, the pill and the brokerage and license lines
  // come from the badge row (State data), when there is one. Off: null.
  const badge = usePosterBadge(VERIFY_ON && found ? id : null)
  // Their verified brokerage's public page, when the database says they are
  // its broker or chose to be shown under it. No row (the usual case, and
  // always before script 72): null, and the brokerage line is plain text.
  const firm = brokerageLink(useBrokerageOf(found ? id : null))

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
        <EmptyState icon={UserX} tone="quiet" title="This page is not available" text="The person may no longer be posting on Cuna, or the link may be wrong.">
          <Link className="btn-primary" to={next.home.to}>{next.home.label}</Link>
        </EmptyState>
      </PublicPage>
    )
  }

  const initials = (agent.name || '?').split(' ').map(w => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase()
  const since = memberSince(agent.member_since)
  const Name = chrome ? 'h2' : 'h1'
  const first = firstName(agent.name)
  const brokerage = brokerageName(agent, badge, { verifyOn: VERIFY_ON })
  const license = licenseFacts(agent, badge, { verifyOn: VERIFY_ON })
  // With a State badge: its own line, with only the last four characters
  // of the license number (licenseFacts never gives the full one then).
  const licenseText = badge
    ? badgeLicenseLine(badge)
    : `${license.label}${license.number ? ` · NY DOS license #${license.number}` : ''}`
  const record = trackRecordLine(agent)
  const about = contactListing(agent)
  // A signed-in posting account cannot message or request a tour (the
  // listing page refuses it), so it gets no contact block at all. Request a
  // tour is always the main button, as on the listing page.
  const postingAccount = Boolean(user && profile && profile.role !== 'renter')
  const canMessage = MESSAGING_ON && !postingAccount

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
          {firm ? (
            <div className="pp-hero-line"><Building2 size={15} aria-hidden="true" /><span>{firm.prefix}<Link className="pp-link" to={firm.to}>{firm.name}</Link></span></div>
          ) : brokerage && (
            <div className="pp-hero-line"><Building2 size={15} aria-hidden="true" /><span>{brokerage}</span></div>
          )}
          <div className="pp-hero-line">
            <ShieldCheck size={15} aria-hidden="true" />
            <span>{licenseText}</span>
          </div>
          {since && <div className="pp-hero-line"><CalendarDays size={15} aria-hidden="true" /><span>On Cuna since {since}</span></div>}
          {record && <div className="pp-hero-line"><Home size={15} aria-hidden="true" /><span>{record}</span></div>}

          {about && !postingAccount && (
            <div className="pp-agent-contact">
              <div className="pp-agent-actions">
                {/* The listing page's order: Request a tour is the solid one, Message is outlined. */}
                <Link className="btn-primary" to={'/listing/' + about.id}>
                  <CalendarCheck size={17} aria-hidden="true" /> Request a tour
                </Link>
                {canMessage && <MessageButton listing={about} className="btn-secondary" iconSize={17} label={first ? `Message ${first}` : 'Message'} />}
              </div>
              <p className="pp-agent-about">
                About {about.address}.{active.length > 1 ? ' To ask about another Cuna, open it below.' : ''}
              </p>
            </div>
          )}
        </div>
      </Card>

      {license.lookup && (
        <Card className="pp-card pp-license">
          <h2 className="pp-h2"><KeyRound size={18} aria-hidden="true" /> Check the license yourself</h2>
          <p className="pp-license-text">
            New York State keeps a public record of real estate licenses. Search for {agent.name}
            {license.number ? <> or license number <strong>{license.number}</strong></> : null} on the State's own site.
          </p>
          <a className="btn-text pp-license-link" href={NY_LICENSE_LOOKUP_URL} target="_blank" rel="noopener noreferrer">
            <ExternalLink size={15} aria-hidden="true" /> New York State license search<span className="sr-only"> (opens in a new tab)</span>
          </a>
        </Card>
      )}

      {agent.bio && (
        <Card className="pp-card">
          <h2 className="pp-h2">About</h2>
          <p className="pp-bio">{agent.bio}</p>
        </Card>
      )}

      <section className="pp-section" aria-labelledby="agent-current">
        <div className="pp-section-head">
          <h2 className="pp-h2" id="agent-current">Current Cunas</h2>
          <span className="pp-count">{active.length} {active.length === 1 ? 'Cuna' : 'Cunas'}</span>
        </div>
        {active.length === 0 ? (
          <Card>
            <EmptyState icon={Home} tone="quiet" compact title="No Cunas right now" text="Nothing from this person is live at the moment. There are other Cunas to see.">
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
            <h2 className="pp-h2" id="agent-past">Past Cunas</h2>
            <span className="pp-count">{past.length}</span>
          </div>
          <HomesGrid listings={past} />
        </section>
      )}

      <p className="pp-note">
        Cuna checks license details against the New York Department of State before verifying an agent. Every Cuna follows fair housing law.
      </p>
    </PublicPage>
  )
}
