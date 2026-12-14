import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { adminOutsideResume, adminOutsideStats, adminOutsideStop } from '../lib/outside'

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
function dayLabel(iso) {
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}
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
    <div role="alert" className="card" style={{ borderLeft: '4px solid var(--terracotta)', marginBottom: '16px' }}>
      <strong style={{ fontSize: '14px' }}>Messages to web agents are paused.</strong>
      <span style={{ fontSize: '13px', color: 'var(--charcoal-soft)' }}> Open the Outside agents tab to see why and to clear the pause.</span>
    </div>
  )
}

export default function AdminOutside() {
  const [stats, setStats] = useState(undefined)
  const [busy, setBusy] = useState(false)
  const [block, setBlock] = useState('')
  const [blocking, setBlocking] = useState(false)

  const load = useCallback(async () => {
    const { data, error } = await adminOutsideStats()
    if (error) { console.error('Outside messaging stats failed:', error); setStats(null); return }
    setStats(data || null)
  }, [])
  useEffect(() => { load() }, [load])

  async function resume() {
    if (busy) return
    if (!window.confirm('Clear the pause? Emails to agents of homes found on the web will start going out again. Only do this after you have looked at why it paused.')) return
    setBusy(true)
    const { error } = await adminOutsideResume('Cleared in /admin')
    setBusy(false)
    if (error) { console.error('Clear pause failed:', error); toast.error('Could not clear the pause'); return }
    toast.success('Pause cleared')
    load()
  }

  async function addBlock(e) {
    e.preventDefault()
    const value = block.trim().toLowerCase()
    if (!value || blocking) return
    const isAddress = value.includes('@') && !value.startsWith('@')
    if (!window.confirm(`Never email ${isAddress ? value : 'anyone at ' + value.replace(/^@/, '')} again? This is permanent.`)) return
    setBlocking(true)
    const out = await adminOutsideStop(isAddress ? { email: value } : { domain: value.replace(/^@/, '') })
    setBlocking(false)
    if (!out.ok) { toast.error(out.error || 'Could not add it'); return }
    toast.success('Added to the do-not-contact list')
    setBlock('')
    load()
  }

  if (stats === undefined) return <div className="center" style={{ padding: '40px' }}><div className="spinner" /></div>
  if (stats === null) return <p style={{ fontSize: '13px', color: 'var(--warm-gray)' }}>Could not load the numbers for messages to web agents.</p>

  const sends = stats.sends || {}
  const firsts = stats.first_contacts || {}
  const win = stats.window || {}
  const pausedWin = stats.paused_window || {}
  const optOuts = Object.entries(stats.opt_outs || {}).sort((a, b) => b[1] - a[1])
  const agents = Object.entries(stats.agents || {}).sort((a, b) => b[1] - a[1])
  const days = Array.isArray(stats.by_day) ? stats.by_day : []
  const conversations = Number(stats.conversations) || 0
  const replied = Number(stats.replied) || 0

  const th = { textAlign: 'left', fontSize: '11px', fontWeight: 600, color: 'var(--warm-gray)', padding: '6px 8px 6px 0', textTransform: 'uppercase', letterSpacing: '0.4px' }
  const td = { fontSize: '13px', color: 'var(--charcoal)', padding: '7px 8px 7px 0', borderTop: '1px solid var(--sand-dark)' }
  const numCell = { ...td, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }
  const numHead = { ...th, textAlign: 'right' }
  const h3 = { fontFamily: 'var(--font-display)', fontSize: '18px', margin: '0 0 8px' }
  const big = { fontSize: '22px', fontWeight: 600 }
  const small = { fontSize: '12px', color: 'var(--warm-gray)' }
  const Stat = ({ value, label }) => <div><div style={big}>{value}</div><div style={small}>{label}</div></div>

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <p style={{ fontSize: '12px', color: 'var(--warm-gray)', lineHeight: 1.5, margin: 0 }}>
        Emails Cuna passes on to agents of homes found on the web. Counts only. No agent name, no address and no message text is shown here.
      </p>

      {stats.paused ? (
        <div role="alert" className="card" style={{ borderLeft: '4px solid var(--terracotta)' }}>
          <strong style={{ fontSize: '14px' }}>Paused.</strong>
          <span style={{ fontSize: '13px', color: 'var(--charcoal-soft)' }}>
            {' '}Cuna stopped these emails by itself{stats.paused_at ? ' on ' + when(stats.paused_at) : ''} because {REASONS[stats.paused_reason] || 'a limit was passed'}:
            {' '}{Number(pausedWin.bounces) || 0} bounced and {Number(pausedWin.complaints) || 0} marked as spam, out of the last {Number(pausedWin.sends) || 0} sent.
            {' '}No first message and no follow-up goes out while it is paused. Replies from agents still arrive.
          </span>
          <div style={{ marginTop: '12px' }}>
            <button type="button" className="btn-primary" onClick={resume} disabled={busy}>{busy ? 'Clearing…' : 'Clear the pause'}</button>
          </div>
        </div>
      ) : (
        <div className="card">
          <strong style={{ fontSize: '14px' }}>Running.</strong>
          <span style={{ fontSize: '13px', color: 'var(--charcoal-soft)' }}>
            {' '}It pauses by itself above 4% bounces or 0.08% spam complaints over the last 100 emails sent (once 20 have gone out), or at 3 complaints.
            {stats.resumed_at ? ' The pause was last cleared on ' + when(stats.resumed_at) + '.' : ''}
          </span>
        </div>
      )}

      <div className="card">
        <h3 style={h3}>Sends</h3>
        <div style={{ display: 'flex', gap: '24px', flexWrap: 'wrap' }}>
          <Stat value={Number(sends.today) || 0} label="emails today" />
          <Stat value={Number(sends.d7) || 0} label="last 7 days" />
          <Stat value={Number(sends.d30) || 0} label="last 30 days" />
          <Stat value={Number(sends.all) || 0} label="all time" />
          <Stat value={Number(firsts.today) || 0} label="first messages today" />
        </div>
      </div>

      <div className="card">
        <h3 style={h3}>Replies</h3>
        <div style={{ display: 'flex', gap: '24px', flexWrap: 'wrap' }}>
          <Stat value={conversations} label="conversations started" />
          <Stat value={replied} label="got a reply" />
          <Stat value={pct(replied, conversations)} label="reply rate" />
        </div>
      </div>

      <div className="card">
        <h3 style={h3}>Bounces and spam complaints</h3>
        <div style={{ display: 'flex', gap: '24px', flexWrap: 'wrap' }}>
          <Stat value={Number(stats.bounces) || 0} label="bounces, all time" />
          <Stat value={Number(stats.complaints) || 0} label="spam complaints, all time" />
          <Stat value={Number(win.sends) || 0} label="emails in the current window" />
          <Stat value={pct(win.bounces, win.sends)} label={`bounce rate (${Number(win.bounces) || 0})`} />
          <Stat value={pct(win.complaints, win.sends)} label={`complaint rate (${Number(win.complaints) || 0})`} />
        </div>
        <p style={{ ...small, margin: '10px 0 0' }}>The window is the newest 100 emails sent to web agents since the pause was last cleared.</p>
      </div>

      <div className="card" style={{ overflowX: 'auto' }}>
        <h3 style={h3}>By day</h3>
        {days.length === 0 ? <p style={{ fontSize: '13px', color: 'var(--warm-gray)', margin: 0 }}>Nothing sent in the last 14 days.</p> : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr><th style={th}>Day</th><th style={numHead}>Sent</th><th style={numHead}>Bounced</th><th style={numHead}>Spam</th></tr></thead>
            <tbody>
              {days.map(d => (
                <tr key={d.day}><td style={td}>{dayLabel(d.day)}</td><td style={numCell}>{d.sends}</td><td style={numCell}>{d.bounces}</td><td style={numCell}>{d.complaints}</td></tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="card">
        <h3 style={h3}>Opt-outs (the do-not-contact list)</h3>
        {optOuts.length === 0 ? <p style={{ fontSize: '13px', color: 'var(--warm-gray)', margin: 0 }}>Nobody is on the list.</p> : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <tbody>{optOuts.map(([reason, n]) => <tr key={reason}><td style={td}>{OPT_OUT_LABELS[reason] || reason}</td><td style={numCell}>{n}</td></tr>)}</tbody>
          </table>
        )}
        <form onSubmit={addBlock} style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '14px' }}>
          <label htmlFor="ao-block" className="label" style={{ flexBasis: '100%' }}>Never email an address or a whole domain again</label>
          <input id="ao-block" type="text" value={block} onChange={e => setBlock(e.target.value)} placeholder="name@firm.com or firm.com" maxLength={254}
            autoCapitalize="none" autoCorrect="off" spellCheck={false} style={{ flex: '1 1 200px' }} />
          <button type="submit" className="btn-secondary" disabled={blocking || !block.trim()}>{blocking ? 'Adding…' : 'Add to the list'}</button>
        </form>
        <p style={{ ...small, margin: '8px 0 0' }}>The list is permanent and is kept in a coded form, so it cannot be read back here.</p>
      </div>

      <div className="card">
        <h3 style={h3}>Agent contacts by status</h3>
        {agents.length === 0 ? <p style={{ fontSize: '13px', color: 'var(--warm-gray)', margin: 0 }}>None yet.</p> : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <tbody>{agents.map(([status, n]) => <tr key={status}><td style={td}>{AGENT_LABELS[status] || status}</td><td style={numCell}>{n}</td></tr>)}</tbody>
          </table>
        )}
        {Number(stats.dry_runs) > 0 && <p style={{ ...small, margin: '8px 0 0' }}>{stats.dry_runs} test email{Number(stats.dry_runs) === 1 ? '' : 's'} went to a test inbox instead of an agent. They are not counted above.</p>}
      </div>
    </div>
  )
}
