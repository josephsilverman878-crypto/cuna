// Cuna's copy uses no long dashes. A few stored labels still carry one (quiz
// options, neighborhood notes), so the public pages pass those words through
// this before showing them: "Remote [dash] no regular destination" becomes
// "Remote, no regular destination". Display only; nothing stored changes.
const DASH = /\s*—\s*/g

export function plain(text) {
  return typeof text === 'string' ? text.replace(DASH, ', ') : text
}
