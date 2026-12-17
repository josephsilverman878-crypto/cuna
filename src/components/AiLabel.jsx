import { AI_LABEL } from '../lib/ai'
import AiUsage from './AiUsage'

// The line shown near every AI surface, with the person's usage bar under
// it. One component so the wording cannot drift between pages. A page that
// shows several AI tools at once passes usage={false} on all but one.
export default function AiLabel({ style, usage = true }) {
  return (
    <div style={{ ...style }}>
      <p style={{
        margin: 0,
        fontSize: 'var(--text-xs)', lineHeight: 1.5, color: 'var(--text-muted)',
      }}>
        {AI_LABEL}
      </p>
      {usage && <AiUsage style={{ marginTop: 'var(--space-2)' }} />}
    </div>
  )
}
