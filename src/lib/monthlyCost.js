// The "Estimated monthly cost" on a home for sale: plain arithmetic the
// buyer controls. Pure: no network, no React (tests/listings-renter-tools).
//
//   principal and interest   the standard fixed-rate payment on
//                            price minus the down payment
//   common charges or        as the poster entered them on the listing
//   maintenance, and taxes
//
// The down payment, rate and term are the buyer's own inputs. The defaults
// are only a starting point for the sum, and the page says so. No lender,
// no advice, no insurance or closing costs guessed. Nothing is stored.

export const DEFAULT_DOWN_PCT = 20
export const DEFAULT_RATE_PCT = 6.5
export const DEFAULT_TERM_YEARS = 30
export const TERM_CHOICES = [15, 20, 30]

const LIMITS = {
  down: [0, 100],
  rate: [0, 25],
  years: [1, 50],
}

function finite(v) {
  if (v === null || v === undefined || v === '') return null
  const n = Number(String(v).replace(/[,%$\s]/g, ''))
  return Number.isFinite(n) ? n : null
}

// A typed percent or term, or null when it is empty or out of range.
export function readInput(kind, value) {
  const n = finite(value)
  const [lo, hi] = LIMITS[kind] || [-Infinity, Infinity]
  if (n === null || n < lo || n > hi) return null
  return n
}

// The fixed monthly payment on a loan. A zero rate is the loan split evenly.
export function monthlyPayment(loan, ratePct, years) {
  const P = finite(loan)
  const n = Math.round((finite(years) || 0) * 12)
  const rate = finite(ratePct)
  if (P === null || P <= 0 || n <= 0 || rate === null || rate < 0) return P === 0 ? 0 : null
  const r = rate / 100 / 12
  if (r === 0) return P / n
  return (P * r) / (1 - Math.pow(1 + r, -n))
}

// The monthly charges the listing carries: a condo's common charges, a
// co-op's maintenance (either or both), and taxes. null when none is entered.
export function listingCharges(listing) {
  const charges = [listing?.common_charges, listing?.maintenance].map(finite).filter(v => v !== null)
  const taxes = finite(listing?.monthly_taxes)
  return {
    charges: charges.length ? charges.reduce((a, b) => a + b, 0) : null,
    taxes,
  }
}

// The whole estimate, in whole dollars, or null when the listing has no
// price or an input is out of range.
export function estimateMonthly(listing, { downPct = DEFAULT_DOWN_PCT, ratePct = DEFAULT_RATE_PCT, years = DEFAULT_TERM_YEARS } = {}) {
  const price = finite(listing?.price)
  const down = readInput('down', downPct)
  const rate = readInput('rate', ratePct)
  const term = readInput('years', years)
  if (price === null || price <= 0 || down === null || rate === null || term === null) return null
  const downPayment = price * down / 100
  const loan = price - downPayment
  const pi = monthlyPayment(loan, rate, term)
  if (pi === null) return null
  const { charges, taxes } = listingCharges(listing)
  const round = v => (v === null ? null : Math.round(v))
  return {
    downPayment: round(downPayment),
    loan: round(loan),
    principalInterest: round(pi),
    charges: round(charges),
    taxes: round(taxes),
    total: round(pi + (charges || 0) + (taxes || 0)),
  }
}
