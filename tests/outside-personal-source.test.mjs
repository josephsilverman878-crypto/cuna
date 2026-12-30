// Messages to agents of homes found on the web: WHOSE page an agent's own
// address may be read on (owner's rule, tightened 2026-12-29). The page must
// be on the site of the brokerage the server read in the listing's own
// passage, or on the agent's own site. A directory, a data site, a social
// network, a news story, another firm or a namesake's employer never counts.
// Most of this file is what must be refused: a wrong "found" emails a stranger.
// No network, no database, no cost.  Run: npm run test:outside
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hostOf, personalPageProblem, personalSource, verifyContact, nameTokens } from '../api/_outside.js'
import { urlKey } from '../api/_chat-check.js'

const LISTING = 'https://streeteasy.com/building/12-example-street/3a'
const LISTING_CITE = { url: LISTING, title: '12 Example Street #3A | StreetEasy', cited_text: 'Listed by Jane Roe, Example Realty. 2 beds.' }
const results = (...pages) => new Map(pages.map(([url, title]) => [urlKey(url), { url, title }]))
const T = nameTokens('Jane Roe')
function look({ page, title = 'Jane Roe', email, text, name = 'Jane Roe', brokerage = 'Example Realty', cardUrl = LISTING, listing = LISTING_CITE, typed = null }) {
  return verifyContact({
    claim: { name, brokerage, email },
    citations: [listing, { url: page, title, cited_text: text ?? `${name}, licensed real estate salesperson. Email: ${email}` }],
    results: results([listing.url, listing.title], [page, title]),
    cardUrl, typed,
  })
}
const ok = (args, label) => { const r = look(args); assert.equal(r.ok, true, label + ': ' + JSON.stringify(r)); assert.equal(r.contact.rule, 'personal'); return r }
const no = (args, why, label) => assert.deepEqual(look(args), { ok: false, why }, label)
const NOT_THEIRS = 'personal_not_their_site'

// ---------------------------------------------------------------- accepted
test('accepted: on the website of the brokerage named on the listing, an address at that domain', () => {
  const r = ok({ page: 'https://www.examplerealty.com/agents/jane-roe', email: 'jane.roe@examplerealty.com' }, 'brokerage site')
  assert.equal(r.contact.source_site, 'examplerealty.com')
})

test('accepted: on that brokerage\'s website, the agent\'s free-mail address', () => {
  ok({ page: 'https://www.examplerealty.com/agents/jane-roe', email: 'jroe.homes@gmail.com' }, 'the brokerage publishes it')
})

test('accepted: the agent\'s own website, by their whole name', () => {
  for (const page of ['https://janeroe.com/contact', 'https://www.roejane.com/', 'https://thejaneroeteam.com/', 'https://janeroenyc.com/', 'https://jane-roe.com/'])
    ok({ page, email: 'jane@' + hostOf(page), brokerage: 'none' }, page)
  ok({ page: 'https://janeroe.com/contact', email: 'janeroe.homes@gmail.com', brokerage: 'none' }, 'free mail on their own site')
  // a name that itself starts or ends like a trade word is still read
  for (const [name, page] of [['Rebecca Smith', 'https://rebeccasmith.com/'], ['Theresa Lopez', 'https://theresalopez.com/'], ['John Moore', 'https://johnmoore.com/'], ['Mark Anthony', 'https://markanthonynyc.com/']]) {
    const listing = { ...LISTING_CITE, cited_text: `Listed by ${name}, Example Realty.` }
    ok({ page, name, title: name, email: name.split(' ')[0].toLowerCase() + '@' + hostOf(page), brokerage: 'none', listing }, page)
  }
})

// ---------------------------------------------------------------- refused
test('refused: a directory, a data site, a roster or a franchise platform, whatever it says', () => {
  for (const page of ['https://www.propertyshark.com/agents/jane-roe', 'https://www.fastexpert.com/agents/jane-roe', 'https://www.homelight.com/agents/jane-roe', 'https://www.kw.com/agent/jane-roe',
    'https://opengovny.com/broker/jane-roe', 'https://www.zoominfo.com/p/Jane-Roe/123', 'https://rocketreach.co/jane-roe', 'https://www.spokeo.com/Jane-Roe', 'https://www.rebny.com/members/jane-roe', 'https://www.onekeymls.com/agent/jane-roe'])
    no({ page, email: 'jane.roe@examplerealty.com' }, 'portal_page', page)
})

