import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Building2, ChevronRight, ShieldCheck } from 'lucide-react'
import { VerifiedPill } from '../../VerifiedBadge'
import { getAgentPublic, LICENSE_TYPE_LABELS } from '../../../lib/agents'
import LicensedAgentPill from '../../verify/LicensedAgentPill'
import { VERIFY_ON, usePosterBadge } from '../../../lib/verify'
import { badgeLicenseLine } from '../../../lib/verifyCopy'
import '../../../styles/pages/listing.css'

// "Listed by" on the listing page.
//
// The name comes with the listing. Everything else (photo, brokerage,
// license, the link to their page and the "Verified by Cuna" pill) is shown
// ONLY when agent_public() returns that person, which it does for an
// approved poster and nobody else. So the pill is never a guess, and the
// card never links to an agent page that does not exist.
export default function AgentCard({ posterId, name }) {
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

  const shown = agent?.name || name
  if (!shown) return null
  const initials = shown.split(' ').map(w => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase()
  const license = agent
    ? `${LICENSE_TYPE_LABELS[agent.license_type] || 'Licensed'}${agent.license_type !== 'owner' && agent.license_number ? ` · NY DOS #${agent.license_number}` : ''}`
    : ''

  return (
    <div className="ld-block">
      <h2 className="heading ld-h">Listed by</h2>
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
          {(badge?.brokerage_name || agent?.brokerage_name) && <div className="ld-agent-line"><Building2 size={14} aria-hidden="true" />{badge?.brokerage_name || agent.brokerage_name}</div>}
          {agent && <div className="ld-agent-line"><ShieldCheck size={14} aria-hidden="true" />{badge ? badgeLicenseLine(badge) : license}</div>}
          {agent && (
            <Link className="ld-link ld-agent-link" to={'/agent/' + posterId}>
              See their page and listings <ChevronRight size={15} aria-hidden="true" />
            </Link>
          )}
        </div>
      </div>
    </div>
  )
}
