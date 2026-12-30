// Messages to agents of homes found on the web: finding the contact.
// A fake model client (the "searcher"), a fake usage store and a fake
// outside store. No network, no database, no cost.  Run: npm run test:outside
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  LISTING_PORTALS, addressBelongsTo, addressProblem, cardToken, checkCardToken, checkProof, emailsIn, isPortalHost, makeProof, namesAgent, nameTokens,
  openAddress, outsideLimits, outsideOn, outsideSubject, renderOutsideLeadEmail, verifyContact,
} from '../api/_outside.js'
import { AGENT_CONTACT, alertFromWebCard, findAgentContact } from '../api/_chat-contact.js'
import { runTool } from '../api/_chat-tools.js'
import { SentenceGate, urlKey } from '../api/_chat-check.js'

const ENV = {
  OUTSIDE_MESSAGING_ENABLED: 'true',
  MESSAGING_ENABLED: 'true', MESSAGING_REPLY_BY_EMAIL: 'true', MESSAGING_INBOUND_DOMAIN: 'leads.hellocuna.com',
  RESEND_WEBHOOK_SECRET: 'whsec_dGVzdA==', RESEND_API_KEY: 're_test',
  AI_ENABLED: 'true', AI_CHAT_ENABLED: 'true', AI_WEB_SEARCH_ENABLED: 'true',
  SUPABASE_SERVICE_ROLE_KEY: 'service-role-test-key', LINK_SIGNING_SECRET: 'test-secret-test-secret-test-secret',
  VERCEL_ENV: 'production', PUBLIC_BASE_URL: 'https://hellocuna.com',
}
const RENTER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const LISTING = 'https://streeteasy.com/building/12-example-street/3a'
const AGENT_PAGE = 'https://www.examplerealty.com/agents/jane-roe'
const EMAIL = 'jane.roe@examplerealty.com'
const NOW = Date.parse('2026-12-13T15:00:00Z')

// What the browser gets for a found contact: no address, only `ref`, the
// address sealed by the server. `shown` is the part a person can read;
// `opened` is the contact as the server reads it back (for the proof).
const shown = ({ ref, ...rest }) => rest
const opened = ({ ref, rule, ...rest }) => ({ ...rest, email: openAddress(ref, ENV) })

// ---------------------------------------------------------------- the switch
test('the feature is on only when replies by email, the webhook, the chat and web search are all set up', () => {
  assert.equal(outsideOn(ENV), true)
  for (const key of ['OUTSIDE_MESSAGING_ENABLED', 'MESSAGING_ENABLED', 'MESSAGING_REPLY_BY_EMAIL', 'MESSAGING_INBOUND_DOMAIN',
    'RESEND_WEBHOOK_SECRET', 'RESEND_API_KEY', 'AI_ENABLED', 'AI_CHAT_ENABLED', 'AI_WEB_SEARCH_ENABLED', 'SUPABASE_SERVICE_ROLE_KEY']) {
    assert.equal(outsideOn({ ...ENV, [key]: '' }), false, key + ' missing must leave it off')
  }
  assert.equal(outsideOn({ ...ENV, OUTSIDE_MESSAGING_ENABLED: 'TRUE' }), false)
  assert.equal(outsideOn({}), false)
})

test('limits: defaults, the stricter pause lines, and settings that cannot be loosened past the owner\'s numbers', () => {
  const d = outsideLimits({})
  assert.deepEqual([d.siteDaily, d.renterDaily, d.agentWeekly, d.bounceRate, d.complaintRate, d.minSends, d.dryRunTo], [50, 5, 3, 0.04, 0.0008, 20, ''])
  const s = outsideLimits({ OUTSIDE_DAILY_CAP: '120', OUTSIDE_RENTER_DAILY: '50', OUTSIDE_PAUSE_BOUNCE_RATE: '0.02', OUTSIDE_PAUSE_COMPLAINT_RATE: '0.001', OUTSIDE_DRY_RUN_TO: 'Test@Example.com' })
  assert.equal(s.siteDaily, 120)
  assert.equal(s.renterDaily, 5)              // never more than 5 a day per renter
  assert.equal(s.bounceRate, 0.02); assert.equal(s.complaintRate, 0.001)
  assert.equal(s.dryRunTo, 'test@example.com')
  assert.equal(outsideLimits({ OUTSIDE_DAILY_CAP: 'lots', OUTSIDE_PAUSE_BOUNCE_RATE: '-1', OUTSIDE_DRY_RUN_TO: 'not an address' }).siteDaily, 50)
  assert.equal(outsideLimits({ OUTSIDE_PAUSE_BOUNCE_RATE: '-1' }).bounceRate, 0.04)
  assert.equal(outsideLimits({ OUTSIDE_DRY_RUN_TO: 'not an address' }).dryRunTo, '')
})

// ---------------------------------------------------------------- portals and addresses
test('the portal block list names every listing portal in the brief, and covers their subdomains', () => {
  for (const d of ['streeteasy.com', 'zillow.com', 'trulia.com', 'realtor.com', 'apartments.com', 'renthop.com', 'zumper.com', 'hotpads.com', 'rent.com', 'padmapper.com']) {
    assert.ok(LISTING_PORTALS.includes(d), d)
    assert.equal(isPortalHost(d), true)
    assert.equal(isPortalHost('www2.' + d), true)
  }
  // A brokerage's own site is not a portal: an agent's own page there is the right source.
  for (const d of ['compass.com', 'corcoran.com', 'elliman.com', 'examplerealty.com', 'notzillow.com', 'current.com']) assert.equal(isPortalHost(d), false, d)
})

