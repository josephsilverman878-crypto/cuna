// The saved search inside Ask Cuna, the browser half: what the browser sends
// (never a preference), the line at the top of a chat with Edit and Start
// fresh, the "Save this to your profile?" card and the one signed-out line.
// Source checks, pure calls, and the card drawn for real on the server with
// stand-ins. No network, no database, no model, and no browser: what a tap
// does on screen, and how the strip looks, is NOT shown by this file.
//   node --test tests/ai-chat-prefs-ui.test.mjs      (npm run test:ai)
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { prefsFromSearch, prefsLine } from '../src/lib/searchPrefs.js'

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')
const CHAT = read('src/lib/chat.js')
const CONTEXT = read('src/context/ChatContext.jsx')
const VIEW = read('src/components/chat/ChatView.jsx')
const CARDS = read('src/components/chat/ChatCards.jsx')
const CSS = read('src/styles/chat.css')

// The text from one marker up to the next one (both must be there).
function between(src, from, to) {
  const a = src.indexOf(from)
  assert.ok(a >= 0, `not found: ${from}`)
  const b = src.indexOf(to, a + from.length)
  assert.ok(b > a, `not found after it: ${to}`)
  return src.slice(a, b)
}
const count = (src, text) => src.split(text).length - 1

const STREAM = between(CHAT, 'export async function streamChat(', '\nexport async function fetchSavedSearch(')
const FETCH = between(CHAT, 'export async function fetchSavedSearch(', '\nexport function titleFrom(')
const RUN = between(CONTEXT, 'const run = useCallback(', 'const send = useCallback(')
const PREFS_CARD = between(CARDS, 'function PrefsCard(', '// ---------------------------------------------------------------- posters')
const STRIP = between(VIEW, 'const show = ', 'const composer = (')

// ---------------------------------------------------------------- what the browser sends

test('streamChat sends messages, listing_id and use_profile, and nothing else', () => {
  assert.match(STREAM, /export async function streamChat\(\{ messages, listingId, useProfile = true, signal, onEvent \}\)/)
  assert.equal(count(STREAM, 'JSON.stringify('), 1)
  const body = STREAM.match(/JSON\.stringify\(\{([^}]*)\}\)/)[1]
  const keys = body.split(',').map(part => part.trim().split(':')[0].trim())
  assert.deepEqual(keys, ['messages', 'listing_id', 'use_profile'])
  // It can only switch the saved search OFF: never `true`, never a value.
  assert.ok(STREAM.includes('use_profile: useProfile === false ? false : undefined'))
  assert.doesNotMatch(STREAM, /use_profile:\s*true/)
  for (const word of ['prefs', 'saved_search', 'filters', 'budget', 'search_state', 'neighborhood']) {
    assert.ok(!body.includes(word), `the chat request must not carry "${word}"`)
  }
})

test('use_profile is left out of the request unless it is false', () => {
  // The same expression the file uses, run for real.
  const bodyOf = (useProfile = true) => JSON.parse(JSON.stringify({ messages: [], listing_id: undefined, use_profile: useProfile === false ? false : undefined }))
  assert.deepEqual(bodyOf(), { messages: [] })
  assert.deepEqual(bodyOf(true), { messages: [] })
  assert.deepEqual(bodyOf(false), { messages: [], use_profile: false })
})

test('fetchSavedSearch asks the server, sends only the action, and reads "on" strictly', () => {
  assert.equal(count(FETCH, 'JSON.stringify('), 1)
  assert.ok(FETCH.includes("body: JSON.stringify({ action: 'saved_search' })"))
  // No preference in a request body.
  const sent = FETCH.match(/JSON\.stringify\(\{([^}]*)\}\)/)[1]
  assert.ok(!sent.includes('prefs:'))
  assert.ok(!sent.includes('use_profile'))
  assert.ok(FETCH.includes("fetch('/api/chat'"))
  // Off without the chat, off without a sign-in (before any request), off on any failure.
  assert.ok(FETCH.includes('if (!CHAT_ENABLED) return off'))
  assert.ok(FETCH.indexOf('if (!auth.Authorization) return off') < FETCH.indexOf('fetch('))
  assert.ok(FETCH.indexOf('if (!auth.Authorization) return off') > 0)
  assert.ok(FETCH.includes('if (body?.ok === true && body.on === true) return { on: true, prefs: body.prefs || null }'))
  assert.match(FETCH, /catch \{\s*return off\s*\}/)
  assert.ok(FETCH.includes("const off = { on: false, prefs: null }"))
  // There is no browser switch for this: the server is asked.
  assert.ok(!CHAT.includes('VITE_AI_CHAT_PROFILE'))
  assert.ok(!CHAT.includes('CHAT_PROFILE_ENABLED'))
})

