// What Cuna can do, as plain data. The "What can Cuna do?" page
// (src/pages/WhatCunaDoes.jsx) draws itself from this file, and
// tests/what-cuna-does.test.mjs reads it too, so it stays pure: no React,
// no import.meta.env, no icons (the page is plain text: a title, a
// sentence, and something to press).
//
// Rules for this copy:
// - Every item is something the code really does. Where it was checked is
//   noted beside the item. Do not add a capability without reading the code.
// - Plain, short, friendly. Cuna is "your home-finder": a place to find a
//   home first. AI is a helper, not the headline. The chat's entry point is
//   "Ask Cuna".
// - Nothing about who lives anywhere or who a home suits (fair housing).
//
import { FOUND_ELSEWHERE_LINE, FOUND_ELSEWHERE_STARTER } from './chatNotes.js'
import { isPublicPath } from './nav.js'

// One item:
//   id      a stable key
//   title   a few words
//   text    one plain sentence
//   prompt  an example to send to the chat. Shown only while the chat is
//           on, and only to the people the group is for. A prompt ending
//           in "\n" fills the message box instead of sending (the person
//           has to add to it), the same rule ChatView.pick() follows.
//   link    { to, label, open } a screen to open. `open: true` means anyone
//           can open it (Browse is one: /feed needs no account, and is
//           read-only for a poster). A renter's screen without it is also
//           shown to a
//           signed-out visitor (the screen asks them to sign in and then
//           brings them back), but never to a poster, who would be sent
//           away. A poster's screen is shown to a poster only.
//   flag    the browser switch the item depends on: the name of an export
//           of src/lib/ai.js or src/lib/messaging.js. The page hides the
//           item while that switch is off.
//   needs   one more condition the page works out for itself (NEEDS below),
//           for the few things no single switch decides.
//
// Every card has something to press for the person it is written for: a
// prompt, a link, or both (tests/what-cuna-does.test.mjs checks it). The
// one exception is "Checked once", which describes a step and opens nothing.

export const PAGE = {
  path: '/what-cuna-does',
  title: 'What can Cuna do? | Cuna',
  description: 'Cuna is your home-finder for New York City. Browse Cunas (apartments and homes), read up on neighborhoods, save searches, request tours, and post your own.',
  heading: 'What can Cuna do?',
  // The chat is on.
  intro: 'Cuna is your home-finder for New York City. Browse on your own, or ask Cuna in plain words.',
  // The chat is off: nothing here promises a conversation.
  introClassic: 'Cuna is your home-finder for New York City. Here is what it does.',
  // Every AI switch is off (the kill switch): the page does not say "AI".
  // (The lines above no longer say it either; these stay so the kill switch
  // keeps its own words, whatever the others become.)
  descriptionPlain: 'Cuna is your home-finder for New York City. Browse Cunas (apartments and homes), read up on neighborhoods, save searches, request tours, and post your own.',
  introPlain: 'Cuna is your home-finder for New York City. Here is what it does.',
  tryLabel: 'Try it',
  limitsTitle: 'Good to know',
  limitsText: 'A few honest limits.',
}

// The words at the top of the page, by what is switched on.
export function pageCopy({ aiOn = false, chatOn = false } = {}) {
  if (!aiOn) return { title: PAGE.title, description: PAGE.descriptionPlain, intro: PAGE.introPlain }
  return { title: PAGE.title, description: PAGE.description, intro: chatOn ? PAGE.intro : PAGE.introClassic }
}

// The extra conditions an item can name in `needs`. The page supplies each
// one as true or false:
//   maps         the map can be shown (mapsEnabled() in src/lib/mapbox.js)
//   posterTools  Fill from notes and the listing checkup are reachable: the
//                chat is on, or the 'poster' AI feature is (aiFeature('poster'))
//   webSearch    the chat may look on the web. The server decides that
//                (AI_WEB_SEARCH_ENABLED) and the browser cannot see it, so
//                this is true only once src/lib/ai.js exports
//                WEB_SEARCH_ENABLED as true. Until then the card is hidden.
//   outsideMessaging  Cuna can pass a message to an agent on another site:
//                the chat is on and so is OUTSIDE_ON (src/lib/outside.js).
//                Off, the card that promises it is hidden.
//   personApproves  agent verification is off (VERIFY_ON in src/lib/verify.js
//                is false): a person approves every account in /admin.
//   licenseCheck    agent verification is on: the license is checked with
//                New York State and a person is not always involved. Exactly
//                one of these two is true, so one "Checked once" card shows.
//   outsideClaim    "Add your photos" is on: OUTSIDE_ON and CLAIM_ON
//                (src/lib/claim.js). Off, the card about it is hidden.
export const NEEDS = ['maps', 'posterTools', 'webSearch', 'outsideMessaging', 'outsideClaim', 'personApproves', 'licenseCheck']