test('emailsIn reads only addresses that are written out, never one spelled around', () => {
  assert.deepEqual(emailsIn('Call Jane Roe: Jane.Roe@ExampleRealty.com. Or pat@firm.co, pat@firm.co'), ['jane.roe@examplerealty.com', 'pat@firm.co'])
  assert.deepEqual(emailsIn('jane [at] examplerealty [dot] com, jane at examplerealty.com, jane@examplerealty'), [])
  assert.deepEqual(emailsIn(''), [])
})

test('an address is refused when it is a portal relay, a shared mailbox, Cuna\'s own, or not a US-style domain', () => {
  assert.equal(addressProblem('reply-123@streeteasy.com'), 'portal_domain')
  assert.equal(addressProblem('agent@mail.zillow.com'), 'portal_domain')
  assert.equal(addressProblem('team@hellocuna.com'), 'cuna_address')
  for (const local of ['info', 'contact', 'leasing', 'sales', 'office', 'noreply', 'info2']) assert.equal(addressProblem(local + '@examplerealty.com'), 'role_mailbox', local)
  assert.equal(addressProblem('jane@agence.fr'), 'non_us')
  assert.equal(addressProblem('jane@firm.co.uk'), 'non_us')
  assert.equal(addressProblem('jane@firm.ca'), 'non_us')
  assert.equal(addressProblem('not an address'), 'bad_address')
  for (const ok of ['jane.roe@examplerealty.com', 'jroe@compass.com', 'jane@firm.nyc', 'jane@firm.co', 'jane@firm.us', 'jane@gmail.com']) assert.equal(addressProblem(ok), null, ok)
})

test('a name is a first and a last name standing next to each other, never two words from two people', () => {
  const jane = nameTokens('Jane Roe')
  assert.deepEqual(nameTokens('Ms. Jane  A. Roe, Jr.'), ['jane', 'roe'])
  for (const yes of ['Listed by Jane Roe of Example Realty', 'JANE ROE', 'Jane A. Roe', 'Jane Marie Roe, broker', 'Roe, Jane', 'Agent: jane roe.']) {
    assert.equal(namesAgent(yes, jane), true, yes)
  }
  for (const no of ['Listed by Janet Roebuck', 'Jane Smith and Bob Roe', 'Jane Smith, Bob Roe', 'Jane and Roe', 'Roe Bob Jane', 'Jane\nRoe Realty', 'Jane', '']) {
    assert.equal(namesAgent(no, jane), false, no)
  }
  assert.equal(namesAgent('Jane', nameTokens('Jane')), false)
})

test('an address belongs to the agent only when the passage it stands in says so', () => {
  const jane = nameTokens('Jane Roe')
  const yes = [
    ['Jane Roe, Licensed Salesperson. Email: jane.roe@firm.com', 'jane.roe@firm.com'],
    ['Jane Roe | Firm \n jroe@firm.com 212-555-0100', 'jroe@firm.com'],
    ['Jane Roe | Firm \n Contact: jane@firm.com', 'jane@firm.com'],
    ['Contact Jane Roe at jr@firm.com', 'jr@firm.com'],                    // initials, right next to the name
    ['Jane A. Roe (roe.j@firm.com)', 'roe.j@firm.com'],
    ['Our team: Bob Smith bob.smith@firm.com, Jane Roe jane.roe@firm.com', 'jane.roe@firm.com'],
    ['Jane Roe, sellwithjane@gmail.com', 'sellwithjane@gmail.com'],
  ]
  for (const [passage, email] of yes) assert.equal(addressBelongsTo(passage, email, jane), true, passage)
  const no = [
    // The two cases from the review: one name made of two people, and a colleague's address on a team page.
    ['Jane Smith and Bob Roe: bob.roe@firm.com', 'bob.roe@firm.com'],
    ['Our team: Jane Roe, Senior Agent. Bob Smith, bob.smith@firm.com', 'bob.smith@firm.com'],
    ['Jane Roe and Bob Smith. bsmith@firm.com', 'bsmith@firm.com'],
    ['Jane Roe. Bob Monroe: monroe@firm.com', 'monroe@firm.com'],          // "roe" inside someone else's name
    ['Jane Roe. Office manager: bs@firm.com', 'bs@firm.com'],             // initials that are not hers
    ['Jane Roe. Reach the desk at thebestbrokers@firm.com', 'thebestbrokers@firm.com'],
    ['Jane Roe jane.roe@firm.com, then Rita Jones rj@firm.com', 'rj@firm.com'],   // another address stands between
    ['Jane Roe ' + 'x '.repeat(150) + ' jr@firm.com', 'jr@firm.com'],     // too far from the name
    ['Questions? jane.roe@firm.com', 'jane.roe@firm.com'],                 // the passage does not name her
    ['Jane Roe works here.', 'jane.roe@firm.com'],                         // the address is not in the passage
  ]
  for (const [passage, email] of no) assert.equal(addressBelongsTo(passage, email, jane), false, passage)
})

test('rejected: the wrong person on a page that names several people (review cases)', () => {
  const roster = 'https://www.examplerealty.com/team'
  const pages = results([LISTING, '12 Example Street #3A | StreetEasy'], [roster, 'Our Team | Example Realty'])
  const run = (cited_text, email) => verifyContact({
    claim: { ...CLAIM, email }, citations: [LISTING_CITE, { url: roster, title: 'Our Team | Example Realty', cited_text }], results: pages, cardUrl: LISTING,
  })
  // First and last name taken from two different people.
  assert.deepEqual(run('Jane Smith and Bob Roe: bob.roe@firm.com', 'bob.roe@firm.com'), { ok: false, why: 'page_does_not_name_agent' })
  // A roster that names Jane Roe and also lists a colleague's address.
  assert.deepEqual(run('Jane Roe, Senior Agent. Bob Smith, Agent, bob.smith@firm.com', 'bob.smith@firm.com'), { ok: false, why: 'page_does_not_name_agent' })
  // Her name in one cited passage of the page, a colleague's address in another.
  const split = verifyContact({
    claim: { ...CLAIM, email: 'bob.smith@firm.com' }, results: pages, cardUrl: LISTING,
    citations: [LISTING_CITE, { url: roster, title: 'Our Team | Example Realty', cited_text: 'Jane Roe, Senior Agent' }, { url: roster, title: 'Our Team | Example Realty', cited_text: 'Agent, bob.smith@firm.com' }],
  })
  assert.deepEqual(split, { ok: false, why: 'page_does_not_name_agent' })
  // The same roster, her own address: accepted.
  assert.equal(run('Bob Smith bob.smith@examplerealty.com. Jane Roe, Senior Agent, jane.roe@examplerealty.com', 'jane.roe@examplerealty.com').ok, true)
})