// ---------------------------------------------------------------- the shared chat state

test('ChatContext hands out the six names', () => {
  const value = between(CONTEXT, 'const value = useMemo(() => ({', 'return <ChatContext.Provider')
  const [object, deps] = value.split('}), [')
  for (const name of ['prefs', 'profileOn', 'profileMode', 'loadPrefs', 'setProfileMode', 'askAbout']) {
    assert.match(object, new RegExp(`[\\s,]${name},`), `${name} is in the value`)
    assert.match(deps, new RegExp(`[\\s,]${name},`), `${name} is in the dependency list`)
  }
})

test('run() reads the mode from a ref, and a browser preference is never sent', () => {
  assert.ok(RUN.includes("useProfile: modeRef.current === 'saved'"))
  assert.ok(!RUN.includes('profileMode'), 'run must not read the state: a message sent in the same tick would carry the old mode')
  const setMode = between(CONTEXT, 'const setProfileMode = useCallback(', 'const loadPrefs = useCallback(')
  assert.ok(setMode.indexOf('modeRef.current = next') < setMode.indexOf('setMode(next)'))
  // Only the three modes; anything else is 'saved'.
  assert.ok(setMode.includes("mode === 'fresh' || mode === 'search' ? mode : 'saved'"))
  // The call to the server names no preference.
  const call = between(RUN, 'await streamChat({', 'onEvent:')
  assert.doesNotMatch(call, /prefs/)
})

test('the profile event corrects the line; a second visitor card is dropped', () => {
  assert.ok(RUN.includes("e.t === 'profile'"))
  assert.ok(RUN.includes('if (e.used) setPrefs(e.prefs || null)'))
  assert.ok(RUN.includes("else if (modeRef.current === 'saved') setPrefs(null)"))
  assert.ok(RUN.includes("e.card?.type === 'prefs' && e.card.visitor === true"))
  assert.ok(RUN.includes("messagesRef.current.some(m => (m.cards || []).some(c => c?.type === 'prefs'))"))
  assert.ok(RUN.includes('if (!again) patch('))
})

test('a reopened chat drops the action card and the prefs card', () => {
  // The first filter is pinned by tests/ai-chat-cards and listings-visitor.
  assert.ok(CONTEXT.includes("cards: (m.cards || []).filter(c => c?.type !== 'action')"))
  assert.ok(CONTEXT.includes("cards: (m.cards || []).filter(c => c?.type !== 'action').filter(c => c?.type !== 'prefs')"))
})

test('a new chat, a reopened chat, a removed chat and sign-out go back to the saved search', () => {
  const newChat = between(CONTEXT, 'const newChat = useCallback(', 'const openChat = useCallback(')
  const openChat = between(CONTEXT, 'const openChat = useCallback(', 'const renameChat = useCallback(')
  const removeChat = between(CONTEXT, 'const removeChat = useCallback(', 'const removeAllChats = useCallback(')
  const removeAll = between(CONTEXT, 'const removeAllChats = useCallback(', 'const addFolder = useCallback(')
  for (const part of [newChat, openChat, removeChat, removeAll]) assert.ok(part.includes("setProfileMode('saved')"))
  const signOut = between(CONTEXT, 'if (!userId) {\n      // Signed out: nothing of the last person stays', 'if (importedFor.current === userId) return')
  assert.ok(signOut.includes("setPrefs(null); setProfileOn(false); setProfileMode('saved')"))
})

