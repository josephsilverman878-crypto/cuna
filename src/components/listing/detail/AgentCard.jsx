import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { VerifiedPill } from '../../VerifiedBadge'
import { getAgentPublic, LICENSE_TYPE_LABELS } from '../../../lib/agents'
import LicensedAgentPill from '../../verify/LicensedAgentPill'
import { VERIFY_ON, usePosterBadge } from '../../../lib/verify'
import { badgeLicenseLine } from '../../../lib/verifyCopy'
import { listingAgentsShown } from '../../../lib/teamInvites'
import { useBrokerageOf } from '../../../lib/brokerages'
import { brokerageLink } from '../../../lib/brokerageLink'
import '../../../styles/pages/listing.css'

// "Listed by" on the listing page.
//
// The name comes with the listing. Everything else (photo, brokerage,
// license, the link to their page and the "Verified by Cuna" pill) is shown
// ONLY when agent_public() returns that person, which it does for an
// approved poster and nobody else. So the pill is never a guess, and the
// card never links to an agent page that does not exist.
//
// Under the poster come the listing agents who ACCEPTED being named on this
// listing (listing_agents_public, script 70: same brokerage as the poster,
// verified, three at most). Each is drawn by the same row with the same
// badge rules, under the one "Listed by" heading (the heading never changes,
// so nothing above the names moves when they arrive). The poster stays the
// one person requests and messages go to. Before script 70, and for a
// listing with none, only the poster shows.
export default function AgentCard({ posterId, name, listingId }) {
  const [others, setOthers] = useState([])

  useEffect(() => {
    setOthers([])
    if (!listingId || !posterId) return
    let cancelled = false
    listingAgentsShown(listingId, posterId).then(rows => { if (!cancelled) setOthers(rows) }).catch(() => {})
    return () => { cancelled = true }
  }, [listingId, posterId])

  if (!name) return null
  return (
    <div className="ld-block">
      <h2 className="heading ld-h">Listed by</h2>
      <div className="ld-agents">
        <AgentRow posterId={posterId} name={name} />
        {others.map(a => <AgentRow key={a.agent_id} posterId={a.agent_id} name={a.name} />)}
      </div>
    </div>
  )
}

function AgentRow({ posterId, name }) {
  const [agent, setAgent] = useState(undefined)   // undefined: still asking; null: no public page

  useEffect(() => {
    if (!posterId) { setAgent(null); return }
    let cancelled = false
    setAgent(undefined)
    getAgentPublic(posterId)
      .then(({ data, error }) => {
        if (cancelled) return
        if (error) console.error('agent_public failed:', error)
        setAgent(data || null)
      })
      .catch(err => { console.error('agent_public failed:', err); if (!cancelled) setAgent(null) })
    return () => { cancelled = true }
  }, [posterId])

  // With agent verification on, the pill and the two lines under the name
  // come from the badge row (State data), when there is one. With it off
  // nothing is asked for and `badge` stays null.
  const badge = usePosterBadge(VERIFY_ON && agent ? posterId : null)
  // Their verified brokerage's public page, when the database gives a row
  // for them. Rows drawn together share one request. No row: null, and the
  // brokerage line below is the plain text it always was.
  const firm = brokerageLink(useBrokerageOf(agent ? posterId : null))

  const shown = agent?.name || name
  if (!shown) return null
  const initials = shown.split(' ').map(w => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase()
  const license = agent
    ? `${LICENSE_TYPE_LABELS[agent.license_type] || 'Licensed'}${agent.license_type !== 'owner' && agent.license_number ? ` · NY DOS #${agent.license_number}` : ''}`
    : ''

  return (
    <div className="ld-agent">
      <div className="ld-agent-photo" aria-hidden="true">
        {agent?.avatar_url ? <img src={agent.avatar_url} alt="" loading="lazy" /> : initials}
      </div>
      <div className="ld-agent-text">
        <div className="ld-agent-name">
          <span>{shown}</span>
          {agent && (VERIFY_ON
            ? <LicensedAgentPill posterId={posterId} size="sm" />
            : <VerifiedPill kind="agent" label="Verified by Cuna" size="sm" />)}
        </div>
        {agent === undefined && <div className="skeleton ld-line-sk ld-agent-sk" role="status" aria-label="Loading" />}
        {firm
          ? <div className="ld-agent-line"><Link className="ld-link" to={firm.to}>{firm.name}</Link></div>
          : (badge?.brokerage_name || agent?.brokerage_name) && <div className="ld-agent-line">{badge?.brokerage_name || agent.brokerage_name}</div>}
        {agent && <div className="ld-agent-line">{badge ? badgeLicenseLine(badge) : license}</div>}
        {agent && (
          <Link className="ld-link ld-agent-link" to={'/agent/' + posterId}>
            See their page and listings <ChevronRight size={15} aria-hidden="true" />
          </Link>
        )}
      </div>
    </div>
  )
}
