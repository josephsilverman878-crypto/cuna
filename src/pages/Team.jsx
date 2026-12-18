import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { UserPlus, Users, Pencil, X, AlertTriangle, RefreshCw, Home as HomeIcon } from 'lucide-react'
import toast from 'react-hot-toast'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { myTeam, createBrokerageFor, addMember, removeMember, teamListings } from '../lib/teams'
import { priceText } from '../lib/listingTypes'
import { statusesFor, statusLabel, needsPhotosFirst, NEEDS_PHOTOS_MESSAGE } from '../lib/listingStatus'
import { DEST } from '../lib/nav'
import { REVIEW_MESSAGE } from '../lib/listingRisk'
import { friendlyDbError, statusChangeError } from '../lib/friendlyError'
import PageHeader from '../components/shell/PageHeader'
import { useShell } from '../components/shell/ShellContext'
import { Button, IconButton, Badge, Card, Field, ConfirmDialog, EmptyState, RowListSkeleton } from '../components/ui'
import '../styles/pages/poster.css'

// /team: brokerage team accounts. A verified poster creates a brokerage and
// becomes its owner; the owner adds verified agents by email, sees every
// team listing and can change its status or edit it. Agents see the roster.
export default function Team() {
  const { user, profile } = useAuth()
  const navigate = useNavigate()
  const { side } = useShell()
  const [team, setTeam] = useState(null)
  const [failed, setFailed] = useState(false)
  const [listings, setListings] = useState([])
  const [listingsCut, setListingsCut] = useState(false)   // more listings than the page reads
  const [listingsFailed, setListingsFailed] = useState(false)
  const [name, setName] = useState('')
  const [nameError, setNameError] = useState('')
  const [email, setEmail] = useState('')
  const [emailError, setEmailError] = useState('')
  const [busy, setBusy] = useState(false)
  const [removing, setRemoving] = useState(null)   // the member waiting for "are you sure?"
  const [removeBusy, setRemoveBusy] = useState(false)
  const [delisting, setDelisting] = useState(null) // the listing waiting for "are you sure?"
  const [changing, setChanging] = useState(null)

  useEffect(() => { load() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  async function load() {
    setFailed(false)
    const { data, error } = await myTeam()
    if (error) { console.error('Team failed:', error); setFailed(true); setTeam([]); return }
    setTeam(data || [])
    const me = (data || []).find(m => m.user_id === user.id)
    if (me?.is_owner) {
      const ids = (data || []).map(m => m.user_id).filter(id => id !== user.id)
      const { data: ls, error: lerr, truncated: cut } = await teamListings(ids)
      if (lerr) console.error('Team listings failed:', lerr)
      setListingsFailed(Boolean(lerr))
      setListings(ls || [])
      setListingsCut(Boolean(cut))
    }
  }

  function retry() {
    setTeam(null)
    load()
  }

  async function create(e) {
    e?.preventDefault()
    if (!name.trim()) { setNameError('Give your brokerage a name.'); return }
    setNameError('')
    setBusy(true)
    const { error } = await createBrokerageFor(user.id, name)
    setBusy(false)
    if (error) { setNameError(error.code === '42501' ? 'Only verified agents can create a brokerage.' : friendlyDbError(error, 'The brokerage was not created. Please try again.')); console.error('Create brokerage failed:', error); return }
    toast.success('Brokerage created')
    setName('')
    load()
  }

  async function add(e) {
    e?.preventDefault()
    if (!email.trim()) { setEmailError('Type the email your agent signed up with.'); return }
    setEmailError('')
    setBusy(true)
    const { data, error } = await addMember(email)
    setBusy(false)
    if (error) { console.error('Add agent failed:', error); setEmailError(friendlyDbError(error, 'Could not add that agent. Please try again.')); return }
    toast.success(`${data?.name || 'Agent'} added`)
    setEmail('')
    load()
  }

  async function remove() {
    const member = removing
    setRemoveBusy(true)
    const { data, error } = await removeMember(member.user_id)
    setRemoveBusy(false)
    setRemoving(null)
    if (error || !data?.length) { if (error) console.error('Remove agent failed:', error); toast.error(friendlyDbError(error, 'That agent was not removed. Please try again.')); return }
    toast.success('Removed')
    load()
  }

  async function setStatus(listing, newStatus) {
    if (!newStatus || newStatus === listing.status) return
    // Never live with no photos (they are added on the Edit listing page).
    if (needsPhotosFirst(listing, newStatus)) { toast.error(NEEDS_PHOTOS_MESSAGE); return }
    setChanging(listing.id)
    const { data, error } = await supabase.from('listings').update({ status: newStatus }).eq('id', listing.id).select('id, status').maybeSingle()
    setChanging(null)
    if (error || !data) {
      if (error) console.error('Status change failed:', error)
      toast.error(statusChangeError(error))
      return
    }
    setListings(prev => prev.map(l => l.id === listing.id ? { ...l, status: data.status } : l))
    // 68-no-fake-listings.sql may keep it off market for a check by Cuna.
    if (data.status !== newStatus) { toast(REVIEW_MESSAGE, { duration: 8000 }); return }
    toast.success(`Marked ${statusLabel(newStatus).toLowerCase()}`)
  }

  function pickStatus(listing, newStatus) {
    if (newStatus === 'delisted') setDelisting(listing)
    else setStatus(listing, newStatus)
  }

  async function confirmDelist() {
    await setStatus(delisting, 'delisted')
    setDelisting(null)
  }

  const me = (team || []).find(m => m.user_id === user.id)
  const isOwner = Boolean(me?.is_owner)
  const brokerageName = team?.[0]?.brokerage_name

  return (
    <div className="pd-page">
      <PageHeader title={DEST.team.label} subtitle={brokerageName || 'Your brokerage and its agents'} back={!side} fallback={DEST.dashboard.path} />

      <div className={'pd-body' + (isOwner ? ' pd-body-wide' : '')}>
        {team === null ? (
          <RowListSkeleton count={3} />
        ) : failed ? (
          <EmptyState icon={AlertTriangle} tone="alert" title="We could not load your team" text="Nothing has changed. Check your connection and try again.">
            <Button variant="secondary" icon={RefreshCw} onClick={retry}>Try again</Button>
          </EmptyState>
        ) : team.length === 0 ? (
          <Card className="pd-stack">
            <h2 className="pd-h2">Create your brokerage</h2>
            <p className="pd-text">
              As the owner you can add your verified agents by email, see all of the team's listings in one place, and update them.
            </p>
            <form className="pd-form-row" onSubmit={create} noValidate>
              <Field
                label="Brokerage name" value={name} maxLength={120} autoComplete="organization"
                onChange={e => { setName(e.target.value); if (nameError) setNameError('') }}
                error={nameError}
                hint={!profile?.verified ? 'Your account must be verified before you can create a brokerage.' : undefined}
              />
              <Button type="submit" loading={busy} disabled={!profile?.verified}>Create</Button>
            </form>
            <p className="pd-note">
              Invited to a team? Ask the owner to add the email you signed up with. The team then appears here.
            </p>
          </Card>
        ) : (
          <>
            <Card className="pd-stack">
              <h2 className="pd-h2 pd-h2-icon"><Users size={18} aria-hidden="true" /> {brokerageName}</h2>
              <ul className="pd-members">
                {team.map(m => (
                  <li key={m.user_id}>
                    <div className="pd-member">
                      <div className="pd-member-text">
                        <div className="pd-member-name">{m.name}{m.user_id === user.id ? ' (you)' : ''}</div>
                        {m.email && <div className="pd-member-email">{m.email}</div>}
                      </div>
                      <Badge tone={m.role === 'owner' ? 'brand' : 'neutral'}>{m.role === 'owner' ? 'Owner' : 'Agent'}</Badge>
                      {isOwner && m.role === 'agent' && (
                        <IconButton label={`Remove ${m.name}`} icon={X} size="sm" onClick={() => setRemoving(m)} />
                      )}
                    </div>
                  </li>
                ))}
              </ul>
              {isOwner ? (
                <form className="pd-form-row" onSubmit={add} noValidate>
                  <Field
                    label="Add an agent" type="email" placeholder="agent@example.com" value={email} autoComplete="off"
                    onChange={e => { setEmail(e.target.value); if (emailError) setEmailError('') }}
                    error={emailError}
                    hint="Use the email they signed up with. Only verified agents who are not on a team yet can be added. You will see and be able to update their listings. They keep posting under their own name."
                  />
                  <Button type="submit" icon={UserPlus} loading={busy}>Add</Button>
                </form>
              ) : (
                <p className="pd-note">
                  Your team owner can see and update your listings. Leads still come to you.
                </p>
              )}
            </Card>

            {isOwner && (
              <section className="pd-stack-sm" aria-labelledby="pd-team-listings">
                <h2 className="pd-h2" id="pd-team-listings">Team listings{listingsFailed ? '' : listingsCut ? ` (the newest ${listings.length.toLocaleString('en-US')})` : ` (${listings.length})`}</h2>
                {listingsFailed ? (
                  <EmptyState icon={AlertTriangle} tone="alert" title="Couldn't load the team's listings" text="The listings are safe. Try again." padding="32px 0">
                    <Button variant="secondary" icon={RefreshCw} onClick={load}>Try again</Button>
                  </EmptyState>
                ) : listings.length === 0 ? (
                  <EmptyState icon={HomeIcon} tone="quiet" title="No team listings yet" text="When one of your agents posts a listing it shows up here, and you can update it. Add an agent above to get started." padding="32px 0" />
                ) : (
                  <div className="pd-table-wrap">
                    <table className="pd-table">
                      <thead>
                        <tr>
                          <th scope="col">Listing</th>
                          <th scope="col">Agent</th>
                          <th scope="col" className="pd-num">Price</th>
                          <th scope="col" className="pd-num">Views</th>
                          <th scope="col">Status</th>
                          <th scope="col"><span className="sr-only">Actions</span></th>
                        </tr>
                      </thead>
                      <tbody>
                        {listings.map(l => {
                          const agent = team.find(m => m.user_id === l.poster_id)
                          return (
                            <tr key={l.id}>
                              <td className="pd-cell-main">
                                <Link to={'/listing/' + l.id} className="pd-row-title">{l.address}</Link>
                                <div className="pd-row-sub">{l.neighborhood ? `${l.neighborhood}, ` : ''}{l.city}</div>
                              </td>
                              <td data-label="Agent">{agent?.name || 'Agent'}</td>
                              <td data-label="Price" className="pd-num">{priceText(l)}</td>
                              <td data-label="Views" className="pd-num">{l.views || 0}</td>
                              <td data-label="Status">
                                <select
                                  className="field-input pd-select" value={l.status} disabled={changing === l.id}
                                  onChange={e => pickStatus(l, e.target.value)} aria-label={`Status for ${l.address}`}
                                >
                                  {statusesFor(l.listing_type).map(st => <option key={st.id} value={st.id}>{st.label}</option>)}
                                </select>
                              </td>
                              <td className="pd-cell-actions">
                                <Button variant="secondary" size="sm" icon={Pencil} onClick={() => navigate(`/edit-listing/${l.id}`)}>
                                  Edit<span className="sr-only"> {l.address}</span>
                                </Button>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(removing)}
        title={removing ? `Remove ${removing.name} from the team?` : ''}
        message="They keep their account and their listings. You will no longer see or update those listings."
        confirmLabel="Remove agent"
        loading={removeBusy}
        onConfirm={remove}
        onCancel={() => setRemoving(null)}
      />
      <ConfirmDialog
        open={Boolean(delisting)}
        title="De-list this home?"
        message={delisting ? `${delisting.address} comes off Cuna. Its page stays up for people who have the link, marked as de-listed. The status can be changed again later.` : ''}
        confirmLabel="De-list"
        loading={Boolean(delisting) && changing === delisting.id}
        onConfirm={confirmDelist}
        onCancel={() => setDelisting(null)}
      />
    </div>
  )
}