test('rejected: a colleague\'s address that only shares a letter with the agent\'s name', () => {
  const roster = 'https://www.examplerealty.com/team'
  const pages = results([LISTING, '12 Example Street #3A | StreetEasy'], [roster, 'Our Team | Example Realty'])
  const run = (cited_text, email) => verifyContact({
    claim: { ...CLAIM, email }, citations: [LISTING_CITE, { url: roster, title: 'Our Team | Example Realty', cited_text }], results: pages, cardUrl: LISTING,
  })
  const NO = { ok: false, why: 'page_does_not_name_agent' }
  assert.deepEqual(run('Jane Roe, Licensed Real Estate Salesperson, 917-555-0100. John Rivers, Licensed Associate Real Estate Broker, jrivers@examplerealty.com', 'jrivers@examplerealty.com'), NO)
  assert.deepEqual(run('Jane Roe, Salesperson. John Rivers, jrivers.homes@gmail.com', 'jrivers.homes@gmail.com'), NO)
  assert.deepEqual(run('Jane Roe, Salesperson. Robert Smith, rsmith@examplerealty.com', 'rsmith@examplerealty.com'), NO)
  assert.deepEqual(run('Jane Roe, Salesperson. Jo Mann, jm@examplerealty.com', 'jm@examplerealty.com'), NO)
  assert.deepEqual(run('Jane Roe, Salesperson. Amy Lee, alee@examplerealty.com', 'alee@examplerealty.com'), NO)
  // found by the review: the same initials, a glued-on word, accents, the agent's name inside another's
  for (const [them, addr] of [['Jay Ruiz', 'jr@examplerealty.com'], ['John Rosenberg', 'jrosen@examplerealty.com'], ['Rachel Jones', 'rj@examplerealty.com'], ['John Rivers', 'jriversnyc@examplerealty.com'],
    ['José Ruíz', 'jruiz@examplerealty.com'], ['Michael Roe', 'mroe@examplerealty.com'], ['Sam Monroe', 'monroeteam@examplerealty.com'], ['Janet Smith', 'janetsmith@examplerealty.com']])
    assert.deepEqual(run(`Jane Roe, Salesperson, 917-555-0100. ${them}, Broker, ${addr}`, addr), NO, addr)
  // her own, in the usual shapes and the looser ones, still passes
  for (const mine of ['jroe@examplerealty.com', 'jane.roe@examplerealty.com', 'janer@examplerealty.com', 'jroenyc@examplerealty.com', 'jane@examplerealty.com', 'jr@examplerealty.com', 'jmr@examplerealty.com', 'janeroehomes@examplerealty.com'])
    assert.equal(run(`John Rivers, jrivers@examplerealty.com. Jane Roe, Licensed Real Estate Salesperson, ${mine}`, mine).ok, true, mine)
})

test('names that the tighter rule must not lose: an apostrophe, a hyphen, a short surname, two-letter names', () => {
  const page = 'https://www.examplerealty.com/team'
  const own = (name, mine) => verifyContact({
    claim: { name, brokerage: 'Example Realty', email: mine }, cardUrl: LISTING,
    citations: [{ ...LISTING_CITE, cited_text: `Listed by ${name}, Example Realty.` }, { url: page, title: 'Our Team | Example Realty', cited_text: `View all listings and call now. ${name}, Licensed Real Estate Salesperson, ${mine}` }],
    results: results([LISTING, '12 Example Street #3A | StreetEasy'], [page, 'Our Team | Example Realty']),
  }).ok
  for (const [name, mine] of [["Sean O'Brien", 'obrien@examplerealty.com'], ["Sean O'Brien", 'sean.obrien@examplerealty.com'], ["Maria D'Angelo", 'mdangelo@examplerealty.com'], ['Ana Lopez-Garcia', 'alopezgarcia@examplerealty.com'],
    ['Amy Hall', 'ahall@examplerealty.com'], ['Jon Snow', 'jsnow@examplerealty.com'], ['Andy Kim', 'andyk@examplerealty.com'], ['Li Wu', 'liwu@examplerealty.com'], ['Li Wu', 'li.wu@examplerealty.com'], ['Ed Ng', 'edng@examplerealty.com'],
    ['Christopher Diaz', 'chris@examplerealty.com'], ['José Ruíz', 'jruiz@examplerealty.com']])
    assert.equal(own(name, mine), true, name + ' ' + mine)
})

// ---------------------------------------------------------------- the verbatim rule
const results = (...pages) => new Map(pages.map(([url, title]) => [urlKey(url), { url, title }]))
const BOTH = results([LISTING, '12 Example Street #3A | StreetEasy'], [AGENT_PAGE, 'Jane Roe | Example Realty'])
const LISTING_CITE = { url: LISTING, title: '12 Example Street #3A | StreetEasy', cited_text: 'Listed by Jane Roe, Example Realty. 2 beds.' }
const AGENT_CITE = { url: AGENT_PAGE, title: 'Jane Roe | Example Realty', cited_text: 'Jane Roe, Licensed Real Estate Salesperson. Email: Jane.Roe@ExampleRealty.com Phone 212-555-0100' }
const CLAIM = { name: 'Jane Roe', brokerage: 'Example Realty', email: EMAIL }
const check = (over = {}) => verifyContact({ claim: CLAIM, citations: [LISTING_CITE, AGENT_CITE], results: BOTH, cardUrl: LISTING, ...over })

