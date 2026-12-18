import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabase'
import { CHAT_ENABLED } from '../lib/ai'
import { BROKERS, brokersMeta, brokersSub, demandSections } from '../lib/landingContent'
import { DEST, ROUTES, wrongAccount } from '../lib/nav'
import { PublicHeader } from '../components/shell'
import SiteFooter from '../components/landing/SiteFooter'

// /for-brokers: the pitch to brokers, agents and owners, with live counts
// of what people have saved searches for. The counts come from
// demand_buckets_public() (53-growth-landing.sql): the same buckets the
// signed-in Demand page shows, only groups of 3 or more, no identities,
// readable without an account. If the function is missing or empty the page
// says so in one calm line instead of showing an error. Plain sections on
// the page background: no icons, no numbered circles, no boxes.
// The words are in src/lib/landingContent.js (BROKERS); the same ones are
// written into static HTML by scripts/prerender-static.mjs.

export default function ForBrokers() {
  const { user, profile } = useAuth()
  const [sections, setSections] = useState(null)

  useEffect(() => {
    document.title = brokersMeta(CHAT_ENABLED).title
    let live = true
    supabase.rpc('demand_buckets_public').then(({ data, error }) => {
      if (error) console.error('demand_buckets_public failed:', error.code || error.message)
      if (live) setSections(demandSections(error ? null : data))
    })
    return () => { live = false }
  }, [])

  const poster = profile?.role === 'poster'
  // A signed-in renter cannot post from this account, and /register/pro
  // would only send them away: say so here instead of a sign-up button.
  const renter = Boolean(user) && profile?.role === 'renter'
  const filled = (sections || []).filter(s => s.rows.length > 0)
  const mainCta = poster
    ? <Link className="btn-primary" to={ROUTES.post}>{BROKERS.ctaPoster}</Link>
    : renter
      ? <p className="lp-lead">{wrongAccount('poster').text}</p>
      : <Link className="btn-primary" to={ROUTES.registerPro}>{BROKERS.cta}</Link>

  return (
    <div className="lp">
      <PublicHeader>
        {user ? (
          <Link className="btn-text" to={poster ? ROUTES.dashboard : ROUTES.browse}>{poster ? DEST.dashboard.label : DEST.browse.label}</Link>
        ) : (
          <>
            <Link className="btn-text" to={ROUTES.login}>Sign in</Link>
            {/* Outlined: the hero's button is the one solid action on this screen. */}
            <Link className="btn-secondary ck-top-cta" to={ROUTES.registerPro}>Post a listing</Link>
          </>
        )}
      </PublicHeader>

      <main>
        <section className="lp-top" aria-labelledby="fb-title">
          <h1 id="fb-title" className="lp-h1">{BROKERS.headline}</h1>
          <p className="lp-sub">{brokersSub(CHAT_ENABLED)}</p>
          <div className="lp-cta-row">
            {mainCta}
            <Link className="btn-secondary" to={ROUTES.help + '#posters'}>{BROKERS.ctaHelp}</Link>
          </div>
        </section>

        <section className="lp-section" aria-labelledby="fb-points">
          <h2 id="fb-points" className="lp-h2">{BROKERS.pointsTitle}</h2>
          <ul className="lp-cols">
            {BROKERS.points.map(p => (
              <li key={p.title}>
                <h3>{p.title}</h3>
                <p>{p.text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="lp-section" aria-labelledby="fb-steps">
          <h2 id="fb-steps" className="lp-h2">{BROKERS.stepsTitle}</h2>
          <ol className="lp-cols">
            {BROKERS.steps.map(s => (
              <li key={s.title}>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="lp-section" aria-labelledby="fb-demand">
          <h2 id="fb-demand" className="lp-h2">{BROKERS.demandTitle}</h2>
          <p className="lp-lead">{BROKERS.demandNote}</p>
          {sections === null ? (
            <div className="center lp-loading" role="status"><div className="spinner" aria-hidden="true" /><span className="sr-only">{BROKERS.demandLoading}</span></div>
          ) : filled.length === 0 ? (
            <p className="lp-empty-line" role="status">{BROKERS.demandEmpty}</p>
          ) : (
            <div className="lp-cols lp-demand">
              {filled.map(s => {
                const max = Math.max(1, ...s.rows.map(r => r.count))
                return (
                  <div key={s.title}>
                    <h3>{s.title}</h3>
                    {s.rows.slice(0, 8).map(r => (
                      <div key={r.label + r.sub} className="lp-bar">
                        <div className="lp-bar-label"><span>{r.label}{r.sub && <small> · {r.sub}</small>}</span><b>{r.count}</b></div>
                        <div className="lp-bar-track" aria-hidden="true"><i style={{ width: Math.max(6, Math.round((r.count / max) * 100)) + '%' }} /></div>
                      </div>
                    ))}
                  </div>
                )
              })}
            </div>
          )}
        </section>

        <section className="lp-section" aria-labelledby="fb-closing">
          <h2 id="fb-closing" className="lp-h2">{BROKERS.closingTitle}</h2>
          <p className="lp-lead">{BROKERS.closingText}</p>
          {mainCta}
        </section>
      </main>

      <SiteFooter />
    </div>
  )
}
