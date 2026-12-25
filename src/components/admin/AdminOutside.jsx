import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { adminOutsideClaimStats, adminOutsideResume, adminOutsideStats, adminOutsideStop } from '../../lib/outside'
import { Button, Card, ConfirmDialog, Field, TileGridSkeleton } from '../ui'
import { PanelError, Stat, StatTable, dayLabel } from './shared'

// /admin → Web agents: emails Cuna passes on to agents of homes found on the
// web. Aggregates only (admin_outside_stats(), 57-outside-messaging.sql):
// sends, replies, bounces, spam complaints, opt-outs and the pause state.
// No agent name, no address and no message text can appear here: the
// function returns none.
//
// The pause. When too many emails bounce or are marked as spam, the database
// switches the feature off by itself. It stays off until an admin clears it
// with the button below; nothing else can.

const pct = (part, whole) => (Number(whole) > 0 ? ((Number(part) / Number(whole)) * 100).toFixed(Number(part) / Number(whole) < 0.01 ? 2 : 1) + '%' : '0%')
function when(iso) {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}
const REASONS = { bounces: 'too many emails bounced', complaints: 'too many emails were marked as spam' }
const OPT_OUT_LABELS = { asked: 'Asked not to be emailed', bounced: 'Address bounced', complaint: 'Marked an email as spam', admin: 'Added by an admin' }
const AGENT_LABELS = { found: 'Found, no reply yet', confirmed: 'Confirmed by a reply', bounced: 'Bounced', do_not_contact: 'Do not contact' }

// A small notice for the top of /admin, shown only while the feature is
// paused, so the pause is seen without opening the tab.
export function OutsidePausedNotice() {
  const [paused, setPaused] = useState(false)
  useEffect(() => {
    let cancelled = false
    adminOutsideStats().then(({ data, error }) => { if (!cancelled && !error) setPaused(!!data?.paused) })
    return () => { cancelled = true }
  }, [])
  if (!paused) return null
  return (
    <Card padding="sm" className="ad-alert" role="alert">
      <p className="ad-quiet">
        <strong className="ad-alert-text">Messages to web agents are paused.</strong> Open the Outside agents tab to see why and to clear the pause.
      </p>
    </Card>
  )
}

