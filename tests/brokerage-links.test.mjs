// State-verified brokerages (72-verified-brokerages.sql): the link from a
// person to their brokerage's public page, on the agent page and on a
// listing's "Listed by" line. No row means exactly what was drawn before.
// No network, no database.  Run: npm run test:brokerage
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { BROKERAGE_PATH, BROKER_PREFIX, brokerageLink } from '../src/lib/brokerageLink.js'
import { BROKERAGE_FUNCTIONS, createBrokerageApi } from '../src/lib/brokerages.js'

const root = new URL('../', import.meta.url).pathname
const read = p => readFileSync(join(root, p), 'utf8')
const noComments = s => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\/.*$/gm, '')

const AGENT = '11111111-1111-4111-8111-111111111111'
const FIRM = '22222222-2222-4222-8222-222222222222'
const row = (over = {}) => ({ profile_id: AGENT, brokerage_id: FIRM, brokerage_name: 'STATE REALTY LLC', is_broker: false, ...over })

// ---------------------------------------------------------------- the pure rule
test('a row gives the page address and the State name; the broker gets "Broker at"', () => {
  assert.deepEqual(brokerageLink(row()), { to: '/brokerage/' + FIRM, name: 'STATE REALTY LLC', prefix: '', label: 'STATE REALTY LLC' })
  assert.deepEqual(brokerageLink(row({ is_broker: true })), {
    to: '/brokerage/' + FIRM, name: 'STATE REALTY LLC', prefix: 'Broker at ', label: 'Broker at STATE REALTY LLC',
  })
  assert.equal(BROKERAGE_PATH, '/brokerage/')
  assert.equal(BROKER_PREFIX, 'Broker at ')
  assert.equal(brokerageLink(row({ brokerage_name: '  COMPASS  ' })).name, 'COMPASS')
  // Only a real true makes someone the broker.
  for (const v of [undefined, null, 'true', 1, 'false']) assert.equal(brokerageLink(row({ is_broker: v })).prefix, '', String(v))
})

test('no row, or a row no safe link can be made from, is null', () => {
  for (const v of [undefined, null, false, '', 0, 'x', [], {}]) assert.equal(brokerageLink(v), null, JSON.stringify(v))
  // undefined is "still asking" and null is "none" in useBrokerageOf: both draw today's line.
  for (const id of [undefined, null, '', 'made-up', '../admin', FIRM + '/x', 7, {}]) assert.equal(brokerageLink(row({ brokerage_id: id })), null, String(id))
  for (const name of [undefined, null, '', '   ', 7, {}]) assert.equal(brokerageLink(row({ brokerage_name: name })), null, String(name))
})

test('the link carries nothing but the brokerage id and its name', () => {
  const link = brokerageLink({ ...row(), email: 'a@b.co', phone: '212', license_number: '10401234567', profile_id: AGENT })
  assert.deepEqual(Object.keys(link).sort(), ['label', 'name', 'prefix', 'to'])
  assert.ok(!JSON.stringify(link).includes(AGENT))
  for (const s of ['a@b.co', '212', '10401234567']) assert.ok(!JSON.stringify(link).includes(s), s)
})

test('script 72 not applied: the lib answers "none", so the link is null and nothing errors', async () => {
  const calls = []
  const rpc = async (fn, args) => { calls.push({ fn, args }); return { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } } }
  const api = createBrokerageApi(rpc, { defer: fn => fn() })
  assert.equal(brokerageLink(await api.brokerageFor(AGENT)), null)
  assert.equal(brokerageLink(await api.brokerageFor(FIRM)), null)
  assert.equal(calls.length, 1, 'the second person asks nothing once the script is known to be missing')
})

test('a row from the lib becomes a link, and a person with none stays plain', async () => {
  const rpc = async (fn, args) => ({ data: args.p_ids.filter(id => id === AGENT).map(id => row({ profile_id: id, is_broker: true })), error: null })
  const api = createBrokerageApi(rpc, { defer: fn => fn() })
  assert.equal(brokerageLink(await api.brokerageFor(AGENT)).label, 'Broker at STATE REALTY LLC')
  assert.equal(brokerageLink(await api.brokerageFor(FIRM)), null)
})

