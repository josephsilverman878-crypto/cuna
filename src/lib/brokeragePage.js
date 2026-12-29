// The public page of a State-verified brokerage (/brokerage/:id,
// src/pages/BrokeragePage.jsx): the pure rules it reads. No network, no
// database, no build-time flag, so it loads in the browser and in Node
// (tests/brokerage-page.test.mjs).
//
// `answer` is what getBrokeragePublic() in src/lib/brokerages.js resolves
// to: { data, error, missing }. `data` is the database's answer for a
// brokerage that is live right now: its State name, the broker, the agents
// who chose to be shown, and their live homes. The database decides all of
// it; nothing here works out who is verified.
//
// Facts only: a name, a photo, a license type, homes. No way to contact
// anyone is on this page; that goes through a home.
import { licenseShortLabel } from './verifyRules.js'
import { memberSince } from './agentPage.js'

// The database hands over the newest 60 homes and the full count.
export const HOMES_SHOWN = 60

export const BROKERAGE_PAGE = {
  notAvailable: 'This page is not available.',
  failedTitle: 'This page did not load',
  // The browser tab until the brokerage's own name is known.
  tabTitle: 'Brokerage | Cuna',
  broker: 'Broker',
  noHomes: 'No Cunas right now.',
  newest: `Showing the newest ${HOMES_SHOWN}.`,
}

// What to draw for an answer: 'loading' (no answer yet), 'failed' (the
// request itself failed: "Try again"), 'unavailable' (not live, a made-up
// id, or the database does not have the function yet: all the same quiet
// sentence) or 'ready'.
export function brokerageView(answer) {
  if (answer === undefined) return 'loading'
  if (!answer) return 'unavailable'
  if (answer.missing) return 'unavailable'
  if (answer.error) return 'failed'
  const b = answer.data
  if (!b || typeof b !== 'object' || !clean(b.name)) return 'unavailable'
  return 'ready'
}

const clean = (v) => (typeof v === 'string' ? v.trim() : '')
const list = (v) => (Array.isArray(v) ? v : [])

// "FIRM | Cuna" for the browser tab.
export function brokerageTitle(brokerage) {
  const name = clean(brokerage?.name)
  return name ? `${name} | Cuna` : 'Cuna'
}

// "On Cuna since December 2026", or '' when the date is unknown.
export function sinceLine(brokerage) {
  const when = memberSince(brokerage?.on_cuna_since)
  return when ? `On Cuna since ${when}` : ''
}

export function initialsOf(name) {
  return (clean(name) || '?').split(/\s+/).map(w => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase()
}

// One person's tile. `label` is the license type in a word or two.
// `stateLine` is drawn only when the database sent a State name, which it
// does only when the State record carries a different name.
function tile(person, label) {
  if (!person || !person.id) return null
  const name = clean(person.name)
  const stateName = clean(person.state_name)
  return {
    id: person.id,
    to: '/agent/' + person.id,
    name: name || stateName || 'Agent',
    initials: initialsOf(name || stateName),
    avatarUrl: clean(person.avatar_url) || null,
    label,
    stateLine: stateName ? `State record: ${stateName}` : '',
  }
}

// The broker's tile: always "Broker".
export function brokerTile(brokerage) {
  return tile(brokerage?.broker, BROKERAGE_PAGE.broker)
}

// The agents' tiles, in the order the database sent them (A to Z).
export function agentTiles(brokerage) {
  return list(brokerage?.agents).map(a => tile(a, licenseShortLabel(a?.license_type))).filter(Boolean)
}

// The homes: the rows, how many there are in all, and the two lines.
export function homesOf(brokerage) {
  const rows = list(brokerage?.listings).filter(l => l && l.id).slice(0, HOMES_SHOWN)
  const said = Math.floor(Number(brokerage?.listing_count))
  const count = Number.isFinite(said) && said > rows.length ? said : rows.length
  return {
    rows,
    count,
    heading: `Cunas (${count})`,
    empty: rows.length === 0,
    emptyText: BROKERAGE_PAGE.noHomes,
    newestLine: count > HOMES_SHOWN ? BROKERAGE_PAGE.newest : '',
  }
}

// Everything the page draws, in one object. The Agents section is left out
// when nobody is shown (a broker on their own); the count of homes is in
// the Homes heading only, never in the hero.
export function brokeragePageModel(brokerage) {
  const agents = agentTiles(brokerage)
  return {
    name: clean(brokerage?.name),
    title: brokerageTitle(brokerage),
    since: sinceLine(brokerage),
    checkedOn: brokerage?.checked_on || null,
    broker: brokerTile(brokerage),
    agents,
    showAgents: agents.length > 0,
    agentsHeading: `Agents (${agents.length})`,
    homes: homesOf(brokerage),
  }
}