export default function AdminOutside() {
  const [stats, setStats] = useState(undefined)
  const [busy, setBusy] = useState(false)
  const [block, setBlock] = useState('')
  const [blocking, setBlocking] = useState(false)
  const [askResume, setAskResume] = useState(false)
  const [askBlock, setAskBlock] = useState(null)   // { value, isAddress } waiting for a yes

  // "Add your photos" links (admin_outside_claim_stats(), 69-claim-listing.sql):
  // counts only. null with the flag off or before 69, and then no card.
  const [claims, setClaims] = useState(null)
  const load = useCallback(async () => {
    const { data, error } = await adminOutsideStats()
    if (error) { console.error('Outside messaging stats failed:', error); setStats(null); return }
    setStats(data || null)
    setClaims(await adminOutsideClaimStats())
  }, [])
  useEffect(() => { load() }, [load])
  const retry = () => { setStats(undefined); load() }

  async function resume() {
    if (busy) return
    setBusy(true)
    const { error } = await adminOutsideResume('Cleared in /admin')
    setBusy(false)
    setAskResume(false)
    if (error) { console.error('Clear pause failed:', error); toast.error('Could not clear the pause'); return }
    toast.success('Pause cleared')
    load()
  }

  // The form only asks; the entry is made when the dialog is confirmed.
  function addBlock(e) {
    e.preventDefault()
    const value = block.trim().toLowerCase()
    if (!value || blocking) return
    setAskBlock({ value, isAddress: value.includes('@') && !value.startsWith('@') })
  }

  async function confirmBlock() {
    if (!askBlock || blocking) return
    const { value, isAddress } = askBlock
    setBlocking(true)
    const out = await adminOutsideStop(isAddress ? { email: value } : { domain: value.replace(/^@/, '') })
    setBlocking(false)
    setAskBlock(null)
    if (!out.ok) { toast.error(out.error || 'Could not add it'); return }
    toast.success('Added to the do-not-contact list')
    setBlock('')
    load()
  }

  if (stats === undefined) return <div className="ad-panel"><TileGridSkeleton count={6} /></div>
  if (stats === null) return <div className="ad-panel"><PanelError what="the numbers for messages to web agents" onRetry={retry} /></div>

  const sends = stats.sends || {}
  const firsts = stats.first_contacts || {}
  const win = stats.window || {}
  const pausedWin = stats.paused_window || {}
  const optOuts = Object.entries(stats.opt_outs || {}).sort((a, b) => b[1] - a[1])
  const agents = Object.entries(stats.agents || {}).sort((a, b) => b[1] - a[1])
  const days = Array.isArray(stats.by_day) ? stats.by_day : []
  const conversations = Number(stats.conversations) || 0
  const replied = Number(stats.replied) || 0

  return (
    <div className="ad-panel">
      <p className="ad-note">
        Emails Cuna passes on to agents of homes found on the web. Counts only. No agent name, no address and no message text is shown here.
      </p>

      {stats.paused ? (
        <Card padding="sm" className="ad-alert ad-section" role="alert">
          <p className="ad-quiet">
            <strong className="ad-alert-text">Paused.</strong>
            {' '}Cuna stopped these emails by itself{stats.paused_at ? ' on ' + when(stats.paused_at) : ''} because {REASONS[stats.paused_reason] || 'a limit was passed'}:
            {' '}{Number(pausedWin.bounces) || 0} bounced and {Number(pausedWin.complaints) || 0} marked as spam, out of the last {Number(pausedWin.sends) || 0} sent.
            {' '}No first message and no follow-up goes out while it is paused. Replies from agents still arrive.
          </p>
          <div><Button variant="secondary" onClick={() => setAskResume(true)} loading={busy}>Clear the pause</Button></div>
        </Card>
      ) : (
        <Card padding="sm" className="ad-section">
          <p className="ad-quiet">
            <strong>Running.</strong>
            {' '}It pauses by itself above 4% bounces or 0.08% spam complaints over the last 100 emails sent (once 20 have gone out), or at 3 complaints.
            {stats.resumed_at ? ' The pause was last cleared on ' + when(stats.resumed_at) + '.' : ''}
          </p>
        </Card>
      )}

      <Card padding="sm" className="ad-section">
        <h2 className="ad-section-title">Sends</h2>
        <div className="ad-stats">
          <Stat big value={Number(sends.today) || 0} label="Emails today" />
          <Stat big value={Number(sends.d7) || 0} label="Last 7 days" />
          <Stat big value={Number(sends.d30) || 0} label="Last 30 days" />
          <Stat big value={Number(sends.all) || 0} label="All time" />
          <Stat big value={Number(firsts.today) || 0} label="First messages today" />
        </div>
      </Card>

      <Card padding="sm" className="ad-section">
        <h2 className="ad-section-title">Replies</h2>
        <div className="ad-stats">
          <Stat big value={conversations} label="Conversations started" />
          <Stat big value={replied} label="Got a reply" />
          <Stat big value={pct(replied, conversations)} label="Reply rate" />
        </div>
      </Card>

      {claims && (
        <Card padding="sm" className="ad-section">
          <h2 className="ad-section-title">Add your photos</h2>
          <div className="ad-stats">
            <Stat big value={Number(claims.created) || 0} label="Links made" />
            <Stat big value={Number(claims.used) || 0} label="Used (home now on Cuna)" />
            <Stat big value={Number(claims.expired) || 0} label="Ran out unused" />
          </div>
          <p className="ad-quiet">The button in the first email to an agent. A link works once and for 14 days. Counts only.</p>
        </Card>
      )}

      <Card padding="sm" className="ad-section">
        <h2 className="ad-section-title">Bounces and spam complaints</h2>
        <div className="ad-stats">
          <Stat value={Number(stats.bounces) || 0} label="Bounces, all time" />
          <Stat value={Number(stats.complaints) || 0} label="Spam complaints, all time" />
          <Stat value={Number(win.sends) || 0} label="Emails in the current window" />
          <Stat value={pct(win.bounces, win.sends)} label={`Bounce rate (${Number(win.bounces) || 0})`} />
          <Stat value={pct(win.complaints, win.sends)} label={`Complaint rate (${Number(win.complaints) || 0})`} />
        </div>
        <p className="ad-quiet">The window is the newest 100 emails sent to web agents since the pause was last cleared.</p>
      </Card>

      <Card padding="sm" className="ad-section">
        <h2 className="ad-section-title">By day</h2>
        {days.length === 0 ? <p className="ad-quiet">Nothing sent in the last 14 days.</p> : (
          <StatTable caption="Emails to web agents by day" rows={days} rowKey={d => d.day} columns={[
            { label: 'Day', cell: d => dayLabel(d.day) },
            { label: 'Sent', cell: d => d.sends },
            { label: 'Bounced', cell: d => d.bounces },
            { label: 'Spam', cell: d => d.complaints },
          ]} />
        )}
      </Card>

      <Card padding="sm" className="ad-section">
        <h2 className="ad-section-title">Opt-outs (the do-not-contact list)</h2>
        {optOuts.length === 0 ? <p className="ad-quiet">Nobody is on the list.</p> : (
          <StatTable caption="Do-not-contact entries by reason" rows={optOuts} rowKey={([reason]) => reason} columns={[
            { label: 'Reason', cell: ([reason]) => OPT_OUT_LABELS[reason] || reason },
            { label: 'Entries', cell: ([, n]) => n },
          ]} />
        )}
        <form onSubmit={addBlock} className="ad-resolve">
          <Field
            label="Never email an address or a whole domain again" type="text" value={block} onChange={e => setBlock(e.target.value)}
            placeholder="name@firm.com or firm.com" maxLength={254} autoCapitalize="none" autoCorrect="off" spellCheck={false}
            hint="The list is permanent and is kept in a coded form, so it cannot be read back here."
          />
          <div><Button type="submit" variant="secondary" loading={blocking} disabled={!blocking && !block.trim()}>Add to the list</Button></div>
        </form>
      </Card>

      <Card padding="sm" className="ad-section">
        <h2 className="ad-section-title">Agent contacts by status</h2>
        {agents.length === 0 ? <p className="ad-quiet">None yet.</p> : (
          <StatTable caption="Agent contacts by status" rows={agents} rowKey={([status]) => status} columns={[
            { label: 'Status', cell: ([status]) => AGENT_LABELS[status] || status },
            { label: 'Agents', cell: ([, n]) => n },
          ]} />
        )}
        {Number(stats.dry_runs) > 0 && <p className="ad-quiet">{stats.dry_runs} test email{Number(stats.dry_runs) === 1 ? '' : 's'} went to a test inbox instead of an agent. They are not counted above.</p>}
      </Card>

      <ConfirmDialog
        open={askResume} danger={false}
        title="Clear the pause?"
        message="Emails to agents of homes found on the web will start going out again. Only do this after you have looked at why it paused."
        confirmLabel="Clear the pause" loading={busy}
        onConfirm={resume} onCancel={() => setAskResume(false)}
      />
      <ConfirmDialog
        open={!!askBlock}
        title="Add to the do-not-contact list?"
        message={askBlock ? `Cuna will never email ${askBlock.isAddress ? askBlock.value : 'anyone at ' + askBlock.value.replace(/^@/, '')} again. This is permanent.` : ''}
        confirmLabel="Never email again" loading={blocking}
        onConfirm={confirmBlock} onCancel={() => setAskBlock(null)}
      />
    </div>
  )
}
