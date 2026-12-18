import { AlertCircle, Check } from 'lucide-react'
import { Button } from '../ui'
import '../../styles/pages/account.css'

// Used by the sections of Profile (src/pages/Profile.jsx) and PhoneField.
// The foot of a section: its own Save button, and beside it what happened
// ("Not saved yet", "Saved", or what went wrong).
export default function SaveRow({ label = 'Save', busy, dirty, saved, error, onSave, disabled }) {
  return (
    <div className="ac-foot">
      <Button variant="secondary" loading={busy} disabled={disabled} onClick={onSave}>{busy ? 'Saving' : label}</Button>
      {error
        ? <span className="field-error" role="alert"><AlertCircle size={14} aria-hidden="true" /><span>{error}</span></span>
        : dirty
          ? <span className="ac-status is-unsaved" role="status">Not saved yet</span>
          : saved
            ? <span className="ac-status is-saved" role="status"><Check size={14} aria-hidden="true" /> Saved</span>
            : null}
    </div>
  )
}
