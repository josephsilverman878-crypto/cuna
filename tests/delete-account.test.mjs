// In-app account deletion: the decisions in src/lib/deleteAccount.js with a
// fake Supabase client (no network, no database, nothing deleted).
//   npm run test:account
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  CHECK_WORD, CONFIRM_WORD, DELETE_MESSAGES, FILE_BUCKETS, cancelMessageEmails, checkMayDelete, clearLocalTraces,
  confirmWordOk, deleteAccount, deleteErrorMessage, listOwnFiles, removeOwnFiles, ACCOUNT_DELETE_ON,
} from '../src/lib/deleteAccount.js'

const ME = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'

// A Supabase client that keeps files in memory the way the Storage API shows
// them (one folder per list call, folders have no id) and writes down every
// call in order. `check` answers the first call (any word but DELETE) the way
// the database does for an ordinary account: it refuses with the hint
// 'confirm'. `rpc` answers the real call.
const CONFIRM_REFUSAL = { data: null, error: { code: 'P0001', hint: 'confirm', message: 'Type DELETE in capital letters to confirm.' } }
function fakeSupabase({
  files = {}, removable = () => true, listError = null, removeError = null,
  check = async () => CONFIRM_REFUSAL,
  conversations = async () => ({ data: [], error: null }),
  rpc = async () => ({ data: { deleted: true, listings_removed: 0, listings_kept: 0, conversations_kept: 0 }, error: null }),
  signOut = async () => ({ error: null }), token = 'tok',
} = {}) {
  const calls = []
  const store = Object.fromEntries(FILE_BUCKETS.map(b => [b, new Set(files[b] || [])]))
  const client = {
    calls, store,
    storage: {
      from(bucket) {
        return {
          async list(folder, opts = {}) {
            calls.push(`list:${bucket}:${folder}`)
            if (listError && (!listError.bucket || listError.bucket === bucket)) return { data: null, error: listError }
            const prefix = folder + '/'
            const seen = new Map()
            for (const path of store[bucket]) {
              if (!path.startsWith(prefix)) continue
              const rest = path.slice(prefix.length)
              const slash = rest.indexOf('/')
              if (slash === -1) seen.set(rest, { name: rest, id: 'obj-' + path })
              else if (!seen.has(rest.slice(0, slash))) seen.set(rest.slice(0, slash), { name: rest.slice(0, slash), id: null })
            }
            const rows = [...seen.values()].sort((a, b) => a.name.localeCompare(b.name))
            const offset = opts.offset || 0
            return { data: rows.slice(offset, offset + (opts.limit || 100)), error: null }
          },
          async remove(paths) {
            calls.push(`remove:${bucket}:${paths.length}`)
            if (removeError) return { data: null, error: removeError }
            const gone = []
            for (const p of paths) if (store[bucket].has(p) && removable(bucket, p)) { store[bucket].delete(p); gone.push({ name: p }) }
            return { data: gone, error: null }
          },
        }
      },
    },
    async rpc(name, args) {
      calls.push(`rpc:${name}:${JSON.stringify(args)}`)
      if (name === 'my_conversations') return conversations()
      if (name === 'delete_my_account' && args?.confirm !== 'DELETE') return check(name, args)
      return rpc(name, args)
    },
    auth: {
      async getSession() { return { data: { session: token ? { access_token: token } : null } } },
      async signOut(opts) { calls.push(`signOut:${opts?.scope || 'global'}`); return signOut(opts) },
    },
  }
  return client
}

function fakeStorageArea(initial = {}) {
  const m = new Map(Object.entries(initial))
  return {
    get length() { return m.size },
    key(i) { return [...m.keys()][i] ?? null },
    getItem(k) { return m.has(k) ? m.get(k) : null },
    removeItem(k) { m.delete(k) },
    keys() { return [...m.keys()] },
  }
}