test('refused: a social network, a review site, a shared site-builder domain, a .gov or .edu host', () => {
  for (const page of ['https://www.linkedin.com/in/jane-roe', 'https://www.facebook.com/janeroe', 'https://www.instagram.com/janeroe', 'https://www.yelp.com/biz/jane-roe', 'https://janeroe.wixsite.com/home',
    'https://janeroe.wordpress.com/', 'https://linktr.ee/janeroe', 'https://janeroe.netlify.app/', 'https://www.columbia.edu/faculty/jane-roe', 'https://www.yonkersny.gov/staff'])
    no({ page, email: 'jane.roe@examplerealty.com' }, 'personal_shared_host', page)
})

test('refused: a trailing dot on the host does not walk past the lists', () => {
  assert.equal(hostOf('https://www.linkedin.com./in/jane-roe'), 'linkedin.com')
  for (const page of ['https://www.linkedin.com./in/jane-roe', 'https://WWW.Facebook.com./x']) assert.equal(personalPageProblem(page), 'personal_shared_host', page)
  for (const page of ['https://streeteasy.com./agent/x', 'https://propertyshark.com.:443/x']) assert.equal(personalPageProblem(page), 'portal_page', page)
  no({ page: 'https://www.linkedin.com./in/jane-roe', email: 'jane.roe@examplerealty.com', brokerage: 'LinkedIn' }, 'personal_shared_host', 'dot')
})

test('refused: a page that is nobody\'s own, even when it names the agent and shows the address', () => {
  for (const page of ['https://www.cityneighborhoodnews.example/2026/top-agents', 'https://someblog.example/interview-jane-roe'])
    no({ page, email: 'jane.roe@examplerealty.com' }, NOT_THEIRS, page)
  no({ page: 'https://someblog.example/interview-jane-roe', email: 'janeroe@gmail.com' }, NOT_THEIRS, 'free mail')
})

test('refused: an address at the page\'s own domain proves nothing by itself (a namesake, another firm, a relay address)', () => {
  no({ page: 'https://www.nytimes.example/by/jane-roe', email: 'jane.roe@nytimes.example', brokerage: 'none' }, NOT_THEIRS, 'a reporter of the same name')
  no({ page: 'https://www.otherfirm.example/agents/jane-roe', email: 'jane.roe@otherfirm.example', brokerage: 'none' }, NOT_THEIRS, 'another firm\'s Jane Roe')
  no({ page: 'https://nyagentdirectory.example/jane-roe', email: 'jane.roe@nyagentdirectory.example', brokerage: 'none' }, NOT_THEIRS, 'an unlisted directory\'s relay address')
})

test('refused: the model naming the page\'s site as "the brokerage" opens nothing; the firm must be the one read on the listing', () => {
  // the listing says Example Realty; the model says the brokerage is whatever site it found
  no({ page: 'https://therealdeal.example/2026/top-agents', email: 'jane.roe@therealdeal.example', brokerage: 'The Real Deal' }, NOT_THEIRS, 'a news site')
  no({ page: 'https://www.otherfirm.example/team', email: 'janeroe@gmail.com', brokerage: 'Otherfirm Realty' }, NOT_THEIRS, 'a different brokerage')
  no({ page: 'https://forbes.example/councils/jane-roe', email: 'jane.roe@forbes.example', brokerage: 'Forbes' }, NOT_THEIRS, 'a magazine')
  // a page TITLE that carries the listing firm's name does not make the page the firm's
  no({ page: 'https://someblog.example/example-realty-news', title: 'Example Realty hires Jane Roe', email: 'jane.roe@examplerealty.com' }, NOT_THEIRS, 'title only')
})

test('refused: on the brokerage\'s site, an address at a third domain', () => {
  no({ page: 'https://www.examplerealty.com/agents/jane-roe', email: 'jane@someotherdomain.example' }, NOT_THEIRS, 'third domain')
})

test('refused: another page of the listing\'s site is not the listing\'s page', () => {
  const card = 'https://www.someaggregator.example/listing/12-example-street-3a'
  const listing = { url: card, title: '12 Example Street #3A | Some Aggregator', cited_text: 'Listed by Jane Roe. 2 beds.' }
  for (const email of ['janeroe@gmail.com', 'jane.roe@someaggregator.example'])
    no({ page: 'https://www.someaggregator.example/agents/jane-roe', title: 'Jane Roe | Some Aggregator', cardUrl: card, listing, email, brokerage: 'Some Aggregator' }, NOT_THEIRS, 'agent profile on an unlisted listing site')
  // and the listing's own page gives no pass by itself (a relay address there)
  no({ page: card, title: listing.title, cardUrl: card, listing, email: 'jane.roe.8841@leads.rentrelay.example', text: 'Contact Jane Roe: jane.roe.8841@leads.rentrelay.example', brokerage: 'none' }, NOT_THEIRS, 'relay on the listing page')
})

