// The design foundation's pure parts: the navigation lists (one name and one
// path per place, per role and flag), what the app shell shows where, the
// "firsts" memory, and the contrast of the text colours in the tokens.
// No browser, no network.  Run: npm run test:design
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import {
  DEST, ROUTES, LEGAL_LINKS, WHAT_CUNA_DOES_READY, tabItems, sideItems, footerItems, legalLinks, headerButton,
  inboxCount, inboxSections, inboxOpensOn, homePath, isActive, countLabel,
  isQuietPath, isPublicPath, needsCompleteProfile, pageBarHeight, hidesTabBar, fabHiddenOn, shellMode,
  topLinks, topActions, topActiveKey, topIsActive, authLinks, headerBar, headerMenu, usesSidebar, pageRoleFor, afterCompleteProfile,
  posterMoreItems, redirectFor, newToNyShows, REDIRECTS, INBOX_SECTION_LABELS, SAVED_SUBTITLE,
} from '../src/lib/nav.js'
import { FIRST_KEYS, markFirst, hasFirst } from '../src/lib/firsts.js'

const labels = (items) => items.map(i => i.short || i.label)
const paths = (items) => items.map(i => i.path)

// ---------- nav: the lists ----------

test('renter phone tabs: Browse, Saved, Inbox, Ask Cuna (Browse is first; Profile is not a tab)', () => {
  const tabs = tabItems({ role: 'renter', messaging: true, chat: true })
  assert.deepEqual(labels(tabs), ['Browse', 'Saved', 'Inbox', 'Ask Cuna'])
  assert.deepEqual(paths(tabs), ['/feed', '/history', '/inbox', '/ask'])
  // Browse is a renter's home, so it is the first tab.
  assert.equal(tabs[0].path, homePath('renter', true))
  assert.equal(tabs.some(t => t.key === 'profile'), false)
  // One count, on Inbox.
  assert.deepEqual(tabs.filter(t => t.count).map(t => t.count), ['inbox'])
})

test('poster phone tabs: Dashboard, Cunas, Post, Inbox, Profile, with messaging on or off', () => {
  for (const messaging of [true, false]) for (const chat of [true, false]) {
    const tabs = tabItems({ role: 'poster', messaging, chat })
    assert.deepEqual(labels(tabs), ['Dashboard', 'Cunas', 'Post', 'Inbox', 'Profile'])
    assert.deepEqual(paths(tabs), ['/dashboard', '/dashboard?tab=listings', '/post-listing', '/inbox', '/profile'])
  }
})

test('messaging off: a renter keeps the same four tabs (the Inbox still holds updates); a poster keeps the Inbox (it holds requests)', () => {
  assert.deepEqual(labels(tabItems({ role: 'renter', messaging: false, chat: true })), ['Browse', 'Saved', 'Inbox', 'Ask Cuna'])
  assert.deepEqual(
    sideItems({ role: 'renter', messaging: false, chat: true }).map(i => i.label),
    sideItems({ role: 'renter', messaging: true, chat: true }).map(i => i.label))
  assert.deepEqual(labels(tabItems({ role: 'poster', messaging: false, chat: true })), ['Dashboard', 'Cunas', 'Post', 'Inbox', 'Profile'])
  // "Messages" and "Leads" are nobody's nav item, whatever the flag: the place is "Inbox".
  for (const role of ['renter', 'poster']) for (const messaging of [true, false]) {
    const all = [...tabItems({ role, messaging, chat: true }), ...sideItems({ role, messaging, chat: true, isAdmin: true })]
    assert.equal(all.some(i => ['Messages', 'Leads'].includes(i.label)), false, role)
  }
  assert.equal(DEST.messages, undefined)
  assert.equal(DEST.leads, undefined)
  assert.equal(ROUTES.leads, undefined)
})

test('chat off: Browse, Saved, Inbox, and no Ask Cuna item anywhere (the /ask page does not exist then)', () => {
  assert.deepEqual(labels(tabItems({ role: 'renter', messaging: true, chat: false })), ['Browse', 'Saved', 'Inbox'])
  assert.deepEqual(sideItems({ role: 'renter', messaging: true, chat: false }).map(i => i.label), ['Browse', 'Saved', 'Inbox'])
  for (const role of ['renter', 'poster']) {
    assert.equal(sideItems({ role, messaging: true, chat: false }).some(i => i.path === '/ask'), false)
  }
})

test('renter sidebar, in order: Browse, Saved, Inbox, Ask Cuna, and no item is heavier than the rest', () => {
  const items = sideItems({ role: 'renter', messaging: true, chat: true })
  assert.deepEqual(items.map(i => i.label), ['Browse', 'Saved', 'Inbox', 'Ask Cuna'])
  assert.deepEqual(paths(items), ['/feed', '/history', '/inbox', '/ask'])
  // Ask Cuna is a plain link like the others: not an action, not `primary`.
  const ask = items.find(i => i.key === 'ask')
  assert.equal(ask.action, undefined)
  for (const role of ['renter', 'poster']) for (const chat of [true, false]) for (const isAdmin of [true, false]) {
    for (const i of sideItems({ role, messaging: true, chat, isAdmin })) assert.equal('primary' in i, false, `${role}: ${i.label}`)
  }
  // An admin's link comes last, after Ask Cuna.
  assert.deepEqual(sideItems({ role: 'renter', messaging: true, chat: true, isAdmin: true }).map(i => i.label), ['Browse', 'Saved', 'Inbox', 'Ask Cuna', 'Admin'])
  // One unread number.
  assert.deepEqual(items.filter(i => i.count).map(i => i.count), ['inbox'])
  // Gone for a renter: Map, Alerts, Profile and "New chat" as main items.
  for (const gone of ['Map', 'Alerts', 'Profile', 'New chat', 'Messages']) assert.equal(items.some(i => i.label === gone), false, gone)
  // There is no Map destination any more; Browse's own List / Map button uses the route.
  assert.equal(DEST.map, undefined)
  assert.equal(ROUTES.map, '/feed?map=1')
  // "New chat" is the small button beside the chat list, and the only name for that action.
  assert.equal(DEST.newChat.label, 'New chat')
  assert.equal(DEST.newChat.action, 'newChat')
})