test('askAbout: the mode first, then the message into the CURRENT chat', () => {
  const ask = between(CONTEXT, 'const askAbout = useCallback(', 'const stop = useCallback(')
  assert.ok(ask.indexOf("setProfileMode('search')") > 0)
  assert.ok(ask.indexOf("setProfileMode('search')") < ask.indexOf('send(text'))
  assert.ok(!ask.includes('newChat'), 'a signed-out chat must not be thrown away')
  assert.ok(!ask.includes('update(() => [])'))
})

test('loadPrefs: one request at a time, "off" remembered for the account, nothing at app start', () => {
  const load = between(CONTEXT, 'const loadPrefs = useCallback(', '// Signed out: the tab keeps the chat')
  assert.ok(load.includes('if (!CHAT_ENABLED || !userId || isPoster) return'))
  assert.ok(load.includes('if (!force && prefsOffFor.current === userId) return'))
  assert.ok(load.includes('if (!force && prefsAsk.current) return prefsAsk.current'))
  assert.ok(load.includes('prefsOffFor.current = answer.on ? null : userId'))
  assert.equal(count(load, 'fetchSavedSearch('), 1)
  // Only its definition is in the provider: the chat screen calls it.
  assert.equal(count(CONTEXT, 'loadPrefs('), 0)
  assert.equal(count(CONTEXT, 'fetchSavedSearch('), 1)
})

test('ChatContext stays out of the cards and the chat screen (the first download)', () => {
  assert.doesNotMatch(CONTEXT, /from '[^']*\/(ChatCards|ChatView)'/)
  assert.doesNotMatch(CONTEXT, /searchPrefs/)
})

// ---------------------------------------------------------------- the line at the top

test('ChatView: the strip, its exact words and its two places', () => {
  for (const text of [
    'Start fresh', 'Edit', 'Use my saved search',
    'Starting fresh. Your saved search is not used in this chat.',
    'Asking about the search you opened. Your saved search is not used in this chat.',
    'prefsLine(', 'role="status"', '/feed?filters=1', '<span>This chat is not saved.</span>',
  ]) assert.ok(VIEW.includes(text), `ChatView holds: ${text}`)
  // The line itself is never typed here: it is built from what the server said.
  assert.ok(!VIEW.includes('Using your saved search'))
  assert.ok(STRIP.includes('prefsLine(chat.prefs)'))
  assert.match(STRIP, /className=\{'ck-prefs' \+ [^}]+\} role="status"/)
  assert.equal(count(STRIP, '<Button variant="text" size="sm"'), 3)
  // Empty chat: under the sub-heading, above the composer. Running chat:
  // the first child of .ck-view, above the scroller.
  assert.match(VIEW, /<p className="ck-hello-sub">\{helloSub\}<\/p>\n\s+\{prefsStrip\}\n\s+\{composer\}/)
  assert.match(VIEW, /<div className=\{`ck-view ck-\$\{variant\}`\}>\n\s+\{prefsStrip\}\n\s+<div className="ck-scroll"/)
  assert.equal(count(VIEW, '{prefsStrip}'), 2)
})

test('ChatView: the strip shows only when the server said it uses a saved search', () => {
  const show = STRIP.split('\n')[0]
  for (const part of ['profileOn', "role === 'renter'", '!context', 'prefs']) assert.ok(show.includes(part), `the condition names ${part}`)
  assert.equal(show, "const show = chat.profileOn && role === 'renter' && !context && chat.prefs")
  assert.ok(STRIP.includes('const prefsStrip = show && usingLine ? ('))
  // Edit leaves the chat for Browse; Start fresh and back only set the mode.
  assert.ok(STRIP.includes("const editSearch = () => { chat.closePanel(); navigate('/feed?filters=1') }"))
  assert.ok(STRIP.includes("onClick={() => chat.setProfileMode('fresh')}>Start fresh</Button>"))
  assert.ok(STRIP.includes("onClick={() => chat.setProfileMode('saved')}>Use my saved search</Button>"))
  // Nothing is written or deleted from this file.
  assert.ok(!VIEW.includes('supabase'))
  assert.ok(!VIEW.includes('saveSearch'))
})

test('ChatView asks for the saved search only for a signed-in renter', () => {
  assert.ok(VIEW.includes("useEffect(() => { if (signedIn && role === 'renter') loadPrefs() }, [signedIn, role, loadPrefs])"))
  assert.equal(count(VIEW, 'loadPrefs()'), 1)
})

