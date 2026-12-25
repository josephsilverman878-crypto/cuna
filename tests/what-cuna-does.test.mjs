import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import {
  PAGE, GROUPS, LIMITS, NEEDS, POSTER_CTA, CLOSING, pageCopy, closingFor, groupsFor as capabilityGroups, limitsFor,
  isAudience, showsPrompt, showsLink, promptLabel, fillsOnly, tryPlan,
} from '../src/lib/capabilities.js'
import {
  PROMPT_GROUPS, FILL_FROM_NOTES, PROMPTS_LABEL, MORE_LINK, groupsFor, shownGroups, defaultGroup, tabForKey, promptLabel as chipLabel, cardLabel,
} from '../src/lib/examplePrompts.js'
import { FOUND_ELSEWHERE_LINE, FOUND_ELSEWHERE_STARTER } from '../src/lib/chatNotes.js'
import { ROUTES, DEST, WHAT_CUNA_DOES_READY, isPublicPath, needsCompleteProfile } from '../src/lib/nav.js'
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
  PAGE.title, PAGE.description, PAGE.heading, PAGE.intro, PAGE.introClassic, PAGE.tryLabel, PAGE.limitsTitle, PAGE.limitsText,
  PAGE.descriptionPlain, PAGE.introPlain,
  ...GROUPS.flatMap(g => [g.title, g.text]),
  ...items.flatMap(i => [i.title, i.text, i.prompt, i.link?.label]),
  ...LIMITS.map(l => l.text),
  POSTER_CTA.create.label, POSTER_CTA.learn.label,
  ...closings.flatMap(c => [c.title, c.text, c.primary.label, c.secondary?.label]),
  // The two links the page writes itself, in its header.
  'Open Cuna', 'Finish your profile',
].filter(Boolean)
const promptWords = [PROMPTS_LABEL, MORE_LINK.label, ...PROMPT_GROUPS.flatMap(g => [g.label, ...g.prompts.flatMap(p => [p.text, p.label].filter(Boolean))])]
const words = [...capabilityWords, ...promptWords]

// A page is real when src/main.jsx has a route for it. The page's own
// route is added by an integration edit (see the test for it below), so
// its own path is looked at there and not here.
const routes = new Set([...MAIN.matchAll(/path="([^"]+)"/g)].map(m => m[1]))
const MOUNTED = routes.has(PAGE.path)

const ALL_ON = { AI_ENABLED: true, CHAT_ENABLED: true, MESSAGING_ON: true }
// personApproves / licenseCheck: exactly one is true (agent verification off / on).
const ALL_NEEDS = { maps: true, posterTools: true, webSearch: true, outsideMessaging: true, outsideClaim: true, personApproves: true, licenseCheck: false }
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
  for (const c of closings) for (const b of [c.primary, c.secondary].filter(Boolean)) if (b.to === '/ask') assert.equal(b.label, 'Ask Cuna')
})

test('"your home-finder" is how the page describes Cuna: never "AI home-finder", and it does not say AI when AI is switched off', () => {
  for (const chatOn of [true, false]) {
    const c = pageCopy({ aiOn: true, chatOn })
    for (const w of [c.title, c.description, c.intro]) {
      assert.doesNotMatch(w, /AI home-finder/i, w)
      // Homes first: the top of the page does not say AI at all, with every switch on.
      assert.doesNotMatch(w, /\bAI\b/, w)
    }
    for (const w of [c.description, c.intro]) assert.match(w, /^Cuna is your home-finder for New York City\./, w)
  }
  assert.equal(pageCopy({ aiOn: true, chatOn: true }).description, 'Cuna is your home-finder for New York City. See what it can do: browse homes, read up on neighborhoods, save searches, request tours, and post listings.')
  assert.equal(pageCopy({ aiOn: true, chatOn: true }).intro, 'Cuna is your home-finder for New York City. Browse on your own, or ask Cuna in plain words.')
  assert.equal(pageCopy({ aiOn: true, chatOn: false }).intro, 'Cuna is your home-finder for New York City. Here is what it does.')
  // Only the chat's intro offers to ask Cuna something.
  assert.match(pageCopy({ aiOn: true, chatOn: true }).intro, /ask Cuna in plain words/)
  assert.doesNotMatch(pageCopy({ aiOn: true, chatOn: false }).intro, /(ask|tell) (it|cuna)/i)
  // The kill switch: no "AI" in the title, the description or the intro.
  for (const chatOn of [true, false]) {
    const c = pageCopy({ aiOn: false, chatOn })
    for (const w of [c.title, c.description, c.intro]) {
      assert.doesNotMatch(w, /\bAI\b/, w)
      assert.doesNotMatch(w, /(ask|tell) (it|cuna)/i, w)
    }
    assert.match(c.intro, /your home-finder/)
  }
  // The page asks pageCopy for its words, with the real switches.
  assert.match(PAGE_SRC, /pageCopy\(\{ aiOn: AI_ENABLED, chatOn \}\)/)
  assert.match(PAGE_SRC, /usePageMeta\(copy\.title, copy\.description\)/)
  assert.doesNotMatch(PAGE_SRC, /PAGE\.(eyebrow|intro|description)/)
  // No small label above the headline: the page has none, in the data or on the screen.
  assert.equal('eyebrow' in PAGE, false); assert.equal('eyebrow' in pageCopy({ aiOn: true, chatOn: true }), false)
  assert.doesNotMatch(PAGE_SRC, /eyebrow/)
  assert.doesNotMatch(read('src/styles/what-cuna-does.css'), /eyebrow|text-transform|letter-spacing/)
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
    // What an agent does is not Cuna's to promise.
    assert.doesNotMatch(w, /\b(who replies|replies to you|will reply|confirms a time|gets? back to you|hear back)\b/i, w)
  }
  // The only mention of "verified" is the one that says web homes are not.
  for (const w of words.filter(x => /verified/i.test(x))) assert.match(w, /not verified by Cuna/, w)
  // The web search is the server's to switch on, and the browser cannot see
  // it. The card is hidden unless src/lib/ai.js says it is on.
  const web = items.find(i => i.id === 'web')
  assert.match(web.text, /it can look on the web/)
  assert.equal(web.flag, 'CHAT_ENABLED')
  assert.equal(web.needs, 'webSearch')
  assert.match(PAGE_SRC, /webSearch: CHAT_ENABLED && SWITCHES\.WEB_SEARCH_ENABLED === true/)
  const shown = (needs) => capabilityGroups('renter', ALL_ON, needs).flatMap(g => g.items.map(i => i.id)).includes('web')
  assert.equal(shown(ALL_NEEDS), true)
  assert.equal(shown({ ...ALL_NEEDS, webSearch: false }), false)
  assert.equal(shown({ maps: true, posterTools: true }), false)
  // Demand is for approved posters only, and the card says so.
  assert.match(items.find(i => i.id === 'demand').text, /^Once your account is approved/)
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
    ...closings.flatMap(c => [c.primary.to, c.secondary?.to]).filter(Boolean),
  ]
  assert.ok(links.length > 10)
  for (const to of links.filter(x => x !== PAGE.path)) assert.ok(routes.has(pathOf(to)), `no route for ${to} in src/main.jsx`)
  assert.equal(items.find(i => i.id === 'map').link.to, ROUTES.map)
  assert.equal(PAGE.path, ROUTES.whatCunaDoes)
  assert.equal(MORE_LINK.to, ROUTES.whatCunaDoes)
  assert.equal(MORE_LINK.label, DEST.whatCunaDoes.label)
  assert.equal(PAGE.heading, DEST.whatCunaDoes.label)
})

