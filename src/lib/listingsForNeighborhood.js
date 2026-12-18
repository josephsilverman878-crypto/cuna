import { supabase } from './supabase'
import { quizListings } from './bigReads.js'
import { PUBLIC_STATUSES } from './listingStatus'
import { matchListingToNeighborhood } from './neighborhoodAliases'

// Listings for the neighborhoods on the results page.
//
// Since wave 3 the listings table carries listing_type ('rent' | 'sale'):
// a renter's quiz answers select rentals, a buyer's select sales, and the
// price in either case is the matching figure (monthly rent or asking price).
//
// FAIR HOUSING: listings are selected by location, price and size only. Nothing
// about the person is used to filter or order them — only the budget ceiling and
// the bedroom count they typed into the quiz.

export const MAX_LISTINGS_PER_NEIGHBORHOOD = 3

// Quiz size answer -> minimum bedrooms. Matches how Feed.jsx treats the renter
// profile: the answer is a floor, not an exact match.
const BEDROOM_MINIMUM = { studio: 0, one_bed: 1, two_bed: 2, three_plus: 3 }

export async function fetchListingsForNeighborhoods(neighborhoodIds = [], answers = {}) {
  const wanted = new Set(neighborhoodIds)
  const grouped = {}
  for (const id of wanted) grouped[id] = []

  if (wanted.size === 0) return grouped

  // Budget is applied as a ceiling only, the same way the matcher treats it.
  // Filtering out listings below the band would hide cheaper places the renter
  // would happily see. `max: null` means "and up", so there is no ceiling.
  const ceiling = answers.budget?.max
  const minBeds = BEDROOM_MINIMUM[answers.size]
  const narrow = (query) => {
    let q = query
    if (Number.isFinite(ceiling)) q = q.lte('price', ceiling)
    if (Number.isFinite(minBeds) && minBeds > 0) q = q.gte('bedrooms', minBeds)
    return q
  }

  // Newest first, a page of rows at a time (one request stops at 1,000 rows
  // without saying so, which used to leave every neighborhood whose homes
  // were older than the newest thousand looking empty). The read stops as
  // soon as every wanted neighborhood has its previews.
  const { data, error, truncated } = await quizListings(supabase, {
    statuses: PUBLIC_STATUSES,
    listingType: answers.tenure === 'buy' ? 'sale' : 'rent',
    narrow,
    enough: (rows) => allFilled(groupByNeighborhood(rows, wanted), wanted),
  })

  if (error) throw new Error(error.message || 'Could not load listings')
  if (truncated) console.warn('Quiz listings: stopped at the read ceiling before every neighborhood was filled.')

  return groupByNeighborhood(data || [], wanted)
}

// Neighborhood assignment is client-side: it depends on ZIP and alias rules
// the database does not know about, so it cannot be pushed into the query.
export function groupByNeighborhood(rows, wanted) {
  const grouped = {}
  for (const id of wanted) grouped[id] = []
  for (const listing of rows || []) {
    const id = matchListingToNeighborhood(listing)
    if (!id || !wanted.has(id)) continue
    if (grouped[id].length >= MAX_LISTINGS_PER_NEIGHBORHOOD) continue
    grouped[id].push(listing)
  }
  return grouped
}

function allFilled(grouped, wanted) {
  for (const id of wanted) if ((grouped[id] || []).length < MAX_LISTINGS_PER_NEIGHBORHOOD) return false
  return true
}
