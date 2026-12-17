// Agent verification, server side. One route, signed in only:
//
//   POST /api/verify  { action, ... }
//     license_claim     { license_number }   check my license with New York State
//     work_email_send   { email }            send a code to my brokerage address
//     work_email_check  { code }             here is the code I got
//     review_request                         have a person at Cuna check me
//     admin_decide      { profile_id, decision, reason }   admin: approve or refuse
//
// Off unless POSTER_VERIFY_ENABLED=true: then every request gets 404 before
// the body, the token or the database is read. The decisions are in
// _verify.js, the database calls and the State lookup in _verify-store.js,
// the emails in _verify-email.js, the counting in the database
// (60-verify-agents.sql). Nothing here logs an email address or a code.

import { handleVerify } from './_verify.js'
import { makeState, makeStore } from './_verify-store.js'
import { makeMailer } from './_verify-email.js'

export default function handler(req, res) {
  return handleVerify(req, res, { store: makeStore, state: makeState, mailer: makeMailer })
}
