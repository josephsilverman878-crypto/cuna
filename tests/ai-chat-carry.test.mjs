import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import {
  CARRY_KEY, CARRY_MAX_MESSAGES, CARRY_MAX_AGE_MS, isCarryPath, carryable, writeCarry, readCarry, clearCarry, dropCarry, takeCarryPanel, claimCarry,
} from '../src/lib/chatCarry.js'

// Signing up keeps the chat. A signed-out chat lives in the browser tab; the
// link in a confirmation email opens a new tab. So once a visitor opens a
// sign-in or sign-up page, a copy is kept in this browser for up to 24
// hours (src/lib/chatCarry.js). These are its rules, run on a fake storage.
// What this cannot show: a real browser, two real tabs, a real sign-up.
// npm run test:ai

const read = (p) => readFileSync(fileURLToPath(new URL('../' + p, import.meta.url)), 'utf8')
const CHAT = read('src/lib/chat.js')
const CONTEXT = read('src/context/ChatContext.jsx')
const VIEW = read('src/components/chat/ChatView.jsx')
const LAUNCHER = read('src/components/chat/AskCunaLauncher.jsx')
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

test('one key, 24 hours, 60 messages, and only on the way to an account', () => {
  assert.equal(CARRY_KEY, 'cuna_chat_carry')
  assert.equal(CARRY_MAX_AGE_MS, 24 * HOUR)
  assert.equal(CARRY_MAX_MESSAGES, 60)
  for (const p of ['/login', '/register', '/register/pro', '/auth/confirm', '/login/']) assert.equal(isCarryPath(p), true, p)
  for (const p of ['/', '/ask', '/feed', '/listing/1', '/auth/callback', '/registered', '/loginx', '', undefined]) assert.equal(isCarryPath(p), false, String(p))
})

test('only finished messages are kept: nothing half-written, no error notice, the last 60', () => {
  const list = [...MSGS, { id: 'm3', role: 'assistant', content: 'half', streaming: true }, { id: 'm4', role: 'assistant', content: 'Could not answer', error: true }, { id: 'm5', role: 'assistant', content: '', cards: [] }]
  assert.deepEqual(carryable(list).map(m => m.id), ['m1', 'm2'])
  const long = Array.from({ length: 75 }, (_, i) => ({ id: 'x' + i, role: i % 2 ? 'assistant' : 'user', content: 'line ' + i }))
  assert.equal(carryable(long).length, 60)
  assert.equal(carryable(long)[0].id, 'x15')
  assert.deepEqual(carryable(null), [])
})

test('written and read back: the messages with their cards, the time, whether the panel was open', () => {
  const s = fakeStorage()
  const kept = writeCarry(s, MSGS, { now: T0, panel: true })
  assert.equal(kept.at, T0); assert.equal(typeof kept.id, 'string'); assert.ok(kept.id.length >= 8)
  assert.deepEqual([...s.data.keys()], [CARRY_KEY])
  const back = readCarry(s, T0 + HOUR)
  assert.deepEqual(back.messages, MSGS)
  assert.equal(back.panel, true); assert.equal(back.id, kept.id); assert.equal(back.at, T0)
  // The same chat carried again keeps its id.
  assert.equal(writeCarry(s, MSGS, { now: T0 + 5, id: kept.id }).id, kept.id)
  // An empty chat writes nothing, and no storage is no error.
  assert.equal(writeCarry(fakeStorage(), [], { now: T0 }), null)
  assert.equal(writeCarry(null, MSGS, { now: T0 }), null)
  assert.equal(readCarry(null), null)
  // A browser that refuses to store (private mode, full) breaks nothing.
  const full = { getItem: () => null, setItem() { throw new Error('quota') }, removeItem() {} }
  assert.equal(writeCarry(full, MSGS, { now: T0 }), null)
})

test('it runs out after 24 hours, and an old or broken copy is removed when it is looked at', () => {
  const s = fakeStorage()
  writeCarry(s, MSGS, { now: T0 })
  assert.ok(readCarry(s, T0 + 24 * HOUR - 1))
  assert.equal(readCarry(s, T0 + 24 * HOUR), null)
  assert.equal(s.data.has(CARRY_KEY), false, 'the old copy is gone, not just ignored')
  // A copy dated in the future is not trusted.
  writeCarry(s, MSGS, { now: T0 + HOUR })
  assert.equal(readCarry(s, T0), null)
  // Not JSON, or JSON of the wrong shape: nothing comes back and nothing throws.
  for (const junk of ['{', '"text"', '[]', '{"at":"yesterday","messages":[1]}', '{"at":' + T0 + ',"messages":[]}']) {
    assert.equal(readCarry(fakeStorage({ [CARRY_KEY]: junk }), T0 + 1), null, junk)
  }
})

