// State-verified brokerages on the Team page and the Dashboard
// (72-verified-brokerages.sql): which card a person sees and the exact
// words, from the database's one answer about them; the page of before
// while script 72 is not applied; no text field once it is. No network, no
// database.  Run: npm run test:team
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  JOIN_LINE, SIGNUP_LINK, TEAM_EMAIL, brokeragePath,
  cleanBrokerageState, noTeamCard, brokerageOpenRow, teamHeader, teamIsVerified, ownerCard, closeAsk,
  shownReason, memberCard, canHideMe, memberShownLine, showDoneLine,
} from '../src/lib/brokerageTeam.js'
import { BROKERAGE_PATH } from '../src/lib/brokerageLink.js'
import { createBrokerageApi } from '../src/lib/brokerages.js'

const root = new URL('../', import.meta.url).pathname
const read = p => readFileSync(join(root, p), 'utf8')

const FIRM = 'SILVER LINE REALTY LLC'
const BID = '00000000-0000-4000-8000-000000000900'
const ME = 'u-me', SAM = 'u-sam'
// brokerage_my_state()'s answer, as section 3(g) of the design gives it.
const me = (extra = {}) => ({ license: 'broker', state_firm_name: FIRM, expired: false, can_open: false, cannot_reason: null, ...extra })
const mine = (extra = {}) => ({ brokerage_id: BID, verified: true, live: true, firm_name: FIRM, needs_update: false, can_close: false, shown: {}, ...extra })
const firmOf = (extra = {}) => ({ brokerage_id: BID, name: FIRM, broker_name: 'Samuel Stone', live: true, ...extra })
const state = (m = {}, mn = null, f = null) => ({ me: me(m), mine: mn, firm: f })

// ---------------------------------------------------------------- on no team
test('on no team: every answer maps to the agreed words, and none of them is a form', () => {
  // A broker who may open: one button, named after the State's record.
  const open = noTeamCard(state({ can_open: true }))
  assert.deepEqual(open, {
    kind: 'open', heading: 'Open your brokerage',
    text: `New York State lists you as a broker with ${FIRM}. Open its page on Cuna and invite your agents.`,
    action: { kind: 'open', label: `Open ${FIRM}` }, link: null,
  })
  // The firm is already on Cuna and live ('taken' for a second broker, or a salesperson of it).
  for (const s of [state({ cannot_reason: 'taken' }, null, firmOf()), state({ license: 'salesperson', cannot_reason: 'not_broker' }, null, firmOf())]) {
    const c = noTeamCard(s)
    assert.equal(c.kind, 'firm_live')
    assert.equal(c.text, `${FIRM} is on Cuna. Ask Samuel Stone to invite you. You accept here or on your Dashboard.`)
    assert.deepEqual(c.link, { label: 'See the page', to: '/brokerage/' + BID })
    assert.equal(c.action, null)
  }
  // On Cuna, page hidden: no link to a page that is not there.
  const hidden = noTeamCard(state({ cannot_reason: 'taken' }, null, firmOf({ live: false })))
  assert.equal(hidden.text, `${FIRM} was opened on Cuna by Samuel Stone. Its page is hidden right now. Write to support@hellocuna.com.`)
  assert.equal(hidden.link, null)
  assert.equal(hidden.action, null)
  // A salesperson or associate broker whose firm is not on Cuna: a link to send, nothing created.
  for (const license of ['salesperson', 'associate']) {
    const c = noTeamCard(state({ license, cannot_reason: 'not_broker' }))
    assert.equal(c.text, `${FIRM} is not on Cuna yet. Only your broker can open it. Send them this link.`)
    assert.deepEqual(c.action, { kind: 'copy', label: 'Copy link' })
  }
  assert.equal(SIGNUP_LINK, 'https://hellocuna.com/register/pro')
  assert.equal(TEAM_EMAIL, 'support@hellocuna.com')
  // The license check is not finished, or the license on record ran out.
  const finish = noTeamCard(state({ license: 'none', state_firm_name: null, cannot_reason: 'finish_check' }), { verifyTo: '/get-verified' })
  assert.equal(finish.text, 'Finish your license check first. Then a broker can open their brokerage here.')
  assert.deepEqual(finish.link, { label: 'Get verified', to: '/get-verified' })
  const expired = noTeamCard(state({ expired: true, cannot_reason: 'expired' }), { verifyTo: '/profile' })
  assert.equal(expired.text, 'Your license on record has expired. Check your license again.')
  assert.deepEqual(expired.link, { label: 'Get verified', to: '/profile' })
  // The State record has no business name.
  const noFirm = noTeamCard(state({ state_firm_name: null, cannot_reason: 'no_firm' }))
  assert.equal(noFirm.text, 'The State record shows no business name for your license, so there is no brokerage to open.')
  assert.equal(noFirm.action, null)
  assert.equal(noFirm.link, null)
  // An owner listing their own property, and any answer not understood: today's line.
  for (const s of [state({ license: 'none', state_firm_name: null, cannot_reason: 'not_broker' }), state({ cannot_reason: 'on_team' }), state({ cannot_reason: 'something_new' }), {}, null, undefined, 'x']) {
    assert.deepEqual(noTeamCard(s), { kind: 'join', heading: '', text: JOIN_LINE, action: null, link: null })
  }
  assert.equal(JOIN_LINE, 'Joining a team? Ask the team owner to invite you. You accept here or on your Dashboard.')
  // A salesperson with no business name on record has nothing to send their broker.
  assert.equal(noTeamCard(state({ license: 'salesperson', state_firm_name: '', cannot_reason: 'not_broker' })).kind, 'join')
})

