import { propertyTypeLabel, money, monthlyCarrying } from '../lib/listingTypes'
import '../styles/pages/listing.css'

// The sale financials block on a sale listing's page.
export default function SaleDetails({ listing }) {
  if (listing?.listing_type !== 'sale') return null
  const rows = [
    ['Property type', propertyTypeLabel(listing.property_type) || 'Not listed'],
    listing.maintenance != null ? ['Maintenance (monthly)', money(listing.maintenance)] : null,
    listing.common_charges != null ? ['Common charges (monthly)', money(listing.common_charges)] : null,
    listing.monthly_taxes != null ? ['Taxes (monthly)', money(listing.monthly_taxes)] : null,
    listing.tax_deductible_pct != null ? ['Tax deductible', `${Number(listing.tax_deductible_pct)}%`] : null,
    listing.financing_allowed_pct != null ? ['Financing allowed', `${Number(listing.financing_allowed_pct)}%`] : null,
  ].filter(Boolean)
  const carrying = monthlyCarrying(listing)
  return (
    <div className="ld-block">
      <h2 className="heading ld-h">Sale details</h2>
      <dl className="ld-rows">
        {rows.map(([label, value]) => (
          <div key={label} className="ld-row"><dt>{label}</dt><dd>{value}</dd></div>
        ))}
        {carrying != null && (
          <div className="ld-row ld-row-total"><dt>Monthly charges and taxes</dt><dd>{money(carrying)}</dd></div>
        )}
      </dl>
      <p className="ld-fine">Figures as entered by the poster. Mortgage costs are not included.</p>
    </div>
  )
}
