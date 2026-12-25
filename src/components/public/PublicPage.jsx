import { Link, useLocation } from 'react-router-dom'
import { CloudOff } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { PageHeader, PublicHeader, useShell } from '../shell'
import { ROUTES } from '../../lib/nav'
import { FOOTER_LINKS, FOOTER_MORE_LINKS, FOOTER_CONTACT, CONTACT_EMAIL } from '../../lib/landingContent'
import { Button, EmptyState, Bone } from '../ui'
import '../../styles/pages/public.css'

// The frame of every public content page (agent, building, neighborhood,
// neighborhoods, market, help, terms, privacy).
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
//
// A subtitle is a full sentence on most of these pages, and the PageHeader
// cuts its subtitle to one line. So with heading (the default) the subtitle
// is written out at the top of the page in both views; only a page with its
// own header card (heading={false}) hands a short one to the PageHeader.
//
// headerRight replaces the signed-out header's Sign in / Sign up links, for
// a signed-in person on a quiet page (no shell) such as WrongAccount.
//
// The foot is the public footer, the same links in the same order as the
// front page's (landingContent.js): Help, Terms, Privacy, Contact, For
// agents and owners, Market, Neighborhoods, less the page being shown.

export default function PublicPage({
  title, subtitle, fallback, back = true, right, width = 'page', heading = true, foot = true,
  className = '', mainClassName = '', headerRight, children,
}) {
  const { chrome } = useShell()
  const { loading } = useAuth()
  const { pathname } = useLocation()
  const ownSub = heading === true && Boolean(subtitle)
  return (
    <div className={('pp ' + className).trim()}>
      {chrome
        ? <PageHeader title={title} subtitle={ownSub ? undefined : subtitle} fallback={fallback} back={back} right={right} />
        : loading ? <div className="pp-top-wait" aria-hidden="true" /> : <PublicHeader next={pathname}>{headerRight}</PublicHeader>}
      <main className={['pp-main', `pp-w-${width}`, mainClassName].filter(Boolean).join(' ')}>
        {!chrome && heading === 'hidden' && title && <h1 className="sr-only">{title}</h1>}
        {!chrome && heading === true && title && (
          <div className="pp-head">
            <h1 className="pp-title">{title}</h1>
            {subtitle && <p className="pp-sub">{subtitle}</p>}
          </div>
        )}
        {chrome && ownSub && <p className="pp-sub">{subtitle}</p>}
        {children}
      </main>
      {foot && (
        <nav className="pp-foot" aria-label="More on Cuna">
          {FOOTER_LINKS.filter(([to]) => to !== pathname).map(([to, label]) => <Link key={to} to={to}>{label}</Link>)}
          <a href={'mailto:' + CONTACT_EMAIL}>{FOOTER_CONTACT}</a>
          {FOOTER_MORE_LINKS.filter(([to]) => to !== pathname).map(([to, label]) => <Link key={to} to={to}>{label}</Link>)}
        </nav>
      )}
    </div>
  )
}

// Where an empty or not-found state sends the person next. Browse (/feed)
// is open to everyone (a visitor looks around without an account, a poster
// can look but not save), so it is the same next step for all of them.
//   const next = useNextStep()
//   <Link className="btn-secondary" to={next.browse.to}>{next.browse.label}</Link>
// home: "/" sends a signed-in person to their own first page.
export function useNextStep() {
  const { user, profile } = useAuth()
  const renter = Boolean(user) && profile?.role === 'renter'
  return {
    renter,
    signedOut: !user,
    browse: { to: ROUTES.browse, label: 'Browse homes' },
    home: { to: '/', label: user ? 'Go home' : 'Go to the front page' },
  }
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
