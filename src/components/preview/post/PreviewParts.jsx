import { Link } from 'react-router-dom'
import { Clock, Eye, MapPin } from 'lucide-react'
import { Button, Field, Segmented } from '../../ui'
import { useBottomBarRef } from '../../shell'
import { FhHit, FormCard, Notice } from '../../post/FormBits'
import { boroughLabel, boroughOptions } from '../../post/formHelpers'
import { FairHousingCard } from '../../post/ListingSections'
import RiskNotice from '../../post/RiskNotice'
import ListingCard from '../../listing/ListingCard'
import { LISTING_TYPES, PROPERTY_TYPES } from '../../../lib/listingTypes'
import { DRAFT_COPY } from '../../../lib/verifyCopy'
import { NOTHING_SAVED, PREVIEW_POST_PATHS, previewListing } from './previewRules'
import '../../../styles/preview/post.css'

// Pieces the two layout previews share. They only draw: no reads, no writes.
//
// Three of them stand in for a piece of the real page that cannot be used
// here, because the real piece looks something up over the network:
//   TypeCard         the "What are you posting?" card (written inline in PostListing.jsx)
//   LocationStandIn  LocationCard without the map lookup
//   WordsStandIn     DescriptionCard without the "draft it for me" helper
// Their fields, labels, hints and placeholders are the real ones.

// The note on top of both pages: what this is, and the three switches a
// reviewer needs.
export function PreviewNote({ option, idea, p }) {
  const other = option === 'A' ? 'B' : 'A'
  return (
    <Notice tone="brand" icon={Eye} title={`Layout preview: option ${option}`} className="pvp-note">
      {NOTHING_SAVED} {idea} The Cuna shown is a made-up sample. Fill from notes, Listing checkup and the writing helper are left out here; they would stay on the real page.
      <div className="pvp-switches">
        <Segmented label="Look at it as" size="sm" value={p.verified ? 'yes' : 'no'} onChange={v => p.setVerified(v === 'yes')}
          options={[{ value: 'yes', label: 'Verified' }, { value: 'no', label: 'Not verified yet' }]} />
        <Button variant="secondary" size="sm" onClick={() => p.useSample(!p.sample)}>
          {p.sample ? 'Start with an empty form' : 'Bring back the sample'}
        </Button>
        <Link className="pvp-link" to={PREVIEW_POST_PATHS[other.toLowerCase()]}>See option {other}</Link>
      </div>
    </Notice>
  )
}

// An account that is not verified writes a draft: no fair housing box and no
// Post button, the same as the real page.
export function DraftNote() {
  return (
    <Notice tone="brand" icon={Clock} title={DRAFT_COPY.title}>
      Nothing goes live until your account is verified and you press Post Cuna.
    </Notice>
  )
}

export function TypeCard({ p, errors = {} }) {
  const { form, setField } = p
  return (
    <FormCard title="What are you posting?">
      <Segmented label="Rent or sale" block value={form.listing_type} onChange={v => setField('listing_type', v)}
        options={LISTING_TYPES.map(t => ({ value: t.id, label: t.verb }))} />
      {form.listing_type === 'sale' && (
        <Field label="Property type" required as="select" value={form.property_type}
          onChange={e => setField('property_type', e.target.value)} error={errors.property_type}>
          <option value="">Choose one</option>
          {PROPERTY_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
        </Field>
      )}
    </FormCard>
  )
}

export function LocationStandIn({ p, errors = {} }) {
  const { form, setField } = p
  return (
    <FormCard title="Location">
      <Field label="Street address" required placeholder="123 Main St, Apt 4B" autoComplete="off" value={form.address}
        onChange={e => setField('address', e.target.value)} error={errors.address} />
      <div className="pl-row">
        <Field label="Borough" required as="select" value={form.city} hint="New York City only."
          onChange={e => setField('city', e.target.value)} error={errors.city}>
          <option value="">Choose one</option>
          {boroughOptions(form.city).map(b => <option key={b} value={b}>{boroughLabel(b)}</option>)}
        </Field>
        <Field label="Zip code" optional placeholder="11215" inputMode="numeric" value={form.zip_code}
          onChange={e => setField('zip_code', e.target.value)} />
      </div>
      <Notice icon={MapPin} title="The map check is off in this preview">
        On the real page Cuna finds the address on the map and fills in the neighborhood.
      </Notice>
    </FormCard>
  )
}

export function WordsStandIn({ p }) {
  const { form, setField, fhScan, risk } = p
  return (
    <>
      <FormCard title="Description">
        <Field label="Describe the Cuna" optional as="textarea" rows={5} placeholder="The light, the layout, the block."
          value={form.description} onChange={e => setField('description', e.target.value)}
          hint="Describe the Cuna, not the tenant. Do not say who may or may not apply: that includes vouchers or rental assistance, children, or any protected characteristic." />
        {(fhScan.blocked.length > 0 || fhScan.flagged.length > 0) && (
          <div className="pl-stack" role="status">
            {fhScan.blocked.map(hit => <FhHit key={`b-${hit.phrase}`} hit={hit} blocking />)}
            {fhScan.flagged.map(hit => <FhHit key={`f-${hit.phrase}`} hit={hit} />)}
          </div>
        )}
      </FormCard>
      <RiskNotice risk={risk} />
    </>
  )
}

// The real fair housing card for a verified account; the draft note otherwise.
export function FairHousingOrDraft({ p, onEdit }) {
  if (!p.verified) return <Notice icon={Clock} title="A draft for now">{DRAFT_COPY.review}</Notice>
  return <FairHousingCard fhScan={p.fhScan} fhAck={p.fhAck} setFhAck={p.setFhAck} onEdit={onEdit} doing="posting" />
}

// The card a person browsing would see, drawn by the one ListingCard. It has
// no heart, no menu and no link: there is no Cuna behind it.
const NO_ACTIONS = { save: false, hide: false, tour: false }
export function CardLook({ form }) {
  return (
    <div className="pvp-look">
      <ListingCard listing={previewListing(form)} size="compact" showActions={NO_ACTIONS} headingLevel={3} />
      <p className="pl-small">Your cover photo goes here once the Cuna is posted.</p>
    </div>
  )
}

// What the final button answers. It runs the real checks and saves nothing.
//   { strong, message, problem }   problem: { tab, message } or null
export function runFinal(p) {
  if (!p.verified) return { strong: 'A draft for now.', message: 'On the real page a draft stays on your own device until you are verified.', problem: null }
  const problem = p.problem()
  if (problem) return { strong: 'Not ready yet.', message: problem.message, problem }
  return { strong: 'Every check passed.', message: 'On the real page this is where the Cuna goes live.', problem: null }
}

// The bar along the bottom: one line of status and the final button. The
// button checks the form the way the real one does and then says that
// nothing is saved. It never saves, in either case.
// final: draw the final button (option A keeps it for its last step).
export function PreviewBar({ p, text, result, onFinal, final = true, children }) {
  const barRef = useBottomBarRef()
  return (
    <div className="pvp-bar" ref={barRef}>
      <div className="pvp-bar-in">
        <div className="pvp-bar-text">
          <span role="status" aria-live="polite">{result ? <><strong>{result.strong}</strong> {result.message}</> : text}</span>
          <span className="pvp-bar-fine">{NOTHING_SAVED}</span>
        </div>
        <div className="pvp-bar-btns">
          {children}
          {final && (p.verified
            ? <Button onClick={onFinal} disabled={!p.fhAck}>Post Cuna</Button>
            : <Button onClick={onFinal}>{DRAFT_COPY.save}</Button>)}
        </div>
      </div>
    </div>
  )
}
