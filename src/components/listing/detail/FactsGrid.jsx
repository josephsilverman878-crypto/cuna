import { Bath, BedDouble, Building2, CalendarDays, Clock, FileText, Maximize2, PawPrint, Ruler, TrendingUp } from 'lucide-react'
import { isSale, money, propertyTypeLabel } from '../../../lib/listingTypes'
import { availabilityBox, lastPriceChangeText } from '../../../lib/listingStatus'
import { petsPolicyLabel } from '../../../lib/petsPolicy'
import '../../../styles/pages/listing.css'

// The facts of a home in a grid a person can scan: a small label with its
// value under it, two across on a phone and more on a wide screen. Plain
// words on the page: no tiles and no icons (listingFacts() still names an
// icon for each fact; this grid does not draw it). Only facts the listing
// actually carries are shown; nothing is guessed and there are no blanks.

const has = (v) => v !== null && v !== undefined && v !== ''

// "Mar 1, 2027" from a date-only value, read as a calendar day (no time zone shift).
function calendarDay(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || ''))
  if (!m) return ''
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

// [{ key, label, value, icon }]
export function listingFacts(listing) {
  if (!listing) return []
  const sale = isSale(listing)
  const out = []
  const add = (key, label, value, icon) => { if (has(value)) out.push({ key, label, value, icon }) }

  const beds = Number(listing.bedrooms)
  if (has(listing.bedrooms) && Number.isFinite(beds)) add('beds', 'Bedrooms', beds === 0 ? 'Studio' : String(beds), BedDouble)
  const baths = Number(listing.bathrooms)
  if (has(listing.bathrooms) && Number.isFinite(baths) && baths > 0) add('baths', 'Bathrooms', String(baths), Bath)
  const sqft = Number(listing.sqft)
  if (Number.isFinite(sqft) && sqft > 0) {
    add('sqft', 'Size', `${sqft.toLocaleString('en-US')} sq ft`, Maximize2)
    const price = Number(listing.price)
    if (sale && Number.isFinite(price) && price > 0) add('ppsf', 'Price per sq ft', money(Math.round(price / sqft)), Ruler)
  }
  if (sale) add('type', 'Type', propertyTypeLabel(listing.property_type), Building2)

  const availability = availabilityBox(listing)
  let available = availability.value
  if (listing.status === 'active') {
    const day = calendarDay(listing.available_date)
    const future = day && new Date(String(listing.available_date).slice(0, 10) + 'T00:00:00').getTime() > Date.now()
    available = future ? day : 'Now'
  }
  // availabilityBox() answers with a placeholder for a status it does not know: leave that out.
  if (listing.status && available && /[a-z]/i.test(available)) add('available', listing.status === 'active' ? 'Available' : 'Status', available, CalendarDays)

  if (!sale && Number(listing.lease_term_months) > 0) add('lease', 'Lease', `${Number(listing.lease_term_months)} months`, FileText)
  add('pets', 'Pets', petsPolicyLabel(listing.pets_policy), PawPrint)

  if (has(listing.days_on_market)) {
    const days = Number(listing.days_on_market)
    if (Number.isFinite(days)) add('days', 'On Cuna', days === 0 ? 'Listed today' : `${days} ${days === 1 ? 'day' : 'days'}`, Clock)
  }
  const change = listing.last_price_change
  if (change && Number.isFinite(Number(change.amount)) && Number(change.amount) !== 0) {
    add('price_change', 'Last price change', lastPriceChangeText(change), TrendingUp)
  }
  return out
}

// `omit` is a list of fact keys the page has already said just above the
// grid (the summary line "2 bed · 1 bath · 850 sqft"), so they are not
// printed twice. listingFacts() itself always returns every fact.
export default function FactsGrid({ listing, omit }) {
  const all = listingFacts(listing)
  const facts = omit?.length ? all.filter(f => !omit.includes(f.key)) : all
  if (facts.length === 0) return null
  return (
    <dl className="ld-facts">
      {facts.map(f => (
        <div key={f.key} className="ld-fact">
          <dt>{f.label}</dt>
          <dd>{f.value}</dd>
        </div>
      ))}
    </dl>
  )
}
