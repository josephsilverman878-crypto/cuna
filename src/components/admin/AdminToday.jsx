import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2 } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { loadAdminToday, todayView, needsClick, activityRows, shown } from '../../lib/adminToday'
import { loadEmailBudget, emailBudgetView, leadEmailRows } from '../../lib/adminEmailBudget'
import { aiFeature, loadUsage } from '../../lib/ai'
import { VERIFY_ON } from '../../lib/verify'
import { Button, Card, TileGridSkeleton } from '../ui'
import { PanelError, Stat, StatTable, usd } from './shared'

// /admin → Today: the one screen the owner opens each morning.
// Counts and states only, from ONE database function, admin_today()
// (64-admin-today.sql), plus the email count and the lead email numbers
// from a second, admin_email_budget() (74-email-budget-and-tracking.sql). No name, no address and no message text can appear
// here: the function returns none.
//
// Until that script is run, the function is not in the database. The tab
// then says so in plain words, shows no numbers at all (not even zeros),
// and every other tab works as before.
//
//   tabIds      the tabs this build of /admin shows, so a "needs your
//               click" line only links to a tab that exists
//   onOpenTab   opens one of them
//   onMissing   told when the function is not in the database yet. /admin
//               uses it to open on the review queue, as it did before this
//               tab existed, until the script is run.

