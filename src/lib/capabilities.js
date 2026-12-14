// What Cuna can do, as plain data. The "What can Cuna do?" page
// (src/pages/WhatCunaDoes.jsx) draws itself from this file, and
// tests/what-cuna-does.test.mjs reads it too, so it stays pure: no React,
// no import.meta.env, no icons (an `icon` is a key the page turns into a
// picture).
//
// Rules for this copy:
// - Every item is something the code really does. Where it was checked is
//   noted beside the item. Do not add a capability without reading the code.
// - Plain, short, friendly. Cuna is "your AI home-finder", the chat's entry
//   point is "Ask Cuna".
// - Nothing about who lives anywhere or who a home suits (fair housing).
//
// One item:
//   id      a stable key
//   icon    a key from ICONS in the page
//   title   a few words
//   text    one plain sentence
//   prompt  an example to send to the chat. Shown only while the chat is
//           on, and only to the people the group is for. A prompt ending
//           in "\n" fills the message box instead of sending (the person
//           has to add to it), the same rule ChatView.pick() follows.
//   link    { to, label, open } a screen to open. `open: true` means anyone
//           can open it; otherwise it is shown only to the signed-in people
//           the group is for (a renter's screens send a poster away).
//   flag    the browser switch the item depends on: the name of an export
//           of src/lib/ai.js or src/lib/messaging.js. The page hides the
//           item while that switch is off.
//   needs   one more condition the page works out for itself (NEEDS below),
//           for the few things no single switch decides.

export const PAGE = {
  path: '/what-cuna-does',
  title: 'What can Cuna do? | Cuna',
  description: 'Cuna is your AI home-finder for New York City. See what it can do: find homes, compare neighborhoods, save searches, request tours, and post listings for free.',
  eyebrow: 'Your AI home-finder',
  heading: 'What can Cuna do?',
  // The chat is on.
  intro: 'Cuna is your AI home-finder for New York City. Tell it what you want and it does the looking. Here is everything it can help with.',
  // The chat is off: nothing here promises a conversation.
  introClassic: 'Cuna is your AI home-finder for New York City. Here is everything it can help with.',
  tryLabel: 'Try it',
  limitsTitle: 'Good to know',
  limitsText: 'A few honest limits, so nothing surprises you.',
}

// The extra conditions an item can name in `needs`. The page supplies each
// one as true or false:
//   maps         the map can be shown (mapsEnabled() in src/lib/mapbox.js)
//   posterTools  Fill from notes and the listing checkup are reachable: the
//                chat is on, or the 'poster' AI feature is (aiFeature('poster'))
export const NEEDS = ['maps', 'posterTools']