export const GROUPS = [
  {
    id: 'renters',
    audience: 'renter',
    title: 'For renters and buyers',
    text: 'From the first idea to the tour.',
    items: [
      // The plain things first (browse, save, tour, read up), then what Ask
      // Cuna adds. With the chat on, the first cards under the heading are
      // still about homes, not about the AI.
      {
        // src/pages/Feed.jsx and src/components/search/SearchBar.jsx: the
        // search bar's filters, Rent or Buy.
        id: 'browse',
        title: 'Browse and filter',
        text: 'Filter by neighborhood, price, bedrooms, baths, pets and amenities. Switch between Rent and Buy.',
        link: { to: '/feed', label: 'Browse Cunas', open: true },
      },
      {
        // src/components/FeedMap.jsx: pins and the draw-your-own-area mode.
        id: 'map', needs: 'maps',
        title: 'Search on the map',
        text: 'See Cunas on a map with their prices, or draw your own area.',
        link: { to: '/feed?map=1', label: 'Open the map', open: true },
      },
      {
        // src/lib/swipes.js and src/pages/SwipeHistory.jsx.
        id: 'save',
        title: 'Save Cunas you like',
        text: 'Tap the heart and the Cuna is in Saved. The agent sees a count, never who saved.',
        link: { to: '/history', label: 'Open Saved' },
      },
      {
        // src/lib/savedSearches.js; propose_action save_search in the chat.
        id: 'alerts',
        title: 'Get alerts',
        text: 'Save a search and you hear when a matching Cuna is posted.',
        prompt: 'Tell me when a 2 bed under $9,000 in the West Village is posted',
        // A renter's alerts are the Updates part of the Inbox (/alerts sends a renter there).
        link: { to: '/inbox?tab=updates', label: 'Open Inbox' },
      },
      {
        // src/components/RequestTour.jsx and AskQuestion.jsx; propose_action
        // tour_request in the chat (a card the person confirms).
        id: 'tour',
        title: 'Request a tour or ask a question',
        text: 'Pick your times. Your request goes to the agent of the Cuna. Any reply comes from the agent.',
        prompt: 'Show me 2 beds in Tribeca and help me request a tour',
        link: { to: '/feed', label: 'Find a Cuna to tour', open: true },
      },
      {
        // src/lib/messaging.js, src/pages/Inbox.jsx.
        id: 'message', flag: 'MESSAGING_ON',
        title: 'Message the agent',
        text: 'Write to the agent of a Cuna. The conversation stays in your Inbox.',
        link: { to: '/inbox', label: 'Open Inbox' },
      },
      {
        // src/pages/Neighborhoods.jsx and Neighborhood.jsx (public).
        id: 'hoods',
        title: 'Read up on a neighborhood',
        text: 'Subway lines, public schools, hospitals and recorded sales, from public records.',
        prompt: 'What do two-bedrooms rent for in Tribeca?',
        link: { to: '/neighborhoods', label: 'See neighborhoods', open: true },
      },
      {
        // src/pages/Market.jsx (public).
        id: 'market',
        title: 'Check the market',
        text: 'Median sale prices and sale counts by neighborhood, from New York City public records.',
        link: { to: '/market', label: 'See the market', open: true },
      },
      {
        // /new-to-ny is the chat's neighborhoods mode. With the chat off the
        // address only goes to the neighborhoods page (newToNyShows in
        // nav.js), so the card needs the chat.
        id: 'new', flag: 'CHAT_ENABLED',
        title: 'New to New York?',
        text: 'Share your budget and where you need to get to. Get a short list of neighborhoods.',
        prompt: "I'm new to New York, where should I look?",
        link: { to: '/new-to-ny', label: 'Start here', open: true },
      },
      {
        // api/_chat-tools.js: search_cuna_listings; Feed.jsx askAboutSearch.
        id: 'find', flag: 'CHAT_ENABLED',
        title: 'Find a Cuna by describing it',
        text: 'Say what you want in your own words, and see the Cunas that match. In Browse, "Ask Cuna about this search" starts from your filters.',
        prompt: '2 bed with a doorman in Tribeca',
      },
      {
        // The floating Ask Cuna panel on /listing/:id (listingContext in api/_chat-tools.js).
        id: 'listing', flag: 'CHAT_ENABLED',
        title: 'Ask about a Cuna',
        text: 'Ask about the price, fees, pets or the subway. The answers come from what was posted.',
        link: { to: '/feed', label: 'Find a Cuna to ask about', open: true },
      },
      {
        // api/_chat-tools.js: neighborhood_facts with criteria.
        id: 'compare', flag: 'CHAT_ENABLED',
        title: 'Compare neighborhoods',
        text: 'Give a budget, a size and where you need to get to. Cuna suggests neighborhoods that fit, with the source of every figure.',
        prompt: 'Which neighborhoods fit a $7,000 budget and a Midtown commute?',
      },
      {
        // api/_chat-tools.js: web_search and show_web_listings. The server
        // decides (AI_WEB_SEARCH_ENABLED): see `webSearch` in NEEDS.
        id: 'web', flag: 'CHAT_ENABLED', needs: 'webSearch',
        title: 'Look beyond Cuna',
        text: 'With no match on Cuna, it can look on the web and show links.',
        prompt: '1 bed with outdoor space in the West Village, and look on the web too',
      },
      {
        // api/_chat-tools.js: found_elsewhere (offered only when outside
        // messaging is on), then the "Find the agent" card and the same
        // confirmation card as "Ask if it's still available" (AgentContact.jsx). The
        // sentence is the owner's, word for word (src/lib/chatNotes.js).
        id: 'elsewhere', flag: 'CHAT_ENABLED', needs: 'outsideMessaging',
        title: 'Bring a home from another site',
        text: FOUND_ELSEWHERE_LINE,
        prompt: FOUND_ELSEWHERE_STARTER,
      },
    ],
  },
  {
    id: 'posters',
    audience: 'poster',
    title: 'For agents and owners',
    text: 'Post a Cuna. Hear from the people looking for it.',
    items: [
      {
        // src/pages/PostListing.jsx and BulkUpload.jsx.
        id: 'post',
        title: 'Post your Cunas',
        text: 'For rent or for sale, one at a time or from a spreadsheet.',
        link: { to: '/post-listing', label: 'Post your Cuna' },
      },
      {
        // fill_from_notes in the chat; src/components/FillFromNotes.jsx without it.
        id: 'notes', flag: 'AI_ENABLED', needs: 'posterTools',
        title: 'Fill a Cuna from your notes',
        text: 'Paste your notes and Cuna fills the form with only what they say. Nothing is posted until you post it.',
        prompt: 'Fill a Cuna from my notes:\n',
        link: { to: '/post-listing', label: 'Open the posting form' },
      },
      {
        // draft_description in the chat.
        id: 'draft', flag: 'CHAT_ENABLED',
        title: 'Draft a description',
        text: 'Give Cuna the facts and it drafts a description you can edit.',
        prompt: 'Draft a description for a 2 bed, 1 bath rental in Astoria with a dishwasher',
      },
      {
        // listing_checkup in the chat; src/lib/listingCheckup.js. Without the
        // chat it sits in the form of each listing (PostListing, EditListing).
        id: 'checkup', flag: 'AI_ENABLED', needs: 'posterTools',
        title: 'Check a Cuna',
        text: 'Cuna points out what is missing or weak: photos, fees, price against the area, wording.',
        prompt: 'Check one of my Cunas',
        link: { to: '/dashboard?tab=listings', label: 'Open your Cunas' },
      },
      {
        // posting_help in the chat (src/lib/helpContent.js and the posting rules).
        id: 'rules', flag: 'CHAT_ENABLED',
        title: 'Ask how posting works',
        text: 'Answers on fees, photos and statuses, from Cuna’s Help page and posting rules.',
        prompt: 'Which fees do I have to disclose on a Cuna for rent?',
      },
      {
        // The Requests section of the Inbox (src/components/LeadInbox.jsx); api/send-inquiry.js sends the email.
        id: 'leads',
        title: 'Requests in one place',
        text: 'Tour requests and questions reach you by email and sit in your Inbox.',
        link: { to: '/inbox?tab=requests', label: 'Open Inbox' },
      },
      {
        // "Add your photos" (api/_claim.js, src/pages/Claim.jsx): the button in
        // the first email to an agent who is not on Cuna. The way in is that
        // email; after it, the post form opens with the lead's home started.
        id: 'lead-home', needs: 'outsideClaim',
        title: 'Turn a lead into your Cuna',
        text: 'Got a lead from Cuna by email for a home you list elsewhere? Use the button in that email to add it here with your own photos.',
        link: { to: '/post-listing', label: 'Post your Cuna' },
      },
      {
        // src/pages/Inbox.jsx.
        id: 'reply', flag: 'MESSAGING_ON',
        title: 'Reply to messages',
        text: 'Conversations about your Cunas are in your Inbox.',
        link: { to: '/inbox?tab=messages', label: 'Open Inbox' },
      },
      {
        // src/pages/Demand.jsx: verified posters only.
        id: 'demand',
        title: 'See what people want',
        text: 'Once your account is approved, see counts of saved searches by neighborhood, bedrooms and budget. Nothing says who is searching.',
        link: { to: '/demand', label: 'Open Demand' },
      },
      {
        // Posters cannot publish until verified (a database trigger); /admin approves.
        // Shown while agent verification is off (`personApproves`).
        id: 'checked', needs: 'personApproves',
        title: 'Checked once',
        text: 'Your license or property record is checked against public data, and a person approves the account before a Cuna can go live.',
      },
      {
        // Agent verification on (api/verify.js): the license is checked with
        // the State by machine; a person is involved only when asked.
        id: 'checked-state', needs: 'licenseCheck',
        title: 'Checked once',
        text: 'An agent\'s license is checked with New York State, and a person checks owners, before a Cuna can go live.',
      },
    ],
  },
]