test('an agent has the same five places on a phone and on a desktop; the rest is behind the Dashboard\'s More', () => {
  const five = ['dashboard', 'listings', 'post', 'inbox', 'profile']
  for (const messaging of [true, false]) for (const chat of [true, false]) {
    const side = sideItems({ role: 'poster', messaging, chat })
    assert.deepEqual(side.map(i => i.key), five)
    assert.deepEqual(tabItems({ role: 'poster', messaging, chat }).map(i => i.key), five)
    // The sidebar shows the full names; the phone tab shows the short ones ("Cunas", "Post").
    assert.deepEqual(side.map(i => i.label), ['Dashboard', 'Your Cunas', 'Post your Cuna', 'Inbox', 'Profile'])
    assert.deepEqual(paths(side), ['/dashboard', '/dashboard?tab=listings', '/post-listing', '/inbox', '/profile'])
    // One unread number, on Inbox.
    assert.deepEqual(side.filter(i => i.count).map(i => i.count), ['inbox'])
    // Gone from the agent's menu: they are under More, and Ask Cuna is the floating button.
    for (const gone of ['leads', 'messages', 'alerts', 'team', 'demand', 'bulk', 'ask']) assert.equal(side.some(i => i.key === gone), false, gone)
  }
  // An admin also keeps Admin on the desktop sidebar, last.
  assert.deepEqual(sideItems({ role: 'poster', chat: true, isAdmin: true }).map(i => i.key), [...five, 'admin'])
  // The Dashboard's one "More": Team, Demand, Bulk upload, Alerts; Admin too on a phone (no sidebar).
  assert.deepEqual(posterMoreItems().map(i => i.label), ['Team', 'Demand', 'Bulk upload', 'Alerts'])
  assert.deepEqual(posterMoreItems().map(i => i.path), ['/team', '/demand', '/bulk', '/alerts'])
  assert.deepEqual(posterMoreItems({ isAdmin: true, side: false }).map(i => i.key), ['team', 'demand', 'bulk', 'alerts', 'admin'])
  assert.deepEqual(posterMoreItems({ isAdmin: true, side: true }).map(i => i.key), ['team', 'demand', 'bulk', 'alerts'])
  const dash = readFileSync(new URL('../src/pages/PosterDashboard.jsx', import.meta.url), 'utf8')
  assert.match(dash, /<Menu text="More" label="More tools" items=\{posterMoreItems\(/)
  assert.equal((dash.match(/posterMoreItems\(/g) || []).length, 1, 'one More on the Dashboard')
  assert.doesNotMatch(dash, /pd-tools|More tools<\/h2>/)
  // No list holds an item that is an action: every item is a link.
  for (const role of ['renter', 'poster']) {
    for (const i of [...sideItems({ role, messaging: true, chat: true }), ...footerItems(role)]) assert.equal(i.action, undefined, i.label)
  }
})

test('Admin shows only for an admin, last', () => {
  for (const role of ['renter', 'poster']) {
    assert.equal(sideItems({ role, messaging: true, chat: true }).some(i => i.key === 'admin'), false)
    const items = sideItems({ role, messaging: true, chat: true, isAdmin: true })
    assert.equal(items.at(-1).label, 'Admin')
    assert.equal(items.at(-1).path, '/admin')
  }
  // Never in the phone tabs.
  assert.equal(tabItems({ role: 'poster', messaging: true, chat: true }).some(i => i.key === 'admin'), false)
})

test('the bottom of the sidebar, by role: Profile and Help for a renter; "What can Cuna do?" and Help for anyone else', () => {
  assert.deepEqual(footerItems('renter').map(i => i.label), ['Profile', 'Help'])
  assert.deepEqual(footerItems('renter').map(i => i.path), ['/profile', '/help'])
  assert.equal(WHAT_CUNA_DOES_READY, true)
  for (const role of ['poster', undefined]) {
    const foot = footerItems(role)
    assert.deepEqual(foot.map(i => i.label), ['What can Cuna do?', 'Help'])
    assert.equal(foot.at(-1).path, '/help')
    assert.equal(foot.some(i => i.path === ROUTES.whatCunaDoes), WHAT_CUNA_DOES_READY)
  }
  // A renter still reaches Profile on a desktop (it left the main list).
  const all = [...sideItems({ role: 'renter', messaging: true, chat: true }), ...footerItems('renter')]
  assert.equal(all.filter(i => i.key === 'profile').length, 1)
})

test('the small print under the sidebar, by role', () => {
  assert.deepEqual(legalLinks('renter').map(l => l.label), ['Terms', 'Privacy'])
  assert.deepEqual(legalLinks('renter').map(l => l.path), ['/terms', '/privacy'])
  for (const role of ['poster', undefined]) {
    assert.deepEqual(legalLinks(role).map(l => l.label), ['Neighborhoods', 'Market', 'Terms', 'Privacy'])
  }
  assert.deepEqual(LEGAL_LINKS, legalLinks())
})

test('the round button at the top right of a phone page: Profile for a renter, the bell for a poster', () => {
  assert.equal(headerButton({ role: 'renter', tabs: true, pathname: '/feed' }), 'profile')
  assert.equal(headerButton({ role: 'renter', tabs: true, pathname: '/inbox' }), 'profile')
  // Not on the Profile page itself.
  assert.equal(headerButton({ role: 'renter', tabs: true, pathname: '/profile' }), null)
  assert.equal(headerButton({ role: 'poster', tabs: true, pathname: '/dashboard' }), 'bell')
  // No tab bar (a desktop, a visitor): nothing for a renter or a visitor.
  for (const role of ['renter', undefined]) assert.equal(headerButton({ role, tabs: false, pathname: '/feed' }), null)
  // A poster keeps the bell on a desktop too: Alerts left their sidebar for
  // the Dashboard's More, so the bell is where unread alerts show.
  for (const pathname of ['/dashboard', '/inbox', '/profile', '/post-listing']) assert.equal(headerButton({ role: 'poster', tabs: false, pathname }), 'bell', pathname)
  assert.equal(headerButton({ tabs: true, pathname: '/feed' }), null)
  // Profile is always one press away for a renter on a phone: the button, or the page itself.
  const page = readFileSync(new URL('../src/components/shell/PageHeader.jsx', import.meta.url), 'utf8')
  const chat = readFileSync(new URL('../src/components/chat/ChatShell.jsx', import.meta.url), 'utf8')
  for (const src of [page, chat]) {
    assert.match(src, /headerButton\(/)
    assert.match(src, /corner === 'profile' && <IconButton className="hd-profile" label=\{DEST\.profile\.label\}/)
    assert.match(src, /corner === 'bell' && <NotificationBell \/>/)
  }
})

test('the Inbox: one unread number, added in the browser', () => {
  assert.equal(inboxCount({ messages: 2, outside: 1, alerts: 3 }), 6)
  assert.equal(inboxCount({ messages: 0, outside: 0, alerts: 4 }), 4)
  assert.equal(inboxCount({}), 0)
  assert.equal(inboxCount(), 0)
  // Never below zero, and rubbish counts as nothing.
  assert.equal(inboxCount({ messages: -3, outside: undefined, alerts: 'x' }), 0)
  assert.equal(inboxCount({ messages: -3, alerts: 2 }), 2)
  assert.equal(DEST.inbox.count, 'inbox')
  // A poster's Inbox number is unread conversations only: their notifications
  // are the Alerts page (its own bell), and new requests are not counted in the shell.
  assert.equal(inboxCount({ role: 'poster', messages: 2, outside: 1, alerts: 3 }), 3)
  assert.equal(inboxCount({ role: 'poster', alerts: 9 }), 0)
  assert.equal(inboxCount({ role: 'renter', messages: 2, outside: 1, alerts: 3 }), 6)
  // The bars add the three numbers that already exist; no new database function.
  for (const f of ['TabBar.jsx', 'SideNav.jsx', 'TopBar.jsx']) {
    const src = readFileSync(new URL('../src/components/shell/' + f, import.meta.url), 'utf8')
    assert.match(src, /inbox: inboxCount\(\{ role(: profile\?\.role)?, messages, outside, alerts \}\)/, f)
    assert.match(src, /useUnreadMessages\(user\?\.id\)/, f)
    assert.match(src, /useOutsideUnread\(user\?\.id\)/, f)
    assert.match(src, /useAlertsCount\(/, f)
  }
})

test('what the Inbox holds: a renter has Messages and Updates (Updates alone with messaging off); a poster has Requests and Messages (Requests alone with messaging off)', () => {
  assert.deepEqual(inboxSections({ role: 'renter', messaging: true }), ['messages', 'updates'])
  assert.deepEqual(inboxSections({ role: 'renter', messaging: false }), ['updates'])
  assert.deepEqual(inboxSections({ messaging: true }), ['messages', 'updates'])
  assert.deepEqual(inboxSections({ messaging: false }), ['updates'])
  // A poster's Inbox holds tour requests, questions and messages together.
  assert.deepEqual(inboxSections({ role: 'poster', messaging: true }), ['requests', 'messages'])
  assert.deepEqual(inboxSections({ role: 'poster', messaging: false }), ['requests'])
  assert.deepEqual(INBOX_SECTION_LABELS, { requests: 'Requests', messages: 'Messages', updates: 'Updates' })
  // It opens on whichever has something new: Requests first, Messages when only messages are new.
  const agent = ['requests', 'messages']
  assert.equal(inboxOpensOn({ sections: agent }), 'requests')
  assert.equal(inboxOpensOn({ sections: agent, unreadMessages: 2 }), 'messages')
  assert.equal(inboxOpensOn({ sections: agent, unreadMessages: 2, newRequests: 1 }), 'requests')
  assert.equal(inboxOpensOn({ sections: agent, newRequests: 3 }), 'requests')
  assert.equal(inboxOpensOn({ sections: agent, asked: 'messages' }), 'messages')
  assert.equal(inboxOpensOn({ sections: agent, asked: 'requests', unreadMessages: 4 }), 'requests')
  assert.equal(inboxOpensOn({ sections: agent, asked: 'updates' }), 'requests', 'a renter\'s section is not a poster\'s')
  assert.equal(inboxOpensOn({ sections: ['requests'], asked: 'messages', unreadMessages: 1 }), 'requests')
  assert.equal(ROUTES.requests, '/inbox?tab=requests')
  assert.equal(ROUTES.inboxMessages, '/inbox?tab=messages')
  // Which one opens: the one asked for, else Messages, or Updates when only updates are unread.
  const both = ['messages', 'updates']
  assert.equal(inboxOpensOn({ sections: both }), 'messages')
  assert.equal(inboxOpensOn({ sections: both, unreadUpdates: 2 }), 'updates')
  assert.equal(inboxOpensOn({ sections: both, unreadMessages: 1, unreadUpdates: 2 }), 'messages')
  // No conversation at all: Updates, where a renter's sent requests are listed.
  assert.equal(inboxOpensOn({ sections: both, conversations: 0 }), 'updates')
  assert.equal(inboxOpensOn({ sections: both, conversations: 2 }), 'messages')
  assert.equal(inboxOpensOn({ sections: both, conversations: 0, asked: 'messages' }), 'messages')
  assert.equal(inboxOpensOn({ sections: ['messages'], conversations: 0 }), 'messages')
  assert.equal(inboxOpensOn({ sections: agent, conversations: 0 }), 'requests', 'a poster still opens on Requests')
  assert.equal(inboxOpensOn({ sections: both, asked: 'updates', unreadMessages: 1 }), 'updates')
  assert.equal(inboxOpensOn({ sections: both, asked: 'nonsense', unreadMessages: 1 }), 'messages')
  assert.equal(inboxOpensOn({ sections: ['updates'], asked: 'messages' }), 'updates')
  assert.equal(inboxOpensOn({ sections: ['messages'], unreadUpdates: 5 }), 'messages')
  assert.equal(inboxOpensOn({ sections: [] }), null)
  // The page reads these rules, and an old /alerts link lands on a renter's updates.
  assert.equal(ROUTES.updates, '/inbox?tab=updates')
  const inbox = readFileSync(new URL('../src/pages/Inbox.jsx', import.meta.url), 'utf8')
  assert.match(inbox, /inboxSections\(\{ role: profile\?\.role, messaging: MESSAGING_ON \}\)/)
  assert.match(inbox, /inboxOpensOn\(/)
  // One name on the page for everyone, and the poster's requests are the one LeadInbox.
  assert.match(inbox, /title=\{DEST\.inbox\.label\}/)
  assert.doesNotMatch(inbox, /title=\{poster \? 'Messages'/)
  assert.match(inbox, /\{hasRequests && \(\s*<div className="ms-updates" hidden=\{tab !== 'requests'\}><div className="pd-body pd-body-wide"><LeadInbox onCounts=\{setLeadCounts\} \/><\/div><\/div>/)
  // New requests: counted by LeadInbox, shown on the switch, and they decide where the page opens.
  assert.match(inbox, /inboxOpensOn\(\{ sections, unreadMessages, unreadUpdates, newRequests, conversations: failed \? undefined : rows\.length \}\)/)
  assert.match(inbox, /<Badge count=\{newRequests\} label="new" \/>/)
  assert.match(inbox, /\(!hasRequests \|\| leadCounts !== null\)/)
  const leadsList = readFileSync(new URL('../src/components/LeadInbox.jsx', import.meta.url), 'utf8')
  assert.match(leadsList, /export default function LeadInbox\(\{ onCounts \}\)/)
  assert.match(leadsList, /if \(leads !== null\) onCounts\?\.\(counts\)/)
  // No card inside the Inbox pointing at the Inbox's other section.
  assert.doesNotMatch(leadsList, /Open Messages|pd-link-card/)
  assert.equal(existsSync(new URL('../src/pages/Leads.jsx', import.meta.url)), false, 'there is no separate Leads page')
  const alerts = readFileSync(new URL('../src/pages/Alerts.jsx', import.meta.url), 'utf8')
  assert.match(alerts, /profile\?\.role === 'renter'\) return <Navigate to=\{ROUTES\.updates\} replace \/>/)
  // One list, used by both pages.
  for (const src of [inbox, alerts]) assert.match(src, /from '\.\.\/components\/inbox\/UpdatesList'/)
})

test('one name per place within a role: no two destinations share a label, and a path has one name in each person\'s lists', () => {
  const seen = new Map()
  for (const d of Object.values(DEST)) {
    assert.ok(!seen.has(d.label) || seen.get(d.label) === d.key, `"${d.label}" names two places`)
    seen.set(d.label, d.key)
  }
  const on = { messaging: true, chat: true, isAdmin: true }
  const everything = []
  for (const role of ['renter', 'poster']) {
    const all = [...tabItems({ role, ...on }), ...sideItems({ role, ...on }), ...footerItems(role)]
    everything.push(...all)
    const byPath = new Map()
    for (const i of all) {
      assert.ok(!byPath.has(i.path) || byPath.get(i.path) === i.label, `${role}: ${i.path} is called both "${byPath.get(i.path)}" and "${i.label}"`)
      byPath.set(i.path, i.label)
    }
  }
  // /inbox has ONE name for everyone: "Inbox".
  for (const role of ['renter', 'poster']) {
    assert.equal(tabItems({ role, ...on }).find(i => i.path === '/inbox').label, 'Inbox')
    assert.equal(sideItems({ role, ...on }).find(i => i.path === '/inbox').label, 'Inbox')
  }
  assert.equal(Object.values(DEST).filter(d => d.path === '/inbox').length, 1)
  // The retired words are gone.
  for (const i of everything) assert.ok(!['Discover', 'Your feed', 'Inquiries', 'Map'].includes(i.label))
})

test('every nav label is plain: no em dash, and Cuna is never called a broker or an agent', () => {
  for (const d of Object.values(DEST)) {
    assert.ok(!d.label.includes('\u2014'))
    assert.ok(!/broker|agent/i.test(d.label))
  }
})

test('home: Browse for a renter (chat on or off), Dashboard for a poster, the front page otherwise', () => {
  assert.equal(homePath('renter', true), '/feed')
  assert.equal(homePath('renter', false), '/feed')
  assert.equal(homePath('renter'), '/feed')
  assert.equal(homePath('poster', true), '/dashboard')
  assert.equal(homePath(undefined, true), '/')
})

test('which item is lit', () => {
  assert.equal(isActive(DEST.browse, '/feed', ''), true)
  // The map is Browse too.
  assert.equal(isActive(DEST.browse, '/feed', '?map=1'), true)
  // Inner pages light the place they belong to.
  for (const p of ['/listing/1', '/building/9', '/agent/4', '/brokerage/4', '/neighborhoods', '/neighborhoods/astoria', '/market']) {
    assert.equal(isActive(DEST.browse, p, ''), true, p)
  }
  assert.equal(isActive(DEST.browse, '/history', ''), false)
  assert.equal(isActive(DEST.browse, '/feedback', ''), false)
  assert.equal(isActive(DEST.inbox, '/inbox', ''), true)
  assert.equal(isActive(DEST.inbox, '/inbox', '?tab=updates'), true)
  assert.equal(isActive(DEST.inbox, '/inbox/abc', ''), true)
  assert.equal(isActive(DEST.inbox, '/alerts', ''), true)
  // A poster's Alerts is its own page (under More), so it does not light their Inbox.
  assert.equal(isActive(DEST.inbox, '/inbox/abc', '', { role: 'poster' }), true)
  assert.equal(isActive(DEST.inbox, '/inbox', '?tab=requests', { role: 'poster' }), true)
  assert.equal(isActive(DEST.inbox, '/alerts', '', { role: 'poster' }), false)
  assert.equal(isActive(DEST.alerts, '/alerts', ''), true)
  assert.equal(isActive(DEST.dashboard, '/dashboard', ''), true)
  assert.equal(isActive(DEST.dashboard, '/dashboard', '?tab=listings'), false)
  assert.equal(isActive(DEST.listings, '/dashboard', '?tab=listings'), true)
  assert.equal(isActive(DEST.listings, '/edit-listing/9', ''), true)
  for (const p of ['/ask', '/new-to-ny', '/what-cuna-does']) assert.equal(isActive(DEST.ask, p, ''), true, p)
  // A poster's sidebar has "What can Cuna do?" as its own item: only that one is lit there.
  assert.equal(isActive(DEST.ask, '/what-cuna-does', '', { role: 'poster' }), false)
  assert.equal(isActive(DEST.whatCunaDoes, '/what-cuna-does', '', { role: 'poster' }), true)
  assert.equal(isActive(DEST.saved, '/history', ''), true)
  assert.equal(isActive(DEST.saved, '/feed', ''), false)
  assert.equal(isActive(DEST.profile, '/profile', ''), true)
  // The rental application is hidden: its old address only redirects to Profile.
  assert.equal(isActive(DEST.profile, '/application', ''), false)
  // On any page, at most one item of a list is lit.
  const on = { messaging: true, chat: true, isAdmin: true }
  for (const role of ['renter', 'poster']) {
    for (const p of ['/ask', '/feed', '/history', '/inbox', '/inbox/x', '/alerts', '/profile', '/listing/1', '/what-cuna-does', '/help', '/dashboard', '/admin']) {
      for (const list of [tabItems({ role, ...on }), [...sideItems({ role, ...on }), ...footerItems(role)]]) {
        assert.ok(list.filter(i => isActive(i, p, '', { role })).length <= 1, `${role} ${p}`)
      }
    }
  }
})

test('unread counts: nothing at zero, the number to nine, then 9+', () => {
  assert.equal(countLabel(0), '')
  assert.equal(countLabel(-2), '')
  assert.equal(countLabel(undefined), '')
  assert.equal(countLabel(1), '1')
  assert.equal(countLabel(9), '9')
  assert.equal(countLabel(10), '9+')
  assert.equal(countLabel(250), '9+')
  assert.equal(countLabel(120, 99), '99+')
})

// ---------- nav: what the shell shows ----------

const renter = { user: { id: 'u1' }, profile: { role: 'renter' } }
const poster = { user: { id: 'u2' }, profile: { role: 'poster' } }
const on = { chat: true, messaging: true }

test('quiet pages have no navigation and no floating button, signed in or not', () => {
  for (const p of ['/login', '/register', '/register/pro', '/forgot-password', '/reset-password', '/auth/callback', '/auth/confirm']) {
    assert.equal(isQuietPath(p), true, p)
    for (const who of [renter, poster, {}]) {
      for (const desktop of [true, false]) {
        const m = shellMode({ ...who, ...on, pathname: p, desktop })
        assert.deepEqual([m.chrome, m.side, m.top, m.tabs, m.fab], [false, false, false, false, false], p)
      }
    }
  }
  for (const p of ['/', '/feed', '/listing/1', '/registered', '/login-help']) assert.equal(isQuietPath(p), false, p)
})

test('"finish your profile" (signed in, no profile, not a public page) is quiet too', () => {
  const half = { user: { id: 'u3' }, profile: null }
  assert.equal(needsCompleteProfile({ ...half, pathname: '/feed' }), true)
  assert.equal(needsCompleteProfile({ ...half, pathname: '/alerts' }), true)
  // A listing is not public for someone signed in with no profile: they pick a role first.
  assert.equal(needsCompleteProfile({ ...half, pathname: '/listing/1' }), true)
  assert.equal(needsCompleteProfile({ user: null, profile: null, pathname: '/listing/1' }), false, 'a visitor still sees the listing')
  assert.equal(needsCompleteProfile({ ...half, pathname: '/agent/1' }), false)
  // A brokerage's page is public the same way, and a look-alike address is not.
  assert.equal(needsCompleteProfile({ ...half, pathname: '/brokerage/1' }), false)
  assert.equal(isPublicPath('/brokerage/1'), true)
  assert.equal(isPublicPath('/brokerages'), false)
  assert.equal(needsCompleteProfile({ ...renter, pathname: '/feed' }), false)
  assert.equal(needsCompleteProfile({ user: null, profile: null, pathname: '/feed' }), false)
  assert.equal(isPublicPath('/neighborhoods/astoria'), true)
  const m = shellMode({ ...half, ...on, pathname: '/feed', desktop: false })
  assert.deepEqual([m.quiet, m.chrome, m.fab], [true, false, false])
  // On a public page a person with no profile yet is treated as a visitor: no bars.
  assert.equal(shellMode({ ...half, ...on, pathname: '/agent/4', desktop: true }).chrome, false)
  // Nor the visitor's top bar: its Sign in link is not for someone signed in.
  // They keep the page's public header with its "Finish your profile" link.
  assert.equal(shellMode({ ...half, ...on, pathname: '/agent/4', desktop: true }).top, false)
})

const admin = { user: { id: 'u4' }, profile: { role: 'renter', is_admin: true } }

test('signed in: tab bar on a phone; on a desktop the top bar for a renter, the sidebar for a poster or an admin; public pages too', () => {
  for (const who of [renter, poster, admin]) {
    for (const p of ['/feed', '/listing/1', '/neighborhoods', '/help', '/terms', '/ask', '/alerts']) {
      const phone = shellMode({ ...who, ...on, pathname: p, desktop: false })
      assert.deepEqual([phone.chrome, phone.tabs, phone.side, phone.top], [true, true, false, false], p)
      const desk = shellMode({ ...who, ...on, pathname: p, desktop: true })
      const sidebar = who !== renter
      assert.deepEqual([desk.chrome, desk.tabs, desk.side, desk.top], [true, false, sidebar, !sidebar], p)
    }
  }
  assert.equal(usesSidebar({ role: 'poster' }), true)
  assert.equal(usesSidebar({ role: 'renter', is_admin: true }), true)
  assert.equal(usesSidebar({ role: 'renter' }), false)
  assert.equal(usesSidebar(null), false)
})

test('signed out: never a tab bar or a sidebar; the top bar on a desktop once the sign-in check is done', () => {
  for (const p of ['/', '/ask', '/listing/1', '/help', '/feed', '/for-brokers']) {
    for (const desktop of [true, false]) {
      const m = shellMode({ user: null, profile: null, ...on, pathname: p, desktop })
      assert.deepEqual([m.chrome, m.tabs, m.side, m.top], [false, false, false, desktop], p)
    }
  }
  // While the sign-in check runs nobody knows yet who this is: no bar at all.
  assert.equal(shellMode({ user: null, profile: null, loading: true, ...on, pathname: '/', desktop: true }).top, false)
  assert.equal(shellMode({ ...renter, loading: true, ...on, pathname: '/feed', desktop: true }).chrome, false)
  assert.equal(shellMode({ ...renter, loading: true, ...on, pathname: '/feed', desktop: true }).top, false)
})

test('the header: Rent and Buy beside the logo, then Neighborhoods; a renter\'s own places or a visitor\'s account links on the right', () => {
  // Rent and Buy replace the one Browse link. Market is in the footer, not in the header.
  assert.deepEqual(labels(topLinks()), ['Rent', 'Buy', 'Neighborhoods'])
  assert.deepEqual(paths(topLinks()), ['/feed?type=rent', '/feed?type=sale', '/neighborhoods'])
  // The right side is a renter's own places, or nothing but Sign in and Sign up (authLinks) for a visitor.
  for (const chat of [true, false]) {
    assert.deepEqual(labels(topActions({ signedIn: true, chat })), ['Saved', 'Inbox', 'Profile'])
    assert.deepEqual(topActions({ signedIn: false, chat }), [])
    // Ask Cuna is the bar in the middle, never a link on the right.
    for (const signedIn of [true, false]) assert.equal(topActions({ signedIn, chat }).some(i => i.path === '/ask'), false)
  }
  // "List a property" left the right side: it is in the header's menu for a
  // visitor (and in the public footer as "For agents and owners").
  assert.deepEqual(labels(headerMenu({ signedIn: false })), ['Neighborhoods', 'List a property'])
  assert.deepEqual(labels(headerMenu({ signedIn: false, links: false })), ['List a property'])
  assert.equal(headerMenu({ signedIn: false }).find(i => i.key === 'listProperty').path, '/for-brokers')
  assert.deepEqual(labels(headerMenu({ signedIn: true, role: 'renter' })), ['Neighborhoods', 'Saved', 'Inbox', 'Profile'])
  // A poster's menu keeps the way to "Post your Cuna".
  assert.deepEqual(headerMenu({ signedIn: true, role: 'poster' }).map(i => i.label), ['Neighborhoods', 'Dashboard', 'Post your Cuna', 'Inbox', 'Profile'])
  // Where the bar already shows a signed-in person's places, the menu holds only what did not fit.
  assert.deepEqual(labels(headerMenu({ signedIn: true, role: 'renter', own: false })), ['Neighborhoods'])
  assert.equal(headerMenu({ signedIn: true }).some(i => i.key === 'listProperty'), false)
  // The Inbox carries the one unread number; Profile is still one press away for a renter.
  assert.equal(topActions({ signedIn: true, chat: true }).find(i => i.key === 'inbox').count, 'inbox')
  assert.equal(DEST.listProperty.path, ROUTES.forBrokers)
  // The more exact link wins: a neighborhood lights Neighborhoods, not Browse as well.
  assert.equal(topActiveKey(topLinks(), '/neighborhoods/astoria', ''), 'neighborhoods')
  assert.equal(topActiveKey(topLinks(), '/neighborhoods', ''), 'neighborhoods')
  // Rent and Buy are both Browse: Buy when the address says type=sale, otherwise Rent. Never both.
  assert.equal(topActiveKey(topLinks(), '/feed', ''), 'rent')
  assert.equal(topActiveKey(topLinks(), '/feed', '?type=rent'), 'rent')
  assert.equal(topActiveKey(topLinks(), '/feed', '?map=1'), 'rent')
  assert.equal(topActiveKey(topLinks(), '/feed', '?type=sale'), 'buy')
  assert.equal(topActiveKey(topLinks(), '/feed', '?type=sale&hood=tribeca'), 'buy')
  for (const [p, q] of [['/feed', ''], ['/feed', '?type=sale']]) {
    assert.equal(topLinks().filter(i => isActive(i, p, q)).length, 1, p + q)
  }
  // A Cuna's own page can be either kind, so neither is lit there.
  for (const p of ['/listing/1', '/market', '/history', '/']) assert.equal(topActiveKey(topLinks(), p, ''), null, p)
  // The market page and "What can Cuna do?" are not places of the header: nothing is lit there,
  // whatever the search says, in the links or on the right side.
  for (const p of ['/market', '/what-cuna-does']) {
    for (const q of ['', '?type=rent', '?type=sale']) {
      assert.equal(topActiveKey(topLinks(), p, q), null, p + q)
      for (const item of topLinks()) assert.equal(topIsActive(item, p, q), false, item.key + ' ' + p + q)
    }
    for (const signedIn of [true, false]) {
      for (const roomy of [true, false]) {
        for (const item of topActions({ signedIn, chat: true, roomy })) assert.equal(topIsActive(item, p, ''), false, item.key)
      }
    }
    // Were Ask Cuna or Browse ever put back in the bar, they would stay unlit there too.
    assert.equal(topIsActive(DEST.ask, p, ''), false)
    assert.equal(topIsActive(DEST.browse, p, ''), false)
  }
  assert.equal(topIsActive(DEST.ask, '/ask', ''), true)
  assert.equal(topIsActive(DEST.saved, '/history', ''), true)
  assert.equal(topIsActive(DEST.rent, '/feed', '?map=1'), true)
  assert.equal(topIsActive(DEST.buy, '/feed', '?type=sale'), true)
  // A visitor comes back to the page they were on, with its search; not from the front page.
  assert.deepEqual(authLinks('/feed', '?type=sale'), { login: '/login?next=%2Ffeed%3Ftype%3Dsale', register: '/register?next=%2Ffeed%3Ftype%3Dsale' })
  assert.deepEqual(authLinks('/', ''), { login: '/login', register: '/register' })
  // On the agents' page, "Sign up" is the agent sign-up.
  assert.equal(authLinks('/for-brokers', '').register, '/register/pro')
})

test('the top bar is the one logo header on a desktop, and its rules live in nav.js', () => {
  const read = (p) => readFileSync(new URL('../src/' + p, import.meta.url), 'utf8')
  const bar = read('components/shell/TopBar.jsx')
  for (const fn of ['topLinks()', 'topActions(', 'topActiveKey(', 'authLinks(', 'headerBar(', 'headerMenu(']) assert.ok(bar.includes(fn), fn)
  assert.equal((bar.match(/className="ck-logo"/g) || []).length, 1)
  assert.match(bar, /<Link className="btn-secondary ck-top-cta" to=\{auth\.register\}>Sign up<\/Link>/)
  // While the top bar shows, PublicHeader draws nothing: never two logo headers.
  const pubHead = read('components/shell/PublicHeader.jsx')
  assert.match(pubHead, /const \{ top, desktop, chrome \} = useShell\(\)/)
  assert.match(pubHead, /if \(top\) return null/)
  // While the sign-in check runs on a desktop it holds the top bar's height, so nothing jumps.
  assert.match(pubHead, /if \(desktop && loading\) return <div className="tb-wait" aria-hidden="true" \/>/)
  const shell = read('components/shell/AppShell.jsx')
  assert.match(shell, /\{mode\.top && <TopBar \/>\}/)
  assert.match(shell, /\{mode\.side && <SideNav /)
  // 64px, from the token, and it scrolls away (a page's own sticky header needs no offset).
  assert.match(read('styles/tokens.css'), /--top-bar-h:\s*64px/)
  const css = read('styles/shell.css')
  const tb = css.match(/\n\.tb \{([^}]*)\}/)[1]
  assert.match(tb, /height: var\(--top-bar-h\)/)
  assert.doesNotMatch(tb, /position:/)
  assert.match(css, /\.app-shell--top \{ --shell-top-h: var\(--top-bar-h\); \}/)
})

test('a phone hides the tab bar inside one conversation, not on the inbox list', () => {
  assert.equal(hidesTabBar('/inbox/abc'), true)
  assert.equal(hidesTabBar('/inbox'), false)
  assert.equal(shellMode({ ...renter, ...on, pathname: '/inbox/abc', desktop: false }).tabs, false)
  assert.equal(shellMode({ ...renter, ...on, pathname: '/inbox', desktop: false }).tabs, true)
  assert.equal(shellMode({ ...renter, ...on, pathname: '/inbox/abc', desktop: true }).top, true)
  assert.equal(shellMode({ ...poster, ...on, pathname: '/inbox/abc', desktop: true }).side, true)
})

test('the floating Ask Cuna button', () => {
  const fab = (o) => shellMode({ ...on, ...o }).fab
  // A renter's phone tab bar already has Ask Cuna: no button there.
  assert.equal(fab({ ...renter, pathname: '/feed', desktop: false }), false)
  assert.equal(fab({ ...renter, pathname: '/listing/1', desktop: false }), false)
  // A poster's tab bar has no Ask Cuna tab, so the button stays.
  assert.equal(fab({ ...poster, pathname: '/dashboard', desktop: false }), true)
  // On a desktop the top bar's own Ask Cuna bar is the way in: no button beside it.
  assert.equal(fab({ ...renter, pathname: '/feed', desktop: true }), false)
  assert.equal(shellMode({ ...on, ...renter, pathname: '/feed', desktop: true }).askInTop, true)
  for (const p of ['/feed', '/listing/1', '/neighborhoods', '/help', '/for-brokers', '/history']) {
    assert.equal(fab({ user: null, profile: null, pathname: p, desktop: true }), false, p)
    assert.equal(fab({ ...renter, pathname: p, desktop: true }), false, p)
  }
  // A phone keeps it for a signed-out visitor, as before.
  assert.equal(fab({ user: null, profile: null, pathname: '/listing/1', desktop: false }), true)
  assert.equal(fab({ user: null, profile: null, pathname: '/feed', desktop: false }), true)
  // The front page's header has no Ask Cuna bar (the hero has the box), so the button stays there.
  assert.equal(fab({ user: null, profile: null, pathname: '/', desktop: true }), true)
  assert.equal(shellMode({ ...on, user: null, profile: null, pathname: '/', desktop: true }).askInTop, false)
  // Never on a full chat screen or with the chat off.
  assert.equal(fab({ ...renter, pathname: '/ask', desktop: true, inlineChat: true }), false)
  assert.equal(fab({ ...renter, pathname: '/feed', desktop: true, chat: false }), false)
  // /admin and the inbox on a desktop: a renter's top bar (and an admin
  // renter's sidebar) has Ask Cuna, so no button.
  assert.equal(fab({ ...renter, pathname: '/inbox', desktop: true }), false)
  assert.equal(fab({ ...admin, pathname: '/admin', desktop: true }), false)
  assert.equal(fab({ ...renter, pathname: '/inbox/abc', desktop: true }), false)
  // A poster's sidebar has no Ask Cuna item, so the button is their way in on
  // every desktop page, the Inbox list and /admin included.
  for (const p of ['/dashboard', '/dashboard?tab=listings', '/post-listing', '/inbox', '/admin', '/profile', '/team', '/alerts']) {
    assert.equal(fab({ ...poster, pathname: p.split('?')[0], desktop: true }), true, p)
  }
  assert.equal(sideItems({ role: 'poster', chat: true }).some(i => i.key === 'ask'), false)
  // Except inside one conversation and on the quiet pages.
  assert.equal(fab({ ...poster, pathname: '/inbox/abc', desktop: true }), false)
  assert.equal(fab({ ...poster, pathname: '/login', desktop: true }), false)
  // The Inbox page hides the button itself for a renter only (their bar has Ask Cuna).
  assert.match(readFileSync(new URL('../src/pages/Inbox.jsx', import.meta.url), 'utf8'), /if \(poster \|\| !showInline \|\| !hideInline\) return/)
  // On a phone a poster has no Ask Cuna tab, so the button stays on the inbox list and /admin.
  assert.equal(fab({ ...poster, pathname: '/inbox', desktop: false }), true)
  assert.equal(fab({ ...poster, pathname: '/admin', desktop: false }), true)
  // Inside one conversation the Send button has that corner, on any screen.
  assert.equal(fab({ ...poster, pathname: '/inbox/abc', desktop: false }), false)
  assert.equal(fabHiddenOn('/inbox/abc'), true)
  assert.equal(fabHiddenOn('/inbox'), false)
  assert.equal(fabHiddenOn('/inbox', { side: true }), true)
  assert.equal(fabHiddenOn('/admin', { side: true }), true)
  assert.equal(fabHiddenOn('/administrator', { side: true }), false)
  // With messaging off and the chat on, a renter's four tabs still include Ask Cuna.
  assert.equal(fab({ ...renter, pathname: '/feed', desktop: false, messaging: false }), false)
  // With the chat off there is no button and no tab: /ask does not exist.
  assert.equal(fab({ ...renter, pathname: '/feed', desktop: false, chat: false }), false)
})

test('pages with their own bottom bar lift the floating button', () => {
  assert.ok(pageBarHeight('/post-listing') > 0)
  assert.ok(pageBarHeight('/edit-listing/4') > 0)
  assert.equal(pageBarHeight('/feed'), 0)
  assert.equal(pageBarHeight('/'), 0)
  // The listing page's bar reports its own height once it is on screen;
  // there is no guess for it, so nothing is lifted while the listing loads.
  assert.equal(pageBarHeight('/listing/1'), 0)
  assert.equal(pageBarHeight('/post-listing'), 72)
})

test('Ask Cuna is one press away for everyone signed in, except inside one conversation on a phone', () => {
  for (const who of [renter, poster, admin]) {
    for (const desktop of [true, false]) {
      for (const p of ['/feed', '/dashboard', '/listing/1', '/inbox', '/history', '/admin', '/alerts', '/profile', '/help']) {
        // As the pages really set it: the Inbox of anyone but a poster holds the
        // floating button off its message box (Inbox.jsx calls showInline()).
        const inlineChat = p === '/inbox' && who.profile.role !== 'poster'
        const m = shellMode({ ...who, ...on, pathname: p, desktop, inlineChat })
        const inSide = m.side && sideItems({ role: who.profile.role, ...on }).some(i => i.path === '/ask')
        const inTop = m.top && m.askInTop && headerBar({ ...on, pathname: p, inlineChat }) === 'ask'
        assert.ok(m.fab || m.askInTabs || inSide || inTop, `${who.profile.role} ${desktop ? 'desktop' : 'phone'} ${p}`)
      }
    }
  }
  // Inside one conversation on a desktop a renter still has the header's bar.
  const inside = shellMode({ ...renter, ...on, pathname: '/inbox/abc', desktop: true, inlineChat: true })
  assert.equal(inside.top && inside.askInTop && headerBar({ ...on, pathname: '/inbox/abc', inlineChat: true }) === 'ask', true)
})

test('the shell draws what nav.js says: no sparkle, no small capitals, Sign in and "Sign up"', () => {
  const read = (p) => readFileSync(new URL('../src/' + p, import.meta.url), 'utf8')
  // Ask Cuna's icon is Cuna's own round "c" mark, not a sparkle.
  const icon = read('components/shell/NavIcon.jsx')
  assert.doesNotMatch(icon, /Sparkles?/)
  assert.match(icon, /name === 'ask'\) return <span className="nav-mark"/)
  // No uppercase and no letter-spacing anywhere in the shell.
  const css = read('styles/shell.css')
  assert.doesNotMatch(css, /text-transform:\s*uppercase/)
  assert.doesNotMatch(css, /letter-spacing/)
  assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b|rgba?\(/)
  // The signed-out phone header: Sign in in the bar, "Sign up" in the menu; both keep the page to come back to.
  const pub = read('components/shell/PublicHeader.jsx')
  assert.match(pub, /const auth = next \? \{ login: ROUTES\.login \+ back, register: ROUTES\.register \+ back \} : authLinks\(pathname, search\)/)
  assert.match(pub, /const signIn = !own && !user\n/)
  assert.match(pub, /signIn && !signInInMenu && <SignInLink to=\{auth\.login\} \/>/)
  assert.match(pub, /\{ key: 'signup', label: 'Sign up', onSelect: go\(auth\.register\) \}/)
  assert.doesNotMatch(pub, /Get started/)
  // The sidebar reads its lists by role, and "New chat" is the small button beside the chat list.
  const side = read('components/shell/SideNav.jsx')
  assert.match(side, /footerItems\(role\)/)
  assert.match(side, /legalLinks\(role\)/)
  assert.match(side, /<IconButton size="sm" label=\{DEST\.newChat\.label\} icon=\{PenSquare\} onClick=\{startChat\} \/>/)
  assert.doesNotMatch(side, /mapsEnabled/)
})

test('Saved is saved homes and recently viewed only, with the Homes / Searches switch and hidden homes behind one quiet link', () => {
  const src = readFileSync(new URL('../src/pages/SwipeHistory.jsx', import.meta.url), 'utf8')
  assert.match(src, /options=\{\[\{ value: 'homes', label: 'Cunas' \}, \{ value: 'searches', label: 'Searches' \}\]\}/)
  assert.match(src, /<SavedSearchesCard userId=\{user\.id\} \/>/)
  assert.match(src, /className="btn-text btn-sm" onClick=\{\(\) => setView\('hidden'\)\}/)
  assert.match(src, /Cunas you hid \(\{passedCount\}\)/)
  assert.match(src, />Saved Cunas</)
  assert.match(src, /subtitle=\{SAVED_SUBTITLE\}/)
  assert.equal(SAVED_SUBTITLE, 'Cunas and searches you saved')
  assert.match(src, /Recently viewed/)
  // Gone from Saved: the tour-request and message sections (they live in the Inbox) and Compare.
  assert.doesNotMatch(src, /RequestsSection|MessagesSection|SearchActivity|savedSections|compare/i)
  // (The renter's sent requests are listed in their Inbox: src/components/inbox/RequestsSection.jsx.)
  for (const gone of ['components/saved/SearchActivity.jsx', 'lib/compare.js']) {
    assert.equal(existsSync(new URL('../src/' + gone, import.meta.url)), false, gone)
  }
  assert.doesNotMatch(readFileSync(new URL('../src/styles/pages/browse.css', import.meta.url), 'utf8'), /br-compare|br-hub|br-req/)
  // Profile no longer repeats the saved searches, and a renter's phone gets a way back from it.
  const profile = readFileSync(new URL('../src/pages/Profile.jsx', import.meta.url), 'utf8')
  assert.doesNotMatch(profile, /SavedSearchesCard/)
  assert.match(profile, /<PageHeader title="Profile" back=\{isRenter && tabs\} large \/>/)
  // "Delete all chats" stays on Profile: Privacy says a person can delete all of them.
  assert.match(profile, /<ChatHistoryCard \/>/)
})

// ---------- firsts ----------

function fakeStorage() {
  const m = new Map()
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)) }, removeItem: k => { m.delete(k) }, _m: m }
}

test('markFirst is true only the first time, per person and per key', () => {
  const s = fakeStorage()
  assert.deepEqual(FIRST_KEYS, ['first_save', 'first_tour', 'first_listing'])
  assert.equal(hasFirst('u1', 'first_save', s), false)
  assert.equal(markFirst('u1', 'first_save', s), true)
  assert.equal(markFirst('u1', 'first_save', s), false)
  assert.equal(markFirst('u1', 'first_save', s), false)
  assert.equal(hasFirst('u1', 'first_save', s), true)
  // Another key, and another person on the same browser, each get their own.
  assert.equal(markFirst('u1', 'first_tour', s), true)
  assert.equal(markFirst('u2', 'first_save', s), true)
  assert.equal(markFirst('u2', 'first_save', s), false)
  assert.equal(markFirst('u1', 'first_listing', s), true)
  assert.equal(markFirst('u1', 'first_listing', s), false)
})

test('markFirst never celebrates when it cannot remember: no person, unknown key, no storage, broken storage', () => {
  const s = fakeStorage()
  assert.equal(markFirst(null, 'first_save', s), false)
  assert.equal(markFirst('', 'first_save', s), false)
  assert.equal(markFirst('u1', 'first_anything', s), false)
  assert.equal(markFirst('u1', 'first_save', null), false)
  const full = { getItem: () => null, setItem: () => { throw new Error('quota') } }
  assert.equal(markFirst('u1', 'first_save', full), false)
  // Rubbish left in storage is treated as nothing seen, and is repaired.
  const odd = fakeStorage()
  odd.setItem('cuna_firsts_u1', '[not json')
  assert.equal(markFirst('u1', 'first_save', odd), true)
  assert.equal(markFirst('u1', 'first_save', odd), false)
  // In Node there is no localStorage: the default is "nothing to celebrate", not a crash.
  assert.equal(markFirst('u1', 'first_save'), false)
})

// ---------- tokens: contrast ----------

const tokens = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8')
function token(name) {
  const m = tokens.match(new RegExp(`${name}:\\s*(#[0-9A-Fa-f]{6})\\s*;`))
  assert.ok(m, `${name} is a hex colour in tokens.css`)
  return m[1]
}
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

test('small text colours pass 4.5:1 on the page and on white', () => {
  // The 2026-12-18 restyle: a warm near-white page, white surfaces, a brick accent.
  const sand = token('--paper')
  const white = token('--white')
  assert.equal(sand.toUpperCase(), '#FAF8F5')
  assert.equal(white.toUpperCase(), '#FFFFFF')
  assert.equal(token('--brick').toUpperCase(), '#B5532F')
  assert.match(tokens, /--color-bg:\s*var\(--paper\)/)
  assert.match(tokens, /--color-surface:\s*var\(--white\)/)
  for (const name of ['--text-muted', '--color-primary-text', '--color-danger', '--color-success', '--color-warning', '--charcoal', '--charcoal-soft']) {
    assert.ok(contrast(token(name), sand) >= 4.5, `${name} on the page is ${contrast(token(name), sand).toFixed(2)}`)
    assert.ok(contrast(token(name), white) >= 4.5, `${name} on white is ${contrast(token(name), white).toFixed(2)}`)
  }
  // The reason --text-muted exists: the old grey fails for body text.
  assert.ok(contrast(token('--warm-gray'), sand) < 4.5)
})

test('white words on a solid button pass 4.5:1: the main button, its hover, and the red one', () => {
  const on = token('--color-on-primary')
  for (const name of ['--brick-deep', '--brick-dark', '--color-danger', '--color-danger-hover']) {
    assert.ok(contrast(on, token(name)) >= 4.5, `white on ${name} is ${contrast(on, token(name)).toFixed(2)}`)
  }
  assert.match(tokens, /--color-primary-solid:\s*var\(--brick-deep\)/)
  assert.match(tokens, /--color-primary-hover:\s*var\(--brick-dark\)/)
  // The solid fill is the deeper brick, with room to spare (6:1 or more).
  assert.ok(contrast(on, token('--brick-deep')) >= 6)
  const css = readFileSync(new URL('../src/styles/components.css', import.meta.url), 'utf8')
  assert.match(css, /\.btn-primary \{ background: var\(--color-primary-solid\); color: var\(--color-on-primary\); \}/)
  assert.match(css, /\.btn-primary:hover \{ background: var\(--color-primary-hover\)/)
  // No coloured glow under a button.
  assert.ok(!/--shadow-primary/.test(tokens + css))
})

// rgba(r, g, b, a) laid over a solid colour.
function over(rgba, bg) {
  const [r, g, b, a] = rgba.match(/[\d.]+/g).map(Number)
  const base = [1, 3, 5].map(i => parseInt(bg.slice(i, i + 2), 16))
  return '#' + [r, g, b].map((c, i) => Math.round(c * a + base[i] * (1 - a)).toString(16).padStart(2, '0')).join('')
}

test('text on a tinted background passes 4.5:1 (badges, selected chips, hovers)', () => {
  // The tints are solid colours, so the result is the same on any page colour.
  const pairs = [
    ['--color-primary-text', '--color-tint-strong'], ['--color-danger', '--color-danger-bg'],
    ['--color-success', '--color-success-bg'], ['--color-warning', '--color-warning-bg'],
  ]
  for (const [text, bg] of pairs) {
    assert.ok(contrast(token(text), token(bg)) >= 4.5, `${text} on ${bg} is ${contrast(token(text), token(bg)).toFixed(2)}`)
  }
  // The sunken surface (a sunken card, a hovered text button, something chosen).
  const sunken = token('--stone')
  for (const name of ['--text-muted', '--color-primary-text', '--color-danger', '--color-success', '--color-warning', '--charcoal']) {
    assert.ok(contrast(token(name), sunken) >= 4.5, `${name} on stone is ${contrast(token(name), sunken).toFixed(2)}`)
  }
  // --color-tint is see-through (a hover wash): check it over each page colour.
  const wash = tokens.match(/--color-tint:\s*(rgba\([^)]+\))/)[1]
  for (const bg of ['--paper', '--white', '--stone']) {
    const c = contrast(token('--color-primary-text'), over(wash, token(bg)))
    assert.ok(c >= 4.5, `--color-primary-text on the tint over ${bg} is ${c.toFixed(2)}`)
  }
})

test('lines that carry meaning pass 3:1: the off switch, a field edge, the focus ring', () => {
  const focus = tokens.match(/--color-focus:\s*var\((--[a-z-]+)\)/)[1]
  for (const name of ['--color-control', focus]) {
    for (const bg of ['--paper', '--white', '--stone']) {
      assert.ok(contrast(token(name), token(bg)) >= 3, `${name} on ${bg} is ${contrast(token(name), token(bg)).toFixed(2)}`)
    }
  }
  const base = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8')
  assert.equal(/outline: 2px solid var\(--terracotta\)/.test(base), false, 'the focus ring uses --color-focus')
})

test('the token names the rest of the build relies on exist', () => {
  for (const name of ['--color-danger', '--color-success', '--color-warning', '--color-border', '--color-overlay', '--color-tint', '--color-tint-strong', '--color-on-primary', '--text-muted',
    '--color-primary-solid', '--color-primary-text', '--color-control', '--color-focus', '--color-selected', '--color-surface-glass',
    '--text-xs', '--text-sm', '--text-md', '--text-price', '--text-lg', '--text-xl', '--text-2xl', '--text-3xl',
    '--space-1', '--space-2', '--space-3', '--space-4', '--space-5', '--space-6', '--space-7', '--space-8',
    '--radius-xs', '--radius-sm', '--radius-md', '--radius-lg', '--radius-xl', '--radius-full', '--radius',
    '--shadow-sm', '--shadow-md', '--shadow-lg', '--focus-ring', '--z-tabbar', '--z-sidenav', '--z-sheet', '--z-menu',
    '--z-raised', '--z-banner', '--z-banner-guide', '--z-popover', '--z-skip',
    '--color-success-icon', '--color-danger-icon', '--color-icon-quiet', '--color-primary-light', '--color-text-disabled',
    '--control-h', '--duration', '--bottom-bar-h', '--top-bar-h', '--side-w', '--side-w-collapsed', '--font-display', '--font-body',
    '--paper', '--stone', '--line', '--brick', '--brick-deep', '--brick-dark', '--charcoal', '--warm-gray', '--white']) {
    assert.ok(new RegExp(`\\n\\s*${name}:`).test(tokens), `${name} is defined`)
  }
  assert.match(tokens, /--radius-xs:\s*8px/)
  assert.match(tokens, /--radius-sm:\s*10px/)
  assert.match(tokens, /--radius-md:\s*12px/)
  assert.match(tokens, /--radius-lg:\s*16px/)
  assert.match(tokens, /--radius-xl:\s*24px/)
  assert.match(tokens, /--radius:\s*var\(--radius-lg\)/)
  assert.match(tokens, /--control-h:\s*44px/)
})

test('the retired swipe colours are gone, and stylesheets use the semantic names', () => {
  for (const gone of ['--like-green', '--pass-red', '--clay', '--terracotta-light']) {
    assert.ok(!new RegExp(`${gone}\\b`).test(tokens), `${gone} is retired`)
  }
  const dir = new URL('../src/', import.meta.url)
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(new URL(e.name + '/', d)) : e.name.endsWith('.css') ? [new URL(e.name, d)] : [])
  for (const file of walk(dir)) {
    if (file.pathname.endsWith('/styles/tokens.css')) continue
    const css = readFileSync(file, 'utf8')
    assert.doesNotMatch(css, /var\(--(paper|stone|line|brick|brick-deep|brick-dark|charcoal|charcoal-soft|warm-gray|warm-gray-light|white)\)/, `${file.pathname} uses a palette name, not a --color-* token`)
    assert.doesNotMatch(css, /z-index:\s*\d{2,}/, `${file.pathname} writes a layer number instead of a --z-* token`)
  }
})

test('every var(--name) in src names a custom property that exists (CSS and inline styles)', () => {
  const dir = new URL('../src/', import.meta.url)
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(new URL(e.name + '/', d)) : /\.(css|jsx|js)$/.test(e.name) ? [new URL(e.name, d)] : [])
  const files = walk(dir).map(f => [f.pathname, readFileSync(f, 'utf8')])
  const defined = new Set()
  // Defined in a stylesheet (`--x:`), or set from code (`'--x'` as a style key or setProperty).
  for (const [, text] of files) for (const m of text.matchAll(/(--[a-z0-9-]+)\s*:|['"](--[a-z0-9-]+)['"]/gi)) defined.add(m[1] || m[2])
  const missing = []
  for (const [path, text] of files) {
    // A use with a fallback (var(--x, 0px)) is allowed to be unset.
    for (const m of text.matchAll(/var\((--[a-z0-9-]+)\s*\)/gi)) if (!defined.has(m[1])) missing.push(`${path.split('/src/')[1]}: ${m[1]}`)
  }
  assert.deepEqual([...new Set(missing)], [], 'an undefined token drops the whole declaration')
})

// ---------- the 2026-12-18 restyle: one sans, real weights, a short type scale ----------

test('the restyle holds: a short type scale, no faked bold, the serif in its three places only', () => {
  const dir = new URL('../src/', import.meta.url)
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(new URL(e.name + '/', d)) : /\.(css|jsx|js)$/.test(e.name) ? [new URL(e.name, d)] : [])
  const files = walk(dir)
  // The scale steps 12 / 14 / 16 / 18 / 22 / 28 / 36 / 48 / 64: the near-duplicates are gone.
  for (const gone of ['--text-2xs', '--text-sm-plus', '--text-base']) {
    assert.ok(!new RegExp(`${gone}:`).test(tokens), `${gone} is retired`)
  }
  const sizes = Object.fromEntries([...tokens.matchAll(/\n\s*(--text-[a-z0-9]+):\s*(\d+)px;/g)].map(m => [m[1], Number(m[2])]))
  assert.deepEqual(Object.values(sizes).sort((a, b) => a - b), [12, 14, 16, 18, 20, 22, 28, 36, 48, 64])
  const serif = []
  for (const file of files) {
    const text = readFileSync(file, 'utf8')
    assert.doesNotMatch(text, /--text-(2xs|sm-plus|base)\b/, `${file.pathname} uses a retired type size`)
    // index.html loads 400, 500 and 600 only; 700 would be faked by the browser.
    assert.doesNotMatch(text, /font-weight:\s*(700|800|bold)|fontWeight[:=]\s*['"{]?(700|800|bold)/, `${file.pathname} asks for a bold the font does not have`)
    if (file.pathname.endsWith('.css') && !file.pathname.endsWith('/tokens.css')) {
      for (const m of text.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]*)\{[^}]*font-family: var\(--font-display\)/g)) serif.push(m[1].trim())
    }
  }
  // The logo marks, the front page headline and the listing page's title.
  assert.deepEqual(serif.sort(), ['.au-logo', '.ck-logo', '.ck-mark', '.ld-page .page-header-title', '.lp-h1', '.nav-mark', '.pw-mark'].sort())
  const base = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8')
  assert.match(base, /h1, h2 \{ font-family: var\(--font-body\); font-weight: 600; \}/)
  assert.match(base, /b, strong \{ font-weight: 600; \}/)
  assert.match(readFileSync(new URL('../index.html', import.meta.url), 'utf8'), /DM\+Sans:wght@400;500;600&/)
})

test('the restyle holds: the brick is for the main action; chosen things and the current tab are neutral', () => {
  const css = readFileSync(new URL('../src/styles/components.css', import.meta.url), 'utf8')
  assert.match(css, /\.btn-secondary \{ background: transparent; color: var\(--color-text\); border-color: var\(--color-text\); \}/)
  assert.match(css, /\.chip\[aria-pressed="true"\], \.chip\.is-selected \{ background: var\(--color-selected\); border-color: var\(--color-text\); color: var\(--color-text\);/)
  const shell = readFileSync(new URL('../src/styles/shell.css', import.meta.url), 'utf8')
  assert.match(shell, /\.sn-item\[aria-current="page"\] \{ background: var\(--color-selected\); color: var\(--color-text\);/)
  assert.match(shell, /\.tabbar-item\[aria-current="page"\] \{ color: var\(--color-text\); font-weight: 600; \}/)
  assert.match(shell, /\.tabbar-item\[aria-current="page"\] :is\([^)]*\.lucide-heart[^)]*\) \{ fill: currentColor; \}/)
  // The tab bar is a hairline, no shadow; the sticky header is see-through with a blur.
  const tabbar = shell.match(/\.tabbar \{([^}]*)\}/)[1]
  assert.match(tabbar, /border-top: 1px solid var\(--color-border\)/)
  assert.doesNotMatch(tabbar, /box-shadow/)
  assert.match(shell, /\.page-header-sticky \{ background: var\(--color-surface-glass\); -webkit-backdrop-filter: var\(--blur-bar\); backdrop-filter: var\(--blur-bar\); \}/)
  // Every selected state in every stylesheet: no brand tint behind it.
  const dir = new URL('../src/', import.meta.url)
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(new URL(e.name + '/', d)) : e.name.endsWith('.css') ? [new URL(e.name, d)] : [])
  for (const file of walk(dir)) {
    const text = readFileSync(file, 'utf8')
    for (const m of text.matchAll(/([^{}\n]*(?:aria-pressed="true"|aria-current="(?:page|step)"|aria-selected="true")[^{}\n]*)\{([^}]*)\}/g)) {
      assert.doesNotMatch(m[2], /--color-tint-strong|color: var\(--color-primary-text\)/, `${file.pathname}: ${m[1].trim()}`)
    }
  }
})

