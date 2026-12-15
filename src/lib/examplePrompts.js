// Example prompts for the empty chat, in groups. Plain data: no React, no
// import.meta.env, no icons (an `icon` is a key that
// src/components/chat/ExamplePrompts.jsx turns into a picture), so
// tests/what-cuna-does.test.mjs can read it.
//
// Every prompt is something the chat really handles (api/_chat-tools.js):
//   search_cuna_listings   homes on Cuna by price, size, area, subway line,
//                          pets and amenities, to rent or to buy
//   neighborhood_facts     rents, recorded sales, subway lines, and
//                          neighborhoods ranked by budget, size and commute
//   propose_action         save a search (an alert), save a home, a tour
//                          request: renters and visitors only
//   posting_help, fill_from_notes, draft_description, listing_checkup
//                          posters only
// The chat gives a poster the posting tools and everyone else the search
// and save tools (toolsFor()), so the "For agents and owners" group is for
// posters only, and a prompt marked `seeker` is left out for a poster (the
// whole "Tours and alerts" group, since every prompt in it is one).
//
// Rules: under 80 characters, no two the same, nothing about who lives
// anywhere or who a home suits. A prompt ending in "\n" fills the message
// box instead of sending, because the person has to add to it
// (ChatView.pick() follows the same rule).
//
// A prompt marked `outside` needs messages to agents on other sites (the
// found_elsewhere tool, behind OUTSIDE_ON in src/lib/outside.js). It is
// left out unless groupsFor() is told that switch is on, because with it
// off Cuna cannot do this. Such a prompt may carry a `label`: the words on
// the card, when they differ from the `text` that is sent.
//
// The older flat lists (STARTERS in src/lib/chat.js) are still used where
// the chat opens about one listing and on /new-to-ny.

import { FOUND_ELSEWHERE_LINE, FOUND_ELSEWHERE_STARTER } from './chatNotes.js'

export const FILL_FROM_NOTES = 'Fill a listing from my notes:\n'

export const PROMPT_GROUPS = [
  {
    id: 'find', label: 'Find a home', icon: 'search',
    prompts: [
      { text: '2 bed under $4,000 near the L' },
      { text: 'Rentals that allow cats and have a dishwasher' },
      { text: 'Homes for sale under $800,000 in Brooklyn' },
      { text: 'Where can I rent a studio for under $2,500?' },
    ],
  },
  {
    id: 'explore', label: 'Explore neighborhoods', icon: 'pin',
    prompts: [
      { text: 'What do one-bedrooms rent for in Astoria?' },
      { text: 'Which subway lines run through Bushwick?' },
      { text: 'Compare Astoria and Park Slope for renting a one-bedroom' },
      { text: 'What have homes sold for in Park Slope?' },
    ],
  },
  {
    id: 'moving', label: 'Moving to New York', icon: 'compass',
    prompts: [
      { text: "I'm new to New York, where should I look?" },
      { text: 'I start a job near Grand Central. Where should I look?' },
      { text: 'Which neighborhoods fit a $3,500 budget and a Midtown commute?' },
    ],
  },
  {
    // propose_action: a tour request and a saved search are cards the
    // person confirms. found_elsewhere (only with outside messaging on):
    // the person names a home they found on another site, and a card they
    // confirm reaches its agent. Nothing here sends by itself.
    id: 'tours', label: 'Tours and alerts', icon: 'calendar',
    prompts: [
      { text: 'Show me 2 beds in Bushwick and help me request a tour', seeker: true },
      { text: 'Tell me when a 1 bed under $3,200 in Astoria is posted', seeker: true },
      { text: 'Save a search for studios under $2,500 in Harlem', seeker: true },
      { text: FOUND_ELSEWHERE_STARTER, label: FOUND_ELSEWHERE_LINE, seeker: true, outside: true },
    ],
  },
  {
    id: 'posting', label: 'For agents and owners', icon: 'building', poster: true,
    prompts: [
      { text: FILL_FROM_NOTES },
      { text: 'Which fees do I have to disclose on a rental?' },
      { text: 'Check one of my listings' },
      { text: 'Draft a description for a 2 bed, 1 bath rental in Astoria with a dishwasher' },
    ],
  },
]

export const PROMPTS_LABEL = 'Things to ask'
export const MORE_LINK = { to: '/what-cuna-does', label: 'What can Cuna do?' }

// The groups one person sees, in order: four each. A poster gets their
// own group first, then the three search groups. Everyone else gets the
// three search groups and "Tours and alerts". `outside` is the browser's
// outside-messaging switch (OUTSIDE_ON); a prompt that needs it is left
// out unless it is exactly true.
export function groupsFor(role, { outside = false } = {}) {
  const poster = role === 'poster'
  const list = PROMPT_GROUPS
    .filter(g => poster || !g.poster)
    .map(g => ({ ...g, prompts: g.prompts.filter(p => !(poster && p.seeker) && !(p.outside && outside !== true)) }))
    .filter(g => g.prompts.length > 0)
  return poster ? [...list.filter(g => g.poster), ...list.filter(g => !g.poster)] : list
}

export function defaultGroup(role, opts) {
  return groupsFor(role, opts)[0]?.id || null
}

// The tabs are one row: Left and Right move along it and wrap, Home and
// End jump to the ends. Returns the tab to move to, or null for a key the
// tabs leave alone (Up and Down still scroll the page).
export function tabForKey(key, index, count) {
  if (!(count > 0)) return null
  if (key === 'ArrowRight') return (index + 1) % count
  if (key === 'ArrowLeft') return (index - 1 + count) % count
  if (key === 'Home') return 0
  if (key === 'End') return count - 1
  return null
}

// "Fill a listing from my notes:\n" reads "Fill a listing from my notes…".
export function promptLabel(text) {
  return String(text || '').replace(/:\n$/, '…')
}
// The words on a prompt's card: its own label when it has one.
export function cardLabel(prompt) {
  return prompt?.label || promptLabel(prompt?.text)
}
