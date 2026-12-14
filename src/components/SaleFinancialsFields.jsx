import { PROPERTY_TYPES } from '../lib/listingTypes'
import { Field } from './ui'
import { FormCard, Notice } from './post/FormBits'
import '../styles/pages/post.css'

// The sale-only fields of the Post / Edit forms (the costs part). `form`
// holds strings; the page converts on submit. Co-ops carry maintenance,
// condos and houses carry common charges and taxes; all are optional except
// the type. `filled` is optional: Post listing passes it to outline a field
// that "Fill from notes" filled and the poster has not checked yet.
// `errors` holds what to fix, shown under the field.
export default function SaleFinancialsFields({ form, update, filled, errors = {}, showType = true }) {
  const isCoop = form.property_type === 'coop'
  const ring = (field) => (filled?.[field] ? 'pl-filled' : '')
  return (
    <>
      <Notice tone="success" title="Sales listings are free to post">
        Enter the monthly charges a buyer will owe the building and the city. Buyers see them next to the asking price.
      </Notice>

      <FormCard title="Sale details" hint="Leave a field blank if it does not apply.">
        {showType && (
          <Field label="Property type" required as="select" value={form.property_type}
            onChange={e => update('property_type', e.target.value)} inputClassName={ring('property_type')} error={errors.property_type}>
            <option value="">Choose one</option>
            {PROPERTY_TYPES.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
          </Field>
        )}
        {isCoop ? (
          <Field label="Maintenance ($ per month)" optional type="number" min="0" inputMode="numeric" placeholder="1200" value={form.maintenance}
            hint="Co-op maintenance usually includes the building's taxes."
            onChange={e => update('maintenance', e.target.value)} inputClassName={ring('maintenance')} />
        ) : (
          <div className="pl-row">
            <Field label="Common charges ($ per month)" optional type="number" min="0" inputMode="numeric" placeholder="900" value={form.common_charges}
              onChange={e => update('common_charges', e.target.value)} inputClassName={ring('common_charges')} />
            <Field label="Taxes ($ per month)" optional type="number" min="0" inputMode="numeric" placeholder="600" value={form.monthly_taxes}
              onChange={e => update('monthly_taxes', e.target.value)} inputClassName={ring('monthly_taxes')} />
          </div>
        )}
        <div className="pl-row">
          <Field label="Tax deductible (%)" optional type="number" min="0" max="100" inputMode="numeric" placeholder="40" value={form.tax_deductible_pct}
            onChange={e => update('tax_deductible_pct', e.target.value)} inputClassName={ring('tax_deductible_pct')} />
          <Field label="Financing allowed (%)" optional type="number" min="0" max="100" inputMode="numeric" placeholder="80" value={form.financing_allowed_pct}
            onChange={e => update('financing_allowed_pct', e.target.value)} inputClassName={ring('financing_allowed_pct')} />
        </div>
        <p className="pl-small">No broker fee or application fee is collected through Cuna.</p>
      </FormCard>
    </>
  )
}

// Converts the sale fields of a form into listing columns (null when blank).
export function saleColumns(form) {
  const n = v => (v === '' || v === null || v === undefined ? null : Number(v))
  const sale = form.listing_type === 'sale'
  return {
    listing_type: sale ? 'sale' : 'rent',
    property_type: sale ? (form.property_type || null) : null,
    common_charges: sale && form.property_type !== 'coop' ? n(form.common_charges) : null,
    maintenance: sale && form.property_type === 'coop' ? n(form.maintenance) : null,
    monthly_taxes: sale && form.property_type !== 'coop' ? n(form.monthly_taxes) : null,
    tax_deductible_pct: sale ? n(form.tax_deductible_pct) : null,
    financing_allowed_pct: sale ? n(form.financing_allowed_pct) : null,
  }
}
