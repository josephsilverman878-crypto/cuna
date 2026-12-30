# Cuna

NYC rental marketing platform connecting renters with agents/landlords.
Positioning: "Cuna — where you belong." An easier, more renter-friendly
alternative to StreetEasy and Zillow — the next better version of how those
platforms should work. NOT "Tinder for apartments."

Discovery is the Instagram-style scroll-and-like feed in src/pages/Feed.jsx, at
/feed. SwipeDeck.jsx is deleted; /swipe redirects to /feed.

Browsing needs no account: /feed and /listing/:id can be read signed out.
Save, Hide, Message, Request a tour and Save this search ask for an account
through src/lib/keepPlace.js and bring the person back to the same place. A
signed-out visitor writes nothing.

## Stack
React + Vite on Vercel · Supabase (Postgres + Auth + Storage) · Resend for email
Live: hellocuna.com (the Vercel project also answers at cuna-xi.vercel.app)

## Workflow
Work happens on `fix/`, `feature/`, `chore/` and `refactor/` branches — never
directly on `main`. Push the branch, test on its Vercel preview URL, open a PR,
then squash and merge. Pushes to main deploy to production.

Always show the diff before committing, as a separate step from committing and
pushing.

`npm test` runs every test file (then the time-zone checks); run it and
`npm run build` before pushing. README.md says how to run, test and ship;
docs/README.md lists every document.

## Operations page
docs/OPERATIONS.md is the owner's one page for running Cuna: the morning
check, every switch, what to do when something breaks, how a change ships
and is undone, the database scripts and the paid services. When a flag, an
/admin tab, a daily-job stage, a database script's state or a paid plan
changes, update that page in the same change. It holds no secret, no key
value and no address but team@hellocuna.com and support@hellocuna.com, and it says "not checked"
where a live value was not read.

## Architecture notes
- Two roles: `renter` and `poster`. Role is permanent once set.
- Two signup doors: /register (renter) and /register/pro (agent, collects NY DOS license)
- Posters cannot publish until `verified = true` (enforced by a DB trigger, not
  just UI: listings_require_verified_poster refuses every insert from an
  unverified poster, off-market rows included). Before that, Post a listing is
  open as a DRAFT: draftGate() in src/lib/verifyCopy.js decides, the bar shows
  "Save draft" and no Post button, and nothing is sent to Cuna. A refused
  account finds the form shut, and the dashboard does not send it there. Do
  not add a database draft without rewriting that trigger to guard the UPDATE
  to Active.
- A listing draft lives on the device only: text in localStorage
  (src/lib/listingDraft.js), photos and floor plans in IndexedDB
  (src/lib/listingDraftPhotos.js). Both are cleared when the row is inserted,
  on Start over, at sign-out and when the account is deleted, and expire
  after 30 days. Profile asks before Sign out when a draft exists. Words about
  the draft are DRAFT_COPY and nextSteps() in verifyCopy.js; they never say a
  draft is live or saved to Cuna, and they always say "30 days, or until you
  sign out". The time promise is one sentence, ANSWER_TIME. Tests:
  `npm run test:posting`, `test:verify`.
- The owner is emailed when an account asks for a person to check it
  (reviewRequest in api/_verify.js, to VERIFY_ADMIN_EMAIL through
  recipientFor, team@hellocuna.com when unset). The notice counts everyone
  waiting; it carries no address. Sent once, no retry.
- Admin approves posters at /admin (requires `is_admin` on profiles)
- There is NO match loop. A like (the heart in the feed) = private save.
  Contact happens via "Request a tour" which emails the agent through
  /api/send-inquiry
- /listing/:id is the canonical public listing view. It is what emails link to.
  Do not build duplicate listing detail views.
- INQUIRY_TEST_RECIPIENT, when set, redirects tour and question emails to
  that one inbox. It is not set in Production, where mail goes to the real
  agent and renter.

## Design system
One look, built from a few shared files. Read them before adding a style.

- Tokens: src/styles/tokens.css names every colour, type size, space,
  radius, shadow, layer and motion value. New CSS uses tokens only: no hex,
  no rgb(), no hand-written sizes where a token exists. White words on a
  solid fill use --color-primary-solid; small text uses --text-muted.
- The look (restyle of 2026-12-18): photos on a warm near-white page
  (--color-bg) and white surfaces. ONE sans (DM Sans) for the whole
  interface, headings at 600; the serif (Cormorant) only for the logo, the
  front page headline (.lp-h1) and the listing page's title. Weights 400,
  500, 600 only (index.html loads no 700). Type sizes 12 / 14 / 16 / 18 /
  22 / 28 / 36 / 48 / 64 (--text-xs to --text-5xl, plus --text-price 20
  for the card's price). The brick accent is for the main action and the
  brand mark; a chosen chip, the current tab and nav item are neutral
  (--color-selected, dark text). No coloured shadows.
- Shared components: src/components/ui/ (Button, IconButton, Field, Toggle,
  Segmented, Sheet, ConfirmDialog, Menu, Badge, Chip, Card, Celebration,
  EmptyState, the skeletons; all of them live in that folder). Import from
  '../components/ui'. Their styles
  are in src/styles/components.css, which also holds the alerts bell (nb-)
  and the toast (.toast). Use them before writing a new button,
  dialog, menu or badge. A sort or status menu uses Menu's `checked` items;
  a badge on a photo uses `<Badge onPhoto>`; a send button uses
  `<IconButton primary>`.
- The shell: src/components/shell/ (AppShell, TabBar on phones, TopBar and
  SideNav on a desktop, PageHeader, PublicHeader) with src/styles/shell.css.
  Every destination, label and "which bar shows where" rule is in
  src/lib/nav.js (pure, tested; `shellMode()`). A page never draws its own
  bottom bar or second logo header; it uses PageHeader.
- Which bar where: a phone has the tab bar (signed in) as before. On a
  desktop a renter and a signed-out visitor get the 64px top bar
  (TopBar.jsx, the .tb classes, `--top-bar-h`): the logo, Rent and Buy
  as the main links (/feed?type=rent and /feed?type=sale), then
  Neighborhoods (`topLinks()`; Market is in the footer, not the top bar);
  one bar in the middle; and on the right a renter's Saved, Inbox with its
  one unread number and the round Profile button, or a visitor's Sign in
  and "Sign up" (`topActions()`, `authLinks()`). The middle is
  `headerBar()`: the Ask Cuna bar (shell/AskBar.jsx, the tb-ask classes; it
  sends into the one shared chat and opens /ask), the quick search with the
  chat off, and nothing on "/" (the hero has its own Ask Cuna box) or on a
  full chat screen. The Inbox is not a chat screen: it keeps the bar. On a
  listing page the bar opens the Ask Cuna panel with that listing, not
  /ask. Rent and Buy pressed in the header change only the kind of the
  search (`linkState()`, `isKindOnly()`, `kindOnlySearch()`; Feed.jsx); a
  typed or shared /feed?type=... address still applies exactly what it
  names. A visitor's "List a property" is a quiet link before Sign in from
  1000px, and under that (and on a phone) in the header's menu
  (`topActions({ roomy })`, `headerMenu()`); it is in the public footer
  too. One Ask Cuna entry on a screen: the floating button waits while a
  header's Ask Cuna bar is in view (the top bar, or the phone visitor
  header's row) and comes back once the page has scrolled it away
  (`fabShows()`, decided in AppShell.jsx; `publicAskRow()` gives no row to
  someone signed in inside the shell). A poster and an admin
  (`usesSidebar()`) keep the sidebar. The top bar scrolls away with the
  page, so a page's own sticky header needs no offset. While it shows,
  PublicHeader draws nothing (the top bar is the visitor's header), so a
  visitor's PublicHeader only appears on a phone, and for someone signed
  in with no profile yet. On a phone it is the same header in two rows:
  the logo, Rent, Buy, Sign in and one menu (Neighborhoods, "List a
  property", Sign up), then the Ask Cuna bar as its own row, always open.
  Tests: tests/design-header.test.mjs.
- A renter's phone has four tabs: Browse, Saved, Inbox, Ask Cuna (no item
  is heavier than the others). A
  renter's home is /feed, with the chat on or off (`homePath()`). Profile is
  the round button at the top right (`headerButton()`); a poster has the
  alerts bell there, on a phone AND on a desktop (Alerts is not in their
  menu, so the bell is where unread alerts show).
- An agent has the SAME five places on a phone and on a desktop: Dashboard,
  Listings, Post, Inbox, Profile (`tabItems()`, `sideItems()`; an admin
  also keeps Admin on the desktop sidebar). Team, Demand, Bulk upload and
  Alerts are behind ONE quiet "More" menu on the Dashboard
  (`posterMoreItems()`; on a phone an admin's Admin is there too). Ask Cuna
  is not in the agent's menu: it is the floating button, on every page
  except inside one conversation and on the quiet pages (`shellMode()`).
- ONE name for /inbox, for everyone: "Inbox". There is no "Leads" and no
  "Messages" place: /leads redirects to /inbox?tab=requests and /messages to
  /inbox. A renter's Inbox holds Messages and Updates
  (the rows of `notifications`; /alerts sends a renter there) under ONE
  unread number, `inboxCount()`: my_unread_conversations, the outside
  conversations and the unread notifications, added in the browser. With
  messaging off it is Updates alone. The tour requests and questions a
  renter SENT are listed at the top of Updates
  (src/components/inbox/RequestsSection.jsx, rules in src/lib/mySearch.js:
  read-only through the existing "Renters read own inquiries" policy, safe
  columns only, hidden when empty or when its read fails; a home that left
  the market is asked for with get_listing_public and shows a status word;
  Add to calendar only for a time still to come on a browser in New York
  time). RequestTour's request-sent screen has "Open Inbox", which goes
  there (ROUTES.updates). Tests: tests/design-my-requests.test.mjs. An
  agent's Inbox holds "Requests" (tour
  requests and questions: the one LeadInbox component) and "Messages"
  (only with messaging on), chosen with the same Segmented. LeadInbox stays
  mounted (hidden under Messages) and reports its counts (`onCounts`): the
  number of new requests shows on the "Requests" switch, and the page opens
  on Requests when any is new, on Messages when only a conversation is
  unread (`inboxSections()`, `inboxOpensOn()`; ?tab=requests and
  ?tab=messages work). The agent's Inbox number in the menu is unread
  conversations only (no shell query loads requests), and their /alerts
  page stays (under More). The updates list is
  src/components/inbox/UpdatesList.jsx. Emails say "in your Inbox".
- Old addresses are ONE table, `REDIRECTS` in src/lib/nav.js, drawn by
  src/main.jsx as one `<Navigate replace>` each: /leads, /messages,
  /application (to /profile), /new-to-ny/classic and /new-to-ny/results (to
  /new-to-ny), /swipe, /matches. Add a retired address there, not as a
  route of its own.
- Saved (/history) is saved homes and recently viewed only, with the Homes /
  Searches switch (saved searches are managed there; alert emails link to
  it); hidden homes are the "Homes you hid" link. Tour requests and
  conversations are NOT on Saved (they are in the Inbox), and there is no
  Compare.
- A renter's Profile is four things: Account, Search preferences, What you
  share, Sign out. Everything else (phone card, message emails, updates,
  chats, Help and legal, Show tips again, What can Cuna do, the install
  button, Delete my account) is inside ONE closed `<details>` "More
  settings" (.ac-more), with Delete my account still the last thing in it.
  /profile#phone and /profile#tips open it and scroll there (`MORE_HASHES`
  in Profile.jsx); add a hash there when you link to something inside it.
  An agent's Profile shows those in the open, as before.
- The rental application is hidden for now: no page (/application
  redirects to /profile; src/pages/Application.jsx was removed and is in
  git history), no card on Profile, no share switch on a tour request
  (`APPLICATION_RENTER_ENTRY` in src/lib/applications.js). The tables,
  src/lib/applications.js and what an agent reads in a request already
  received (LeadInbox) are untouched.
- The old neighborhood quiz is gone (NewToNY, NewToNYResults and their
  libs). /new-to-ny is Ask Cuna's neighborhoods mode with the chat on, the
  NeighborhoodGuide when only that AI feature is on, otherwise a redirect to
  /neighborhoods (`newToNyShows()`).
- The listing page: photos, price, facts, fees, description and the agent
  are open. Getting around (map, subway, commute), The building and Price
  history start CLOSED, each a button with aria-expanded
  (src/components/listing/detail/Fold.jsx); what is inside is not mounted,
  and so fetches nothing, until it is opened.
- No sparkle icons, no small capital labels above headings, no uppercase or
  letter-spacing. Ask Cuna's icon is the round "c" mark.
- One CSS file per page group in src/styles/pages/, each with its own
  prefix, imported by the pages and components that use it:
  browse.css (br-, fs-, ss-, fm- the feed's map, mv- the map box, alerts-
  the updates list: Browse, Saved, Alerts, filters),
  listing.css (ld-: the listing page and its panels), contact.css (ct-:
  Request a tour, Ask a question, Report), post.css (pl-, vc-, fhn- the fair
  housing notice: post and edit a listing), poster.css (pd-: dashboard, leads, team, demand, bulk),
  account.css (au-, ac-: sign-in pages, Profile),
  public.css (pp-: Help, legal, neighborhoods, market, agent and building
  pages), admin.css (ad-). Also: src/styles/chat.css (ck-),
  src/messaging.css (ms-), src/listings.css (ls-, the listing card),
  src/styles/landing.css (lp-), onboarding.css (ob-), pwa.css (pw-),
  what-cuna-does.css and example-prompts.css (xp-). src/index.css holds only
  the reset and base rules and imports tokens, components, shell, chat and
  landing; every other file is imported by its component. Don't add a
  second file for a group, and don't put page styles in index.css.
- Colours in a stylesheet are the --color-* names (and --text-muted); the
  raw palette (--paper, --stone, --brick, --charcoal...) only feeds them in
  tokens.css. Layers are --z-* tokens, never a written number (1 to 3 to
  order parts inside one component is fine). tests/design-nav.test.mjs
  checks both.
- Copy: plain English, friendly, no em dashes. Contractions are fine
  (didn't, can't, you're). One idea per line. The assistant is "Cuna", the
  entry point is "Ask Cuna". The line is "Find your home in New York City":
  Cuna is a place to find a home first, and AI is a helper, not the
  headline. The front page's headline is "Find your Cuna in New York
  City" (`LANDING.headline`). No page title, heading, install prompt or first screen opens
  with "AI". The honest labels stay ("Cuna is an AI and can be wrong", the
  AI label on an answer). Never call Cuna a broker or an agent.
- No words about money for Cuna itself: not "free", "no cost", "Cuna
  charges nothing" or any price of Cuna's. Dollar amounts and fees are for
  listings only. One exception: the agent pitch, stated positively and with no competitor or price:
  "Post your listings free of charge. Cuna markets them, sends you the
  leads and keeps your pipeline organized in one Inbox." (`AGENT_PITCH` in
  landingContent.js). The pitch is allowed on three agent-facing surfaces
  only: the /for-brokers hero, the "Add your photos" page and Help's agent
  section; a test holds it to those. Privacy and Terms keep
  their required wording; /admin may show
  dollars. tests/landing.test.mjs scans src/ and the prerender scripts.
- Tests: `npm run test:design`.

## ListingCard is the only listing card
Every list of homes (feed, Saved, Ask Cuna, building, agent, neighborhood,
similar homes) draws src/components/listing/ListingCard.jsx.
Do not write another inline card. PosterDashboard's management row is not a
browsing card and stays its own thing.

- The card only shows things. It writes nothing and fetches nothing. The page
  passes handlers: `onToggleSave` (the page calls setLiked in swipes.js),
  `onHide` (setHidden), `onRequestTour` (the page opens its ONE RequestTour
  modal). In the chat, Save and Tour handlers still go through the
  confirmation card.
- The card's face is the photo and a few lines of words: price, facts,
  address, area, one line of notes (ListingChips, at most 3, or 2 when
  compact). On the photo: the heart and "...". There is no button row. The
  whole card opens the listing page. "Request a tour" is the first row of the
  "..." menu, then "Hide this home", then the page's `menuItems` (Saved puts
  its Hide and Remove rows there). "Message" is on the listing page only
  (the shared MessageButton); `showActions.message` and `tourVariant` are
  still accepted and ignored. Don't put a button row back on the card.
