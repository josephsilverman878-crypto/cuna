// What a rental costs to move into, as the listing page's "Total due at
// signing" shows it. Pure (tests/listings-renter-tools.test.mjs), so Saved's
// compare table and the listing page add up the same way.

// First month's rent + security deposit + application fee + move-in fee +
// every other fee. There is no broker fee line because there is no such
// field: a renter never pays the broker's fee on Cuna (FARE Act).
export function totalDueAtSigning(l) {
  if (!l) return 0
  const other = (l.other_fees || []).reduce((sum, f) => sum + (parseInt(f.amount) || 0), 0)
  return (l.price || 0) + (l.security_deposit || 0) + (l.application_fee || 0) + (l.move_in_fee || 0) + other
}