const RENTER_FILES = { applications: [`${ME}/1700-paystub.pdf`, `${ME}/1701-id.png`, `${OTHER}/1702-theirs.pdf`] }
const POSTER_FILES = {
  'listing-photos': [
    `${ME}/listing-a/1-0.jpg`, `${ME}/listing-a/1-1.jpg`, `${ME}/listing-a/floorplans/2-0.png`,
    `${ME}/listing-b/3-0.jpg`, `${OTHER}/listing-z/9-0.jpg`,
  ],
}

// ---------------------------------------------------------------- the word
test('the word must be DELETE, in capitals', () => {
  assert.equal(CONFIRM_WORD, 'DELETE')
  assert.equal(confirmWordOk('DELETE'), true)
  assert.equal(confirmWordOk(' DELETE '), true, 'a stray space from a phone keyboard is forgiven')
  for (const bad of ['delete', 'Delete', 'DELETE!', 'DELET', 'DELETE ME', 'D E L E T E', '', '   ', null, undefined, 6, {}, ['DELETE']]) {
    assert.equal(confirmWordOk(bad), false, String(bad))
  }
})

test('a wrong word stops before anything is touched', async () => {
  const db = fakeSupabase({ files: RENTER_FILES })
  const out = await deleteAccount({ supabase: db, userId: ME, typed: 'delete' })
  assert.deepEqual({ ok: out.ok, step: out.step, message: out.message }, { ok: false, step: 'word', message: DELETE_MESSAGES.word })
  assert.deepEqual(db.calls, [])
  assert.equal(db.store.applications.size, 3)
})

test('an admin is told why, and nothing is touched', async () => {
  const db = fakeSupabase({ files: RENTER_FILES })
  const out = await deleteAccount({ supabase: db, userId: ME, typed: 'DELETE', isAdmin: true })
  assert.equal(out.ok, false)
  assert.equal(out.step, 'admin')
  assert.match(out.message, /support@hellocuna\.com/)
  assert.deepEqual(db.calls, [])
})

test('no session: nothing is called', async () => {
  const db = fakeSupabase()
  const out = await deleteAccount({ supabase: db, userId: null, typed: 'DELETE' })
  assert.equal(out.step, 'session')
  assert.deepEqual(db.calls, [])
})

// ------------------------------------------ the database is asked first
test('the first call uses a word the database must refuse, never DELETE', () => {
  assert.notEqual(CHECK_WORD, CONFIRM_WORD)
  assert.equal(confirmWordOk(CHECK_WORD), false)
})

test('the function is not there yet (58 not applied): no file is touched', async () => {
  const missing = { data: null, error: { code: 'PGRST202', message: 'Could not find the function public.delete_my_account(confirm) in the schema cache' } }
  const db = fakeSupabase({ files: { ...RENTER_FILES, ...POSTER_FILES }, check: async () => missing, rpc: async () => missing })
  let emails = 0
  const out = await deleteAccount({ supabase: db, userId: ME, typed: 'DELETE', cancelEmails: async () => { emails++ } })
  assert.deepEqual({ ok: out.ok, step: out.step, message: out.message, filesRemoved: out.filesRemoved },
    { ok: false, step: 'check', message: DELETE_MESSAGES.unavailable, filesRemoved: 0 })
  assert.deepEqual(db.calls, [`rpc:delete_my_account:{"confirm":"${CHECK_WORD}"}`], 'one question, nothing else')
  assert.equal(emails, 0, 'no email is cancelled either')
  assert.equal(db.store.applications.size, 3)
  assert.equal(db.store['listing-photos'].size, 5)
  assert.doesNotMatch(out.message, /schema cache|function/i)
})

test('an admin whose profile did not load: the database says so before any file goes', async () => {
  const db = fakeSupabase({ files: RENTER_FILES, check: async () => ({ data: null, error: { code: 'P0001', hint: 'admin', message: 'x' } }) })
  const out = await deleteAccount({ supabase: db, userId: ME, typed: 'DELETE', isAdmin: false })
  assert.deepEqual({ ok: out.ok, step: out.step, message: out.message }, { ok: false, step: 'admin', message: DELETE_MESSAGES.admin })
  assert.equal(db.calls.length, 1)
  assert.equal(db.store.applications.size, 3)
  assert.equal(db.calls.some(c => c.startsWith('signOut')), false)
})

