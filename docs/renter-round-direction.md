# Renter round: direction for the four builders

Written 2026-12-17 on branch `feature/renter-round` (cut from main b549b6e). This is the single brief for tonight's four builders: LANDING, NAV, FLOW, CHAT. It covers Round 1 items 1 to 9 and sections C1 and C2 of `docs/site-audit-2026-12.md`, plus the small wording and layout leftovers. Item 10 (saving a web link) is out: it needs SQL. Nothing here needs SQL, a new route file, or a new table.

Where the audit says "Cuna is new, so most of what you see comes from other sites", ignore it. The owner's direction: design for a site that has homes, lead with higher-end rentals, and make the empty case graceful and quiet. No sentence on any page apologises for Cuna being new.

House rules for every word written tonight: plain and specific, in the voice of `src/lib/helpContent.js`. No em dashes, no exclamation marks. Facts about homes only (doorman, views, outdoor space, finishes, full-service building). Never who a home or area suits, never "exclusive", "safe", "family", "young professionals". Cuna is never a broker or an agent. The assistant is "Cuna", the entry is "Ask Cuna". Do not edit `src/lib/fairHousing.js`, SentenceGate, or the dollar check.

All copy in this file was run through `scanDescription()` and `scanAssistantOutput()` and passed.

---

## 1. The look

One idea per screen, one solid button per screen, a lot of space, large quiet serif type, almost no boxes.

**Type (tokens only)**

| Use | Token |
|---|---|
| Front page headline | `--font-display`, `clamp(var(--text-3xl), 6vw, var(--text-5xl))`, weight 500, `--leading-display` |
| Section heading | `--font-display`, `clamp(var(--text-2xl), 3.6vw, var(--text-3xl))`, weight 500, left aligned |
| The one sentence under a headline | `--font-body`, `--text-lg`, `--leading-normal` |
| Body | `--text-md` |
| Small print, sources, quiet notes | `--text-sm`, `--text-muted` |
| A big list of names (neighborhoods) | `--font-display`, `--text-xl` |

No uppercase, no letter-spacing, no small label above any headline, anywhere a renter reads. (Table headers on poster and admin screens are not ours tonight.)

**Space**

- Between sections: `--space-10` on a desktop, `--space-8` on a phone.
- Heading to its content: `--space-6`. Between rows of a plain list: `--space-4`.
- Page gutter: `--space-5` on a phone, `--space-7` from 860px.
- Content is at most `--page-max` wide. A paragraph is at most `--measure` wide.

**What a section is**

A serif heading on the left, then plain text or a plain list on the page background. Sections are separated by space, not by a border, a band, or a card. The rule for boxes, site-wide: **a card is a home, a message, or a form. Everything else is text on the page.**

**Controls**

- Tap targets are at least `--control-h` (44px). The front page box, its send button, and the main button of an empty screen use `--control-h-lg`.
- One solid (primary) button per screen. Everything else is outlined or a text link.

**Removed, site-wide**

- Sparkle icons: `NavIcon.jsx` (`ask`), `AiLabel.jsx`, the "New" chip in `ListingChips.jsx`, `DraftDescription.jsx`, `WhatCunaDoes.jsx`. Ask Cuna's icon is the round "c" mark (`.ck-mark`). The "New" chip has no icon.
- Small capital labels above headlines: `.lp-eyebrow`, `.ck-eyebrow`, `.wcd-eyebrow`, and the uppercase styling of `.sn-heading`, `.ck-group-label`, `.ck-prompts-label`, `.wcd-try-label` (these become sentence case, `--text-sm`, `--text-muted`).
- "How it works" three-step block, the numbered circles, the icon-in-a-tinted-square grids (`.lp-icon`, `.lp-num`, `.lp-tile`).
- The dark rounded "for brokers" box and the white "Why Cuna" band.
- The looping example chat, with its made-up home and Verified badge (see section 2).
- The gradient on the example photo. No gradient is added anywhere.
- The yellow warning box under web results (see section 6).
- The bell on a renter's phone (see section 3).

**New tokens (LANDING adds them to `src/styles/tokens.css`)**

```
--text-4xl: 48px;
--text-5xl: 64px;
--leading-display: 1.05;
--space-9: 72px;
--space-10: 96px;
--radius-2xl: 28px;
--control-h-lg: 52px;
--page-max: 1120px;
--measure: 560px;
--color-inverse: var(--charcoal);
--color-on-inverse: var(--white);
--color-on-inverse-muted: var(--warm-gray-light);
--color-scrim: rgba(44, 36, 32, 0.55);
```

`--color-on-inverse-muted` on `--color-inverse` is about 8:1. LANDING adds a contrast check for it in `tests/landing.test.mjs`. Page CSS never contains a hex, an rgb(), or a size that has a token.

---

## 2. The front page, top to bottom

Files: `src/pages/Landing.jsx`, `src/lib/landingContent.js`, `src/styles/landing.css`, `scripts/prerender-static.mjs`. The static page and the React page are written from the same `landingContent.js` and must show the same words in the same order.

**The example chat is removed.** `src/components/landing/ChatDemo.jsx`, `src/lib/landingDemo.js`, the `lp-demo-*` CSS and the demo tests are deleted. Reason: a demo with a made-up Cuna home is the thing the owner asked to remove, and a demo that says "nothing on Cuna yet" makes the empty case the centrepiece. The real box is one tap away and the featured row shows real homes. This settles audit item 5.

### 0. Header (`PublicHeader`)

Logo. On the right: "For brokers" (wide screens only), "Sign in", "Sign up free". "Sign up free" is an outlined button here, so the send button in the box is the only solid button on the first screen.

### 1. Hero

