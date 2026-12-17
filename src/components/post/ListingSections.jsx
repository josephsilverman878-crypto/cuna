import { useId, useRef } from 'react'
import { AlertCircle, Check, Plus, X } from 'lucide-react'
import { Button, Chip, Field, IconButton } from '../ui'
import { PETS_POLICY_OPTIONS, PETS_POLICY_NOTE } from '../../lib/petsPolicy'
import { MIN_PHOTOS } from '../../lib/listingQuality'
import LocationCheck from '../LocationCheck'
import DraftDescription from '../DraftDescription'
import FairHousingNotice from '../FairHousingNotice'
import { AMENITIES, boroughLabel, boroughOptions, totalDueAtSigning } from './formHelpers'
import { ChoiceList, DropZone, FhHit, FormCard, Notice, Thumbs } from './FormBits'

// The cards of the listing form, shared by Post listing and Edit listing so
// the two cannot drift apart. They draw the fields and call back; the page
// owns the form, the checks and every read and write.
//
//   form     the page's form object (strings and booleans)
//   update   (field, value) => void
//   filled   { field: true } for fields "Fill from notes" filled (Post only)
//   errors   { field: 'what to fix' }, shown once the poster has tried to save

export const MAX_PHOTOS = 10
export const MAX_FLOOR_PLANS = 4

const ring = (filled, key) => (filled?.[key] ? 'pl-filled' : '')

export function LocationCard({ form, update, filled, errors = {}, geo, setGeo }) {
  return (
    <FormCard title="Location">
      <Field label="Street address" required placeholder="123 Main St, Apt 4B" autoComplete="off" value={form.address}
        onChange={e => update('address', e.target.value)} inputClassName={ring(filled, 'address')} error={errors.address} />
      <div className="pl-row">
        <Field label="Borough" required as="select" value={form.city}
          hint="Cuna is New York City only, so the state is always NY."
          onChange={e => update('city', e.target.value)} inputClassName={ring(filled, 'city')} error={errors.city}>
          <option value="">Choose one</option>
          {boroughOptions(form.city).map(b => <option key={b} value={b}>{boroughLabel(b)}</option>)}
        </Field>
        <Field label="Zip code" optional placeholder="11215" inputMode="numeric" value={form.zip_code}
          onChange={e => update('zip_code', e.target.value)} inputClassName={ring(filled, 'zip_code')} />
      </div>
      <LocationCheck
        address={form.address} city={form.city} state={form.state} zip_code={form.zip_code}
        value={geo} onChange={setGeo}
        manualNeighborhood={form.neighborhood} onManualNeighborhood={v => update('neighborhood', v)}
      />
    </FormCard>
  )
}

export function UnitCard({ form, update, filled, errors = {}, children }) {
  const isSale = form.listing_type === 'sale'
  return (
    <FormCard title="The home">
      {children}
      <Field label={isSale ? 'Asking price ($)' : 'Monthly rent ($)'} required type="number" min="1" inputMode="numeric"
        placeholder={isSale ? '850000' : '3500'} value={form.price}
        onChange={e => update('price', e.target.value)} inputClassName={ring(filled, 'price')} error={errors.price} />
      <div className="pl-row">
        <Field label="Bedrooms" required type="number" min="0" inputMode="numeric" placeholder="2" value={form.bedrooms}
          hint="A studio is 0."
          onChange={e => update('bedrooms', e.target.value)} inputClassName={ring(filled, 'bedrooms')} error={errors.bedrooms} />
        <Field label="Bathrooms" required type="number" min="0.5" step="0.5" inputMode="decimal" placeholder="1" value={form.bathrooms}
          onChange={e => update('bathrooms', e.target.value)} inputClassName={ring(filled, 'bathrooms')} error={errors.bathrooms} />
      </div>
      <div className="pl-row">
        <Field label="Square feet" optional type="number" inputMode="numeric" placeholder="850" value={form.sqft}
          onChange={e => update('sqft', e.target.value)} inputClassName={ring(filled, 'sqft')} />
        <Field label="Available from" optional type="date" value={form.available_date}
          hint="Leave blank if it is available now."
          onChange={e => update('available_date', e.target.value)} inputClassName={ring(filled, 'available_date')} />
      </div>
    </FormCard>
  )
}

export function DescriptionCard({ form, update, fhScan }) {
  return (
    <FormCard title="Description">
      <Field label="Describe the home" optional as="textarea" rows={5} placeholder="The light, the layout, the block."
        value={form.description} onChange={e => update('description', e.target.value)}
        hint="Describe the home, not the tenant. Do not say who may or may not apply: that includes vouchers or rental assistance, children, or any protected characteristic." />
      {(fhScan.blocked.length > 0 || fhScan.flagged.length > 0) && (
        <div className="pl-stack" role="status">
          {fhScan.blocked.map(hit => <FhHit key={`b-${hit.phrase}`} hit={hit} blocking />)}
          {fhScan.flagged.map(hit => <FhHit key={`f-${hit.phrase}`} hit={hit} />)}
        </div>
      )}
      <DraftDescription form={form} onUse={(text) => update('description', text)} />
    </FormCard>
  )
}