test('accepted: the address stands in a cited passage of a returned page that names the agent, who is named on the listing', () => {
  const r = check()
  assert.equal(r.ok, true)
  assert.deepEqual(r.contact, { name: 'Jane Roe', brokerage: 'Example Realty', email: EMAIL, source_url: AGENT_PAGE, source_site: 'examplerealty.com', rule: 'personal' })
})

test('rejected: an address only the model wrote (in no cited passage) is never used', () => {
  assert.deepEqual(check({ citations: [LISTING_CITE, { ...AGENT_CITE, cited_text: 'Jane Roe, Licensed Real Estate Salesperson at Example Realty.' }] }), { ok: false, why: 'not_verbatim' })
})

test('rejected: an address guessed from a pattern, even when a colleague\'s real address is on the page', () => {
  const page = { ...AGENT_CITE, cited_text: 'Jane Roe and Bob Poe. bob.poe@examplerealty.com' }
  assert.deepEqual(check({ citations: [LISTING_CITE, page] }), { ok: false, why: 'not_verbatim' })
  // ... and the colleague's address is refused for Jane too when the page does not name her.
  const other = { ...AGENT_CITE, title: 'Bob Poe | Example Realty', cited_text: 'Bob Poe. bob.poe@examplerealty.com' }
  const r = verifyContact({ claim: { ...CLAIM, email: 'bob.poe@examplerealty.com' }, citations: [LISTING_CITE, other], results: results([LISTING, 'x'], [AGENT_PAGE, 'Bob Poe | Example Realty']), cardUrl: LISTING })
  assert.deepEqual(r, { ok: false, why: 'page_does_not_name_agent' })
})

test('rejected: a cited page that this lookup\'s searches did not return', () => {
  assert.deepEqual(check({ results: results([LISTING, 'x']) }), { ok: false, why: 'not_verbatim' })
  assert.deepEqual(check({ results: new Map() }), { ok: false, why: 'no_citations' })
})

test('rejected: an address read on a listing portal, whichever portal', () => {
  for (const portal of ['streeteasy.com', 'zillow.com', 'www.trulia.com', 'renthop.com', 'apartments.com']) {
    const url = `https://${portal}/agent/jane-roe`
    const cite = { url, title: 'Jane Roe', cited_text: 'Jane Roe jane.roe@examplerealty.com' }
    const r = verifyContact({ claim: CLAIM, citations: [LISTING_CITE, cite], results: results([LISTING, 'x'], [url, 'Jane Roe']), cardUrl: LISTING })
    assert.deepEqual(r, { ok: false, why: 'portal_page' }, portal)
  }
})

test('rejected: a portal relay address, a shared mailbox, a non-US domain', () => {
  const withEmail = (email) => verifyContact({
    claim: { ...CLAIM, email }, citations: [LISTING_CITE, { ...AGENT_CITE, cited_text: 'Jane Roe ' + email }], results: BOTH, cardUrl: LISTING,
  })
  assert.deepEqual(withEmail('jane-roe-4411@reply.streeteasy.com'), { ok: false, why: 'portal_domain' })
  // A shared mailbox that is not an inquiries inbox is refused wherever it stands.
  for (const local of ['noreply', 'press', 'careers', 'legal', 'billing', 'support', 'admin', 'marketing', 'info2', 'webmaster']) {
    assert.deepEqual(withEmail(local + '@examplerealty.com'), { ok: false, why: 'role_mailbox' }, local)
  }
  assert.deepEqual(withEmail('jane@examplerealty.co.uk'), { ok: false, why: 'non_us' })
})

test('rejected: the page with the address does not name the agent', () => {
  const footer = { url: AGENT_PAGE, title: 'Example Realty | New York', cited_text: 'Questions? jane.roe@examplerealty.com' }
  assert.deepEqual(check({ citations: [LISTING_CITE, footer], results: results([LISTING, 'x'], [AGENT_PAGE, 'Example Realty | New York']) }), { ok: false, why: 'page_does_not_name_agent' })
})

test('rejected: an agent the listing itself does not name (a namesake at another firm)', () => {
  const r = check({ citations: [{ ...LISTING_CITE, cited_text: 'Listed by Pat Poster, Other Realty.' }, AGENT_CITE] })
  assert.deepEqual(r, { ok: false, why: 'not_tied_to_listing' })
})

test('accepted on the listing\'s own site: a brokerage page that lists the home and gives its agent\'s address', () => {
  const card = 'https://www.compass.com/listing/12-example-street-3a/123'
  const page = 'https://www.compass.com/agents/jane-roe/'
  const r = verifyContact({
    claim: { name: 'Jane Roe', brokerage: 'Compass', email: 'jane.roe@compass.com' },
    citations: [{ url: card, title: '12 Example Street', cited_text: 'Listed by Jane Roe, Compass.' }, { url: page, title: 'Jane Roe | Compass', cited_text: 'Jane Roe jane.roe@compass.com' }],
    results: results([card, '12 Example Street'], [page, 'Jane Roe | Compass']), cardUrl: card,
  })
  assert.equal(r.ok, true)
  // Without the listing's own words naming the firm, the same site proves
  // nothing: it may be showing another firm's listing, and this Jane Roe a namesake.
  assert.deepEqual(verifyContact({
    claim: { name: 'Jane Roe', brokerage: 'Compass', email: 'jane.roe@compass.com' },
    citations: [{ url: page, title: 'Jane Roe | Compass', cited_text: 'Jane Roe jane.roe@compass.com' }],
    results: results([card, '12 Example Street'], [page, 'Jane Roe | Compass']), cardUrl: card,
  }), { ok: false, why: 'personal_not_their_site' })
  assert.equal(r.contact.source_site, 'Compass')
  assert.equal(r.contact.brokerage, 'Compass')
})