test('refused: a domain that only resembles the name is not the agent\'s site', () => {
  const src = (name, page, email, passage = 'licensed real estate salesperson') => personalSource({ email, pageUrl: page, tokens: nameTokens(name), passage })
  for (const [name, page] of [['Jane Roe', 'https://monroe.com/people'], ['Jane Roe', 'https://roe.com/'], ['Jane Roe', 'https://jroe.com/'], ['Jane Forbes', 'https://forbes.com/x'], ['Jane Corcoran', 'https://corcoran.com/x'],
    ['Jane Hudson', 'https://hudsonrealtygroup.com/'], ['Jane Hudson', 'https://thehudsonnyc.com/'], ['Jane Street', 'https://thestreet.com/'], ['Jane Kingston', 'https://kingston-ny.com/']])
    assert.equal(src(name, page, 'x@gmail.com'), '', name + ' on ' + page)
  // the whole name in the domain, but the page says nothing of real estate
  assert.equal(src('Sam Sung', 'https://samsung.com/people', 'sam@samsung.com', 'Sam Sung, engineer'), '')
  for (const passage of ['Jane Roe, potter', 'Jane Roe, LCSW. Licensed clinical social worker', 'Jane Roe, independent insurance broker', 'Jane Roe Photography. Fully licensed and insured'])
    assert.equal(src('Jane Roe', 'https://janeroe.com/', 'jane@janeroe.com', passage), '', passage)
  // through the whole check, with the listing naming her: a namesake's site, and a trade word only in the title
  no({ page: 'https://janeroe.com/', email: 'jane@janeroe.com', text: 'Jane Roe, potter. jane@janeroe.com' }, NOT_THEIRS, 'potter')
  no({ page: 'https://janeroe.com/', title: 'Jane Roe | Real Estate', email: 'jane@janeroe.com', text: 'Jane Roe. jane@janeroe.com' }, NOT_THEIRS, 'title only')
  for (const [name, page] of [["Sean O'Brien", 'https://seanobrien.com/'], ['Ana Lopez-Garcia', 'https://analopezgarcia.com/']])
    no({ page, name, title: name, email: name.slice(0, 3).toLowerCase().trim() + '@' + hostOf(page), text: `${name}, novelist. ${name.slice(0, 3).toLowerCase().trim()}@${hostOf(page)}`, listing: { ...LISTING_CITE, cited_text: `Listed by ${name}, Example Realty.` } }, NOT_THEIRS, name)
  assert.equal(src('Li Wu', 'https://liwu.com/', 'li@liwu.com'), '', 'too short a name to be sure')
  // the agent's site, an address at a third domain
  assert.equal(src('Jane Roe', 'https://janeroe.com/', 'jane@someotherdomain.example'), '')
})

test('refused: a typed home does not turn a named person at any organisation into an agent', () => {
  const card = 'https://hellocuna.com/found/abc'
  const page = 'https://www.bigcompany.com/leadership/jane-roe'
  const typedLook = (typed, brokerage, text) => look({ page, title: 'Jane Roe | Bigcompany', email: 'jroe@bigcompany.com', text, cardUrl: card, brokerage,
    listing: { url: 'https://example.org/other', title: 'x', cited_text: 'nothing' }, typed })
  // the renter typed a firm; the page is that company's, but nothing on it speaks of real estate
  assert.deepEqual(typedLook({ address: '', agent: 'Jane Roe', brokerage: 'Bigcompany' }, 'Bigcompany', 'Jane Roe, Director of Finance. jroe@bigcompany.com'), { ok: false, why: NOT_THEIRS })
  assert.equal(typedLook({ address: '12 Example Street', agent: 'Jane Roe', brokerage: '' }, 'none', 'Jane Roe, Director of Finance. jroe@bigcompany.com').ok, false)
})