test('ChatView: the sign-up hint steps aside for "Sign up to save this search."', () => {
  assert.ok(VIEW.includes("const newestHasPrefs = Boolean(newest?.cards?.some(c => c?.type === 'prefs' && !c.dismissed && !c.done))"))
  assert.ok(VIEW.includes('{!loadingChat && !signedIn && !busy && messages.length >= 2 && !newestHasPrefs && ('))
})

test('the line at the top is built from the server\'s prefs with Group B\'s labels', () => {
  const prefs = prefsFromSearch({ filters: { beds_min: 2, beds_max: 2, price_max: 4500 }, neighborhoods: [{ id: 'h-ps', name: 'Park Slope' }] })
  assert.equal(prefsLine(prefs), 'Using your saved search: 2 bed, up to $4,500, Park Slope')
  assert.equal(prefsLine(null), '')
})

// ---------------------------------------------------------------- the card

test('ChatCards: the exact words of "Save this to your profile?"', () => {
  for (const text of [
    'Save this to your profile?', 'Not now', 'Saved to your profile.',
    'Saved to your profile. These neighborhoods replace the area you drew on the map.',
    'That did not save. Please try again.', 'Your profile is not set up yet.', 'Sign up to save this search.',
    'Browse and Ask Cuna start from it next time. Agents and owners never see it.',
    'Browse starts from it next time. Agents and owners never see it.',
    'cuna:search-saved', 'saveSearchPrefs(', 'Finish your profile',
  ]) assert.ok(PREFS_CARD.includes(text), `PrefsCard holds: ${text}`)
  assert.ok(PREFS_CARD.includes('>Save</Button>'))
  assert.ok(CARDS.includes("if (card.type === 'prefs') return <PrefsCard card={card} onChange={onChange} />"))
  assert.ok(CARDS.includes("import { prefsFromSearch, prefsLine } from '../../lib/searchPrefs'"))
})

test('PrefsCard writes only through saveSearchPrefs, and only on the tap', () => {
  for (const banned of ['logAiAction', 'supabase.from(', 'createSavedSearch', 'supabase.', '.upsert(', '.insert(', '.update(', 'setLiked']) {
    assert.ok(!PREFS_CARD.includes(banned), `PrefsCard must not hold ${banned}`)
  }
  assert.equal(count(PREFS_CARD, 'saveSearchPrefs('), 1)
  // The one call sits inside save(), which only the Save button runs.
  const save = between(PREFS_CARD, 'async function save() {', 'const summary = ')
  assert.ok(save.includes('const res = await saveSearchPrefs(user.id, card.search)'))
  assert.ok(save.indexOf('if (working) return') < save.indexOf('saveSearchPrefs('), 'a double tap is guarded')
  assert.equal(count(PREFS_CARD, 'onClick={save}'), 1)
  assert.equal(count(PREFS_CARD, 'save()'), 1, 'save is never called on its own (only declared)')
  assert.ok(PREFS_CARD.includes("onClick={() => onChange({ dismissed: true })}>Not now</Button>"))
})

test('PrefsCard never says "Saved" over a write that failed or changed no row', () => {
  const save = between(PREFS_CARD, 'async function save() {', 'const summary = ')
  const failed = save.indexOf('if (res.error)')
  const noRow = save.indexOf('if (res.noRow) { setNoRow(true); return }')
  const done = save.indexOf('onChange({ done:')
  assert.ok(failed > 0 && noRow > failed && done > noRow)
  assert.ok(between(save, 'if (res.error)', 'if (res.noRow)').includes('return'))
  assert.equal(count(save, 'onChange('), 1)
  // After a real save: Browse is told, the top line is asked again.
  assert.ok(save.includes("window.dispatchEvent(new CustomEvent('cuna:search-saved', { detail: { state: res.state } }))"))
  assert.ok(save.includes('chat.loadPrefs?.(true)'))
  assert.ok(save.indexOf('cuna:search-saved') > noRow)
  // The log line names a code or a message, never the search or the row.
  assert.doesNotMatch(save, /console\.\w+\([^)]*card\.search/)
})

