// "Delete my account" (58-delete-account.sql). The order is the point:
//
//   1. the word check            nothing leaves the browser on a wrong word
//   2. scheduled message emails  cancelled, best effort
//   3. the person's own files    removed through the Storage API. SQL cannot
//                                remove a stored file (Supabase refuses direct
//                                deletes on storage.objects), and once the
//                                account is gone nobody is left who may, so
//                                this happens FIRST and must fully succeed
//   4. delete_my_account()       the database function removes the sign-in
//                                and everything personal in one transaction.
//                                It refuses while any file is still stored
//   5. sign out, locally         the account no longer exists on the server
//
// If step 3 or 4 fails, nothing is signed out and the person is told what
// happened. Nothing here imports the Supabase client: the caller hands it in,
// so tests can hand in a fake (tests/delete-account.test.mjs).

export const CONFIRM_WORD = 'DELETE'

// The two buckets, and where a person's files live in each:
//   applications    <user id>/<file>                              (private)
//   listing-photos  <user id>/<listing id>/<file>
//                   <user id>/<listing id>/floorplans/<file>      (public)
// Both policies are keyed on the first folder being the person's own id
// (47-wave5-applications.sql; 58-delete-account.sql for listing photos).
export const FILE_BUCKETS = ['applications', 'listing-photos']

export const DELETE_MESSAGES = {
  word: 'Type DELETE in capital letters to confirm.',
  admin: 'This is an admin account, so it cannot be deleted in the app. Please write to hello@hellocuna.com.',
  signedOut: 'Please sign in again, then try once more.',
  files: 'We could not remove your stored files, so nothing was deleted. Please try again in a minute, or write to hello@hellocuna.com.',
  failed: 'We could not delete your account just now. Your account is still here. Please try again, or write to hello@hellocuna.com.',
  failedAfterFiles: 'Your photos and documents were removed, but the account itself could not be deleted yet. Please try again, or write to hello@hellocuna.com.',
  gone: 'This account is already deleted.',
  goodbye: 'Your account is deleted. Goodbye, and thank you for trying Cuna.',
}

// Exactly the word, capitals and all. A space before or after is forgiven
// (phone keyboards add one); anything else is not.
export function confirmWordOk(typed) {
  return typeof typed === 'string' && typed.trim() === CONFIRM_WORD
}

// What the database function said, in words for the person. The function
// marks each refusal with a short code in `hint`.
export function deleteErrorMessage(error, { filesRemoved = 0 } = {}) {
  const hint = error?.hint || ''
  if (hint === 'admin') return DELETE_MESSAGES.admin
  if (hint === 'confirm') return DELETE_MESSAGES.word
  if (hint === 'not_signed_in') return DELETE_MESSAGES.signedOut
  if (hint === 'files_remaining') return DELETE_MESSAGES.files
  if (hint === 'not_found') return DELETE_MESSAGES.gone
  return filesRemoved > 0 ? DELETE_MESSAGES.failedAfterFiles : DELETE_MESSAGES.failed
}

const PAGE = 100
const MAX_FILES = 5000

// Every file under <user id>/ in one bucket, folders walked to the bottom.
// The Storage API lists one folder at a time; an entry with no id is a folder.
export async function listOwnFiles(storage, bucket, userId) {
  const files = []
  const folders = [String(userId)]
  while (folders.length) {
    const folder = folders.shift()
    for (let offset = 0; ; offset += PAGE) {
      const { data, error } = await storage.from(bucket).list(folder, { limit: PAGE, offset, sortBy: { column: 'name', order: 'asc' } })
      if (error) return { files, error }
      const rows = data || []
      for (const row of rows) {
        if (!row?.name) continue
        if (row.id) files.push(`${folder}/${row.name}`)
        else folders.push(`${folder}/${row.name}`)
      }
      if (rows.length < PAGE || files.length > MAX_FILES) break
    }
    if (files.length > MAX_FILES) return { files, error: new Error('Too many files to remove in one go') }
  }
  return { files, error: null }
}