// ---------- the dev-only preview roles never ship ----------

test('the preview roles are behind import.meta.env.DEV everywhere they are used', () => {
  const dev = readFileSync(new URL('../src/lib/devRole.js', import.meta.url), 'utf8')
  assert.match(dev, /export const devPreview = import\.meta\.env\.DEV\s*\?/)
  assert.match(dev, /:\s*\(\) => null\s*$/)
  const auth = readFileSync(new URL('../src/context/AuthContext.jsx', import.meta.url), 'utf8')
  assert.match(auth, /const preview = import\.meta\.env\.DEV \? devPreview\(\) : null/)
  for (const line of auth.split('\n')) {
    if (/\bpreview\b/.test(line) && !/^\s*\/\//.test(line) && !/^const preview =/.test(line)) {
      assert.ok(line.includes('import.meta.env.DEV && preview'), `unguarded use of preview: ${line.trim()}`)
    }
  }
})

test('a production build, when there is one, does not contain the preview people', (t) => {
  const dir = new URL('../dist/assets/', import.meta.url)
  if (!existsSync(dir)) { t.skip('no dist/ yet: run npm run build first'); return }
  const files = readdirSync(dir).filter(f => f.endsWith('.js'))
  assert.ok(files.length > 0)
  for (const f of files) {
    const text = readFileSync(new URL(f, dir), 'utf8')
    for (const needle of ['Preview Renter', 'Preview Poster', 'Preview Admin', 'cuna_dev_as', 'preview.invalid']) {
      assert.equal(text.includes(needle), false, `${needle} found in dist/assets/${f}`)
    }
  }
})