test('rejected: no name, one name only, no address, NONE, or a name that fails the fair-housing scan', () => {
  assert.equal(check({ claim: { ...CLAIM, name: '' } }).why, 'no_name')
  assert.equal(check({ claim: { ...CLAIM, name: 'Jane' } }).why, 'no_name')
  assert.equal(check({ claim: { ...CLAIM, email: '' } }).why, 'no_email')
  assert.equal(check({ claim: { ...CLAIM, email: 'NONE' } }).why, 'no_email')
  assert.equal(check({ claim: { ...CLAIM, brokerage: 'Family-Friendly Safe Area Realty' } }).why, 'bad_name')
})

test('the address used is the page\'s, lowercased; a brokerage the listing does not name opens no page', () => {
  const r = check({ claim: { ...CLAIM, email: 'JANE.ROE@examplerealty.com' } })
  assert.equal(r.ok, true)
  assert.equal(r.contact.brokerage, 'Example Realty')
  assert.equal(r.contact.email, EMAIL)
  assert.deepEqual(check({ claim: { ...CLAIM, brokerage: 'Grand Imaginary Partners' } }), { ok: false, why: 'personal_not_their_site' })
})

// ---------------------------------------------------------------- card token and proof
test('a card with no price is signed and checked like any other, and a price cannot be added to it afterwards', () => {
  const card = { url: 'https://www.corcoran.com/listing/for-rent/88-greenwich-street-1201-manhattan-ny-10006/22891234/regionId/1', source: 'Corcoran', price: '', beds: '', area: '', kind: 'rent', address: '88 Greenwich Street #1201', price_on_site: true }
  const msg = cardToken(card, ENV, NOW)
  assert.match(msg, /^[0-9a-z]+\.[0-9a-f]{24}$/)
  assert.equal(checkCardToken({ ...card, msg }, ENV, NOW), true)
  // as the browser sends it back: a missing price is an empty one
  const { price, price_on_site, ...bare } = card
  assert.equal(checkCardToken({ ...bare, msg }, ENV, NOW), true)
  assert.equal(checkCardToken({ ...bare, price: null, msg }, ENV, NOW), true)
  assert.equal(cardToken(bare, ENV, NOW), msg)
  // a price typed into the request breaks it, and so does another home's link
  assert.equal(checkCardToken({ ...card, price: '$3,000/mo', msg }, ENV, NOW), false)
  assert.equal(checkCardToken({ ...card, beds: '2 bed', msg }, ENV, NOW), false)
  assert.equal(checkCardToken({ ...card, url: LISTING, msg }, ENV, NOW), false)
  // not the token of the same card with a price
  assert.notEqual(cardToken({ ...card, price: '$3,000/mo' }, ENV, NOW), msg)
  // the email to the agent never carried a price: its subject and body read the same
  assert.equal(outsideSubject({ url: card.url, site: 'Corcoran', beds: '', area: '' }), 'New lead: your listing')
  assert.equal(outsideSubject({ url: card.url, site: 'Corcoran', beds: '2 bed', area: 'Financial District' }, 'Riley Renter'), 'New lead: 2 bed in Financial District from Riley')
  const lead = renderOutsideLeadEmail({ renterName: 'Riley Renter', messages: [{ body: 'Hi, is it still available?', created_at: new Date(NOW).toISOString() }], listing: { url: card.url, site: 'Corcoran', beds: '', area: '' }, stopUrl: 'https://hellocuna.com/stop' })
  assert.match(lead.text, /The listing on Corcoran: https:\/\/www\.corcoran\.com\/listing\/for-rent\/88-greenwich-street-1201/)
  assert.doesNotMatch(lead.subject + lead.text + lead.html, /\$|undefined|null|See the price/)
})

test('a card token covers the card\'s link and its labels, and runs out after 7 days', () => {
  const card = { url: LISTING, source: 'StreetEasy', price: '$3,900/mo', beds: '2 bed', area: 'Astoria', kind: 'rent' }
  const msg = cardToken(card, ENV, NOW)
  assert.match(msg, /^[0-9a-z]+\.[0-9a-f]{24}$/)
  assert.equal(checkCardToken({ ...card, msg }, ENV, NOW), true)
  assert.equal(checkCardToken({ ...card, url: LISTING + '?x=1', msg }, ENV, NOW), false)
  assert.equal(checkCardToken({ ...card, url: 'https://evil.example/', msg }, ENV, NOW), false)
  for (const [k, v] of [['beds', 'ACTION REQUIRED'], ['area', 'your account is suspended, reply now'], ['price', '$1/mo'], ['kind', 'sale']]) {
    assert.equal(checkCardToken({ ...card, [k]: v, msg }, ENV, NOW), false, k)
  }
  assert.equal(checkCardToken({ ...card, source: 'Anything', msg }, ENV, NOW), true)   // the site name is worked out from the link
  assert.equal(checkCardToken(card, ENV, NOW), false)
  assert.equal(checkCardToken({ ...card, msg: 'f'.repeat(24) }, ENV, NOW), false)       // the old shape of token
  assert.equal(checkCardToken({ ...card, msg }, { ...ENV, LINK_SIGNING_SECRET: 'another-secret-another-secret-xx' }, NOW), false)
  const DAY = 86400000
  assert.equal(checkCardToken({ ...card, msg }, ENV, NOW + 7 * DAY), true)
  assert.equal(checkCardToken({ ...card, msg }, ENV, NOW + 8 * DAY), false)
  // The day in the token cannot be pushed out: it is signed too.
  const later = (Math.floor(NOW / DAY) + 6).toString(36) + '.' + msg.split('.')[1]
  assert.equal(checkCardToken({ ...card, msg: later }, ENV, NOW), false)
})

