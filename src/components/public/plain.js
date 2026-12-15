// Cuna's copy uses no long dashes. A few stored labels still carry one (quiz
// options, neighborhood notes), so the public pages pass those words through
// this before showing them: "Remote [dash] no regular destination" becomes
// "Remote, no regular destination". A dash standing alone as "no answer"
// ("Parks: [dash]") becomes "not answered". Display only; nothing stored changes.
const LONE = /(^|:\s*)—(?=\s*(·|$))/g
const DASH = /\s*—\s*/g

export function plain(text) {
  return typeof text === 'string' ? text.replace(LONE, '$1not answered').replace(DASH, ', ') : text
}
