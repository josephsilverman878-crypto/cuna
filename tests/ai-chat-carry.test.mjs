import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import {
  CARRY_KEY, CARRY_MAX_MESSAGES, CARRY_MAX_AGE_MS, carryable, carryEmail, writeCarry, readCarry, clearCarry, dropCarry, claimCarry,
} from '../src/lib/chatCarry.js'

// Signing up keeps the chat. A signed-out chat lives in the browser tab; the
// link in a confirmation email opens a new tab. So when a visitor with a
// chat creates an account, a copy stamped with the email address they typed
// is kept in this browser for up to 24 hours (src/lib/chatCarry.js), and
// only that account, signed in, gets it back. These are its rules, run on a
// fake storage.
// What this cannot show: a real browser, two real tabs, a real sign-up.
// npm run test:ai

const read = (p) => readFileSync(fileURLToPath(new URL('../' + p, import.meta.url)), 'utf8')
const CHAT = read('src/lib/chat.js')
const CONTEXT = read('src/context/ChatContext.jsx')
const VIEW = read('src/components/chat/ChatView.jsx')
const LAUNCHER = read('src/components/chat/AskCunaLauncher.jsx')
const REGISTER = read('src/pages/Register.jsx')
const CARRY_SRC = read('src/lib/chatCarry.js')

function fakeStorage(start = {}) {
  const data = new Map(Object.entries(start))
  return {
    data,
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => { data.set(k, String(v)) },
    removeItem: (k) => { data.delete(k) },
  }
}
const T0 = Date.UTC(2026, 11, 17, 15, 0, 0)
const HOUR = 60 * 60 * 1000
const MSGS = [
  { id: 'm1', role: 'user', content: '2 bed with a doorman in Tribeca' },
  { id: 'm2', role: 'assistant', content: 'Cuna has no listing that matches right now.', cards: [{ type: 'action', action: 'save_search', auto: true, search: { filters: { beds_min: '2' }, neighborhoods: [] } }], context: 'A "Get an alert" card was shown' },
]

const A = 'a@example.com'
const B = 'b@example.com'

test('one key, 24 hours, 60 messages', () => {
  assert.equal(CARRY_KEY, 'cuna_chat_carry')
  assert.equal(CARRY_MAX_AGE_MS, 24 * HOUR)
  assert.equal(CARRY_MAX_MESSAGES, 60)
  assert.equal(carryEmail('  A@Example.COM '), A)
  assert.equal(carryEmail(null), '')
})

test('only finished messages are kept: nothing half-written, no error notice, the last 60', () => {
  const list = [...MSGS, { id: 'm3', role: 'assistant', content: 'half', streaming: true }, { id: 'm4', role: 'assistant', content: 'Could not answer', error: true }, { id: 'm5', role: 'assistant', content: '', cards: [] }]
  assert.deepEqual(carryable(list).map(m => m.id), ['m1', 'm2'])
  const long = Array.from({ length: 75 }, (_, i) => ({ id: 'x' + i, role: i % 2 ? 'assistant' : 'user', content: 'line ' + i }))
  assert.equal(carryable(long).length, 60)
  assert.equal(carryable(long)[0].id, 'x15')
  assert.deepEqual(carryable(null), [])
})