test('"New chat" and deleting an account remove it', () => {
  const s = fakeStorage()
  writeCarry(s, MSGS, { now: T0 })
  dropCarry(s, T0 + 1)
  assert.equal(s.data.has(CARRY_KEY), false)
  writeCarry(s, MSGS, { now: T0 })
  clearCarry(s)
  assert.equal(s.data.has(CARRY_KEY), false)
  assert.doesNotThrow(() => { clearCarry(null); dropCarry(null) })
  // ChatContext: New chat clears the tab's copy and the carried one, for a visitor.
  assert.match(CONTEXT, /if \(!userId\) \{ clearTabChat\(\); dropCarriedChat\(\); carriedId\.current = null \}/)
  // Account deletion clears the key by name (src/lib/deleteAccount.js).
  assert.match(read('src/lib/deleteAccount.js'), /'cuna_chat_carry'/)
})

test('the panel opens again once', () => {
  const s = fakeStorage()
  writeCarry(s, MSGS, { now: T0, panel: true })
  assert.equal(takeCarryPanel(s, T0 + 1), true)
  assert.equal(takeCarryPanel(s, T0 + 2), false)
  assert.deepEqual(readCarry(s, T0 + 3).messages, MSGS, 'the chat itself is still there')
  const closed = fakeStorage()
  writeCarry(closed, MSGS, { now: T0 })
  assert.equal(takeCarryPanel(closed, T0 + 1), false)
  assert.equal(takeCarryPanel(fakeStorage(), T0), false)
})

test('two tabs, one chat: only the first one to save it does; the copy is removed and the note left holds no chat', () => {
  const s = fakeStorage()
  const { id } = writeCarry(s, MSGS, { now: T0 })
  // The tab the email's link opened saves it.
  assert.equal(claimCarry(s, id, T0 + 60_000), true)
  assert.equal(readCarry(s, T0 + 60_001), null, 'the chat is no longer in the browser\'s storage')
  const note = JSON.parse(s.getItem(CARRY_KEY))
  assert.deepEqual(note, { at: T0 + 60_000, taken: id })
  assert.doesNotMatch(s.getItem(CARRY_KEY), /Tribeca|messages|content/)
  // The tab left on "Check your email" is told not to save it again.
  assert.equal(claimCarry(s, id, T0 + 61_000), false)
  // The note runs out with the same 24 hours.
  assert.equal(claimCarry(s, id, T0 + 60_000 + 24 * HOUR), true)
  // A chat that was never carried, an empty slot, or a different chat in the slot: go ahead, and leave the slot alone.
  assert.equal(claimCarry(fakeStorage(), id, T0), true)
  assert.equal(claimCarry(s, '', T0), true)
  assert.equal(claimCarry(null, id, T0), true)
  const other = fakeStorage()
  const theirs = writeCarry(other, MSGS, { now: T0 })
  assert.equal(claimCarry(other, 'someone-elses-id', T0 + 1), true)
  assert.equal(readCarry(other, T0 + 2).id, theirs.id)
  // New chat does not erase the note (it holds no chat), so the other tab can still tell.
  const t = fakeStorage()
  const mine = writeCarry(t, MSGS, { now: T0 })
  claimCarry(t, mine.id, T0 + 1)
  dropCarry(t, T0 + 2)
  assert.equal(claimCarry(t, mine.id, T0 + 3), false)
})

test('wired in: the tab\'s copy first, the carried copy second; written only on a sign-in or sign-up page, only for a visitor', () => {
  // loadTabChat: sessionStorage first, then the carried copy.
  const load = CHAT.slice(CHAT.indexOf('export function loadTabChat()'), CHAT.indexOf('export function saveTabChat'))
  assert.ok(load.indexOf('sessionStorage.getItem(TAB_KEY)') < load.indexOf('readCarry(local())'))
  assert.match(CHAT, /import \{ writeCarry, readCarry, dropCarry, claimCarry, takeCarryPanel \} from '\.\/chatCarry\.js'/)
  // The copy is written from one place, behind three conditions.
  assert.match(CONTEXT, /if \(!CHAT_ENABLED \|\| userId \|\| !isCarryPath\(pathname\)\) return\n\s+const id = carryTabChat\(messagesRef\.current, \{ panel: panelOpen, id: carriedId\.current \|\| '' \}\)/)
  assert.equal(CONTEXT.match(/carryTabChat\(/g).length, 2, 'once on the way in, once to put it back if saving failed')
  // Saving into the account: ask first, drop this tab's copy if another tab saved it, put it back on a failure.
  assert.match(CONTEXT, /if \(!claimCarriedChat\(id\)\) \{\n\s+clearTabChat\(\); carriedId\.current = null\n\s+update\(\(\) => \[\]\)\n\s+return\n\s+\}/)
  assert.match(CONTEXT, /if \(error \|\| !data\) \{ [^}]*putBack\(\); return \}/)
  assert.match(CONTEXT, /if \(res\.error\) \{ [^}]*putBack\(\); return \}/)
  // The file itself never talks to a server, and reads no flag.
  assert.doesNotMatch(CARRY_SRC.replace(/\/\/.*$/gm, ''), /fetch\(|supabase|import\.meta|XMLHttpRequest|sendBeacon/)
  assert.doesNotMatch(CARRY_SRC, /^import /m)
  // The panel: the tab's flag, or the carried copy, each once.
  assert.match(LAUNCHER, /if \(chat\?\.enabled && takeCarriedPanel\(\)\) reopen = true/)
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
