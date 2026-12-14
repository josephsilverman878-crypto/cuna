import { useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { adminAiCosts, adminAiDays, loadUsage, aiHealth, aiRequest, aiFeature } from '../lib/ai'
import AiLabel from './AiLabel'
import AdminWriteups from './AdminWriteups'
import { Button, Card, Segmented, EmptyState, TileGridSkeleton } from './ui'
import { PanelError } from './AdminReports'
import { usd, dayLabel, Stat, StatTable } from './AdminPhone'
import { MessageCircle } from 'lucide-react'

// /admin → AI: how much Cuna's assistant is used and what it costs.
// Reads aggregates only (admin_ai_costs and admin_ai_days,
// 50-ai-allowance.sql): estimated cost per day and per feature, the
// web-search part of it, cache hit rate, fair-housing regenerations, how
// many people reached 100% of their daily allowance, and whether the
// global daily cap has paused the assistant. The usage table holds no
// message content, so none can appear here. Dollar amounts are shown on
// this admin page only; everyone else sees a percentage.

const FEATURE_LABELS = {
  selftest: 'Test question',
  guide_parse: 'Guide: reading the request',
  guide: 'Neighborhood guide',
  writeup: 'Neighborhood write-ups',
  draft: 'Listing description drafts',
  search_parse: 'Plain-English search',
  listing_qa: 'Ask about a listing',
  recommend: 'Listing recommendations',
  listing_web: 'Ask about a listing: web search',
  fill_notes: 'Poster: fill from notes',
  checkup: 'Poster: checkup wording fix',
  posting_help: 'Poster: posting help',
  chat: 'Ask Cuna (chat)',
}

function sum(rows, key) {
  return rows.reduce((t, r) => t + (Number(r[key]) || 0), 0)
}

function groupBy(rows, key) {
  const map = new Map()
  for (const r of rows) {
    const k = r[key]
    if (!map.has(k)) map.set(k, [])
    map.get(k).push(r)
  }
  return [...map.entries()].map(([k, list]) => ({
    key: k,
    requests: sum(list, 'requests'), model_calls: sum(list, 'model_calls'), cache_hits: sum(list, 'cache_hits'),
    limited: sum(list, 'limited'), errors: sum(list, 'errors'), fh_regenerations: sum(list, 'fh_regenerations'),
    fh_fallbacks: sum(list, 'fh_fallbacks'), cost_usd: sum(list, 'cost_usd'),
    web_searches: sum(list, 'web_searches'), search_cost_usd: sum(list, 'search_cost_usd'),
  }))
}

export default function AdminAi() {
  const [days, setDays] = useState(14)
  const [rows, setRows] = useState(null)
  const [dayRows, setDayRows] = useState([])
  const [status, setStatus] = useState(null)   // { allowance, spent_today, paused, store }
  const [missing, setMissing] = useState(false)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [health, setHealth] = useState(null)
  const [checking, setChecking] = useState(false)
  const [testing, setTesting] = useState(false)
  const [test, setTest] = useState(null)

  useEffect(() => {
    let cancelled = false
    setRows(null)
    setFailed(false)
    ;(async () => {
      // Today's allowances and total come from the server (they are env
      // settings); the database then counts who reached 100% of theirs.
      const u = await loadUsage(true)
      const admin = u?.admin || null
      const [costs, perDay] = await Promise.all([
        adminAiCosts(days),
        adminAiDays(days, admin?.allowance?.user ?? null, admin?.allowance?.visitor ?? null),
      ])
      if (cancelled) return
      setStatus(admin)
      const error = costs.error || perDay.error
      if (error) {
        // PGRST202 / 42883: the functions are not in the database yet.
        const notApplied = error.code === 'PGRST202' || error.code === '42883'
        setMissing(notApplied)
        if (!notApplied) { console.error('AI usage failed:', error); setFailed(true) }
      } else {
        setMissing(false)
      }
      setRows(costs.data || [])
      setDayRows(perDay.data || [])
    })()
    return () => { cancelled = true }
  }, [days, attempt])

  const totals = useMemo(() => {
    const r = rows || []
    const requests = sum(r, 'requests')
    const hits = sum(r, 'cache_hits')
    return {
      requests, hits, cost: sum(r, 'cost_usd'), searchCost: sum(r, 'search_cost_usd'), searches: sum(r, 'web_searches'),
      limited: sum(r, 'limited'), errors: sum(r, 'errors'),
      regen: sum(r, 'fh_regenerations'), fallbacks: sum(r, 'fh_fallbacks'),
      hitRate: requests > 0 ? Math.round((hits / requests) * 100) : null,
      usersAtLimit: sum(dayRows, 'users_at_limit'), visitorsAtLimit: sum(dayRows, 'visitors_at_limit'),
      pausedDays: dayRows.filter(d => d.paused).length,
    }
  }, [rows, dayRows])
  // Ask Cuna on its own: one row per day. A message is one request.
  const chatDays = useMemo(() => {
    const at100 = new Map((dayRows || []).map(d => [d.day, (Number(d.users_at_limit) || 0) + (Number(d.visitors_at_limit) || 0)]))
    return (rows || []).filter(r => r.feature === 'chat').sort((a, b) => String(b.day).localeCompare(String(a.day))).map(r => ({ ...r, at100: at100.get(r.day) || 0 }))
  }, [rows, dayRows])
  const byFeature = useMemo(() => groupBy(rows || [], 'feature').sort((a, b) => b.cost_usd - a.cost_usd || b.requests - a.requests), [rows])

  async function runHealth() {
    setChecking(true)
    setTest(null)
    const h = await aiHealth()
    setChecking(false)
    setHealth(h)
  }

  async function runTest() {
    setTesting(true)
    const r = await aiRequest('selftest')
    setTesting(false)
    setTest(r)
    if (r.ok) toast.success('Cuna answered')
  }

  const line = (label, value, good) => (
    <div key={label} className="ad-line">
      <dt>{label}</dt>
      <dd className={good === false ? 'is-bad' : undefined}>{value}</dd>
    </div>
  )
  const at100 = (d) => (Number(d.users_at_limit) || 0) + (Number(d.visitors_at_limit) || 0)

  return (
    <div className="ad-panel">
      <div className="ad-toolbar">
        <Segmented label="How many days to show" value={days} onChange={setDays}
          options={[7, 14, 30].map(d => ({ value: d, label: `${d} days` }))} />
      </div>
      <p className="ad-note">
        Counts, tokens and a cost estimate only. This usage record never holds what people type or what Cuna answers. A signed-in person's saved Ask Cuna chats belong to them and are not shown on any admin page. Days are New York days. The cost is an estimate from the published token and web-search prices; the provider's invoice is the real figure. Dollar amounts appear on this page only: everyone else sees a percentage of their daily allowance.
      </p>

      {rows === null ? (
        <TileGridSkeleton count={6} />
      ) : missing ? (
        <Card padding="sm">
          <p className="ad-note">
            The usage-allowance functions are not in the database yet. Run <strong>50-ai-allowance.sql</strong> in the Supabase SQL editor, then reload this page.
          </p>
        </Card>
      ) : failed ? (
        <PanelError what="the AI usage numbers" onRetry={() => setAttempt(n => n + 1)} />
      ) : (
        <>
          {status && (
            <Card padding="sm" className={'ad-section' + (status.paused ? ' ad-alert' : '')} role="status">
              <Stat big label="Today (New York day)" value={`${usd(status.spent_today)} of the ${usd(status.allowance.global)} daily cap`} />
              <p className="ad-quiet">
                {status.paused
                  ? <strong className="ad-alert-text">Paused: the daily cap was reached. Cuna's AI is off for everyone until midnight New York time.</strong>
                  : `Running. Each signed-in user may use ${usd(status.allowance.user)} a day, each logged-out visitor ${usd(status.allowance.visitor)}.`}
                {status.store !== 'service' ? ' This deployment counts in memory only (no service key), so the tables below stay empty.' : ''}
              </p>
            </Card>
          )}
          <div className="ad-stats">
            {[
              ['Estimated cost', usd(totals.cost)],
              ['Of which web search', `${usd(totals.searchCost)} (${totals.searches} ${totals.searches === 1 ? 'search' : 'searches'})`],
              ['Cache hit rate', totals.hitRate === null ? 'No requests yet' : totals.hitRate + '%'],
              ['Reached 100% of their day', `${totals.usersAtLimit} signed in · ${totals.visitorsAtLimit} visitors`],
              ['Requests', totals.requests.toLocaleString('en-US')],
              ['Fair-housing regenerations', `${totals.regen}${totals.fallbacks ? ` (${totals.fallbacks} fell back)` : ''}`],
            ].map(([label, value]) => (
              <Card key={label} padding="sm"><Stat label={label} value={value} /></Card>
            ))}
          </div>
          {(totals.limited > 0 || totals.errors > 0 || totals.pausedDays > 0) && (
            <p className="ad-quiet">
              {totals.limited} turned away at an allowance or the cap · {totals.errors} failed{totals.pausedDays > 0 ? ` · the daily cap was reached on ${totals.pausedDays} ${totals.pausedDays === 1 ? 'day' : 'days'}` : ''}
            </p>
          )}

          {rows.length === 0 ? (
            <EmptyState icon={MessageCircle} tone="quiet" title={`No AI requests in the last ${days} days`}
              text="Numbers show here once someone uses Ask Cuna. You can run the health check below to make sure it is ready.">
              {days < 30 && <Button variant="secondary" onClick={() => setDays(30)}>Look back 30 days</Button>}
            </EmptyState>
          ) : (
            <>
              <Card padding="sm" className="ad-section">
                <h2 className="ad-section-title">Cost by feature</h2>
                <p className="ad-note">
                  Asked = requests. Cached = answered from a stored answer: no model call, no cost, and the person's usage bar does not move. Redone = rewritten after the fair-housing check. Search = the web-search part of the cost. Cost is an estimate and includes the search part.
                </p>
                <StatTable caption="Cost by feature" rows={byFeature} rowKey={f => f.key} columns={[
                  { label: 'Feature', cell: f => FEATURE_LABELS[f.key] || f.key },
                  { label: 'Asked', cell: f => f.requests },
                  { label: 'Cached', cell: f => f.cache_hits },
                  { label: 'Redone', title: 'Fair-housing regenerations', cell: f => f.fh_regenerations },
                  { label: 'Search', cell: f => f.search_cost_usd > 0 ? usd(f.search_cost_usd) : 'None' },
                  { label: 'Cost', cell: f => usd(f.cost_usd) },
                ]} />
              </Card>
              <Card padding="sm" className="ad-section">
                <h2 className="ad-section-title">Ask Cuna (chat) by day</h2>
                <p className="ad-note">
                  Messages = chat messages answered. Searches = web searches the chat ran. At 100% = people whose day reached their whole AI allowance (all features together). Only counts and costs are kept: this page never shows what anyone typed or what Cuna answered.
                </p>
                {chatDays.length === 0 ? (
                  <p className="ad-quiet">No chat messages in the last {days} days.</p>
                ) : (
                  <StatTable caption="Ask Cuna chat by day" rows={chatDays} rowKey={d => d.day} columns={[
                    { label: 'Day', cell: d => dayLabel(d.day) },
                    { label: 'Messages', cell: d => d.requests },
                    { label: 'Searches', cell: d => d.web_searches || 0 },
                    { label: 'At 100%', cell: d => d.at100 },
                    { label: 'Per message', cell: d => d.requests > 0 ? usd(d.cost_usd / d.requests) : 'None' },
                    { label: 'Cost', cell: d => usd(d.cost_usd) },
                  ]} />
                )}
              </Card>
              <Card padding="sm" className="ad-section">
                <h2 className="ad-section-title">Cost by day</h2>
                <p className="ad-note">
                  At 100% = people whose day reached their whole allowance (signed in + visitors).
                </p>
                <StatTable caption="Cost by day" rows={dayRows} rowKey={d => d.day} columns={[
                  { label: 'Day', cell: d => dayLabel(d.day) + (d.paused ? ' (cap reached)' : '') },
                  { label: 'Asked', cell: d => d.requests },
                  { label: 'Cached', cell: d => d.cache_hits },
                  { label: 'At 100%', cell: at100 },
                  { label: 'Search', cell: d => Number(d.search_cost_usd) > 0 ? usd(d.search_cost_usd) : 'None' },
                  { label: 'Cost', cell: d => usd(d.cost_usd) },
                ]} />
              </Card>
            </>
          )}
        </>
      )}

      <Card padding="sm" className="ad-section">
        <h2 className="ad-section-title">Health check</h2>
        <p className="ad-note">
          Confirms the model key works and the tables are reachable. The key is never shown. The check itself costs nothing; the test question costs a fraction of a cent of your own daily allowance.
        </p>
        <div className="ad-buttons">
          <Button variant="secondary" loading={checking} onClick={runHealth}>
            {checking ? 'Checking' : 'Run health check'}
          </Button>
          {health?.ok && health.ai_enabled && (
            <Button variant="text" loading={testing} onClick={runTest}>
              {testing ? 'Asking' : 'Ask a test question'}
            </Button>
          )}
        </div>
        {health && (
          <div role="status">
          <dl className="ad-lines">
            {line('AI switched on (server)', health.ai_enabled ? 'Yes' : 'No', health.ai_enabled)}
            {'key' in health ? (
              <>
                {line('Model key', health.key === 'present' ? 'Works' : health.key === 'rejected' ? 'Rejected by the provider' : 'Missing', health.key === 'present')}
                {Object.entries(health.models || {}).map(([tier, v]) => line(tier === 'fast' ? 'Fast model' : 'Smart model', v === 'ok' ? 'Reachable' : v, v === 'ok'))}
                {line('Allowance, cache and usage log', health.store === 'service' ? (health.store_tables === 'ok' ? 'Working' : health.store_tables) : health.store === 'memory' ? 'In memory only (no service key on this deployment)' : 'Missing service key', health.store === 'service' && health.store_tables === 'ok')}
                {health.allowance && line('Daily allowance', `${usd(health.allowance.user)} signed in · ${usd(health.allowance.visitor)} visitor · ${usd(health.allowance.global)} cap for everyone`)}
                {line('Web search', health.web_search ? 'On' : 'Off')}
                {line('Actions after a Confirm tap', health.actions ? 'On' : 'Off')}
                {line('Deployment', health.environment)}
              </>
            ) : (
              line('Details', health.error === 'unreachable' ? 'The check could not be reached. Try again in a moment.' : 'Sign in as an admin to see them', false)
            )}
          </dl>
          </div>
        )}
        {test && (
          <div className="ad-result" role="status">
            {test.ok ? (
              <>
                <div><strong>Answer:</strong> {test.output?.count} stations; first is {test.output?.first || 'none'}.</div>
                <div className="ad-quiet">{test.output?.note}</div>
                {test.fallback && <div className="is-bad">The neutral fallback was used.</div>}
              </>
            ) : (
              <div className="is-bad">{test.message || 'The test question failed. Try again in a moment.'}</div>
            )}
          </div>
        )}
      </Card>
      {aiFeature('writeup') && <AdminWriteups />}
      <AiLabel />
    </div>
  )
}