// The bug this replaces: the copy was written when a sign-in page was merely
// opened, belonged to nobody, and any new tab read it. On a shared browser
// the next person saw the last person's chat and it was saved into THEIR
// account when they signed in.
test('a carried chat is for one account: another account and a signed-out tab get nothing', () => {
  const s = fakeStorage()
  const kept = writeCarry(s, [{ id: 'm1', role: 'user', content: '2 bed near my office at 1 Main St, budget $9,000' }], { now: T0, email: 'A@Example.com' })
  assert.ok(kept)
  // 23 hours later, a fresh tab.
  assert.equal(readCarry(s, { now: T0 + 23 * HOUR }), null, 'signed out: nothing')
  assert.equal(readCarry(s, { email: '', now: T0 + 23 * HOUR }), null)
  assert.equal(readCarry(s, { email: B, now: T0 + 23 * HOUR }), null, 'another account: nothing')
  assert.ok(s.data.has(CARRY_KEY), 'and it is left for the person it belongs to')
  assert.equal(readCarry(s, { email: ' a@EXAMPLE.com', now: T0 + 23 * HOUR }).messages[0].content, '2 bed near my office at 1 Main St, budget $9,000')
  // No address typed, no copy: a copy nobody can be matched to is never written.
  const none = fakeStorage()
  assert.equal(writeCarry(none, MSGS, { now: T0 }), null)
  assert.equal(writeCarry(none, MSGS, { now: T0, email: '   ' }), null)
  assert.equal(none.data.size, 0)
  // A copy from before this rule (no stamp) is read by nobody.
  const old = fakeStorage({ [CARRY_KEY]: JSON.stringify({ id: 'old12345', at: T0, messages: MSGS, panel: false }) })
  assert.equal(readCarry(old, { email: A, now: T0 + 1 }), null)
  assert.equal(readCarry(old, { now: T0 + 1 }), null)
})

test('written and read back: the messages with their cards, the time, whether the panel was open', () => {
  const s = fakeStorage()
  const kept = writeCarry(s, MSGS, { now: T0, panel: true, email: A })
  assert.equal(kept.at, T0); assert.equal(typeof kept.id, 'string'); assert.ok(kept.id.length >= 8)
  assert.deepEqual([...s.data.keys()], [CARRY_KEY])
  const back = readCarry(s, { email: A, now: T0 + HOUR })
  assert.deepEqual(back.messages, MSGS)
  assert.equal(back.panel, true); assert.equal(back.id, kept.id); assert.equal(back.at, T0)
  // The same chat carried again keeps its id.
  assert.equal(writeCarry(s, MSGS, { now: T0 + 5, id: kept.id, email: A }).id, kept.id)
  // An empty chat writes nothing, and no storage is no error.
  assert.equal(writeCarry(fakeStorage(), [], { now: T0, email: A }), null)
  assert.equal(writeCarry(null, MSGS, { now: T0, email: A }), null)
  assert.equal(readCarry(null, { email: A }), null)
  // A browser that refuses to store (private mode, full) breaks nothing.
  const full = { getItem: () => null, setItem() { throw new Error('quota') }, removeItem() {} }
  assert.equal(writeCarry(full, MSGS, { now: T0, email: A }), null)
})

test('it runs out after 24 hours, and an old or broken copy is removed when it is looked at', () => {
  const s = fakeStorage()
  writeCarry(s, MSGS, { now: T0, email: A })
  assert.ok(readCarry(s, { email: A, now: T0 + 24 * HOUR - 1 }))
  assert.equal(readCarry(s, { email: A, now: T0 + 24 * HOUR }), null)
  assert.equal(s.data.has(CARRY_KEY), false, 'the old copy is gone, not just ignored')
  // Anyone opening Cuna after the 24 hours removes it, signed in or not.
  writeCarry(s, MSGS, { now: T0, email: A })
  assert.equal(readCarry(s, { now: T0 + 25 * HOUR }), null)
  assert.equal(s.data.has(CARRY_KEY), false)
  // A copy dated in the future is not trusted.
  writeCarry(s, MSGS, { now: T0 + HOUR, email: A })
  assert.equal(readCarry(s, { email: A, now: T0 }), null)
  // Not JSON, or JSON of the wrong shape: nothing comes back and nothing throws.
  for (const junk of ['{', '"text"', '[]', '{"at":"yesterday","messages":[1]}', '{"at":' + T0 + ',"messages":[]}']) {
    assert.equal(readCarry(fakeStorage({ [CARRY_KEY]: junk }), { email: A, now: T0 + 1 }), null, junk)
  }
})