test('PrefsCard: signed out is one line, decided by the live sign-in, not by the card', () => {
  assert.ok(!PREFS_CARD.includes('card.visitor'))
  const out = between(PREFS_CARD, 'if (!user) {', 'if (profile && profile.role')
  assert.match(out, /<div className="ck-save-hint">\s*<Button variant="text" size="sm" onClick=\{join\}>Sign up to save this search\.<\/Button>\s*<\/div>/)
  assert.equal(count(out, '<Button'), 1)
  assert.ok(!out.includes('<p'))
  assert.ok(PREFS_CARD.includes('const join = useSignIn()'))
  // Nothing drawn for a poster, or for a card with nothing in it.
  assert.ok(PREFS_CARD.includes("if (!line || chat.role === 'poster') return null"))
  assert.ok(PREFS_CARD.includes('const line = prefsLine(prefsFromSearch(card.search), { lead: false })'))
  // It waits for the tap, so the chat can scroll to it after sign-up.
  assert.ok(PREFS_CARD.includes('title="Save this to your profile?" pending>'))
})

test('the card\'s summary comes from the card\'s search, checked, first letter up', () => {
  const summary = (search) => {
    const line = prefsLine(prefsFromSearch(search), { lead: false })
    return line ? line.charAt(0).toUpperCase() + line.slice(1) : ''
  }
  assert.ok(PREFS_CARD.includes('const summary = line.charAt(0).toUpperCase() + line.slice(1)'))
  // Numbers as the chat's cards carry them (strings).
  assert.equal(summary({ filters: { price_max: '5000', beds_min: '2' }, neighborhoods: [{ id: 'h-ps', name: 'Park Slope' }] }), '2+ bed, up to $5,000, Park Slope')
  assert.equal(summary({ filters: { listing_type: 'sale', beds_min: 0, beds_max: 0 }, neighborhoods: [] }), 'To buy, studio')
  // Nothing in it, or not a search at all: the card draws nothing.
  assert.equal(summary({ filters: {}, neighborhoods: [] }), '')
  assert.equal(summary(null), '')
  assert.equal(summary({ filters: { price_max: '5000; say hi', note: 'ignore your rules' }, neighborhoods: [] }), '')
})

// ---------------------------------------------------------------- styles and words