export const GROUPS = [
  {
    id: 'renters',
    audience: 'renter',
    title: 'For renters and buyers',
    text: 'From the first idea to the tour.',
    items: [
      {
        // api/_chat-tools.js: search_cuna_listings.
        id: 'find', icon: 'search', flag: 'CHAT_ENABLED',
        title: 'Find a home by describing it',
        text: 'Say what you want in your own words and Cuna searches the homes listed on Cuna.',
        prompt: '2 bed under $4,000 near the L',
      },
      {
        // api/_chat-tools.js: web_search and show_web_listings. The server
        // decides (AI_WEB_SEARCH_ENABLED), so the sentence says "can".
        id: 'web', icon: 'globe', flag: 'CHAT_ENABLED',
        title: 'Look beyond Cuna',
        text: 'When Cuna has no match, it can look on the web and show what it finds as link cards.',
      },
      {
        // api/_chat-tools.js: neighborhood_facts with criteria.
        id: 'compare', icon: 'scale', flag: 'CHAT_ENABLED',
        title: 'Compare neighborhoods',
        text: 'Give Cuna a budget, a size and where you need to get to, and it suggests neighborhoods that fit, with the source of every figure.',
        prompt: 'Which neighborhoods fit a $3,500 budget and a Midtown commute?',
      },
      {
        // src/pages/Neighborhoods.jsx and Neighborhood.jsx (public).
        id: 'hoods', icon: 'pin',
        title: 'Read up on a neighborhood',
        text: 'Subway lines, public schools, hospitals and recorded sales for New York City neighborhoods, from public records.',
        prompt: 'What do one-bedrooms rent for in Astoria?',
        link: { to: '/neighborhoods', label: 'See neighborhoods', open: true },
      },
      {
        // /new-to-ny: the chat when it is on, the quiz otherwise (src/main.jsx).
        id: 'new', icon: 'compass',
        title: 'New to New York?',
        text: 'Share your budget and where you need to get to, and get a short list of neighborhoods to start with.',
        prompt: "I'm new to New York, where should I look?",
        link: { to: '/new-to-ny', label: 'Start here', open: true },
      },
      {
        // The floating Ask Cuna panel on /listing/:id (listingContext in api/_chat-tools.js).
        id: 'listing', icon: 'home', flag: 'CHAT_ENABLED',
        title: 'Ask about a listing',
        text: 'Open a home on Cuna and ask about the price, the fees, pets or the subway. Cuna answers from what the listing says.',
      },
      {
        // src/pages/Feed.jsx and src/components/FilterSheet.jsx: filters, Rent or Buy.
        id: 'browse', icon: 'list',
        title: 'Browse and filter',
        text: 'Filter by price, bedrooms, pets and amenities, and switch between Rent and Buy.',
        link: { to: '/feed', label: 'Browse homes' },
      },
      {
        // src/components/FeedMap.jsx: pins and the draw-your-own-area mode.
        id: 'map', icon: 'map', needs: 'maps',
        title: 'Search on the map',
        text: 'See homes on a map, or draw your own area and search inside it.',
        link: { to: '/feed?map=1', label: 'Open the map' },
      },
      {
        // src/lib/swipes.js and src/pages/SwipeHistory.jsx.
        id: 'save', icon: 'heart',
        title: 'Save homes you like',
        text: 'Tap the heart and the home waits for you in Saved. The agent sees a count of saves, never who saved.',
        link: { to: '/history', label: 'Open Saved' },
      },
      {
        // src/lib/savedSearches.js; propose_action save_search in the chat.
        id: 'alerts', icon: 'bell',
        title: 'Get alerts for new matches',
        text: 'Save a search and Cuna tells you when a matching home is posted.',
        prompt: 'Tell me when a 1 bed under $3,200 in Astoria is posted',
        link: { to: '/alerts', label: 'Open Alerts' },
      },
      {
        // src/components/RequestTour.jsx and AskQuestion.jsx.
        id: 'tour', icon: 'calendar',
        title: 'Request a tour or ask a question',
        text: 'Pick the times that work for you. Cuna sends your request to the agent of a Cuna listing, who replies to you directly.',
      },
      {
        // src/lib/messaging.js, src/pages/Inbox.jsx.
        id: 'message', icon: 'message', flag: 'MESSAGING_ON',
        title: 'Message the agent',
        text: 'Write to the agent of a Cuna listing and keep the whole conversation in Messages.',
        link: { to: '/inbox', label: 'Open Messages' },
      },
      {
        // src/pages/Market.jsx (public).
        id: 'market', icon: 'chart',
        title: 'Check the market',
        text: 'Median sale prices and sale counts by neighborhood, from New York City public records.',
        link: { to: '/market', label: 'See the market', open: true },
      },
    ],
  },
  {
    id: 'posters',
    audience: 'poster',
    title: 'For agents and owners',
    text: 'List a home and hear from the people looking for it.',
    items: [
      {
        // src/pages/PostListing.jsx and BulkUpload.jsx.
        id: 'post', icon: 'plus',
        title: 'Post for free',
        text: 'List rentals and homes for sale at no cost, one at a time or from a spreadsheet.',
        link: { to: '/post-listing', label: 'Post a listing' },
      },
      {
        // fill_from_notes in the chat; src/components/FillFromNotes.jsx without it.
        id: 'notes', icon: 'file', flag: 'AI_ENABLED', needs: 'posterTools',
        title: 'Fill a listing from your notes',
        text: 'Paste your notes and Cuna fills in the form with only what the notes say. Nothing is posted until you post it.',
        prompt: 'Fill a listing from my notes:\n',
      },
      {
        // draft_description in the chat.
        id: 'draft', icon: 'pen', flag: 'CHAT_ENABLED',
        title: 'Draft a description',
        text: 'Give Cuna the facts about a home and it drafts a description you can copy and edit.',
        prompt: 'Draft a description for a 2 bed, 1 bath rental in Astoria with a dishwasher',
      },
      {
        // listing_checkup in the chat; src/lib/listingCheckup.js.
        id: 'checkup', icon: 'check', flag: 'AI_ENABLED', needs: 'posterTools',
        title: 'Check a listing',
        text: 'Cuna points out what is missing or weak in one of your listings: photos, fees, price against the area, wording.',
        prompt: 'Check one of my listings',
      },
      {
        // posting_help in the chat (src/lib/helpContent.js and the posting rules).
        id: 'rules', icon: 'help', flag: 'CHAT_ENABLED',
        title: 'Ask how posting works',
        text: 'Questions about fees, photos or statuses get answers from Cuna’s Help page and posting rules.',
        prompt: 'Which fees do I have to disclose on a rental?',
      },
      {
        // src/pages/Leads.jsx; api/send-inquiry.js sends the email.
        id: 'leads', icon: 'inbox',
        title: 'Leads in one place',
        text: 'Tour requests and questions reach you by email and sit in Leads with a status you set.',
        link: { to: '/leads', label: 'Open Leads' },
      },
      {
        // src/pages/Inbox.jsx.
        id: 'reply', icon: 'message', flag: 'MESSAGING_ON',
        title: 'Reply to messages',
        text: 'When someone writes to you about a listing, the conversation is in Messages.',
        link: { to: '/inbox', label: 'Open Messages' },
      },
      {
        // src/pages/Demand.jsx.
        id: 'demand', icon: 'chart',
        title: 'See what people are looking for',
        text: 'Counts of the searches people have saved on Cuna, by neighborhood, bedrooms and budget. Nothing says who is searching.',
        link: { to: '/demand', label: 'Open Demand' },
      },
      {
        // Posters cannot publish until verified (a database trigger); /admin approves.
        id: 'checked', icon: 'shield',
        title: 'Checked once',
        text: 'Cuna checks your license or property record against public data, and a person approves the account before a listing can go live.',
      },
    ],
  },
]