function when(iso) {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

const TAB_NAMES = { pending: VERIFY_ON ? 'Review' : 'Pending', reports: 'Reports', flags: 'Flags', messages: 'Messages', ai: 'AI' }

export default function AdminToday({ tabIds = [], onOpenTab, onMissing }) {
  const [result, setResult] = useState(null)      // null while loading, then { state, data }
  const [aiServer, setAiServer] = useState(null)  // the daily cap, from the server; null when not known
  // The email count (script 74). null until it answers, and whenever it is
  // not in the database yet: the two cards are then not drawn at all.
  const [emailBudget, setEmailBudget] = useState(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    setResult(null)
    ;(async () => {
      // The daily cap is a server setting, not in the database. Asked for
      // only when the AI admin tab exists; without it the page shows the
      // cost alone and says the cap is not known.
      const [out, usage, budget] = await Promise.all([
        loadAdminToday(supabase),
        aiFeature('admin') ? loadUsage(true).catch(() => null) : Promise.resolve(null),
        loadEmailBudget(supabase),
      ])
      if (cancelled) return
      setEmailBudget(budget.state === 'ok' ? emailBudgetView(budget.data) : null)
      if (out.state === 'error') console.error('Today numbers failed to load')
      if (out.state === 'missing') onMissing?.()
      setAiServer(usage?.admin || null)
      setResult(out)
    })()
    return () => { cancelled = true }
  }, [attempt])

  const view = useMemo(
    () => (result?.state === 'ok' ? todayView(result.data, { verifyOn: VERIFY_ON, aiServer }) : null),
    [result, aiServer],
  )

  if (result === null) return <div className="ad-panel"><TileGridSkeleton count={6} /></div>

  if (result.state === 'missing' || result.state === 'refused') {
    return (
      <div className="ad-panel">
        <Card padding="sm" className="ad-section" role="status">
          <h2 className="ad-section-title">The Today numbers are not available yet</h2>
          <p className="ad-note">
            {result.state === 'missing'
              ? <>This page needs one database script, <strong>64-admin-today.sql</strong>, and it has not been run yet. Once it is run in the Supabase SQL editor, reload this page.</>
              : 'The database did not let this account read them. Nothing is wrong with the rest of this page.'}
            {' '}No numbers are shown until then. Every other tab works as before.
          </p>
          {tabIds.includes('pending') && onOpenTab && (
            <div><Button variant="secondary" onClick={() => onOpenTab('pending')}>Open {TAB_NAMES.pending}</Button></div>
          )}
        </Card>
      </div>
    )
  }
  if (result.state !== 'ok' || !view) {
    return <div className="ad-panel"><PanelError what="the Today numbers" onRetry={() => setAttempt(n => n + 1)} /></div>
  }

  const todo = needsClick(view, tabIds)
  const rows = activityRows(view)
  const { ai, email, listings, phone } = view
  const live = listings?.statuses?.find(s => s.status === 'active')?.count ?? null

  return (
    <div className="ad-panel">
      <div className="ad-toolbar">
        <p className="ad-note">
          Counts only. No name, no address and no message text is shown here. Today is the New York day; the other columns are the last 7 and 30 days.
          {view.generatedAt ? ` Counted ${when(view.generatedAt)}.` : ''}
        </p>
        <Button variant="secondary" size="sm" onClick={() => setAttempt(n => n + 1)}>Refresh</Button>
      </div>

      <Card padding="sm" className={'ad-section' + (todo.length > 0 ? ' ad-alert' : '')}>
        <h2 className="ad-section-title">Needs your click</h2>
        {todo.length === 0 ? (
          <p className="ad-quiet ad-todo-clear"><CheckCircle2 size={16} aria-hidden="true" /> Nothing is waiting for you.</p>
        ) : (
          <ul className="ad-todo">
            {todo.map(item => (
              <li key={item.id} className="ad-todo-row">
                <span>{item.text}</span>
                {item.tab && onOpenTab && (
                  <Button variant="secondary" size="sm" onClick={() => onOpenTab(item.tab)}>
                    Open {TAB_NAMES[item.tab] || 'tab'}<span className="sr-only">: {item.text}</span>
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {view.waiting && view.waiting.count === null && (
          <p className="ad-quiet">How many agents are waiting for review is not available.</p>
        )}
      </Card>

      <Card padding="sm" className="ad-section">
        <h2 className="ad-section-title">Activity</h2>
        <StatTable caption="Sign-ups, listings and requests: today, the last 7 days and the last 30 days" rows={rows} rowKey={r => r.id} columns={[
          { label: 'What', cell: r => r.label },
          { label: 'Today', cell: r => shown(r.today) },
          { label: '7 days', cell: r => shown(r.d7) },
          { label: '30 days', cell: r => shown(r.d30) },
        ]} />
      </Card>

      <Card padding="sm" className="ad-section">
        <h2 className="ad-section-title">People</h2>
        <div className="ad-stats">
          <Stat big label="Renters, all time" value={shown(view.signups?.renters.all ?? null)} />
          <Stat big label="Agents and owners, all time" value={shown(view.signups?.posters.all ?? null)} />
          <Stat big label="Verified agents and owners" value={shown(view.waiting?.verified ?? null)} />
          <Stat big label="Not verified yet" value={shown(view.waiting?.notVerified ?? null)} />
          <Stat big label="Saved searches, all time" value={shown(view.savedSearches?.total ?? null)} />
        </div>
      </Card>

      <Card padding="sm" className="ad-section">
        <h2 className="ad-section-title">Listings</h2>
        {!listings ? <p className="ad-quiet">Not available.</p> : (
          <div className="ad-stats">
            <Stat big label="Live now" value={shown(live)} />
            {(listings.statuses || []).filter(s => s.status !== 'active').map(s => (
              <Stat key={s.status} label={s.label} value={shown(s.count)} />
            ))}
            <Stat label="All listings" value={shown(listings.total)} />
          </div>
        )}
      </Card>

      <Card padding="sm" className={'ad-section' + (ai.paused === true ? ' ad-alert' : '')}>
        <h2 className="ad-section-title">AI today</h2>
        {!ai.known ? <p className="ad-quiet">Not available.</p> : (
          <>
            <div className="ad-stats">
              <Stat big label="Of the daily cap" value={ai.percent === null ? 'Not available' : ai.percent + '%'} />
              <Stat big label="Estimated cost today" value={ai.cap === null ? usd(ai.cost) : `${usd(ai.cost)} of ${usd(ai.cap)}`} />
              <Stat big label="Requests today" value={shown(ai.requests)} />
              <Stat big label="State" value={ai.paused === null ? 'Not available' : ai.paused ? 'Paused' : 'Running'} />
            </div>
            <p className="ad-quiet">
              {ai.paused === null
                ? 'Whether it is running or paused was not available here.'
                : ai.paused
                  ? <strong className="ad-alert-text">Paused: the daily cap was reached. It starts again at midnight New York time.</strong>
                  : 'Running. It pauses for everyone when the daily cap is reached.'}
              {ai.cap === null ? ' The daily cap is a server setting and was not available here, so no percentage is shown.' : ''}
              {' '}Dollar amounts appear on this admin page only.
            </p>
          </>
        )}
        {phone && (
          <div className="ad-stats">
            <Stat label="Phone codes sent today" value={shown(phone.codes)} />
            <Stat label="Phone verification, estimated cost today" value={phone.cost === null ? 'Not available' : usd(phone.cost)} />
          </div>
        )}
      </Card>

      {emailBudget && (
        <Card padding="sm" className={'ad-section' + (emailBudget.alert ? ' ad-alert' : '')}>
          <h2 className="ad-section-title">Emails today</h2>
          <div className="ad-stats">
            <Stat label={`Emails today, of ${shown(emailBudget.limit)}`} value={shown(emailBudget.used)} />
            <Stat label="Held for tomorrow" value={shown(emailBudget.held)} />
          </div>
          <p className="ad-quiet">
            Emails today: {shown(emailBudget.used)} of {shown(emailBudget.limit)}. Held for tomorrow: {shown(emailBudget.held)}.
          </p>
          {emailBudget.alert && (
            <p className="ad-quiet">
              <strong className="ad-alert-text">
                More than {shown(emailBudget.alertAt)} emails went out today. Past the limit an email is held and goes out tomorrow morning, leads first. Nothing is lost.
              </strong>
            </p>
          )}
          <p className="ad-quiet">
            The day is a New York day. Sign-in emails are sent for Cuna by Supabase and are not counted here, so a few places are always left for them.
            {emailBudget.failedWeek > 0 ? ` ${shown(emailBudget.failedWeek)} emails could not be sent in the last 7 days.` : ''}
          </p>
        </Card>
      )}

      {emailBudget && (
        <Card padding="sm" className="ad-section">
          <h2 className="ad-section-title">Lead emails</h2>
          <StatTable caption="Lead emails: sent, delivered, opened, replied and clicked, for the last 7 and 30 days" rowKey={r => r.id} rows={leadEmailRows(emailBudget)} columns={[
            { label: 'What', cell: r => r.label },
            { label: '7 days', cell: r => shown(r.week) },
            { label: '30 days', cell: r => shown(r.month) },
          ]} />
          <p className="ad-quiet">
            Counts only. Opened is counted only while open tracking is switched on for the sending domain at the email provider, and mail apps can hide or fake an open. Replied counts an answer in a Cuna conversation; a tour request answered by plain email is not counted.
          </p>
        </Card>
      )}

      <Card padding="sm" className="ad-section">
        <h2 className="ad-section-title">Email</h2>
        {!email ? <p className="ad-quiet">Not available.</p> : (
          <StatTable caption="Emails sent and failed: today and the last 7 days" rowKey={r => r.id} rows={[
            ...(email.messages ? [
              { id: 'msg_sent', label: 'Message emails sent', today: email.messages.sentToday, week: email.messages.sentWeek },
              { id: 'msg_failed', label: 'Message emails that failed', today: email.messages.failedToday, week: email.messages.failedWeek },
            ] : []),
            ...(email.outside ? [
              { id: 'out_sent', label: 'Emails to web agents sent', today: email.outside.sentToday, week: email.outside.sentWeek },
              { id: 'out_failed', label: 'Emails to web agents that failed', today: email.outside.failedToday, week: email.outside.failedWeek },
            ] : []),
            ...(email.alerts ? [
              { id: 'alerts', label: 'Alerts sent in a daily summary', today: email.alerts.today, week: email.alerts.week },
            ] : []),
          ]} columns={[
            { label: 'What', cell: r => r.label },
            { label: 'Today', cell: r => shown(r.today) },
            { label: '7 days', cell: r => shown(r.week) },
          ]} />
        )}
        <p className="ad-quiet">
          A failure is recorded for message emails only. Tour request, question, alert and sign-up emails leave no record in the database, so a failed one is not counted here.
        </p>
      </Card>

      <p className="ad-quiet">
        When the daily job last ran is not recorded anywhere yet, so it is not shown.
        {view.licenseRecheckAt ? ` Its license re-check step last finished ${when(view.licenseRecheckAt)}.` : ''}
      </p>
    </div>
  )
}
