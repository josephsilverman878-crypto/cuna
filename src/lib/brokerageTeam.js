// State-verified brokerages on the Team page and the Dashboard: which card
// a person sees and what each line says, worked out from the one answer the
// database gives about them (src/lib/brokerages.js, getMyBrokerageState()).
// Pure: no network, no database, no React, no build-time flag, so the file
// runs under plain Node (tests/team-brokerage.test.mjs, npm run test:team).
//
// The DATABASE decides everything (script 72): who may open a brokerage,
// whether it is live, who is shown. Nothing here allows or refuses anything;
// it only picks words and buttons, so a button that would be refused is not
// drawn. The brokerage's name is the State's and is never typed, so no card
// below has a text field.
import { normKey } from './verifyRules.js'

export const TEAM_EMAIL = 'support@hellocuna.com'
// What a salesperson sends their broker. Cuna emails nobody.
export const SIGNUP_LINK = 'https://hellocuna.com/register/pro'
export const JOIN_LINE = 'Joining a team? Ask the team owner to invite you. You accept here or on your Dashboard.'
export const brokeragePath = (id) => '/brokerage/' + id

const text = (v) => (typeof v === 'string' ? v.trim() : '')
const REASONS = ['finish_check', 'not_broker', 'expired', 'no_firm', 'taken', 'on_team']
const LICENSES = ['broker', 'associate', 'salesperson']

// The database's answer made safe to read. null when there is no answer at
// all (the caller then knows nothing and draws only the neutral line).
// -> { me: { license, firm, expired, canOpen, reason },
//      mine: null | { id, verified, live, firmName, needsUpdate, canClose, shown },
//      firm: null | { id, name, brokerName, live } }
export function cleanBrokerageState(data) {
  if (!data || typeof data !== 'object') return null
  if (data.__clean === true) return data
  const me = data.me && typeof data.me === 'object' ? data.me : {}
  const mine = data.mine && typeof data.mine === 'object' ? data.mine : null
  const firm = data.firm && typeof data.firm === 'object' ? data.firm : null
  const reason = REASONS.includes(me.cannot_reason) ? me.cannot_reason : null
  return {
    __clean: true,
    me: {
      license: LICENSES.includes(me.license) ? me.license : 'none',
      firm: text(me.state_firm_name),
      expired: me.expired === true,
      // "May open" only on a plain yes with no reason against it.
      canOpen: me.can_open === true && reason === null,
      reason,
    },
    mine: mine && text(mine.brokerage_id) ? {
      id: text(mine.brokerage_id),
      verified: mine.verified === true,
      live: mine.verified === true && mine.live === true,
      firmName: text(mine.firm_name),
      needsUpdate: mine.verified === true && mine.needs_update === true,
      canClose: mine.can_close === true,
      shown: mine.shown && typeof mine.shown === 'object' ? mine.shown : {},
    } : null,
    firm: firm && text(firm.brokerage_id) ? {
      id: text(firm.brokerage_id),
      name: text(firm.name),
      brokerName: text(firm.broker_name),
      live: firm.live === true,
    } : null,
  }
}

const card = (kind, { heading = '', text: body = '', action = null, link = null } = {}) => ({ kind, heading, text: body, action, link })
const verifyLink = (to) => ({ label: 'Get verified', to: to || '/get-verified' })

const EXPIRED_LINE = 'Your license on record has expired. Check your license again.'
const FINISH_LINE = 'Finish your license check first. Then a broker can open their brokerage here.'
const NO_FIRM_LINE = 'The State record shows no business name for your license, so there is no brokerage to open.'

// ---------------------------------------------------------------- on no team