// Costs and fees of a rental. FARE Act: every fee the renter pays is shown,
// and there is no field for a broker fee paid by the renter. Do not add one.
//   fees = { add(), change(i, field, value), remove(i) }
export function RentCostsCards({ form, update, filled, errors = {}, fees, netPreview }) {
  const free = parseFloat(form.months_free) > 0 && form.price
  return (
    <>
      <Notice tone="brand" title="FARE Act: show every fee">
        NYC listings must show every fee a renter will pay. You are posting for the landlord, so the renter
        cannot be charged a broker fee, and there is no place to add one. Enter only fees the renter actually owes.
      </Notice>

      <FormCard title="Standard fees" hint="Fill in all three. If there is no fee, enter 0.">
        <div className="pl-row">
          <Field label="Security deposit ($)" required type="number" min="0" inputMode="numeric" placeholder="0" value={form.security_deposit}
            onChange={e => update('security_deposit', e.target.value)} inputClassName={ring(filled, 'security_deposit')} error={errors.security_deposit} />
          <Field label="Application fee ($)" required type="number" min="0" inputMode="numeric" placeholder="0" value={form.application_fee}
            onChange={e => update('application_fee', e.target.value)} inputClassName={ring(filled, 'application_fee')} error={errors.application_fee} />
        </div>
        <Field label="Move-in fee ($)" required type="number" min="0" inputMode="numeric" placeholder="0" value={form.move_in_fee}
          onChange={e => update('move_in_fee', e.target.value)} inputClassName={ring(filled, 'move_in_fee')} error={errors.move_in_fee} />
      </FormCard>

      <FormCard title="Other fees" hint="Anything else the renter pays, such as an amenity fee. Each one needs a name and an amount."
        aside={<Button variant="secondary" size="sm" icon={Plus} onClick={fees.add}>Add a fee</Button>}>
        {form.other_fees.length === 0 && <p className="pl-sub">No other fees added.</p>}
        {filled?.other_fees && <p className="pl-filled-note">Added from your notes. Check each fee and its amount.</p>}
        {form.other_fees.map((fee, i) => (
          <div key={i} className="pl-fee">
            <Field label="What it is" placeholder="Amenity fee" value={fee.description}
              onChange={e => fees.change(i, 'description', e.target.value)} />
            <Field label="Amount ($)" type="number" min="0" inputMode="numeric" placeholder="0" value={fee.amount}
              onChange={e => fees.change(i, 'amount', e.target.value)} />
            <IconButton label={`Remove fee ${i + 1}${fee.description ? `: ${fee.description}` : ''}`} icon={X} onClick={() => fees.remove(i)} />
          </div>
        ))}
        {errors.other_fees && <InlineError>{errors.other_fees}</InlineError>}
      </FormCard>

      <FormCard label="Total due at signing">
        <div className="pl-total">
          <span className="pl-total-label">Total due at signing</span>
          <span className="pl-total-sum">${totalDueAtSigning(form).toLocaleString()}</span>
        </div>
        <p className="pl-small">First month's rent plus every fee above.</p>
      </FormCard>

      <FormCard title="Lease terms">
        <div className="pl-row">
          <Field label="Lease term (months)" type="number" min="1" max="36" inputMode="numeric" placeholder="12" value={form.lease_term_months}
            onChange={e => update('lease_term_months', e.target.value)} inputClassName={ring(filled, 'lease_term_months')} error={errors.lease_term_months} />
          <Field label="Free months" optional type="number" min="0" max="11" step="0.5" inputMode="decimal" placeholder="0" value={form.months_free}
            onChange={e => update('months_free', e.target.value)} inputClassName={ring(filled, 'months_free')} error={errors.months_free} />
        </div>
        <p className="pl-text" role="status">
          {free
            ? <>Net effective rent: <strong>${netPreview.toLocaleString()}/mo</strong> (gross ${parseInt(form.price).toLocaleString()}). Renters see both, clearly labeled.</>
            : 'If you offer free months, enter them here and the net effective rent is shown next to the gross rent.'}
        </p>
      </FormCard>
    </>
  )
}

export function PetsCard({ form, update, filled, errors = {} }) {
  const noteId = useId()
  return (
    <FormCard title="Pets policy" hint="Choose one.">
      <ChoiceList label="Pets policy" options={PETS_POLICY_OPTIONS} value={form.pets_policy} filled={Boolean(filled?.pets_policy)}
        onChange={v => update('pets_policy', v)} describedBy={noteId} invalid={Boolean(errors.pets_policy)} />
      {errors.pets_policy && <InlineError>{errors.pets_policy}</InlineError>}
      <p className="pl-small" id={noteId}>{PETS_POLICY_NOTE}</p>
    </FormCard>
  )
}

