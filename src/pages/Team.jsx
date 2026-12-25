import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { UserPlus, Users, Pencil, X, AlertTriangle, RefreshCw, Home as HomeIcon, LogOut } from 'lucide-react'
import toast from 'react-hot-toast'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { myTeam, createBrokerageFor, addMember, removeMember, teamListings } from '../lib/teams'
import { priceText } from '../lib/listingTypes'
import { statusesFor, statusLabel, needsPhotosFirst, NEEDS_PHOTOS_MESSAGE } from '../lib/listingStatus'
import { DEST } from '../lib/nav'
import { REVIEW_MESSAGE } from '../lib/listingRisk'
import { teamV2, leaveTeam, offerPrincipal, cancelPrincipalOffer, removeListingAgent } from '../lib/teamInvites'
import { canLeave, canOfferPrincipal, isPrincipal, memberLicenseLine, ownerWord, roleLabel, stateBrokerageCheck, stateBrokerageNote } from '../lib/teamRules'
import TeamInvites from '../components/team/TeamInvites'
import TeamRequestNotices, { useTeamRequests } from '../components/team/TeamRequests'
import BrokerageStatus, { CloseBrokerage, HideMe } from '../components/team/BrokerageStatus'
import BrokerageMark from '../components/BrokerageMark'
import { getMyBrokerageState, forgetMissing } from '../lib/brokerages'
import { canHideMe, memberShownLine, shownReason, teamHeader, teamIsVerified } from '../lib/brokerageTeam'
import { friendlyDbError, statusChangeError } from '../lib/friendlyError'
import PageHeader from '../components/shell/PageHeader'
import { useShell } from '../components/shell/ShellContext'
import { Button, IconButton, Badge, Card, Field, ConfirmDialog, EmptyState, RowListSkeleton } from '../components/ui'
import '../styles/pages/poster.css'