test('the first call is refused for another reason, fails or answers oddly: nothing is touched', async () => {
  const cases = [
    [async () => ({ data: null, error: { code: 'P0001', hint: 'not_signed_in' } }), DELETE_MESSAGES.signedOut],
    [async () => ({ data: null, error: { code: 'P0001', hint: 'not_found' } }), DELETE_MESSAGES.gone],
    [async () => ({ data: null, error: { code: 'P0001', hint: 'files_remaining' } }), DELETE_MESSAGES.unavailable],
    [async () => ({ data: null, error: { code: '42501', message: 'permission denied' } }), DELETE_MESSAGES.unavailable],
    [async () => { throw new TypeError('Failed to fetch') }, DELETE_MESSAGES.unavailable],
    [async () => ({ data: { deleted: true }, error: null }), DELETE_MESSAGES.unavailable],
    [async () => ({ data: null, error: null }), DELETE_MESSAGES.unavailable],
  ]
  for (const [check, message] of cases) {
    const db = fakeSupabase({ files: RENTER_FILES, check })
    const out = await deleteAccount({ supabase: db, userId: ME, typed: 'DELETE' })
    assert.equal(out.ok, false)
    assert.equal(out.step, 'check')
    assert.equal(out.message, message)
    assert.equal(db.calls.length, 1)
    assert.equal(db.store.applications.size, 3)
  }
})

test('checkMayDelete says yes only to the confirm refusal', async () => {
  assert.deepEqual(await checkMayDelete(fakeSupabase()), { ok: true, hint: 'confirm' })
  assert.equal((await checkMayDelete(fakeSupabase({ check: async () => ({ data: null, error: { hint: 'admin' } }) }))).ok, false)
})

// ------------------------------------------------------- order of operations
test('order: the question, emails, then files, then the function, then sign out', async () => {
  const db = fakeSupabase({ files: { ...RENTER_FILES, ...POSTER_FILES } })
  const order = []
  // The keep-your-place keys (src/lib/keepPlace.js, src/lib/chatCarry.js) go
  // with the account: the page to come back to, the "has had a sign-in"
  // flag, and a signed-out chat carried across sign-up.
  const local = fakeStorageArea({
    'sb-abc-auth-token': '{}', cuna_newtony_answers: '{}', cuna_keep_place: '{}', cuna_has_account: '1', cuna_chat_carry: '{}',
    'cuna:view-session': 'keep', other: 'keep',
  })
  const session = fakeStorageArea({ cuna_chat_tab: '{}', cuna_chat_search: '{}', unrelated: 'keep' })
  const out = await deleteAccount({
    supabase: db, userId: ME, typed: 'DELETE', local, session,
    cancelEmails: async () => { order.push('emails'); db.calls.push('emails') },
  })
  assert.equal(out.ok, true)
  assert.equal(out.step, 'done')
  assert.equal(out.signedOut, true)
  assert.equal(out.message, DELETE_MESSAGES.goodbye)
  assert.equal(out.filesRemoved, 6)

  const first = kind => db.calls.findIndex(c => c.startsWith(kind))
  const last = kind => db.calls.map(c => c.startsWith(kind)).lastIndexOf(true)
  const real = 'rpc:delete_my_account:{"confirm":"DELETE"}'
  assert.equal(db.calls[0], `rpc:delete_my_account:{"confirm":"${CHECK_WORD}"}`, 'the database is asked before anything else')
  assert.equal(first('emails'), 1, 'then scheduled emails are cancelled')
  assert.ok(first('emails') < first('list:'))
  assert.ok(last('list:') < first(real), 'every file call comes before the function')
  assert.ok(last('remove:') < first(real))
  assert.ok(first(real) < first('signOut:'), 'sign out comes last')
  assert.deepEqual(db.calls.filter(c => c.startsWith('rpc:')), [`rpc:delete_my_account:{"confirm":"${CHECK_WORD}"}`, real])
  assert.equal(db.calls[first('signOut:')], 'signOut:local', 'a local sign-out: the server no longer has the session')

  // Only this person's files went.
  assert.deepEqual([...db.store.applications], [`${OTHER}/1702-theirs.pdf`])
  assert.deepEqual([...db.store['listing-photos']], [`${OTHER}/listing-z/9-0.jpg`])
  // This browser forgets the account; unrelated keys stay.
  assert.deepEqual(local.keys().sort(), ['cuna:view-session', 'other'])
  assert.deepEqual(session.keys(), ['unrelated'])
})

