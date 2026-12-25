// What a person reads when a database call fails. Pure: no network, no
// database, no browser, so it runs under plain Node.
//
// The rule: never put Postgres or PostgREST text on screen ("new row violates
// row-level security policy"). Cuna's own database functions raise sentences
// written for people (SQLSTATE P0001, e.g. "You can keep up to 20 saved
// searches."), and those are shown as they are. Everything else becomes the
// caller's plain fallback, which should say what did not happen and what to
// do next. The caller still logs the real error with console.error.
import { serverRiskMessage } from './listingRisk.js'
import { cunaWords } from './cunaWords.js'

// The unique index listings_one_live_per_address_idx refuses a second
// Active / In-contract listing at the same address line (unit included).
export function isDuplicateAddressError(error) {
  return error?.code === '23505' && /listings_one_live_per_address_idx/.test(error.message || '')
}

export const DUPLICATE_ADDRESS_MESSAGE =
  'A live Cuna already exists for this address and unit. If it is yours, edit that one.'

export const SAVED_SEARCH_LIMIT_MESSAGE = 'You already have 20 saved searches. Remove one under Saved first.'

export const NETWORK_MESSAGE = 'Could not reach Cuna. Check your connection and try again.'

export function isSavedSearchLimitError(error) {
  return /20 saved searches/i.test(String(error?.message || ''))
}

function isNetworkError(error) {
  return /failed to fetch|networkerror|load failed/i.test(String(error?.message || ''))
}

export function friendlyDbError(error, fallback) {
  if (!error) return fallback
  if (isNetworkError(error)) return NETWORK_MESSAGE
  if (isDuplicateAddressError(error)) return DUPLICATE_ADDRESS_MESSAGE
  if (isSavedSearchLimitError(error)) return SAVED_SEARCH_LIMIT_MESSAGE
  const risk = serverRiskMessage(error)
  if (risk) return risk
  // A sentence Cuna's own SQL raised for people to read. The database still
  // writes "listing"; cunaWords() shows it as "Cuna" and leaves quoted names
  // (a saved search) and everything else as written.
  if (error.code === 'P0001' && error.message && !/^(STOP|ABORT)\b/.test(error.message)) return cunaWords(error.message)
  // A sentence Cuna's own browser code threw (`throw new Error('...')`).
  // Supabase's errors carry a code or their own name (PostgrestError,
  // StorageError, AuthApiError), so they never pass here. A few places wrap
  // raw database text in a plain Error (RequestTour.jsx,
  // AskQuestion.jsx): do not route those through here
  // without first changing them to throw a sentence written for people.
  if (error instanceof Error && error.name === 'Error' && !error.code && error.message) return error.message
  return fallback
}

// One answer for "the status did not change", on the Dashboard, the Team
// tab and Edit listing alike.
export const STATUS_CHANGE_FALLBACK = 'The status did not change. Check your connection and try again.'
export function statusChangeError(error) {
  return friendlyDbError(error, STATUS_CHANGE_FALLBACK)
}

// Saving a search: the same answer from the feed, the chat, the classic
// assistant box and the neighborhood guide.
export function savedSearchError(error) {
  return friendlyDbError(error, "The search didn't save. Try again.")
}
