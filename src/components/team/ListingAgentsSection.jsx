import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import toast from 'react-hot-toast'
import { Badge, Button, Field, IconButton } from '../ui'
import { FormCard } from '../post/FormBits'
import { friendlyDbError } from '../../lib/friendlyError'
import { MAX_LISTING_AGENTS, listingAgentsFull } from '../../lib/teamRules'
import { addListingAgent, listingAgentsManage, removeListingAgent } from '../../lib/teamInvites'
import '../../styles/pages/post.css'

const STATUS = {
  pending: { tone: 'neutral', label: 'Waiting for their yes' },
  accepted: { tone: 'success', label: 'Shown on the listing' },
  declined: { tone: 'neutral', label: 'Declined' },
}

// Edit listing: "Listing agents". The poster names up to 3 members of their
// own brokerage; each must accept before their name shows on the listing.
// The listing keeps its one poster: requests and messages still go to them.
//
// It draws nothing unless the database says this person posted the listing
// and is on a team (listing_agents_manage, script 70). Before script 70, for
// a principal broker editing an agent's listing, and for a poster on no
// team, the page is exactly as it was. Everything here saves right away
// and touches no field of the form.
export default function ListingAgentsSection({ listingId }) {
  const [data, setData] = useState(null)
  const [pick, setPick] = useState('')
  const [busy, setBusy] = useState('')

  async function load() {
    const { data: d, error, missing } = await listingAgentsManage(listingId)
    if (error && !missing) console.error('Listing agents did not load:', error.code || 'error')
    setData(error ? null : (d || null))
  }

  useEffect(() => { if (listingId) load() }, [listingId]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!data || !data.on_team) return null
  const agents = data.agents || []
  const choices = data.choices || []
  const full = listingAgentsFull(agents)

  async function add() {
    if (!pick) return
    setBusy('add')
    const { error } = await addListingAgent(listingId, pick)
    setBusy('')
    if (error) { console.error('Listing agent not added:', error.code || 'error'); toast.error(friendlyDbError(error, 'Not added. Try again.')); return }
    toast.success('Asked. Their name shows once they accept.')
    setPick('')
    load()
  }

  async function remove(agent) {
    setBusy(agent.agent_id)
    const { error } = await removeListingAgent(listingId, agent.agent_id)
    setBusy('')
    if (error) { console.error('Listing agent not removed:', error.code || 'error'); toast.error(friendlyDbError(error, 'Not removed. Try again.')); return }
    toast.success('Removed')
    load()
  }

  return (
    <FormCard
      title="Listing agents" aside={<Badge tone="success">Saves right away</Badge>}
      hint={`Name up to ${MAX_LISTING_AGENTS} more agents from your brokerage. Each must accept before their name shows. Requests and messages still come to you.`}
    >
      {agents.length > 0 && (
        <div className="pl-stack">
          {agents.map(a => (
            <div key={a.agent_id} className="pl-oh">
              <span>{a.name} <Badge tone={(STATUS[a.status] || STATUS.pending).tone}>{(STATUS[a.status] || STATUS.pending).label}</Badge></span>
              <span className="pl-oh-actions">
                <IconButton label={`Remove ${a.name}`} icon={X} size="sm" disabled={busy === a.agent_id} onClick={() => remove(a)} />
              </span>
            </div>
          ))}
        </div>
      )}
      {full ? (
        <p className="pl-small">That is the most a listing can have.</p>
      ) : choices.length === 0 ? (
        <p className="pl-small">{agents.length ? 'Nobody else on your team to add.' : 'Nobody else is on your team yet. Invite agents on the Team page.'}</p>
      ) : (
        <div className="pl-actions">
          <Field label="Add a listing agent" as="select" value={pick} onChange={e => setPick(e.target.value)}>
            <option value="">Choose a teammate</option>
            {choices.map(c => <option key={c.user_id} value={c.user_id}>{c.name}</option>)}
          </Field>
          <Button variant="secondary" size="sm" onClick={add} loading={busy === 'add'} disabled={!pick}>Ask them</Button>
        </div>
      )}
    </FormCard>
  )
}