test('the typed word is never what is sent: the function always gets DELETE', async () => {
  const db = fakeSupabase()
  await deleteAccount({ supabase: db, userId: ME, typed: '  DELETE ' })
  assert.ok(db.calls.includes('rpc:delete_my_account:{"confirm":"DELETE"}'))
  assert.equal(db.calls.some(c => c.includes('  DELETE ')), false)
})

test('no files at all: straight to the function', async () => {
  const db = fakeSupabase()
  const out = await deleteAccount({ supabase: db, userId: ME, typed: 'DELETE' })
  assert.equal(out.ok, true)
  assert.equal(out.filesRemoved, 0)
  assert.equal(db.calls.filter(c => c.startsWith('remove:')).length, 0)
})

// ------------------------------------------------------------------- failure
test('the function fails: nothing is signed out and the person is told', async () => {
  const db = fakeSupabase({ rpc: async () => ({ data: null, error: { code: '57014', message: 'canceling statement due to statement timeout' } }) })
  const local = fakeStorageArea({ 'sb-abc-auth-token': '{}' })
  const out = await deleteAccount({ supabase: db, userId: ME, typed: 'DELETE', local })
  assert.equal(out.ok, false)
  assert.equal(out.step, 'delete')
  assert.equal(out.message, DELETE_MESSAGES.failed)
  assert.equal(db.calls.some(c => c.startsWith('signOut')), false)
  assert.deepEqual(local.keys(), ['sb-abc-auth-token'], 'the stored session is left alone')
  assert.doesNotMatch(out.message, /statement timeout/, 'a database fault is never shown raw')
})

test('the function throws (offline): same answer, still signed in', async () => {
  const db = fakeSupabase({ rpc: async () => { throw new TypeError('Failed to fetch') } })
  const out = await deleteAccount({ supabase: db, userId: ME, typed: 'DELETE' })
  assert.equal(out.ok, false)
  assert.equal(out.step, 'delete')
  assert.equal(db.calls.some(c => c.startsWith('signOut')), false)
})

test('the function answers without "deleted": not treated as success', async () => {
  for (const data of [null, {}, { deleted: false }, 'ok']) {
    const db = fakeSupabase({ rpc: async () => ({ data, error: null }) })
    const out = await deleteAccount({ supabase: db, userId: ME, typed: 'DELETE' })
    assert.equal(out.ok, false, JSON.stringify(data))
    assert.equal(db.calls.some(c => c.startsWith('signOut')), false)
  }
})

test('files were removed but the function failed: the message says so', async () => {
  const db = fakeSupabase({ files: RENTER_FILES, rpc: async () => ({ data: null, error: { code: 'XX000', message: 'boom' } }) })
  const out = await deleteAccount({ supabase: db, userId: ME, typed: 'DELETE' })
  assert.equal(out.ok, false)
  assert.equal(out.filesRemoved, 2)
  assert.equal(out.message, DELETE_MESSAGES.failedAfterFiles)
})

test('a file cannot be removed: stop before the function, nothing deleted', async () => {
  // What the Storage API does without a DELETE policy: no error, nothing removed.
  const db = fakeSupabase({ files: POSTER_FILES, removable: bucket => bucket !== 'listing-photos' })
  const out = await deleteAccount({ supabase: db, userId: ME, typed: 'DELETE' })
  assert.equal(out.ok, false)
  assert.equal(out.step, 'files')
  assert.equal(out.message, DELETE_MESSAGES.files)
  assert.equal(db.calls.includes('rpc:delete_my_account:{"confirm":"DELETE"}'), false, 'the function is never called')
  assert.equal(db.calls.some(c => c.startsWith('signOut')), false)
  assert.equal(db.store['listing-photos'].size, 5)
})

