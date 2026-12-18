import { useId, useState } from 'react'
import { propertyTypeLabel, money, monthlyCarrying } from '../lib/listingTypes'
import { DEFAULT_DOWN_PCT, DEFAULT_RATE_PCT, DEFAULT_TERM_YEARS, TERM_CHOICES, estimateMonthly } from '../lib/monthlyCost'
import { Field, Segmented } from './ui'
import '../styles/pages/listing.css'

// The sale financials block on a sale listing's page, then the estimated
// monthly cost: plain arithmetic from src/lib/monthlyCost.js with the down
// payment, rate and term the buyer types. It is labelled an estimate, links
// no lender and gives no advice. Nothing typed here is stored or sent.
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
    <>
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
        <p className="ld-fine">Figures as entered by the agent or owner.</p>
      </div>
      <MonthlyCost listing={listing} />
    </>
  )
}

function MonthlyCost({ listing }) {
  const [down, setDown] = useState(String(DEFAULT_DOWN_PCT))
  const [rate, setRate] = useState(String(DEFAULT_RATE_PCT))
  const [years, setYears] = useState(String(DEFAULT_TERM_YEARS))
  const headingId = useId()
  const est = estimateMonthly(listing, { downPct: down, ratePct: rate, years })
  const price = Number(listing.price)
  if (!Number.isFinite(price) || price <= 0) return null

  return (
    <section className="ld-block ld-cost" aria-labelledby={headingId}>
      <h2 className="heading ld-h" id={headingId}>Estimated monthly cost</h2>
      <div className="ld-cost-inputs">
        <Field
          label="Down payment (%)" type="number" inputMode="decimal" min="0" max="100" step="1"
          value={down} onChange={e => setDown(e.target.value)}
          hint={est ? money(est.downPayment) : 'Between 0 and 100'}
        />
        <Field
          label="Interest rate (%)" type="number" inputMode="decimal" min="0" max="25" step="0.125"
          value={rate} onChange={e => setRate(e.target.value)}
          hint={est ? undefined : 'Between 0 and 25'}
        />
      </div>
      <div>
        <div className="ld-cost-label" aria-hidden="true">Loan term</div>
        <Segmented
          label="Loan term" value={years} onChange={setYears}
          options={TERM_CHOICES.map(y => ({ value: String(y), label: `${y} years` }))}
        />
      </div>
      {est ? (
        <dl className="ld-rows" aria-live="polite">
          <div className="ld-row"><dt>Principal and interest</dt><dd>{money(est.principalInterest)}</dd></div>
          {est.charges != null && (
            <div className="ld-row"><dt>{listing.maintenance != null && listing.common_charges == null ? 'Maintenance' : 'Common charges'}</dt><dd>{money(est.charges)}</dd></div>
          )}
          {est.taxes != null && <div className="ld-row"><dt>Taxes</dt><dd>{money(est.taxes)}</dd></div>}
          <div className="ld-row ld-row-total"><dt>Estimated total per month</dt><dd>{money(est.total)}</dd></div>
        </dl>
      ) : (
        <p className="ld-fine" role="status">Enter a down payment and a rate to see the sum.</p>
      )}
      <p className="ld-fine">
        An estimate from the numbers above, not a loan offer. The rate and down payment are starting values. Change them to yours.
        {est && (est.charges == null || est.taxes == null) ? ' Charges or taxes the listing does not give are left out.' : ''}
        {' '}Insurance and closing costs are not included.
      </p>
    </section>
  )
}