// Removes every file the person owns in both buckets, then looks again.
// Returns { removed, left, error }. `left` counts files still there after
// the removal: the Storage API answers a refused removal with an empty list
// and no error, so only a second look can tell.
export async function removeOwnFiles(storage, userId) {
  let removed = 0
  let left = 0
  for (const bucket of FILE_BUCKETS) {
    const first = await listOwnFiles(storage, bucket, userId)
    if (first.error) return { removed, left, error: first.error, bucket }
    for (let i = 0; i < first.files.length; i += PAGE) {
      const { data, error } = await storage.from(bucket).remove(first.files.slice(i, i + PAGE))
      if (error) return { removed, left, error, bucket }
      removed += (data || []).length
    }
    if (first.files.length) {
      const again = await listOwnFiles(storage, bucket, userId)
      if (again.error) return { removed, left, error: again.error, bucket }
      left += again.files.length
    }
  }
  return { removed, left, error: null, bucket: null }
}

// Things this browser kept for the account. The sign-in keys are cleared
// here too, in case the sign-out call could not finish.
const SESSION_KEYS = ['cuna_chat_tab', 'cuna_chat_search', 'cuna_chat_panel']
const LOCAL_KEYS = ['cuna_newtony_answers', 'cuna:commute-destination:v1']
export function clearLocalTraces({ local, session } = {}) {
  try { for (const k of SESSION_KEYS) session?.removeItem(k) } catch { /* private mode */ }
  try {
    for (const k of LOCAL_KEYS) local?.removeItem(k)
    const authKeys = []
    for (let i = 0; i < (local?.length || 0); i++) {
      const k = local.key(i) || ''
      if (/^sb-.*-auth-token/.test(k)) authKeys.push(k)
    }
    for (const k of authKeys) local.removeItem(k)
  } catch { /* private mode */ }
}

// Stops the "new message" email that may be waiting to go to this person
// (api/messages.js, action emails_off). Awaited, because the token stops
// working the moment the account is gone. A failure is not shown: at worst
// one email about a message already in their inbox still arrives.
export async function cancelMessageEmails({ supabase, fetchImpl }) {
  try {
    const { data } = await supabase.auth.getSession()
    const token = data?.session?.access_token
    if (!token || !fetchImpl) return false
    const resp = await fetchImpl('/api/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ action: 'emails_off' }),
    })
    return !!resp?.ok
  } catch {
    return false
  }
}

// Returns { ok, step, message, filesRemoved } and, when ok, signedOut.
//   step: 'word' | 'admin' | 'session' | 'files' | 'delete' | 'done'
export async function deleteAccount({ supabase, userId, typed, isAdmin = false, cancelEmails = null, local = null, session = null }) {
  if (!confirmWordOk(typed)) return { ok: false, step: 'word', message: DELETE_MESSAGES.word, filesRemoved: 0 }
  // The database refuses an admin too. Saying so here keeps their files in place.
  if (isAdmin) return { ok: false, step: 'admin', message: DELETE_MESSAGES.admin, filesRemoved: 0 }
  if (!supabase || !userId) return { ok: false, step: 'session', message: DELETE_MESSAGES.signedOut, filesRemoved: 0 }

  if (cancelEmails) { try { await cancelEmails() } catch { /* best effort */ } }

  let files
  try { files = await removeOwnFiles(supabase.storage, userId) } catch (err) { files = { removed: 0, left: 0, error: err } }
  if (files.error || files.left > 0) {
    console.error('Account deletion stopped at the files step:', files.bucket || '', files.error?.message || `${files.left} left`)
    return { ok: false, step: 'files', message: DELETE_MESSAGES.files, filesRemoved: files.removed || 0 }
  }

  let out
  try { out = await supabase.rpc('delete_my_account', { confirm: CONFIRM_WORD }) } catch (err) { out = { data: null, error: err } }
  if (out.error || out.data?.deleted !== true) {
    console.error('Account deletion failed:', out.error?.code || '', out.error?.message || 'no confirmation')
    return { ok: false, step: 'delete', message: deleteErrorMessage(out.error, { filesRemoved: files.removed }), filesRemoved: files.removed }
  }

  // The account is gone. Whatever happens below, the answer is "deleted".
  // scope 'local' ends the session in this browser without asking the server
  // to end one it no longer has.
  // signedOut false means the session is still in this tab's memory (the
  // stored keys are cleared either way): the caller should reload the page.
  let signedOut = false
  try { const { error } = await supabase.auth.signOut({ scope: 'local' }); signedOut = !error } catch { /* the keys are cleared below */ }
  clearLocalTraces({ local, session })
  return { ok: true, step: 'done', message: DELETE_MESSAGES.goodbye, filesRemoved: files.removed, signedOut }
}
