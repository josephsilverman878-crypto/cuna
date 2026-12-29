import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { fetchFeatured } from '../../lib/featured'
import { searchHref } from '../../lib/landingContent'
import { Card } from '../../components/ui'
import HomesGrid from '../../components/public/HomesGrid'
import HeaderOption from '../../components/preview/HeaderOption'
import '../../styles/pages/public.css'
import '../../styles/preview/header.css'

// AN OPTION FOR REVIEW at /preview/header. Never linked from the live site.
// It draws the header option (HeaderOption.jsx) over a little real content:
// up to four Cunas from the read the front page already makes
// (fetchFeatured in src/lib/featured.js, shown with the shared ListingCard
// through HomesGrid), and a note for the owner. It reads only; it writes
// nothing. With no Cunas, or a read that failed, the two links still stand.
export const HEADER_OPTION_PAGE_COPY = {
  title: 'Header option: Rent, Buy and Ask Cuna',
  tag: 'Preview, not live',
  h1: 'A header with Rent, Buy and Ask Cuna',
  lead: 'This page shows one idea for the top of the site. The live site still has the header it has today.',
  changesTitle: 'What changed against today',
  changes: [
    'Rent and Buy are the main links, right beside the logo. Today there is one link, Browse.',
    'The bar in the middle asks Cuna a question and opens the answer. Today the bar looks up an address or a neighborhood.',
    'The right side is only Sign in and Sign up (or your own links once you are signed in). Today it also has Ask Cuna and List a property.',
  ],
  phone: 'On a phone Rent and Buy stay beside the logo, the Ask Cuna bar sits right under them, and one menu holds the rest.',
  all: 'All options for review',
  sampleTitle: 'A few Cunas, to see the header over a real page',
  sampleWait: 'Looking for Cunas to show here.',
  sampleNone: 'There are no Cunas to show here right now. The two links below still open the search.',
  rentCta: 'See Cunas for rent',
  saleCta: 'See Cunas for sale',
}
const COPY = HEADER_OPTION_PAGE_COPY
const SAMPLE_MAX = 4

export default function HeaderOptionPage() {
  // undefined: still reading. An array: what came back (a failed read is none).
  const [rows, setRows] = useState(undefined)

  useEffect(() => {
    let live = true
    Promise.resolve()
      .then(() => fetchFeatured(supabase, SAMPLE_MAX))
      .then(found => { if (live) setRows(Array.isArray(found) ? found : []) })
      .catch(() => { if (live) setRows([]) })
    return () => { live = false }
  }, [])

  // The tab's name, and a request to search engines to leave a review page out.
  useEffect(() => {
    const before = document.title
    document.title = COPY.title
    const meta = document.createElement('meta')
    meta.name = 'robots'
    meta.content = 'noindex'
    document.head.appendChild(meta)
    return () => { document.title = before; meta.remove() }
  }, [])

  const reading = rows === undefined
  const some = Array.isArray(rows) && rows.length > 0

  return (
    <div className="pvt-page">
      <HeaderOption />
      <div className="pvt-body">
        <div>
          <p className="pvt-tag">{COPY.tag}</p>
          <h1 className="pvt-h1">{COPY.h1}</h1>
          <p className="pvt-lead">{COPY.lead}</p>
        </div>

        <Card className="pvt-note">
          <h2 className="pvt-h2">{COPY.changesTitle}</h2>
          <ol className="pvt-changes">
            {COPY.changes.map(line => <li key={line}>{line}</li>)}
          </ol>
          <p className="pvt-small">{COPY.phone}</p>
          <p className="pvt-small"><Link className="pvt-back" to="/preview">{COPY.all}</Link></p>
        </Card>

        <section className="pvt-sample" aria-labelledby="pvt-sample-title" aria-busy={reading ? 'true' : undefined}>
          <h2 id="pvt-sample-title" className="pvt-h2">{COPY.sampleTitle}</h2>
          {some && <HomesGrid listings={rows} />}
          {!some && <p className="pvt-small">{reading ? COPY.sampleWait : COPY.sampleNone}</p>}
          <p className="pvt-cta">
            <Link className="btn-secondary" to={searchHref({ type: 'rent' })}>{COPY.rentCta}</Link>
            <Link className="btn-secondary" to={searchHref({ type: 'sale' })}>{COPY.saleCta}</Link>
          </p>
        </section>
      </div>
    </div>
  )
}