test('"New chat", signing out and deleting an account remove it, whoever it was for', () => {
  const s = fakeStorage()
  writeCarry(s, MSGS, { now: T0, email: A })
  dropCarry(s, T0 + 1)
  assert.equal(s.data.has(CARRY_KEY), false)
  writeCarry(s, MSGS, { now: T0, email: A })
  clearCarry(s)
  assert.equal(s.data.has(CARRY_KEY), false)
  assert.doesNotThrow(() => { clearCarry(null); dropCarry(null) })
  // ChatContext: New chat clears the tab's copy and the carried one, for a visitor.
  assert.match(CONTEXT, /if \(!userId\) \{ clearTabChat\(\); dropCarriedChat\(\); carriedId\.current = null \}/)
  // ChatContext: sign-out drops it too.
  assert.match(CONTEXT, /if \(importedFor\.current\) \{ setMessages\(\[\]\); setChatId\(null\); dropCarriedChat\(\); carriedId\.current = null \}/)
  // Account deletion clears the key by name (src/lib/deleteAccount.js).
  assert.match(read('src/lib/deleteAccount.js'), /'cuna_chat_carry'/)
})

test('two tabs, one chat: only the first one to save it does; the copy is removed and the note left holds no chat', () => {
  const s = fakeStorage()
  const { id } = writeCarry(s, MSGS, { now: T0, email: A })
  // The tab the email's link opened saves it.
  assert.equal(claimCarry(s, id, T0 + 60_000), true)
  assert.equal(readCarry(s, { email: A, now: T0 + 60_001 }), null, 'the chat is no longer in the browser\'s storage')
  const note = JSON.parse(s.getItem(CARRY_KEY))
  assert.deepEqual(note, { at: T0 + 60_000, taken: id })
  assert.doesNotMatch(s.getItem(CARRY_KEY), /Tribeca|messages|content|example\.com/)
  // The tab left on "Check your email" is told not to save it again.
  assert.equal(claimCarry(s, id, T0 + 61_000), false)
  // The note runs out with the same 24 hours.
  assert.equal(claimCarry(s, id, T0 + 60_000 + 24 * HOUR), true)
  // A chat that was never carried, an empty slot, or a different chat in the slot: go ahead, and leave the slot alone.
  assert.equal(claimCarry(fakeStorage(), id, T0), true)
  assert.equal(claimCarry(s, '', T0), true)
  assert.equal(claimCarry(null, id, T0), true)
  const other = fakeStorage()
  const theirs = writeCarry(other, MSGS, { now: T0, email: A })
  assert.equal(claimCarry(other, 'someone-elses-id', T0 + 1), true)
  assert.equal(readCarry(other, { email: A, now: T0 + 2 }).id, theirs.id)
  // New chat does not erase the note (it holds no chat), so the other tab can still tell.
  const t = fakeStorage()
  const mine = writeCarry(t, MSGS, { now: T0, email: A })
  claimCarry(t, mine.id, T0 + 1)
  dropCarry(t, T0 + 2)
  assert.equal(claimCarry(t, mine.id, T0 + 3), false)
})

