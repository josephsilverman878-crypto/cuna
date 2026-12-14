import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { BadgeDollarSign, Receipt, Inbox, UserCheck, ImagePlus, Mail } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabase'
import { CHAT_ENABLED } from '../lib/ai'
import { BROKERS, brokersMeta, brokersSub, demandSections } from '../lib/landingContent'
import { DEST, ROUTES } from '../lib/nav'
import { PublicHeader } from '../components/shell'
import SiteFooter from '../components/landing/SiteFooter'

// /for-brokers: the pitch to brokers, agents and owners, with live counts
// of what people have saved searches for. The counts come from
// demand_buckets_public() (53-growth-landing.sql): the same buckets the
// signed-in Demand page shows, only groups of 3 or more, no identities,
// readable without an account. If the function is missing or empty the page
// says so in one calm line instead of showing an error.
// The words are in src/lib/landingContent.js (BROKERS); the same ones are
// written into static HTML by scripts/prerender-static.mjs.
const POINT_ICONS = [BadgeDollarSign, Receipt, Inbox]
const STEP_ICONS = [UserCheck, ImagePlus, Mail]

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
  const filled = (sections || []).filter(s => s.rows.length > 0)
  const mainCta = poster
    ? <Link className="btn-primary" to={ROUTES.post}>{BROKERS.ctaPoster}</Link>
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
            <Link className="btn-secondary ck-top-cta" to={ROUTES.registerPro}>Post free</Link>
          </>
        )}
      </PublicHeader>

      <main>
        <section className="lp-hero lp-hero-short" aria-labelledby="fb-title">
          <div className="lp-hero-text">
            <p className="lp-eyebrow">{BROKERS.eyebrow}</p>
            <h1 id="fb-title" className="lp-h1">{BROKERS.headline}</h1>
            <p className="lp-sub">{brokersSub(CHAT_ENABLED)}</p>
            <div className="lp-cta-row">
              {mainCta}
              <Link className="btn-secondary" to={ROUTES.help}>{BROKERS.ctaHelp}</Link>
            </div>
          </div>
        </section>

        <section className="lp-section" aria-labelledby="fb-points">
          <h2 id="fb-points" className="lp-h2">{BROKERS.pointsTitle}</h2>
          <ul className="lp-grid lp-grid3">
            {BROKERS.points.map((p, i) => {
              const Icon = POINT_ICONS[i]
              return (
                <li key={p.title} className="lp-tile">
                  <div className="lp-tile-top"><span className="lp-icon"><Icon size={20} aria-hidden="true" /></span></div>
                  <h3>{p.title}</h3>
                  <p>{p.text}</p>
                </li>
              )
            })}
          </ul>
        </section>

        <section className="lp-section lp-band" aria-labelledby="fb-steps">
          <div className="lp-section-in">
            <h2 id="fb-steps" className="lp-h2">{BROKERS.stepsTitle}</h2>
            <ol className="lp-grid lp-grid3">
              {BROKERS.steps.map((s, i) => {
                const Icon = STEP_ICONS[i]
                return (
                  <li key={s.title} className="lp-tile">
                    <div className="lp-tile-top"><span className="lp-num" aria-hidden="true">{i + 1}</span><span className="lp-icon"><Icon size={20} aria-hidden="true" /></span></div>
                    <h3>{s.title}</h3>
                    <p>{s.text}</p>
                  </li>
                )
              })}
            </ol>
          </div>
        </section>

        <section className="lp-section" aria-labelledby="fb-demand">
          <h2 id="fb-demand" className="lp-h2">{BROKERS.demandTitle}</h2>
          <p className="lp-lead">{BROKERS.demandNote}</p>
          {sections === null ? (
            <div className="center lp-loading" role="status"><div className="spinner" aria-hidden="true" /><span className="sr-only">{BROKERS.demandLoading}</span></div>
          ) : filled.length === 0 ? (
            <p className="lp-empty-line" role="status">{BROKERS.demandEmpty}</p>
          ) : (
            <div className="lp-grid lp-grid3 lp-demand">
              {filled.map(s => {
                const max = Math.max(1, ...s.rows.map(r => r.count))
                return (
                  <div key={s.title} className="lp-tile">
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
          <div className="lp-brokers">
            <div>
              <h2 id="fb-closing" className="lp-h2 lp-left">{BROKERS.closingTitle}</h2>
              <p>{BROKERS.closingText}</p>
            </div>
            {poster
              ? <Link className="btn-primary lp-link-btn" to={ROUTES.post}>{BROKERS.ctaPoster}</Link>
              : <Link className="btn-primary lp-link-btn" to={ROUTES.registerPro}>{BROKERS.cta}</Link>}
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  )
}
