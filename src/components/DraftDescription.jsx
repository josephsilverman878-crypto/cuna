import { useState } from 'react'
import { Sparkles } from 'lucide-react'
import { aiFeature, aiRequest } from '../lib/ai'
import AiLabel from './AiLabel'
import { Button } from './ui'
import '../styles/pages/post.css'

// "Draft description" on Post listing and Edit listing (AI phase 3). Sends
// only fields the poster already entered (never the street address) and
// shows the draft for them to accept or dismiss; nothing is written into
// the form until they tap "Use this draft". The form's own fair-housing
// check runs on whatever ends up in the box, as it always has.

const AMENITY_LABELS = {
  doorman: 'Doorman', elevator: 'Elevator', gym: 'Gym', laundry: 'Laundry', dishwasher: 'Dishwasher',
  hardwood: 'Hardwood floors', roof_deck: 'Roof deck', central_air: 'Central air', washer_dryer: 'Washer/dryer',
  parking: 'Parking', storage: 'Storage',
}

export function draftFields(form) {
  return {
    listing_type: form.listing_type, property_type: form.property_type, neighborhood: form.neighborhood,
    bedrooms: form.bedrooms, bathrooms: form.bathrooms, sqft: form.sqft, price: form.price,
    available_date: form.available_date, lease_term_months: form.lease_term_months, months_free: form.months_free,
    pets_policy: form.pets_policy,
    amenities: Object.entries(AMENITY_LABELS).filter(([k]) => form[k]).map(([, v]) => v),
  }
}

export default function DraftDescription({ form, onUse }) {
  const [busy, setBusy] = useState(false)
  const [draft, setDraft] = useState(null)
  const [message, setMessage] = useState(null)
  if (!aiFeature('draft')) return null

  async function run() {
    setBusy(true); setMessage(null)
    const r = await aiRequest('draft', { fields: draftFields(form) })
    setBusy(false)
    if (!r.ok) { setMessage(r.message); return }
    if (r.output?.kind === 'message') { setMessage(r.output.message); return }
    setDraft(r.output.text)
  }

  return (
    <div className="pl-stack">
      <div className="pl-actions">
        <Button variant="secondary" size="sm" icon={Sparkles} loading={busy} onClick={run}>
          {busy ? 'Drafting...' : draft ? 'Draft again' : 'Draft description'}
        </Button>
      </div>
      {message && <p role="status" className="pl-text">{message}</p>}
      {draft && (
        <div className="pl-panel pl-panel-outline" role="status">
          <p className="pl-pre">{draft}</p>
          <p className="pl-small">
            Drafted from the details you entered. Read it and fix anything that is not right before you post; you are responsible for the description. It is checked for fair-housing language again when you save.
          </p>
          <div className="pl-actions">
            <Button variant="secondary" size="sm" onClick={() => { onUse(draft); setDraft(null) }}>
              {form.description?.trim() ? 'Replace my description with this' : 'Use this draft'}
            </Button>
            <Button variant="text" size="sm" onClick={() => setDraft(null)}>Dismiss</Button>
          </div>
        </div>
      )}
      {/* One usage bar per page: the listing checkup shows it when the poster assistant is on. */}
      <AiLabel usage={!aiFeature('poster')} />
    </div>
  )
}