Full width, at least `min(78dvh, 720px)` tall. Background is the colour field `--color-inverse` with `--color-on-inverse` type. Content sits in one left-aligned column, `--measure` wide for the text and up to 640px for the box, centred on a phone.

| Piece | Copy |
|---|---|
| Headline (the one `<h1>`) | Tell Cuna what you want. It searches New York for you. |
| The one sentence | Rentals and homes for sale, from Cuna's listings and across the web, with no account needed to start. |
| Box placeholder | What are you looking for? |
| Small print (one line) | Cuna is an AI and can be wrong. It recommends homes from Cuna and the web. **More** |
| Example searches (buttons, no visible label; the group's aria-label is "Example searches") | 2 bed with a doorman in Tribeca |
| | 3 bed in a full-service building on the Upper West Side |
| | 1 bed with outdoor space in the West Village under $7,000 |
| | 2 bed condo for sale in Brooklyn Heights |
| Shown only when a chat is under way | Continue your chat |

- The small print is `CHAT_SMALL_PRINT` from `src/lib/chat.js`, imported, not retyped. "More" opens a `Sheet` listing `CHAT_FULL_PRINT` (the three full lines, verbatim), exactly as the chat does. The two bold `ck-legal` lines go.
- The "What can Cuna do?" link leaves the hero. It stays in the footer.
- The box still calls `chat.send(v)` then `navigate('/ask')`.
- The browser tab title and meta description keep "Your AI home-finder for New York City" (`LANDING.title` is unchanged). New description: "Cuna is your AI home-finder for New York City. Say what you want. Cuna searches its listings and the web and helps you reach the agent."

With Ask Cuna switched off (`heroCopy(false)`): no label; headline "Find your home in New York City"; sentence "Rentals and homes for sale from agents and owners Cuna has checked, with every fee on the page."; buttons "Find your neighborhood" (solid) and "Create a free account" (outlined). No AI, chat or web claim, as the test requires.

**The photo slot.** One constant list in `src/lib/landingContent.js`, empty tonight:

```js
// The owner's own or licensed photos only. Files live in public/photos/.
// Never a link to another site, never a stock or generated image.
// { src: '/photos/<file>', alt: '<what is in the picture>', slot: 'hero' | 'band', caption?: '<a fact about the place>' }
export const LANDING_PHOTOS = []
```

- Empty (tonight): the hero is the colour field. No placeholder, no icon, no grey box. The page looks finished.
- Filled: the first `slot: 'hero'` photo covers the hero (`object-fit: cover`), under a `--color-scrim` layer so the type keeps its contrast. Up to three `slot: 'band'` photos each render as a full-width picture (21:9 on a desktop, 4:3 on a phone) between section 2 and section 3, with the optional caption in small print under it.
- A test checks every entry: `src` starts with `/photos/`, the file exists in `public/photos/`, `alt` is not empty, and any caption passes the fair-housing scan.

### 2. Featured homes

Heading: **On Cuna now**

- Cuna's own listings where `status = 'active'` and `listing_type = 'rent'`, highest rent first, six at most. One anonymous read in a new `src/lib/featured.js` (the same narrow columns as `fetchListingsIn` in `src/lib/neighborhoodPage.js`, plus `months_free` and `lease_term_months` if that read has them). No new SQL.
- Drawn with the shared `ListingCard` through `src/components/public/HomesGrid.jsx` (import only, do not edit it). Each card opens `/listing/:id`.
- When the read returns no rows, fails, or is still loading: the whole section, heading included, renders nothing. No fake home, no skeleton, no "coming soon".
- Sales never fill this row. Not in the static page (it is live data).

### 3. What you can count on

Heading: **What you can count on**. Four plain lines, no icons, no titles, no boxes:

1. Every result links to where it came from.
2. No tenant-paid broker fee on any Cuna listing, and every other fee is on the page.
3. Agents and owners are checked against public license or property records, and a person approves each one.
4. Neighborhood numbers come from city records, and each says which.

With the chat off, line 1 becomes: "Homes and neighborhood facts in one place." `honestLine()` and `howSteps()` are deleted.

### 4. Neighborhoods

Heading: **Explore by neighborhood**
Sentence: Subway lines, public schools and recorded sales, from city records.

A plain list of links in columns (four on a desktop, two on a phone): the name in the serif, the borough in small print beside it. No boxes. Last link: "All neighborhoods". `GRID_SLUGS` is not changed (it is spread across the boroughs on purpose).

### 5. For agents and owners

One plain row, no box, no label:

- Heading: **Post free. Leads land in your inbox.**
- Sentence: Every fee is shown up front, and tour requests and questions reach you by email.
- Link (outlined button): See what people are looking for

`/for-brokers` loses its small capital label too. Nothing else on that page changes tonight.

### 6. Footer

Unchanged links. One added line above them: "Questions? A person reads hello@hellocuna.com."

---

## 3. Navigation

Every list and rule stays in `src/lib/nav.js`. Bar heights do not change, so the floating button and the install card need no change. (The "HIGH path lists" named in CLAUDE.md do not exist in the code; NAV removes that sentence.)

### The lists

**Renter, phone tabs**

| Flags | Tabs |
|---|---|
| Chat on | Ask Cuna · Browse · Saved · Inbox |
| Chat off | Browse · Saved · Inbox |

Messaging on or off makes no difference to a renter's tabs. Profile is not a tab.

**Renter, desktop sidebar:** Ask Cuna (a plain link, styled as the first item) · Browse · Saved · Inbox · (Admin, admins only, last). Then the "Chats" list, with a small pencil button "New chat" beside its heading. At the bottom: Profile · Help. Small print under that: Terms · Privacy. Gone for renters: Map, Alerts, "New chat" as a main item, the "What can Cuna do?" footer item (still linked from Profile, Help and under the chat's example prompts), and the Neighborhoods and Market small-print links (Browse gets an "Explore neighborhoods" row).

**Poster: unchanged.** Phone tabs: Dashboard · Listings · Messages (messaging on) · Post · Profile. Sidebar: Dashboard · Listings · Post a listing · Leads · Messages · Alerts · Team · Demand · Bulk upload · Profile · Ask Cuna · (Admin). Footer: What can Cuna do? · Help. Small print: Neighborhoods · Market · Terms · Privacy. A poster keeps the bell on a phone.

**Signed out:** no tab bar and no sidebar, as today. Header: logo, "List a property" (wide), "Sign in", "Sign up free". The floating Ask Cuna button as today.

### nav.js changes

- `DEST.inbox = { key: 'inbox', label: 'Inbox', path: '/inbox', icon: 'inbox', count: 'inbox' }`. `DEST.messages` ("Messages") stays for posters. `DEST.map` is removed (`ROUTES.map` stays; Browse's own List / Map button uses it).
- `tabItems()`: renter is `pick(chat && 'ask', 'browse', 'saved', 'inbox')`.
- `sideItems()`: renter is `pick(chat && 'ask', 'browse', 'saved', 'inbox', isAdmin && 'admin')` with `primary: true` on Ask Cuna. The `maps` argument goes.
- `footerItems(role)`: renter gets Profile, Help. Anyone else as today.
- `legalLinks(role)` replaces the `LEGAL_LINKS` constant.
- `inboxCount({ messages, outside, alerts })`: the three numbers added, never below zero.
- `inboxSections({ messaging })`: `['messages', 'updates']` with messaging on, `['updates']` with it off.
- `isActive()`: Browse is lit on `/feed` (with or without `?map=1`), `/listing/…`, `/building/…`, `/agent/…`, `/neighborhoods…` and `/market`. Inbox is lit on `/inbox`, `/inbox/…` and `/alerts`. Ask Cuna on `/ask`, `/new-to-ny`, `/what-cuna-does`. Saved on `/history`. Profile (posters) on `/profile` and `/application`.

### Profile button

On a renter's phone, `PageHeader` shows a round Profile button (the `User` icon, label "Profile", 44px) at the far right, where the bell was. Not on `/profile` itself. The chat's own top bar (`ChatShell.jsx`) gets the same button in place of the bell. Written inside those two files with `IconButton`: no new module (the page tests stub modules by name).

`Profile.jsx` gets a back arrow on a renter's phone, and loses its saved-searches card (now in Saved) and its chat-history card (now in the Chats list). The `profile-privacy` tip anchor stays where it is.

### Saved (`/history`)

Two parts, one `Segmented`: **Homes** and **Searches**.

- Homes: saved homes, as today.
- Searches: `SavedSearchesCard` (the existing component, unchanged).
- "Homes you hid (3)" is a quiet text link at the bottom of Homes. It opens the hidden list with "Back to saved homes" above it. The `saved-hidden` tip anchor moves from the old "Hidden" tab onto this link, in the same file.
- Header subtitle: "Homes and searches you saved".

### Inbox (`/inbox`)

For a renter the page title is "Inbox". Sections tonight:

| Section | What it holds |
|---|---|
| **Messages** | Conversations with agents, exactly as today (both kinds, newest first). Only with messaging on. |
| **Updates** | Today's alerts: the rows of `notifications`, with "Mark all read". |

"Requests" is not built tonight (Round 2 item 7 may need a database rule). No empty third section is drawn.

- With messaging on: a `Segmented` "Messages / Updates" above the list, each label followed by its own unread count when above zero. It opens on Messages, or on Updates when only updates are unread. `/inbox?tab=updates` opens Updates.
- **With messaging off:** the Inbox tab is still there. The page shows Updates only, with no switch and no mention of messages. This is the simplest honest behaviour: the tab never disappears, and it never names a feature that is off.
- `/alerts` for a renter redirects to `/inbox?tab=updates`, so old links and emails still land. A poster's `/alerts` page and `/inbox` (Messages only) are unchanged.
- The updates list is one new component, `src/components/inbox/UpdatesList.jsx`, used by `Inbox.jsx` and by the poster's `Alerts.jsx`.
- The back arrow inside a conversation uses the shared `useBack('/inbox')` rule, so it really goes back.

### The unread rule

One number, on the Inbox tab and the Inbox sidebar item:

`useUnreadMessages(user.id) + useOutsideUnread(user.id) + useAlertsCount(user.id)`

That is `my_unread_conversations()`, the outside-agent conversations, and the unread `notifications` count, added in the browser by `inboxCount()`. No new database function. Messages still never go into `notifications`. `my_message_bell()` is still what the poster's bell uses. With messaging off the first two are zero, so the number is the unread updates.

---

## 4. Dead ends: new copy and next step

"Ask Cuna" buttons show only with the chat on. Where a second choice is given for chat off, it is listed.

| # | Where | New copy | Buttons |
|---|---|---|---|
| 1 | Browse, nothing listed, no filters (`Feed.jsx`) | Title: "No rentals to show right now" (Buy: "No homes for sale to show right now"). Text: "Ask Cuna and it will look on other sites for you. Save a search to hear when one is posted here." | **Ask Cuna** (solid), "Save a search". Chat off: **Save a search**, "Explore neighborhoods". |
| 2 | Browse, filters on, nothing matches | Title: "No homes match these filters". Text: "Widen the price or add neighborhoods. Or save this search and Cuna will tell you when one is posted." | **Clear filters**, "Save this search" |
| 3 | End of the Browse list, no filters | "That is every home on Cuna for now. Ask Cuna to look on other sites." ("Ask Cuna" is a link to `/ask`.) With filters: unchanged. | |
| 4 | Top of Browse (new row) | "Explore neighborhoods" as one quiet text link under the filter bar, to `/neighborhoods`. | |
| 5 | Neighborhood with no homes, signed out (`Neighborhood.jsx`) | Title: "Nothing in Astoria on Cuna right now". Text: "Cuna can look on other sites for you." The sentence "Other neighborhoods have some." is deleted. | **Ask Cuna to look in Astoria** (sends "Homes for rent in Astoria" and opens `/ask`). Chat off: "All neighborhoods". |
| 6 | Neighborhood with no homes, renter | Same title. Text: "Ask Cuna to look on other sites, or save a search to hear when one is posted here." | **Ask Cuna to look in Astoria**, "Save a search" (opens Browse with this neighborhood selected) |
| 7 | Neighborhood, "See all N in Browse" | Opens Browse with this neighborhood selected (`/feed?hood=<id>`, read once by `Feed.jsx` into the filters, then removed from the address). | |
| 8 | A listing that is gone (`ListingDetail.jsx`) | Title: "This listing is no longer available". Text: "It may have been rented, sold or taken down." | **Find similar with Ask Cuna** (`/ask`), "Explore neighborhoods". A renter's second button is "Browse homes". "Go to Cuna" goes. |
| 9 | A listing that did not load | Unchanged text. Second button "Go to Cuna" becomes "Go home" (`homePath`). | |
| 10 | A mistyped link (new `src/pages/NotFound.jsx`, route `*`) | Title: "We could not find that page". Text: "The link may be mistyped, or the page may have moved." | **Ask Cuna**, "Go to the front page" (signed in: "Go home"). `/index.html` and `/app.html` still redirect to `/`; `/swipe` and `/matches` keep their redirects. |
| 11 | Out of questions, visitor (`LIMIT_MESSAGES.ip`) | "You've used today's free questions. They reset at midnight. A free account gets a larger daily allowance." | **Create a free account** (was "Sign in for more", in `ChatView.jsx` and `UsageRing.jsx`), "Explore neighborhoods" |
| 12 | Out of questions, signed in (`LIMIT_MESSAGES.user`, `AiUsage.jsx`) | "You've used today's questions. They reset at midnight. Browse, saved homes and tour requests still work." | "Browse homes" |
| 13 | Ask Cuna paused for everyone (`LIMIT_MESSAGES.global`) | "Ask Cuna is paused for today and will be back at midnight. Everything else on Cuna still works." | as today |
| 14 | Inbox, no messages (renter) | Title: "No messages yet". Text: "When you message an agent about a home on Cuna, the conversation shows here." | **Ask Cuna**. Chat off: **Browse homes**. |
| 15 | Inbox, no updates | Title: "No updates yet". Text: "Save a home and you will hear here when its price, fees or dates change. Save a search to hear about new matches." | **Browse homes** |
| 16 | Saved, no homes | Title: "No saved homes yet". Text: "Tap the heart on a home and it waits for you here." | **Browse homes**, "Ask Cuna" |
| 17 | Saved, no searches | Title: "No saved searches yet". Text: "Save a search and Cuna tells you when a match is posted." | **Browse homes** |
| 18 | Header button, signed out | "Get started" becomes "Sign up free" (`PublicHeader.jsx`, `Landing.jsx`). | |
| 19 | Sign-up page (`Register.jsx`) | Title: "Create your account". Line: "Free for renters and buyers. Takes a minute." Toast after sign-up: "You're in." | |
| 20 | Sign-in page (`Login.jsx`) | Title: "Sign in". Line: "Pick up where you left off." | |
| 21 | Empty Ask Cuna (`ChatView.jsx`, `AskCuna.jsx`) | No "Ask Cuna" label above the greeting. Greeting: "Where would you like to live?" on `/ask` too (was "Find the space where you belong"; one line to put back if the owner wants it). Under it: "Say it in your own words. Cuna searches its listings and the web." | |
| 22 | Tips (`tips.js`) | `feed-rent-buy`: "Rent or Buy. Switch any time." `feed-hide`: "Hide takes a home out of Browse. It is in this menu." `inbox-share-contact`: "To talk by phone or email, share your contact info from this menu. You pick what is sent." `post-fill-notes`: "Paste your notes and Cuna fills in the form. It uses only what your notes say, and nothing is posted until you say so." | |
| 23 | Welcome tour, first renter screen (`tourContent.js`) | Title unchanged ("Meet Cuna, your AI home-finder"). Text: "Tell Cuna what you want in plain words, like "2 bed with a doorman in Tribeca". Cuna does the searching for you." | |

Not changed tonight: the "after a tour request" screen (audit C2 row 15). `RequestTour.jsx` and `AskQuestion.jsx` belong to the lead-email job, and "See my requests" needs Round 2 item 7.

---

## 5. Signing up keeps your place

Step by step, for a visitor who taps something that needs an account:

1. **The tap.** Every signed-out action button (Confirm on a chat card, "Create a free account" in the chat, Save, Request a tour, Ask a question, Message on a listing, the out-of-questions button) goes to `/register?next=<the page they are on>`, not `/login`. A protected address opened directly (`/feed`, `/history`) still goes to `/login?next=…` as today.
2. **Someone who has an account.** `Register.jsx` checks a small flag in this browser, `cuna_has_account` (set by `AuthContext` whenever a session exists). When it is set, `/register?next=…` forwards to `/login?next=…`. The "Already have an account? Sign in" link on the sign-up page now carries `next` too (today it drops it).
3. **What was tapped is remembered.** New pure file `src/lib/keepPlace.js` (FLOW): `rememberTap(storage, { path, action, id })`, `takeTap(storage, path)`, `rememberReturn(storage, path)`, `takeReturn(storage)`. One localStorage key, `cuna_keep_place`. An entry is used once and ignored after 24 hours. It holds a path and one word (`tour`, `save`, `question`, `message`), never anything typed.
4. **The chat is carried.** When a visitor with a chat arrives on `/login`, `/register` or `/auth/confirm`, `ChatContext` copies the tab's chat into localStorage (`cuna_chat_carry`: the last 60 finished messages and the time). Pure logic in a new `src/lib/chatCarry.js` (CHAT). `loadTabChat()` reads the tab's copy first and falls back to the carried copy when it is under 24 hours old. The carried copy is deleted when the chat has been added to the account, when the person taps "New chat", when it is older than 24 hours, and on account deletion. Whether the chat panel was open is carried with it (today that is a tab-only flag).
5. **Check your email.** When `next` is not `/`, the "Check your email" screen adds one line: "Open the link in this browser and you will be back where you left off."
6. **Coming back.** The confirmation link already carries `next` (`afterConfirmPath`), so the person lands on the page they left. The chat loads from the carried copy and is saved into the new account by the code that already does this at sign-in. The confirmation card they tapped is still in the chat, now with a working Confirm button; `ChatView` scrolls to the newest unanswered confirmation card.
7. **The thing reopens.** On a listing, `ListingDetail.jsx` calls `takeTap()` once the renter's profile has loaded: `tour` opens the Request a tour form, `question` opens Ask a question, `message` opens the message box, `save` saves the home and shows "Saved". Nothing is ever sent by this: every form still waits for its own Send. An action in the address bar alone does nothing; only a remembered tap in this browser counts.
8. **The welcome tour waits.** `OnboardingHost` calls `takeReturn()`. When the person came back to a place, the tour does not open on that page load; it opens the next time they open Cuna. Tips are unaffected.
9. **A different browser or device.** The account works and `next` still applies, but the chat and the remembered tap are not there. Nothing can carry them without storing a visitor's chat on the server, which Cuna does not do.

Wording on a chat confirmation card for a visitor: button "Create a free account", text link "Sign in", and the small line "This chat will still be here."

### The Privacy change (FLOW, `src/pages/Privacy.jsx`)

Two places, because the second is the list of what the browser keeps.

**Ask Cuna section, "Saved chats, if you are signed in", last two sentences.**

Before:
> If you are not signed in, your chat is not saved. It is held in your own browser tab and cleared when you close it.

After:
> If you are not signed in, your chat is not saved. It is held in your own browser tab and cleared when you close it. If you open the sign-in or sign-up page, your browser keeps a copy for up to 24 hours so the chat is still there after you confirm your email. That copy stays in your browser, and it is removed once the chat is added to your account or when you start a new chat.

**Section 10, "Automatic information and browser storage", the list of what is kept.**

Before:
> … the destination you typed into the commute calculator, and a cached copy of the neighborhood map shapes.

After:
> … the destination you typed into the commute calculator, a cached copy of the neighborhood map shapes, and, for up to 24 hours after you open the sign-in or sign-up page, a copy of your signed-out chat and a note of the page you were on.

Nothing else in Privacy or Terms changes. FLOW reports the exact before and after as committed.

---

## 6. Chat changes (items 1 to 3)

No check is loosened. `webCards()`'s tests for one home per page, price, address, bedrooms, dates, "gone" pages and wording are untouched, and so are SentenceGate, the dollar check and `fairHousing.js`.

### Item 1: a search shows more homes

Today the model picks which search results to put on cards, and most single-home pages are never offered to the check. The server now hands the rest back to it, once.

- `api/_chat-check.js`: new pure export `homeCandidates(results, { shown = [], max = 12 })`. It returns `[{ url, title }]` for every page in this message's search results that `pageKind()` calls `home`, is not a Cuna page, does not say it is gone, and is not in `shown`. Titles go through `basic()` and are left out when they fail `scanAssistantOutput()`.
- `api/_chat-tools.js`, `showWebListings()`: after `webCards()` runs, it calls `homeCandidates()` with every link already shown or already asked for in this message (a page that was dropped is not offered again). If any are left, and this message has not been offered a list yet (`ctx.turn.offered`), and the round is not the last one (`ctx.turn.noOffer`, set by `_chat.js` when time or rounds are nearly up), the tool result ends with: "Cuna's search also returned N more pages that are one home each and are not on a card yet:" then each title and link, then "For each one that fits what the person asked (size, area, rent or sale, and budget as far as the result shows), call show_web_listings once more with its details exactly as that result states them. Leave out any that do not fit. Do not search again for this."
- Those second-call cards pass through the same `webCards()` as any other. The server never makes a card by itself from a title.
- Two limits rise. They are limits, not checks: `webCards()` reads up to 24 items per call (was 12) and keeps up to 10 cards per group (was 6), confirmed prices first as today.
- `CHAT_RULES`, the "When you look for homes on the web" paragraph, gains one sentence: "When Cuna lists single-home results you left off, go through that list once and make a card for each one that fits."
- The `web_stats` event gains `offered` (a count).
- What does not change: when the model searches and never calls `show_web_listings`, its words are still the answer (the existing test stays).

### Item 2: the "Get an alert" card appears by itself

- `api/_chat-tools.js`: when `search_cuna_listings` finds nothing, it keeps what it read on the turn: `turn.search = { filters, neighborhoods }` (the same shape `propose_action` builds). `proposeAction()` sets `turn.proposedSave` when the model makes a save-search card itself. New export `alertCard(ctx)`, beside `lastResortCard()`: returns `{ type: 'action', action: 'save_search', search: turn.search, auto: true }` when the person is not a poster, a Cuna search ran and showed no Cuna home, there is at least one criterion, the model did not already propose one, and no earlier turn of this chat already carried an alert card (its line in `cuna_context`). The card is built from the server's own reading of the criteria, never from the model's words.
- `api/_chat.js`: in the block that adds the server's own cards, order is: the one advisory line, the alert card, then "Search this on StreetEasy".
- The model is told not to ask. In `CHAT_RULES`, "When Cuna has no matching listing: say so plainly, show web finds if you have any, and ask "Want an alert when a match is posted on Cuna?" If they say yes, call propose_action with save_search." becomes "When Cuna has no matching listing: say so plainly and show web finds if you have any. Cuna's app then puts a "Get an alert" card under your answer by itself. Do not ask whether they want one, and do not call propose_action for it." The no-match text returned by `searchListings()` changes the same way.
- `ChatCards.jsx`, the save-search confirmation card: title "Get an alert". Text: "Cuna tells you when a home like this is posted on Cuna: {summary}. It does not cover other sites. Agents do not see it." Buttons stay **Confirm** and "Cancel" (Terms says "tap Confirm on a card"). After Confirm: "Alert on. Cuna will tell you when a match is posted on Cuna."
- Nothing is saved until Confirm, as today.

### Item 3: one quiet line under web results

- `ChatCards.jsx`, `WebCards`: the yellow `.ck-warning` box with two paragraphs becomes one paragraph, class `ck-web-note`, small and muted, no fill and no border. Its text is the three existing sentences, verbatim and in this order: `card.note` or `WEB_AVAILABILITY`, then `WEB_LABEL`, then `WEB_WARNING`:
  "Cuna found these on other sites and can't confirm they're still available. Found on the web, not verified by Cuna. Confirm a home is real and available, and never send money before you've seen it."
- The "From the web" badge on each card, the dashed edge, "Date not shown" and "See the price on [site]" stay.
- `BrowseCards`: "Pages with many homes on other sites. Not one home, and not checked by Cuna." becomes "More to look through on other sites. Cuna has not checked these pages."
- `src/styles/chat.css`: `.ck-web-note { font-size: var(--text-xs); color: var(--text-muted); }`. The `.ck-warning` rules that only the web group used are removed. Do not touch the `.ck-fab` rule (a PWA test pins it).

### Also CHAT's: examples and labels

- `src/lib/examplePrompts.js`, "Find a home": "2 bed with a doorman in Tribeca" · "3 bed in a full-service building on the Upper West Side" · "1 bed with outdoor space in the West Village under $7,000" · "2 bed condo for sale in Brooklyn Heights". "Explore neighborhoods": "What do two-bedrooms rent for in Tribeca?" · "Which subway lines run through the West Village?" · "Compare the Upper West Side and the Upper East Side for renting a 2 bed" · "Which neighborhoods have the 1, 2 and 3 trains?". "Moving to New York": the two existing "where should I look" prompts, and "Which neighborhoods fit a $7,000 budget and a Midtown commute?". "Tours and alerts": "Show me 2 beds in Tribeca and help me request a tour" · "Tell me when a 2 bed under $9,000 in the West Village is posted" · "Save a search for 1 beds under $6,000 on the Upper West Side" · the existing outside-agent prompt. The poster group is unchanged.
- `STARTERS.home` and `STARTERS.neighborhoods` in `src/lib/chat.js` follow the same lists. `STARTERS.poster` and `STARTERS.listing` are unchanged.
- Risk to report, not to fix with a database call: if a neighborhood name here is not one Cuna's matcher knows (for example "Tribeca" under a longer official name), say so in the report so the owner can check on the preview.
- `capabilities.js`: the "Search on the map" card stays (the map still exists inside Browse). Any card that links to `/alerts` for a renter links to `/inbox?tab=updates`. The page's small label above its headline goes.

---

## 7. File ownership

No file has two owners. A builder who needs a change in another builder's file writes it in their report; they do not make it.

### LANDING

`src/pages/Landing.jsx`, `src/pages/ForBrokers.jsx`, `src/lib/landingContent.js`, `src/lib/featured.js` (new), `src/components/landing/SiteFooter.jsx`, `src/components/landing/ChatDemo.jsx` (delete), `src/lib/landingDemo.js` (delete), `src/styles/landing.css`, `src/styles/tokens.css`, `scripts/prerender-static.mjs`, `index.html` (only if the title test needs it; the title does not change), `public/photos/` (create the folder with a `.gitkeep`, no images), `tests/landing.test.mjs`, `tests/growth-landing.test.mjs`.

### NAV

`src/lib/nav.js`, `src/components/shell/*` (AppShell, NavIcon, PageHeader, PublicHeader, ShellContext, SideNav, TabBar, index.js), `src/styles/shell.css`, `src/components/NotificationBell.jsx`, `src/lib/alertsCount.js`, `src/pages/Inbox.jsx`, `src/pages/Alerts.jsx`, `src/components/inbox/UpdatesList.jsx` (new), `src/pages/SwipeHistory.jsx`, `src/pages/Profile.jsx`, `src/components/chat/ChatShell.jsx` (the one chat file that is NAV's: it holds the phone top bar), `src/messaging.css` (only what the Inbox sections need), `tests/design-nav.test.mjs`, the Inbox and nav assertions in `tests/growth-messaging.test.mjs` if any break, and `CLAUDE.md` (the navigation and shell bullet, the landing and onboarding sections, the Ask Cuna wording lines, and removing the stale "HIGH paths" sentence; small edits, written last from this file and the other builders' reports).

### FLOW

`src/main.jsx` (the `*` route to NotFound, `/inbox` routed for every signed-in person whatever the messaging flag, `/alerts` sending a renter to `/inbox?tab=updates`, `/index.html` and `/app.html` to `/`), `src/pages/NotFound.jsx` (new), `src/pages/Feed.jsx`, `src/pages/Neighborhood.jsx`, `src/pages/Neighborhoods.jsx`, `src/pages/ListingDetail.jsx`, `src/pages/Login.jsx`, `src/pages/Register.jsx`, `src/pages/AuthCallback.jsx`, `src/pages/ConfirmEmail.jsx`, `src/components/AuthLayout.jsx`, `src/components/CheckEmail.jsx`, `src/context/AuthContext.jsx`, `src/lib/keepPlace.js` (new), `src/lib/confirmFlow.js`, `src/lib/deleteAccount.js` (add the two new storage keys to what is cleared), `src/components/MessageButton.jsx` (the sign-up door only), `src/components/onboarding/*`, `src/lib/onboarding.js`, `src/lib/tips.js`, `src/lib/tourContent.js`, `src/components/listing/ListingChips.jsx` (the "New" chip's icon only), `src/components/EmptyState.jsx` and `src/components/ui/EmptyState.jsx`, `src/styles/components.css`, `src/styles/pages/browse.css`, `src/styles/pages/account.css`, `src/styles/pages/listing.css`, `src/styles/pages/public.css`, `src/styles/onboarding.css`, `src/pages/Privacy.jsx`, the wording pass in `src/pages/Help.jsx`, `src/lib/helpContent.js`, `NewToNY*.jsx` and `NeighborhoodGuide.jsx` ("poster" in visible copy, "/register/pro" inside a Help answer becomes "the sign-up page for agents and owners"), `tests/onboarding.test.mjs`, `tests/auth-*.test.mjs` (new: `tests/auth-keep-place.test.mjs`), `tests/listings-card.test.mjs`, `tests/delete-account.test.mjs`.

The two `main.jsx` route lines for NAV's pages, so FLOW can write them without waiting: `<Route path="/inbox" element={<ProtectedRoute><Inbox /></ProtectedRoute>} />` and the same for `/inbox/:id`, both without the `MESSAGING_ON &&` guard (`Inbox.jsx` decides what to show); `/alerts` renders `<Alerts />` for a poster and `<Navigate to="/inbox?tab=updates" replace />` for a renter.

### CHAT

`api/_chat.js`, `api/_chat-check.js`, `api/_chat-tools.js`, `api/_chat-intent.js`, `api/_ai-config.js` (the three limit messages only), `src/lib/chat.js`, `src/lib/chatCarry.js` (new), `src/lib/chatNotes.js`, `src/lib/webCards.js`, `src/lib/examplePrompts.js`, `src/lib/capabilities.js`, `src/context/ChatContext.jsx`, `src/components/chat/*` except `ChatShell.jsx` (AgentContact, AskCunaLauncher, ChatCards, ChatHistoryCard, ChatSidebar, ChatView, ExamplePrompts, UsageRing), `src/pages/AskCuna.jsx`, `src/pages/WhatCunaDoes.jsx`, `src/components/AiLabel.jsx`, `src/components/AiUsage.jsx`, `src/components/DraftDescription.jsx` (icon only), `src/styles/chat.css`, `src/styles/what-cuna-does.css`, `src/styles/example-prompts.css`, `tests/ai-*.test.mjs` (new: `tests/ai-chat-carry.test.mjs`), `tests/what-cuna-does.test.mjs`.

### Shared files, one owner each

| File | Owner |
|---|---|
| `src/styles/tokens.css` | LANDING |
| `src/styles/components.css` | FLOW |
| `src/lib/capabilities.js` | CHAT |
| `CLAUDE.md` | NAV |
| `src/pages/Privacy.jsx` | FLOW |
| `src/main.jsx` | FLOW |
| `src/index.css` | nobody (no change needed) |
| `package.json` | nobody (new tests use names the existing scripts already match) |

### Nobody touches

`api/send-inquiry.js`, `api/_inquiry.js`, `api/_messaging*.js`, `api/messages.js`, `api/_outside*.js`, `api/inbound-email.js`, `api/feed-import.js`, `api/alerts-digest.js`, `src/lib/leads.js`, `src/pages/RegisterPro.jsx` and the agent sign-up flow, `src/pages/Admin*.jsx` and admin components, `src/pages/PosterDashboard.jsx`, `src/pages/PostListing.jsx`, `src/components/VerifiedBadge.jsx`, `src/styles/pages/admin.css`, `src/components/RequestTour.jsx`, `src/components/AskQuestion.jsx`, `src/lib/fairHousing.js`, `src/components/public/HomesGrid.jsx`, `src/components/listing/ListingCard.jsx`, `src/pages/Terms.jsx`. `api/` keeps exactly 12 route files.

---

## 8. Tests to update on purpose, and strings that must not change

### Tests that pin old wording or structure

**LANDING, `tests/landing.test.mjs`**

- "there is copy to check": the count drops with the demo and the steps gone. Lower the floor to match.
- "the message": the headline no longer contains "AI home-finder" or "New York City". Keep the checks on `LANDING.title`, `LANDING.description` and `BROKERS.sub`; pin the new headline instead.
- "with Ask Cuna off…", "messaging is only mentioned when it is on": remove `howSteps` and `honestLine`; keep the rule for what is left.
- "the footer has…": drop the check that `Landing.jsx` contains `WHAT_CUNA_DOES_READY` (the hero link is gone; the footer one stays).
- Every example-chat test (the web label, the status words, "the example homes are plainly examples", the script, the storyboard, the loop length, the timer, the resting frame, "the example chat is decoration"): deleted with the demo.
- "the static landing page": no `DEMO.summary`; assert the new headline, the four example searches, the four "count on" lines and the heading order.
- "the landing composer…": drop `{chatOn && <ChatDemo />}`; keep `chat.send(v)`, `navigate('/ask')` and the `chatOn` line.
- "landing.css is built on the tokens": drop the `.lp-demo` transition part; keep no hex and no rgb.
- New: `LANDING_PHOTOS` rules, the featured row renders nothing for no rows, the new tokens exist, the inverse contrast.

**LANDING, `tests/growth-landing.test.mjs`**: `LANDING.honest`, `LANDING.why` titles and `howSteps` go; "three starters, three steps" becomes four example searches with at most one sale.

**NAV, `tests/design-nav.test.mjs`**

- "renter phone tabs": now Ask Cuna, Browse, Saved, Inbox.
- "messaging off": a renter's list does not change; the poster part stays.
- "chat off": Browse, Saved, Inbox; no Ask Cuna item in the sidebar.
- "renter sidebar, in order": Ask Cuna, Browse, Saved, Inbox; one count (`inbox`); no Map, no `maps` argument.
- "poster sidebar": the "New chat" loop at the end goes; the rest stays.
- "the bottom of the sidebar": by role.
- "one name per place": `/inbox` is "Inbox" for a renter and "Messages" for a poster, on purpose. The rule becomes one name per path within a role.
- "which item is lit": Browse is lit with `?map=1`; `DEST.map` is gone; add the inner pages.
- "Ask Cuna is one press away…": still holds; check it does.
- New: `inboxCount`, `inboxSections`, `footerItems(role)`, `legalLinks(role)`.

**FLOW**

- `tests/onboarding.test.mjs`: the tip texts; "every tip has exactly one anchor" (the `saved-hidden` anchor is still in `SwipeHistory.jsx` but on a link, which NAV writes as `data-tip="saved-hidden"`); "every tip route is a real page" (`/inbox` is now always routed).
- `tests/auth-confirm.test.mjs`: read the pinned "Check your email" strings before adding the new line.
- `tests/delete-account.test.mjs`: the list of browser keys that are cleared.
- `tests/listings-card.test.mjs`: only if it pins the "New" chip's icon.

**CHAT**

- `tests/ai-core.test.mjs`: "You've used today's AI. It resets at midnight." becomes the new limit lines.
- `tests/ai-chat.test.mjs`: the three places that pin "Want an alert when a match is posted on Cuna?" (the tool's no-match text and the web-search turn).
- `tests/ai-chat-web.test.mjs`: "six at most" becomes ten; add `homeCandidates` and the offered list; add `alertCard`.
- `tests/ai-chat-cards.test.mjs`: "under the web cards" (the line now sits in `ck-web-note`, not `ck-warning-lead`; the sentence checks pass unchanged); the browse heading in two places; the save-search card's words.
- `tests/what-cuna-does.test.mjs`: "the existing starters in src/lib/chat.js are untouched" (the renter starters change on purpose; the poster and listing ones do not); the page's label; any `/alerts` link.

### Strings that must stay exactly as they are

| String | Where it lives | Why |
|---|---|---|
| "Found on the web, not verified by Cuna." | `WEB_LABEL` in `src/lib/chat.js` and `api/_chat-check.js` | Quoted in Terms; pinned by tests |
| "Confirm a home is real and available, and never send money before you've seen it." | `WEB_WARNING`, same two files | Pinned by tests; Terms says the same |
| "Cuna found these on other sites and can't confirm they're still available." | `WEB_AVAILABILITY` in `src/lib/chatNotes.js` | Pinned by two tests; the server sends it with the cards |
| "Cuna is an AI and can be wrong. Check details before you rely on them." | `CHAT_DISCLAIMER` | Shown behind "More" |
| "Cuna recommends neighborhoods in NYC, listings on Cuna, and homes it finds on the web, based on what you share." | `AI_LABEL` in `api/_ai-config.js` and `src/lib/ai.js` | Quoted in Terms |
| "Cuna is an AI and can be wrong. It recommends homes from Cuna and the web." | `CHAT_SMALL_PRINT` | The one line under every box |
| "Date not shown", "See the price on [site]", "From the web" | `chatNotes.js`, `ChatCards.jsx` | Pinned by tests |
| "Ask if it's still available" and its opening message | `chatNotes.js` | Pinned by tests |
| "Search this on StreetEasy" | `chatNotes.js` | Pinned by tests |
| The five `ADVISORY_LINES` | `chatNotes.js` | Fair housing; pinned |
| "Found a place somewhere else? Tell Cuna the address and it will reach the agent for you." | `chatNotes.js` | Pinned as the exact sentence |
| "Confirm" on a chat confirmation card | `ChatCards.jsx` | Terms: "only after you tap Confirm on a card" |
| "Cuna | Your AI home-finder for New York City" | `LANDING.title`, `index.html` | The tab title; pinned |
| "Cuna is an AI home-finder for New York City." | start of `BROKERS.sub` | Pinned |
| "your AI home-finder" somewhere in the welcome tour and on `/what-cuna-does` | `tourContent.js`, `capabilities.js` | Pinned |
| `FairHousingNotice` and every fee line on a listing | their components | Legal; not ours tonight |
| Every word of `src/pages/Terms.jsx`, and Privacy outside the two sentences in section 5 | | Legal |

### Before anyone says "done"

`PRERENDER=0 npm run build`, then every `test:*` script in `package.json` (read with `| grep -E '^ℹ (pass|fail)'`). `test:outside` has 4 known date-bound failures on main: ignore exactly those. One full `npm run build` at the very end, then check that the static front page in `dist/index.html` shows the same headline, sentence, examples and "count on" lines as the React page. `ls api | grep -v '^_' | wc -l` is 12.