export function AmenitiesCard({ form, onToggle, filled }) {
  return (
    <FormCard title="Building and unit amenities" hint="Pick everything that applies. You can leave this empty.">
      <div className="pl-chips" role="group" aria-label="Amenities">
        {AMENITIES.map(([key, , label]) => (
          <Chip key={key} selected={Boolean(form[key])} icon={form[key] ? Check : undefined}
            className={filled?.[key] ? 'pl-filled-chip' : ''} onClick={() => onToggle(key)}>{label}</Chip>
        ))}
      </div>
    </FormCard>
  )
}

export function InlineError({ id, children }) {
  return <div className="field-error" id={id} role="alert"><AlertCircle size={14} aria-hidden="true" /><span>{children}</span></div>
}

// Photos. items: [{ key, src, alt, name, isNew, onRemove }] in the order they
// will be saved; the first is the cover. Uploading happens when the listing
// is saved, so `progress` (the page's upload line) shows here while it runs.
export function PhotosCard({ items, onFiles, error, flagNew = false, progress }) {
  const errorId = useId()
  const left = MAX_PHOTOS - items.length
  return (
    <FormCard title="Photos" aside={<span className="pl-sub">{items.length} of {MAX_PHOTOS}</span>}
      hint={`Add at least ${MIN_PHOTOS} and up to ${MAX_PHOTOS}. The first photo is the cover. Press Make cover under another photo to change it.`}>
      <Thumbs items={items} cover flagNew={flagNew} what="photo" />
      {progress && <p className="pl-status" role="status">{progress}</p>}
      {left > 0 && (
        <DropZone onFiles={onFiles} invalid={Boolean(error)} describedBy={error ? errorId : undefined}
          title={items.length === 0 ? 'Drop photos here, or press to choose' : 'Add more photos'}
          sub={`${left} more allowed`} />
      )}
      {error && <InlineError id={errorId}>{error}</InlineError>}
    </FormCard>
  )
}

export function FloorPlansCard({ items, onFiles, flagNew = false }) {
  const input = useRef(null)
  return (
    <FormCard title="Floor plans" hint={`Optional. Up to ${MAX_FLOOR_PLANS} images, shown in their own section, not in the photo carousel.`}>
      <Thumbs items={items} plan flagNew={flagNew} what="floor plan" />
      {items.length < MAX_FLOOR_PLANS && (
        <div className="pl-actions">
          <Button variant="secondary" size="sm" icon={Plus} onClick={() => input.current?.click()}>Add a floor plan</Button>
          <input ref={input} type="file" accept="image/*" multiple hidden
            onChange={e => { onFiles(e.target.files); e.target.value = '' }} />
        </div>
      )}
    </FormCard>
  )
}

export function MediaCard({ form, update, videoOk, tourOk }) {
  return (
    <FormCard title="Video and 3D tour" hint="Paste links. Cuna shows them on the listing page; nothing is uploaded here.">
      <Field label="Video tour" optional type="url" inputMode="url" placeholder="https://www.youtube.com/watch?v=..." value={form.video_url}
        hint="A YouTube or Vimeo link."
        onChange={e => update('video_url', e.target.value)} error={videoOk ? undefined : 'That is not a YouTube or Vimeo link.'} />
      <Field label="3D walkthrough" optional type="url" inputMode="url" placeholder="https://my.matterport.com/show/?m=..." value={form.tour_3d_url}
        hint="A Matterport link."
        onChange={e => update('tour_3d_url', e.target.value)} error={tourOk ? undefined : 'That is not a Matterport link.'} />
    </FormCard>
  )
}

// rows: [label, value, missing?] from reviewRows().
export function ReviewCard({ title, rows }) {
  return (
    <FormCard title={title}>
      <dl className="pl-review">
        {rows.map(([label, value, missing]) => (
          <div key={label} className="pl-review-row">
            <dt>{label}</dt>
            <dd className={missing ? 'is-missing' : undefined}>{value}</dd>
          </div>
        ))}
      </dl>
    </FormCard>
  )
}

// The fair housing part of Review: anything blocking, the notice, and the
// acknowledgment the poster must tick. `doing` is "posting" or "saving".
export function FairHousingCard({ fhScan, fhAck, setFhAck, onEdit, doing }) {
  return (
    <FormCard title="Fair housing">
      {fhScan.blocked.length > 0 && (
        <div className="pl-stack" role="alert">
          <Notice tone="danger" title={`Fix this before ${doing}`}>
            The description has wording that fair housing law does not allow.
            <div className="pl-note-actions"><Button variant="secondary" size="sm" onClick={onEdit}>Edit the description</Button></div>
          </Notice>
          {fhScan.blocked.map(hit => <FhHit key={hit.phrase} hit={hit} blocking />)}
        </div>
      )}
      <FairHousingNotice />
      <label className="pl-ack">
        <input type="checkbox" required checked={fhAck} onChange={e => setFhAck(e.target.checked)} />
        <span>
          I confirm this listing complies with the federal Fair Housing Act, the New
          York State Human Rights Law, and the New York City Human Rights Law, and does
          not state or imply any preference or limitation based on a protected
          characteristic, including lawful source of income such as housing vouchers.
        </span>
      </label>
    </FormCard>
  )
}
