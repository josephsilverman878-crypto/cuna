// What a lead card calls the person who wrote in. Someone asking about a home
// for sale is a buyer, never a renter, and what they share is not a "rental"
// application. Pure, no imports (tests/listings-csv.test.mjs).
export function leadWords(listingType) {
  const sale = listingType === 'sale'
  return {
    who: sale ? 'Buyer' : 'Renter',
    application: sale ? 'Application (shared by the buyer)' : 'Rental application (shared by the renter)',
  }
}
