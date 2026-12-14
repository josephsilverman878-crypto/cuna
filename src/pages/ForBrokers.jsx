import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { BadgeDollarSign, Inbox, ShieldCheck } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabase'
import { BROKERS, demandSections } from '../lib/landingContent'
import { SiteFooter } from './Landing'
import { DEST } from '../lib/nav'

// /for-brokers: the pitch to brokers, agents and owners, with live counts
// of what people have saved searches for. The counts come from
// demand_buckets_public() (53-growth-landing.sql): the same buckets the
// signed-in Demand page shows, only groups of 3 or more, no identities,
// readable without an account. If the function is missing or empty the page
// says so in one calm line instead of showing an error.
const ICONS = [BadgeDollarSign, Inbox, ShieldCheck]

export default function ForBrokers() {
  const navigate = useNavigate()
  const { user, profile } = useAuth()
  const [sections, setSections] = useState(null)

  useEffect(() => {
    document.title = BROKERS.title
    let live = true
    supabase.rpc('demand_buckets_public').then(({ data, error }) => {
      if (error) console.error('demand_buckets_public failed:', error.code || error.message)
      if (live) setSections(demandSections(error ? null : data))
    })
    return () => { live = false }
  }, [])

  const poster = profile?.role === 'poster'
  const filled = (sections || []).filter(s => s.rows.length > 0)

  return (
    <div className="lp">
      <header className="ck-top">
        <Link to="/" className="ck-logo">cuna</Link>
        <div className="ck-top-nav">
          {user ? (
            <button className="btn-ghost" onClick={() => navigate(poster ? '/dashboard' : '/feed')}>{poster ? DEST.dashboard.label : DEST.browse.label}</button>
          ) : (
            <>
              <button className="btn-ghost" onClick={() => navigate('/login')}>Sign in</button>
              <button className="btn-primary ck-top-cta" onClick={() => navigate('/register/pro')}>Post free</button>
            </>
          )}
        </div>
      </header>

      <main>
        <section className="lp-hero lp-hero-short">
          <div className="ck-eyebrow">{BROKERS.eyebrow}</div>
          <h1 className="lp-h1">{BROKERS.headline}</h1>
          <p className="lp-sub">{BROKERS.sub}</p>
          <div className="lp-cta-row">
            {poster
              ? <button className="btn-primary" onClick={() => navigate('/post-listing')}>Post a listing</button>
              : <button className="btn-primary" onClick={() => navigate('/register/pro')}>{BROKERS.cta}</button>}
            <button className="btn-secondary" onClick={() => navigate('/help')}>How posting works</button>
          </div>
        </section>

        <section className="lp-section">
          <div className="lp-grid3">
            {BROKERS.points.map((p, i) => {
              const Icon = ICONS[i]
              return (
                <div key={p.title} className="lp-tile">
                  <div className="lp-tile-top"><Icon size={20} aria-hidden="true" /></div>
                  <h3>{p.title}</h3>
                  <p>{p.text}</p>
                </div>
              )
            })}
          </div>
        </section>

        <section className="lp-section lp-band" aria-labelledby="fb-demand">
          <div className="lp-section-in">
            <h2 id="fb-demand" className="lp-h2">{BROKERS.demandTitle}</h2>
            <p className="lp-lead">{BROKERS.demandNote}</p>
            {sections === null ? (
              <div className="center" style={{ padding: '28px' }}><div className="spinner" /></div>
            ) : filled.length === 0 ? (
              <p className="lp-empty-line" role="status">{BROKERS.demandEmpty}</p>
            ) : (
              <div className="lp-grid3 lp-demand">
                {filled.map(s => {
                  const max = Math.max(1, ...s.rows.map(r => r.count))
                  return (
                    <div key={s.title} className="lp-tile">
                      <h3>{s.title}</h3>
                      {s.rows.slice(0, 8).map(r => (
                        <div key={r.label + r.sub} className="lp-bar">
                          <div className="lp-bar-label"><span>{r.label}{r.sub && <small> · {r.sub}</small>}</span><b>{r.count}</b></div>
                          <div className="lp-bar-track"><i style={{ width: Math.max(6, Math.round((r.count / max) * 100)) + '%' }} /></div>
                        </div>
                      ))}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  )
}
