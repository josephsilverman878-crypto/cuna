// Ask Cuna: the fixed sentences the server adds to an answer, and the labels
// the cards use. Pure text, no imports, so the server (api/_chat*.js) and the
// browser read the same words from one place.
//
// None of these go through the model. That matters for ADVISORY_LINES: they
// name the thing Cuna will not rate ("how safe an area is"), which the
// fair-housing scan rightly stops in anything the model writes. They never
// rate, rank or describe a place or the people in it.

// One line for a request that mixes something Cuna cannot advise on with
// something it can search for. Shown once, after the results.
export const ADVISORY_LINES = {
  safety: "I can't rate how safe an area is, but I can filter by doorman building, floor, or distance to the subway if that helps.",
  people: "I can't describe who lives in an area, but I can filter by price, size, building features, or distance to the subway if that helps.",
  suits: "I can't say who a home or an area suits, but I can filter by bedrooms, laundry, elevator, or outdoor space if that helps.",
  schools: "I can't rate schools, but I can show the public schools and the school district for an area if that helps.",
  area: "I can't rank areas as good or bad, but I can compare them on price, subway lines, and commute if that helps.",
}
// When several were asked at once, the first of these that applies is the
// one line shown.
export const ADVISORY_ORDER = ['safety', 'people', 'suits', 'schools', 'area']

// Under a group of web link cards.
export const WEB_AVAILABILITY = "Cuna found these on other sites and can't confirm they're still available."
// On a web link card whose source gives no date.
export const DATE_NOT_SHOWN = 'Date not shown'
// On a web link card whose price Cuna could not confirm from the page's own
// title or cited passages: no price is shown, only where to see it.
export const PRICE_ON_SITE = (site) => 'See the price on ' + (String(site || '').trim() || 'the other site')

// "Ask if it's still available" on a web link card: the message the
// confirmation card opens with. The person can edit it; nothing is sent
// until they tap Send.
export const ASK_AVAILABLE_LABEL = "Ask if it's still available"
export const ASK_AVAILABLE_MESSAGE = 'Hi, I found this home through Cuna. Is it still available? If so, when could I see it?'

// The starter prompt, and the line for the "What can Cuna do?" page.
export const FOUND_ELSEWHERE_LINE = 'Found a place somewhere else? Tell Cuna the address and it will reach the agent for you.'
export const FOUND_ELSEWHERE_STARTER = 'I found a place on another site. Can you reach the agent for me?'
// What Cuna says when messaging agents on other sites is switched off.
export const FOUND_ELSEWHERE_OFF = "Cuna can't reach agents on other sites yet."

// The last resort: a button that opens StreetEasy in the person's own
// browser. Cuna fetches nothing from StreetEasy; it is only a link.
export const STREETEASY_LABEL = 'Search this on StreetEasy'