test('brokerageLink.js is pure: no database client, no request, no flag', () => {
  const code = read('src/lib/brokerageLink.js')
  assert.ok(!/supabase|\.rpc\(|fetch\(|import\.meta|useEffect|useState/.test(code))
  assert.deepEqual(code.match(/^import .*$/gm), ["import { isBrokerageId } from './brokerages.js'"])
  for (const fn of BROKERAGE_FUNCTIONS) assert.ok(!code.includes(fn), fn)
})

// ---------------------------------------------------------------- the agent page
test('agent page: a row makes the brokerage line a link; no row is the line as it was', () => {
  const page = read('src/pages/AgentPage.jsx')
  assert.match(page, /import \{ useBrokerageOf \} from '\.\.\/lib\/brokerages'/)
  assert.match(page, /import \{ brokerageLink \} from '\.\.\/lib\/brokerageLink'/)
  // Asked only once agent_public() has answered with a person, like the badge.
  assert.match(page, /const firm = brokerageLink\(useBrokerageOf\(found \? id : null\)\)/)
  // Every hook sits above the first early return.
  assert.ok(page.indexOf('useBrokerageOf(found') < page.indexOf('if (agent === undefined)'))
  // With a row: the existing pp-link class, "Broker at" as plain words in front.
  assert.ok(page.includes('<span>{firm.prefix}<Link className="pp-link" to={firm.to}>{firm.name}</Link></span>'))
  // Without: today's markup, character for character, and today's source of the name.
  assert.ok(page.includes('<div className="pp-hero-line"><Building2 size={15} aria-hidden="true" /><span>{brokerage}</span></div>'))
  assert.match(page, /\{firm \? \([\s\S]{0,220}\) : brokerage && \(\s*<div className="pp-hero-line"><Building2 /)
  assert.ok(page.includes('const brokerage = brokerageName(agent, badge, { verifyOn: VERIFY_ON })'))
  assert.equal((page.match(/<Building2 /g) || []).length, 2, 'one brokerage line, drawn one of two ways')
  assert.equal((page.match(/firm\./g) || []).length, 3, 'the row is used on the brokerage line only')
  // The page builds no address itself and asks the database nothing itself.
  assert.ok(!page.includes('/brokerage/'))
  assert.ok(!/supabase|\.rpc\(|fetch\(/.test(page))
  for (const fn of BROKERAGE_FUNCTIONS) assert.ok(!page.includes(fn), fn)
  assert.ok(!page.includes('BrokerageMark'), 'the mark belongs to the brokerage page')
})

// ---------------------------------------------------------------- the listing's "Listed by" line
test('listing line: the hook is inside AgentRow, a row gives a link, no row is the line as it was', () => {
  const card = read('src/components/listing/detail/AgentCard.jsx')
  assert.match(card, /import \{ useBrokerageOf \} from '\.\.\/\.\.\/\.\.\/lib\/brokerages'/)
  assert.match(card, /import \{ brokerageLink \} from '\.\.\/\.\.\/\.\.\/lib\/brokerageLink'/)
  const rowAt = card.indexOf('function AgentRow({ posterId, name }) {')
  assert.ok(rowAt > 0, 'the AgentRow props changed')
  const before = card.slice(0, rowAt)
  const inRow = card.slice(rowAt)
  assert.ok(!noComments(before).replace(/^import .*$/gm, '').includes('useBrokerageOf'), 'the hook is not in AgentCard itself')
  // Asked only for someone agent_public() returned, one hook per row (the lib shares the request).
  assert.match(inRow, /const firm = brokerageLink\(useBrokerageOf\(agent \? posterId : null\)\)/)
  assert.equal((card.match(/useBrokerageOf\(/g) || []).length, 1)
  assert.ok(inRow.indexOf('useBrokerageOf(') < inRow.indexOf('if (!shown) return null'), 'a hook after an early return')
  // With a row: the existing ld-link class on the existing line.
  assert.ok(inRow.includes('? <div className="ld-agent-line"><Link className="ld-link" to={firm.to}>{firm.name}</Link></div>'))
  // Without: today's line, character for character.
  assert.ok(inRow.includes(': (badge?.brokerage_name || agent?.brokerage_name) && <div className="ld-agent-line">{badge?.brokerage_name || agent.brokerage_name}</div>}'))
  assert.equal((card.match(/firm\./g) || []).length, 2, 'the row is used on the brokerage line only')
  assert.ok(!card.includes('/brokerage/'))
  assert.ok(!card.includes('supabase'))
  for (const fn of BROKERAGE_FUNCTIONS) assert.ok(!card.includes(fn), fn)
})

test('the AgentRow pin of the team tests still matches, and the rest of the card is untouched', () => {
  const card = read('src/components/listing/detail/AgentCard.jsx')
  assert.match(card, /<AgentRow posterId=\{posterId\} name=\{name\} \/>\s*\{others\.map\(a => <AgentRow key=\{a\.agent_id\} posterId=\{a\.agent_id\} name=\{a\.name\} \/>\)\}/)
  assert.equal((card.match(/<h2 className="heading ld-h">Listed by<\/h2>/g) || []).length, 1)
  assert.equal((card.match(/<LicensedAgentPill /g) || []).length, 1)
  assert.match(card, /usePosterBadge\(VERIFY_ON && agent \? posterId : null\)/)
  assert.ok(card.includes("<Link className=\"ld-link ld-agent-link\" to={'/agent/' + posterId}>"))
  assert.ok(card.includes('{agent && <div className="ld-agent-line">{badge ? badgeLicenseLine(badge) : license}</div>}'))
})

test('no new words a person reads beyond "Broker at", and no new style', () => {
  for (const f of ['src/pages/AgentPage.jsx', 'src/components/listing/detail/AgentCard.jsx', 'src/lib/brokerageLink.js']) {
    const code = noComments(read(f))
    assert.ok(!/[—–]/.test(code), f + ': an em or en dash')
    assert.ok(!/\bCuna (is|as) (a|an|your) (broker|agent)\b/i.test(code), f)
    assert.ok(!/style=\{\{|#[0-9a-f]{3,8}\b|rgb\(/i.test(code.replace(/NY DOS (license )?#\$\{/g, '')), f + ': a hand-written style')
  }
  // The two classes used already exist; this package adds no CSS.
  assert.match(read('src/styles/pages/public.css'), /^\.pp-link \{/m)
  assert.match(read('src/styles/pages/listing.css'), /^\.ld-link \{/m)
})