// The one card for a person on no team. Always a card, never a form.
// kind: 'open' | 'firm_live' | 'firm_hidden' | 'not_on_cuna' | 'finish_check'
//       | 'expired' | 'no_firm' | 'join'
// action: null | { kind: 'open' | 'copy', label }.  link: null | { label, to }.
export function noTeamCard(state, { verifyTo } = {}) {
  const s = cleanBrokerageState(state)
  if (!s) return card('join', { text: JOIN_LINE })
  const { me, firm } = s
  if (me.canOpen && me.firm) {
    return card('open', {
      heading: 'Open your brokerage',
      text: `New York State lists you as a broker with ${me.firm}. Open its page on Cuna and invite your agents.`,
      action: { kind: 'open', label: `Open ${me.firm}` },
    })
  }
  if (firm) {
    const name = firm.name || me.firm || 'Your brokerage'
    const broker = firm.brokerName || 'its broker'
    if (firm.live) {
      return card('firm_live', {
        text: `${name} is on Cuna. Ask ${broker} to invite you. You accept here or on your Dashboard.`,
        link: { label: 'See the page', to: brokeragePath(firm.id) },
      })
    }
    return card('firm_hidden', { text: `${name} was opened on Cuna by ${broker}. Its page is hidden right now. Write to ${TEAM_EMAIL}.` })
  }
  if (me.reason === 'finish_check') return card('finish_check', { text: FINISH_LINE, link: verifyLink(verifyTo) })
  if (me.reason === 'expired' || me.expired) return card('expired', { text: EXPIRED_LINE, link: verifyLink(verifyTo) })
  if (me.reason === 'no_firm') return card('no_firm', { text: NO_FIRM_LINE })
  if ((me.license === 'salesperson' || me.license === 'associate') && me.firm) {
    return card('not_on_cuna', {
      text: `${me.firm} is not on Cuna yet. Only your broker can open it. Send them this link.`,
      action: { kind: 'copy', label: 'Copy link' },
    })
  }
  // An owner listing their own property, and anything not understood.
  return card('join', { text: JOIN_LINE })
}

// The Dashboard's one row, for a broker on no team who may open: or null.
export function brokerageOpenRow(state) {
  const s = cleanBrokerageState(state)
  if (!s || s.mine || !s.me.canOpen || !s.me.firm) return null
  return {
    kind: 'open', key: 'open-brokerage', id: 'open-brokerage',
    title: `Open ${s.me.firm} on Cuna`,
    sub: `New York State lists you as a broker with ${s.me.firm}.`,
    can: false, needsVerify: false,
  }
}

// ---------------------------------------------------------------- on a team

// The top of the team card when the brokerage is live: the State's name,
// and where its public page is. null when it is not live.
export function teamHeader(state) {
  const s = cleanBrokerageState(state)
  if (!s?.mine?.live) return null
  return { name: s.mine.firmName, to: brokeragePath(s.mine.id), linkLabel: 'See your public page' }
}

// True when this team is tied to the State record (it then has a public
// page, live or hidden). A team with a typed name has none.
export const teamIsVerified = (state) => Boolean(cleanBrokerageState(state)?.mine?.verified)

// What the team's owner is told, or asked to do. null when there is nothing
// to say (a live page, or a private team whose owner cannot be helped here).
// kind: 'verify' | 'not_broker' | 'taken' | 'update' | 'hidden' | 'expired'
//       | 'finish_check' | 'no_firm'
export function ownerCard(state, { verifyTo } = {}) {
  const s = cleanBrokerageState(state)
  if (!s?.mine) return null
  const { me, mine, firm } = s
  const taken = () => card('taken', { text: `${firm?.name || me.firm || 'That brokerage'} is on Cuna under ${firm?.brokerName || 'another broker'}.` })
  const expired = () => card('expired', { text: EXPIRED_LINE, link: verifyLink(verifyTo) })

  if (!mine.verified) {
    // A team with a typed name (script 46). It stays private until verified.
    if (me.canOpen && me.firm) {
      return card('verify', {
        heading: 'Verify this brokerage',
        text: `Its name becomes ${me.firm}, as New York State lists it. Your team stays as it is.`,
        action: { kind: 'open', label: 'Verify' },
      })
    }
    if (me.reason === 'taken') return taken()
    if (me.reason === 'not_broker') return card('not_broker', { text: 'Only a broker with a New York State broker license can verify a brokerage. You can hand this team to a broker on it.' })
    if (me.reason === 'expired' || me.expired) return expired()
    if (me.reason === 'finish_check') return card('finish_check', { text: FINISH_LINE, link: verifyLink(verifyTo) })
    if (me.reason === 'no_firm') return card('no_firm', { text: NO_FIRM_LINE })
    return null
  }

  if (mine.live && !mine.needsUpdate) return null
  if (me.reason === 'taken') return taken()
  if (me.reason === 'expired' || me.expired) return expired()
  if (me.reason === 'no_firm') return card('no_firm', { text: NO_FIRM_LINE })
  // The check is complete and says "not a broker": doing it again changes nothing.
  if (me.reason === 'not_broker') return card('not_broker', { text: 'Your page is hidden. Only a broker with a New York State broker license can show it. You can hand this team to a broker on it.' })
  if (mine.needsUpdate && me.canOpen && me.firm) {
    // The same State name as before means the record did not move: the team
    // was handed over, and the new principal broker has not said yes yet.
    // This picks the button's words only; the database does the comparing.
    const sameName = normKey(me.firm) !== '' && normKey(me.firm) === normKey(mine.firmName)
    return card('update', {
      text: `Your State record names ${me.firm}. Update to show the page.`,
      action: { kind: 'open', label: sameName ? 'Show the page' : 'Update from the State record' },
    })
  }
  return card('hidden', { text: 'Your page is hidden until your license check is complete.', link: verifyLink(verifyTo) })
}

