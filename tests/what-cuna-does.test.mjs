import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import {
  PAGE, GROUPS, LIMITS, NEEDS, POSTER_CTA, CLOSING, closingFor, groupsFor as capabilityGroups, limitsFor,
  isAudience, showsPrompt, showsLink, promptLabel, fillsOnly,
} from '../src/lib/capabilities.js'
import {
  PROMPT_GROUPS, FILL_FROM_NOTES, PROMPTS_LABEL, MORE_LINK, groupsFor, defaultGroup, promptLabel as chipLabel,
} from '../src/lib/examplePrompts.js'
import { ROUTES, DEST } from '../src/lib/nav.js'
import { scanDescription } from '../src/lib/fairHousing.js'

// The "What can Cuna do?" page and the example prompts of the empty chat:
// the words, the links, the switches and the rules. npm run test:capabilities

const read = (p) => readFileSync(fileURLToPath(new URL('../' + p, import.meta.url)), 'utf8')
const MAIN = read('src/main.jsx')
const AI = read('src/lib/ai.js')
const MESSAGING = read('src/lib/messaging.js')
const CHAT = read('src/lib/chat.js')
const TOOLS = read('api/_chat-tools.js')
const PAGE_SRC = read('src/pages/WhatCunaDoes.jsx')
const PROMPTS_SRC = read('src/components/chat/ExamplePrompts.jsx')

const items = GROUPS.flatMap(g => g.items)
const closings = Object.values(CLOSING)

// Every word a person can read, from both files.
const capabilityWords = [
  PAGE.title, PAGE.description, PAGE.eyebrow, PAGE.heading, PAGE.intro, PAGE.introClassic, PAGE.tryLabel, PAGE.limitsTitle, PAGE.limitsText,
  ...GROUPS.flatMap(g => [g.title, g.text]),
  ...items.flatMap(i => [i.title, i.text, i.prompt, i.link?.label]),
  ...LIMITS.map(l => l.text),
  POSTER_CTA.create.label, POSTER_CTA.learn.label,
  ...closings.flatMap(c => [c.title, c.text, c.primary.label, c.secondary.label]),
].filter(Boolean)
const promptWords = [PROMPTS_LABEL, MORE_LINK.label, ...PROMPT_GROUPS.flatMap(g => [g.label, ...g.prompts.map(p => p.text)])]
const words = [...capabilityWords, ...promptWords]