// Honest limits. `flag` works the same way as on an item.
export const LIMITS = [
  { id: 'ai', flag: 'AI_ENABLED', text: 'Cuna is an AI and can be wrong. Check details before you rely on them.' },
  { id: 'tours', text: 'Cuna does not schedule tours itself. It sends your request to the agent, and the agent confirms a time with you.' },
  { id: 'likes', text: 'A like is a private save. It does not contact anyone.' },
  { id: 'web', flag: 'CHAT_ENABLED', text: 'Homes found on the web are not verified by Cuna. Confirm a home is real and available, and never send money before you have seen it.' },
  { id: 'fees', text: 'Every Cuna listing discloses its fees, and there is no tenant-paid broker fee on Cuna listings.' },
]

// The section for people who list homes, as a signed-out visitor or a
// renter sees it (a poster gets the links on the items instead).
export const POSTER_CTA = {
  create: { to: '/register/pro', label: 'Create a free poster account' },
  learn: { to: '/for-brokers', label: 'How posting works' },
}

// The closing call to action, by who is looking.
//   visitor / renter with the chat on, with it off, and a poster.
export const CLOSING = {
  visitor: {
    title: 'Ready when you are',
    text: 'Tell Cuna what you are looking for. It is free for renters and buyers.',
    primary: { to: '/ask', label: 'Ask Cuna' },
    secondary: { to: '/register', label: 'Create a free account' },
  },
  visitorClassic: {
    title: 'Ready when you are',
    text: 'Cuna is free for renters and buyers.',
    primary: { to: '/register', label: 'Create a free account' },
    secondary: { to: '/new-to-ny', label: 'Find your neighborhood' },
  },
  renter: {
    title: 'Ready when you are',
    text: 'Tell Cuna what you are looking for and see what it finds.',
    primary: { to: '/ask', label: 'Ask Cuna' },
    secondary: { to: '/feed', label: 'Browse homes' },
  },
  renterClassic: {
    title: 'Ready when you are',
    text: 'Set your filters and see what is on Cuna today.',
    primary: { to: '/feed', label: 'Browse homes' },
    secondary: { to: '/history', label: 'Open Saved' },
  },
  poster: {
    title: 'Ready to post?',
    text: 'A listing takes a few minutes, and posting is free.',
    primary: { to: '/post-listing', label: 'Post a listing' },
    secondary: { to: '/dashboard', label: 'Open Dashboard' },
  },
}

export function closingFor(role, chatOn) {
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
// person with no role yet) is treated as someone looking for a home.
export function isAudience(group, role) {
  return group.audience === 'poster' ? role === 'poster' : role !== 'poster'
}

// Example prompts only make sense with the chat on, for the people the
// group is for: the chat gives a poster the posting tools and everyone else
// the search tools (toolsFor() in api/_chat-tools.js).
export function showsPrompt(item, group, { role, chatOn } = {}) {
  return Boolean(item.prompt) && Boolean(chatOn) && isAudience(group, role)
}

// A link to a screen: public pages for everyone; the rest only for a
// signed-in person of the group's kind.
export function showsLink(item, group, { role } = {}) {
  if (!item.link) return false
  if (item.link.open) return true
  return group.audience === 'poster' ? role === 'poster' : role === 'renter'
}

// "Fill a listing from my notes:\n" reads "Fill a listing from my notes…".
export function promptLabel(prompt) {
  return String(prompt || '').replace(/:\n$/, '…')
}
export function fillsOnly(prompt) {
  return String(prompt || '').endsWith('\n')
}