test('some files went and some would not: the person is not told "nothing was deleted"', async () => {
  // The first bucket empties, the second refuses.
  const db = fakeSupabase({ files: { ...RENTER_FILES, ...POSTER_FILES }, removable: bucket => bucket !== 'listing-photos' })
  const out = await deleteAccount({ supabase: db, userId: ME, typed: 'DELETE' })
  assert.deepEqual({ ok: out.ok, step: out.step, filesRemoved: out.filesRemoved }, { ok: false, step: 'files', filesRemoved: 2 })
  assert.equal(out.message, DELETE_MESSAGES.filesPartial)
  assert.doesNotMatch(out.message, /nothing was deleted/)
  assert.match(out.message, /your account is still here/)
  assert.equal(db.calls.includes('rpc:delete_my_account:{"confirm":"DELETE"}'), false, 'the function is never called')
  assert.equal(db.calls.some(c => c.startsWith('signOut')), false)
  assert.deepEqual([...db.store.applications], [`${OTHER}/1702-theirs.pdf`], 'the first bucket really is empty')
})

test('the second bucket cannot even be listed after the first was emptied: same honest message', async () => {
  const db = fakeSupabase({ files: { ...RENTER_FILES, ...POSTER_FILES }, listError: { bucket: 'listing-photos', message: 'storage is down' } })
  const out = await deleteAccount({ supabase: db, userId: ME, typed: 'DELETE' })
  assert.equal(out.step, 'files')
  assert.equal(out.filesRemoved, 2)
  assert.equal(out.message, DELETE_MESSAGES.filesPartial)
})

test('only part of one folder went: same honest message', async () => {
  const db = fakeSupabase({ files: POSTER_FILES, removable: (b, p) => !p.includes('floorplans') })
  const out = await deleteAccount({ supabase: db, userId: ME, typed: 'DELETE' })
  assert.equal(out.filesRemoved, 3)
  assert.equal(out.message, DELETE_MESSAGES.filesPartial)
})

test('the database still finds files after some were removed: honest message too', () => {
  assert.equal(deleteErrorMessage({ code: 'P0001', hint: 'files_remaining' }, { filesRemoved: 4 }), DELETE_MESSAGES.filesPartial)
})

test('listing or removing errors: stop before the function', async () => {
  for (const over of [{ listError: { message: 'storage is down' } }, { removeError: { message: 'storage is down' } }]) {
    const db = fakeSupabase({ files: RENTER_FILES, ...over })
    const out = await deleteAccount({ supabase: db, userId: ME, typed: 'DELETE' })
    assert.equal(out.step, 'files')
    assert.equal(out.message, DELETE_MESSAGES.files, 'nothing had been removed, so "nothing was deleted" is true')
    assert.equal(db.calls.includes('rpc:delete_my_account:{"confirm":"DELETE"}'), false)
  }
})

test('cancelling emails fails: deletion carries on', async () => {
  const db = fakeSupabase()
  const out = await deleteAccount({ supabase: db, userId: ME, typed: 'DELETE', cancelEmails: async () => { throw new Error('503') } })
  assert.equal(out.ok, true)
})

test('sign-out fails after the account is gone: still a success, stored session cleared, caller reloads', async () => {
  for (const signOut of [async () => ({ error: { message: 'network' } }), async () => { throw new Error('network') }]) {
    const db = fakeSupabase({ signOut })
    const local = fakeStorageArea({ 'sb-abc-auth-token': '{}', 'sb-abc-auth-token-code-verifier': 'x' })
    const out = await deleteAccount({ supabase: db, userId: ME, typed: 'DELETE', local })
    assert.equal(out.ok, true)
    assert.equal(out.signedOut, false)
    assert.deepEqual(local.keys(), [])
  }
})