- It is declared at module scope and memoised. Pass stable handlers
  (useCallback), or every card re-renders and loses its photo position.
- Price is always `priceText()` (a sale never says /mo). The net effective
  line shows for rentals only.
- Chips are decided in src/lib/listingChips.js (pure, tested): New, Open
  house, Price drop, No broker fee, Verified, pets, days on Cuna. Facts about
  the home only, never about people. Verified comes only from
  listings_verified(), passed in as `extras.verified`.
- Extras (next open house, subway lines, verified) are loaded once per page
  of rows by src/lib/listingExtras.js (`useListingExtras(listings)`), using
  queries that already exist. A price drop shows only when the row already
  carries `last_price_change`; cards have no price history without new SQL.
- Photos: src/components/listing/PhotoCarousel.jsx. Use `mode="static"`
  inside a row that scrolls sideways (the chat), so two swipes do not fight.
- Styles are the ls- classes in src/listings.css, tokens only.
- Filters: `activeFilterChips()`, `clearFiltersPatch()`, `sortOptions()` and
  `SORTS` are pure and live in src/lib/searchFilters.js; src/lib/search.js
  re-exports them, so keep importing from '../lib/search'. A chip's `patch`
  goes straight into the feed's applyCriteria(). `countListings()` takes the
  feed's frozen `hiddenIds` as `exclude`.
- Tests: `npm run test:listings`.

## Tour requests and renter privacy
The whole tour-request path is ONE component: src/components/RequestTour.jsx.
All three "Request a tour" buttons (Feed.jsx, SwipeHistory.jsx,
ListingDetail.jsx) render it as a modal, and so does Ask Cuna's tour
confirmation card (src/components/chat/ChatCards.jsx, which may pass an
`initialMessage` the renter can edit). It contains exactly one fetch() to /api/
and exactly one insert into `inquiries`. If you are changing what a broker sees,
that file is the only place to change. Don't go looking for a second code path.

