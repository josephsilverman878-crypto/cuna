import { Link, useLocation } from 'react-router-dom'
import { CloudOff } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { PageHeader, PublicHeader, useShell } from '../shell'
import { ROUTES } from '../../lib/nav'
import { Button, EmptyState, Bone } from '../ui'
import '../../styles/pages/public.css'

// The frame of every public content page (agent, building, neighborhood,
// neighborhoods, market, help, terms, privacy, the New to NY quiz).
//
// These pages are seen two ways:
//   signed in   inside the app shell: a PageHeader (back arrow and title),
//               and no second logo header;
//   signed out  the one PublicHeader (logo, Sign in, Get started), then the
//               title as the page's own big heading.
// Either way there is exactly one <h1>. A page with its own header card
// (an agent, a building) passes heading={false} and draws the name itself:
// use useShell().chrome to pick <h2> inside the shell and <h1> outside it.
// heading="hidden" keeps the <h1> for screen readers only, for a state with
// no header card (loading, not found, an error).
//
// width: 'prose' (one readable column), 'page' (cards, the default) or
// 'wide' (grids). Styles: the pp- classes in src/styles/pages/public.css.
const FOOT = [
  { label: 'Neighborhoods', to: ROUTES.neighborhoods },
  { label: 'Market', to: ROUTES.market },
  { label: 'Help', to: ROUTES.help },
  { label: 'Terms', to: ROUTES.terms },
  { label: 'Privacy', to: ROUTES.privacy },
]

export default function PublicPage({
  title, subtitle, fallback, back = true, right, width = 'page', heading = true, foot = true,
  className = '', mainClassName = '', children,
}) {
  const { chrome } = useShell()
  const { loading } = useAuth()
  const { pathname } = useLocation()
  return (
    <div className={('pp ' + className).trim()}>
      {chrome
        ? <PageHeader title={title} subtitle={subtitle} fallback={fallback} back={back} right={right} />
        : loading ? <div className="pp-top-wait" aria-hidden="true" /> : <PublicHeader next={pathname} />}
      <main className={['pp-main', `pp-w-${width}`, mainClassName].filter(Boolean).join(' ')}>
        {!chrome && heading === 'hidden' && title && <h1 className="sr-only">{title}</h1>}
        {!chrome && heading === true && title && (
          <div className="pp-head">
            <h1 className="pp-title">{title}</h1>
            {subtitle && <p className="pp-sub">{subtitle}</p>}
          </div>
        )}
        {children}
      </main>
      {foot && (
        <nav className="pp-foot" aria-label="More on Cuna">
          {FOOT.filter(f => f.to !== pathname).map(f => <Link key={f.to} to={f.to}>{f.label}</Link>)}
        </nav>
      )}
    </div>
  )
}

// Something did not load: plain words and a way to try again.
export function PageError({ title = 'This did not load', text = 'Check your connection and try again.', onRetry, children }) {
  return (
    <EmptyState icon={CloudOff} tone="alert" title={title} text={text}>
      {onRetry && <Button variant="secondary" onClick={onRetry}>Try again</Button>}
      {children}
    </EmptyState>
  )
}

// The same, small, inside a card that is one part of a page.
export function InlineError({ text = 'This did not load.', onRetry }) {
  return (
    <p className="pp-error" role="alert">
      <span>{text}</span>
      {onRetry && <Button variant="secondary" size="sm" onClick={onRetry}>Try again</Button>}
    </p>
  )
}

// A few grey lines while one part of a page loads.
export function LinesSkeleton({ lines = 3 }) {
  const widths = ['72%', '88%', '54%', '80%', '64%']
  return (
    <div className="pp-lines" role="status" aria-label="Loading">
      {Array.from({ length: lines }, (_, i) => <Bone key={i} width={widths[i % widths.length]} />)}
    </div>
  )
}