// "Close this brokerage", for an owner who is its only member: or null.
// The words promise only what is true. A team with a typed name has no
// page, and "open it again" is said only to someone the database would let
// open one now: after script 72 nobody else can start a team at all.
export function closeAsk(state, fallbackName) {
  const s = cleanBrokerageState(state)
  if (!s?.mine?.canClose) return null
  const name = s.mine.firmName || text(fallbackName) || 'this brokerage'
  const gone = s.mine.verified ? 'Its page goes away.' : 'The team goes away.'
  const after = s.me.canOpen ? 'You can open it again later.' : 'This cannot be undone.'
  return {
    link: 'Close this brokerage',
    title: `Close ${name} on Cuna?`,
    message: `${gone} ${after}`,
    confirmLabel: 'Close brokerage',
  }
}

const SHOWN = ['ok', 'not_opted_in', 'not_verified', 'expired', 'other_firm', 'no_state_record']

// Why one member is or is not on the public page, in the database's word.
// '' when it did not say (a member is told only about themself).
export function shownReason(state, userId) {
  const s = cleanBrokerageState(state)
  if (!s?.mine?.verified || !userId) return ''
  const r = s.mine.shown[userId]
  return SHOWN.includes(r) ? r : ''
}

// A member (not the owner) who has not said yes or no yet is asked. Each
// person answers for themself; nobody can answer for someone else.
export function memberCard(state, userId) {
  const s = cleanBrokerageState(state)
  if (shownReason(s, userId) !== 'not_opted_in') return null
  return card('ask', {
    heading: `Show your name on ${s.mine.firmName || 'your brokerage'}'s public page?`,
    text: 'Your name and license type appear there with your Cunas.',
    action: { kind: 'show', label: 'Show me' },
  })
}

const ON_PAGE_LINE = 'On the public page'
const PAGE_HIDDEN_LINE = 'The page is hidden right now.'

// What a member is told right after "Show me" was saved.
export function showDoneLine(state) {
  return cleanBrokerageState(state)?.mine?.live ? 'You are on the public page' : `Saved. ${PAGE_HIDDEN_LINE}`
}

// May this person take themself off the page with "Hide me"?
export const canHideMe = (state, userId) => shownReason(state, userId) === 'ok'

// The line under one member's name. `member` is a row of the team roster;
// `self` is true for the reader's own row (their own "not chosen yet" is the
// card above, so the row stays quiet). '' when there is nothing to say.
export function memberShownLine(state, member, { self = false } = {}) {
  const s = cleanBrokerageState(state)
  const reason = shownReason(s, member?.user_id)
  if (!reason) return ''
  // 'ok' is about the person. While the brokerage's page is down nobody is on it.
  if (reason === 'ok') return s.mine.live ? ON_PAGE_LINE : PAGE_HIDDEN_LINE
  if (reason === 'not_opted_in') return self ? '' : 'Not on the public page. They have not chosen to be shown.'
  if (reason === 'other_firm') {
    const other = (member?.license_source === 'state' ? text(member?.state_business_name) : '') || (self ? s.me.firm : '')
    return `Not on the public page. The State record names ${other || 'another brokerage'}.`
  }
  if (reason === 'not_verified') return 'Not on the public page. Not verified yet.'
  if (reason === 'expired') return 'Not on the public page. The license on record has expired.'
  return 'Not on the public page. No State license on record.'
}