test('"may open" needs a plain yes from the database with no reason against it', () => {
  assert.equal(cleanBrokerageState(state({ can_open: true })).me.canOpen, true)
  assert.equal(cleanBrokerageState(state({ can_open: 'true' })).me.canOpen, false)
  assert.equal(cleanBrokerageState(state({ can_open: 1 })).me.canOpen, false)
  assert.equal(cleanBrokerageState(state({ can_open: true, cannot_reason: 'taken' })).me.canOpen, false)
  assert.equal(cleanBrokerageState(null), null)
  assert.equal(cleanBrokerageState('nope'), null)
  // No Open button without a State name to open: the name is never typed.
  assert.equal(noTeamCard(state({ can_open: true, state_firm_name: '  ' })).kind, 'join')
  // Cleaning twice changes nothing.
  const once = cleanBrokerageState(state({ can_open: true }, mine()))
  assert.equal(cleanBrokerageState(once), once)
  // A live page needs a firm row: `live` alone on a typed-name team is not believed.
  assert.equal(cleanBrokerageState(state({}, mine({ verified: false, live: true }))).mine.live, false)
})

test('the Dashboard row: only a broker on no team who may open', () => {
  assert.deepEqual(brokerageOpenRow(state({ can_open: true })), {
    kind: 'open', key: 'open-brokerage', id: 'open-brokerage',
    title: `Open ${FIRM} on Cuna`, sub: `New York State lists you as a broker with ${FIRM}.`,
    can: false, needsVerify: false,
  })
  assert.equal(brokerageOpenRow(state({ can_open: true }, mine({ verified: false }))), null, 'on a team: the Team page asks instead')
  assert.equal(brokerageOpenRow(state({ can_open: false, cannot_reason: 'not_broker' })), null)
  assert.equal(brokerageOpenRow(state({ can_open: true, cannot_reason: 'taken' }, null, firmOf())), null)
  assert.equal(brokerageOpenRow(null), null, 'script 72 not applied: no row')
  assert.equal(brokerageOpenRow(undefined), null)

  const ui = read('src/components/team/TeamRequests.jsx')
  assert.match(ui, /export function useTeamRequests\(profile, \{ openRow = true \} = \{\}\)/)
  assert.match(ui, /openRow \? getMyBrokerageState\(\) : null/)
  assert.match(ui, /open: brokerageOpenRow\(firm\?\.data\)/)
  // The row is a link to Team: nothing is opened from the Dashboard, and it has no Accept or Decline.
  const row = ui.slice(ui.indexOf("if (item.kind === 'open')"), ui.indexOf('const Icon = ICON[item.kind]'))
  assert.match(row, /<Link className="pd-row-title" to=\{DEST\.team\.path\}>\{item\.title\}<\/Link>/)
  assert.ok(!/<Button|answer\(/.test(row))
  // The Team page draws the card itself, so it does not ask for the row.
  assert.match(read('src/pages/Team.jsx'), /const waiting = useTeamRequests\(profile, \{ openRow: false \}\)/)
})

// ---------------------------------------------------------------- on a team: the owner
test('the owner of a team: verify, update, hidden, taken, each in the agreed words', () => {
  const typed = mine({ verified: false, live: false, firm_name: null })
  // A typed-name team whose owner is a broker.
  assert.deepEqual(ownerCard(state({ can_open: true }, typed)), {
    kind: 'verify', heading: 'Verify this brokerage',
    text: `Its name becomes ${FIRM}, as New York State lists it. Your team stays as it is.`,
    action: { kind: 'open', label: 'Verify' }, link: null,
  })
  // A typed-name team whose owner is not a broker.
  const notBroker = ownerCard(state({ license: 'salesperson', cannot_reason: 'not_broker' }, typed))
  assert.equal(notBroker.text, 'Only a broker with a New York State broker license can verify a brokerage. You can hand this team to a broker on it.')
  assert.equal(notBroker.action, null)
  // The firm is held by another brokerage (typed team, or a verified one that moved).
  for (const mn of [typed, mine({ live: false, needs_update: true })]) {
    assert.equal(ownerCard(state({ cannot_reason: 'taken' }, mn, firmOf())).text, `${FIRM} is on Cuna under Samuel Stone.`)
  }
  assert.equal(ownerCard(state({ cannot_reason: 'expired', expired: true }, typed)).text, 'Your license on record has expired. Check your license again.')
  assert.equal(ownerCard(state({ license: 'none', cannot_reason: 'finish_check' }, typed)).text, 'Finish your license check first. Then a broker can open their brokerage here.')
  assert.equal(ownerCard(state({ cannot_reason: 'no_firm', state_firm_name: null }, typed)).text, 'The State record shows no business name for your license, so there is no brokerage to open.')
  assert.equal(ownerCard(state({}, typed)), null, 'nothing to say')

  // Live and in step with the State record: no card, the header says it.
  assert.equal(ownerCard(state({ can_open: true }, mine())), null)
  // The State record now names another firm.
  const moved = ownerCard(state({ can_open: true, state_firm_name: 'NEW FIRM INC' }, mine({ live: false, needs_update: true })))
  assert.deepEqual(moved, {
    kind: 'update', heading: '', text: 'Your State record names NEW FIRM INC. Update to show the page.',
    action: { kind: 'open', label: 'Update from the State record' }, link: null,
  })
  // After a hand-over the record did not move: the new principal broker says yes.
  const handed = ownerCard(state({ can_open: true, state_firm_name: 'Silver Line Realty, LLC' }, mine({ live: false, needs_update: true })))
  assert.equal(handed.text, 'Your State record names Silver Line Realty, LLC. Update to show the page.')
  assert.deepEqual(handed.action, { kind: 'open', label: 'Show the page' })
  // Hidden for another reason.
  const hidden = ownerCard(state({ license: 'none', cannot_reason: 'finish_check' }, mine({ live: false })), { verifyTo: '/get-verified' })
  assert.equal(hidden.text, 'Your page is hidden until your license check is complete.')
  assert.deepEqual(hidden.link, { label: 'Get verified', to: '/get-verified' })
  assert.equal(hidden.action, null)
  // No longer a broker: the check is complete, so no "Get verified" link.
  const demoted = ownerCard(state({ license: 'salesperson', cannot_reason: 'not_broker' }, mine({ live: false })), { verifyTo: '/get-verified' })
  assert.deepEqual(demoted, {
    kind: 'not_broker', heading: '', action: null, link: null,
    text: 'Your page is hidden. Only a broker with a New York State broker license can show it. You can hand this team to a broker on it.',
  })
  const lapsed = ownerCard(state({ expired: true, cannot_reason: 'expired' }, mine({ live: false })))
  assert.equal(lapsed.text, 'Your license on record has expired. Check your license again.')
  assert.equal(lapsed.link.label, 'Get verified')
  // An update the database would refuse is not offered.
  assert.equal(ownerCard(state({ can_open: false }, mine({ live: false, needs_update: true }))).kind, 'hidden')
  assert.equal(ownerCard(state({ can_open: true }, null)), null, 'on no team there is no owner card')
})

test('the header and "Close this brokerage"', () => {
  assert.deepEqual(teamHeader(state({}, mine())), { name: FIRM, to: '/brokerage/' + BID, linkLabel: 'See your public page' })
  assert.equal(brokeragePath(BID), '/brokerage/' + BID)
  // One address, three places: the Team links, the agent page and listing links, and the route.
  assert.equal(brokeragePath(BID), BROKERAGE_PATH + BID)
  assert.ok(read('src/main.jsx').includes(`<Route path="${BROKERAGE_PATH}:id"`))
  for (const mn of [mine({ live: false }), mine({ verified: false }), null]) assert.equal(teamHeader(state({}, mn)), null)
  assert.equal(teamHeader(null), null)
  assert.equal(teamIsVerified(state({}, mine({ live: false }))), true)
  assert.equal(teamIsVerified(state({}, mine({ verified: false }))), false)
  assert.equal(teamIsVerified(null), false)

  assert.deepEqual(closeAsk(state({ can_open: true }, mine({ can_close: true }))), {
    link: 'Close this brokerage', title: `Close ${FIRM} on Cuna?`,
    message: 'Its page goes away. You can open it again later.', confirmLabel: 'Close brokerage',
  })
  // "Open it again" is promised only to someone the database would let open one now.
  assert.equal(closeAsk(state({ license: 'salesperson', cannot_reason: 'not_broker' }, mine({ can_close: true, live: false }))).message, 'Its page goes away. This cannot be undone.')
  // A typed-name team has no page, and its owner may not be able to start a team ever again.
  const typedOwner = closeAsk(state({ license: 'salesperson', cannot_reason: 'not_broker' }, mine({ can_close: true, verified: false, live: false, firm_name: null })), 'Typed Team')
  assert.equal(typedOwner.title, 'Close Typed Team on Cuna?')
  assert.equal(typedOwner.message, 'The team goes away. This cannot be undone.')
  assert.equal(closeAsk(state({ can_open: true }, mine({ can_close: true, verified: false, live: false, firm_name: null })), 'Typed Team').message, 'The team goes away. You can open it again later.')
  assert.equal(closeAsk(state({}, mine())), null, 'with members: remove them or hand the brokerage over first')
  assert.equal(closeAsk(null), null)
})

// ---------------------------------------------------------------- on a team: each member
test('each member reason maps to the agreed line', () => {
  const shown = { a: 'ok', b: 'not_opted_in', c: 'other_firm', d: 'not_verified', e: 'expired', f: 'no_state_record', g: 'something_new' }
  const s = state({}, mine({ shown }))
  const row = (id, extra = {}) => ({ user_id: id, ...extra })
  assert.equal(memberShownLine(s, row('a')), 'On the public page')
  // The brokerage's page is down (the broker's license lapsed, or a hand-over waits for the new broker's yes): nobody is on it.
  const down = state({}, mine({ live: false, shown: { a: 'ok', b: 'not_opted_in' } }))
  assert.equal(memberShownLine(down, row('a')), 'The page is hidden right now.')
  assert.equal(memberShownLine(down, row('b')), 'Not on the public page. They have not chosen to be shown.')
  assert.equal(showDoneLine(s), 'You are on the public page')
  assert.equal(showDoneLine(down), 'Saved. The page is hidden right now.')
  assert.equal(showDoneLine(null), 'Saved. The page is hidden right now.')
  assert.equal(memberShownLine(s, row('b')), 'Not on the public page. They have not chosen to be shown.')
  assert.equal(memberShownLine(s, row('c', { license_source: 'state', state_business_name: ' COMPASS INC ' })), 'Not on the public page. The State record names COMPASS INC.')
  assert.equal(memberShownLine(s, row('d')), 'Not on the public page. Not verified yet.')
  assert.equal(memberShownLine(s, row('e')), 'Not on the public page. The license on record has expired.')
  assert.equal(memberShownLine(s, row('f')), 'Not on the public page. No State license on record.')
  // A word the page does not know, a member the database said nothing about: no line.
  assert.equal(memberShownLine(s, row('g')), '')
  assert.equal(memberShownLine(s, row('z')), '')
  assert.equal(memberShownLine(s, null), '')
  // A name that was only typed at sign-up is never called the State's record.
  assert.equal(memberShownLine(s, row('c', { license_source: 'typed', state_business_name: 'COMPASS INC' })), 'Not on the public page. The State record names another brokerage.')
  // A member reading their own row: their own State name, and no "They" line (the card asks instead).
  const own = state({ license: 'salesperson', state_firm_name: 'COMPASS INC' }, mine({ shown: { [ME]: 'other_firm' } }))
  assert.equal(memberShownLine(own, row(ME), { self: true }), 'Not on the public page. The State record names COMPASS INC.')
  assert.equal(memberShownLine(state({}, mine({ shown: { [ME]: 'not_opted_in' } })), row(ME), { self: true }), '')
  // A typed-name team has no public page: no line, the old note stays.
  assert.equal(memberShownLine(state({}, mine({ verified: false, shown })), row('a')), '')
  assert.equal(shownReason(state({}, mine({ verified: false, shown })), 'a'), '')
  assert.equal(memberShownLine(null, row('a')), '')
})

test('"Show me" is asked of the member themself; "Hide me" only once shown', () => {
  const ask = memberCard(state({ license: 'salesperson' }, mine({ shown: { [ME]: 'not_opted_in' } })), ME)
  assert.deepEqual(ask, {
    kind: 'ask', heading: `Show your name on ${FIRM}'s public page?`,
    text: 'Your name and license type appear there with your Cunas.',
    action: { kind: 'show', label: 'Show me' }, link: null,
  })
  for (const reason of ['ok', 'other_firm', 'not_verified', 'expired', 'no_state_record']) {
    assert.equal(memberCard(state({}, mine({ shown: { [ME]: reason } })), ME), null, reason)
  }
  // Never for someone else, never on a team with no public page, never without an answer.
  assert.equal(memberCard(state({}, mine({ shown: { [SAM]: 'not_opted_in' } })), ME), null)
  assert.equal(memberCard(state({}, mine({ verified: false, shown: { [ME]: 'not_opted_in' } })), ME), null)
  assert.equal(memberCard(null, ME), null)
  assert.equal(memberCard(state({}, mine({ shown: { [ME]: 'not_opted_in' } })), ''), null)
  assert.equal(canHideMe(state({}, mine({ shown: { [ME]: 'ok' } })), ME), true)
  assert.equal(canHideMe(state({}, mine({ shown: { [ME]: 'not_opted_in' } })), ME), false)
  assert.equal(canHideMe(state({}, mine({ shown: { [SAM]: 'ok' } })), ME), false)

  // The component sends a yes or a no for the caller only: no id is passed to the lib.
  const ui = read('src/components/team/BrokerageStatus.jsx')
  assert.match(ui, /kind === 'open' \? await openBrokerage\(\) : await showMe\(true\)/)
  assert.match(ui, /await showMe\(false\)/)
  assert.match(ui, /await closeBrokerage\(\)/)
  // "Brokerage closed" only on the database's plain yes; false (owns none any more) is not a success.
  assert.match(ui, /const \{ data, error \} = await closeBrokerage\(\)/)
  assert.match(ui, /if \(error \|\| data !== true\) \{/)
  assert.match(ui, /toast\.success\(kind === 'show' \? showDoneLine\(state\) : DONE\.open\)/)
  assert.ok(!/showMe\([^)]*(user|id)/i.test(ui))
  const page = read('src/pages/Team.jsx')
  assert.match(page, /\{m\.user_id === user\.id && !isOwner && canHideMe\(firmState, m\.user_id\) && <HideMe onChanged=\{firmChanged\} \/>\}/)
  assert.match(page, /\{firmState && isOwner && <CloseBrokerage state=\{firmState\} name=\{brokerageName\} onChanged=\{firmChanged\} \/>\}/)
})

// ---------------------------------------------------------------- the page, before and after script 72
test('before script 72 the Team page is today\'s page, create form included', async () => {
  // The lib's answer for a database without the script: missing, quietly.
  const api = createBrokerageApi(async () => ({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } }), { storage: null })
  const res = await api.getMyBrokerageState()
  assert.equal(res.missing, true)
  assert.equal(res.data, null)

  const page = read('src/pages/Team.jsx')
  // "Missing" leaves `firm` null, and everything new is behind it.
  assert.match(page, /setFirm\(mine\.missing \? null : \{ state: mine\.error \? null : mine\.data, failed: Boolean\(mine\.error\) \}\)/)
  assert.match(page, /const firmState = firm && !firm\.failed \? firm\.state : null/)
  assert.match(page, /\{firmState && <BrokerageStatus state=\{firmState\} onTeam isOwner=\{isOwner\} userId=\{user\.id\} onChanged=\{firmChanged\} \/>\}/)
  assert.match(page, /\{firmVerified \? \(/)
  assert.match(page, /\) : has70 && stateBrokerageNote\(m, brokerageName, \{ principal: isOwner \}\) && \(/, 'the old note stays for a team with no public page')
  // The old form is still there, reached only when `firm` is null.
  assert.match(page, /\) : team\.length === 0 && firm \? \(\s*<BrokerageStatus state=\{firm\.state\} onChanged=\{firmChanged\} \/>\s*\) : team\.length === 0 \? \(\s*<Card className="pd-stack">\s*<h2 className="pd-h2">Create your brokerage<\/h2>/)
  assert.ok(page.includes('label="Brokerage name"'))
  assert.ok(page.includes('await createBrokerageFor(user.id, name)'))
  assert.match(read('src/lib/teams.js'), /export async function createBrokerageFor\(ownerId, name\)/, 'teams.js is not changed')
  // Nothing new renders from a null answer.
  assert.equal(teamHeader(null), null)
  assert.equal(ownerCard(null), null)
  assert.equal(memberCard(null, ME), null)
  assert.equal(closeAsk(null), null)
  assert.equal(brokerageOpenRow(null), null)
})

test('with script 72 answering there is no text field: the name is the State\'s', () => {
  // Nothing the Team page draws for script 72 has a field, an input or a form.
  for (const f of ['src/components/team/BrokerageStatus.jsx', 'src/lib/brokerageTeam.js']) {
    const code = read(f)
    assert.ok(!/<Field|<input|<textarea|<form|onSubmit|maxLength/.test(code), f + ' has a field')
  }
  assert.ok(!/\bField\b/.test(read('src/components/team/BrokerageStatus.jsx')))
  // The writes carry no name: opening sends nothing at all.
  const ui = read('src/components/team/BrokerageStatus.jsx')
  assert.ok(!/openBrokerage\([^)]/.test(ui))
  assert.ok(!/closeBrokerage\([^)]/.test(ui))
  // The page: the form's only place is the branch after "72 answered".
  const page = read('src/pages/Team.jsx')
  assert.equal((page.match(/label="Brokerage name"/g) || []).length, 1)
  assert.ok(page.indexOf('team.length === 0 && firm ? (') < page.indexOf('label="Brokerage name"'))
  // A load failure of the 72 answer never falls back to the typed form.
  assert.match(page, /\) : team\.length === 0 && firm\?\.failed \? \(\s*<EmptyState icon=\{AlertTriangle\} tone="alert" title="This did not load"/)
  assert.ok(page.indexOf('team.length === 0 && firm?.failed ? (') < page.indexOf('team.length === 0 && firm ? ('))
})

test('an old tab after script 72: the refused insert asks again and redraws, or says "Refresh the page."', () => {
  const page = read('src/pages/Team.jsx')
  const at = page.indexOf("if (error?.code === '42501') {")
  assert.ok(at > 0)
  const block = page.slice(at, page.indexOf("toast.success('Brokerage created')"))
  assert.match(block, /forgetMissing\(\)\s*const again = await getMyBrokerageState\(\)\s*if \(!again\.missing\) \{/)
  assert.match(block, /if \(again\.error\) \{ setNameError\('Refresh the page\.'\); return \}/)
  assert.match(block, /setFirm\(\{ state: again\.data, failed: false \}\)\s*return/)
  // Still missing (script 72 really is not applied): today's sentence, unchanged.
  assert.ok(block.includes("setNameError(error.code === '42501' ? 'Only verified agents can create a brokerage.' : friendlyDbError(error, 'Not created. Try again.'))"))
})

// ---------------------------------------------------------------- what this never touches, and the words
test('the Team part reads and writes through the one lib, and names nothing of script 72 itself', () => {
  for (const f of ['src/components/team/BrokerageStatus.jsx', 'src/lib/brokerageTeam.js', 'src/pages/Team.jsx', 'src/components/team/TeamRequests.jsx']) {
    const code = read(f)
    assert.ok(!/brokerage_(public|of|my_state|open|close|show_me|firms|roster|state_key|is_live|member_shown)/.test(code), f + ' names a script 72 object')
    assert.ok(!code.includes('cuna_team72'), f)
  }
  const ui = read('src/components/team/BrokerageStatus.jsx')
  assert.ok(!ui.includes("lib/supabase'"))
  assert.ok(!/\.rpc\(|\.from\(|fetch\(|\/api\/|mailto:/.test(ui))
  assert.match(ui, /import \{ openBrokerage, closeBrokerage, showMe \} from '\.\.\/\.\.\/lib\/brokerages'/)
  assert.match(ui, /import \{ Button, Card, ConfirmDialog \} from '\.\.\/ui'/)
  // The pure file imports one rule file and nothing of the browser.
  const lib = read('src/lib/brokerageTeam.js')
  assert.deepEqual(lib.match(/^import .*$/gm), ["import { normKey } from './verifyRules.js'"])
  assert.ok(!/import\.meta|window\.|document\./.test(lib))
  // No fuzzy match decides anything: the loose firm-name check of script 70 is not used.
  assert.ok(!/stateBrokerageCheck|firmWords/.test(lib))
  // A refusal is shown in the database's words, never as raw text put into a sentence.
  assert.match(ui, /toast\.error\(friendlyDbError\(error, 'Not saved\. Try again\.'\)\)/)
  // The new styles: tokens only.
  const css = read('src/styles/pages/poster.css')
  const added = css.slice(css.indexOf('State-verified brokerages on Team'))
  assert.match(added, /\.pd-firm-line \{/)
  assert.ok(!/#[0-9a-f]{3,8}\b|rgba?\(|\d+px/i.test(added), 'tokens only')
})

test('wording: plain, no dashes, Cuna is never the broker, no price, no promise of a reply', () => {
  for (const f of ['src/components/team/BrokerageStatus.jsx', 'src/lib/brokerageTeam.js']) {
    const code = read(f)
    assert.ok(!/[—–]/.test(code), f + ' has a dash')
    assert.ok(!/Cuna (is|as) (a |your )?(broker|agent)|Cuna's (broker|agent)s?\b|broker Cuna/i.test(code), f)
    assert.ok(!/background checked|vetted|trusted|guaranteed/i.test(code), f)
  }
  const typed = mine({ verified: false, live: false, firm_name: null })
  const cards = [
    noTeamCard(state({ can_open: true })),
    noTeamCard(state({ cannot_reason: 'taken' }, null, firmOf())),
    noTeamCard(state({ cannot_reason: 'taken' }, null, firmOf({ live: false }))),
    noTeamCard(state({ license: 'salesperson', cannot_reason: 'not_broker' })),
    noTeamCard(state({ license: 'none', cannot_reason: 'finish_check' })),
    noTeamCard(state({ cannot_reason: 'expired' })),
    noTeamCard(state({ cannot_reason: 'no_firm' })),
    noTeamCard(null),
    ownerCard(state({ can_open: true }, typed)),
    ownerCard(state({ cannot_reason: 'not_broker' }, typed)),
    ownerCard(state({ cannot_reason: 'taken' }, typed, firmOf())),
    ownerCard(state({ can_open: true, state_firm_name: 'NEW FIRM INC' }, mine({ live: false, needs_update: true }))),
    ownerCard(state({ cannot_reason: 'finish_check' }, mine({ live: false }))),
    memberCard(state({}, mine({ shown: { [ME]: 'not_opted_in' } })), ME),
  ]
  const ask = closeAsk(state({}, mine({ can_close: true })))
  const reasons = ['ok', 'not_opted_in', 'other_firm', 'not_verified', 'expired', 'no_state_record']
  const said = [
    ...cards.flatMap(c => [c.heading, c.text, c.action?.label, c.link?.label]),
    ask.link, ask.title, ask.message, ask.confirmLabel,
    brokerageOpenRow(state({ can_open: true })).title, brokerageOpenRow(state({ can_open: true })).sub,
    teamHeader(state({}, mine())).linkLabel,
    ...reasons.map(r => memberShownLine(state({}, mine({ shown: { x: r } })), { user_id: 'x' })),
    'Hide me',
  ].filter(Boolean)
  assert.ok(said.length >= 30, String(said.length))
  for (const line of said) {
    assert.ok(!/[—–!]/.test(line), line)
    assert.ok(!/promise|will reply|replies? within|get back to you|emailed|we will email/i.test(line), line)
    assert.ok(!/\bfree\b|\$|\bcosts?\b|\bfee\b|\bpric/i.test(line), line)
    assert.ok(!/Cuna (is|as) (a |your )?(broker|agent)/i.test(line), line)
  }
  assert.ok(read('src/components/team/BrokerageStatus.jsx').includes('>Hide me</Button>'))
  // The help text is true before and after script 72.
  assert.ok(read('src/lib/helpContent.js').includes('A brokerage’s broker invites verified agents, then sees and updates every team Cuna in Team (Dashboard, then More). Leads still go to the agent who posted.'))
})