test('wired in: a tab opens with its own chat only; the copy is written by the sign-up form and read by the matching account', () => {
  // loadTabChat: sessionStorage, and never the carried copy.
  const load = CHAT.slice(CHAT.indexOf('export function loadTabChat()'), CHAT.indexOf('export function saveTabChat'))
  assert.match(load, /sessionStorage\.getItem\(TAB_KEY\)/)
  assert.doesNotMatch(load, /readCarry|local\(\)|localStorage/)
  assert.match(CHAT, /import \{ writeCarry, readCarry, dropCarry, claimCarry \} from '\.\/chatCarry\.js'/)
  assert.match(CHAT, /export function readCarriedChat\(email\) \{ return readCarry\(local\(\), \{ email \}\) \}/)
  // Opening a sign-in or sign-up page writes nothing: no path rule is left.
  assert.doesNotMatch(CONTEXT + CARRY_SRC + CHAT, /isCarryPath|CARRY_PATHS/)
  // Written from the sign-up form, once a confirmation email is on its way, with the address typed.
  assert.match(REGISTER, /if \(!data\?\.session\) \{ chat\?\.keepForSignUp\?\.\(form\.email\); setConfirmEmail\(form\.email\); return \}/)
  assert.match(CONTEXT, /const keepForSignUp = useCallback\(\(email\) => \{\n\s+if \(!CHAT_ENABLED \|\| userId\) return\n\s+const id = carryTabChat\(messagesRef\.current, \{ panel: panelOpen, id: carriedId\.current \|\| '', email \}\)/)
  assert.equal(CONTEXT.match(/carryTabChat\(/g).length, 2, 'once from the sign-up form, once to put it back if saving failed')
  // Read only inside the signed-in branch, with the account's own address.
  assert.equal((CONTEXT + LAUNCHER).match(/readCarriedChat\(/g).length, 1)
  assert.match(CONTEXT, /const email = user\?\.email \|\| ''/)
  const signedIn = CONTEXT.slice(CONTEXT.indexOf('importedFor.current = userId'))
  assert.match(signedIn, /if \(carried\.length === 0\) \{\n\s+const mine = readCarriedChat\(email\)\n\s+if \(!mine\) return/)
  // Saving into the account: ask first, drop this tab's copy if another tab saved it, put it back on a failure.
  assert.match(CONTEXT, /if \(!claimCarriedChat\(id\)\) \{\n\s+clearTabChat\(\); carriedId\.current = null\n\s+update\(\(\) => \[\]\)\n\s+return\n\s+\}/)
  assert.match(CONTEXT, /if \(error \|\| !data\) \{ [^}]*putBack\(\); return \}/)
  assert.match(CONTEXT, /if \(res\.error\) \{ [^}]*putBack\(\); return \}/)
  // The file itself never talks to a server, and reads no flag.
  assert.doesNotMatch(CARRY_SRC.replace(/\/\/.*$/gm, ''), /fetch\(|supabase|import\.meta|XMLHttpRequest|sendBeacon/)
  assert.doesNotMatch(CARRY_SRC, /^import /m)
  // The panel: the tab's own flag in the launcher; the carried copy opens it when the chat is taken.
  assert.doesNotMatch(LAUNCHER, /takeCarriedPanel/)
  assert.match(CONTEXT, /if \(mine\.panel\) setPanelOpen\(true\)/)
  // Back from signing up, the chat scrolls to the newest confirmation card that still waits.
  assert.match(VIEW, /querySelectorAll\('\[data-ck-pending\]'\)/)
  assert.match(VIEW, /if \(!returned \|\| !signedIn \|\| jumped\.current\) return/)
})

test('the empty chat and the limit notices: no label above the greeting, a free account for a visitor, no sparkle', () => {
  assert.doesNotMatch(VIEW, /ck-eyebrow|Sparkles|Sign in for more|Sign in to save this chat/)
  assert.match(VIEW, /'Where would you like to live\?'/)
  assert.match(VIEW, /'Say it in your own words\. Cuna searches its listings and the web\.'/)
  assert.match(VIEW, /<Button size="sm" onClick=\{onSignIn\}>Create a free account<\/Button>/)
  assert.doesNotMatch(read('src/pages/AskCuna.jsx'), /Find the space where you belong/)
  const css = read('src/styles/chat.css')
  assert.doesNotMatch(css, /\.ck-eyebrow|text-transform: uppercase|letter-spacing/)
  for (const f of ['src/components/AiLabel.jsx', 'src/components/DraftDescription.jsx', 'src/pages/WhatCunaDoes.jsx', 'src/components/chat/ChatCards.jsx']) assert.doesNotMatch(read(f), /Sparkles/, f)
  // The Privacy page quotes the usage bar's words, so they stay.
  assert.match(read('src/components/AiUsage.jsx'), /\{percent\}% of today's AI used/)
})
