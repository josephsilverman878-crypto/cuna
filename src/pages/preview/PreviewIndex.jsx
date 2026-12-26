import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import PublicPage from '../../components/public/PublicPage'
import { Card } from '../../components/ui'
import { PREVIEW_INDEX_COPY, PREVIEW_OPTIONS } from '../../lib/previewList'
import '../../styles/preview/index.css'

// /preview: a plain list of the options for review, for the owner. One row
// per option, each a link. It reads nothing and writes nothing. Never linked
// from the live site (see src/lib/previewOptions.js).
export default function PreviewIndex() {
  useEffect(() => { document.title = PREVIEW_INDEX_COPY.title + ' | Cuna' }, [])
  return (
    <PublicPage title={PREVIEW_INDEX_COPY.title} subtitle={PREVIEW_INDEX_COPY.lead} width="prose" back={false} foot={false}>
      <ul className="pvi-list">
        {PREVIEW_OPTIONS.map(option => (
          <li key={option.key}>
            <Card className="pvi-row">
              <div className="pvi-words">
                <h2 className="pvi-name">{option.title}</h2>
                <p className="pvi-line">{option.line}</p>
              </div>
              <Link className="btn-secondary pvi-open" to={option.path} aria-label={`${PREVIEW_INDEX_COPY.open}: ${option.title}`}>{PREVIEW_INDEX_COPY.open}</Link>
            </Card>
          </li>
        ))}
      </ul>
    </PublicPage>
  )
}
