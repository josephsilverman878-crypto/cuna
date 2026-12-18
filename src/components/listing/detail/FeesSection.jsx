import { isSale, money } from '../../../lib/listingTypes'
import { hasConcession, netEffective } from '../../../lib/netEffective'
import '../../../styles/pages/listing.css'

// What a rental costs to move into: every fee the poster entered, added up
// as "Total due at signing", under the FARE Act note. Rentals only (a sale
// shows SaleDetails instead). There is no broker fee line because there is
// no such field: a renter never pays the broker's fee on Cuna.

// First month's rent + security deposit + application fee + move-in fee +
// every other fee. The same sum the listing page has always shown.
export function totalDueAtSigning(l) {
  if (!l) return 0
  const other = (l.other_fees || []).reduce((sum, f) => sum + (parseInt(f.amount) || 0), 0)
  return (l.price || 0) + (l.security_deposit || 0) + (l.application_fee || 0) + (l.move_in_fee || 0) + other
}

export default function FeesSection({ listing }) {
  if (!listing || isSale(listing)) return null
  const concession = hasConcession(listing)
  // The stored figure when the row carries it, otherwise the same sum worked out here.
  const net = listing.net_effective_price ?? netEffective(listing.price, listing.months_free, listing.lease_term_months)
  const others = Array.isArray(listing.other_fees) ? listing.other_fees : []
  return (
    <div className="ld-block">
      <h2 className="heading ld-h">Fees and total due at signing</h2>
      <p className="ld-fare">Under the FARE Act, you can't be charged a broker fee unless you hired the broker yourself.</p>
      <dl className="ld-rows">
        <div className="ld-row"><dt>Monthly rent (gross)</dt><dd>{money(listing.price)}</dd></div>
        {concession && (
          <>
            <div className="ld-row"><dt>Lease term</dt><dd>{listing.lease_term_months} months, {Number(listing.months_free)} free</dd></div>
            <div className="ld-row"><dt>Net effective rent</dt><dd>{money(net)}/mo</dd></div>
          </>
        )}
        {listing.security_deposit > 0 && <div className="ld-row"><dt>Security deposit</dt><dd>{money(listing.security_deposit)}</dd></div>}
        {listing.application_fee > 0 && <div className="ld-row"><dt>Application fee</dt><dd>{money(listing.application_fee)}</dd></div>}
        {listing.move_in_fee > 0 && <div className="ld-row"><dt>Move-in fee</dt><dd>{money(listing.move_in_fee)}</dd></div>}
        {others.map((f, i) => (
          <div key={i} className="ld-row"><dt>{f.description || 'Other fee'}</dt><dd>{money(parseInt(f.amount || 0) || 0)}</dd></div>
        ))}
        <div className="ld-row ld-row-total"><dt>Total due at signing</dt><dd>{money(totalDueAtSigning(listing))}</dd></div>
      </dl>
      <p className="ld-fine">First month's rent plus the fees above, as entered by the poster.</p>
    </div>
  )
}