// Honest limits. `flag` works the same way as on an item.
export const LIMITS = [
  { id: 'ai', flag: 'AI_ENABLED', text: 'Cuna is an AI and can be wrong. Check details before you rely on them.' },
  { id: 'tours', text: 'Cuna does not schedule tours itself. It sends your request to the agent, and the two of you set the time.' },
  { id: 'likes', text: 'A like is a private save. It does not contact anyone.' },
  { id: 'web', flag: 'CHAT_ENABLED', text: 'Homes found on the web are not verified by Cuna. Confirm a home is real and available, and never send money before you have seen it.' },
  { id: 'fees', text: 'Every Cuna discloses its fees, and no Cuna has a tenant-paid broker fee.' },
]

// The section for people who list homes, as a signed-out visitor or a
// renter sees it (a poster gets the links on the items instead).
export const POSTER_CTA = {
  create: { to: '/register/pro', label: 'Create an agent or owner account' },
  learn: { to: '/for-brokers', label: 'How posting works' },
}

// The closing call to action, by who is looking. Browse comes first for a
// visitor and a renter; Ask Cuna is the renter's second button.
//   visitor / renter with the chat on, with it off, a poster, and a
//   signed-in person who has not finished their profile (one button: the
//   sign-up pages would only send them back).
export const CLOSING = {
  unfinished: {
    title: 'One more step',
    text: 'Finish your profile to start using Cuna.',
    primary: { to: '/profile', label: 'Finish your profile' },
  },
  visitor: {
    title: 'Ready when you are',
    text: 'No account needed to look around.',
    primary: { to: '/feed', label: 'Browse Cunas' },
    secondary: { to: '/register', label: 'Sign up' },
  },
  visitorClassic: {
    title: 'Ready when you are',
    text: 'No account needed to look around.',
    primary: { to: '/feed', label: 'Browse Cunas' },
    secondary: { to: '/register', label: 'Sign up' },
  },
  renter: {
    title: 'Ready when you are',
    text: "See what's on Cuna today.",
    primary: { to: '/feed', label: 'Browse Cunas' },
    secondary: { to: '/ask', label: 'Ask Cuna' },
  },
  renterClassic: {
    title: 'Ready when you are',
    text: "See what's on Cuna today.",
    primary: { to: '/feed', label: 'Browse Cunas' },
    secondary: { to: '/history', label: 'Open Saved' },
  },
  poster: {
    title: 'Ready to post?',
    text: 'Posting a Cuna takes a few minutes.',
    primary: { to: '/post-listing', label: 'Post your Cuna' },
    secondary: { to: '/dashboard', label: 'Open Dashboard' },
  },
}