test('the brokerage must be read in the listing\'s own passage: not a title, not another page of that site, not the model', () => {
  const page = 'https://www.examplerealty.com/agents/jane-roe', email = 'jane.roe@examplerealty.com'
  // the model calls the firm something the listing does not say
  no({ page, email, brokerage: 'Grand Imaginary Partners' }, NOT_THEIRS, 'model\'s own name for the firm')
  no({ page, email, brokerage: 'none' }, NOT_THEIRS, 'no firm claimed')
  // the listing's passage names no firm; only its title does
  no({ page, email, listing: { ...LISTING_CITE, title: '12 Example Street | Example Realty', cited_text: 'Listed by Jane Roe. 2 beds.' } }, NOT_THEIRS, 'title only')
  // a card on a site that shows another firm's listing: a namesake at the hosting firm
  const card = 'https://www.bigfirm.com/listing/12-example-street-3a'
  no({ page: 'https://www.bigfirm.com/agents/jane-roe', email: 'jane.roe@bigfirm.com', cardUrl: card, brokerage: 'Bigfirm',
    listing: { url: card, title: '12 Example Street #3A | Bigfirm', cited_text: 'Listing courtesy of Jane Roe, Example Realty' } }, NOT_THEIRS, 'IDX')
  // the same firm name on another ending is another company
  no({ page: 'https://examplerealty.io/team', email: 'jane.roe@examplerealty.io' }, NOT_THEIRS, '.io')
})

test('firms whose website does not spell their name are a short list kept by hand, and still need the listing to name them', () => {
  const firm = (name, page, email, said = name) => look({ page, email, name: 'Jane Roe', brokerage: said, listing: { ...LISTING_CITE, cited_text: `Listing by ${name}. Listed by Jane Roe.` } })
  for (const [name, page, email] of [['Douglas Elliman', 'https://www.elliman.com/agents/jane-roe', 'jane.roe@elliman.com'], ['Brown Harris Stevens', 'https://www.bhsusa.com/agents/jane-roe', 'jroe@bhsusa.com'],
    ['Sotheby\'s International Realty', 'https://www.sothebysrealty.com/eng/associate/jane-roe', 'jane.roe@sothebys.realty'], ['Silver Line Realty Group', 'https://www.slrgrp.com/team', 'jane@slrgrp.com'],
    ['Coldwell Banker Warburg', 'https://cbwarburg.com/agents/jane-roe', 'jroe@cbwarburg.com'], ['Nest Seekers International', 'https://www.nestseekers.com/agent/jane-roe', 'janer@nestseekers.com']])
    assert.equal(firm(name, page, email).ok, true, name)
  // the listing names another firm: the known site counts for nothing
  assert.deepEqual(firm('Example Realty', 'https://www.elliman.com/agents/jane-roe', 'jane.roe@elliman.com', 'Douglas Elliman'), { ok: false, why: NOT_THEIRS })
  // a third domain's address on a known firm's site
  assert.deepEqual(firm('Douglas Elliman', 'https://www.elliman.com/agents/jane-roe', 'jane.roe@somewhere.example'), { ok: false, why: NOT_THEIRS })
})

// ---------------------------------------------------------------- the pieces
test('the page check alone, as used again at send time', () => {
  assert.equal(personalPageProblem('https://www.examplerealty.com/agents/jane-roe'), null)
  assert.equal(personalPageProblem('https://www.linkedin.com/in/jane-roe'), 'personal_shared_host')
  assert.equal(personalPageProblem('https://www.propertyshark.com/x'), 'portal_page')
  assert.equal(personalPageProblem('https://streeteasy.com/x'), 'portal_page')
  assert.equal(personalPageProblem('https://hellocuna.com/found/abc'), 'portal_page')
  assert.equal(personalPageProblem(''), 'personal_no_page')
})

test('which kind of page it was', () => {
  const src = (email, pageUrl, extra = {}) => personalSource({ email, pageUrl, tokens: T, passage: 'licensed real estate salesperson', ...extra })
  assert.equal(src('jane.roe@examplerealty.com', 'https://examplerealty.com/a', { listedFirm: 'Example Realty' }), 'brokerage_site')
  assert.equal(src('x@gmail.com', 'https://examplerealty.com/a', { listedFirm: 'Example Realty' }), 'brokerage_site')
  assert.equal(src('jane.roe@examplerealty.com', 'https://examplerealty.com/a'), '', 'no firm read on the listing')
  assert.equal(src('jroe@bhsusa.com', 'https://bhsusa.com/a', { listingPassage: 'Listing by Brown Harris Stevens' }), 'brokerage_site')
  assert.equal(src('jroe@bhsusa.com', 'https://bhsusa.com/a', { listingPassage: 'Listing by Harris and Brown' }), '')
  assert.equal(src('x@gmail.com', 'https://janeroe.com/'), 'agent_site')
  assert.equal(src('x@gmail.com', 'https://nybits.com/l/1'), '', 'a listing site on the refused list')
  assert.equal(personalSource(), '')
})