test('no link to the page shows until its route exists', () => {
  // WHAT_CUNA_DOES_READY (src/lib/nav.js) is what shows the links. It may
  // only be true once src/main.jsx has the route and the page is public.
  if (WHAT_CUNA_DOES_READY) {
    assert.ok(MOUNTED, 'WHAT_CUNA_DOES_READY is true but src/main.jsx has no route for ' + PAGE.path)
    assert.ok(isPublicPath(PAGE.path), PAGE.path + ' is missing from PUBLIC_PATHS in src/lib/nav.js')
  }
  if (MOUNTED) assert.match(MAIN, /path="\/what-cuna-does" element=\{<WhatCunaDoes \/>\}/)
  assert.match(PROMPTS_SRC, /moreLink && WHAT_CUNA_DOES_READY &&/)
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

test('"Turn a lead into your listing" shows to posters only while "Add your photos" is switched on', () => {
  const ids = (needs) => capabilityGroups('poster', ALL_ON, needs).flatMap(g => g.items.map(i => i.id))
  assert.ok(ids(ALL_NEEDS).includes('lead-home'))
  assert.ok(!ids({ ...ALL_NEEDS, outsideClaim: false }).includes('lead-home'))
  const { outsideClaim, ...without } = ALL_NEEDS
  assert.ok(!ids(without).includes('lead-home'), 'a need the page does not supply hides the card')
  const item = items.find(i => i.id === 'lead-home')
  assert.equal(item.needs, 'outsideClaim'); assert.equal(item.flag, undefined); assert.deepEqual(item.link, { to: '/post-listing', label: 'Post a listing' })
  assert.doesNotMatch(item.title + ' ' + item.text, /free|\$|!|—/)
  assert.match(PAGE_SRC, /import \{ CLAIM_ON \} from '\.\.\/lib\/claim'/)
  assert.match(PAGE_SRC, /outsideClaim: OUTSIDE_ON === true && CLAIM_ON === true/)
})

test('an item whose switch is off is hidden, and an unknown switch hides it too', () => {
  const ids = (flags, role = 'renter', needs = ALL_NEEDS) => capabilityGroups(role, flags, needs).flatMap(g => g.items.map(i => i.id))
  // One of the two "Checked once" cards shows, never both.
  assert.equal(ids(ALL_ON).length, items.length - 1)
  assert.ok(ids(ALL_ON, 'poster').includes('checked') && !ids(ALL_ON, 'poster').includes('checked-state'))
  const verifyOn = { ...ALL_NEEDS, personApproves: false, licenseCheck: true }
  assert.ok(ids(ALL_ON, 'poster', verifyOn).includes('checked-state') && !ids(ALL_ON, 'poster', verifyOn).includes('checked'))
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
    assert.doesNotMatch(i.title + ' ' + i.text, /\b(chat|ask cuna|web)\b/i, i.id)
    assert.doesNotMatch(i.title + ' ' + i.text, /\bAI\b/, i.id)
  }
  // The check is live: it would catch a capitalised word.
  assert.match('Ask Cuna on the Web', /\b(chat|ask cuna|web)\b/i)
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
  assert.equal(showsLink(hoods, renters, { role: 'poster' }), true)
  // Browse needs no account: the link shows to a visitor, a renter and a
  // poster (for whom Browse is read-only).
  assert.equal(showsLink(browse, renters, { role: 'visitor' }), true)
  assert.equal(showsLink(browse, renters, { role: 'renter' }), true)
  assert.equal(showsLink(browse, renters, { role: 'poster' }), true)
  // Signed in with no profile yet: /feed would show "finish your profile",
  // so the link stays hidden. A page in PUBLIC_PATHS still shows.
  assert.equal(showsLink(browse, renters, { role: 'unfinished' }), false)
  assert.equal(showsLink(hoods, renters, { role: 'unfinished' }), true)
  // A renter's own screen (Saved): a visitor is sent to sign in and brought back, so the link shows.
  const save = renters.items.find(i => i.id === 'save')
  assert.equal(save.link.open, undefined)
  assert.equal(showsLink(save, renters, { role: 'visitor' }), true)
  assert.match(MAIN, /if \(!user\) return <Navigate to=\{'\/login\?next=' \+ encodeURIComponent\(location\.pathname \+ location\.search\)\} replace \/>/)
  assert.equal(showsLink(save, renters, { role: 'renter' }), true)
  assert.equal(showsLink(save, renters, { role: 'poster' }), false)
  assert.equal(showsLink(save, renters, { role: 'unfinished' }), false)
  assert.equal(showsLink(post, posters, { role: 'poster' }), true)
  assert.equal(showsLink(post, posters, { role: 'renter' }), false)
  assert.equal(showsLink(post, posters, { role: 'visitor' }), false)
})

test('the four links to Browse are open to anyone: /feed needs no account', () => {
  const feed = items.filter(i => i.link && pathOf(i.link.to) === '/feed')
  assert.deepEqual(feed.map(i => i.id), ['browse', 'map', 'tour', 'listing'])
  assert.deepEqual(feed.map(i => i.link.to), ['/feed', '/feed?map=1', '/feed', '/feed'])
  for (const i of feed) assert.equal(i.link.open, true, i.id)
  // Nothing a renter has to be signed in for is marked open.
  for (const i of items.filter(x => x.link && ['/history', '/inbox', '/alerts', '/profile'].includes(pathOf(x.link.to)))) {
    assert.equal(i.link.open, undefined, i.id)
  }
  // A signed-in person with no profile yet is not sent to a page that would
  // only ask them to finish it.
  assert.equal(needsCompleteProfile({ user: { id: 'u' }, profile: null, pathname: '/feed' }), true)
  const renters = GROUPS.find(g => g.audience === 'renter')
  for (const i of feed) assert.equal(showsLink(i, renters, { role: 'unfinished' }), false, i.id)
})

test('the renter cards lead with the plain things: browsing, saving and touring come before anything Ask Cuna adds', () => {
  const renters = GROUPS.find(g => g.audience === 'renter')
  const ids = renters.items.map(i => i.id)
  assert.deepEqual(ids, ['browse', 'map', 'save', 'alerts', 'tour', 'message', 'hoods', 'market', 'new', 'find', 'listing', 'compare', 'web', 'elsewhere'])
  // No card that needs the chat comes before one that does not.
  const firstChat = renters.items.findIndex(i => i.flag === 'CHAT_ENABLED')
  assert.ok(firstChat > 0)
  for (const i of renters.items.slice(0, firstChat)) assert.notEqual(i.flag, 'CHAT_ENABLED', i.id)
  for (const i of renters.items.slice(firstChat)) assert.equal(i.flag, 'CHAT_ENABLED', i.id)
  // With everything on, the first card a visitor reads under the heading is Browse, not the AI.
  const shown = capabilityGroups('visitor', ALL_ON, ALL_NEEDS).find(g => g.audience === 'renter').items
  assert.equal(shown[0].id, 'browse')
  assert.doesNotMatch(shown[0].title + ' ' + shown[0].text, /\bAI\b|Ask Cuna/)
})

test('every card has something to press for the person it is written for', () => {
  const press = (role, flags, needs) => {
    const chatOn = flags.CHAT_ENABLED === true
    const out = []
    for (const g of capabilityGroups(role, flags, needs).filter(x => isAudience(x, role))) for (const i of g.items) {
      if (i.id === 'checked' || i.id === 'checked-state') continue   // describes a step; opens nothing
      if (!showsPrompt(i, g, { role, chatOn }) && !showsLink(i, g, { role })) out.push(i.id)
    }
    return out
  }
  const noChat = { AI_ENABLED: true, CHAT_ENABLED: false, MESSAGING_ON: true }
  const classicNeeds = { maps: true, posterTools: true }
  for (const role of ['visitor', 'renter', 'poster']) {
    assert.deepEqual(press(role, ALL_ON, ALL_NEEDS), [], role + ', everything on')
    assert.deepEqual(press(role, noChat, classicNeeds), [], role + ', chat off')
    assert.deepEqual(press(role, {}, { maps: true }), [], role + ', every switch off')
  }
  // A visitor reading the poster group gets the two buttons under it instead.
  assert.match(PAGE_SRC, /group\.audience === 'poster' && !mine &&/)
  assert.ok(routes.has(POSTER_CTA.create.to) && routes.has(POSTER_CTA.learn.to))
})

test('a signed-in person who has not finished their profile is not sent to the sign-up pages', () => {
  for (const chatOn of [true, false]) {
    const c = closingFor('unfinished', chatOn)
    assert.equal(c.primary.to, '/profile')
    assert.equal(c.primary.label, 'Finish your profile')
    assert.equal(c.secondary, undefined)
  }
  assert.match(PAGE_SRC, /user \? 'unfinished' : 'visitor'/)
  // "Create an agent or owner account" is for a signed-out visitor only.
  assert.match(PAGE_SRC, /role === 'visitor' && <Link className="btn-secondary" to=\{POSTER_CTA\.create\.to\}/)
  assert.match(PAGE_SRC, /closing\.secondary && /)
  for (const role of ['visitor', 'renter', 'poster']) for (const chatOn of [true, false]) assert.ok(closingFor(role, chatOn).secondary, role)
})

test('the closing call to action never points at the chat while it is off', () => {
  for (const role of ['visitor', 'renter', 'poster', 'unfinished']) {
    const c = closingFor(role, false)
    for (const b of [c.primary, c.secondary].filter(Boolean)) assert.notEqual(b.to, '/ask', role)
    assert.doesNotMatch(c.text, /tell cuna/i, role)
  }
  // Homes first: a visitor's and a renter's main button is Browse, chat on or off.
  for (const role of ['visitor', 'renter']) for (const chatOn of [true, false]) {
    assert.deepEqual(closingFor(role, chatOn).primary, { to: '/feed', label: 'Browse homes' }, `${role} chat=${chatOn}`)
    assert.doesNotMatch(closingFor(role, chatOn).text, /tell cuna/i, role)
  }
  for (const chatOn of [true, false]) {
    assert.equal(closingFor('visitor', chatOn).text, 'No account needed to look around.')
    assert.deepEqual(closingFor('visitor', chatOn).secondary, { to: '/register', label: 'Sign up' })
  }
  // Ask Cuna stays one press away for a renter, as the second button.
  assert.deepEqual(closingFor('renter', true).secondary, { to: '/ask', label: 'Ask Cuna' })
  assert.equal(closingFor('renter', true).text, "See what's on Cuna today.")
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

test('five groups for the empty chat, three or four prompts each, and no pictures: plain text to press', () => {
  assert.deepEqual(PROMPT_GROUPS.map(g => g.label), ['Find a home', 'Explore neighborhoods', 'Moving to New York', 'Tours and alerts', 'For agents and owners'])
  for (const g of PROMPT_GROUPS) assert.ok(g.prompts.length >= 3 && g.prompts.length <= 4, g.label)
  for (const role of ['poster', 'renter', 'visitor']) {
    for (const g of groupsFor(role)) assert.ok(g.prompts.length >= 3 && g.prompts.length <= 4, `${role}: ${g.label}`)
  }
  // No icon in a circle beside a prompt or a card, and no sparkle anywhere:
  // the data names no icon, and each file draws one arrow on its links only.
  for (const g of PROMPT_GROUPS) assert.equal('icon' in g, false, g.label)
  for (const i of items) assert.equal('icon' in i, false, i.id)
  for (const src of [PAGE_SRC, PROMPTS_SRC]) {
    assert.match(src, /import \{ ArrowRight \} from 'lucide-react'/)
    assert.doesNotMatch(src, /Sparkles|-icon\b/)
  }
  for (const f of ['src/styles/what-cuna-does.css', 'src/styles/example-prompts.css']) assert.doesNotMatch(read(f), /-icon\b|text-transform|letter-spacing/, f)
})

test('role-aware: a poster starts on the agents group; nobody else is shown it', () => {
  assert.equal(defaultGroup('poster'), 'posting')
  assert.equal(groupsFor('poster')[0].label, 'For agents and owners')
  assert.equal(groupsFor('poster').length, 4)
  // The chat gives a poster no tour or alert tool, so that group is not theirs.
  assert.ok(!groupsFor('poster').some(g => g.id === 'tours'))
  assert.ok(PROMPT_GROUPS.find(g => g.id === 'tours').prompts.every(p => p.seeker))
  // Nothing offers to write to an agent by itself: the chat has no tool that
  // sends. (found_elsewhere only draws a card the person has to confirm.)
  assert.doesNotMatch(TOOLS, /name: '(send_message|message_agent|start_conversation)'/)
  for (const p of PROMPT_GROUPS.flatMap(g => g.prompts)) assert.doesNotMatch(p.text, /\bmessage\b/i, p.text)
  for (const role of ['renter', 'visitor', undefined]) {
    assert.equal(defaultGroup(role), 'find')
    assert.ok(!groupsFor(role).some(g => g.poster), String(role))
    assert.equal(groupsFor(role).length, 4)
  }
  // A poster has no save or alert tools in the chat, so those prompts are left out.
  assert.ok(!groupsFor('poster').flatMap(g => g.prompts).some(p => p.seeker))
  assert.ok(groupsFor('renter').flatMap(g => g.prompts).some(p => p.seeker))
})

test('"Found a place somewhere else?" is the exact sentence, and shows only while outside messaging is on', () => {
  const LINE = 'Found a place somewhere else? Tell Cuna the address and it will reach the agent for you.'
  assert.equal(FOUND_ELSEWHERE_LINE, LINE)
  // The "What can Cuna do?" card.
  const item = items.find(i => i.id === 'elsewhere')
  assert.equal(item.text, LINE)
  assert.equal(item.prompt, FOUND_ELSEWHERE_STARTER)
  assert.equal(item.flag, 'CHAT_ENABLED')
  assert.equal(item.needs, 'outsideMessaging')
  const shown = (flags, needs) => capabilityGroups('renter', flags, needs).flatMap(g => g.items.map(i => i.id)).includes('elsewhere')
  assert.equal(shown(ALL_ON, ALL_NEEDS), true)
  assert.equal(shown(ALL_ON, { ...ALL_NEEDS, outsideMessaging: false }), false)
  assert.equal(shown(ALL_ON, { maps: true, posterTools: true, webSearch: true }), false)
  assert.equal(shown({ ...ALL_ON, CHAT_ENABLED: false }, ALL_NEEDS), false)
  // The page works the condition out from the real switch, with the chat.
  assert.match(PAGE_SRC, /import \{ OUTSIDE_ON \} from '\.\.\/lib\/outside'/)
  assert.match(PAGE_SRC, /outsideMessaging: CHAT_ENABLED && OUTSIDE_ON === true/)
  assert.match(read('src/lib/outside.js'), /export const OUTSIDE_ON = MESSAGING_ON && REPLY_BY_EMAIL_ON && import\.meta\.env\.VITE_OUTSIDE_MESSAGING_ENABLED === 'true'/)
  // It is a renter's card: a poster is never offered the prompt.
  const renters = GROUPS.find(g => g.audience === 'renter')
  assert.ok(renters.items.includes(item))
  assert.equal(showsPrompt(item, renters, { role: 'poster', chatOn: true }), false)
  assert.equal(showsPrompt(item, renters, { role: 'visitor', chatOn: true }), true)

  // The starter prompt in the empty chat.
  const all = (role, opts) => groupsFor(role, opts).flatMap(g => g.prompts)
  const has = (role, opts) => all(role, opts).some(p => p.label === LINE)
  assert.equal(has('renter'), false)
  assert.equal(has('visitor', {}), false)
  assert.equal(has('renter', { outside: false }), false)
  assert.equal(has('renter', { outside: 'true' }), false, 'only exactly true counts')
  assert.equal(has('renter', { outside: true }), true)
  assert.equal(has('visitor', { outside: true }), true)
  assert.equal(has('poster', { outside: true }), false)
  const prompt = all('renter', { outside: true }).find(p => p.label === LINE)
  assert.equal(prompt.text, FOUND_ELSEWHERE_STARTER)
  assert.equal(cardLabel(prompt), LINE)
  assert.equal(cardLabel({ text: FILL_FROM_NOTES }), 'Fill a listing from my notes…')
  assert.equal(fillsOnly(prompt.text), false)
  // Every group still holds three or four, with the switch on or off.
  for (const role of ['poster', 'renter', 'visitor']) for (const outside of [true, false]) {
    for (const g of groupsFor(role, { outside })) assert.ok(g.prompts.length >= 3 && g.prompts.length <= 4, `${role} ${outside}: ${g.label}`)
  }
  // Only this prompt depends on the switch, and the chat hands it the real one.
  assert.deepEqual(PROMPT_GROUPS.flatMap(g => g.prompts).filter(p => p.outside).map(p => p.label), [LINE])
  assert.match(PROMPTS_SRC, /import \{ OUTSIDE_ON \} from '\.\.\/\.\.\/lib\/outside'/)
  assert.match(PROMPTS_SRC, /const OUTSIDE = \{ outside: OUTSIDE_ON === true \}/)
  assert.match(PROMPTS_SRC, /shownGroups\(role, OUTSIDE\)/)
  assert.match(PROMPTS_SRC, /defaultGroup\(role, OUTSIDE\)/)
  // The server offers the tool under the same condition.
  assert.match(TOOLS, /name: 'found_elsewhere'/)
})

test('rendered: the "Found a place somewhere else?" card is gone while outside messaging is off', async () => {
  const LINE = /Found a place somewhere else\? Tell Cuna the address and it will reach the agent for you\./
  assert.match((await load()).page(false), LINE)
  assert.doesNotMatch((await load({ flags: { outside: false } })).page(false), LINE)
  assert.doesNotMatch((await load({ flags: { chat: false } })).page(false), LINE)
  assert.doesNotMatch((await load({ auth: POSTER })).page(true).match(/<button type="button" class="wcd-try">.*?<\/button>/gs).join(''), /another site/)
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

test('the starters in src/lib/chat.js: a renter\'s follow the example prompts (rentals first, one sale); a poster\'s and a listing\'s are untouched', () => {
  for (const s of ["'2 bed with a doorman in Tribeca'", "'Compare the Upper West Side and the Upper East Side for renting a 2 bed'", "'How many photos does a listing need?'", "'I would like to tour this home'"]) {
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

test('the page and the prompts are built from real buttons, links, tabs and labelled sections', () => {
  assert.match(PAGE_SRC, /<PublicHeader/); assert.match(PAGE_SRC, /<PageHeader/); assert.match(PAGE_SRC, /useShell\(\)/)
  assert.match(PAGE_SRC, /document\.title = title/); assert.match(PAGE_SRC, /meta\[name="description"\]/)
  assert.match(PAGE_SRC, /aria-labelledby=\{headingId\}/)
  // Things to press are real buttons and links, never a div with a click handler.
  for (const src of [PAGE_SRC, PROMPTS_SRC]) assert.doesNotMatch(src, /<(div|span|li|p)\b[^>]*onClick=/)
  assert.match(PROMPTS_SRC, /role="tablist"/); assert.match(PROMPTS_SRC, /role="tab"/); assert.match(PROMPTS_SRC, /role="tabpanel"/)
  assert.match(PROMPTS_SRC, /aria-selected=/); assert.match(PROMPTS_SRC, /tabForKey\(e\.key, i, groups\.length\)/); assert.match(PROMPTS_SRC, /tabIndex=\{i === index \? 0 : -1\}/)
  // The prompt buttons send through the one shared conversation, as the landing page does.
  assert.match(PAGE_SRC, /chat\.send\(prompt\)/); assert.match(PAGE_SRC, /chat\.setDraft\(prompt\)/)
  assert.match(PAGE_SRC, /tryPlan\(prompt, \{ busy: chat\.busy, usedUp: Boolean\(usage\?\.usedUp\), chatId: chat\.chatId, count: chat\.messages\.length \}\)/)
  assert.match(PROMPTS_SRC, /onPick\?\.\(p\.text\)/)
})

test('the tabs: Left and Right move and wrap, Home and End jump, Up and Down are left to scroll the page', () => {
  assert.equal(tabForKey('ArrowRight', 0, 4), 1)
  assert.equal(tabForKey('ArrowRight', 3, 4), 0)
  assert.equal(tabForKey('ArrowLeft', 0, 4), 3)
  assert.equal(tabForKey('ArrowLeft', 2, 4), 1)
  assert.equal(tabForKey('Home', 2, 4), 0)
  assert.equal(tabForKey('End', 0, 4), 3)
  for (const key of ['ArrowUp', 'ArrowDown', 'PageDown', ' ', 'Enter', 'Tab', 'a']) assert.equal(tabForKey(key, 1, 4), null, key)
  assert.equal(tabForKey('ArrowRight', 0, 0), null)
  // The component only stops a key the tabs used.
  assert.match(PROMPTS_SRC, /if \(to === null\) return\n\s+e\.preventDefault\(\)/)
  assert.doesNotMatch(PROMPTS_SRC, /ArrowUp|ArrowDown/)
})

test('"Try it" starts a new chat when a saved chat is open, and never clears a chat that is not saved', () => {
  const p = '2 bed under $4,000 near the L'
  // Nothing open: send, no clearing.
  assert.deepEqual(tryPlan(p, {}), { fresh: false, how: 'send' })
  assert.deepEqual(tryPlan(p, { chatId: null, count: 0 }), { fresh: false, how: 'send' })
  // A saved chat with messages: start a new one, then send.
  assert.deepEqual(tryPlan(p, { chatId: 'c1', count: 6 }), { fresh: true, how: 'send' })
  // A chat kept in this tab only (signed out, or saving is off): add to it; clearing would lose it.
  assert.deepEqual(tryPlan(p, { chatId: null, count: 6 }), { fresh: false, how: 'send' })
  // A new saved chat with nothing in it yet is already a fresh chat.
  assert.deepEqual(tryPlan(p, { chatId: 'c1', count: 0 }), { fresh: false, how: 'send' })
  // An answer is being written: nothing is cut off, the words wait in the box.
  assert.deepEqual(tryPlan(p, { chatId: 'c1', count: 6, busy: true }), { fresh: false, how: 'draft' })
  // Today's allowance is used up: the words wait in the box.
  assert.deepEqual(tryPlan(p, { usedUp: true }), { fresh: false, how: 'draft' })
  assert.deepEqual(tryPlan(p, { chatId: 'c1', count: 2, usedUp: true }), { fresh: true, how: 'draft' })
  // A prompt the person has to add to never sends.
  assert.deepEqual(tryPlan(FILL_FROM_NOTES, {}), { fresh: false, how: 'draft' })
  assert.deepEqual(tryPlan(FILL_FROM_NOTES, { chatId: 'c1', count: 2 }), { fresh: true, how: 'draft' })
  // The new chat is sent one render later, once the conversation is empty.
  assert.match(PAGE_SRC, /if \(fresh\) chat\.newChat\(\)/)
  assert.match(PAGE_SRC, /if \(fresh\) \{ setPending\(prompt\); return \}/)
  assert.match(PAGE_SRC, /if \(!pending \|\| !chat \|\| chat\.busy \|\| chat\.chatId \|\| chat\.messages\.length > 0\) return/)
})

// ------------------------------------------------------------ rendered
// The two components, really rendered to HTML (no browser): bundled with
// esbuild (it comes with Vite), with the sign-in, the chat and the switches
// replaced by stand-ins this file sets. What it cannot show: clicks, key
// presses, focus and layout, which need a browser.
const STUBS = {
  'context/AuthContext': `export const useAuth = () => globalThis.__wcd.auth`,
  'context/ChatContext': `export const useChat = () => globalThis.__wcd.chat`,
  'lib/ai': `const f = globalThis.__wcd.flags
    export const AI_ENABLED = f.ai
    export const CHAT_ENABLED = f.ai && f.chat
    export const aiFeature = () => f.ai && f.posterFeature
    ${'export const WEB_SEARCH_ENABLED = f.web'}`,
  'lib/ai?noweb': `const f = globalThis.__wcd.flags
    export const AI_ENABLED = f.ai
    export const CHAT_ENABLED = f.ai && f.chat
    export const aiFeature = () => f.ai && f.posterFeature`,
  'lib/mapbox': `export const mapsEnabled = () => globalThis.__wcd.flags.maps`,
  'lib/messaging': `export const MESSAGING_ON = globalThis.__wcd.flags.messaging`,
  'lib/outside': `export const OUTSIDE_ON = globalThis.__wcd.flags.outside`,
  // The real file, with only its switch replaced ("Add your photos").
  'lib/claim': `export * from ${JSON.stringify(fileURLToPath(new URL('../src/lib/claim.js', import.meta.url)))}
    export const CLAIM_ON = globalThis.__wcd.flags.claim`,
  'lib/verify': `export const VERIFY_ON = globalThis.__wcd.flags.verify === true`,
  'lib/nav': `export * from ${JSON.stringify(fileURLToPath(new URL('../src/lib/nav.js', import.meta.url)))}
    export const WHAT_CUNA_DOES_READY = true`,
  'components/chat/UsageRing': `export const useUsage = () => globalThis.__wcd.usage`,
  'components/NotificationBell': `export default () => null`,
}
const ENTRY = `
  import { createElement as h } from 'react'
  import { renderToStaticMarkup } from 'react-dom/server'
  import { MemoryRouter } from 'react-router-dom'
  import WhatCunaDoes from './src/pages/WhatCunaDoes.jsx'
  import ExamplePrompts from './src/components/chat/ExamplePrompts.jsx'
  import { ShellContext } from './src/components/shell/ShellContext.jsx'
  const SHELL = { chrome: true, side: true, tabs: false, fab: false, quiet: false, desktop: true, collapsed: false, setPageBar() {} }
  const wrap = (el, chrome) => h(MemoryRouter, { initialEntries: ['/what-cuna-does'] }, chrome ? h(ShellContext.Provider, { value: SHELL }, el) : el)
  export const page = (chrome) => renderToStaticMarkup(wrap(h(WhatCunaDoes), chrome))
  export const prompts = (props) => renderToStaticMarkup(wrap(h(ExamplePrompts, props), false))
`
let bundles = null
async function bundle(noWeb) {
  const { build } = await import('esbuild')
  const root = fileURLToPath(new URL('..', import.meta.url))
  const names = Object.keys(STUBS).filter(k => !k.includes('?'))
  const out = join(bundles.dir, noWeb ? 'noweb.mjs' : 'web.mjs')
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
        b.onLoad({ filter: /.*/, namespace: 'stub' }, (args) => ({
          contents: STUBS[noWeb && args.path === 'lib/ai' ? 'lib/ai?noweb' : args.path], loader: 'js', resolveDir: root,
        }))
      },
    }],
  })
  return out
}
let seq = 0
async function load({ auth = { user: null, profile: null }, chat = true, flags = {}, usage = null, noWeb = false } = {}) {
  if (!bundles) bundles = { dir: mkdtempSync(join(tmpdir(), 'wcd-')), files: {} }
  const key = noWeb ? 'noweb' : 'web'
  bundles.files[key] ||= await bundle(noWeb)
  const f = { ai: true, chat: true, messaging: true, maps: true, posterFeature: true, web: true, outside: true, claim: true, ...flags }
  globalThis.__wcd = {
    auth, usage, flags: f,
    chat: chat ? { enabled: f.ai && f.chat, busy: false, chatId: null, messages: [], send() {}, setDraft() {}, newChat() {}, closePanel() {} } : null,
  }
  // The switches are read once, when the file loads: load it again for each case.
  return import(pathToFileURL(bundles.files[key]).href + '?n=' + (++seq))
}
test.after(() => { if (bundles) rmSync(bundles.dir, { recursive: true, force: true }) })

const count = (html, re) => (html.match(re) || []).length
const cards = (html) => count(html, /<li class="wcd-card">/g)
const tries = (html) => count(html, /<button type="button" class="wcd-try">/g)
const RENTER = { user: { id: 'u1' }, profile: { role: 'renter' } }
const POSTER = { user: { id: 'u2' }, profile: { role: 'poster' } }

test('rendered, signed out, everything on: one h1, every renter card has something to press, the poster group has its two buttons', async () => {
  const html = (await load()).page(false)
  assert.equal(count(html, /<h1/g), 1)
  assert.match(html, /<h1 class="wcd-h1">What can Cuna do\?<\/h1>/)
  assert.match(html, /your home-finder/)
  assert.doesNotMatch(html, /AI home-finder/)
  // Plain text: no label above the headline, no picture, no boxed card.
  assert.doesNotMatch(html, /eyebrow|<svg[^>]*sparkle|wcd-icon|card-outline/)
  assert.match(html, /href="\/login\?next=%2Fwhat-cuna-does"/)
  // Agent verification is off here, so its "Checked once" card is not drawn.
  assert.equal(cards(html), items.length - 1)
  assert.match(html, /a person approves the account before a listing can go live/)
  assert.doesNotMatch(html, /license with New York State, and a person checks owners/)
  const on = (await load({ flags: { verify: true } })).page(false)
  assert.equal(cards(on), items.length - 1)
  assert.match(on, /Cuna checks an agent(&#x27;|')s license with New York State, and a person checks owners, before a listing can go live\./)
  assert.doesNotMatch(on, /a person approves the account/)
  // 9 renter prompts (the poster group's are not a visitor's to press).
  assert.equal(tries(html), GROUPS[0].items.filter(i => i.prompt).length)
  for (const i of GROUPS[0].items.filter(x => x.link)) assert.ok(html.includes(`href="${i.link.to}"`), i.link.to)
  for (const to of ['/post-listing', '/leads', '/inbox?tab=requests', '/inbox?tab=messages', '/demand', '/dashboard?tab=listings']) assert.ok(!html.includes(`href="${to}"`), to)
  assert.match(html, /href="\/register\/pro"[^>]*>Create an agent or owner account/)
  assert.match(html, /href="\/for-brokers"/)
  assert.match(html, /<a class="btn-primary" href="\/feed">Browse homes<\/a>/)
  assert.match(html, /No account needed to look around\./)
  assert.equal(count(html, /<section class="wcd-section[^"]*" aria-labelledby="wcd-/g), 4)
  for (const l of LIMITS) assert.ok(html.includes(l.text.replace(/'/g, '&#x27;')), l.id)
  assert.doesNotMatch(html, /[—–]/)
})

test('rendered inside the shell for a renter: the page header holds the one h1, no sign-up buttons', async () => {
  const html = (await load({ auth: RENTER })).page(true)
  assert.equal(count(html, /<h1/g), 1)
  assert.match(html, /<h1 class="page-header-title">What can Cuna do\?<\/h1>/)
  assert.doesNotMatch(html, /href="\/register/)
  assert.doesNotMatch(html, /Sign in/)
  assert.match(html, /href="\/for-brokers"/)
  assert.match(html, /<a class="btn-primary" href="\/feed">Browse homes<\/a>/)
  assert.match(html, /<a class="btn-secondary" href="\/ask">Ask Cuna<\/a>/)
})

test('rendered for a poster: their group comes first with its links and prompts; of a renter\'s screens only Browse, which anyone can open', async () => {
  const html = (await load({ auth: POSTER })).page(true)
  assert.ok(html.indexOf('For agents and owners') < html.indexOf('For renters and buyers'))
  assert.equal(tries(html), GROUPS[1].items.filter(i => i.prompt).length)
  assert.match(html, /Fill a listing from my notes…/)
  // Requests and messages are both in the agent's Inbox; nothing links to the old /leads.
  for (const to of ['/post-listing', '/inbox?tab=requests', '/demand', '/inbox?tab=messages', '/dashboard?tab=listings']) assert.ok(html.includes(`href="${to}"`), to)
  assert.ok(!html.includes('href="/leads"'))
  assert.doesNotMatch(html, /Open Leads|Open Messages|in Leads|in Messages\./)
  for (const to of ['/history', '/alerts', '/inbox?tab=updates']) assert.ok(!html.includes(`href="${to}"`), to)
  // Browse is open to everyone (read-only for a poster), so its links show.
  for (const to of ['/feed', '/feed?map=1']) assert.ok(html.includes(`href="${to}"`), to)
  assert.doesNotMatch(html, /Create an agent or owner account|How posting works/)
  assert.match(html, /<a class="btn-primary" href="\/post-listing">Post a listing<\/a>/)
})

test('rendered with the chat off: no prompt button, no chat card, no link to /ask', async () => {
  const html = (await load({ flags: { chat: false } })).page(false)
  assert.equal(tries(html), 0)
  assert.doesNotMatch(html, /href="\/ask"/)
  assert.doesNotMatch(html, /Tell it what you want|ask Cuna in plain words|Find a home by describing it|Look beyond Cuna|Ask about a listing/)
  assert.match(html, /your home-finder/)
  assert.doesNotMatch(html, /AI home-finder/)
  // Every renter card left still opens something.
  const left = capabilityGroups('visitor', { AI_ENABLED: true, CHAT_ENABLED: false, MESSAGING_ON: true }, { maps: true, posterTools: true })[0].items
  for (const i of left) assert.ok(html.includes(`href="${i.link.to}"`), i.id)
})

test('rendered with every AI switch off: the page never says AI, and the web and AI notes are gone', async () => {
  const html = (await load({ flags: { ai: false, chat: true, messaging: false, maps: false } })).page(false)
  assert.doesNotMatch(html.replace(/<[^>]+>/g, ' '), /\bAI\b/)
  assert.match(html, /your home-finder/)
  assert.equal(tries(html), 0)
  assert.doesNotMatch(html, /can be wrong|found on the web|href="\/inbox"|href="\/feed\?map=1"/)
  assert.match(html, /A like is a private save/)
})

test('rendered: "Look beyond Cuna" shows only when src/lib/ai.js says the web search is on', async () => {
  assert.match((await load()).page(false), /Look beyond Cuna/)
  assert.doesNotMatch((await load({ flags: { web: false } })).page(false), /Look beyond Cuna/)
  // A src/lib/ai.js with no such switch (as it is before the integration
  // edit that adds one): the card stays hidden, and nothing breaks.
  const html = (await load({ noWeb: true })).page(false)
  assert.doesNotMatch(html, /Look beyond Cuna/)
  assert.match(html, /Find a home by describing it/)
  // The warning about web homes stays while the chat is on: it is true either way.
  assert.match(html, /not verified by Cuna/)
})

test('rendered, signed in with no profile yet: one way forward, and no sign-up page', async () => {
  const html = (await load({ auth: { user: { id: 'u3' }, profile: null } })).page(false)
  assert.doesNotMatch(html, /href="\/register/)
  assert.doesNotMatch(html, /href="\/login/)
  assert.equal(count(html, /href="\/profile"[^>]*>Finish your profile/g), 2)
  assert.doesNotMatch(html, /href="\/feed"/)
})

test('rendered prompts: a renter and a visitor get four plain rows and no tabs; a poster gets a tab row', async () => {
  const m = await load()
  // Nothing to learn: the "Find a home" prompts alone, no tab row, one quiet link to the rest.
  for (const role of ['renter', 'visitor']) {
    const html = m.prompts({ role })
    assert.doesNotMatch(html, /role="tab(list|panel)?"|xp-tabs|xp-tab"/, role)
    assert.match(html, /<ul class="xp-list" aria-label="Things to ask">/)
    const cards = [...html.matchAll(/<button type="button" class="xp-card">([^<]+)<\/button>/g)].map(c => c[1])
    assert.deepEqual(cards, groupsFor(role).find(g => g.id === 'find').prompts.map(p => p.text), role)
    assert.equal(cards.length, 4)
    assert.match(html, /<a href="\/what-cuna-does">What can Cuna do\? /)
    assert.deepEqual(shownGroups(role).map(g => g.id), ['find'])
  }
  assert.deepEqual(shownGroups('poster').map(g => g.label), ['For agents and owners', 'Find a home', 'Explore neighborhoods', 'Moving to New York'])
  for (const [role, first, labels] of [
    ['poster', 'For agents and owners', ['For agents and owners', 'Find a home', 'Explore neighborhoods', 'Moving to New York']],
  ]) {
    const html = m.prompts({ role })
    assert.match(html, /<div class="xp-tabs" role="tablist" aria-label="Things to ask">/)
    const tabs = [...html.matchAll(/<button type="button" role="tab" class="xp-tab" id="([^"]+)" aria-selected="(true|false)" aria-controls="([^"]+)" tabindex="(-?\d)">([^<]+)<\/button>/g)]
    assert.deepEqual(tabs.map(t => t[5].replace(/&#x27;/g, "'")), labels, role)
    assert.deepEqual(tabs.filter(t => t[2] === 'true').map(t => t[5]), [first], role)
    // Only the chosen tab is in the Tab order; the rest are reached with the arrow keys.
    assert.deepEqual(tabs.map(t => t[4]), ['0', '-1', '-1', '-1'], role)
    const panel = html.match(/<div role="tabpanel" id="([^"]+)" aria-labelledby="([^"]+)">/)
    assert.equal(panel[1], tabs[0][3]); assert.equal(panel[2], tabs[0][1])
    const n = groupsFor(role)[0].prompts.length
    assert.equal(count(html, /<button type="button" class="xp-card">/g), n, role)
    assert.match(html, /<a href="\/what-cuna-does">What can Cuna do\? /)
  }
  assert.match(m.prompts({ role: 'poster' }), /Fill a listing from my notes…/)
  // While an answer is being written every prompt is switched off; the link can be left out.
  const busy = m.prompts({ role: 'renter', disabled: true, moreLink: false })
  assert.equal(count(busy, /<button type="button" class="xp-card" disabled="">/g), 4)
  assert.doesNotMatch(busy, /what-cuna-does/)
})