export function closingFor(role, chatOn) {
  if (role === 'unfinished') return CLOSING.unfinished
  if (role === 'poster') return CLOSING.poster
  if (role === 'renter') return chatOn ? CLOSING.renter : CLOSING.renterClassic
  return chatOn ? CLOSING.visitor : CLOSING.visitorClassic
}

// ---------------------------------------------------------------- rules
// `flags` is { CHAT_ENABLED: true, MESSAGING_ON: false, ... }. A flag that
// is not in the object counts as off, so a misspelt name hides the item
// instead of showing a promise that may not hold. `needs` is
// { maps: true, posterTools: false } and works the same way.
export function isOn(thing, flags = {}, needs = {}) {
  return (!thing.flag || flags[thing.flag] === true) && (!thing.needs || needs[thing.needs] === true)
}

// The poster's group first for a poster; the renter's first for everyone else.
export function groupsFor(role, flags = {}, needs = {}) {
  const ordered = role === 'poster' ? [...GROUPS].sort((a, b) => (a.audience === 'poster' ? -1 : b.audience === 'poster' ? 1 : 0)) : GROUPS
  return ordered
    .map(g => ({ ...g, items: g.items.filter(i => isOn(i, flags, needs)) }))
    .filter(g => g.items.length > 0)
}

export function limitsFor(flags = {}, needs = {}) {
  return LIMITS.filter(l => isOn(l, flags, needs))
}