api/send-inquiry.js is signed-in only and takes ONE thing from the browser: the
id of the inquiry that was just saved (`{ inquiryId }`, plus the person's
Supabase token in the Authorization header; src/lib/inquiryEmail.js builds that
request and makes the row's id). The route reads the database with the service
role and writes nothing. The rules and the wording are in api/_inquiry.js:

- No token or a bad one: 401, nothing sent. No service-role key: 503, nothing
  sent. Never add a path that sends without checking who is asking.
- The inquiry must be the caller's own (`renter_id`) and at most 10 minutes
  old (INQUIRY_EMAIL_WINDOW_MS), so old requests cannot be sent again.
  `inquiries` has no "emailed" column, so send-once is: that window; a
  per-server-instance memory of ids, claimed in the same step as it is
  checked (no await between, or calls that arrive together all pass); an
  Idempotency-Key per inquiry per email (inquiryEmailKey()), which makes the
  mail provider drop a repeat from any other instance for 24 hours; and the
  database's own limit on new rows (inquiries_rate_limit).
- The agent's address is the poster's `profiles.email`, and it gets mail only
  when the poster's own sign-in record shows that same address confirmed.
  Don't drop that check: profiles.email is whatever was typed at sign-up.
- The price follows the listing: a sale never says /mo, and the person
  asking about a sale is a "buyer", never a "renter".
- The wording (renderInquiryEmails()): the agent's email is the lead card
  every lead email uses (the pieces are in api/_messaging.js: mailLabel,
  mailCard, mailButton). A small label ("New tour request on Cuna" / "New
  question on Cuna"), a card with From, Home, Tour, the times, the note and
  "What Jane chose to share", then ONE button, "See this lead on Cuna" (the
  Inbox's Requests), then one line, "Or just reply to this email. It goes
  straight to Jane." (the Reply-To is the renter's own confirmed address,
  which is no longer printed in the body), and the small print. No heading
  and no picture. Buttons and the card are one-cell tables with the colour
  and padding on the cell, so Outlook draws them (mailButton, mailCard). The
  renter's own copy ("Sent: ...") is still a plain note with no button.
  Every email has a plain-text part that says the same thing. Beds and rent-or-sale are facts about the LISTING, read from
  `listings`; they share nothing about the person.
- Subjects are made in src/lib/leadSubjects.js (pure, no imports), which the
  "Email" link on a request in the Inbox (src/lib/leads.js) uses too, so the two cannot
  drift: "Tour request: [address] · [name] · [first time] (+N more)" and
  "Question about [address] from [name]". The renter's copy is "Sent: your
  tour request for [address]" / "Sent: your question about [address]".
- The agent's email is From "[Name] via Cuna" at team@hellocuna.com with
  Reply-To set to the renter's own confirmed address. The renter's copy is
  From "Cuna" with Reply-To set to the poster's address. Don't change where
  a reply goes without changing the sentence in the email that says so.
- preferred_times are short pieces of text written by the renter's browser in
  its own time zone ("Sat, Dec 19, 2:00 PM"). The row does not say which
  zone, so the email prints them as saved and names no zone. Don't reformat
  them or add "New York time" until the times are stored as real times.
- Every value in both emails comes from the database: the `inquiries` row, its
  listing (`listings`), the listing's poster and the caller's own name
  (`profiles`), and the caller's address from their sign-in record. The link
  is built from baseUrl(). Nothing in the request body is trusted for an
  address, a name, text or a link. Don't add a body field.
- The agent's email goes first. The renter's copy goes only after the provider
  accepted the agent's email; the answer says `renterCopy: true|false`.
- INQUIRY_TEST_RECIPIENT, when set, receives both emails.

Privacy filtering is still a CLIENT responsibility, and it now happens in one
place: the `inquiries` row that RequestTour.jsx inserts, built already-filtered
from the sharing switches. The email shows exactly that row's columns (kind,
message, tour_type, preferred_times and the five shared_* columns; a yes/no
for shared_application). The server never reads renter_profiles, a show_*
switch or phone_numbers, and never adds a field the row does not carry (a test
bans those names in both files). Never "fix" a leak by filtering server-side;
the leak is whatever put the field in the row.

Column names — these are the real ones, don't invent variants:
- renter_profiles has exactly FOUR boolean toggles:
  show_phone, show_move_in, show_pets, show_credit
  (there is no show_move_in_date and no show_credit_score)
- inquiries has FIVE shared_* snapshot columns:
  shared_phone, shared_move_in_date, shared_has_pets, shared_pet_details,
  shared_credit_score_range

Four toggles gate five fields, so the mapping is not 1:1 — show_pets gates BOTH
shared_has_pets and shared_pet_details. The inquiries row is a snapshot of what
was shared at send time, deliberately not a live view of current settings.

## swipes table
UNIQUE(renter_id, listing_id) — exactly one row per renter per listing.

Two independent booleans, `liked` and `hidden`. A renter can like a listing and
also hide it from their feed; that row shows in both SwipeHistory tabs, on purpose.

The `direction` column is dead. It is kept only as a rollback safety net — never
read or write it.

Every write is an upsert with `onConflict: 'renter_id,listing_id'`; removal is a
delete matching `renter_id` + `listing_id`. Each action touches ONLY its own
flag: liking never changes `hidden`, and hiding never changes `liked`. Leaving
the other flag out of the upsert payload is what preserves it, so don't
"complete" the payload by adding it.

All swipes reads and writes go through src/lib/swipes.js. Don't call
supabase.from('swipes') anywhere else.

## Feed.jsx invariant
`hiddenIds` is loaded once on mount and then frozen. It is the server-side
exclusion list, and `.range()` offsets depend on it staying stable. Listings
hidden during the session go into the separate `sessionHidden` Set and are
filtered client-side. For a signed-out visitor `hiddenIds` is an empty list,
and still frozen.

Do NOT "fix" this by keeping `hiddenIds` in sync with what the renter hides. That
reintroduces a bug where one listing is silently skipped per hide: every later row
shifts down by one, so the next page starts a row late.

`hasMore` is computed from the raw row count, before client-side filtering, so a
page that filters down to fewer than 10 rows does not end the feed early.

## Verification
- The daily job is api/_daily-job.js, run by the cron route
  api/alerts-digest.js. Four stages in this order, each isolated so one
  failing does not stop the next: a small database read, the alert digest,
  the freshness check, the licence re-check. The answer names each stage
  ok, failed, off or deferred, and is HTTP 500 when a stage failed. Digest
  and freshness emails carry an idempotency key, so a repeated run sends
  nothing twice. The freshness question is SENT before asked_at is written:
  a listing never goes Off-market when its poster was not asked. Don't
  reorder that.
- Freshness check (behind LISTING_FRESHNESS_ENABLED, off in Production):
  api/_freshness.js, run from the existing daily cron in
  api/alerts-digest.js. Every 14 days the poster of an active listing gets
  "Is this still available?" with signed Yes and No links
  (api/listing-freshness.js). No answer in 4 days sets the listing
  Off-market and tells the poster. It only ever moves active -> off_market,
  or back to active when the poster taps Yes on a listing this check took
  down. It never deletes, and never overrides a status the poster set.
  State is in listing_freshness (53-growth.sql), written by the server only.
- "Verified" badge: src/components/VerifiedBadge.jsx asks
  listings_verified() (53-growth.sql). The database decides: approved poster,
  live listing, address matched, no open flag, no unresolved report. Never
  compute it in the browser, and never show it on a listing from the web.
- /admin poster review also shows whether the email domain matches the
  brokerage and flags free-mail addresses (src/lib/emailDomainCheck.js).
  Information only. Approval stays a person's click.
- Safety words for renters: SAFETY_LINE in src/lib/scamWords.js ("No one on
  Cuna should ask you to pay before a viewing...", no rent or lease words so
  it fits a sale) shows on every listing
  (src/components/listing/detail/SafetyNote.jsx with Report this listing: in
  the foot on a phone, in the actions card on a wide window) and as one line
  in RequestTour.jsx. It shows with or without the Verified badge.
- Message note: when a poster's message asks for money before a viewing, a
  wire / Zelle / gift card / crypto payment, to move off Cuna, says the
  owner cannot show the home, or asks for an SSN or a code, the renter sees
  one quiet line under it (messageWarning() in src/lib/scamWords.js, run in
  Thread.jsx in the renter's own browser). It never blocks a message, never
  sends, stores or logs anything, and is not a server check. Don't move it
  to the server: message text stays private. Rules match a request, not a
  mention ("We accept Social Security income" and "out of town this
  weekend" are fine).
- /admin -> Flags shows one card per listing, riskiest first, each reason
  with its code (src/lib/flagReview.js: words and default weights per code; a
  `weight` column from the database wins; for 68's broad kinds the rule named
  in `detail` gives the words). The only flag write is admin_resolve_flag().
  Above it, with 68 applied, "Waiting for a check"
  (src/components/admin/AdminHolds.jsx): held listings with reasons, open
  flags and description, Approve / Refuse through admin_decide_hold() (Refuse
  asks first). Before 68 it renders nothing. Tests: `npm run test:listings`.
- Signed links in emails use api/_links.js. The key is LINK_SIGNING_SECRET,
  or one derived from SUPABASE_SERVICE_ROLE_KEY. Server only.
- Listing risk check (no catfish listings): src/lib/listingRisk.js (pure,
  tested) scores a listing from facts only: scam wording in the description
  (money apps, paying by gift card, money before a viewing, keys by mail,
  "No viewings.", WhatsApp / text only; a wire or crypto is high for a
  rental, medium for a sale; an owner who is away is medium), a phone
  number, email or link in the description, a price under a FIXED floor per
  bedroom count (Cuna has too few listings for a typical price; DOF data is
  sales only), the same address and unit under another poster, a photo that
  matches the poster's own listing at another address (dHash,
  src/lib/photoHash.js), a burst of new listings (more than 10 a day in a
  poster's first week, 25 ever). Honest phrases ("no holding fee", "never
  send money before...", "proof of funds", a BBL or licence number) are taken
  out first (NEUTRAL). HONEST in tests/listings-risk.test.mjs is the list of
  real sentences that must stay clean; add to it when a false positive is
  found. High = not saved, the poster is told what to change. Medium = the poster is asked. Post
  listing, Edit listing and BulkUpload run it before saving; the database
  facts come from src/lib/listingRiskFacts.js (the pages keep their own
  .from('listings') counts). Shown by src/components/post/RiskNotice.jsx.
- Price bands (src/lib/listingQuality.js PRICE_BANDS): rent $500 to
  $250,000 a month, sale $50,000 to $100,000,000. 68 refuses outside them
  only when the price or type is set or changed.
- 68-no-fake-listings.sql (cuna-security, DRAFT, NOT APPLIED) runs the same
  wording and price rules in a trigger (listings_risk_gate), refuses high
  with SQLSTATE P0001 and hint `cuna_listing_risk:<id>` (serverRiskMessage()
  turns it into words), HOLDS a medium listing off market when its poster is
  not established (no other listing approved here and none live 14 days ago
  in listing_events; a listing inserted as Rented does not count), and
  flags the rest (listing_flags gets four kinds: scam_wording,
  contact_details, duplicate_address, posting_burst; `detail` names the
  rule). An approval holds for that address; a live listing moved to
  another address is asked about again. Wording is checked even while a hold
  is open. It stores photo hashes in listing_photo_hashes (owner insert,
  admin read through a function). LIMIT: only Post listing and Edit listing
  send hashes; CSV rows and direct API writes are not photo-compared. The
  pages feature-detect it with listing_risk_version(); before it is applied
  nothing is held. listing_risk_wording()'s lines are GENERATED from
  WORDING_RULES and NEUTRAL (sqlWordingRows(), sqlNeutralSteps()); the test
  checks the script carries them word for word when the cuna-security
  folder is next to the repo. Patterns use only what Postgres reads the same
  way (see the comment in listingRisk.js). Tests: `npm run test:listings`.

## Agent verification (behind POSTER_VERIFY_ENABLED / VITE_POSTER_VERIFY_ENABLED)
An agent is checked by machine before a listing can go live: the license
with New York State, then one proof that ties the license to the person.
Design: docs/verification-design.md. What was built, name by name:
docs/verification-build-contract.md (it wins where the two differ; its
section 12 lists what was left out). OFF until 60-verify-agents.sql is
applied; with the flags off /register/pro, /admin approval and the badge
are exactly the old ones, and nothing calls a table or function of 60.

- Levels: 0 nothing proved, 1 the license is on the State's active list
  under the account's name, 2 the person is proved (work email, or a person
  at Cuna). Only level 2 publishes. States: open, in_review, refused.
  An account approved before this flow keeps publishing for 30 days after
  it first checks its license (l2_due_by); it is not touched until then.
- A refused account comes back only by an admin's Approve in /admin, Review,
  Refused. With a license on file that verifies it; with none (an old-flow
  account whose verification was removed) it only goes back to the start
  (`reopened`), and the person checks a license again.
- Browser: src/lib/verify.js is the ONLY file in src/ that reads the two
  flags, calls /api/verify or names a function of 60; every caller in it
  returns early with the flag off. The words and the step a poster is on
  (verifyStage) are in src/lib/verifyCopy.js (pure). Screens:
  src/pages/GetVerified.jsx (/get-verified), src/components/verify/*
  (sign-up form, "Is this you?" card, work-email step, banner, pill) and
  src/components/admin/AdminVerify.jsx (the Review tab and the brokerage email
  domains). Styles: the au-you / ac-v rules in account.css, ad-firm in
  admin.css.
- /what-cuna-does has two "Checked once" cards in capabilities.js
  (`personApproves` / `licenseCheck`); exactly one shows, by VERIFY_ON.
- One route, api/verify.js (license_claim, work_email_send,
  work_email_check, review_request, admin_decide), signed in only, 404 with
  the flag off before anything is read. It took the place of the old
  feed-import stub, so api/ still has 12 routes. Decisions are in
  api/_verify.js, database calls and the State lookup in
  api/_verify-store.js, emails in api/_verify-email.js.
- The rules are ONE pure file used by server and browser:
  src/lib/verifyRules.js (license format, name match, which State row to
  use, the surname rule, free-mail and franchise domains). Don't copy a rule
  into another file, and keep normKey() equal to SQL verify_norm_key().
- poster_recompute() is the ONE writer of profiles.verified in the new
  flow. Every other change goes through a verify_* function that calls it
  and writes a verification_events row. With the flag on, /admin approves
  and revokes through admin_decide, never by updating profiles.
- Tables (60): poster_verification, verification_events, work_email_codes,
  dos_firm_domains, verification_settings. No grant or policy for anon or
  authenticated: the browser reads through my_verification(),
  poster_badge() and the admin_* functions (all in src/lib/verify.js).
- The State lookup is data.ny.gov yg7h-zjbf, read again on the server. Only
  the number a signed-in person typed is looked up; never build a list of
  agents. The State not answering verifies nothing and stores nothing. The
  browser's own preview on the sign-up page proves nothing.
- Work-email proof (second flag, POSTER_WORK_EMAIL_ENABLED): the domain must
  be on file for that exact State firm name (dos_firm_domains, added by an
  admin in /admin; it ships EMPTY, so until then everyone goes to a person)
  AND the mailbox must carry the agent's surname (surnameInMailbox). Free
  mail, franchise-wide domains, individual brokers and referral firms always
  go to a person. A wrong "no" costs an agent a day; a wrong "yes" verifies
  an impostor. Don't loosen it to raise the pass rate.
- The surname comes from the STATE's name only (its first word, or a short
  run that opens with a particle such as DE or MC), never from the name the
  person typed: typed word order is theirs to choose, and "Public Jane"
  once made JANE a surname. It must be a whole part of the mailbox, alone
  or with the person's own given name or initials (jpublic, jane.public,
  janepublic); a shared mailbox word (ROLE_MAILBOXES: sales, listings...)
  never counts by itself.
- While a person at Cuna is looking (in_review), verify_claim_gate answers
  `already`: the license on file cannot be changed between the admin
  reading the card and pressing Approve.
- When the sign-up address did not confirm the person for a reason another
  try cannot fix, license_claim says so (`auto_code`) and /get-verified
  puts "Have a person at Cuna check" first.
- One license verifies one account, one mailbox verifies one account (unique
  indexes; the +tag is dropped before hashing).
- Addresses and codes are stored only as keyed hashes (verifyHash: the key
  is VERIFY_HASH_SECRET, or one derived from SUPABASE_SERVICE_ROLE_KEY).
  Never log an email address, a code, or a hash of either. Choose the key
  ONCE, before the first proof: setting or changing VERIFY_HASH_SECRET, or
  rotating the service-role key while it is derived from it, changes every
  hash, so "one mailbox, one account" forgets every address already used
  and codes that are waiting stop working.
- The sign-up address pass trusts auth.users.email_confirmed_at, so it
  needs Supabase's "Confirm email" setting ON. And while
  INQUIRY_TEST_RECIPIENT is set in Production every code goes to that
  inbox, not to the agent: clear it before the work-email flag goes on.
- verification_events has no foreign key on purpose: the audit rows (license
  number, the State's name for it, the address hash) stay after an account
  is deleted. Say so in docs/delete-account-policy.md before 58 goes on.
- Emails: the code, "You are verified on Cuna", "About your Cuna
  verification" (refused, with one of REFUSE_REASONS), and "someone is
  waiting for review" to VERIFY_ADMIN_EMAIL (no address of the person
  waiting in it). Outside Production only to INQUIRY_TEST_RECIPIENT.
- Daily re-check (LICENSE_RECHECK_ENABLED): api/_verify-recheck.js, run from
  the cron in api/alerts-digest.js. A DRY RUN unless
  LICENSE_RECHECK_DRY_RUN=false: it counts same / changed / missing and
  writes nothing. Even live it never pauses, emails or un-verifies anyone,
  and records nothing when the State's file itself looks wrong. The whole
  run has RECHECK_DEADLINE_MS (20 seconds) so a slow State cannot use up the
  cron's time before the alerts digest; past it the answer is `timeout`.
- The 30-day grace of an old-flow account ends only when poster_recompute
  next runs for it: at a verification step, or by the LIVE re-check
  (LICENSE_RECHECK_DRY_RUN=false). In a dry run nobody's grace ends.
- The people badge says "Licensed agent" (LicensedAgentPill, from
  poster_badge()), with State data, not what the agent typed. The listing
  chip "Verified" is a different thing and is not touched.
- Wording: "license". Never "suspended", "revoked", "background checked",
  "vetted", "trusted", "guaranteed", and nothing about a phone.
- 61-verify-harden.sql (later, with 61-verify-switch.sql) makes the database
  refuse any other writer of profiles.verified and locks the typed license
  fields. Until then that is a rule of the code, not of the database. Turn
  the switch off together with the flags.
- Settings (server, defaults): VERIFY_CLAIMS_PER_DAY 10,
  WORK_EMAIL_CODES_PER_ACCOUNT_DAY 5, WORK_EMAIL_CODES_PER_ADDRESS_DAY 3,
  WORK_EMAIL_CODES_PER_DOMAIN_DAY 20, WORK_EMAIL_MAX_WRONG 5,
  WORK_EMAIL_CODE_TTL_SECONDS 600, WORK_EMAIL_RESEND_WAIT_SECONDS 60,
  SOCRATA_APP_TOKEN (optional).
- Tests: `npm run test:verify` (fake State, fake store, fake mailer).

## Team, invitations and listing agents (script 70, no flag)
/team is a brokerage's team (46-wave4-broker-tools.sql: brokerages,
brokerage_members, brokerage_team(), brokerage_add_member()). Script 70
(70-brokerage-invites-colisting.sql, in cuna-security/, APPLIED 2026-12-25
together with 68 and 69; do not re-run) adds invitations that need a yes,
handing the team over, and more listing agents on a listing.
71-close-add-member.sql (APPLIED 2026-12-25; do not re-run) closed the old
"add without asking" function; script 72 (next section) needed it first.

- Words: the person who runs a team is `brokerages.owner_id` and role
  'owner' in brokerage_members, as 46 made it. There is no 'principal'
  value; don't add one. On screen (roleLabel in src/lib/teamRules.js) that
  person is "Owner" until script 70 answers, then "Principal broker" ONLY
  when the State's record says they hold a broker license, and "Team owner"
  otherwise. Generic sentences and the SQL's own messages say "team owner".
  Help text (helpContent.js) says "A brokerage's broker invites verified
  agents", which is true with 70 and stays true with 72.
  Every existing policy keys on owner_id, so handing the team over moves
  owner_id and nothing else.
- No flag. The browser FEATURE-DETECTS: src/lib/teamInvites.js is the ONLY
  file in src/ that names a function of script 70, through one caller
  (createTeamCaller). "Missing" means PGRST202, or an answer that names the
  CALLED function as not found; a 42883 from inside a function that exists
  is a real failure and is shown as one (isMissingFunction(error, fn)).
  "Missing" is remembered for the page load and ten minutes in the tab, and
  every caller then draws the old screen or nothing: Team shows the old
  roster, "Owner" and "Add an agent" (`has70` false); the Dashboard, Edit
  listing, the listing page and the agent page show nothing new. Keep any
  new control behind `has70` or in a component that returns null.
- Because the app switches itself on when 70 lands, Privacy (8D and the two
  lists above it) and Terms already describe it, worded to be true before
  and after. Keep them in step with any change here.
- Tables (70): brokerage_invites, brokerage_principal_offers,
  listing_agents. No grant and no policy for anon, authenticated or
  service_role. Every read and write is a definer function. Don't add a
  `.from()` on any of them.
- Inviting (Team, the owner only): brokerage_invite(email) makes a PENDING
  invitation and returns a link token once. Someone already a verified
  agent on Cuna sees it on their Dashboard; anyone else gets the link from
  the inviter. Cuna sends NO email for any of this, and the screen says so
  ("Copy this link and send it to them"). Don't add an email here without
  the rules of the outside-agents section.
- The link is /register/pro#invite=<64 hex>: the token is in the FRAGMENT,
  never the query, so it is not sent to a server, a log or a Referer.
  src/main.jsx reads location.hash on every page
  (takeInviteFromLocation in src/lib/inviteToken.js, import-free), keeps
  the token in localStorage (30 days; dropped at sign-out) and takes it out
  of the address bar with history.replaceState. The first signed-in agent
  or owner account ties it to itself (brokerage_invite_claim, called from
  useTeamRequests). The database stores only the token's SHA-256. The
  sign-up page shows one line from brokerage_invite_peek (the brokerage's
  and the inviter's names only; open to visitors on purpose).
- A link opened by the WRONG person joins nobody: when the account that
  opens it does not have the typed address as its own confirmed sign-in
  address, the invitation is marked needs_confirm and cannot be accepted
  until the owner confirms on Team ("Opened by NAME (different email).
  Confirm?", brokerage_invite_confirm). A new link unties whoever opened
  the old one. An account whose confirmed address IS the typed one needs
  no link at all.
- The typed address is kept only while the invitation is open: every
  answer, cancel and refusal sets it to null (a check constraint holds
  that), and team_invites_sweep() closes an unanswered one 30 days after
  its link ran out. There is NO timer: the sweep runs when anyone makes,
  opens or answers an invitation. A daily-job step would make it exact.
- An invitation NEVER verifies anyone and never lets anyone publish.
  Accepting (brokerage_invite_respond) needs a verified poster on no team.
  Nothing in script 70 writes profiles, listings, inquiries or
  notifications. Keep it that way.
- The team is handed over (brokerage_principal_offer) only to a verified
  member who holds a broker license, and moves only when that member
  accepts; the one who offered becomes an agent. "Broker license" is
  team_broker_licence(): the State's record under the badge rule of script
  60 (level 2, open, proof for the license on file; contains BROKER, not
  ASSOCIATE, not SALES). A type typed at sign-up NEVER counts: nothing in
  the database says whether verification is on in the app, so there is no
  safe fallback. An associate broker cannot be the principal broker.
- A member leaves with brokerage_leave(); the owner hands the team over
  first. Removing an agent is still the old delete on brokerage_members.
  Either way the trigger brokerage_members_cleanup takes their name off
  teammates' listings and theirs off their own, and closes an open offer.
- Listing agents: a listing keeps its ONE poster_id. Leads, messages, the
  Verified chip and every existing rule stay with the poster. The poster
  (nobody else, not even the owner) names up to 3 verified members of
  their own brokerage in Edit listing
  (src/components/team/ListingAgentsSection.jsx); each must accept; the
  agent can take their name off in any state, the poster only a waiting or
  accepted one (a "no" cannot be wiped to ask again; one re-ask a week).
  Listing agents get NO access to the listing's requests or messages:
  don't add it without a decision about what renters are told.
- What renters see: AgentCard.jsx draws the poster and then the ACCEPTED
  listing agents (listing_agents_public: verified, same brokerage as the
  poster, checked on every read; nothing for a listing never shown, that
  is off market with no photos, or de-listed), each with the same row and
  badge rules, under the ONE heading "Listed by" (it never changes, so
  nothing shifts). AgentPage.jsx adds the homes a person is an accepted
  listing agent on (agent_colistings) after their own; its contact buttons
  stay about their OWN homes. ListingCard and listings_verified() are not
  touched.
- What is waiting for a yes or no (invitation, offer of the team, listing
  request) comes from my_team_requests() and shows in the Dashboard's
  "Needs attention" and on Team (src/components/team/TeamRequests.jsx).
  Nothing is inserted into `notifications`. Each Accept / Decline / New
  link / Cancel button carries an aria-label that names its row.
- New York, information only: Team shows each member's license type
  (State record or "as entered") and tells the owner whether the State's
  record names this brokerage (stateBrokerageCheck in teamRules.js;
  company endings like LLC and NY aside). It blocks nothing; a test keeps
  it out of every rule that allows or refuses.
- Still open after 70 and 71: the owner can edit a member's listing
  ("Brokerage owners update team listings", 46). Narrowing it to status
  only is a later, non-additive script (docs/verification-plan.md 4.7).
- The rules are pure, in src/lib/teamRules.js; the database decides, the
  rules only choose what a screen offers. Tests: `npm run test:team`.

## Verified brokerages (script 72)
A State-verified brokerage is a team that a licensed broker tied, with one
button, to the business name on their own saved State license record.
72-verified-brokerages.sql (cuna-security/) was APPLIED 2026-12-25, after
71; do not re-run. No flag: the browser feature-detects, as with 70.

- The database decides everything, on every read: who may open
  (brokerage_open), whether a brokerage is live, who is shown
  (brokerage_public, brokerage_of, brokerage_my_state). So a lapsed license
  or a changed record hides a page with no timer and no admin step. The
  browser only picks words and buttons. Never work out "live" or "shown"
  in src/.
- The name is the State's. It is never typed: no screen for a verified
  brokerage has a text field, and after 72 the browser can no longer insert
  or rename a brokerages row. Don't add a name field, an alias or a rename.
- Exact key match only. A person is under a brokerage when their saved
  State business key EQUALS the brokerage's key. No fuzzy match, no merge
  of spellings ("COMPASS" and "COMPASS INC" are two firms). The loose
  stateBrokerageCheck in teamRules.js is information for a typed-name team
  and must never decide anything here; a test keeps it out of
  brokerageTeam.js.
- Each person's own "Show me". An agent is on the public page only after
  they pressed it themself (brokerage_show_me acts for the caller only; the
  browser passes no id). Joining a team, being invited or being added shows
  nobody. "Hide me" takes them off. Don't add a way to show someone else.
- No State query by firm name and no list of a firm's licensees: only
  people who signed up, joined and said yes appear.
- src/lib/brokerages.js is the ONLY file in src/ that names a function of
  script 72 (a test walks src/). Its "72 is missing" memory has its own key,
  so a missing 72 never switches script 70's screens off. Before 72 every
  call answers `missing` quietly and each screen is exactly today's: Team
  keeps the old "Create your brokerage" form, /brokerage/:id says "This
  page is not available.", the agent page and the listing's agent line show
  plain text. Never show an error for a missing function.
- Team (/team): src/pages/Team.jsx asks the lib first (`firm`; null means
  72 is not applied). With an answer the typed form is not drawn;
  src/components/team/BrokerageStatus.jsx draws the card that
  src/lib/brokerageTeam.js (pure) picked: open, verify a typed-name team,
  update from the State record, hidden, taken, "Show me", "Close this
  brokerage". An old tab whose typed form is refused (42501) asks again and
  redraws. The Dashboard gets one row, "Open FIRM on Cuna", from
  useTeamRequests (TeamRequests.jsx), for a broker on no team who may open.
- Public: src/pages/BrokeragePage.jsx (/brokerage/:id) with
  src/lib/brokeragePage.js; the "Verified brokerage" mark is
  src/components/BrokerageMark.jsx; the links from the agent page and the
  listing's agent line come from src/lib/brokerageLink.js. No email, phone,
  license number, address or contact button on the brokerage page; contact
  goes through a listing.
- Known limit: Cuna knows only the State record it SAVED at the person's
  last license check, so a move or a renewal is seen when they check again,
  or when the saved expiry date passes.
- Privacy and Terms do not describe the public brokerage page yet; that
  wording is Joseph's call. capabilities.js has no card for it yet.
- Tests: `npm run test:brokerage` (the lib, the public page, the links) and
  `npm run test:team` (tests/team-brokerage.test.mjs: the Team words).

## Reads that can outgrow one request
Supabase's API returns at most 1,000 rows per request and says nothing when
it stops there. A bigger .limit() is not honoured. Every read that can grow
picks one of three, and never a plain open query:
- a count is meant: { count: 'exact', head: true }
- every row is needed: readAll() in src/lib/readAll.js (pages with .range();
  the query MUST end its ORDER BY in a unique column and should ask for
  { count: 'exact' }). Ids go through readInChunks() (100 per request).
- a page is meant: an explicit limit plus words on screen from cutNote()
  ("Showing the newest 200 of 1,350 posters.") and a way to see the rest.
- The growing reads live in src/lib/bigReads.js (client passed in, pure,
  tested): dashboard listings, stats, leads, market prices,
  admin pages, newestOf() for threads. Swipes reads stay in swipes.js
  (getMySwipes pages by listing_id). The server's are readActiveListings()
  in api/_freshness.js and readCityListings() in api/_ai-city.js.
- A read that fails part way answers an error, never half a list. A caller
  that hands on only { data, error } wraps readAll() in whole(), so meeting
  the 20,000-row ceiling is an error too.
- /admin Posters, Reports and Flags show the newest 200 and a "Show more"
  button (ShowMore in src/components/admin/shared.jsx, moreAdminRows() in
  bigReads.js).
  Don't cut an admin list without it.
- A thread shows its newest 500 messages; newestOf() says `earlier` and the
  inbox shows EARLIER_LINE (src/lib/messaging.js) at the top.
- Saved (/history) reads all swipe rows but loads homes 24 at a time.
- The map shows at most MAP_PIN_LIMIT pins and says so at the limit
  (mapPinNote; Feed keeps the pin read's own row count in pointsCount).
- Indexes: 63-indexes.sql (six; APPLIED 2026-12-18, do not re-run).
- Tests: `npm run test:listings` and `npm run test:growth`
  (tests/listings-cutoffs.test.mjs, tests/growth-cutoffs.test.mjs, fake
  client in tests/cutoff-fakes.mjs). A test fails on any .limit() over
  1,000 in src/ or api/.

## Today (/admin, the first tab)
The owner's morning page. Counts and states only.
- ONE database function, admin_today() (64-admin-today.sql): security
  definer, checks is_admin itself, returns one jsonb, granted to
  authenticated only. It returns counts, sums, booleans, status names and
  times. Never a name, an address, an id or any text a person typed. Don't
  add a second function for this page and don't read a table from it.
- A part whose table is missing comes back null, and the page says "Not
  available". Never turn a null into a zero, or into "Running".
- src/lib/adminToday.js is pure and takes the Supabase client as an
  argument. loadAdminToday() answers ok, missing, refused or error and never
  throws. src/components/admin/AdminToday.jsx draws it.
- The /admin panels are src/components/admin/Admin*.jsx. The pieces they
  share (PanelError, PanelLoading, Fact, OpenResolved, ResolveForm,
  ShowMore, Stat, StatTable, usd, dayLabel) are in
  src/components/admin/shared.jsx; import them from there.
- 64 is APPLIED (2026-12-18), so /admin opens on Today. Without it (a
  copy of the database that lacks it) the tab says the numbers are not available yet and
  shows none, and /admin opens on the review queue (todayMissing() in
  Admin.jsx, once per visit). After 64 it opens on Today with no code change.
- The AI daily cap is a server setting, not in the database: the percent is
  worked out from the admin part of /api/ai?feature=usage. No cap, no
  percentage.
- Not recorded, so not shown: when the daily job last ran (job_runs from 65
  is not read by this page yet), and failures of tour request, question,
  alert and sign-up emails. Only message emails record a failure.
- "Needs your click" links only to tabs that exist in this build (the ids
  in Admin.jsx's `tabs`). A new queue goes into needsClick() with its tab.
- Tests: `npm run test:admin`.

## Hearing about failures
- The daily job (api/_daily-job.js) emails the owner ONLY when a stage
  failed: one short plain-text email built by api/_job-report.js from stage
  names, states and counts. Never a daily "all fine" email, never an
  address, a name, a listing or email text in it. It goes to
  VERIFY_ADMIN_EMAIL (default team@hellocuna.com) through recipientFor(),
  so outside Production only to INQUIRY_TEST_RECIPIENT.
- One email per day per failure: the key (ownerAlertKey) is the day plus the
  failed stage names and their codes. Never put the counts, the commit or a
  time in the key. A repeat the provider refuses (409) counts as told.
- The owner email and the run record happen AFTER the answer is decided and
  never change the job's status. Both are time-limited (JOB_TAIL_MS; a test
  holds it inside vercel.json's 60 seconds).
- Each run is recorded with job_run_record() into job_runs
  (65-job-runs.sql, APPLIED 2026-12-18): times, states, short codes, counts. Service role only,
  written only by that function. With the script not applied the job logs
  one line and carries on. Don't add a text column to job_runs. The four 65
  files are generated by cuna-security/tools/gen65.py; change that, not them.
- GET /api/ai?feature=site (api/_health.js) is the uptime check: 200 or 503
  and { ok, commit } only. Never add a reason, a count or a setting to the
  answer. The reason goes to the function log as one word (not_configured,
  timeout, unreachable, http_ and the status number). A good answer is kept
  60 seconds, a bad one 10. /api/ai?feature=health is the older check of the
  ASSISTANT and is a different thing.
- Tests: `npm run test:growth`.

## Link previews, sitemap and robots
- A person's browser at /listing/:id always gets the app shell. Only link
  preview fetchers and search engines (BOT_NAMES in api/_share.js; the same
  list is spelled out in the vercel.json rewrite, a test keeps them in step)
  are sent to api/recorded-sales.js, which hands off to api/_share.js. It is
  not a 13th route; don't make it one. A name in BOT_NAMES must be one only a
  fetcher sends ("Pinterestbot", never "Pinterest" or "Snapchat": those apps'
  own browsers are people).
- Only Active and In contract listings get a preview or a sitemap line;
  anything else is a real 404 that says nothing. The page is facts about the
  home only (address, price via priceText(), beds, baths, size, area, first
  photo). Never the poster, a brokerage, contact details or the description
  text. Every value goes through esc().
- A listing answer is never given to the CDN (no s-maxage): the same address
  serves the app to people. It is kept in the function's memory for 5 minutes.
  The sitemap answer has one spelling; anything extra in its query is refused
  before a row is read.
- public/robots.txt and public/sitemap.xml (an index) are committed; no build
  script writes them. robots.txt closes /api/ except /api/market and
  /api/recorded-sales, which public pages load their numbers from; if a public
  page starts loading from another /api/ route, add an Allow line. The build
  writes sitemap-pages.xml (scripts/prerender-sitemap.mjs);
  /sitemap-listings.xml is live from the database.
- A listing's page for crawlers also carries schema.org data
  (listingJsonLd() in api/_share.js): an Offer with the price about an
  Apartment or Residence, the same facts the page prints and nothing more,
  escaped as agentJsonLd() does it. A listing that is not live gets none.
- /feed, /market, /help, /what-cuna-does, /terms and /privacy each get a file
  with their own title, description and canonical link (PAGE_META in
  src/lib/landingContent.js; the build's loop writes them). A page added
  there must also be in STATIC_PATHS (scripts/prerender-sitemap.mjs).
- /brokerage/:id is public and indexable but is in no sitemap:
  brokerage_public() answers for one id and does not list them. It is found
  through links from agent and listing pages.
- Setting up Google Search Console: docs/search-console.md.
- Signed-in pages, and the sign-in doors (/login, /register, /register/pro,
  /forgot-password), get X-Robots-Tag: noindex in vercel.json, not a robots
  Disallow. When a signed-in route is added, add it to that rule. Never put
  /app.html or /api in that rule: every public page without a file of its own
  is rewritten to /app.html.
- A Production build that writes no (or too few) neighborhood pages fails on
  purpose (buildProblem(), "BUILD STOPPED"); the previous deploy keeps
  serving. PRERENDER=0 still skips.
- The default share picture is public/share-card.png, made by
  `node scripts/share-image.mjs` (macOS sips). index.html names it; titles and
  descriptions are per page and are not in index.html.
- Tests: tests/growth-share.test.mjs (`npm run test:growth`).

## Hard rules
- Two addresses, one mailbox. People are told to write to
  support@hellocuna.com (CONTACT in helpContent.js, CONTACT_EMAIL in
  landingContent.js, TEAM_EMAIL in brokerageTeam.js, Privacy and Terms).
  Cuna's emails are still sent FROM team@hellocuna.com, and owner notices
  go there; Privacy says "from team@hellocuna.com" where it describes a
  sender. support@ is an alias that delivers into the team@ mailbox.
  hello@hellocuna.com no longer exists (removed 2026-12-29).
- Never use a VITE_ prefix for secrets. Vite bakes those into the browser bundle.
  Server-side keys go in Vercel env vars and are read only inside /api/ functions.
- FARE Act: listings must disclose all fees. No tenant-paid broker fee option
  exists or should be added.
- Fair housing: listing descriptions must not state preferences about tenants.
- You have no database access. The anon key in .env.local cannot run migrations or
  admin queries. When a change needs SQL, write the SQL and hand it to Joseph to run
  in the Supabase SQL editor — don't attempt it via curl or the REST API.
- When writing that SQL: `auth.uid()` is NULL in the Supabase SQL editor. Joseph is
  connected as `postgres`, not as an authenticated user, so any `where id = auth.uid()`
  silently returns zero rows. Filter by an explicit id, or order by `updated_at` /
  `created_at` and take the most recent rows.
- Say what the diff is before pushing. Every push to main deploys to production.
- The tour and question emails (api/_inquiry.js, sent by api/send-inquiry.js)
  have an `esc()` HTML-escaping helper on every value. It is a security fix,
  not debug instrumentation — never remove it.
- api/send-inquiry.js must never send for a caller it has not verified, and
  never take an address or email text from the request. Tests:
  `npm run test:inquiry`.
- `preferred_times` in `inquiries` is jsonb, not a Postgres array.
- `inquiries.kind` is 'tour' (default) or 'question' (34-saved-alerts.sql). A
  question has a message and no tour_type.
- `listing_events`, `notifications`, `listing_open_houses` are written or gated
  by database triggers (33/34 scripts). Never insert into listing_events or
  notifications from the client; cancel an open house by setting cancelled_at.
- If a security check blocks an action (2FA or authenticator code, password
  re-entry, confirmation prompt, permission error), stop and ask Joseph. Do not
  find another route to the same result.

## Flags
Every feature below ships with its Production flag OFF; Joseph turns them
on. A server flag and its browser twin are set together. VITE_ flags are
read at build time, so changing one needs a redeploy.

| Feature | Server | Browser |
|---|---|---|
| AI features | AI_ENABLED (AI_FEATURES allowlist) | VITE_AI_ENABLED (VITE_AI_FEATURES) |
| Ask Cuna chat | AI_CHAT_ENABLED | VITE_CHAT_ENABLED |
| Ask Cuna starts from the saved search | AI_CHAT_PROFILE_ENABLED (needs the Privacy sentence in section 8F) | none (the browser asks the server) |
| Web search in the chat | AI_WEB_SEARCH_ENABLED | VITE_AI_WEB_SEARCH_ENABLED (shows the "Look beyond Cuna" card on /what-cuna-does, the "Look on other sites" buttons in Browse, and "and the wider web" in the sentence over the front page's Ask Cuna box) |
| Messaging | MESSAGING_ENABLED | VITE_MESSAGING_ENABLED |
| Replies by email | MESSAGING_REPLY_BY_EMAIL | VITE_MESSAGING_REPLY_BY_EMAIL |
| Messaging outside agents | OUTSIDE_MESSAGING_ENABLED (OUTSIDE_DRY_RUN_TO for a test inbox; set to something that is not one address, the feature is OFF) | VITE_OUTSIDE_MESSAGING_ENABLED |
| Add your photos (an outside agent claims a listing) | OUTSIDE_CLAIM_ENABLED | VITE_OUTSIDE_CLAIM_ENABLED |
| Lead email, second design | LEAD_EMAIL_V2 (LEAD_EMAIL_V2_SINCE: the date and time the new SUBJECT starts for conversations; set once with the flag, never moved) | none |
| Move-in date in a message lead | LEAD_EMAIL_SHARE (only with LEAD_EMAIL_V2; needs the Privacy sentence first) | none |
| Phone verification | PHONE_VERIFY_ENABLED | VITE_PHONE_VERIFY_ENABLED |
| Delete my account | none (the database function is the gate) | VITE_ACCOUNT_DELETE_ENABLED |
| Availability check | LISTING_FRESHNESS_ENABLED | none |
| Agent verification | POSTER_VERIFY_ENABLED | VITE_POSTER_VERIFY_ENABLED |
| Work-email proof | POSTER_WORK_EMAIL_ENABLED | VITE_POSTER_WORK_EMAIL_ENABLED |
| Daily license re-check | LICENSE_RECHECK_ENABLED (LICENSE_RECHECK_DRY_RUN, on unless set to false) | none |
| Installable app | none | VITE_PWA_ENABLED (on unless set to false) |
| Sign in with Google | none (the provider is set up in Supabase Auth) | VITE_OAUTH_PROVIDERS (`google`; ON in Production since 2026-12-25) |
| Agent verification | POSTER_VERIFY_ENABLED | VITE_POSTER_VERIFY_ENABLED |
| Work-email shortcut for agents | POSTER_WORK_EMAIL_ENABLED | VITE_POSTER_WORK_EMAIL_ENABLED |
| Daily license re-check | LICENSE_RECHECK_ENABLED (dry run unless LICENSE_RECHECK_DRY_RUN=false) | none |
| Daily email limit and lead tracking | EMAIL_BUDGET_ENABLED (EMAIL_DAILY_LIMIT 100, EMAIL_LEAD_LIMIT 90, EMAIL_OTHER_LIMIT 70; needs script 74) | none |

`WHAT_CUNA_DOES_READY` in src/lib/nav.js is a constant, not an env flag: it
is true now that /what-cuna-does exists, and every link to that page reads it.

## Cuna's assistant (AI)
Every model call (except the chat, below) happens in ONE server function,
api/ai.js, through the shared pipeline in api/_ai.js: cache, daily usage allowance, model call, grounding
check, fair-housing scan, usage log. Features are small handler files listed in
api/_ai-registry.js. Don't add a second endpoint or call the model anywhere
else, and never from the browser.

- Model names, prices (tokens and web searches), the allowance and the house
  rules live in api/_ai-config.js and nowhere else. Haiku for cheap
  high-volume work, Sonnet for recommendations and write-ups.
- Limits are a daily usage ALLOWANCE in estimated cost, not request counts:
  AI_USER_DAILY_ALLOWANCE (default $2.00, signed in),
  AI_VISITOR_DAILY_ALLOWANCE (default $0.30, logged out) and the global
  AI_DAILY_COST_CAP (default $20; when reached the assistant pauses for
  everyone until midnight New York time). Checked in the database by
  ai_begin() (50-ai-allowance.sql). A cached answer costs nothing.
- People see a percentage of their allowance (src/components/AiUsage.jsx,
  inside AiLabel), NEVER a dollar amount. Dollars appear only in /admin.
  /api/ai sends `usage: { percent, level, paused }` with every answer.
- ANTHROPIC_API_KEY is server-only. Never a VITE_ variable, never in src/.
- Kill switch: AI_ENABLED (server) and VITE_AI_ENABLED (client). Off means
  every AI surface is gone and search and filters work as before. AI_FEATURES / VITE_AI_FEATURES are optional allowlists for switching
  on one feature at a time. The browser reads its flags only in src/lib/ai.js.
- Every AI feature ships with its production flag OFF. Joseph turns them on.
- Every answer is grounded in rows the server fetched and handed to the model.
  The handler validates the answer against those rows (a neighborhood or
  listing the model names must be one it was given) before anything is shown.
- Every output goes through scanAssistantOutput() in src/lib/fairHousing.js on
  the server: one regeneration with a stricter instruction, then the neutral
  fallback. Don't loosen that list to make an answer pass.
- ai_usage holds counts, model, tokens, web-search counts, cost estimate and
  error codes. Never what a person typed or what the assistant answered,
  never a raw IP. ai_usage and ai_cache are service-role only (49-ai.sql);
  admins read aggregates through admin_ai_costs() and admin_ai_days()
  (50-ai-allowance.sql).
- Production refuses to run the assistant without SUPABASE_SERVICE_ROLE_KEY
  (no limits without it). Previews without the key use in-memory limits.
- Web search is off unless AI_WEB_SEARCH_ENABLED=true, and never fetches
  StreetEasy pages or stores another site's content. Only "Ask about this
  listing" uses it, and only after Cuna's own data had no answer
  (api/_ai-listing-qa.js): search results only, no page fetching, every
  cited page linked, the answer never cached. A web answer with no cited
  page is thrown away.
- Poster assistant (allowlist name `poster`): "Fill from notes"
  (api/_ai-fill.js; every value must be quoted from the notes and is checked
  on the server, so nothing is guessed; notes are never stored; nothing
  saves), "Listing checkup" (src/lib/listingCheckup.js, plain rules, no model
  call; only the wording fix in api/_ai-checkup.js uses the model) and
  "Posting help" (api/_ai-help.js; answers only from src/lib/helpContent.js
  and POSTING_RULES in that file, otherwise support@hellocuna.com). Keep
  POSTING_RULES in step with the posting forms when their rules change.
- Tests: `npm run test:ai` (fake model, fake store; no network, no cost).

## Ask Cuna (the chat)
Ask Cuna is the chat that replaces the separate AI boxes. It is the ONE
exception to "every model call happens in api/ai.js": it has its own
streaming route, api/chat.js, because an answer is streamed and the model
calls tools. It still uses the same foundation: ai_begin() allowance and cap,
the ai_usage log without content, the fair-housing scan, ANTHROPIC_API_KEY
server-side only. Don't add a third model endpoint.

- Flags: AI_CHAT_ENABLED (server) and VITE_CHAT_ENABLED (browser), on top of
  AI_ENABLED / VITE_AI_ENABLED. With the chat flags off the site is exactly
  the pre-chat site (SmartSearch, AssistantPanel, AskAboutListing,
  NeighborhoodGuide and PostingHelp still render). With them on, those five
  are hidden and the chat takes their place. Don't delete them until Joseph
  says the chat is staying.
- api/_chat.js is the loop, api/_chat-tools.js the tools, api/_chat-check.js
  the pure checks. Tools only READ Cuna's data or draw a card. Nothing is
  saved or sent on the server: save listing, save search and tour request
  happen in the browser after the person taps Confirm on a card, through
  the existing paths (swipes.js, savedSearches.js, RequestTour.jsx).
- Cards are built by the server from Cuna's rows, never from the model's
  words. A Cuna listing card can only come from search_cuna_listings. A web
  link card is kept only if its URL came back in that message's search
  results (webCards() in _chat-check.js). No page fetching, no photos or
  descriptions from other sites, no table of other sites' listings.
- A web link card's price and fees are read by the server from the
  passages cited from that card's own page (listedPrice() and listedFees()
  in _chat-check.js), never from the model's words: one dollar figure worded
  as the price ("$4,200/mo", "Rent: $4,200", "Asking $1.2M"), nothing for a
  range or a page that names several prices, and the model naming another
  figure takes the price away (a different number worded as a price with
  no "$", like "4,800/mo", cancels it too). Fee lines (rentals only): "No
  broker fee", "Broker fee: ...", "Amenity fee: ...", "Application fee:
  ...", only with an amount stated AFTER the fee's name (a figure before it
  is often the rent), a percentage only with what it is of ("15% of annual
  rent"), and "no fee" only about the home (never "no fee apartments",
  "no fee to apply", "similar no-fee rentals"). The card prints "$4,200/mo
  as listed on [site]", the fee lines, and "See all fees on [site]." ("See
  all costs" on a sale) (src/lib/webCards.js). Don't loosen the parsing to
  show more prices or fees.
- A web link card also shows, read the same way from that page's own
  words and never from the model: baths (`baths`, listedBaths(): one stated
  count from the cited passages, the title only when the passages state
  none; a range, a half bath or "Unit 3 bathroom" gives nothing; only when
  the size line has none) and the listing broker or brokerage (`broker`,
  listedBroker(): cited passages only, "Listed / Listing / Offered /
  Marketed by X", "Listing (provided) courtesy of X", "Brokerage: X",
  "Listing broker: X", "X, Licensed Real Estate Salesperson"; 60 characters
  at most; fair-housing scanned). No broker for "Photos courtesy of",
  "Presented by", a bare "Broker:", a wording after previously / last / not
  / buyer / mortgage / co-, a name with "owner", an MLS, a lender, a photo
  studio or a listing portal, a name cut at a number, or two different
  names. The card prints "Listed by X". Neither is read on a building's
  page. Don't add wordings to raise the hit rate.
- `broker` and `baths` are shown live and NEVER kept: cardsForSaving()
  (src/lib/webCards.js) takes them off before a chat is saved to the
  account (chatStore.js) and before a signed-out chat is put in the
  browser's storage (saveTabChat and carryTabChat in src/lib/chat.js).
- A web link card with a FULL street address (house number and street; an
  area alone gets none of this) is enriched in the BROWSER with Cuna's own
  and public facts: a map where a photo would be, the neighborhood, the
  nearest subway lines, and the building's city records with a link to
  /building/:bbl, under the heading "From city records and Cuna".
  src/components/chat/WebCardExtras.jsx draws it, src/lib/webCardEnrich.js
  loads it through loaders that already exist (geocodeAddress and
  neighborhoodForPoint in geocode.js, nearbyStations, buildingFacts), and
  src/lib/webCardAddress.js (pure, tested) decides whether the lookup found
  THAT building: same house number exactly, same street after streetKey(),
  no borough or ZIP that contradicts the card, and something on the card
  that says where in the city it is. The place rule: a borough only as a
  whole comma-separated part of the area ("Park Slope, Brooklyn"; never
  "Manhattan Beach" or "Brooklyn Manor"), a ZIP in the address, or an area
  that is the NAME of the neighborhood the point falls in (the same name,
  or one leading East / West / North / South / Upper / Lower apart; never a
  shared word like "Village" or "Heights"). No confident match means no
  enrichment. Never guess, and don't loosen confidentMatch().
- That enrichment runs once per card when it comes near the screen, is kept
  in a Map for the session only, and is NEVER written anywhere: not the
  database, the saved chat, localStorage or /api. A saved chat works it out
  again when opened. The map is ONE still picture (`<img>`, Mapbox Static
  Images through staticMapUrl(), the same public token as the live maps),
  never a live Mapbox map per card. The two boxes have their full size
  while it loads; a confirmed no-match removes both; a lookup that FAILED
  (network, database) is not a no-match: plain boxes, no sentence, not
  remembered, asked again the next time the card comes near. Still no
  photo, no description and nothing fetched from the other site.
- A web link card ends with ONE link to its source, worded "See photos on
  [site]" (webSourceLabel() in src/lib/webCards.js).
- Streamed text leaves one sentence at a time through SentenceGate: the
  fair-housing scan, and every dollar figure of $100 or more must be in a
  tool result, a cited search passage, or the person's own words. One redo,
  then the neutral message. Don't loosen either check to make an answer pass.
- A request that mixes something Cuna cannot advise on (safety, who lives
  somewhere, "good area") with something it can search for is never refused:
  api/_chat-intent.js reads the person's message, the model searches on the
  rest, and the SERVER adds one fixed line from ADVISORY_LINES
  (src/lib/chatNotes.js) as a `note` card after the results. The model never
  writes that line (the scan would stop it). Only a request with nothing
  searchable in it is declined. Don't move the line into the prompt.
- A web listing card needs a page that is ONE home: pageKind() in
  api/_chat-pages.js (unknown means no card). Price, beds, address and dates
  must stand in that same result's title or cited passages. A list page can
  only be a `web_browse` card with a server-built label, never a price or an
  address. Fewer than 2 single homes adds a `streeteasy` card: criteria only,
  the browser builds the link (src/lib/streetEasyLink.js); nothing is fetched.
- "Ask if it's still available" and "Found it somewhere else" (`found_home`
  card, the found_elsewhere tool) ride on the outside-agent flow and its flag.
  A typed home has no page: its stand-in link (hellocuna.com/found/...) is
  never drawn as a link.
- Chat answers are never cached. ai_usage logs feature 'chat' with counts
  and cost only.
- Saved chats (52-chat.sql): ai_chat_folders, ai_chats, ai_chat_messages,
  owner-only RLS, written by the signed-in person's own browser session
  (src/lib/chatStore.js). The server never writes a chat. A signed-out chat
  lives in sessionStorage only and is carried into the account at sign-in.
  No admin screen or function reads chat text; don't add one.
- The chat UI is src/context/ChatContext.jsx (one shared conversation),
  src/components/chat/*, src/pages/AskCuna.jsx; styles are the ck- classes in
  src/styles/chat.css. Wording: the assistant is "Cuna", the entry point is "Ask
  Cuna". Never write "Cuna's assistant" in anything a person can read.
- A listing card in the chat is the shared ListingCard (compact, photos
  static), and its rows carry `photos` and `listed_at`.
- The empty chat shows grouped example prompts
  (src/components/chat/ExamplePrompts.jsx, the lists in
  src/lib/examplePrompts.js). A chat about one listing, and a page that
  passes its own `starters`, keep the short starter cards.
- Signing up keeps the chat: when a visitor with a chat creates an account
  that needs its email confirmed, Register.jsx keeps a copy in the browser
  for up to 24 hours, stamped with the email typed (src/lib/chatCarry.js,
  localStorage key `cuna_chat_carry`; Privacy says so). Only a signed-in tab
  whose account has that email reads it; a signed-out tab never does, and
  opening a sign-in page writes nothing. Don't loosen either: on a shared
  browser that hands one person's chat to the next. It is removed when the
  chat is added to the account, on "New chat" and at sign-out. Still never
  stored on the server.
- The empty chat draws four plain prompts for a renter or visitor and the
  tabbed groups for a poster (`shownGroups()` in src/lib/examplePrompts.js).
- When a Cuna search finds nothing, the server adds the "Get an alert" card
  itself (`alertCard()` in api/_chat-tools.js, once per chat); the model is
  told not to ask. Single-home web results the model left off are handed
  back to it once (`homeCandidates()` in api/_chat-check.js); every card
  still passes webCards().
- State of the build: docs/chat-build-progress.md.

## Messaging (behind MESSAGING_ENABLED / VITE_MESSAGING_ENABLED)
A renter and the poster of a Cuna listing write to each other at /inbox.
One conversation per renter per listing; only a renter can start one.

- Tables (53-growth.sql): conversations, conversation_messages,
  conversation_reads, email_opt_outs, conversation_reports. The message table
  is `conversation_messages`; the old empty `public.messages` belongs to the
  retired match loop and is not used. Don't touch it.
- The browser has SELECT only (RLS: the two people in the conversation).
  Every write is a database function: start_conversation, send_message,
  mark_conversation_read, set_conversation_block, report_conversation. The
  limits live in messages_add(): until the other person has answered, 10
  messages an hour and 3 a day per listing; 60 an hour overall. A sender
  needs a confirmed email address.
- All client reads and writes go through src/lib/messaging.js. The UI is
  src/pages/Inbox.jsx (the list), src/components/inbox/Thread.jsx (one
  conversation, with ShareContact.jsx and ReportConversation.jsx beside it),
  src/components/MessageButton.jsx and the ms- classes in src/messaging.css.
- The bell, the tab bar, the top bar and the sidebar count unread conversations with
  my_unread_conversations(). Messages do NOT go into `notifications`.
- No admin screen or function shows message text. /admin → Messages shows
  reports with names, reason and counts only. Don't add one that reads text.
- Email: api/messages.js (notify, read, closed, emails_off + the unsubscribe
  link) and api/inbound-email.js (replies by email, Resend webhook), with the
  pure parts in api/_messaging.js and the decisions in
  api/_messaging-store.js. The email is built from the saved messages read
  back with the service role, never from what the browser sends. Outside
  Production, mail goes only to INQUIRY_TEST_RECIPIENT.
- Emails go BOTH ways: the poster gets "New lead: [beds] at [address] from
  [first name]", the renter gets "[Name] replied about [beds] at [address]"
  (messageSubject() in api/_messaging.js). The body is the lead card: a
  small label ("New lead on Cuna" / "New reply on Cuna"), a card with From,
  Home and the message, ONE button ("Reply on Cuna", to the conversation),
  then "Reply to this email to answer [first name]." and one sentence
  saying where that reply goes (the Cuna conversation, or the other
  person's own address). With no address a reply
  could go to (replyMode 'app') the email does not offer one. One switch
  for both roles: Profile → "Email me new messages" (email_opt_outs, kind
  'messages').
- One email per burst (54-message-batches.sql, conversation_email_batches):
  queueNotification() hands the email to Resend as a SCHEDULED send (two quiet
  minutes after the sender's last message, five minutes at most after the
  first) and cancels and re-queues it when another message arrives. It is
  cancelled when the recipient reads the conversation, switches message
  emails off, or the conversation is blocked. At most 6 emails an hour per
  conversation per recipient; a held email goes out later with everything in
  it. There is no cron behind this (Vercel Hobby runs cron daily), so don't
  add a timer. The table holds times, counts and the provider's id, never
  text or an address. Settings: MESSAGING_BATCH_QUIET_SECONDS,
  MESSAGING_BATCH_CEILING_SECONDS, MESSAGING_EMAILS_PER_HOUR.
- The bell waits the same way: my_message_bell() (54) counts a conversation
  only once its newest unread message is two minutes old (or its oldest five).
  The inbox itself is instant. conversation_messages.notified_at is unused.
- Emails in one conversation share a subject and Message-ID / In-Reply-To /
  References headers (threadHeaders()), so they thread. The subject is
  worked out from the listing and the sender's name only, never from the
  messages, so it is the same for every email in a conversation. Keep it
  that way: Gmail threads on the subject as well as the headers. The
  poster's subject was "New lead from Cuna: ..." until 2026-12-17, then
  "Message about ... from [Name]" until Part 3 (2026-12-25), and is "New
  lead: ... from [first name]" since: a conversation started before a
  change gets one new thread in Gmail on the poster's side (other mail apps
  follow the headers and keep one thread); nothing is lost. The same one-time split happens when a sender changes
  their profile name, because the name is in the subject.
- Replies by email are behind a second flag, MESSAGING_REPLY_BY_EMAIL (and
  VITE_MESSAGING_REPLY_BY_EMAIL), plus MESSAGING_INBOUND_DOMAIN and
  RESEND_WEBHOOK_SECRET. On: From is "[Name] via Cuna" at
  messages@<inbound domain> (MESSAGING_FROM_ADDRESS overrides) and Reply-To is
  that person's own signed relay address, so neither real address appears in
  any relayed email. Off: Reply-To is the sender's own address and both the
  email and the app say so.
- An inbound reply to an altered or made-up address is rejected and never
  filed, and no note goes to its From line. Only when the address names a
  real, unblocked conversation and the From line is that person's address on
  file does a short note go to the address on file. Other rejections (wrong
  sender, blocked, listing no longer active or in contract) send the short
  note to the sender. At most one note a day per reply address (noteKey).
  The reason is logged, never content. Attachments are dropped and the
  thread gets ATTACHMENT_LINE.
- A reply by email is cleaned before it is saved, by cleanReply() in
  api/_reply-clean.js (pure; used by api/inbound-email.js and
  api/_outside-store.js): the quoted original, the signature (sign-off,
  name, phone, address, logo) and "<mailto:...>" residue come off, so a
  signature's phone and real address never reach the thread. When unsure
  it keeps the text: a block is a signature only with a sign-off or a
  phone or email line in it, so a pasted link, a number someone hands
  over ("call my assistant:") or a number typed straight under the last
  sentence stays. A message with words of its own never comes back empty
  (a reply that is only a quote or "Sent from my iPhone" does). Device
  lines are cut there, not in stripQuotedReply(). A signature's logo
  (by name, or a tiny inline picture, or a PNG or GIF of up to 1 MB that sits inside the message under a logo's name; hasRealAttachment()) does not get
  ATTACHMENT_LINE, a photo always does. It runs on new mail only:
  messages already saved are not rewritten. Tests:
  tests/growth-reply-clean.test.mjs.
- Every call to Resend or NYC Open Data goes through `timedFetch` in
  api/_outbound.js (a time limit on every call); a test fails if a file in
  api/ reaches those hosts without it. /api/market and /api/recorded-sales
  accept one spelling of each question (api/_query.js), and recorded sales
  are looked up only for a lot that has a home on Cuna (404 otherwise; the
  page then shows nothing).
- The lead email, second design (LEAD_EMAIL_V2, server only, off): one shell
  and its pieces in api/_lead-email.js, used by the POSTER's message email
  (renderMessageEmail), the outside agent's (renderOutsideLeadEmail) and the
  agent's tour request and question email (renderInquiryEmails). Subject
  "New lead from Cuna: 2 bed at 123 Main St #4B"; "[First name] is
  interested in [address]"; their words; ONE filled button "Reply to
  [first name]" (class btn-primary); a poster then gets "See all your
  leads". The logo is the word "cuna" as text: no <img>, no remote file,
  and no "!" anywhere in the HTML (so no doctype line). The senders read the
  flag and hand `v2` to the renderer; a renderer never reads the environment.
  Unset, every email is byte for byte tests/fixtures/lead-email-v1.json (do
  not regenerate that file). Emails to the renter are not changed by it.
  "Or just hit reply" is printed only where a reply reaches the person
  (replyMode thread or direct), never in app mode. The text part of the
  outside agent's email has no button, so its line is "Just hit reply.".
- A conversation keeps the SUBJECT it started with, in both designs: a
  subject that changes splits the thread in the agent's mail app. The new
  subject is used only for a conversation that began at or after
  LEAD_EMAIL_V2_SINCE (leadSubjectV2() in api/_lead-email.js, read from
  conversations.created_at / outside_conversations.created_at). Unset, or
  for an older conversation, every email keeps "New lead: ... from Jane",
  whatever LEAD_EMAIL_V2 says. Don't make the subject follow the flag. A
  tour request and a question are one email each and follow the flag.
- LEAD_EMAIL_SHARE (off, and only with LEAD_EMAIL_V2): a message lead may
  add the renter's move-in date, read at send time by sharedMoveIn() from
  renter_profiles (show_move_in exactly true, a real date). Off, nothing is
  read from renter_profiles. A failed read leaves the line out and never
  holds the email. A budget is NEVER shared: no switch exists, so do not add
  a line. Tour requests keep showing the inquiries snapshot row only.
- `node scripts/preview-lead-email.mjs` writes sample emails to
  preview-emails/ (the folder ignores itself). Tests: tests/lead-email.test.mjs.
- With EMAIL_BUDGET_ENABLED on, a message email on a full day is held
  for the next morning (queueNotification() answers `held_for_tomorrow` and
  closes its batch as cancelled/held). See "The daily email limit".
- Messaging agents of listings found on the web is the next section.
- Tests: `npm run test:growth`.

## Messaging agents of homes found on the web (behind OUTSIDE_MESSAGING_ENABLED / VITE_OUTSIDE_MESSAGING_ENABLED)
A renter finds a home on another site through Ask Cuna, taps "Ask if it's still available" on the web link card (the
confirmation card offers "Write your own message instead"), and Cuna emails the agent named there. That
agent never signed up for Cuna, so every rule here is strict on purpose.
Design and status: docs/messaging-web-listings.md.

- Off unless outsideOn() (api/_outside.js): the flag AND messaging, replies
  by email, RESEND_WEBHOOK_SECRET, the chat, web search and the service-role
  key. Without replies by email it stays off. Don't loosen that.
- No new route file (Vercel Hobby allows 12; a test counts them). The lookup
  is POST /api/chat { action: 'agent_contact' }; sending, follow-ups and the
  stop link are on /api/messages; replies, bounces and complaints come in at
  /api/inbound-email.
- Tables (57-outside-messaging.sql): outside_agents, outside_do_not_contact,
  outside_conversations, outside_messages, outside_sends, outside_state.
  Separate from stage 1 on purpose; don't merge them into conversations.
  The browser has SELECT on its own outside_conversations and
  outside_messages only. Everything else is service-role only.
- Finding an address is api/_chat-contact.js: web search results only, never
  a page fetch, never a listing portal (LISTING_PORTALS), never a pattern.
  verifyContact() keeps an address only if it is verbatim in a cited passage
  that names the agent as adjacent words (first and last name from two
  different people do not count) and the address is theirs, not a
  colleague's on the same page (addressBelongsTo()). Since 2026-12-29 the
  agent's own address also needs the PAGE to be on the website of the
  brokerage the server read in the listing's own cited passage (the domain
  spells the firm, or the firm is in the hand-kept KNOWN_FIRM_SITES), or
  on the agent's own site (their whole name as the domain, and the passage
  speaks of real estate): personalSource(). The model naming a site "the
  brokerage", a page title, or another page of the listing's site counts
  for nothing. The address must be at that site's domain or a free-mail
  one. Never a directory, data site, roster, social network, shared
  site-builder domain or .gov/.edu host (personalPageProblem(), checked
  again at send time). A firm whose domain is an abbreviation is refused
  until it is added to KNOWN_FIRM_SITES; add one only after reading the
  firm's own website. addressBelongsTo() was tightened the same day: a
  mailbox that IS the agent's name in a usual shape (jane.roe@, jroe@,
  janer@) passes; a looser fit (jane@, jr@, chris@ for Christopher, their
  name among other letters) passes only when no other address and no other
  person's name stands between the agent's name and the address
  (otherPersonIn(); jrivers@ beside "John Rivers" used to pass for Jane
  Roe). A nickname mailbox (mike@ for Michael) is refused. Tests:
  tests/outside-personal-source.test.mjs. A wrong "not found"
  costs a renter one message; a wrong "found" emails a stranger. Don't
  loosen it to raise the hit rate.
  ai_usage logs feature 'agent_contact' with counts and cost only.
- ONE exception to "never a shared mailbox", by the owner's rule of
  2026-12-29 ("only an address the broker or their brokerage publishes
  publicly for inquiries about that place"): the brokerage's own inquiries
  inbox (INQUIRY_MAILBOXES in api/_outside.js: info@, leasing@, rentals@ and
  a few more, exact names only). It is kept only when ALL hold: the address
  is at the domain of the page it was read on (inboxProblem(): never a
  portal, a free-mail domain or a site many people publish on); the cited
  passage itself, not the page title, names the listing's agent or the
  brokerage as adjacent words; the page is that brokerage's own (its domain
  or title carries the firm's name); and that brokerage is the one named on
  the listing. Every other shared mailbox (noreply@, press@, careers@ ...)
  stays refused. Don't add a mailbox to the list or drop one of the four
  checks to raise the hit rate. An agent's name is still needed: a listing
  that names only a brokerage is "not found".
- Every contact carries `rule` ('personal' or 'brokerage_inbox') and
  `source_url` (saved as outside_agents.source_url). The rule is always
  worked out from the address (contactRule()), at the lookup, at send time
  (sendFirstContact checks the address again under that rule) and for a
  saved agent; it is never taken from a request. /admin has no count per
  rule yet: admin_outside_stats() is SQL and was not changed.
- The agent's address never goes to the browser. The lookup answers with
  name, brokerage, source page, rule and `ref`, the address sealed with a
  server-only key (sealAddress() / openAddress(), contactForBrowser()). The
  card shows no address. Don't put `email` back into that answer.
- No address found: nothing is sent, and the card's main button is "Contact
  on the original site" (the listing's page, new tab); "Get an alert" is the
  second one. A typed-in home with no page keeps the plain text.
- No email reaches an outside agent without a renter's saved message behind
  it. Only api/_outside-store.js can both read an agent's address and send:
  the first email is built from the row outside_begin_send() saved, a later
  one from messagesAfter() through queueNotification(), which sends nothing
  when no message is waiting. tests/outside-no-orphan.test.mjs walks api/
  for send sites and fails if a new one can see an agent's address.
- Nothing is sent until the renter taps Send on the confirmation card
  (src/components/chat/AgentContact.jsx). The server sends only for a contact
  it verified itself (the signed proof) on a card it made (the card token,
  which covers the link AND the labels that end up in the subject line, and
  runs out after 7 days). Site names (the listing's and the source page's)
  are always worked out from the link on the server, never taken from a
  request.
- Limits live in the database: outside_begin_send() (one first message per
  renter per agent per listing link, OUTSIDE_DAILY_CAP first messages
  site-wide, 3 a week to one agent), outside_send_message() (no second
  message until the agent replies), and in both: 5 emails to outside agents
  per renter per New York day, first ones and later ones together.
- Off means off: with outsideOn() false, queueOutsideNotification() queues
  nothing for either side, and a renter's reply by email is not taken. An
  agent's reply is still saved (never thrown away) and shows when the
  feature is back on. The stop link, bounces and complaints keep working
  with every flag off; api/inbound-email.js lets those two events through
  even when replies by email are off.
- A first email the provider REFUSED is undone (outside_abort_send: the
  conversation goes, the agent's row never does). No answer from the
  provider (a timeout) is not a refusal: everything is kept, the send is
  marked failed/unconfirmed and the renter is told so. Don't turn that
  back into "nothing was sent".
- A bounce or complaint that cannot be recorded is THROWN in
  api/inbound-email.js so the provider delivers it again. Never catch it
  and answer 200.
- Email is the only way a follow-up reaches an outside agent, so the browser
  waits for outside_notify and the thread says when no email went out
  (sendOutsideMessage() in src/lib/outside.js).
- Do not contact is permanent: an address or a whole domain, stored as a
  hash. The link in every email is answered in api/messages.js BEFORE any
  flag is read, so it works with everything off. Never move that check.
- A bounced address is never emailed again. The feature pauses itself above
  4% bounces or 0.08% complaints over the last 100 sends (20 sends minimum),
  or at 3 complaints. Only an admin clears the pause, in /admin
  (admin_outside_resume). Don't add an automatic resume.
- The email is renderOutsideLeadEmail() in api/_outside.js, built from the
  saved message read back with the service role. The renter's address is
  never in it; the agent's address is never shown in the inbox or in an
  email to the renter. Every value goes through esc().
- It reads as a lead (Part 3, 2026-12-25; the owner's call, reversing the
  2026-12-17 "a question from a person, no lead, no button" wording):
  subject "New lead: [beds] in [area] from [first name]", or "[beds] at
  [address]" for a street address (outsideSubject(), from the saved labels
  and the sender's first name, so every email in the conversation gets the
  same one); a small label "New lead through Cuna"; a card with From, Home
  (which listing, where it was seen, the link) and the message; ONE filled
  button, "Reply to [first name]", a mailto: to the agent's own signed
  relay address (the Reply-To; replying to the email works exactly as
  before; mailtoUrl() encodes the part before the @); one line, "Or just
  reply to this email. It reaches [first name] through Cuna, without
  attachments."; then the small
  print: one line saying Cuna passed this on at no cost to either side and
  is not that person's agent or broker (passedOnLine(), unchanged), the
  stop link as a plain underlined link, the postal address
  (OUTSIDE_POSTAL_ADDRESS). No heading, no picture. A typed-in home says
  "A home at [address]" and has no "seen on" and no link. Rent or sale is
  not saved with the conversation, so this email never says "renter" or
  "buyer". The pitch and the second button are the next section.
- Nothing from another site is stored beyond the listing's link and short
  labels (beds, area, site name). No description, no photo, no price.
- Later emails reuse stage 1 batching through the compose/addressFor hooks
  of queueNotification(). The agent sits in the "poster" seat as
  'agent:<id>' (batchStore() in api/_outside-store.js).
- Outside Production mail goes only to INQUIRY_TEST_RECIPIENT.
  OUTSIDE_DRY_RUN_TO does the same in Production, and fails closed: a value
  that is not one email address makes outsideOn() false (dryRunSettingOk()),
  so a typing mistake never lets mail through to agents. Dry runs count toward no
  outside limit and no bounce or complaint rate. They do count toward the
  daily email limit (EMAIL_BUDGET_ENABLED): they are real emails.
- /admin shows counts and the pause only (admin_outside_stats). No agent
  name, no address, no message text. Don't add one that does.
- Client code: src/lib/outside.js, src/components/chat/AgentContact.jsx
  (in the footer of the chat's web link card, and nowhere else),
  src/components/OutsideThread.jsx (opened by src/pages/Inbox.jsx for a row
  with `outside: true`; the two kinds share one list, newest first) and
  src/components/admin/AdminOutside.jsx (/admin, "Outside agents" tab). With the
  browser flag off none of them renders or asks the database for anything.
  A web link card still never shows the Verified badge, Message or Request
  a tour.
- Policy text: section 5B of src/pages/Privacy.jsx and src/pages/Terms.jsx,
  copied from docs/outside-messaging-policy.md. Keep the three in step.
- The brokerage's inquiries inbox (rule 'brokerage_inbox', verifyContact()
  rules 6 to 10): the page must be the brokerage's OWN website, decided by
  the address's domain (firmOwnsPage()): the domain is made only of the
  firm's words, in order, with trade words, and holds a word that is the
  firm's own (place and trade words such as Manhattan, City, Homes, Living
  are not); a short form (elliman.com) also needs the firm named in the
  page's title. A title alone is never enough, and directories, franchise
  platforms and data sites (DIRECTORY_HOSTS) are refused. The agent's NAME
  on such a contact is kept only when the server read it on the listing or
  on that firm's page; otherwise the contact carries the brokerage's name.
  For a typed-in home the person's words are not evidence: the agent they
  named must stand on the firm's page, or a returned page must hold the
  street address and name the firm. Don't loosen any of it to raise the
  hit rate.
- An address is read from its first character only (EMAIL_IN_TEXT has a
  left boundary): the tail of a longer address is not an address.
- The send takes the agent's address ONLY from the sealed `contact.ref`. A
  plain `email` in a request is ignored, and an empty or too long message is
  answered before the contact is looked at, so the send cannot be used to
  test guesses at the hidden address. Don't add a plain-address fallback.
- With LEAD_EMAIL_V2 on (see Messaging), the agent's email is the second
  design: the stop link, both List-Unsubscribe headers, the postal address
  and "Cuna is not [name]'s agent or broker" stay, and a why line is added
  ("You got this because your email address is published on [source site]
  ..."; the site is worked out from outside_agents.source_url on the
  server). Under the lead: "This renter found you through Cuna. Post your
  listings free and get leads like this." and "Post your Cuna free", which
  is the claim link in the first email when there is one and /for-brokers
  otherwise. "This buyer" for a sale; a later email does not know rent or
  sale, so it uses the first name. leadExtras() in api/_outside-store.js
  gathers this and asks the database nothing with the flag off.
  The pitch and the button are in EVERY outside email of the second design,
  first and later, whatever OUTSIDE_CLAIM_ENABLED says (that flag only
  decides where the button goes). Privacy 11 "Promotional emails", 5B
  and docs/claim-listing-policy.md say so, worded "may" so they stay true
  with the flag off (branch chore/lead-email-policy, merged only on the
  owner's word).
- Policy sentences this round makes stale are listed, with replacements, in
  docs/policy-draft-2026-12-29.md. Privacy.jsx, Terms.jsx and
  docs/outside-messaging-policy.md were not edited. The owner's record of
  the round (flags, script 74, the test) is docs/round-2026-12-29.md.
- Tests: `npm run test:outside`.

## The daily email limit and lead tracking (behind EMAIL_BUDGET_ENABLED, script 74)
The email provider's free plan sends 100 emails a day. With the flag on,
every email Cuna sends is counted per New York day, a full day HOLDS the
email for the next morning instead of losing it, and lead emails are
tracked (delivered, opened, replied, clicked). Off, or with
sql/74-email-budget-and-tracking.sql not applied, every send is exactly
as before: a missing function (PGRST202 / 42883) or a database error
means "send, uncounted", never "do not send".

- api/_email-budget.js is the whole rule set: makeBudget() (null when off),
  budgetedSend() around each provider call, flushHeld(), the counted link.
  All four mailers go through it: resendEmail() in api/_outbound.js (digest,
  freshness), api/_messaging-store.js (messages, outside agents),
  api/send-inquiry.js (tour requests and questions) and
  api/_verify-email.js. A test lists the files that POST to the provider;
  a new mailer must go through budgetedSend() too.
- The files that build lead emails import it under neutral names from
  api/_outbound.js (countedSend, makeEmailCount, emailCountOn) and use
  `counter` / `heldForTomorrow`, because tests/lead-email.test.mjs bans the
  word for a renter's money in those files. Don't loosen that test.
- Limits (env): EMAIL_DAILY_LIMIT 100. Leads, replies and verification
  codes go up to EMAIL_LEAD_LIMIT (90); the digest, the availability check
  and a renter's copy stop at EMAIL_OTHER_LIMIT (70). The last ten are left
  for sign-in emails, which Supabase sends and this code never sees.
- A verification code is NEVER held: sent, or refused at once
  (`skipped: 'budget'`). A few emails that cannot be built again (the
  verification verdict, "your reply was not added", "now Off-market") are
  counted and always sent (kind `note`).
- email_log holds no address, subject or body, and has no column for one:
  a kind, a priority, the id of the row the email is about, a status, the
  New York day, the provider's id and times. A held email is REBUILT the
  next day from the saved rows through the normal send path
  (api/_email-flush.js: queueNotification, queueOutsideNotification,
  flushInquiry), so every rule (blocked, read, opted out, do not contact,
  the pause) is applied again. Don't store content to make the flush simpler.
- The flush is a stage of the daily job (api/_daily-job.js, after the
  keep-alive, before the digest): leads first, then replies, then the rest.
  Its result is `email_flush` in the job's answer; it never fails the job.
  A held row that fails on five days is marked failed, never deleted.
- A held first email to an outside agent is NOT the refused path: the
  conversation and message stay and the renter is told "tomorrow morning".
  Don't route it to outside_abort_send. Its send row stays 'pending' with
  the reason 'held' (heldFirst() in api/_outside-store.js) and is NOT
  closed: the limits of script 57 count rows that are pending or sent, so a
  held first message still counts (5 a day per renter, the site-wide cap,
  3 a week to one agent). The next day it goes out on that same row, kind
  'first', with the claim link made for it (claimLinkAgain() in
  api/_claim.js works the link out again from outside_claims and checks its
  hash) and "renter" or "buyer" from the claim row. While the feature is
  paused the held lead is kept (the queue answers `paused`), not dropped.
- Switching the budget OFF: set EMAIL_BUDGET_ENABLED to `false`, do not
  delete it. With the setting present and not `true` the daily job still
  runs the flush as a drain (makeDrain()): what is held is sent by mailers
  that count and hold nothing. With the setting absent the job asks the
  database nothing. Delete it only once /admin says "Held for tomorrow: 0".
- flushHeld() reads the answer when it closes a held row and tries three
  times; a row that still cannot be closed is counted as a try. Before a
  tour request or question is rebuilt, budget.wentOut() looks in email_log
  for an email of that kind about that row sent after it was held, so one
  row is never emailed twice. Any doubt there means "send".
- Days are New York days: nyDay() / nyDayAfter() in api/_email-budget.js on
  nyParts() from src/lib/nyTime.js, and `at time zone 'America/New_York'`
  in the SQL. A scheduled email counts on the day it goes out. Covered by
  `npm run test:tz`.
- Tracking: with the flag on, api/inbound-email.js takes the provider's
  `email.delivered` and `email.opened` events (the same signed webhook) and
  writes the time on the row. Opens are approximate. A click on "Post your
  Cuna free" is counted on Cuna's side: the claim page's first check, or
  the signed link /api/messages?lc=... which redirects only to
  /for-brokers (CLICK_DESTINATIONS; never a destination from the link).
  It is answered right after the stop link and before any flag.
  Both clicks are counted only with the flag on. "Delivered" needs the
  provider's webhook to send `email.delivered`; "Opened" also needs open
  tracking switched on at the provider, which adds the provider's own
  image to every email (the owner's switch; click tracking stays OFF,
  docs/OPERATIONS.md section 3).
- /admin, Today tab: "Emails today: N of 100. Held for tomorrow: N." (an
  alert from 80%) and "Lead emails" (sent, delivered, opened, replied,
  clicked; 7 and 30 days). Counts only, from admin_email_budget(), which
  checks is_admin itself. The cards are not drawn until script 74 answers.
  Client: src/lib/adminEmailBudget.js.
- Tests: tests/email-budget.test.mjs (fake database in
  tests/email-budget-fakes.mjs, which follows the SQL function by function;
  change them together).

## Add your photos: an outside agent claims a listing (behind OUTSIDE_CLAIM_ENABLED / VITE_OUTSIDE_CLAIM_ENABLED)
An agent who is not on Cuna got a lead through Cuna and turns that home
into a full Cuna listing they control. Off in Production; both flags
together, and only after 69-claim-listing.sql is applied. With either off
nothing new shows, sends or is reachable. Policy draft:
docs/claim-listing-policy.md (a lawyer has not read it).

- The email: the FIRST email to an outside agent, and only that one, gets
  one line (CLAIM_PITCH: the bridge "Want more leads like this?",
  CLAIM_BRIDGE, then AGENT_PITCH from src/lib/landingContent.js, so the
  pitch itself has one source) and one outlined button, "Add your photos to
  this listing on Cuna" (CLAIM_BUTTON), under the Reply button. Only when
  claimLinkFor() (api/_claim.js) hands back a link: the server flag is on,
  script 69 is applied and outside_claim_create() agreed. In every other
  case the email is byte for byte the email without them (a test pins
  both). An agent on the do-not-contact list never gets there: the send is
  refused first, exactly as before, and outside_claim_create() checks
  again. A claim never holds up or fails a lead email.
- The token: `c1.<agent>.<conversation>.<last day>.<signature>`, signed
  with sign() from api/_links.js, tied to ONE agent and ONE conversation,
  good for 14 days (CLAIM_DAYS). It works ONCE. The database keeps its
  SHA-256 (outside_claims.token_hash), never the token. Looking at the page
  uses nothing up; finishing does. In the link it rides in the FRAGMENT
  (`/claim#t=...`), never the query string, so no server log and no Referer
  holds it. Resend click tracking must stay off (docs/OPERATIONS.md): it
  would rewrite the link.
- The link is tied to its agent, and the database enforces it:
  outside_claim_finish() agrees only when the caller's CONFIRMED sign-in
  address is the address the lead was emailed to (compared as the hash 57
  keeps), or is at the same domain and that domain is not a free-mail one
  (the list in the function mirrors FREE_MAIL in src/lib/emailDomainCheck.js;
  keep them in step). Anyone else gets `not_yours`. Don't relax this to
  "whoever holds the link".
- A link held by an agent who has since asked not to be contacted, bounced,
  or whose firm is on the list is inert: outside_claim_check() and
  _finish() answer `stopped` (outside_claim_stopped(), the same condition
  outside_claim_create() uses).
- No new route file (still 12). POST /api/messages { action: 'claim_check',
  token } needs no sign-in and answers only bedrooms, area and rent or
  sale. { action: 'claim_finish', token, listing_id, authorized } needs a
  sign-in. Both are answered before the messaging flag is read and both are
  404 with OUTSIDE_CLAIM_ENABLED off. The stop link is still answered
  first, before any flag. The token's signature is checked
  (readClaimToken) BEFORE any sign-in lookup or database read. The claim
  actions do not need outsideOn(): a link already in an inbox keeps
  working while outside messaging is paused or off (a decision).
- /claim (src/pages/Claim.jsx, ROUTES.claim) is public, in no menu, footer
  or sitemap, and not indexed (the X-Robots-Tag rule in vercel.json). With
  the browser flag off it is "Page not found". It reads the token once
  from the fragment, takes it out of the address bar, shows what Cuna holds about the home and
  one button, "Create your agent account", to /register/pro, and says to
  use the email address the lead came to. Sign-up and verification are the
  ordinary ones and know nothing about a claim.
- The claim NEVER publishes and NEVER verifies. api/_claim.js calls three
  database functions and touches no table. outside_claim_finish() only
  records a link for a listing that is ALREADY active, owned by the caller,
  posted after the lead, from a poster who is ALREADY verified, and only
  with the "authorized" tick. The publish trigger, the draft gate
  (draftGate) and POSTER_VERIFY are untouched. Don't add a path that sets
  a status or `verified` from a claim.
- Between the email and the listing the token lives in this browser only
  (src/lib/claim.js, one localStorage key, `cuna_claim`, the same store as
  the keep-your-place helper because confirming an email opens a new tab):
  the token, the three labels, later the listing's id. Forgotten when the
  claim is finished or can never work, after 14 days, and at sign-out.
  Never in the database. A kept claim whose listing is already posted is
  never replaced by another link (rememberClaim).
- The post form (PostListing.jsx): a NEW form opens with bedrooms and rent
  or sale only (claimPrefill()). The area is a hint in the note "From your
  lead on Cuna ... Add the address, your photos and your description.",
  never a field: the neighborhood still comes from the typed address. A
  draft under way is left alone AND is not tied to the lead silently: the
  form asks ("Use this for the lead" / "This is a different home") and the
  claim counts for that form only after the first (`leadClaim`). One more required tick, "I am authorized
  to advertise this home" (recorded as outside_claims.authorized_at by the
  finish function; `listings` has no new column). Fill from notes, the
  fair housing tick, the quality rules and the listing risk check all run
  as before. Nothing from the other site is copied: no photo, no
  description, no price, no address.
- Linking: when the listing is live, PostListing asks claim_finish; if it
  is not live yet (a first listing waiting for a check), the Dashboard
  asks again on a later visit. The renter's OutsideThread then shows one
  line, "This home is now on Cuna", linking to /listing/:id, read through
  my_outside_listing_links() (a NEW function; nothing 57 created is
  replaced), and only while that listing is active and its poster verified.
- /what-cuna-does has one poster card for it (`lead-home`, needs
  `outsideClaim`), shown only with both switches on.
- /admin, Outside agents tab: three counts (links made, used, ran out) from
  admin_outside_claim_stats(), shown only when that function answers. No
  name, no address, no text.
- Before 69 is applied, with the flags on or off: no button in the email,
  the page says the link cannot be used, the line never shows, the admin
  card is not drawn. The server treats a missing function (PGRST202, 42883)
  or table (42P01, PGRST205) as "not applied" and nothing else.
- Policy text: section 5C of Privacy.jsx and Terms.jsx, drawn only with
  OUTSIDE_ON and CLAIM_ON, copied from docs/claim-listing-policy.md. Keep
  the three in step. Section 5B and passedOnLine() were not reworded.
  Privacy's "Promotional emails" paragraph has a second wording behind
  OUTSIDE_ON alone (the note can be in any email to an outside agent).
- The agent pitch may say "free of charge" in this one email
  (tests/landing.test.mjs allows api/_outside.js, and checks the words come
  from AGENT_PITCH).
- Tests: tests/claim-listing.test.mjs and the "Add your photos" tests in
  tests/outside-send.test.mjs (`npm run test:outside` runs the second).

## Phone verification and contact sharing (behind PHONE_VERIFY_ENABLED / VITE_PHONE_VERIFY_ENABLED)
A phone number is optional and private. Email and password stay the login.

- Tables (55-phone.sql): phone_numbers (owner-only SELECT; e164, country,
  verified_at), phone_verification_events (service role only: a keyed hash of
  the number, country, channel, result, estimated cost; never a number or a
  code), conversation_contact_shares (the two people in the conversation).
  profiles.phone is the old sign-up phone: kept as is, treated as unverified,
  never rewritten.
- One route, api/phone.js (set, send, check, remove), signed in only. The
  decisions are in api/_phone.js, the SMS provider (Twilio Verify) behind the
  adapter in api/_phone-provider.js, the counting in the database
  (phone_begin_send, phone_check_gate, phone_finish_verify). Don't log a
  number or a code anywhere.
- Limits (env, defaults): PHONE_CODES_PER_NUMBER_HOUR 3,
  PHONE_CODES_PER_ACCOUNT_DAY 5, PHONE_MAX_WRONG_ATTEMPTS 5,
  PHONE_RESEND_WAIT_SECONDS 30, PHONE_MAX_ACCOUNTS_PER_NUMBER 2,
  PHONE_DAILY_COST_CAP $5 (estimated; when reached people are told to try
  again tomorrow and /admin → Phone flags it). A confirmed email is needed
  before a code is sent.
- NO badge, checkmark or label anywhere tells another person that someone's
  phone is verified. Only the owner's Profile card and the admin counts say
  it. The "Verified" badge on agents (licence check) is a different thing.
- A number reaches another person in two ways only, both needing it
  verified: "Share my contact info" in a conversation (share_contact();
  that conversation only; cannot be unsent; the browser sends two ticks and
  the database reads the values), and a tour request when show_phone is on
  (tourPhone() in src/lib/phoneShare.js; otherwise left out and the form
  says why). With the flag off, tour requests work as before.
- VITE_POSTER_PHONE_REQUIRED (off by default; there is no server twin, and it
  only counts while VITE_PHONE_VERIFY_ENABLED is on): a
  verified phone before publishing a NEW listing. Checked in the browser
  (PostListing, BulkUpload), not by a database trigger. Existing listings
  are not touched.
- Client: src/lib/phone.js (all reads and writes), src/lib/phoneShare.js
  (pure rules), src/components/PhoneCard.jsx, admin/AdminPhone.jsx, the share
  card in src/components/inbox/ShareContact.jsx. Tests: `npm run test:phone`.
- Sign-up does NOT ask for a phone (56-signup-no-phone.sql, applied
  2026-12-13: profiles.phone may be empty and handle_new_user() no longer
  requires one). With the phone flags off, Profile has a plain optional
  "Phone" field (src/components/account/PhoneField.jsx, src/lib/optionalPhone.js) that
  writes profiles.phone; with them on, the Phone card replaces it.

## Installable app (PWA)
Cuna can be installed from the browser. No flag: it is on in every
production build. Kill switch: build with VITE_PWA_ENABLED=false and each
visitor's service worker is unregistered and its caches deleted on their
next visit.

- public/sw.js is written by hand (no Workbox, no build step) and its header
  comment is the rule list. It NEVER touches: anything that is not a GET,
  another origin (Supabase, Mapbox, fonts), /api/*, or a request with an
  Authorization header. Page navigations are network-first and the page is
  never saved. Only hashed /assets/* files are cache-first. Don't add a rule
  that saves a page, a listing or an API answer.
- The offline fallback is the app shell /app.html, NOT /index.html (after the
  build that is the pre-rendered landing page), then public/offline.html. The
  shell is re-fetched after every navigation that reached the network.
- Caches are named cuna-<kind>-<VERSION>. Bump VERSION in sw.js when the
  caching rules change; activate deletes every other cuna- cache. When the
  shell names new files (a deploy), the older deploy's saved files are dropped.
- src/lib/pwa.js is the only place that registers the worker (production
  builds only) or listens for beforeinstallprompt. The UI is
  src/components/InstallPrompt.jsx (banner, iPhone guide, "New version
  available. Refresh"; it also exports InstallButton) with the pw- classes in
  src/styles/pwa.css. Cuna never reloads the page by itself. On phones the
  card sits above the Ask Cuna button (and higher on the HIGH paths, the same
  list as in AskCunaLauncher.jsx); keep the two lists in step.
- The banner and the iPhone guide show only from a SECOND visit: a new tab
  session at least 30 minutes after the last counted visit began, or on a
  later day (reloads in the same tab, and a second tab minutes later, are
  the same visit). pwa.js keeps the count in localStorage (`cuna_visits`)
  and marks the tab in sessionStorage; `nextVisit()` and `isReturnVisit()`
  are pure and tested. "New version
  available" and the Profile button do not wait.
- Profile shows `<InstallButton />` after Sign out (for a renter, inside
  "More settings"); it renders nothing when Cuna is installed or cannot be
  installed. `<InstallPrompt />` is mounted once, in src/main.jsx.
- index.html uses viewport-fit=cover. Until the app shell has its own
  safe-area padding, pwa.css pads <body> left and right for a sideways iPhone.
- Icons and iPhone/iPad splash screens are committed files made by
  `npm run pwa:assets` (scripts/pwa-assets.mjs, uses macOS `sips`; no new
  dependency). The splash <link> tags in index.html come from
  `node scripts/pwa-assets.mjs --tags`; keep the two in step. The icons
  and splash screens still use the older terracotta and sand (TERRACOTTA,
  SAND in that script); the manifest and offline.html use the current
  page colours. Changing the icon colour is Joseph's call: edit the two
  constants, then run `npm run pwa:assets`.
- vercel.json serves /sw.js with Cache-Control: no-cache. Never give sw.js a
  long cache life, and never add a new file under api/ for this (12 routes).
- Tests: `npm run test:pwa` (runs the real sw.js in a fake worker).

## One-time tips (onboarding)
There is NO welcome tour (removed 2026-12-25): a first-time visitor gets no
pop-up to click through. What is left is at most THREE one-time tips, all
for a renter, each pointing at one thing on a page. No flag, no database:
everything is in one localStorage key per browser (src/lib/onboarding.js),
one entry per person.

- Mounted once, in src/main.jsx: `<OnboardingHost />` inside AppShell, next
  to AskCunaLauncher and InstallPrompt. Don't mount a second one.
- The tips are the list in src/lib/tips.js (id, role, route, text), held to
  `MAX_TIPS` = 3 by a test: save a home (`feed-heart`, the heart on the
  first Browse card), save a search (`feed-save-search`, Browse's Save
  search button) and what an agent sees when you request a tour
  (`profile-privacy`, Profile's "What you share" heading). Don't add a
  fourth; an agent gets none.
- A tip points at the element that carries `data-tip="<its id>"`. Each id
  has exactly ONE anchor in src/, on the page for its route; a test greps
  for it. No anchor on the page means the tip never shows, with no error,
  so if you move or rename an anchored element, move the attribute with it.
  ListingCard takes `tipIds={{ heart }}`, passed only to the feed's first
  card. ui/Menu, ui/Segmented and FormCard no longer take a tip id.
- Tips wait while any dialog, sheet or the chat panel is open
  (OVERLAY_SELECTOR in src/lib/tipPlace.js, plus any window-sized fixed
  layer). A new kind of overlay needs `role="dialog"` or `aria-modal`.
- Signed-out action buttons go to /register?next=... (`signUpDoor()` in
  src/lib/keepPlace.js, pure). It remembers the page and one word (tour,
  save, question, message), never anything typed, for one hour, so the thing
  tapped reopens after sign-up; sign-out clears it. Nothing is sent by this.
  No tip shows on the page a person came back to (`takeReturn()`).
- Profile has "Show tips again" (src/components/onboarding/ShowTipsAgain.jsx),
  inside a renter's "More settings".
- Onboarding copy never promises a reply from an agent, and never says
  anything is emailed. A test bans those phrases.
- Styles: the ob- classes in src/styles/onboarding.css.
  Tests: `npm run test:onboarding`.

## What can Cuna do (/what-cuna-does)
A public page that lists everything Cuna helps with, for renters and for
posters. The list is data: src/lib/capabilities.js (each card names the
flags it needs, so the page never shows a feature that is off, and never
says "AI" with the AI switch off). The page is src/pages/WhatCunaDoes.jsx.
Linked from the bottom of a poster's sidebar (nav.js), Help, Profile (inside
a renter's "More settings") and under the chat's example prompts. It is not
in the public footer any more. When a feature is added or removed, update
capabilities.js in the same change. Tests: `npm run test:capabilities`.
The front page is src/pages/Landing.jsx, src/components/landing/* and
src/lib/landingContent.js (`npm run test:landing`). It is short on purpose
(a first-time visitor is never overwhelmed). Top to bottom: the headline and
the search bar; right under it the Ask Cuna box (AskBox.jsx: one sentence,
one field, a send button; chat on only, nothing at all with it off);
"Most desirable"; one line about how Cuna started; the footer. Don't add
sections: no neighborhoods row, no "How Cuna helps" steps, no example
searches, no example chat, no agent line (agents have the footer link).
- The Ask Cuna box is NOT a second chat: what is typed goes into the one
  shared conversation (chat.send(), or the draft while an answer is being
  written) and /ask opens. Its sentence is askBoxLine(): it says "and the
  wider web" only with the chat's web search on for the browser. While the
  box shows, the floating Ask Cuna button and the header's Ask Cuna bar
  stay away from "/".
- "Most desirable" (MostDesirable.jsx) is up to four of Cuna's own active
  rentals with a photo, highest rent first, through ListingCard with no
  actions. The read is fetchFeatured() in src/lib/featured.js; which four
  is pickMostDesirable() in src/lib/mostDesirable.js (pure, tested in
  tests/landing-home.test.mjs). Placeholders while it reads; with no Cuna
  to show the section draws NOTHING. Never a made-up home. The build asks
  the same question once (`mostToShow()` in scripts/prerender-static.mjs)
  and writes the section into the static page only when the answer is
  yes; the app follows the static page while it reads
  (src/lib/staticPage.js), so no heading ever stands over empty boxes.
  The same file carries words typed into the static Ask Cuna field into
  the app's own box.
- `LANDING_PHOTOS` in landingContent.js is the photo slot: today the
  skyline drawing behind the headline (`HERO_SKYLINE` switches it off);
  otherwise the owner's own or licensed photos only.
- The search bar (src/components/landing/SearchBar.jsx) opens /feed with
  type, hood, price_max, beds_min (SEARCH_PARAMS in
  src/lib/searchFilters.js). The way back to Browse is always browsePath();
  it writes plain /feed when nothing was chosen, so a renter keeps their
  remembered search.
- The public footer (SiteFooter.jsx, `FOOTER_LINKS` and
  `FOOTER_MORE_LINKS`, the same in the static pages) is Help, Terms,
  Privacy, Contact (mailto), For agents and owners, Market, Neighborhoods.
- scripts/prerender-static.mjs writes the static copy from the same
  landingContent.js; keep the two in step.
Renter cards on /what-cuna-does lead with the plain things; cards that
need the chat come last.

## iPhone app
The iOS project in ios/ is a thin wrapper around hellocuna.com (see
ios/README.md and docs/app-store.md). It adds no web code path. Inside it
the install banner is hidden (the `CunaApp` user agent).

## Delete my account (behind VITE_ACCOUNT_DELETE_ENABLED)
Profile -> "Delete my account" deletes the account for good. It is OFF
until 58-delete-account.sql is applied; with the flag off the card is not
rendered and Privacy and Terms keep the "by email" wording.

- The switch is `ACCOUNT_DELETE_ON` in src/lib/deleteAccount.js. It gates
  the card on Profile (always the LAST thing on the page, after Sign out)
  and each "delete" sentence in src/pages/Privacy.jsx and Terms.jsx (`DEL`,
  one small conditional per place; wording from
  docs/delete-account-policy.md). Apply 58 before switching it on.
- The database function is delete_my_account(text). It decides everything:
  it refuses an admin, a wrong word, and any account that still has stored
  files. The card's own `isAdmin` only decides what is shown.
- The order in deleteAccount() is the point, don't reorder it: the word
  check; ask the database first with the word CHECK (it must refuse with
  the hint `confirm`, which proves 58 is there and this account may go);
  cancel scheduled message emails; remove the person's own FILES through
  the Storage API (SQL cannot remove a stored file, and afterwards nobody
  is left who may); then delete_my_account('DELETE'); then sign out
  locally. Files first, the account last.
- A poster's listing that someone else saved, asked about, wrote about,
  reported or that is flagged is kept without the poster (De-listed, no
  name, description or photos). Other people's rows are never deleted.
  A deleted person's messages stay for the other person as "Deleted user".
- The lib takes the Supabase client as an argument and reads no
  import.meta.env except the flag (guarded), so it runs under plain Node.
- UI: src/components/DeleteAccountCard.jsx. Tests: `npm run test:account`.

## Posting a listing (the single form)
Post listing and Edit listing share src/components/post/* (FormShell,
Parts, partRules.js, ListingSections, FormBits, formHelpers.js,
listingColumns.js). The rules below are pure and tested; keep them out of
the pages.

- The layout: four parts on one page (The Cuna; Fees and lease, or
  Sale details; Pets and amenities; Photos and media), closed up with a
  one-line summary and a Ready / "N to do" mark, one open at a time
  (Parts.jsx, `useParts`). Edit Cuna has a first part, "Status and open
  houses" (with the listing agents), open when the page opens. Beside the
  parts on a wide page and under them on a phone: "Your Cuna so far"
  (SummaryCard: the shared ListingCard, "Still to do", the total due at
  signing). Under the parts: the checkup and the fair housing box
  (`<Group id="review">`). The bar along the bottom says what is left,
  jumps to it and holds Post Cuna / Save changes.
- A closed part is hidden, NOT removed: its fields stay mounted so the map
  lookup (LocationCheck) still runs after a fill. Don't render a part's
  body only when it is open.
- partRules.js only says which part a problem belongs to and names it. The
  problems come from fieldErrors(); the gates stay in each page's
  handleSubmit and listingQuality.js. A new required field goes in
  fieldErrors() and PART_FIELDS (a test checks every error has a part).
- FormShell measures the page (ResizeObserver, `is-wide`) to put the
  summary beside the parts. Not a container query: ConfirmDialog is not in
  a portal and a container would trap it inside the page.
- "Let Cuna fill this in for you" on top of Post your Cuna is the existing
  Fill from notes (FillFromNotes.jsx, api/_ai-fill.js), shown only with the
  poster assistant on. It fills the form and says what is still to do. It
  never saves and never posts: posting is the poster's own tap on Post
  Cuna. Don't add automatic posting, and never write "without doing a thing".
- Tests for the layout: tests/posting-parts.test.mjs.

- The columns a listing is saved with are listingColumns() in
  src/components/post/listingColumns.js, for a create and an edit alike
  (`edit: true` leaves listing_type out). A new form field is added there,
  once, never in one page only. The pages add only their own columns (Post:
  poster_id, the source link, status and empty photos; Edit: photos, floor
  plans and a status change). tests/posting-columns.test.mjs holds the old
  per-page mapping and proves nothing was lost.

- Address: the lookup's house number must be the one typed, in the borough
  chosen (src/lib/houseNumber.js: Queens hyphens, 12A; a typed span like
  123-125 is looked up by its first number). A mismatch is "not found" and
  nothing is pinned. Don't go back to taking the first result that has any
  number.
- Never live with no photos: PostListing inserts the row as `off_market`
  and sets `active` in the same write that attaches the photos (that is
  when the saved-search alert trigger fires). EditListing turns a listing
  that is off market with zero photos Active when photos are saved. Every
  status control (EditListing, PosterDashboard, Team) asks
  needsPhotosFirst() in src/lib/listingStatus.js before it writes. The
  database does not enforce this; a new status control must ask too.
- scanDescription() also catches stated tenant preferences ("quiet adults
  preferred"). scanAssistantOutput() and the agent bio pass
  `{ preferences: false }`: those patterns are for listing descriptions only.
- Photos are made smaller in the browser first (src/lib/photoResize.js);
  a file the browser cannot open is uploaded as it is. The first photo is
  the cover ("Make cover" in Thumbs).
- The draft (src/lib/listingDraft.js) is localStorage, one key per person,
  form fields only, never photos. Cleared once the row exists, on "Start
  over" and on sign-out (AuthContext). Leaving with unsaved work asks first
  (useLeaveGuard in FormShell: `dirty`).
- The borough is a fixed choice saved in `city`; the state is always NY.
  An "other fee" needs a name and an amount (formProblem()).
- Tests: `npm run test:posting`, and tests/design-post-form.test.mjs.


## Renter and agent round (2026-12-18)
- Bridge to other sites: `otherSitesAsk()` and `OTHER_SITES_LABEL`
  (src/lib/searchFilters.js) build the "Look on other sites too" sentence.
  Browse shows that button in every empty state and at the end of the list;
  the front page has no such button: its only words about other sites are
  in the Ask Cuna box's sentence (homes from other sites show only when
  someone asks). All only with the chat AND web search on
  (WEB_SEARCH_ENABLED in src/lib/ai.js). A tap sends the sentence into Ask
  Cuna and opens /ask; nothing sends by itself.
- Web cards: `webCards()` takes `now` (passed by showWebListings). A rental
  whose own stated "Listed/Posted/Added" date is over 45 days old (a sale,
  120) is dropped as 'gone'; one old only by an "Updated" or page date is
  kept and shown last. The app prints the age ("Listed 12 days ago"). Dates
  come only from the search result's own words; nothing is fetched.
- A web link card has ONE button, "Ask if it's still available".
  OutsideThread shows one status line from `agentStatusLine()`
  (src/lib/webCards.js): "Agent answered [date]" or "Waiting for the agent",
  never "Verified".
- Buyers: the database role 'renter' means anyone looking, to rent or to
  buy. Visible words never say "renter account". A sale listing shows an
  Estimated monthly cost (src/lib/monthlyCost.js): plain arithmetic, editable
  down payment, rate and term, the listing's charges and taxes when present,
  labelled an estimate, no lender link, no advice, nothing stored.
- Saved has Recently viewed (src/lib/recentlyViewed.js: listing ids
  only, per person, max 12; signed out it lives in sessionStorage for that
  tab and moves into the account only when sign-in happens in the same tab).
- Add to calendar on open houses and on RequestTour's done screen
  (src/components/AddToCalendar.jsx, src/lib/calendarFile.js: .ics made in
  the browser plus a Google Calendar link, home facts only). It adds no
  fetch and no insert.
- Profile's neighborhoods use src/components/NeighborhoodPicker.jsx (same
  renter_profiles.neighborhoods text[] of names).
- Agent pages (/agent/:id): rules in src/lib/agentPage.js. Contact goes only
  through MessageButton and Request a tour about the agent's newest live
  home; never an email address or phone number. With verification on, the
  brokerage comes only from the State badge and only the last four licence
  characters show; "Check the license yourself" links to New York State's
  licence search. api/_share.js also answers /agent/:id for preview bots
  (vercel.json rewrite). The listings sitemap does NOT list /agent/<id>: it
  cannot tell an owner from an agent, and an agent without a badge gets
  noindex, which must not be in a sitemap. A badged page is found through
  links.
- Bulk CSV has an optional other_fees column ('Amenity fee:50|Pet fee:25'),
  rentals only, saved like cleanOtherFees(); a fee named broker, commission
  or finder is refused (FARE Act).
- Dashboard lead counts split tour requests and questions
  (src/lib/posterStats.js). ListingStats shows one recorded-sales line from
  /api/market for a sale, only on an exact neighborhood and type match.
- /feed?filters=1 opens the filter sheet once. Celebration is one quiet
  check mark, no confetti.
- Verification plan for what comes next (owner proof, "I am authorized to
  advertise this home", agent photo, brokerage office line, one record per
  home): docs/verification-plan.md. Its SQL is the draft
  cuna-security/66-trust-draft.sql (NOT applied). Until 66 is applied and
  its code ships, nothing reads avatar_path, office_phone, listing_authority
  or owner_proof_submissions.

## Debugging lesson
Failures in this project are usually SILENT: a missing RLS policy returning zero
rows, a field quietly dropped from an insert, a stale deploy. When something shows
no results, check the database directly before assuming the UI is wrong. Confirm
Vercel says "Ready" before testing.

Supabase is on the free tier and auto-pauses when idle. "Failed to fetch" on login
usually means the database is restoring, not a code bug.

A specific shape of this to watch for: an await whose error is logged but never
rethrown, sitting inside a try that then sets a success state. The user sees
"Request sent" while the write silently failed. RequestTour.jsx used to do this
on purpose (email first, then a best-effort row). Since feature/saved-alerts the
order is reversed: the `inquiries` row is inserted FIRST, so the database rate
limit (inquiries_rate_limit, 34-saved-alerts.sql) can refuse it before any email
leaves; a refused row means no email, and a failed email leaves a row the
poster still sees on the dashboard. AskQuestion.jsx (kind = 'question') works
the same way. The email is then built by the server from that saved row
(api/send-inquiry.js reads it by id), so a row that did not save can never be
emailed, and both forms show "saved, email not sent" for any answer that is
not ok.

Read the actual file before answering questions about behavior. Reasoning about
what the code probably does is what made the privacy-toggle debug take as long
as it did; reading it is what ended it.

## Verify the deployed commit before trusting any test
Every push to main triggers a Vercel deploy. Before drawing ANY conclusion from a
live test, confirm the deployed SHA matches the commit under test:

1. `git rev-parse --short HEAD` locally, and `git status` to confirm it is pushed.
2. Vercel → Deployments: the entry for that branch must say "Ready" AND show that SHA.
   "Building" or "Queued" means you are testing the PREVIOUS commit.
3. Hard-reload the tab (Cmd+Shift+R). A cached bundle is a stale client even when
   the deploy is current.
4. /api/ functions ship on the same commit but are invoked and logged separately.
   If only the API changed, check the function log timestamp too.

The same check applies to branch preview deploys. A pushed branch deploys to its
own preview URL, and the Vercel deployment row must show that branch and the SHA
under test before any test result counts.

If the SHA does not match, the test result is not evidence of anything. Say so and
re-test rather than reasoning about the result.

Stale-deploy ambiguity cost days on the privacy-toggle bug: the frontend was
current, the emails being read were old, and every conclusion drawn from them was
wrong.