// /team: brokerage team accounts. A verified poster creates a brokerage and
// becomes its owner (role 'owner'); the owner sees every team listing and
// can change its status or edit it. Agents see the roster.
//
// With script 70 applied (70-brokerage-invites-colisting.sql): the owner
// INVITES by email and the person must accept; the team can be handed to a
// member with a broker license, with their yes; a member can leave; each
// member's license type shows, and the owner is told when the State's
// record names another firm (information only). The owner is called
// "Principal broker" only when their own State record is a broker license,
// otherwise "Team owner" (roleLabel in teamRules.js). Before script 70 the
// page is the old one: `ext` stays null, "Add an agent" and "Owner" show.
//
// With script 72 applied (State-verified brokerages): the page asks the
// database about this person first (`firm`). A brokerage's name is then the
// State's and is never typed, so the "Create your brokerage" form is not
// drawn; a broker opens their brokerage with one button, and each member
// says for themself whether they are on the public page
// (components/team/BrokerageStatus.jsx, lib/brokerageTeam.js). Before
// script 72 `firm` stays null and the page is exactly the one above.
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
  // Script 70's answer for this team: { is_principal, invites, principal_offer }.
  // null until it is known to be applied (the old page is drawn then).
  const [ext, setExt] = useState(null)
  const [has70, setHas70] = useState(false)
  const [handing, setHanding] = useState(null)     // the member waiting for "make principal broker?"
  const [leaving, setLeaving] = useState(false)
  const [extBusy, setExtBusy] = useState(false)
  // Script 72's answer about this person: null while it is not applied (the
  // page of before is drawn), else { state, failed }.
  const [firm, setFirm] = useState(null)
  const waiting = useTeamRequests(profile, { openRow: false })

  useEffect(() => { load() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  async function load() {
    setFailed(false)
    // Script 72 and script 70 are asked together; each one that is not
    // applied says so quietly. Without 70, the old roster (46).
    const [mine, v2] = await Promise.all([getMyBrokerageState(), teamV2()])
    if (mine.error && !mine.missing) console.error('Brokerage state failed:', mine.error.code || 'error')
    setFirm(mine.missing ? null : { state: mine.error ? null : mine.data, failed: Boolean(mine.error) })
    let data, error
    if (v2.missing) {
      ({ data, error } = await myTeam())
      setHas70(false); setExt(null)
    } else {
      error = v2.error
      const t = v2.data
      data = (t?.members || []).map(m => ({ ...m, brokerage_id: t.brokerage_id, brokerage_name: t.brokerage_name, is_owner: Boolean(t.is_principal) }))
      setHas70(!error); setExt(t || null)
    }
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
    if (error?.code === '42501') {
      // Script 72 may have been applied while this tab was open: a name can
      // no longer be typed. Ask again, and draw the new page if it answers.
      forgetMissing()
      const again = await getMyBrokerageState()
      if (!again.missing) {
        setBusy(false)
        console.error('Create brokerage failed:', error)
        if (again.error) { setNameError('Refresh the page.'); return }
        setNameError('')
        setFirm({ state: again.data, failed: false })
        return
      }
    }
    setBusy(false)
    if (error) { setNameError(error.code === '42501' ? 'Only verified agents can create a brokerage.' : friendlyDbError(error, 'Not created. Try again.')); console.error('Create brokerage failed:', error); return }
    toast.success('Brokerage created')
    setName('')
    load()
  }

  async function add(e) {
    e?.preventDefault()
    if (!email.trim()) { setEmailError('Enter the email your agent signed up with.'); return }
    setEmailError('')
    setBusy(true)
    const { data, error } = await addMember(email)
    setBusy(false)
    if (error) { console.error('Add agent failed:', error); setEmailError(friendlyDbError(error, 'Not added. Try again.')); return }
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
    if (error || !data?.length) { if (error) console.error('Remove agent failed:', error); toast.error(friendlyDbError(error, 'Not removed. Try again.')); return }
    toast.success('Removed')
    load()
  }

  async function handOver() {
    const member = handing
    setExtBusy(true)
    const { error } = await offerPrincipal(member.user_id)
    setExtBusy(false)
    setHanding(null)
    if (error) { console.error('Offer not made:', error.code || 'error'); toast.error(friendlyDbError(error, 'Not sent. Try again.')); return }
    toast.success(`Asked ${member.name}. Nothing changes until they accept.`)
    load()
  }

  async function takeBackOffer() {
    setExtBusy(true)
    const { error } = await cancelPrincipalOffer()
    setExtBusy(false)
    if (error) { console.error('Offer not cancelled:', error.code || 'error'); toast.error(friendlyDbError(error, 'Not cancelled. Try again.')); return }
    toast.success('Offer cancelled')
    load()
  }

  async function leave() {
    setExtBusy(true)
    const { data, error } = await leaveTeam()
    setExtBusy(false)
    setLeaving(false)
    if (error || !data) { if (error) console.error('Leave failed:', error.code || 'error'); toast.error(friendlyDbError(error, 'You are still on the team. Try again.')); return }
    toast.success('You left the team')
    setTeam(null)
    load()
    waiting.reload()
  }

  async function removeMyName(row) {
    const { data, error } = await removeListingAgent(row.listing_id, user.id)
    if (error || !data) { if (error) console.error('Name not removed:', error.code || 'error'); toast.error(friendlyDbError(error, 'Not removed. Try again.')); return }
    toast.success('Your name is off that listing')
    waiting.reload()
  }

  // After an invitation, an offer or a listing request was answered.
  function answered() {
    waiting.reload()
    setTeam(null)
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
  const offer = ext?.principal_offer || null
  const owner = (team || []).find(isPrincipal)
  const listedOn = waiting.requests.listed_on
  // Script 72: nothing below is drawn while `firm` is null.
  const firmState = firm && !firm.failed ? firm.state : null
  const firmHeader = teamHeader(firmState)
  const firmVerified = teamIsVerified(firmState)

  // After the brokerage was opened, closed, or someone chose to be shown.
  function firmChanged() {
    setTeam(null)
    load()
    waiting.reload()
  }

  return (
    <div className="pd-page">
      <PageHeader title={DEST.team.label} subtitle={brokerageName || 'Your brokerage and its agents'} back={!side} fallback={DEST.dashboard.path} />

      <div className={'pd-body' + (isOwner ? ' pd-body-wide' : '')}>
        {waiting.items.length > 0 && (
          <section className="pd-stack-sm" aria-labelledby="pd-team-waiting">
            <h2 className="pd-h2" id="pd-team-waiting">Waiting for your answer</h2>
            <ul className="pd-notices"><TeamRequestNotices items={waiting.items} onDone={answered} /></ul>
          </section>
        )}
        {team === null ? (
          <RowListSkeleton count={3} />
        ) : failed ? (
          <EmptyState icon={AlertTriangle} tone="alert" title="This did not load" text="Check your connection and try again.">
            <Button variant="secondary" icon={RefreshCw} onClick={retry}>Try again</Button>
          </EmptyState>
        ) : team.length === 0 && firm?.failed ? (
          <EmptyState icon={AlertTriangle} tone="alert" title="This did not load" text="Check your connection and try again.">
            <Button variant="secondary" icon={RefreshCw} onClick={retry}>Try again</Button>
          </EmptyState>
        ) : team.length === 0 && firm ? (
          <BrokerageStatus state={firm.state} onChanged={firmChanged} />
        ) : team.length === 0 ? (
          <Card className="pd-stack">
            <h2 className="pd-h2">Create your brokerage</h2>
            <p className="pd-text">
              {has70
                ? 'Invite your agents by email, then see and update every team listing in one place.'
                : 'Add your verified agents by email, then see and update every team listing in one place.'}
            </p>
            <form className="pd-form-row" onSubmit={create} noValidate>
              <Field
                label="Brokerage name" value={name} maxLength={120} autoComplete="organization"
                onChange={e => { setName(e.target.value); if (nameError) setNameError('') }}
                error={nameError}
                hint={!profile?.verified ? 'Get verified first.' : undefined}
              />
              <Button type="submit" loading={busy} disabled={!profile?.verified}>Create</Button>
            </form>
            <p className="pd-note">
              {has70
                ? 'Joining a team? Ask the team owner to invite you. You accept here or on your Dashboard.'
                : 'Joining a team? Ask the owner to add the email you signed up with.'}
            </p>
          </Card>
        ) : (
          <>
            {firmState && <BrokerageStatus state={firmState} onTeam isOwner={isOwner} userId={user.id} onChanged={firmChanged} />}
            <Card className="pd-stack">
              <h2 className="pd-h2 pd-h2-icon"><Users size={18} aria-hidden="true" /> {firmHeader?.name || brokerageName}</h2>
              {firmHeader && (
                <div className="pd-firm-line">
                  <BrokerageMark size="sm" />
                  <Link className="btn-text btn-sm" to={firmHeader.to}>{firmHeader.linkLabel}</Link>
                </div>
              )}
              <ul className="pd-members">
                {team.map(m => (
                  <li key={m.user_id}>
                    <div className="pd-member">
                      <div className="pd-member-text">
                        <div className="pd-member-name">{m.name}{m.user_id === user.id ? ' (you)' : ''}</div>
                        {m.email && <div className="pd-member-email">{m.email}</div>}
                        {has70 && memberLicenseLine(m) && <div className="pd-member-meta">{memberLicenseLine(m)}</div>}
                        {firmVerified ? (
                          memberShownLine(firmState, m, { self: m.user_id === user.id }) && (
                            <div className={'pd-member-meta' + (shownReason(firmState, m.user_id) === 'other_firm' ? ' is-flag' : '')}>
                              {memberShownLine(firmState, m, { self: m.user_id === user.id })}
                            </div>
                          )
                        ) : has70 && stateBrokerageNote(m, brokerageName, { principal: isOwner }) && (
                          <div className={'pd-member-meta' + (stateBrokerageCheck(m, brokerageName) === 'differs' ? ' is-flag' : '')}>
                            {stateBrokerageNote(m, brokerageName, { principal: isOwner })}
                          </div>
                        )}
                      </div>
                      <Badge tone={isPrincipal(m) ? 'brand' : 'neutral'}>{roleLabel(m, { has70 })}</Badge>
                      {m.user_id === user.id && !isOwner && canHideMe(firmState, m.user_id) && <HideMe onChanged={firmChanged} />}
                      {has70 && !offer && canOfferPrincipal({ me, member: m }).ok && (
                        <Button variant="text" size="sm" aria-label={`Make ${m.name} the principal broker`} onClick={() => setHanding(m)}>Make principal broker</Button>
                      )}
                      {isOwner && m.role === 'agent' && (
                        <IconButton label={`Remove ${m.name}`} icon={X} size="sm" onClick={() => setRemoving(m)} />
                      )}
                    </div>
                  </li>
                ))}
              </ul>
              {has70 && offer && offer.from_id === user.id && (
                <p className="pd-note">
                  Waiting for {offer.to_name} to accept the principal broker role. Nothing changes until they do.{' '}
                  <Button variant="text" size="sm" aria-label={`Cancel the offer to ${offer.to_name}`} loading={extBusy} onClick={takeBackOffer}>Cancel the offer</Button>
                </p>
              )}
              {has70 && isOwner && !offer && !team.some(m => canOfferPrincipal({ me, member: m }).ok) && team.length > 1 && (
                <p className="pd-note">You can hand this team to a member whose State record shows a broker license. They become its principal broker.</p>
              )}
              {has70 && isOwner ? (
                <TeamInvites invites={ext?.invites || []} ownEmail={user.email} onChanged={load} />
              ) : isOwner ? (
                <form className="pd-form-row" onSubmit={add} noValidate>
                  <Field
                    label="Add an agent" type="email" placeholder="agent@example.com" value={email} autoComplete="off"
                    onChange={e => { setEmail(e.target.value); if (emailError) setEmailError('') }}
                    error={emailError}
                    hint="The email they signed up with. Verified agents not on a team only. You see and update their listings. They post under their own name."
                  />
                  <Button type="submit" icon={UserPlus} loading={busy}>Add</Button>
                </form>
              ) : (
                <p className="pd-note">
                  Your {ownerWord(owner, { has70 })} can see and update your listings. Leads still come to you.
                </p>
              )}
              {has70 && canLeave({ me }) && (
                <div><Button variant="text" size="sm" icon={LogOut} onClick={() => setLeaving(true)}>Leave this team</Button></div>
              )}
              {firmState && isOwner && <CloseBrokerage state={firmState} name={brokerageName} onChanged={firmChanged} />}
            </Card>

            {has70 && listedOn.length > 0 && (
              <Card className="pd-stack">
                <h2 className="pd-h2">You are a listing agent on</h2>
                <ul className="pd-members">
                  {listedOn.map(row => (
                    <li key={row.listing_id}>
                      <div className="pd-member">
                        <div className="pd-member-text">
                          <Link to={'/listing/' + row.listing_id} className="pd-row-title">{row.address}</Link>
                          <div className="pd-member-meta">Posted by {row.poster_name}. Requests go to them.</div>
                        </div>
                        <Button variant="text" size="sm" aria-label={`Take my name off ${row.address}`} onClick={() => removeMyName(row)}>Take my name off</Button>
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>
            )}

            {isOwner && (
              <section className="pd-stack-sm" aria-labelledby="pd-team-listings">
                <h2 className="pd-h2" id="pd-team-listings">Team listings{listingsFailed ? '' : listingsCut ? ` (the newest ${listings.length.toLocaleString('en-US')})` : ` (${listings.length})`}</h2>
                {listingsFailed ? (
                  <EmptyState icon={AlertTriangle} tone="alert" title="Listings did not load" text="The listings are safe. Try again." padding="32px 0">
                    <Button variant="secondary" icon={RefreshCw} onClick={load}>Try again</Button>
                  </EmptyState>
                ) : listings.length === 0 ? (
                  <EmptyState icon={HomeIcon} tone="quiet" title="No team listings yet" text="Listings your agents post show here." padding="32px 0" />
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
        message="They keep their account and listings. You stop seeing those listings."
        confirmLabel="Remove agent"
        loading={removeBusy}
        onConfirm={remove}
        onCancel={() => setRemoving(null)}
      />
      <ConfirmDialog
        open={Boolean(handing)}
        title={handing ? `Make ${handing.name} the principal broker?` : ''}
        message="They must accept. Then they run this team: they invite and remove agents and see every team listing, and you become an agent of this brokerage. Your listings stay yours."
        confirmLabel="Ask them"
        loading={extBusy}
        onConfirm={handOver}
        onCancel={() => setHanding(null)}
      />
      <ConfirmDialog
        open={leaving}
        title="Leave this team?"
        message="You keep your account and listings. Your name comes off teammates' listings, and theirs come off yours."
        confirmLabel="Leave team"
        loading={extBusy}
        onConfirm={leave}
        onCancel={() => setLeaving(false)}
      />
      <ConfirmDialog
        open={Boolean(delisting)}
        title="De-list this home?"
        message={delisting ? `${delisting.address} comes off Cuna. Its page stays up for people with the link, marked De-listed. You can change this later.` : ''}
        confirmLabel="De-list"
        loading={Boolean(delisting) && changing === delisting.id}
        onConfirm={confirmDelist}
        onCancel={() => setDelisting(null)}
      />
    </div>
  )
}