// Is this group written for the person looking? A visitor (and a signed-in
// person with no role yet, 'unfinished') is treated as someone looking for
// a home.
export function isAudience(group, role) {
  return group.audience === 'poster' ? role === 'poster' : role !== 'poster'
}

// Example prompts only make sense with the chat on, for the people the
// group is for: the chat gives a poster the posting tools and everyone else
// the search tools (toolsFor() in api/_chat-tools.js).
export function showsPrompt(item, group, { role, chatOn } = {}) {
  return Boolean(item.prompt) && Boolean(chatOn) && isAudience(group, role)
}

// A link to a screen. Open pages: everyone, with one exception. Someone
// signed in who still has to finish their profile gets an open link only
// when its page is in PUBLIC_PATHS (src/lib/nav.js): any other page, Browse
// included, would show them "finish your profile" instead.
// A poster's screen: a poster.
// A renter's screen: a renter, and a signed-out visitor too, because the
// screen sends a visitor to sign in and then back (ProtectedRoute in
// src/main.jsx). Not a poster, who would be sent away, and not someone who
// still has to finish their profile.
export function showsLink(item, group, { role } = {}) {
  if (!item.link) return false
  if (item.link.open) return role !== 'unfinished' || isPublicPath(item.link.to.split('?')[0])
  return group.audience === 'poster' ? role === 'poster' : role === 'renter' || role === 'visitor'
}

// "Fill a Cuna from my notes:\n" reads "Fill a Cuna from my notes…".
export function promptLabel(prompt) {
  return String(prompt || '').replace(/:\n$/, '…')
}
export function fillsOnly(prompt) {
  return String(prompt || '').endsWith('\n')
}

// What pressing an example does, given the conversation as it stands.
//   fresh  start a new chat first. Only when a SAVED chat is open (it has
//          an id, so it stays in the person's list). A chat that lives in
//          this tab only is never cleared: the example is added to it, as
//          the landing page's message box does. Never while an answer is
//          being written, which starting a new chat would cut off.
//   how    'send' it, or put it in the message box as a 'draft': a prompt
//          the person has to add to, one pressed while an answer is being
//          written, or one pressed when today's allowance is used up
//          (ChatView.pick() follows the same rule).
export function tryPlan(prompt, { busy = false, usedUp = false, chatId = null, count = 0 } = {}) {
  const fresh = Boolean(chatId) && count > 0 && !busy
  const how = fillsOnly(prompt) || busy || usedUp ? 'draft' : 'send'
  return { fresh, how }
}