// ------------------------------------------------------ what the person reads
test('refusals from the database become plain sentences', () => {
  assert.equal(deleteErrorMessage({ code: 'P0001', hint: 'admin', message: 'x' }), DELETE_MESSAGES.admin)
  assert.equal(deleteErrorMessage({ code: 'P0001', hint: 'confirm' }), DELETE_MESSAGES.word)
  assert.equal(deleteErrorMessage({ code: 'P0001', hint: 'not_signed_in' }), DELETE_MESSAGES.signedOut)
  assert.equal(deleteErrorMessage({ code: 'P0001', hint: 'files_remaining' }), DELETE_MESSAGES.files)
  assert.equal(deleteErrorMessage({ code: 'P0001', hint: 'not_found' }), DELETE_MESSAGES.gone)
  assert.equal(deleteErrorMessage({ code: 'PGRST202', message: 'Could not find the function' }), DELETE_MESSAGES.failed)
  assert.equal(deleteErrorMessage(null), DELETE_MESSAGES.failed)
  assert.equal(deleteErrorMessage(undefined, { filesRemoved: 3 }), DELETE_MESSAGES.failedAfterFiles)
})

test('copy rules: no em dashes, the address to write to, nothing technical', () => {
  for (const [key, text] of Object.entries(DELETE_MESSAGES)) {
    assert.doesNotMatch(text, /[—–]/, key)
    assert.doesNotMatch(text, /supabase|rpc|sql|storage api|null|undefined/i, key)
  }
  for (const key of ['admin', 'unavailable', 'files', 'filesPartial', 'failed', 'failedAfterFiles']) assert.match(DELETE_MESSAGES[key], /support@hellocuna\.com/, key)
  const card = readFileSync(new URL('../src/components/DeleteAccountCard.jsx', import.meta.url), 'utf8')
  assert.doesNotMatch(card, /[—–]/)
  assert.match(card, /Messages you sent stay visible to the other person, shown as from Deleted user\./)
  assert.match(card, /This cannot be undone\./)
  // A draft listing's photos kept in this browser go with the account, once it is really gone.
  assert.ok(card.indexOf('if (!out.ok)') > 0 && card.indexOf('if (!out.ok)') < card.indexOf('await clearAllPhotoDrafts(browserPhotoStore())'))
  assert.match(card, /De-listed/, 'a poster is told a listing other people used stays, De-listed')
  assert.doesNotMatch(card, /\b(broker|agent) Cuna\b|Cuna is (a|your) (broker|agent)/i)
  assert.doesNotMatch(card, /Cuna's assistant/)
})

// --------------------------------------------------------------- the files
test('listOwnFiles walks folders and stays inside the person\'s own folder', async () => {
  const db = fakeSupabase({ files: POSTER_FILES })
  const out = await listOwnFiles(db.storage, 'listing-photos', ME)
  assert.equal(out.error, null)
  assert.deepEqual(out.files.sort(), [
    `${ME}/listing-a/1-0.jpg`, `${ME}/listing-a/1-1.jpg`, `${ME}/listing-a/floorplans/2-0.png`, `${ME}/listing-b/3-0.jpg`,
  ])
  assert.ok(db.calls.every(c => c.startsWith(`list:listing-photos:${ME}`)), 'never lists above the own folder')
})

test('listOwnFiles pages through a long folder', async () => {
  const many = Array.from({ length: 250 }, (_, i) => `${ME}/${String(i).padStart(4, '0')}.pdf`)
  const db = fakeSupabase({ files: { applications: many } })
  const out = await listOwnFiles(db.storage, 'applications', ME)
  assert.equal(out.files.length, 250)
  assert.equal(db.calls.length, 3)
})

test('removeOwnFiles removes in batches and looks again', async () => {
  const many = Array.from({ length: 250 }, (_, i) => `${ME}/${String(i).padStart(4, '0')}.pdf`)
  const db = fakeSupabase({ files: { applications: many, 'listing-photos': POSTER_FILES['listing-photos'] } })
  const out = await removeOwnFiles(db.storage, ME)
  assert.deepEqual({ removed: out.removed, left: out.left, error: out.error }, { removed: 254, left: 0, error: null })
  assert.deepEqual(db.calls.filter(c => c.startsWith('remove:')), ['remove:applications:100', 'remove:applications:100', 'remove:applications:50', 'remove:listing-photos:4'])
})

test('removeOwnFiles reports what is left when the service removes only some', async () => {
  const db = fakeSupabase({ files: POSTER_FILES, removable: (b, p) => !p.includes('floorplans') })
  const out = await removeOwnFiles(db.storage, ME)
  assert.equal(out.removed, 3)
  assert.equal(out.left, 1)
})

// ------------------------------------------------------------ local traces
test('clearLocalTraces tolerates a browser with storage blocked', () => {
  const blocked = { get length() { throw new Error('denied') }, key() { throw new Error('denied') }, removeItem() { throw new Error('denied') } }
  assert.doesNotThrow(() => clearLocalTraces({ local: blocked, session: blocked }))
  assert.doesNotThrow(() => clearLocalTraces())
})

// ------------------------------------------------------- scheduled emails
test('cancelMessageEmails posts emails_off with the session token, and never throws', async () => {
  const sent = []
  const ok = await cancelMessageEmails({ supabase: fakeSupabase({ token: 'abc' }), fetchImpl: async (url, init) => { sent.push({ url, init }); return { ok: true } } })
  assert.equal(ok, true)
  assert.equal(sent[0].url, '/api/messages')
  assert.equal(sent[0].init.headers.Authorization, 'Bearer abc')
  assert.deepEqual(JSON.parse(sent[0].init.body), { action: 'emails_off' })
  assert.equal(sent.length, 1, 'no conversations, nothing more to cancel')
  assert.equal(await cancelMessageEmails({ supabase: fakeSupabase({ token: null }), fetchImpl: async () => ({ ok: true }) }), false)
  assert.equal(await cancelMessageEmails({ supabase: fakeSupabase(), fetchImpl: async () => { throw new Error('offline') } }), false)
})

test('cancelMessageEmails also stops emails about this person\'s own messages, one conversation at a time', async () => {
  const convs = [{ id: 'c1' }, { id: 'c2', closed: true }, { id: 'c3', other_deleted: true }, { id: null }, null,
    ...Array.from({ length: 7 }, (_, i) => ({ id: 'd' + i }))]
  const sent = []
  const db = fakeSupabase({ conversations: async () => ({ data: convs, error: null }) })
  const ok = await cancelMessageEmails({ supabase: db, fetchImpl: async (url, init) => { sent.push(JSON.parse(init.body)); return { ok: true } } })
  assert.equal(ok, true)
  assert.deepEqual(sent[0], { action: 'emails_off' })
  assert.deepEqual(sent.slice(1).map(b => b.action), Array(9).fill('closed'), 'the existing "closed" action, no new one')
  assert.deepEqual(sent.slice(1).map(b => b.conversationId).sort(), ['c1', 'c2', 'd0', 'd1', 'd2', 'd3', 'd4', 'd5', 'd6'],
    'a conversation whose other person is gone has nobody to email')
})

test('cancelMessageEmails: a conversation list that fails or a refused call is not fatal', async () => {
  const broken = fakeSupabase({ conversations: async () => { throw new Error('offline') } })
  assert.equal(await cancelMessageEmails({ supabase: broken, fetchImpl: async () => ({ ok: true }) }), true)
  const db = fakeSupabase({ conversations: async () => ({ data: [{ id: 'c1' }], error: null }) })
  const out = await cancelMessageEmails({ supabase: db, fetchImpl: async (url, init) => ({ ok: JSON.parse(init.body).action !== 'closed' }) })
  assert.equal(out, false)
})

// ------------------------------------------------------------- the SQL side
test('the lib and the database function agree on the name, the argument and the word', () => {
  const lib = readFileSync(new URL('../src/lib/deleteAccount.js', import.meta.url), 'utf8')
  assert.match(lib, /rpc\('delete_my_account', \{ confirm: CONFIRM_WORD \}\)/)
  assert.match(lib, /rpc\('delete_my_account', \{ confirm: CHECK_WORD \}\)/)
  // The check must come before the first storage call in deleteAccount().
  const body = lib.slice(lib.indexOf('export async function deleteAccount('))
  assert.ok(body.indexOf('checkMayDelete(supabase)') > 0 && body.indexOf('checkMayDelete(supabase)') < body.indexOf('removeOwnFiles('))
  assert.deepEqual(FILE_BUCKETS, ['applications', 'listing-photos'])
})

// ------------------------------------------------------------- the switch
test('the feature ships off: one browser flag gates the card and the policy wording', () => {
  const src = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')
  assert.equal(ACCOUNT_DELETE_ON, false, 'off under plain Node, where no flag is set')
  assert.match(src('src/lib/deleteAccount.js'), /ACCOUNT_DELETE_ON = String\(ENV\.VITE_ACCOUNT_DELETE_ENABLED \|\| ''\) === 'true'/)

  // Profile: the card is the last thing on the page and only with the flag.
  const profile = src('src/pages/Profile.jsx')
  assert.equal(profile.match(/<DeleteAccountCard \/>/g).length, 1)
  assert.match(profile, /\{ACCOUNT_DELETE_ON && <DeleteAccountCard \/>\}/)
  // The card is the last piece of `endExtras`, and `endExtras` is drawn after
  // Sign out as the last thing on the page: at the end of a renter's "More
  // settings", and in the open for a poster.
  const card = profile.indexOf('<DeleteAccountCard />')
  for (const before of ['<ShowTipsAgain />', '<InstallButton']) {
    assert.ok(profile.indexOf(before) > 0 && profile.indexOf(before) < card, before + ' comes before the card')
  }
  const extras = profile.slice(profile.indexOf('const endExtras = ('), profile.indexOf('return (\n    <div className="ac-page">'))
  assert.match(extras, /\{ACCOUNT_DELETE_ON && <DeleteAccountCard \/>\}\n    <\/>\n  \)\s*$/, 'nothing follows the card')
  const page = profile.slice(profile.indexOf('<div className="ac-page">'))
  const signOut = page.indexOf('icon={LogOut} onClick={leave}>Sign out<')
  assert.ok(signOut > 0)
  assert.deepEqual([...page.matchAll(/\{endExtras\}|\) : endExtras\}/g)].map(m => m.index > signOut), [true, true], 'both places come after Sign out')
  assert.match(page, /\{phoneCard\}\s*\{moreCards\}\s*\{endExtras\}\s*<\/div>\s*<\/details>\s*\) : endExtras\}\s*<\/div>\s*<\/div>\s*<\/div>\s*\)\s*\}\s*$/, 'and nothing is drawn after them')

  // Privacy and Terms: both wordings are there, chosen by the same flag.
  const privacy = src('src/pages/Privacy.jsx')
  const terms = src('src/pages/Terms.jsx')
  for (const page of [privacy, terms]) assert.match(page, /import \{ ACCOUNT_DELETE_ON as DEL \} from '\.\.\/lib\/deleteAccount'/)
  assert.match(privacy, /<strong>Delete it\.<\/strong> Email us from the address on your account and ask\./)
  assert.match(privacy, /<strong>Delete your account\.<\/strong> Open Profile \(for a Renter, under More settings\) and choose "Delete my account"\./)
  assert.match(terms, /you may request deletion of your account and associated data by emailing/)
  assert.match(terms, /in Profile \(for a Renter, under More settings\), "Delete my account"/)
  assert.equal((privacy.match(/\{DEL\b/g) || []).length, 12, 'Privacy: 12 places')
  assert.equal((terms.match(/\{DEL\b/g) || []).length, 3, 'Terms: 3 places')
})