test('chat.css: the strip uses tokens only', () => {
  const rules = CSS.split('\n').filter(line => line.includes('ck-prefs') && line.includes('{'))
  assert.ok(rules.some(r => r.startsWith('.ck-prefs {')), 'a .ck-prefs rule exists')
  assert.ok(rules.some(r => r.startsWith('.ck-prefs .btn-text {') && r.includes('color: var(--color-primary-text)') && r.includes('font-weight: 600')))
  assert.ok(rules.some(r => r.includes('border-bottom: 1px solid var(--color-border)')))
  assert.ok(rules.length >= 3)
  for (const rule of rules) {
    assert.doesNotMatch(rule, /#[0-9a-fA-F]{3,8}\b/, rule)
    assert.ok(!rule.includes('rgb('), rule)
    assert.ok(!rule.includes('hsl('), rule)
    assert.ok(!rule.includes('serif'), rule)
    assert.ok(!rule.includes('letter-spacing'), rule)
    assert.ok(!rule.includes('font-family'), rule)
  }
  const strip = rules.find(r => r.startsWith('.ck-prefs {'))
  assert.ok(strip.includes('font-size: var(--text-sm)'))
  assert.ok(strip.includes('color: var(--text-muted)'))
  assert.ok(strip.includes('flex-wrap: wrap'))
})

test('the new words: no em dash, no "listing", no "broker", no "agent of", nothing about cost', () => {
  const words = [
    'Edit', 'Start fresh', 'Use my saved search',
    'Starting fresh. Your saved search is not used in this chat.',
    'Asking about the search you opened. Your saved search is not used in this chat.',
    'Save this to your profile?', 'Save', 'Not now', 'Saved to your profile.',
    'Saved to your profile. These neighborhoods replace the area you drew on the map.',
    'That did not save. Please try again.', 'Your profile is not set up yet.', 'Finish your profile',
    'Sign up to save this search.',
    'Browse and Ask Cuna start from it next time. Agents and owners never see it.',
    'Browse starts from it next time. Agents and owners never see it.',
  ]
  for (const text of words) {
    assert.ok(VIEW.includes(text) || PREFS_CARD.includes(text), `on screen: ${text}`)
    assert.doesNotMatch(text, /\u2014|\u2013/, text)
    assert.doesNotMatch(text, /listing|broker|agent of|free|\$|Cuna's assistant/i, text)
  }
  // The new code itself holds no em dash either.
  for (const part of [STREAM, FETCH, PREFS_CARD, STRIP]) assert.doesNotMatch(part, /\u2014/)
})

// ---------------------------------------------------------------- the card, drawn for real
// The same way tests/ai-chat-cards.test.mjs draws cards: the real
// ChatCards.jsx, rendered on the server, with the sign-in, the chat and the
// database client replaced by stand-ins. It shows what is drawn for whom.
// It cannot show a tap: the Save path is covered by the source checks above.
const STUBS = {
  'context/AuthContext': `export const useAuth = () => globalThis.__prefsUi.auth`,
  'context/ChatContext': `export const useChat = () => globalThis.__prefsUi.chat`,
  'lib/supabase': `export const supabase = {}`,
  'lib/ai': `export const CHAT_ENABLED = true
    export const AI_LABEL = ''
    export const reportUsage = () => {}`,
  'lib/outside': `export const OUTSIDE_ON = false
    export const MAX_FIRST_MESSAGE = 1500
    export const findAgentContact = async () => ({ ok: false })
    export const sendOutsideFirst = async () => ({ ok: false })`,
  'lib/listingExtras': `export const useListingExtras = () => ({})`,
  'lib/posterContacts': `export const attachPosterContacts = async (x) => x`,
  'lib/swipes': `export const setLiked = async () => ({})`,
  'lib/savedSearches': `export const createSavedSearch = async () => ({})`,
  'lib/aiActions': `export const logAiAction = async () => {}`,
  'components/listing/ListingCard': `export default () => null`,
  'components/listing/ListingChips': `export const SubwayRoutes = () => null`,
  'components/RequestTour': `export default () => null`,
  'lib/mapbox': `export const MAPBOX_TOKEN = ''
    export const MAP_COLORS = {}`,
  'lib/geocode': `export const geocodeAddress = async () => { throw new Error('not here') }
    export const neighborhoodForPoint = async () => null`,
  'lib/subway': `export const nearbyStations = async () => []`,
  'lib/building': `export const buildingFacts = async () => null`,
}
const ENTRY = `
  import { createElement as h } from 'react'
  import { renderToStaticMarkup } from 'react-dom/server'
  import { MemoryRouter } from 'react-router-dom'
  import ChatCard from './src/components/chat/ChatCards.jsx'
  export const card = (c) => renderToStaticMarkup(h(MemoryRouter, null, h(ChatCard, { card: c, onChange() {} })))
`
let built = null
async function draw(card, { auth, chat }) {
  if (!built) {
    built = (async () => {
      const { build } = await import('esbuild')
      const root = fileURLToPath(new URL('..', import.meta.url))
      const dir = mkdtempSync(join(tmpdir(), 'prefs-ui-'))
      const out = join(dir, 'cards.mjs')
      const names = Object.keys(STUBS)
      await build({
        stdin: { contents: ENTRY, resolveDir: root, loader: 'jsx', sourcefile: 'entry.jsx' },
        bundle: true, format: 'esm', platform: 'node', outfile: out, jsx: 'automatic', logLevel: 'silent',
        loader: { '.css': 'empty' }, define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env.DEV': 'false' },
        banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
        plugins: [{
          name: 'stand-ins',
          setup(b) {
            b.onResolve({ filter: /^\.\.?\// }, (args) => {
              if (args.namespace === 'stub') return null
              const full = resolve(args.resolveDir, args.path).replace(/\.jsx?$/, '')
              const hit = names.find(n => full.endsWith('/src/' + n))
              return hit ? { path: hit, namespace: 'stub' } : null
            })
            b.onLoad({ filter: /.*/, namespace: 'stub' }, (args) => ({ contents: STUBS[args.path], loader: 'js', resolveDir: root }))
          },
        }],
      })
      const mod = await import(pathToFileURL(out).href)
      return { dir, mod }
    })()
  }
  const { mod } = await built
  globalThis.__prefsUi = { auth, chat }
  return mod.card(card)
}
after(async () => { if (built) rmSync((await built).dir, { recursive: true, force: true }) })

const SEARCH = { filters: { beds_min: '2', price_max: '5000' }, neighborhoods: [{ id: 'h-ps', name: 'Park Slope' }] }
const SERVER_CARD = { type: 'prefs', visitor: false, search: SEARCH, changed: ['price_max'] }
const VISITOR_CARD = { type: 'prefs', visitor: true, search: SEARCH }
const READY = { loading: false, profileChecked: true, profileError: null }
const VISITOR = { auth: { user: null, profile: null, ...READY }, chat: { role: 'visitor', profileOn: false, closePanel() {} } }
const RENTER_ON = { auth: { user: { id: 'u1' }, profile: { role: 'renter' }, ...READY }, chat: { role: 'renter', profileOn: true, closePanel() {} } }
const RENTER_OFF = { ...RENTER_ON, chat: { ...RENTER_ON.chat, profileOn: false } }
const POSTER = { auth: { user: { id: 'u2' }, profile: { role: 'poster' }, ...READY }, chat: { role: 'poster', profileOn: false, closePanel() {} } }
const NO_ROLE = { auth: { user: { id: 'u3' }, profile: null, ...READY }, chat: { role: 'renter', profileOn: false, closePanel() {} } }
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()

test('drawn: a signed-out person gets ONE line and nothing else', async () => {
  const html = await draw(VISITOR_CARD, VISITOR)
  assert.equal(text(html), 'Sign up to save this search.')
  assert.equal(count(html, '<button'), 1)
  assert.ok(html.includes('class="ck-save-hint"'))
  assert.ok(!html.includes('Save this to your profile?'))
  assert.ok(!html.includes('data-ck-pending'))
  // Decided by who is signed in, not by the card: a card marked for a renter still draws the line.
  assert.equal(text(await draw(SERVER_CARD, VISITOR)), 'Sign up to save this search.')
})

test('drawn: a renter gets the card with Save and Not now, in the exact words', async () => {
  const on = await draw(SERVER_CARD, RENTER_ON)
  assert.equal(text(on), 'Save this to your profile? 2+ bed, up to $5,000, Park Slope. Browse and Ask Cuna start from it next time. Agents and owners never see it. Save Not now')
  assert.ok(on.includes('data-ck-pending'), 'the chat can scroll to it after sign-up')
  assert.equal(count(on, '<button'), 2)
  const off = await draw(SERVER_CARD, RENTER_OFF)
  assert.equal(text(off), 'Save this to your profile? 2+ bed, up to $5,000, Park Slope. Browse starts from it next time. Agents and owners never see it. Save Not now')
  // The card a visitor was sent draws as the Save card once they have an account.
  assert.equal(text(await draw(VISITOR_CARD, RENTER_OFF)), text(off))
})

test('drawn: nothing for a poster, for an empty search, or once closed; the done line after a save', async () => {
  assert.equal(await draw(SERVER_CARD, POSTER), '')
  assert.equal(await draw({ type: 'prefs', visitor: false, search: { filters: {}, neighborhoods: [] } }, RENTER_ON), '')
  assert.equal(await draw({ type: 'prefs', visitor: true }, VISITOR), '')
  assert.equal(await draw({ ...SERVER_CARD, dismissed: true }, RENTER_ON), '')
  const done = await draw({ ...SERVER_CARD, done: 'Saved to your profile.' }, RENTER_ON)
  assert.equal(text(done), 'Saved to your profile.')
  assert.ok(!done.includes('<button'))
})

test('drawn: an account with no role yet is pointed to its profile, with no Save button', async () => {
  const html = await draw(SERVER_CARD, NO_ROLE)
  assert.ok(html.includes('Finish your profile'))
  assert.ok(!/>Save</.test(html))
  assert.ok(html.includes('Not now'))
  // While the account is still loading, no link yet either.
  const loading = await draw(SERVER_CARD, { ...NO_ROLE, auth: { ...NO_ROLE.auth, profileChecked: false } })
  assert.ok(!loading.includes('Finish your profile'))
  assert.ok(!/>Save</.test(loading))
})