test('a proof covers the person, the address, its page, the name and the card, and runs out after 30 minutes', () => {
  const contact = { name: 'Jane Roe', brokerage: 'Example Realty', email: EMAIL, source_url: AGENT_PAGE, source_site: 'examplerealty.com' }
  const now = Date.parse('2026-12-13T15:00:00Z')
  const { proof, expiresAt } = makeProof({ userId: RENTER, contact, cardUrl: LISTING }, ENV, now)
  const ok = (over = {}, at = now + 60000) => checkProof({ userId: RENTER, contact, cardUrl: LISTING, expiresAt, proof, ...over }, ENV, at)
  assert.equal(ok(), true)
  assert.equal(ok({ contact: { ...contact, email: 'someone.else@examplerealty.com' } }), false)
  assert.equal(ok({ contact: { ...contact, name: 'John Roe' } }), false)
  assert.equal(ok({ contact: { ...contact, source_url: 'https://elsewhere.example/' } }), false)
  assert.equal(ok({ userId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' }), false)
  assert.equal(ok({ cardUrl: 'https://streeteasy.com/building/another/1' }), false)
  assert.equal(ok({}, now + 31 * 60000), false)                    // run out
  assert.equal(ok({ expiresAt: expiresAt + 3600000 }), false)      // a later time was not signed
  assert.equal(ok({ proof: '' }), false)
})

// ---------------------------------------------------------------- the lookup
const usage = (searches) => ({ input_tokens: 3000, output_tokens: 120, server_tool_use: { web_search_requests: searches } })
const WHO = {
  model: 'claude-haiku-5-5', stop_reason: 'end_turn', usage: usage(1),
  content: [
    { type: 'server_tool_use', id: 's1', name: 'web_search', input: { query: '12 Example Street 3A' } },
    { type: 'web_search_tool_result', tool_use_id: 's1', content: [{ type: 'web_search_result', url: LISTING, title: '12 Example Street #3A | StreetEasy' }] },
    { type: 'text', text: 'The listing agent is Jane Roe of Example Realty.', citations: [{ type: 'web_search_result_location', ...LISTING_CITE }] },
    { type: 'text', text: '\nNAME: Jane Roe\nBROKERAGE: Example Realty' },
  ],
}
const FOUND = {
  model: 'claude-haiku-5-5', stop_reason: 'end_turn', usage: usage(2),
  content: [
    { type: 'web_search_tool_result', tool_use_id: 's2', content: [{ type: 'web_search_result', url: AGENT_PAGE, title: 'Jane Roe | Example Realty' }] },
    { type: 'text', text: 'Jane Roe can be reached at jane.roe@examplerealty.com.', citations: [{ type: 'web_search_result_location', ...AGENT_CITE }] },
    { type: 'text', text: '\nEMAIL: jane.roe@examplerealty.com' },
  ],
}
const NO_EMAIL = { ...FOUND, content: [FOUND.content[0], { type: 'text', text: 'Her page shows a phone number only.\nEMAIL: NONE' }] }
const GUESSED = { ...FOUND, content: [FOUND.content[0], { type: 'text', text: 'Her address is probably jane.roe@examplerealty.com.\nEMAIL: jane.roe@examplerealty.com' }] }

function setup({ queue = [WHO, FOUND], pre = { ok: true, reason: null, agent: null }, slot = { ok: true, id: 'slot-1' }, blocked = false, env = ENV, actor, role = 'renter' } = {}) {
  const client = { calls: [], messages: { create: async (params) => { client.calls.push(params); const next = queue.shift(); if (next instanceof Error) throw next; return next } } }
  const store = { slots: [], finished: [], async takeSlot(a) { store.slots.push(a); return slot }, async finish(id, fields) { store.finished.push({ id, ...fields }) } }
  const outside = { prechecks: [], async precheck(...a) { outside.prechecks.push(a); return pre }, async blocked() { return blocked } }
  const ctx = {
    env, client, store, outside, role, requestId: 'req-1', now: () => NOW,
    actor: actor === undefined ? { kind: 'user', key: 'u:abc', userId: RENTER } : actor,
    city: { hoods: [{ id: 'h-astoria', name: 'Astoria', lines: ['N', 'W'] }] },
  }
  const made = { url: LISTING, source: 'StreetEasy', price: '$3,900/mo', beds: '2 bed, 1 bath', area: 'Astoria', kind: 'rent' }
  const card = { ...made, msg: cardToken(made, env, NOW) }
  return { ctx, client, store, outside, card }
}

test('lookup: found. Two calls, the contact search leaves every portal out, and the answer carries a proof', async () => {
  const s = setup()
  const r = await findAgentContact(s.ctx, s.card)
  assert.equal(r.ok, true)
  // The browser gets the name, the brokerage, the page and the rule. Never the address.
  assert.deepEqual(shown(r.contact), { name: 'Jane Roe', brokerage: 'Example Realty', source_url: AGENT_PAGE, source_site: 'examplerealty.com', rule: 'personal' })
  assert.ok(!JSON.stringify(r).includes('@'), 'no address anywhere in the answer')
  assert.equal(openAddress(r.contact.ref, ENV), EMAIL)
  assert.equal(checkProof({ userId: RENTER, contact: opened(r.contact), cardUrl: LISTING, expiresAt: r.expires_at, proof: r.proof }, ENV, s.ctx.now()), true)
  assert.equal(s.client.calls.length, 2)
  // Search results only: the one tool is web search, there is no page-fetch tool.
  for (const call of s.client.calls) assert.deepEqual(call.tools.map(t => t.name), ['web_search'])
  assert.equal(s.client.calls[0].tools[0].blocked_domains, undefined)        // finding who lists it may see the listing
  assert.deepEqual(s.client.calls[1].tools[0].blocked_domains, LISTING_PORTALS) // contact details: never from a portal
  for (const d of ['streeteasy.com', 'zillow.com']) assert.ok(s.client.calls[1].tools[0].blocked_domains.includes(d))
  assert.ok(!JSON.stringify(s.client.calls[1].messages).includes('streeteasy'))
  assert.equal(s.client.calls[0].model, 'claude-haiku-5-5')
})

test('lookup: the usage row is feature agent_contact with counts and cost only, never content', async () => {
  const s = setup()
  await findAgentContact(s.ctx, s.card)
  assert.equal(s.store.slots.length, 1)
  assert.equal(s.store.slots[0].feature, 'agent_contact')
  assert.equal(AGENT_CONTACT.feature, 'agent_contact')
  const row = s.store.finished[0]
  assert.deepEqual(Object.keys(row).sort(), ['cache_read_tokens', 'cache_write_tokens', 'cost_usd', 'duration_ms', 'error_code', 'id', 'input_tokens', 'model', 'output_tokens', 'search_cost_usd', 'status', 'web_search', 'web_searches'])
  assert.equal(row.status, 'ok'); assert.equal(row.web_searches, 3); assert.equal(row.search_cost_usd, 0.03); assert.equal(row.input_tokens, 6000)
  assert.ok(row.cost_usd > 0.03)
  const text = JSON.stringify(s.store.finished) + JSON.stringify(s.store.slots)
  for (const secret of ['Jane', 'examplerealty', 'streeteasy', 'Astoria', '3,900']) assert.ok(!text.includes(secret), secret)
})

test('lookup: no agent named on the listing means one search and no contact search', async () => {
  const s = setup({ queue: [{ ...WHO, content: [WHO.content[1], { type: 'text', text: 'NONE' }] }] })
  const r = await findAgentContact(s.ctx, s.card)
  assert.equal(r.ok, false); assert.equal(r.reason, 'not_found')
  assert.equal(r.message, 'Cuna could not find a public email address for this agent.')
  assert.equal(s.client.calls.length, 1)
  assert.equal(s.store.finished[0].error_code, 'no_name')
})

test('lookup: no address on the page, or one the model only guessed, is "not found" with an alert offer', async () => {
  for (const [answer, why] of [[NO_EMAIL, 'no_email'], [GUESSED, 'not_verbatim']]) {
    const s = setup({ queue: [WHO, answer] })
    const r = await findAgentContact(s.ctx, s.card)
    assert.equal(r.ok, false); assert.equal(r.reason, 'not_found')
    assert.equal(r.contact, undefined); assert.equal(r.proof, undefined)
    assert.equal(s.store.finished[0].error_code, why)
    // The alert: rent, 2 beds, the price plus a tenth rounded up to $100, the neighborhood Cuna knows.
    assert.deepEqual(r.alert, { filters: { listing_type: 'rent', price_max: '4300', beds_min: '2' }, neighborhoods: [{ id: 'h-astoria', name: 'Astoria' }] })
    assert.ok(!JSON.stringify(r).includes('examplerealty'))
  }
})

test('lookup: an address on the do-not-contact list is said at once, and is not handed to the browser', async () => {
  const s = setup({ blocked: true })
  const r = await findAgentContact(s.ctx, s.card)
  assert.equal(r.ok, false); assert.equal(r.reason, 'do_not_contact')
  assert.equal(r.message, 'This agent has asked not to be contacted through Cuna.')
  assert.ok(!JSON.stringify(r).includes(EMAIL))
})

test('lookup: a missing or forged card token is refused with no database call and no model call', async () => {
  for (const change of [{ msg: '' }, { msg: 'f'.repeat(24) }, { url: 'https://streeteasy.com/building/other/9z' }]) {
    const s = setup()
    const r = await findAgentContact(s.ctx, { ...s.card, ...change })
    assert.equal(r.reason, 'card')
    assert.equal(s.client.calls.length, 0); assert.equal(s.outside.prechecks.length, 0); assert.equal(s.store.slots.length, 0)
  }
})

test('lookup: signed out, a poster, or the feature off never reaches the model', async () => {
  const cases = [
    [{ actor: { kind: 'ip', key: 'ip:x', userId: null } }, 'sign_in'],
    [{ actor: null }, 'sign_in'],
    [{ role: 'poster' }, 'role'],
    [{ env: { ...ENV, OUTSIDE_MESSAGING_ENABLED: 'false' } }, 'off'],
    [{ env: { ...ENV, MESSAGING_REPLY_BY_EMAIL: 'false' } }, 'off'],
  ]
  for (const [over, reason] of cases) {
    const s = setup(over)
    const r = await findAgentContact(s.ctx, s.card)
    assert.equal(r.ok, false); assert.equal(r.reason, reason)
    assert.equal(s.client.calls.length, 0); assert.equal(s.store.slots.length, 0)
  }
})

test('lookup: every "no" from the database comes before any search is paid for', async () => {
  for (const reason of ['paused', 'confirm_email', 'role', 'renter_cap', 'cap', 'already']) {
    const s = setup({ pre: { ok: false, reason, ...(reason === 'already' ? { conversation_id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' } : {}) } })
    const r = await findAgentContact(s.ctx, s.card)
    assert.equal(r.ok, false); assert.equal(r.reason, reason)
    assert.ok(r.message.length > 10)
    assert.equal(s.client.calls.length, 0); assert.equal(s.store.slots.length, 0)
    if (reason === 'already') assert.equal(r.conversation_id, 'cccccccc-cccc-4ccc-8ccc-cccccccccccc')
  }
  // The server passes the limits in: 5 a day per renter, 50 a day for the site.
  const s = setup()
  await findAgentContact(s.ctx, s.card)
  assert.equal(s.outside.prechecks[0][0], RENTER)
  assert.equal(s.outside.prechecks[0][1], urlKey(LISTING))
  assert.equal(s.outside.prechecks[0][2].renterDaily, 5); assert.equal(s.outside.prechecks[0][2].siteDaily, 50)
})

test('lookup: a confirmed address is reused with no search and no usage', async () => {
  const agent = { id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', name: 'Jane Roe', brokerage: 'Example Realty', email: EMAIL, source_url: AGENT_PAGE, source_site: 'examplerealty.com' }
  const s = setup({ pre: { ok: true, reason: null, agent } })
  const r = await findAgentContact(s.ctx, s.card)
  assert.equal(r.ok, true); assert.equal(r.reused, true)
  assert.equal(r.contact.email, undefined, 'a reused address is not handed to the browser either')
  assert.ok(!JSON.stringify(r).includes('@'))
  assert.equal(openAddress(r.contact.ref, ENV), EMAIL)
  assert.equal(s.client.calls.length, 0); assert.equal(s.store.slots.length, 0)
  assert.equal(checkProof({ userId: RENTER, contact: opened(r.contact), cardUrl: LISTING, expiresAt: r.expires_at, proof: r.proof }, ENV, s.ctx.now()), true)
})

test('lookup: the daily AI allowance applies; when it is used up nothing is searched', async () => {
  for (const reason of ['user', 'global']) {
    const s = setup({ slot: { ok: false, reason } })
    const r = await findAgentContact(s.ctx, s.card)
    assert.equal(r.ok, false); assert.equal(r.reason, 'limit'); assert.equal(r.limit, reason)
    assert.ok(!/\$/.test(r.message))
    assert.equal(s.client.calls.length, 0)
  }
})

test('lookup: a provider failure is logged as an error without content, and nothing is returned', async () => {
  const s = setup({ queue: [Object.assign(new Error('boom jane.roe@examplerealty.com'), { status: 529 })] })
  const r = await findAgentContact(s.ctx, s.card)
  assert.equal(r.ok, false); assert.equal(r.reason, 'error')
  assert.equal(s.store.finished[0].status, 'error'); assert.equal(s.store.finished[0].error_code, 'api_529')
  assert.ok(!JSON.stringify(s.store.finished).includes('jane'))
})

test('the alert offer is built from the card\'s own few words, or is absent', async () => {
  const ctx = { env: ENV, city: { hoods: [{ id: 'h1', name: 'Park Slope', lines: [] }] } }
  assert.deepEqual(await alertFromWebCard({ kind: 'sale', beds: 'Studio', price: '$499,000', area: 'Park Slope' }, ctx),
    { filters: { listing_type: 'sale', price_max: '548900', beds_min: '0' }, neighborhoods: [{ id: 'h1', name: 'Park Slope' }] })
  assert.equal(await alertFromWebCard({ kind: 'rent', beds: '', price: '', area: 'Somewhere Cuna does not know' }, ctx), null)
})

// ---------------------------------------------------------------- the chat side
test('web link cards carry the token only when the feature is on and the person is not a poster', async () => {
  const webResults = new Map([[urlKey(LISTING), { url: LISTING, title: '12 Example Street #3A, Astoria | StreetEasy', age: '', passages: ['2 bed rental, $3,900 per month'] }]])
  const input = { listings: [{ url: LISTING, price: '$3,900/mo', beds: '2 bed', area: 'Astoria', kind: 'rent' }] }
  const on = await runTool({ env: ENV, role: 'renter', webSearch: true, webResults }, 'show_web_listings', input)
  assert.equal(checkCardToken(on.cards[0].items[0], ENV), true)
  assert.equal(checkCardToken({ ...on.cards[0].items[0], area: 'Somewhere else' }, ENV), false)
  // The one button the web card has now; the old "Message agent" button is gone.
  assert.match(on.text, /"Ask if it's still available" button/)
  assert.doesNotMatch(on.text, /Message agent/)
  assert.match(on.text, /never state an agent's email address/)
  const off = await runTool({ env: { ...ENV, OUTSIDE_MESSAGING_ENABLED: 'false' }, role: 'renter', webSearch: true, webResults }, 'show_web_listings', input)
  assert.equal('msg' in off.cards[0].items[0], false)
  assert.doesNotMatch(off.text, /Message agent|still available" button/)
  assert.deepEqual(Object.keys(off.cards[0].items[0]).sort(), ['address', 'area', 'available', 'beds', 'date_line', 'date_shown', 'kind', 'listed', 'page_date', 'portal', 'price', 'source', 'url'])
  const poster = await runTool({ env: ENV, role: 'poster', webSearch: true, webResults }, 'show_web_listings', input)
  assert.equal('msg' in poster.cards[0].items[0], false)
})

test('with the feature on, a sentence of the chat answer that holds an email address is left out', () => {
  const run = (noEmails) => {
    let outText = ''
    const gate = new SentenceGate({ emit: (d) => { outText += d }, known: new Set(), ...(noEmails === undefined ? {} : { noEmails }) })
    gate.push('You can write to jane.roe@examplerealty.com today. The card has a Message agent button. For help, write to team@hellocuna.com. ')
    gate.endBlock()
    return outText
  }
  const on = run(true)
  assert.ok(!on.includes('examplerealty'))
  assert.ok(on.includes('Message agent button'))
  assert.ok(on.includes('team@hellocuna.com'))        // Cuna's own address stays
  assert.ok(run(false).includes('jane.roe@examplerealty.com'))
  // Flag off (the default in tests): exactly as before.
  assert.ok(run(undefined).includes('jane.roe@examplerealty.com'))
})