// A page is real when src/main.jsx has a route for it. The page this
// branch adds is mounted by an integration edit, so its own path counts.
const routes = new Set([...MAIN.matchAll(/path="([^"]+)"/g)].map(m => m[1]))
routes.add(PAGE.path)

const ALL_ON = { AI_ENABLED: true, CHAT_ENABLED: true, MESSAGING_ON: true }
const ALL_NEEDS = { maps: true, posterTools: true }
// '/feed?map=1' is the page '/feed'.
const pathOf = (to) => to.split('?')[0]

test('no em dash, en dash or double hyphen in any string', () => {
  assert.ok(words.length > 80)
  for (const w of words) assert.doesNotMatch(w, /[—–]|--/, w)
  for (const src of [PAGE_SRC, PROMPTS_SRC]) assert.doesNotMatch(src, /[—–]/)
})

test('wording: Cuna is never a broker or an agent, never "the assistant", and the chat is "Ask Cuna"', () => {
  const banned = [
    /cuna['’]s assistant/i, /\bthe assistant\b/i, /\bchatbot\b/i, /\bbot\b/i,
    /cuna (is|as|acts as|works as|,) (a|an|your|our) (ai )?(broker|agent|realtor)\b/i,
    /your (ai )?(broker|agent|realtor)\b/i, /tinder/i, /\bask the ai\b/i, /\bcuna ai\b/i,
  ]
  for (const w of words) for (const re of banned) assert.doesNotMatch(w, re, w)
  // The banned list is live.
  assert.match('Cuna is your AI agent', banned[4])
  assert.match('Meet your broker', banned[5])
  // The chat's entry point has one name.
  for (const c of closings) for (const b of [c.primary, c.secondary]) if (b.to === '/ask') assert.equal(b.label, 'Ask Cuna')
})

test('"your AI home-finder" is how the page describes Cuna', () => {
  for (const w of [PAGE.description, PAGE.eyebrow, PAGE.intro, PAGE.introClassic]) assert.match(w, /your AI home-finder/i, w)
})

test('every string passes the fair-housing scan, and the scan is live', () => {
  for (const w of words) {
    const found = scanDescription(w)
    const hits = [...found.blocked, ...found.flagged]
    assert.equal(hits.length, 0, `flagged "${hits.map(h => h.phrase).join(', ')}" in: ${w}`)
  }
  const known = scanDescription('perfect for young professionals, no children')
  assert.ok(known.blocked.length + known.flagged.length > 0)
})

test('nothing promises what Cuna does not do', () => {
  for (const w of words) {
    assert.doesNotMatch(w, /\b(guarantee|guaranteed|always right|never wrong|instantly)\b/i, w)
    assert.doesNotMatch(w, /cuna (books|schedules|confirms) (a |your |the )?tours?/i, w)
  }
  // The only mention of "verified" is the one that says web homes are not.
  for (const w of words.filter(x => /verified/i.test(x))) assert.match(w, /not verified by Cuna/, w)
  // The web search is the server's to switch on, so the sentence says "can".
  const web = items.find(i => i.id === 'web')
  assert.match(web.text, /it can look on the web/)
  assert.equal(web.flag, 'CHAT_ENABLED')
})

test('the honest limits are all there', () => {
  const all = LIMITS.map(l => l.text).join(' ')
  assert.match(all, /is an AI and can be wrong/)
  assert.match(all, /does not schedule tours itself/)
  assert.match(all, /A like is a private save/)
  assert.match(all, /not verified by Cuna/)
  assert.match(all, /discloses its fees/)
  assert.match(all, /no tenant-paid broker fee on Cuna listings/)
})

test('every link target is a real route', () => {
  const links = [
    ...items.filter(i => i.link).map(i => i.link.to),
    POSTER_CTA.create.to, POSTER_CTA.learn.to, MORE_LINK.to,
    ...closings.flatMap(c => [c.primary.to, c.secondary.to]),
  ]
  assert.ok(links.length > 10)
  for (const to of links) assert.ok(routes.has(pathOf(to)), `no route for ${to} in src/main.jsx`)
  assert.equal(items.find(i => i.id === 'map').link.to, ROUTES.map)
  assert.equal(PAGE.path, ROUTES.whatCunaDoes)
  assert.equal(MORE_LINK.to, ROUTES.whatCunaDoes)
  assert.equal(MORE_LINK.label, DEST.whatCunaDoes.label)
  assert.equal(PAGE.heading, DEST.whatCunaDoes.label)
})

test('a link anyone can open goes to a public page; the rest belong to the group they sit in', () => {
  const esc = (to) => to.replace(/[/-]/g, '\\$&')
  const guarded = (to, role) => new RegExp(`path="${esc(to)}" element=\\{\\s*<ProtectedRoute role="${role}"`).test(MAIN)
  const anyRole = (to) => new RegExp(`path="${esc(to)}" element=\\{\\s*<ProtectedRoute>`).test(MAIN)
  let checked = 0
  for (const g of GROUPS) for (const i of g.items.filter(x => x.link)) {
    const to = pathOf(i.link.to)
    const isProtected = guarded(to, 'renter') || guarded(to, 'poster') || anyRole(to)
    if (i.link.open) assert.equal(isProtected, false, `${to} is marked open but needs a sign-in`)
    else assert.ok(guarded(to, g.audience) || anyRole(to), `${to} is not a ${g.audience}'s page`)
    checked++
  }
  assert.ok(checked >= 10)
})

test('every flag name is a real switch in src/lib/ai.js or src/lib/messaging.js', () => {
  const flags = [...items, ...LIMITS].map(x => x.flag).filter(Boolean)
  assert.ok(flags.length > 0)
  for (const f of new Set(flags)) {
    const re = new RegExp(`export const ${f}\\b`)
    assert.ok(re.test(AI) || re.test(MESSAGING), `${f} is not exported by ai.js or messaging.js`)
  }
  // The page hands exactly these to the rules, under the same names.
  const handed = PAGE_SRC.match(/const FLAGS = \{([^}]+)\}/)[1].split(',').map(s => s.trim())
  for (const f of new Set(flags)) assert.ok(handed.includes(f), `${f} is not passed in by the page`)
  for (const f of handed) assert.ok(new RegExp(`export const ${f}\\b`).test(AI) || new RegExp(`export const ${f}\\b`).test(MESSAGING), f)
  // The same for the extra conditions: each one named is one the page works out.
  const needed = [...items, ...LIMITS].map(x => x.needs).filter(Boolean)
  for (const n of new Set(needed)) assert.ok(NEEDS.includes(n), n)
  const supplied = PAGE_SRC.match(/const NEEDS = \{([^}]+)\}/)[1]
  for (const n of NEEDS) assert.match(supplied, new RegExp(`\\b${n}: `), n)
  assert.match(supplied, /maps: mapsEnabled\(\)/)
  assert.match(supplied, /posterTools: CHAT_ENABLED \|\| aiFeature\('poster'\)/)
  assert.match(read('src/lib/mapbox.js'), /export function mapsEnabled\(/)
  assert.match(AI, /export function aiFeature\(/)
})

test('an item whose switch is off is hidden, and an unknown switch hides it too', () => {
  const ids = (flags, role = 'renter', needs = ALL_NEEDS) => capabilityGroups(role, flags, needs).flatMap(g => g.items.map(i => i.id))
  assert.equal(ids(ALL_ON).length, items.length)
  assert.equal(new Set(items.map(i => i.id)).size, items.length)
  assert.ok(ids(ALL_ON).includes('message'))
  assert.ok(!ids({ ...ALL_ON, MESSAGING_ON: false }).includes('message'))
  assert.ok(!ids({ ...ALL_ON, MESSAGING_ON: false }).includes('reply'))
  const noChat = ids({ AI_ENABLED: true, CHAT_ENABLED: false, MESSAGING_ON: true })
  for (const id of ['find', 'web', 'compare', 'listing', 'draft', 'rules']) assert.ok(!noChat.includes(id), id)
  for (const id of ['browse', 'save', 'alerts', 'tour', 'post', 'leads']) assert.ok(ids({}).includes(id), id)
  // The extra conditions: no map key, no map item; no poster tools, no notes or checkup.
  assert.ok(ids(ALL_ON).includes('map'))
  assert.ok(!ids(ALL_ON, 'renter', { posterTools: true }).includes('map'))
  assert.ok(ids(ALL_ON, 'renter', {}).includes('browse'))
  for (const id of ['notes', 'checkup']) {
    assert.ok(ids(ALL_ON).includes(id), id)
    assert.ok(!ids(ALL_ON, 'poster', { maps: true }).includes(id), id)
    assert.ok(!ids({ ...ALL_ON, AI_ENABLED: false }).includes(id), id)
  }
  assert.deepEqual(limitsFor({}).map(l => l.id), ['tours', 'likes', 'fees'])
  assert.equal(limitsFor(ALL_ON).length, LIMITS.length)
})

test('with every switch off, no remaining item talks about the chat, the web or AI', () => {
  for (const g of capabilityGroups('visitor', {}, ALL_NEEDS)) for (const i of g.items) {
    assert.doesNotMatch(i.title + ' ' + i.text, /\b(chat|ask cuna|web|AI)\b/, i.id)
  }
})

test('a poster sees their group first; everyone else sees the renter group first', () => {
  assert.equal(capabilityGroups('poster', ALL_ON, ALL_NEEDS)[0].audience, 'poster')
  assert.equal(capabilityGroups('renter', ALL_ON)[0].audience, 'renter')
  assert.equal(capabilityGroups('visitor', ALL_ON)[0].audience, 'renter')
  assert.equal(capabilityGroups('poster', ALL_ON, ALL_NEEDS).length, 2)
  assert.ok(GROUPS.some(g => g.title === 'For agents and owners'))
})

test('example prompts show only with the chat on, to the people the chat can do them for', () => {
  const renters = GROUPS.find(g => g.audience === 'renter')
  const posters = GROUPS.find(g => g.audience === 'poster')
  const find = renters.items.find(i => i.id === 'find')
  const notes = posters.items.find(i => i.id === 'notes')
  assert.equal(showsPrompt(find, renters, { role: 'visitor', chatOn: true }), true)
  assert.equal(showsPrompt(find, renters, { role: 'renter', chatOn: true }), true)
  assert.equal(showsPrompt(find, renters, { role: 'renter', chatOn: false }), false)
  assert.equal(showsPrompt(find, renters, { role: 'poster', chatOn: true }), false)
  assert.equal(showsPrompt(notes, posters, { role: 'poster', chatOn: true }), true)
  assert.equal(showsPrompt(notes, posters, { role: 'visitor', chatOn: true }), false)
  assert.equal(isAudience(posters, 'renter'), false)
  // Links: public ones for everyone, the rest for the signed-in person they are for.
  const browse = renters.items.find(i => i.id === 'browse')
  const hoods = renters.items.find(i => i.id === 'hoods')
  const post = posters.items.find(i => i.id === 'post')
  assert.equal(showsLink(hoods, renters, { role: 'visitor' }), true)
  assert.equal(showsLink(browse, renters, { role: 'visitor' }), false)
  assert.equal(showsLink(browse, renters, { role: 'renter' }), true)
  assert.equal(showsLink(browse, renters, { role: 'poster' }), false)
  assert.equal(showsLink(post, posters, { role: 'poster' }), true)
  assert.equal(showsLink(post, posters, { role: 'renter' }), false)
})

test('the closing call to action never points at the chat while it is off', () => {
  for (const role of ['visitor', 'renter', 'poster']) {
    const c = closingFor(role, false)
    for (const b of [c.primary, c.secondary]) assert.notEqual(b.to, '/ask', role)
    assert.doesNotMatch(c.text, /tell cuna/i, role)
  }
  assert.equal(closingFor('visitor', true).primary.label, 'Ask Cuna')
  assert.equal(closingFor('poster', true).primary.to, '/post-listing')
})

test('prompts are unique and under 80 characters', () => {
  const lists = {
    'capabilities.js': items.map(i => i.prompt).filter(Boolean),
    'examplePrompts.js': PROMPT_GROUPS.flatMap(g => g.prompts.map(p => p.text)),
  }
  for (const [file, list] of Object.entries(lists)) {
    assert.ok(list.length >= 8, file)
    assert.equal(new Set(list.map(s => s.trim().toLowerCase())).size, list.length, `a prompt is repeated in ${file}`)
    for (const p of list) {
      assert.ok(p.trim().length > 0 && p.length < 80, `${p.length} characters: ${p}`)
      assert.ok(p.trim().length === p.length || p.endsWith(':\n'), `stray space in: ${JSON.stringify(p)}`)
    }
  }
})

test('five groups for the empty chat, three or four prompts each, an icon for every group', () => {
  assert.deepEqual(PROMPT_GROUPS.map(g => g.label), ['Find a home', 'Learn a neighborhood', 'Compare and decide', 'Moving to New York', 'For agents and owners'])
  for (const g of PROMPT_GROUPS) assert.ok(g.prompts.length >= 3 && g.prompts.length <= 4, g.label)
  for (const role of ['poster', 'renter', 'visitor']) {
    for (const g of groupsFor(role)) assert.ok(g.prompts.length >= 3 && g.prompts.length <= 4, `${role}: ${g.label}`)
  }
  for (const g of PROMPT_GROUPS) assert.match(PROMPTS_SRC, new RegExp(`\\b${g.icon}: [A-Z]`), g.icon)
  for (const i of items) assert.match(PAGE_SRC, new RegExp(`\\b${i.icon}: [A-Z]`), i.icon)
})

test('role-aware: a poster starts on the agents group; nobody else is shown it', () => {
  assert.equal(defaultGroup('poster'), 'posting')
  assert.equal(groupsFor('poster')[0].label, 'For agents and owners')
  assert.equal(groupsFor('poster').length, 5)
  for (const role of ['renter', 'visitor', undefined]) {
    assert.equal(defaultGroup(role), 'find')
    assert.ok(!groupsFor(role).some(g => g.poster), String(role))
    assert.equal(groupsFor(role).length, 4)
  }
  // A poster has no save or alert tools in the chat, so those prompts are left out.
  assert.ok(!groupsFor('poster').flatMap(g => g.prompts).some(p => p.seeker))
  assert.ok(groupsFor('renter').flatMap(g => g.prompts).some(p => p.seeker))
})

test('the prompts match what the chat really has', () => {
  for (const name of ['search_cuna_listings', 'neighborhood_facts', 'propose_action', 'posting_help', 'fill_from_notes', 'draft_description', 'listing_checkup']) {
    assert.match(TOOLS, new RegExp(`name: '${name}'`), name)
  }
  // Posters get the posting tools; everyone else the search and save tools.
  assert.match(TOOLS, /role === 'poster'\s*\?\s*\[POSTING_HELP, FILL_FROM_NOTES, DRAFT_DESCRIPTION, LISTING_CHECKUP, NEIGHBORHOOD_FACTS, SEARCH_LISTINGS\]/)
  assert.match(TOOLS, /: \[SEARCH_LISTINGS, NEIGHBORHOOD_FACTS, SET_SEARCH, PROPOSE_ACTION\]/)
  // The fill-the-box prompt is the chat's own, letter for letter.
  assert.match(CHAT, /export const POSTER_NOTES_STARTER = 'Fill a listing from my notes:\\n'/)
  assert.equal(FILL_FROM_NOTES, 'Fill a listing from my notes:\n')
  assert.equal(chipLabel(FILL_FROM_NOTES), 'Fill a listing from my notes…')
  assert.equal(promptLabel(FILL_FROM_NOTES), 'Fill a listing from my notes…')
  assert.equal(fillsOnly(FILL_FROM_NOTES), true)
  assert.equal(fillsOnly('Check one of my listings'), false)
  // No prompt asks for a travel time (Cuna has none) or uses a word the chat refuses.
  for (const p of [...PROMPT_GROUPS.flatMap(g => g.prompts.map(x => x.text)), ...items.map(i => i.prompt).filter(Boolean)]) {
    assert.doesNotMatch(p, /\b(minutes?|safe|safest|crime|families|family|best schools?)\b/i, p)
  }
})

test('the existing starters in src/lib/chat.js are untouched', () => {
  for (const s of ["'2 bed under $4,000 near the L'", "'Compare Astoria and Park Slope for renting a one-bedroom'", "'How many photos does a listing need?'", "'I would like to tour this home'"]) {
    assert.ok(CHAT.includes(s), s)
  }
  for (const key of ['home', 'neighborhoods', 'poster', 'listing']) assert.match(CHAT, new RegExp(`\\n  ${key}: \\[`))
})

test('the two stylesheets use the tokens: no colour or font written out by hand', () => {
  for (const f of ['src/styles/what-cuna-does.css', 'src/styles/example-prompts.css']) {
    const css = read(f).replace(/\/\*[\s\S]*?\*\//g, '')
    assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/, f)
    assert.doesNotMatch(css, /font-family:(?!\s*var\(--font-)/, f)
    assert.doesNotMatch(css, /box-shadow:(?!\s*var\(--)/, f)
    assert.match(css, /prefers-reduced-motion: reduce/, f)
    assert.match(css, /var\(--control-h\)/, f)
  }
})

test('the page and the prompts can be used from the keyboard and with a screen reader', () => {
  assert.match(PAGE_SRC, /<PublicHeader/); assert.match(PAGE_SRC, /<PageHeader/); assert.match(PAGE_SRC, /useShell\(\)/)
  assert.match(PAGE_SRC, /document\.title = title/); assert.match(PAGE_SRC, /meta\[name="description"\]/)
  assert.match(PAGE_SRC, /aria-labelledby=\{headingId\}/)
  // Things to press are real buttons and links, never a div with a click handler.
  for (const src of [PAGE_SRC, PROMPTS_SRC]) assert.doesNotMatch(src, /<(div|span|li|p)\b[^>]*onClick=/)
  assert.match(PROMPTS_SRC, /role="tablist"/); assert.match(PROMPTS_SRC, /role="tab"/); assert.match(PROMPTS_SRC, /role="tabpanel"/)
  assert.match(PROMPTS_SRC, /aria-selected=/); assert.match(PROMPTS_SRC, /'ArrowRight'/); assert.match(PROMPTS_SRC, /tabIndex=\{i === index \? 0 : -1\}/)
  // The prompt buttons send through the one shared conversation, as the landing page does.
  assert.match(PAGE_SRC, /chat\.send\(prompt\)/); assert.match(PAGE_SRC, /chat\.setDraft\(prompt\)/)
  assert.match(PROMPTS_SRC, /onPick\?\.\(p\.text\)/)
})