// ------------------------------------------------- renter round review, 2026-12-17
test('review fixes: wording points at places that exist, and the quiet screens are plain', () => {
  const src = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')
  // Saved searches left Profile for Saved: no message may still send a person to Profile for them.
  // The sentence lives once, in src/lib/friendlyError.js; every save-a-search path uses it.
  for (const f of ['src/pages/NeighborhoodGuide.jsx', 'src/components/AssistantPanel.jsx']) {
    assert.doesNotMatch(src(f), /Remove one in Profile/, f)
    assert.match(src(f), /savedSearchError\(error\)/, f)
  }
  assert.match(src('src/lib/friendlyError.js'), /Remove one under Saved first\./)
  // A renter's place is "Inbox", not "Messages".
  assert.doesNotMatch(src('src/components/chat/AgentContact.jsx'), /Open Messages/)
  assert.match(src('src/components/chat/AgentContact.jsx'), />Open Inbox</)
  // "Nothing here yet" is plain words and buttons: no icon in a circle.
  const saved = src('src/pages/SwipeHistory.jsx')
  assert.match(saved, /<EmptyState title="Nothing saved yet"/)
  assert.match(saved, /<EmptyState title="Nothing hidden"/)
  assert.doesNotMatch(saved, /HeartHomeArt|TuckedArt/)
  assert.match(src('src/components/inbox/UpdatesList.jsx'), /<EmptyState title=\{words\.none\}/)
  const inbox = src('src/pages/Inbox.jsx')
  assert.match(inbox, /<EmptyState\s+title="No messages yet"/)
  // Saved no longer lists tour requests, so the empty Inbox does not send anyone there for them.
  assert.doesNotMatch(inbox, /Tour requests are in Saved/)
  // Saved > Searches: no second heading under the switch, and the same sentence is not said twice when empty.
  const card = src('src/components/SavedSearchesCard.jsx')
  assert.doesNotMatch(card, /className="card-title"/)
  assert.match(card, /\{rows\?\.length > 0 && \(\s+<p className="ss-intro">/)
  assert.match(card, /No saved searches yet\. Set filters in Browse and tap Save search\.<\/p>/)
  // No gradient behind sign-in, the quiz or the guide.
  for (const f of ['src/styles/pages/account.css', 'src/styles/pages/public.css', 'src/pages/NeighborhoodGuide.jsx']) assert.doesNotMatch(src(f).replace(/\/\*[^]*?\*\//g, ''), /linear-gradient\(160deg/, f)
  // No sparkle left, and no small capital label in the base styles.
  assert.doesNotMatch(src('src/components/AssistantPanel.jsx'), /Sparkles/)
  assert.doesNotMatch(src('src/index.css'), /text-transform:\s*uppercase|letter-spacing/)
  // The empty chat's top bar has no "New chat" pencil: there is nothing to replace.
  assert.match(src('src/components/chat/ChatShell.jsx'), /\{messages\.length > 0 && <IconButton label="New chat" icon=\{PenSquare\} onClick=\{newChat\} \/>\}/)
  // The signed-out hint no longer claims the chat lives in the tab only.
  assert.match(src('src/components/chat/ChatView.jsx'), /<span>This chat is not saved\.<\/span>/)
  // Create account: the one-tap way in comes before the form.
  const reg = src('src/pages/Register.jsx')
  assert.ok(reg.indexOf('<OAuthButtons next={next} first />') > 0 && reg.indexOf('<OAuthButtons next={next} first />') < reg.indexOf('<form onSubmit={handleSubmit}'))
})

test('finishing the profile stays on the page only when it is for the role picked', () => {
  assert.equal(pageRoleFor('/history'), 'renter')
  assert.equal(pageRoleFor('/post-listing'), 'poster')
  assert.equal(pageRoleFor('/edit-listing/abc'), 'poster')
  assert.equal(pageRoleFor('/register/pro'), 'poster')
  assert.equal(pageRoleFor('/profile'), null)
  assert.equal(afterCompleteProfile('/post-listing', 'renter'), '/')
  assert.equal(afterCompleteProfile('/register/pro', 'renter'), '/')
  assert.equal(afterCompleteProfile('/history', 'poster'), '/')
  assert.equal(afterCompleteProfile('/post-listing', 'poster'), 'stay')
  assert.equal(afterCompleteProfile('/inbox', 'renter'), 'stay')
  // Every role-gated route in main.jsx is covered.
  const main = readFileSync(new URL('../src/main.jsx', import.meta.url), 'utf8')
  for (const m of main.matchAll(/path="([^"]+)" element=\{[^\n]*\n?\s*<ProtectedRoute role="(renter|poster)"/g)) {
    assert.equal(pageRoleFor(m[1].replace(':id', 'x')), m[2], m[1])
  }
})

// ------------------------------------------------- Part 1: cut (2026-12-25)
test('old addresses redirect: /leads, /messages, /application and the old quiz pages', () => {
  assert.equal(redirectFor('/leads'), '/inbox?tab=requests')
  assert.equal(redirectFor('/messages'), '/inbox')
  assert.equal(redirectFor('/application'), '/profile')
  assert.equal(redirectFor('/new-to-ny/classic'), '/new-to-ny')
  assert.equal(redirectFor('/new-to-ny/results'), '/new-to-ny')
  // The older ones are in the same table.
  assert.equal(redirectFor('/swipe'), '/feed')
  assert.equal(redirectFor('/matches'), '/history')
  // A page that exists is not redirected.
  for (const p of ['/', '/feed', '/inbox', '/profile', '/new-to-ny', '/dashboard', '/nowhere']) assert.equal(redirectFor(p), null, p)
  // No redirect points at another redirect, or at itself.
  for (const r of REDIRECTS) assert.equal(redirectFor(r.to.split('?')[0]), null, r.from)
  // main.jsx draws the table, one <Navigate replace> per row, and routes none of these to a page.
  const main = readFileSync(new URL('../src/main.jsx', import.meta.url), 'utf8')
  assert.match(main, /\{REDIRECTS\.map\(r => <Route key=\{r\.from\} path=\{r\.from\} element=\{<Navigate to=\{r\.to\} replace \/>\} \/>\)\}/)
  for (const r of REDIRECTS) assert.equal(main.includes(`path="${r.from}"`), false, `${r.from} has no second route`)
  for (const gone of ['Leads', 'Application', 'NewToNY', 'NewToNYResults']) {
    assert.doesNotMatch(main, new RegExp(`<${gone}\\b`), gone)
    assert.doesNotMatch(readFileSync(new URL('../src/routes/index.js', import.meta.url), 'utf8'), new RegExp(`export const ${gone} =`), gone)
  }
  // The old quiz pages and their code are gone.
  for (const f of ['pages/NewToNY.jsx', 'pages/NewToNYResults.jsx', 'pages/Leads.jsx', 'lib/quizQuestions.js', 'lib/quizStorage.js', 'lib/neighborhoodMatch.js']) {
    assert.equal(existsSync(new URL('../src/' + f, import.meta.url)), false, f)
  }
  // The redirect targets are pages anyone signed out can be sent on from.
  assert.equal(isPublicPath('/new-to-ny'), true)
  assert.equal(isPublicPath('/new-to-ny/classic'), false)
  assert.equal(pageRoleFor('/application'), null)
  assert.equal(pageRoleFor('/leads'), null)
})

test('/new-to-ny: the chat when it is on, the guide when only that is on, otherwise the neighborhoods page', () => {
  assert.equal(newToNyShows({ chat: true, guide: true }), 'chat')
  assert.equal(newToNyShows({ chat: true, guide: false }), 'chat')
  assert.equal(newToNyShows({ chat: false, guide: true }), 'guide')
  assert.equal(newToNyShows({ chat: false, guide: false }), 'redirect')
  assert.equal(newToNyShows(), 'redirect')
  const main = readFileSync(new URL('../src/main.jsx', import.meta.url), 'utf8')
  assert.match(main, /const NEW_TO_NY = newToNyShows\(\{ chat: CHAT_ENABLED, guide: aiFeature\('guide'\) \}\)/)
  assert.match(main, /NEW_TO_NY === 'chat' \? <AskCuna mode="neighborhoods" \/> : NEW_TO_NY === 'guide' \? <NeighborhoodGuide \/> : <Navigate to=\{ROUTES\.neighborhoods\} replace \/>/)
  // No link anywhere still points at the old quiz.
  const dir = new URL('../src/', import.meta.url)
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(new URL(e.name + '/', d)) : /\.(jsx|js)$/.test(e.name) ? [new URL(e.name, d)] : [])
  for (const f of walk(dir)) {
    if (f.pathname.endsWith('/lib/nav.js')) continue
    assert.doesNotMatch(readFileSync(f, 'utf8'), /new-to-ny\/(classic|results)/, f.pathname)
  }
})

test('the rental application is hidden: no route, no link, no share switch for a renter', () => {
  const read = (p) => readFileSync(new URL('../src/' + p, import.meta.url), 'utf8')
  assert.doesNotMatch(read('pages/Profile.jsx'), /application/i)
  assert.doesNotMatch(read('routes/account.js'), /Application/)
  const apps = read('lib/applications.js')
  assert.match(apps, /export const APPLICATION_RENTER_ENTRY = false/)
  const tour = read('components/RequestTour.jsx')
  assert.doesNotMatch(tour, /APPLICATIONS_ENABLED/)
  assert.match(tour, /\{APPLICATION_RENTER_ENTRY && application && \(/)
  // No page links to /application any more.
  const dir = new URL('../src/', import.meta.url)
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(new URL(e.name + '/', d)) : /\.(jsx|js)$/.test(e.name) ? [new URL(e.name, d)] : [])
  for (const f of walk(dir)) {
    if (/\/lib\/(nav|chunkLoad)\.js$/.test(f.pathname)) continue
    assert.doesNotMatch(readFileSync(f, 'utf8'), /['"`]\/application['"`]/, f.pathname)
  }
  // An agent can still read an application a renter shared earlier.
  assert.match(read('components/LeadInbox.jsx'), /lead\.shared_application/)
})

test('a renter\'s Profile: Account, Search preferences, What you share, Sign out; the rest behind one closed "More settings"', () => {
  const src = readFileSync(new URL('../src/pages/Profile.jsx', import.meta.url), 'utf8')
  const page = src.slice(src.indexOf('<div className="ac-page">'))
  const at = (needle) => { const i = page.indexOf(needle); assert.ok(i >= 0, needle); return i }
  // The order on the page.
  assert.ok(at('>Account</h2>') < at('>Search preferences</h2>'))
  assert.ok(at('>Search preferences</h2>') < at('{isRenter ? shareCard : moreCards}'))
  assert.ok(at('{isRenter ? shareCard : moreCards}') < at('>Sign out</Button>'))
  assert.ok(at('>Sign out</Button>') < at('<details className="ac-more" ref={moreRef}>'))
  assert.match(src, /<h2 className="ac-h" data-tip="profile-privacy">What you share<\/h2>/)
  // One disclosure, closed by default (no `open`), holding everything else; Delete my account last.
  assert.equal((src.match(/<details/g) || []).length, 1)
  assert.match(page, /<details className="ac-more" ref=\{moreRef\}>\s*<summary><span>More settings<\/span>/)
  assert.doesNotMatch(page, /<details[^>]*\bopen\b/)
  // A link to something inside it (/profile#phone from "Share my contact info") opens it and scrolls there.
  assert.match(src, /const MORE_HASHES = \['#phone', '#tips'\]/)
  assert.match(src, /if \(!MORE_HASHES\.includes\(location\.hash\) \|\| !moreRef\.current\) return undefined\s+moreRef\.current\.open = true/)
  assert.match(src, /document\.getElementById\(location\.hash\.slice\(1\)\)\?\.scrollIntoView/)
  assert.match(readFileSync(new URL('../src/components/inbox/ShareContact.jsx', import.meta.url), 'utf8'), /to="\/profile#phone"/)
  assert.match(readFileSync(new URL('../src/components/PhoneCard.jsx', import.meta.url), 'utf8'), /id="phone"/)
  const more = page.slice(at('<details className="ac-more" ref={moreRef}>'), at('</details>'))
  assert.ok(more.indexOf('{phoneCard}') < more.indexOf('{moreCards}') && more.indexOf('{moreCards}') < more.indexOf('{endExtras}'))
  const extras = src.slice(src.indexOf('const endExtras = ('), src.indexOf('return (\n    <div className="ac-page">'))
  for (const piece of ['<ShowTipsAgain />', 'What can Cuna do?', '<InstallButton />', '{ACCOUNT_DELETE_ON && <DeleteAccountCard />}']) assert.ok(extras.includes(piece), piece)
  assert.ok(extras.trimEnd().endsWith('{ACCOUNT_DELETE_ON && <DeleteAccountCard />}\n    </>\n  )'), 'Delete my account is the last thing')
  const cards = src.slice(src.indexOf('const moreCards = ('), src.indexOf('const endExtras = ('))
  for (const piece of ['<MessageEmailsCard', '<ChatHistoryCard />', 'Help and legal']) assert.ok(cards.includes(piece), piece)
  // A poster's page keeps these in the open, as before.
  assert.match(page, /\{!isRenter && phoneCard\}/)
  assert.match(page, /\) : endExtras\}/)
})

test('the listing page: the building, price history and getting around start closed, and load nothing until opened', () => {
  const read = (p) => readFileSync(new URL('../src/' + p, import.meta.url), 'utf8')
  const page = read('pages/ListingDetail.jsx')
  for (const title of ['Getting around', 'The building', 'Price history']) assert.match(page, new RegExp(`<Fold title="${title}">`), title)
  assert.equal((page.match(/<Fold /g) || []).length, 3)
  // What sits inside a closed section, and nowhere else on the page.
  for (const inside of ['<ListingMap ', '<NearbySubway ', '<CommuteCalculator ', '<HistorySection ']) {
    const i = page.indexOf(inside)
    assert.ok(i > 0 && page.lastIndexOf('<Fold ', i) > page.lastIndexOf('</Fold>', i), inside)
    assert.equal(page.indexOf(inside, i + 1), -1, inside)
  }
  assert.match(page, /<Fold title="The building">\s*<BuildingSection bare /)
  // Photos, price, facts, fees, the description and the agent stay open.
  const firstFold = page.indexOf('<Fold ')
  for (const open of ['<Gallery ', '<FactsGrid ', '<FeesSection ', 'ld-description', '<AgentCard ']) {
    const i = page.indexOf(open)
    assert.ok(i > 0 && i < firstFold, open)
  }
  // The section: a real button with aria-expanded that controls a region, closed by default, drawn once opened.
  const fold = read('components/listing/detail/Fold.jsx')
  assert.match(fold, /export default function Fold\(\{ title, children, defaultOpen = false \}\)/)
  assert.match(fold, /<button type="button" className="ld-fold-btn" aria-expanded=\{open \? 'true' : 'false'\} aria-controls=\{id\} onClick=\{toggle\}>/)
  assert.match(fold, /<div id=\{id\} className="ld-fold-body" hidden=\{!open\}>\s*\{seen && children\}/)
  const css = read('styles/pages/listing.css')
  const block = css.slice(css.indexOf('.ld-fold {'), css.indexOf('.ld-h3 {'))
  assert.ok(block.includes('.ld-fold-btn'))
  assert.doesNotMatch(block, /#[0-9a-fA-F]{3,8}\b|rgba?\(/)
})

// ------------------------------------------------------------------ the phone sweep
test('a phone page keeps room under the floating Ask Cuna button, by one shared rule', () => {
  const read = (p) => readFileSync(new URL('../src/' + p, import.meta.url), 'utf8')
  const css = read('styles/shell.css')
  assert.match(css, /\.app-shell \{[^}]*--fab-room: 0px;/)
  assert.match(css, /\.app-shell--fab \{ --fab-room: calc\(var\(--control-h\) \+ var\(--space-5\) \+ var\(--shell-safe-b\)\); \}/)
  assert.match(css, /\.app-shell--fab :is\(\.pp-foot, \.lp-footer, \.ld-page\) \{ padding-bottom: calc\(var\(--page-bar-h, 0px\) \+ var\(--space-2\) \+ var\(--fab-room\)\); \}/)
  // Only where the button is really drawn: a phone, the chat on, the panel closed.
  assert.match(read('components/shell/AppShell.jsx'), /const fabOver = mode\.fab && !desktop && Boolean\(chat\?\.enabled\) && !chat\?\.panelOpen/)
  // No page has a rule of its own for it.
  for (const f of ['styles/pages/public.css', 'styles/pages/listing.css', 'styles/landing.css']) assert.ok(!read(f).includes('fab-room'), f)
})

test('a menu that would leave the window opens from the button\'s other edge', () => {
  const menu = readFileSync(new URL('../src/components/ui/Menu.jsx', import.meta.url), 'utf8')
  assert.match(menu, /if \(align === 'end' && !fitsEnd && fitsStart\) setSide\('start'\)/)
  assert.match(menu, /else if \(align === 'start' && !fitsStart && fitsEnd\) setSide\('end'\)/)
  assert.match(menu, /side === 'start' \? 'menu-start' : 'menu-end'/)
})

test('every page of the app has its own tab title', () => {
  const read = (p) => readFileSync(new URL('../src/' + p, import.meta.url), 'utf8')
  const titles = {
    'pages/Login.jsx': 'Sign in | Cuna', 'pages/Register.jsx': 'Sign up | Cuna', 'pages/RegisterPro.jsx': 'Agent or owner sign-up | Cuna',
    'pages/SwipeHistory.jsx': 'Saved | Cuna', 'pages/Inbox.jsx': 'Inbox | Cuna', 'pages/Profile.jsx': 'Profile | Cuna',
  }
  for (const [file, title] of Object.entries(titles)) assert.ok(read(file).includes(`usePageTitle('${title}')`), file)
  assert.ok(read('pages/AskCuna.jsx').includes("usePageTitle(guide ? '' : 'Ask Cuna | Cuna')"))
  assert.ok(read('pages/BrokeragePage.jsx').includes('const title = page ? page.title : BROKERAGE_PAGE.tabTitle'))
  // The shell resets the title on every new path, so the hook follows the path.
  assert.match(read('components/shell/ShellContext.jsx'), /useEffect\(\(\) => \{ if \(title\) document\.title = title \}, \[title, pathname\]\)/)
})
