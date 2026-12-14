import { useEffect, useState } from 'react'
import { aiFeature } from '../lib/ai'
import '../styles/pages/listing.css'

// The stored write-up on a neighborhood page (AI phase 3). Written once by
// Cuna's assistant when an admin asks for it, kept in the database, and
// only read here: opening a page never calls the model. Renders nothing
// when the assistant is off, when there is no write-up, or when an admin
// has hidden it.
export default function NeighborhoodWriteup({ slug }) {
  const [w, setW] = useState(null)
  const on = aiFeature('writeup')

  useEffect(() => {
    if (!on || !slug) return
    let cancelled = false
    setW(null)
    fetch('/api/ai?feature=writeup&slug=' + encodeURIComponent(slug))
      .then(r => r.json())
      .then(j => { if (!cancelled && j?.ok && j.output?.body) setW(j.output) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [on, slug])

  if (!on || !w) return null
  const date = w.generated_at ? new Date(w.generated_at).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' }) : null
  return (
    <section className="card card-pad-sm ld-writeup">
      {w.body.split(/\n{2,}/).map((para, i) => (
        <p key={i} className="ld-writeup-para">{para}</p>
      ))}
      <p className="ld-fine">
        {w.label || "Written by Cuna's AI from public data"}{date ? `, ${date}` : ''}.
      </p>
      {w.sources?.length > 0 && (
        <details className="ld-writeup-sources">
          <summary>Sources</summary>
          <ul>
            {w.sources.map((s, i) => (
              <li key={i}>{s.label}: {s.source}, {s.as_of}. Area: {s.boundary}.</li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}
