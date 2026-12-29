import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { CalendarDays, SearchX } from 'lucide-react'
import { getBrokeragePublic } from '../lib/brokerages'
import { BROKERAGE_PAGE, brokeragePageModel, brokerageView } from '../lib/brokeragePage'
import { useShell } from '../components/shell'
import { Card, EmptyState, Bone, ListingListSkeleton } from '../components/ui'
import PublicPage, { PageError, useNextStep } from '../components/public/PublicPage'
import HomesGrid from '../components/public/HomesGrid'
import { useSaves } from '../components/public/useSaves'
import BrokerageMark from '../components/BrokerageMark'

// /brokerage/:id: the public page of a State-verified brokerage: its name
// as New York State spells it, the "Verified brokerage" mark, the broker,
// the agents who chose to be shown, and their live homes. Works signed out.
//
// The database decides everything (src/lib/brokerages.js is the only file
// that asks). It answers nothing for a brokerage that is not verified right
// now, for a made-up link, and before its script is applied: all three read
// "This page is not available." What is drawn is worked out in
// src/lib/brokeragePage.js.
//
// No way to reach anyone is on this page. That goes through a home.

function Person({ person }) {
  return (
    <li>
      <Link className="pp-tile pp-person" to={person.to}>
        <span className="pp-avatar pp-person-photo">
          {person.avatarUrl ? <img src={person.avatarUrl} alt="" /> : <span aria-hidden="true">{person.initials}</span>}
        </span>
        <span className="pp-person-body">
          <span className="pp-tile-name">{person.name}</span>
          <span className="pp-tile-sub">{person.label}</span>
          {person.stateLine && <span className="pp-tile-sub">{person.stateLine}</span>}
        </span>
      </Link>
    </li>
  )
}

export default function BrokeragePage() {
  const { id } = useParams()
  const { chrome } = useShell()
  const next = useNextStep()
  const saves = useSaves()
  const [answer, setAnswer] = useState(undefined)   // undefined while asking, then { data, error, missing }
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    setAnswer(undefined)
    getBrokeragePublic(id)
      .then(res => { if (!cancelled) setAnswer(res) })
      .catch(err => { if (!cancelled) setAnswer({ data: null, error: err || new Error('failed'), missing: false }) })
    return () => { cancelled = true }
  }, [id, attempt])

  const view = brokerageView(answer)
  const page = useMemo(() => (view === 'ready' ? brokeragePageModel(answer.data) : null), [view, answer])

  // The tab's title, and for a page that is not there, a note to search
  // engines not to keep it. The note goes when the person moves on.
  // Until the brokerage is loaded (and when it is not there) the tab says
  // "Brokerage"; then its name.
  const title = page ? page.title : BROKERAGE_PAGE.tabTitle
  useEffect(() => {
    if (title) document.title = title
    if (view !== 'unavailable') return undefined
    const tag = document.createElement('meta')
    tag.setAttribute('name', 'robots')
    tag.setAttribute('content', 'noindex')
    document.head.appendChild(tag)
    return () => tag.remove()
  }, [view, title, id])

  if (view === 'loading') {
    return (
      <PublicPage title="Brokerage" heading="hidden" width="wide">
        <Card className="pp-card" aria-hidden="true">
          <Bone width="56%" height={30} /><Bone width="30%" /><Bone width="38%" />
        </Card>
        <ListingListSkeleton count={3} size="compact" layout="grid" />
      </PublicPage>
    )
  }

  if (view === 'failed') {
    return (
      <PublicPage title="Brokerage" heading="hidden">
        <PageError title={BROKERAGE_PAGE.failedTitle} onRetry={() => setAttempt(n => n + 1)} />
      </PublicPage>
    )
  }

  if (view === 'unavailable') {
    return (
      <PublicPage title="Brokerage" heading="hidden">
        <EmptyState icon={SearchX} tone="quiet" title={BROKERAGE_PAGE.notAvailable}>
          <Link className="btn-primary" to={next.browse.to}>{next.browse.label}</Link>
        </EmptyState>
      </PublicPage>
    )
  }

  const Name = chrome ? 'h2' : 'h1'
  const { homes } = page

  return (
    <PublicPage title={page.name} heading={false} width="wide">
      <Card className="pp-card">
        <Name className="pp-hero-name">{page.name}</Name>
        <div><BrokerageMark checkedOn={page.checkedOn} /></div>
        {page.since && <div className="pp-hero-line"><CalendarDays size={15} aria-hidden="true" /><span>{page.since}</span></div>}
      </Card>

      {page.broker && (
        <section className="pp-section" aria-labelledby="brokerage-broker">
          <h2 className="pp-h2" id="brokerage-broker">Broker</h2>
          <ul className="pp-tiles pp-people"><Person person={page.broker} /></ul>
        </section>
      )}

      {page.showAgents && (
        <section className="pp-section" aria-labelledby="brokerage-agents">
          <h2 className="pp-h2" id="brokerage-agents">{page.agentsHeading}</h2>
          <ul className="pp-tiles pp-people">
            {page.agents.map(a => <Person key={a.id} person={a} />)}
          </ul>
        </section>
      )}

      <section className="pp-section" aria-labelledby="brokerage-homes">
        <div className="pp-section-head">
          <h2 className="pp-h2" id="brokerage-homes">{homes.heading}</h2>
          {homes.newestLine && <span className="pp-count">{homes.newestLine}</span>}
        </div>
        {homes.empty
          ? <Card><p className="pp-muted">{homes.emptyText}</p></Card>
          : <HomesGrid listings={homes.rows} saves={saves} />}
      </section>
    </PublicPage>
  )
}
