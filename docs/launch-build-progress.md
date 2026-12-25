# Launch round — build progress

Started 2026-12-13. This file is the record of the launch round: Joseph's
sitting (what only Joseph can do), the checklist, the flags, the database
changes, what could not be verified, and the prompt it follows, copied word
for word at the end. Earlier rounds: `docs/growth-build-progress.md`,
`docs/chat-build-progress.md`, `docs/ai-build-progress.md`,
`docs/audit-build-progress.md`; their rules still apply unless this round's
prompt expands them.

## 2026-12-25: Verified brokerages (main 6d23105), scripts 71 and 72 applied

- What it is: a brokerage on Cuna is tied to the business name on a broker's
  saved State license record. Only a State-licensed broker opens one (no
  typed name). An agent shows under it when they are on the team, their own
  State record carries the same business name, and they tapped "Show me".
  Public page: /brokerage/:id. Agent pages and listings link to it.
- Merged: #107 (30 files; 1,435 tests; two independent reviews, repaired).
- Database, applied by Joseph's Run after a fresh backup
  (cuna-security/backups/2026-12-25-pm) and role-simulation tests that ended
  in ROLLBACK: `71-close-add-member.sql` (9 of 9), then
  `72-verified-brokerages.sql` (209 of 209, first run). Do not re-run. The
  read-only verify for 72 matches. The test shows what each role can do
  under RLS and grants, not what the live app does through PostgREST.
- The one thing 72 changed in older work: signed-in people can no longer
  insert or rename a `brokerages` row. Every brokerage goes through
  `brokerage_open()`.
- Seen live: /team calls `brokerage_my_state` (200) and shows "Finish your
  license check first." for an agent who has not done the new check;
  /brokerage/<unknown> says "This page is not available."
- NOT proven live: opening a brokerage, inviting, "Show me", the public
  page with people on it. Nobody on Cuna has finished the new license check
  yet (verify: 0 people under the badge rule). Needs Samuel (broker) and
  Joseph (salesperson) to get verified first.
- Known limits: Cuna knows only the State record saved at a person's last
  license check; a spelling difference in the State's business name between
  two licensees keeps the agent off the page; Privacy and Terms do not
  mention the public brokerage page (Joseph's call); no sitemap or link
  preview for brokerage pages yet.

## 2026-12-25: Work round (main 86342e8), scripts 68, 69 and 70 applied

- Address: Cuna's mailbox is team@hellocuna.com everywhere (code, Supabase
  sender and the two Supabase auth templates). Vercel `OUTSIDE_DRY_RUN_TO`
  still holds the old address (needs Joseph's authenticator code).
- Merged: #104 (address), #105 (37 small fixes from a full review, Google
  readiness, `docs/launch-neighborhood.md`, `docs/broker-invite-email.md`).
- Database, all applied by Joseph's Run on 2026-12-25 after a fresh backup
  and a role-simulation test that ended in ROLLBACK (68: 86 of 86, 69: 95 of
  95, 70: 224 lines, 0 fail): `68-no-fake-listings.sql`,
  `69-claim-listing.sql`, `70-brokerage-invites-colisting.sql`. Do not
  re-run. The read-only verify queries for 69 and 70 match their expected
  values. The test shows what each role can do under RLS and grants, not what
  the live app does through PostgREST.
- Still NOT applied: 58 (delete my account), 59 (never without asking), 66,
  67, `71-close-add-member.sql` (not additive, needs Joseph's yes; until
  then the old add-member function stays open to signed-in people).
- Flags unchanged: `OUTSIDE_CLAIM_ENABLED` and its browser twin stay off.
- Seen live after the applies: /team loads (no brokerage created yet),
  /admin Flags loads with nothing open, the listing page calls
  `listing_agents_public` with a 200. Not tried live: sending a team
  invitation, adding a second agent to a listing, a held listing.

## 2026-12-25: Sign in with Google switched on

- Google Cloud project "Cuna": OAuth client "Cuna web" (origin https://hellocuna.com,
  redirect to the Supabase callback), sign-in screen published ("In production").
- Supabase Auth: Google provider enabled (Joseph pasted the client secret).
- Vercel Production: `VITE_OAUTH_PROVIDERS=google`.
- A first Google sign-in has no profile yet, so the person picks "looking for a
  home" or "agent or owner" once (CompleteProfile).
- Not done: Apple sign-in (needed before the App Store if Google is offered in
  the app); Google's screen names the Supabase address, not hellocuna.com.

## Part 3: Add your photos, 2026-12-25 (branch part3/add-your-photos, not merged, not committed)

Goal: an agent who gets a lead through Cuna for a home on another site
thinks "how do I sign up?" and can turn that home into a full Cuna listing
they control. Lead emails read as leads.

Ships OFF: `OUTSIDE_CLAIM_ENABLED` and `VITE_OUTSIDE_CLAIM_ENABLED`. One
database script, `69-claim-listing.sql`, written and NOT applied, never run
against a database. No new api route (still 12). Nothing in 57 is replaced.

- Every lead email has one layout now (the pieces are in
  `api/_messaging.js`): a small label, a card (From, Home, the message, and
  for a tour the times and only what the renter chose to share), ONE button
  to answer, the small print. This part is NOT behind the switch: it
  changes the emails to outside agents, to agents on Cuna (messages, tour
  requests, questions) and the "[Name] replied" email to a renter as soon
  as it is deployed. Recipients, batching, threading headers, relay
  addresses, Reply-To and unsubscribe links are unchanged.
- Subjects: to an outside agent "New lead: [beds] in [area] from [first
  name]" (was "Question about your ... (seen on [Site])"); to an agent on
  Cuna for a message "New lead: [beds] at [address] from [first name]" (was
  "Message about ... from [Name]"). Tour requests ("Tour request: ...") and
  questions ("Question about ...") keep their subjects, which the Inbox's
  "Email" link shares. A conversation already under way gets one new thread
  in Gmail on the agent's side; nothing is lost.
- Behind the switch: the pitch line and the button in the first email to
  an outside agent, the signed one-use 14-day link, /claim, the prefilled
  post form with the "I am authorized to advertise this home" tick, the
  line "This home is now on Cuna" in the renter's conversation, three
  counts in /admin. See CLAUDE.md, "Add your photos".
- Policy: `docs/claim-listing-policy.md` (sections 5C, drawn only with the
  switch on). 5B and the "passed this on at no cost" line are word for word
  what they were. A lawyer has not read 5C or the new email.
- After review, same day: the link is tied to its agent in the database
  (the caller's confirmed address is the agent's, or at the same firm; not
  for free-mail domains); a link of an agent who has since asked not to be
  contacted is inert; the token moved to the link's fragment (`/claim#t=`);
  the signature is checked before any sign-in lookup; buttons and the card
  are Outlook-safe tables; a restored draft asks before it is tied to a
  lead; tour and question emails have one button, "See this lead on Cuna",
  and one line, "Or just reply to this email. It goes straight to [Name]."
  (the renter's address is no longer printed in the body; it is the
  Reply-To); /what-cuna-does has a poster card behind the switch; Privacy's
  "Promotional emails" has a second wording behind the switch.
- Not done, on purpose: the Dashboard shows no reminder for a claim that is
  waiting (the post form does); the SQL was not run.

Before the switch goes on: `docs/messaging-web-listings.md`, section 12.

## Part 1: Cut, 2026-12-25 (branch part1/cut, not merged)

Goal: a first-time visitor is never confused or overwhelmed. Things were
removed or hidden; nothing was added. No SQL, no new api route (still 12),
no flag changed. Tables are untouched.

- Front page: the headline, the search bar, "On Cuna now" and ONE row of
  neighborhoods (six names at most). The four "How Cuna helps" steps, the
  Ask Cuna box with its example searches, and the agents section are gone;
  Ask Cuna and "Agent or owner?" are one line with one link each. Footer:
  Help, Terms, Privacy, Contact, For agents and owners, Market,
  Neighborhoods. The static page says the same.
- Top bar: Browse and Neighborhoods. Market is in the footer.
- Agent menu, phone and desktop: Dashboard, Listings, Post, Inbox, Profile
  (an admin keeps Admin on the desktop). Team, Demand, Bulk upload and
  Alerts are under one "More" menu beside the Dashboard's tabs. Ask Cuna is
  the floating button for an agent, now on the desktop too.
- One name, "Inbox", for everyone. An agent's Inbox holds Requests (tour
  requests and questions) and Messages. /leads goes to /inbox?tab=requests
  and /messages to /inbox. Emails say "in your Inbox" and link there. The
  agent's unread number in the menu counts unread conversations only: new
  requests are not loaded anywhere in the shell. Inside the Inbox the
  "Requests" switch shows how many are new and the page opens there when
  any is. Adding them to the menu number would need a count query against
  the database on every page, which could not be tried here. An agent's
  alerts bell is in every page header, on a desktop too.
- Pop-ups: the welcome tour is deleted. Three one-time tips are left, all
  for a renter (save a home, save a search, what an agent sees on a tour
  request). The install banner and the iPhone guide wait for a second visit
  (a new tab session at least 30 minutes after the first, or a later day).
- Saved: saved homes and recently viewed, with the Homes / Searches switch
  and "Homes you hid". The tour-request and message sections and Compare
  are deleted from Saved. A renter's sent tour requests and questions are
  listed in the renter's Inbox instead, at the top of Updates, and the
  request-sent screen has "Open Inbox".
- Renter Profile: Account, Search preferences, What you share, Sign out;
  the rest is under one closed "More settings".
- Rental application: hidden. /application goes to Profile; the page file
  was removed (it is in git history); the "Share my rental application"
  switch on a tour request is off (APPLICATION_RENTER_ENTRY). Tables,
  src/lib/applications.js and what an agent reads on a request already
  received are untouched. A renter who saved an application earlier can no
  longer delete it themselves: Privacy now says to write to
  team@hellocuna.com for that.
- Old neighborhood quiz: both pages and their code deleted;
  /new-to-ny/classic and /new-to-ny/results go to /new-to-ny, which is Ask
  Cuna's neighborhoods mode (or /neighborhoods with the chat off). What the
  quiz kept in a browser is cleared on the next visit.
- Listing page: Getting around, The building and Price history start
  closed and load nothing until opened. The agent card moved up, above them.
- The agent pitch is stated positively on three surfaces only (the front
  page's agent link, the /for-brokers hero, Help's agent section): "Post
  your listings free of charge. Cuna markets them, sends you the leads and
  keeps your pipeline organized in one Inbox." Everywhere else the rule
  against talking about Cuna's own price still holds, by test.
- Help, "What can Cuna do?", Privacy and Terms no longer mention what was
  removed. Privacy and Terms are dated December 25, 2026; the changes are
  removals and renames (the quiz, the application as "not offered at the
  moment", Leads as Inbox, the school-search link). Section 5B is untouched.
  These are legal pages: worth a lawyer's read before or soon after merge.

Could not be checked here: nothing was looked at in a browser (no dev
server in this pass), so the screenshots at 375px and desktop for each role
are still to do on the branch's preview.

## Overnight round, 2026-12-17 (read this first)

Joseph's words that night, tidied: make the site less like it was made by AI,
dead simple for a first-time user, higher-end rentals leading, the broker side
flawless, brokers and brokerages verified automatically, lead emails picture
perfect; "make changes you see fit, and push to main"; remove every user but
the admin; fix anything that breaks the live site.

### What went live (main 65b1824, six merges)

| PR | What | Checked on hellocuna.com |
|---|---|---|
| #77 | Lead email route closed: signed in only, the saved request's id only, the server looks up the agent, the renter and the listing. Sign-up says "I agree to Cuna's Terms and Privacy Policy" (no age line). | Three outside attempts all answer 401 "Sign in first". Read-only database check: the browser may insert `inquiries.id`, the service role reads the three tables, 0 posters and 0 renters with an unconfirmed or mismatched address. |
| #78 | Every lead email rewritten (tour, question, message, first email to an agent on another site), plain-text parts, "buyer" and no "/mo" for a sale. The 4 date-bound tests in outside-found fixed. | Pages 200, routes answer as before. No real email sent. |
| #79 | Broker round: wrong building number or borough refused, no listing live without photos, photos resized in the browser, "Make cover", draft kept, bulk upload refuses fees in words, buyer wording. | Pages 200, new strings in the live bundle. Not tried on a real phone. |
| #80 | Renter round: four phone tabs (Ask Cuna, Browse, Saved, Inbox), Profile top right, alerts inside Inbox, short front page leading with higher-end rentals, no dead ends, sign-up keeps the chat and the thing tapped. Privacy and Terms wording follows (Inbox in place of the bell, what the browser keeps). | Front page and /ask looked at on a phone-size screen, signed out: correct, no console errors. Signed-in screens seen on the local mock only. |
| #81 | Agent verification, design steps 1 and 2. Switched on 2026-12-17 (item 1 below). | On since #83: /api/verify answers 401 without a sign-in, /get-verified and the new /register/pro card are in the live bundle. No real agent has gone through it yet. |
| #83 | Progress file; verification flags on in Production. | See #81. |
| #84 | Look pass: one quiet listing card (heart and "..." on the photo, no button row), Browse, Saved, the listing page. | Pages 200. Seen on screen locally only for Saved with homes and a card with real photos. |
| #85 | Server hardening (plan packages 8 and 9): the daily job in isolated stages, a time limit on every call to Resend and the city's data, no double sends, recorded sales only for lots with a home on Cuna, /api/market refuses unknown parameters. | Preview gate passed (200, 200, 400). Live: pages 200, /api/market 200 / 200 / 400, cron without its secret 401. The daily job's own run is not seen until 14:00 UTC. |
| #86 | Front page (plan packages 1 and 3): "Find your home in New York City", a plain search bar, "On Cuna now", browsing without an account, a renter's home is Browse, "AI home-finder" gone from titles. | main 18a8e32. Front page and Browse seen signed out at 375 wide on hellocuna.com. The database check (read-only): the public role may read all 15 things a visitor needs. Cuna has no active home, so the live site says "Cuna is new" and no card has been seen live. |

Design and plan documents: docs/verification-design.md, docs/verification-build-contract.md,
docs/renter-round-direction.md, docs/site-audit-2026-12.md,
docs/readiness-plan-2026-12.md (the 15 packages still being worked through).

### Yours, in this order

1. **Done 2026-12-17: script 60 is in the database and verification is on.**
   Joseph pressed "Run query" twice (the test, then the script). The test
   answered "214 lines, 0 FAIL. ROLLED BACK". Backup first:
   `cuna-security/backups/2026-12-17/backup-all.json` (41 groups, 5 accounts).
   The read-only check afterwards: 5 tables with row security and no policy,
   21 functions, 0 verification rows, the same 2 verified posters and 1 admin
   as before. POSTER_VERIFY_ENABLED and VITE_POSTER_VERIFY_ENABLED are set to
   true in Production. Undo: set both to false and redeploy;
   `cuna-security/60-verify-agents-rollback.sql` removes the tables (not run).
   Limit of the test: it proves what each role can do under RLS and grants,
   not what the live app does through PostgREST.
2. **Add brokerage email domains in /admin** (the "Review queue" tab, signed in
   as the admin): one line per firm, for example the firm's State name and
   its email domain. Until a firm's domain is on file, each of its agents is
   checked with the State automatically and then waits for your one click
   in the review queue. After the first domains are in: the work-email flags
   (POSTER_WORK_EMAIL_ENABLED and its VITE_ twin), then the daily re-check
   (LICENSE_RECHECK_ENABLED, dry run first), then script 61. When the
   work-email flags go on, the lines that say a person approves each account
   change with them (landingContent.js, Help, Terms 4 and 4A).
3. **Remove every account but the admin:** `cuna-security/59-remove-test-accounts.sql`,
   written, NOT run. Five accounts today; four go, including one that belongs to
   another person and the renter account used for live tests (after this,
   signed-in testing needs a new account). The script's header names each one. The one
   test listing goes with its poster. Needs a fresh backup first.
4. **Photos for the front page.** Your own or licensed. Put the files in
   `public/photos/` and list them in `LANDING_PHOTOS` in src/lib/landingContent.js.
5. **Confirm the postal address** in the email footers (Cuna LLC, 433 Broadway,
   New York, NY 10013) is where Cuna gets mail.
6. **Read the Privacy and Terms changes from #80** (the bell became "Inbox under
   Updates"; what the browser keeps when you sign up mid-chat).
7. Still open from before: scripts 57 and 58 (below), a Stripe account and a
   lawyer's read before the ID check, the Apple developer account.

### Not proven

- No real tour request has gone through the new route (no listing to ask about).
- No lead email has been read in Gmail, Apple Mail or Outlook.
- Posting from a real phone (photo resize, HEIC).
- Script 60 and 61 have never been parsed by the database.
- The chat's "offer more single-home results" change has not been measured with live searches.

### Choices made without asking

- The lead route now reads the database (the written rule said it had no
  database access); it writes nothing. CLAUDE.md says so.
- Sending once is enforced by the mail provider's idempotency key, not a database column.
- The outside-agent subject says "your 2 bed listing in Astoria (seen on StreetEasy)",
  not the street address: another site's street address is never kept.
- Four tabs and one Inbox for renters; posters keep their bar and the bell.
- Verification: the ID check, the owner track, server listing checks, report
  auto-pause and firm accounts are designed and NOT built.
- From the broker round, left out: owner sign-up, the Leads tab count, reply
  inside Cuna, the feed import.

## Joseph's sitting

Everything only Joseph can do, in the order to do it. One sitting; about 40
minutes plus the Twilio sign-up.

### 1. GoDaddy DNS: DONE 2026-12-15

Joseph saved the four `leads` records. Checked from outside: all four
resolve, the DKIM key matches Resend's exactly, and the Microsoft 365 records
(root MX, SPF, autodiscover) are unchanged. Resend shows SPF and MX
"Verified" and DKIM "Pending" (its own check, can take a few hours).

### 2. Resend key and webhook secret: DONE 2026-12-15

Joseph pasted `RESEND_WEBHOOK_SECRET` and swapped `RESEND_API_KEY` for a Full
access key ("Cuna server"). Claude added `MESSAGING_INBOUND_DOMAIN`,
`MESSAGING_REPLY_BY_EMAIL` and `VITE_MESSAGING_REPLY_BY_EMAIL`.

### 3. Twilio: DONE 2026-12-15

The four Twilio keys are in Vercel (Production). Claude added
`PHONE_VERIFY_ENABLED` and `VITE_PHONE_VERIFY_ENABLED`. Still worth a look on
your side, once: auto-recharge off, the $10 usage alert, Fraud Guard on,
Geo permissions limited to the United States and Canada.

### 4. Two database scripts: press Run for me (5 minutes)

Supabase asks "Potential issue detected ... Run query?" before these two
test scripts, and that is a confirmation I must not click through. Both tests
run inside a transaction and end in ROLLBACK, so they change nothing. A fresh
backup was taken first (2026-12-14, `cuna-security/backups/2026-12-14/backup-all.json`,
375,235 bytes, 41 groups).

1. Open a Claude session in the CUNA folder and say: **"run the 57 and 58
   tests, I will click Run query"**. Claude opens a new SQL tab for each and
   pastes the script.
2. When the box "Potential issue detected" appears, press **Run query**.
   (What it warns about: 58 contains the delete-my-account function, which
   deletes the caller's own rows; 57 updates a one-row settings table.)
3. Claude reads the result. If every check passes, the same box appears once
   more for each apply script; press **Run query** again. If any check
   fails, Claude stops and reports.

What 58 changes that is not additive (approved as change 2, listed here so
nothing is a surprise): seven columns stop being required (the two people on
a conversation, a message's sender, the reporter on two report tables, a
listing's poster, a tour request's poster), five links change from "delete
with the person" to "keep and blank the person", five messaging functions are
replaced, and the applications upload rule gains "the profile still exists".
That is what lets a deleted person's messages stay visible as "Deleted user".
No existing row is changed by applying it.

### 5. Phase 1 smoke checklist (one run, hellocuna.com, 8 steps)

Needs you signed in as each test account (two browsers, or one normal window
and one private window). Answer with a count or yes/no.

1. Signed out → hellocuna.com/register: how many boxes does the form have
   besides the checkbox? (expect 3: name, email, password). Sign up with a new
   test address. Does "Confirm your email for Cuna" arrive, and does its
   button land you signed in? (yes/no, yes/no)
2. As the poster test account → Dashboard → set "TEST LISTING – please
   ignore" to **Active**. (It is the only listing; messaging needs an active
   one.)
3. As the renter test account → open that listing → **Message** → send 3
   messages within a minute. After 5 minutes, how many emails did the poster
   get? (expect 1, holding all 3)
4. As the poster → Messages → reply. Does the renter see it in the app, and
   get 1 email "[Name] replied about ..."? (yes/no, yes/no)
5. Renter → Profile → switch **Email me new messages** off; poster sends one
   more. Emails to the renter after 5 minutes? (expect 0) Switch it back on.
6. Renter → the conversation's ⋮ → **Block**; poster tries to send: refused?
   (yes/no) Unblock. Then ⋮ → **Report**. /admin → Messages: 1 report, and 0
   lines of message text? (yes/no)
7. The listing page: is there a "Verified" badge? (yes/no; it shows only if
   the address was matched and nothing is flagged)
8. Poster → set the test listing back to **Off-market**.

### Later in the round

- Apple Developer account ($99 a year) and every App Store step, in order:
  `docs/app-store.md` (on main). Xcode must be installed first; the iOS
  project has never been compiled.
- Optional, in Vercel → Environment Variables → Production: add
  `VITE_AI_WEB_SEARCH_ENABLED` = `true` if `AI_WEB_SEARCH_ENABLED` is true
  there. Until then the "look beyond Cuna" card on /what-cuna-does stays
  hidden. (Claude can add it; it only needs to know the server value, which
  it cannot read.)

## Where things stand

- 2026-12-13: round started. Main was 4fb5cfb.
- 2026-12-13, Phase 1: production is **df05c46**. Merged today: #59 (78aaebe),
  #63 sign-up without a phone (ebcb25e), #62 phone verification with its flags
  off (df05c46). Each production deployment was "success" before the next.
  Live checks after the last one: home 200, `/api/messages` 400 (on),
  `/api/listing-freshness` 400 (on), `/api/phone` 404 (off, as intended), the
  live bundle has the new Profile phone field and no "Cell phone *".
- 2026-12-13/14, Phase 2 step 1: production is **218c0bb** (#64, design
  foundation and the new navigation). Deployment "success"; home, /feed and
  /alerts 200; `/api/phone` still 404 (off); the dev-only preview roles are
  not in the live bundle (0 matches).
- 2026-12-14: production is **f51cc3e**. Merged: #65 Phase 3 (94c364e), #66
  installable app and iOS project (f51cc3e). After each: deployment
  "success", home / feed / what-cuna-does 200, still 12 server functions.
- 2026-12-14: production is **e03c966**. Merged: #67 the page design pass,
  with outside-agent messaging and account deletion as code that is switched
  off (630607c), then #68 two small fixes seen live (e03c966). After each:
  deployment "success"; home, /feed, /privacy, /terms, /what-cuna-does 200;
  still 12 server functions. Signed in as the renter test account on
  hellocuna.com: 10 screens, no sideways scroll, no console errors, the page
  runs the same bundle the server serves, "Delete my account" is not shown,
  section 5B of the policy is not shown.
- 2026-12-15: Joseph added the Twilio keys and made room in Resend. Claude:
  added `leads.hellocuna.com` in Resend (us-east-1, receiving on), created
  the webhook to `/api/inbound-email` (email.received, email.bounced,
  email.complained), added the two phone flags in Vercel, and staged the four
  DNS records in GoDaddy. GoDaddy's identity check stopped the save; that
  click is Joseph's (sitting, step 1).
- Not live, waiting on Joseph: the DNS save, the webhook secret, the two
  database scripts (57, 58). See "Joseph's sitting".

## Ask Cuna: fixes from a first real test (2026-12-15)

Live on hellocuna.com, production **05ef456** (PRs #71 to #75). No SQL, no
new flag, still 12 route files. Fair-housing word list, the sentence check and
the dollar check are unchanged.

| # | Fix | State |
|---|---|---|
| 1 | No refusal on a mixed request. Results first, then ONE line that the server adds (the model never writes it). 60+ phrasings tested | live |
| 2 | A web card only from a page that is one home; details from that same page. A list page is a "Browse ... on [site]" link with no price or address | live |
| 3 | Dates as the source states them, or "Date not shown"; the line "Cuna found these on other sites and can't confirm they're still available." | live |
| 3 | "Ask if it's still available" | built, hidden: rides on outside messaging (57 not applied) |
| 4 | Web search aims at brokerages' own pages | live |
| 5 | "Found it somewhere else?" (starter prompt, What can Cuna do, the card) | built, hidden: same flag |
| 6 | "Search this on StreetEasy" when fewer than 2 single homes are shown. Link only | live |

StreetEasy link format, opened by hand in Chrome on 2026-12-15 (all loaded
with the right filters): rent + area + max price + beds (Astoria, 105 homes);
studio (East Village; NYC, 2,231); buy + max price + beds (Brooklyn, 536);
price range (Williamsburg; Park Slope sale); min price (Manhattan); and 12
area names (Bed-Stuy, Ditmas Park, Downtown Brooklyn, FiDi, LIC, Staten
Island, Bronx, East Harlem, Flatbush, Greenwich Village, Ridgewood).

### The three searches, signed out

Run on the first deploy (14df24b / 326fb86), before the search was aimed at
brokerages:

| Search | Refusal line | Home cards | Linked to one home | Dates | Also shown |
|---|---|---|---|---|---|
| Appt in nyc three bed safe area chic elevator downtown | no | 0 | 0 | none | 2 Browse links (RentCafe, RentHop), StreetEasy button, the one line. Faults found: a second "can't rate" line from the model, and "downtown" read as Downtown Brooklyn. Both fixed in #72 |
| 2 bed under $4,000 near the L | no | 0 | 0 | none | 1 Browse link (Homes.com), StreetEasy button |
| studio in Astoria under $2,500 | no | 0 | 0 | none | 2 Browse links (Zillow, Apartments.com), StreetEasy button |

Of 27 search results in those three, 2 were single-home pages. Plain searches
bring back list pages, so #73 aims the first two searches at brokerage sites.

### The same three and nine more, after #73 (06115bc, renter test account)

| Search | Results | Single-home pages | Home cards asked | Shown | Dates | Browse links |
|---|---|---|---|---|---|---|
| Appt in nyc three bed safe area chic elevator downtown | 10 (Compass 7, Corcoran 3) | 3 | 0 (Cuna said they were marked rented) | 0 | none | 1 |
| 2 bed under $4,000 near the L | 9 (Compass 9) | 0 | 0 | 0 | none | 1 |
| studio in Astoria under $2,500 | 20 (Corcoran 8, CityRealty 5, BHS 4, Compass 2, Nest Seekers 1) | 10 | 2 | **2** (CityRealty, each one unit) | "Date not shown" x2 | 0 |
| 1 bedroom in Williamsburg under $4,000 | 9 (Compass 7, Corcoran 2) | 2 | 1 | 0 | none | 0 |
| 2 bedroom on the Upper West Side under $6,000 with a doorman | 10 (Corcoran 4, Compass 6) | 6 | 1 | 0 | none | 0 |
| studio in the East Village under $3,000 | 10 (Compass 8, Corcoran 2) | 1 | 0 | 0 | none | 1 |
| 3 bedroom in Park Slope under $7,000 | 10 (Compass 8, Corcoran 2) | 2 | 0 | 0 | none | 1 |
| 1 bed in Long Island City under $3,800 with a gym | 10 (Compass 9, Corcoran 1) | 2 | 1 | 0 | none | 1 |
| 2 bed in Bushwick under $3,500 | 9 (Corcoran 6, Compass 3) | 6 | 2 | 0 | none | 1 |
| 1 bedroom in Harlem under $2,800 that allows cats | 9 (Compass 9) | 1 | 0 | 0 | none | 1 |
| 2 bedroom condo to buy in Brooklyn Heights under $1.5 million | 20 (Compass 9, Nest Seekers 8, CityRealty 2, Corcoran 1) | 1 | 0 | 0 | none | 2 |
| no fee studio in Midtown under $3,200 | 10 (Compass 10) | 0 | 0 | 0 | none | 1 |

Totals: 136 results, all from brokerage or building sites (Compass 87,
Corcoran 29, Nest Seekers 9, CityRealty 7, Brown Harris Stevens 4). 34 were
single-home pages. Cuna asked for 7 home cards; 2 were shown, 5 were dropped
because the price could not be found in that page's title or cited passage
(the server cannot read the page itself, only the title and what is cited).
No refusal line in any of the 15 runs. Every card shown linked to one home.
The StreetEasy button showed in 11 of 12.

What this means: the cards are now honest, but rare. The search finds single
homes (mostly on Corcoran) and then cannot prove the price. Next step to
raise the count, not done: let a single-home card show the address and
"See the price on [site]" when the price cannot be confirmed, or get the
price cited every time. Compass results are almost all list pages.

### "See the price on [site]" cards (Joseph said yes, 2026-12-15; live, 05ef456, PR #75)

A page that is one home but whose price cannot be confirmed now keeps a card:
the address, and "See the price on Corcoran" where the price would be. The
unconfirmed figure is never shown or stored. Pages that say rented, sold, in
contract or off market are dropped (priced cards too). A building's page with
no confirmed price gets no card. Priced cards come first.

Seven of the same searches again (renter test account, 05ef456):

| Search | Single-home pages | Home cards shown | With a price | "See the price on" | Dates |
|---|---|---|---|---|---|
| Appt in nyc three bed safe area chic elevator downtown | 3 | 0 | 0 | 0 | none |
| 2 bed under $4,000 near the L | 0 | 0 | 0 | 0 | none |
| studio in Astoria under $2,500 | 3 | 1 (CityRealty) | 1 | 0 | "Date not shown" |
| 2 bed in Bushwick under $3,500 | 6 | 2 (Corcoran) | 0 | 2 | "Date not shown" x2 |
| 2 bedroom on the Upper West Side under $6,000 with a doorman | 6 | 0 (1 asked, dropped: address not on the page) | 0 | 0 | none |
| 1 bedroom in Williamsburg under $4,000 | 5 | 1 (Corcoran) | 0 | 1 | "Date not shown" |
| 3 bedroom in Park Slope under $7,000 | 2 | 0 | 0 | 0 | none |

4 home cards in 3 of 7 searches (the same 7 gave 2 cards in 1 search before).
Each linked to one unit's page. Where a card had no price Cuna said so and
that it may be over budget. No refusal line; the "safe area" search showed
the one line once. Still true: Cuna often asks for no card at all even when
single-home pages came back (23 pages, 5 asked). The results repeat from run
to run only roughly; web search is not the same twice.

Choices: (a) the one line is fixed server text, because the fair-housing scan
stops "safe" in anything the model writes; (b) a page of unknown kind is
never a home card; (c) "downtown" with no borough means Lower Manhattan;
(d) a `web_stats` stream event carries site names and counts only, so these
numbers can be measured again; (e) a typed-in home has no page, so it is
stored with a stand-in link on hellocuna.com that is never drawn as a link
(a cleaner way needs SQL); (f) before outside messaging goes on,
docs/outside-messaging-policy.md needs one sentence about a typed-in home.

Could not verify: "Ask if it's still available" and "Found it somewhere
else" against the live site (flag off); dates other than "Date not shown"
on a live card (no source stated one).

### Smoke checklist (one run, hellocuna.com, signed out unless said)

1. Ask "three bed safe area elevator downtown". Does the answer open with a refusal? yes/no (expect no)
2. Same answer: lines that say "I can't rate how safe an area is": count (expect 1)
3. Ask "studio in Astoria under $2,500". Home cards: count. Tap each: does it open ONE home? yes/no
4. Same answer: is "Cuna found these on other sites and can't confirm they're still available." under the cards? yes/no
5. Each home card shows a date or "Date not shown"? yes/no
6. Tap a "Browse ... on" link. Does it open a list, and does the link show no price? yes/no
7. Tap "Search this on StreetEasy". Does StreetEasy open with the same beds, price and area? yes/no
8. "Ask if it's still available" on a web card: shown? yes/no (expect no until outside messaging is on)

## Checklist

States: todo · doing · done · blocked (see Joseph's sitting).

| # | Item | State | Notes |
|---|---|---|---|
| 0 | This file, with the prompt | done | |
| 1.1 | Save the two email templates in Supabase; one test sign-up end to end | done, sign-up test is Joseph's | Both saved 2026-12-13 and read back after a hard reload (7,132 and 6,688 characters; subjects "Confirm your email for Cuna", "Reset your Cuna password"). Old ones are in `cuna-security/supabase-email-templates-2026-12-08/`. A reset email to the renter test account arrived with the new subject and design. The sign-up test needs a typed password: Joseph's sitting. |
| 1.2 | Sign-up asks only for name, email, password | done | PR #63, live in ebcb25e. Forms have no phone; Profile has an optional Phone field; Privacy says so. Independent review: no blocking defect, three small findings fixed. A real sign-up is step 1 of the smoke checklist. |
| 1.3 | Replies by email: DNS, Resend receiving, webhook | blocked | Resend's 3-domain limit is reached: Joseph's sitting, item 1. No DNS record added. |
| 1.4 | `LISTING_FRESHNESS_ENABLED` on for Production | done | Added in Vercel (Production) before the PR 59 merge; deploy 78aaebe picked it up: `/api/listing-freshness` answers 400 (was 404). First emails go out with the daily run at 14:00 UTC, only for active listings (there are none today). |
| 1.5 | Phone verification (PR 62) merged with flags off | done, flags wait for Twilio | Brought up to date with main twice (18 conflicts, all "keep both"), the plain Profile phone field shows only while phone verification is off, wording that said "the number you gave when you signed up" changed. Build passes; ai 82, growth 39, phone 15, auth 15. Merged as df05c46. This is the 12th server function: the Hobby limit. Any new route must be folded into an existing one. |
| 1.6 | Merge PR 59 | done | main 78aaebe, production deployment success. |
| 1.7 | Messaging tested signed in | partly; rest is Joseph's (smoke steps 2 to 8) | Your Chrome is signed in to hellocuna.com as the renter test account only, and the one listing is Off-market, so no conversation can be started and nobody can answer as the poster. Checked live as the renter: /inbox loads with its empty state and a next step; "Email me new messages" switches off, stays off after a reload, switches back on (left on). Not checked: three messages as one email, the poster's reply, block and report, the Verified badge. |
| 1.8 | Email volume vs Resend's free plan; Supabase legacy keys note | done | See "Email volume" and "Supabase keys" below. |
| 2.1 | One design system: tokens and shared components | done | Live in e03c966. Tokens in `src/styles/tokens.css`, shared pieces in `src/components/ui/*`, page styles in `src/styles/pages/*.css`. Left for later: one shared inline notice, shared content widths (see "Choices"). |
| 2.2 | Buttons | done | One Button (primary, secondary, text, danger) and one IconButton on every page group. One solid primary per screen; the two landing pages were corrected in the audit. |
| 2.3 | Navigation: tab bar, sidebar, Rent / Buy, unread counts | done | Live in 218c0bb. Phone: bottom tab bar (renter: Ask Cuna, Browse, Saved, Messages, Profile; poster: Dashboard, Listings, Messages, Post, Profile). Desktop: collapsible left sidebar with the same places plus Alerts, Leads, Team, Demand, Bulk upload, Help and the chat list. New /alerts page. Unread count on Messages. Checked on the local preview at 375px and desktop as renter, poster, admin and signed out (47 routes, 0 with sideways scroll, no app console errors) and live on hellocuna.com as the renter test account (6 screens, 0 sideways scroll, 0 console errors). |
| 2.4 | Listings: feed card, list + map, filters, listing page | done | Live in e03c966. One shared card (`src/components/listing/*`), list beside the map on a wide screen, filter sheet with a live count, active filter chips, sort menu, listing page with gallery and a sticky contact bar. 24 tests. Seen with sample homes on the local mock only: production has no active listing today. |
| 2.5 | Chat: one line of small print, starter cards | done | Live. One line ("Cuna is an AI and can be wrong. It recommends homes from Cuna and the web.") with a "More" sheet; grouped example prompts in the empty chat. The landing page composer keeps two lines (no "More" sheet there). |
| 2.6 | Fun, lightly: copy, small animations, firsts | done | Live. First save, first search saved, first tour request and first listing posted get a small one-time celebration (`src/lib/firsts.js`); all motion stops under reduced-motion. |
| 2.7 | Every screen, all four roles | done, with limits | Table below. Checked on the local mock at 375px and 1280px, and as the renter on hellocuna.com. Poster and admin screens were not seen against the real database. |
| 3.1 | Welcome tours (renter/buyer, poster) | done | PR #65, live in 94c364e. 4 screens for renters, 3 to 4 for posters, skippable, shown once. Remembered per browser (no database change). Walked through on the local preview as a renter: shows once, finishes at Ask Cuna, not shown again. |
| 3.2 | "What can Cuna do?" page | done | Live at /what-cuna-does (200). Linked from the sidebar and the landing footer. Hides anything whose flag is off. |
| 3.3 | Grouped example prompts in the chat's empty state | component live, mounted with the chat design pass | |
| 3.4 | One-time tips, "Show tips again" | engine live; tips appear once the page design pass adds their anchors | 10 tips written. |
| 3.5 | Landing page: same message, looped demo | done | Live: title "Cuna | Your AI home-finder for New York City". The example chat loops, pauses off screen, has a Pause button and a still frame under reduced motion; its homes are labelled as made up. |
| 4.1 | "Message agent" on web link cards | built, merged, switched off | On main since 630607c behind `OUTSIDE_MESSAGING_ENABLED`: 71 tests, independent review, 9 findings fixed. Needs the 57 database script (Joseph's sitting, item 4) and replies by email (items 1 and 2) before it can be switched on. |
| 4.2 | Finding the contact | built, merged, switched off | On main since 630607c behind `OUTSIDE_MESSAGING_ENABLED`: 71 tests, independent review, 9 findings fixed. Needs the 57 database script (Joseph's sitting, item 4) and replies by email (items 1 and 2) before it can be switched on. |
| 4.3 | Confirmation card before sending | built, merged, switched off | On main since 630607c behind `OUTSIDE_MESSAGING_ENABLED`: 71 tests, independent review, 9 findings fixed. Needs the 57 database script (Joseph's sitting, item 4) and replies by email (items 1 and 2) before it can be switched on. |
| 4.4 | No email found: say so, link, alert offer | built, merged, switched off | On main since 630607c behind `OUTSIDE_MESSAGING_ENABLED`: 71 tests, independent review, 9 findings fixed. Needs the 57 database script (Joseph's sitting, item 4) and replies by email (items 1 and 2) before it can be switched on. |
| 4.5 | The email and replies through the relay | built, merged, switched off | On main since 630607c behind `OUTSIDE_MESSAGING_ENABLED`: 71 tests, independent review, 9 findings fixed. Needs the 57 database script (Joseph's sitting, item 4) and replies by email (items 1 and 2) before it can be switched on. |
| 4.6 | Limits, do-not-contact, bounces, auto-pause | built, merged, switched off | On main since 630607c behind `OUTSIDE_MESSAGING_ENABLED`: 71 tests, independent review, 9 findings fixed. Needs the 57 database script (Joseph's sitting, item 4) and replies by email (items 1 and 2) before it can be switched on. |
| 4.7 | Admin panel | built, merged, switched off | On main since 630607c behind `OUTSIDE_MESSAGING_ENABLED`: 71 tests, independent review, 9 findings fixed. Needs the 57 database script (Joseph's sitting, item 4) and replies by email (items 1 and 2) before it can be switched on. |
| 4.8 | Privacy and Terms for this feature | built, merged, switched off | On main since 630607c behind `OUTSIDE_MESSAGING_ENABLED`: 71 tests, independent review, 9 findings fixed. Needs the 57 database script (Joseph's sitting, item 4) and replies by email (items 1 and 2) before it can be switched on. |
| 5.1 | Installable: manifest, icons, install prompt, service worker, offline page | done | PR #66, live in f51cc3e. Tested on a local production build in a real browser: worker active, 0 `/api/` responses saved, 0 other-site responses saved, `/api/` answers always fresh, and with the server stopped the saved shell still opened the site. Live: /sw.js, manifest, offline page and icons all 200 with the right types. |
| 5.2 | In-app account deletion | built; database step waits for Joseph's click | Function, card, tests (35) and policy text are written and reviewed. Supabase showed its "Potential issue detected" box on the role test, which is a confirmation prompt, so I cancelled and did not run it. See Joseph's sitting, item 4. Code is on main since 630607c behind `VITE_ACCOUNT_DELETE_ENABLED` (not set), so nobody sees it and the policy text is unchanged until 58 is applied and the flag is added. |
| 5.3 | iOS wrapper project and `docs/app-store.md` | done, not compiled | `ios/` and `docs/app-store.md` are on main (f51cc3e). This Mac has no Xcode, so the project was type-checked (passes) and its 77 link tests pass, but it was never built or run. |

## Screens finished in the design pass (2.7)

"done" in the four state columns means the state exists in the code and was
read by an independent audit. "seen on mock" means the route was opened on
the local mock (stand-in sign-in and data) at that width with no sideways
scroll, no blank page and no console error; it does not mean every state was
seen. "code only" means it was never opened in a browser. On hellocuna.com
only the renter screens were opened (test account).

| Role | Screen | Loading | Empty | Error | Success | 375px | Desktop |
|---|---|---|---|---|---|---|---|
| Signed out | Landing `/` | n/a | n/a | n/a | done | seen on mock | seen on mock |
| Signed out | For brokers | done | done | done | done | seen on mock | seen on mock |
| Signed out | Sign in, sign up (renter, pro), reset, check email, confirm | done | n/a | done | done | seen on mock | seen on mock |
| Signed out | Listing `/listing/:id` | done | done (not found) | done | done | seen on mock | seen on mock |
| Signed out | Ask Cuna `/ask` | done | done (starters) | done | done | seen on mock | seen on mock |
| Signed out | Neighborhoods, Neighborhood, Building, Agent page, Market | done | done | done | done | seen on mock | seen on mock |
| Signed out | New to NY quiz and results | done | done | done | done | code only | code only |
| Signed out | Help, What can Cuna do, Terms, Privacy | n/a | n/a | n/a | done | seen on mock | seen on mock |
| Renter | Browse `/feed` (list, map, filters) | done | done | done | done | seen on mock | seen on mock |
| Renter | Saved and Hidden `/history` | done | done | gap: a failed listings read shows "no longer available" (same as main) | done | seen on mock | seen on mock |
| Renter | Listing page with tour, question, message, report | done | done | done | done | seen on mock | seen on mock |
| Renter | Messages `/inbox`, `/inbox/:id` | done | done | done | done | seen on mock | seen on mock |
| Renter | Outside-agent thread and "Message agent" (flag off) | done | done | done (this commit) | done | code only | code only |
| Renter | Alerts `/alerts` and the bell | done | done | done (bell: this commit) | done | seen on mock | seen on mock |
| Renter | Profile (prefs, sharing, phone, emails, saved searches, chats, activity, install, delete) | done | done | done (activity: this commit) | done | seen on mock | seen on mock |
| Renter | Delete my account dialog (flag off) | done | n/a | done | done | code only | code only |
| Renter | Application | done | done | done | done | seen on mock | seen on mock |
| Renter | Ask Cuna chat and cards | done | done | done | done | seen on mock | seen on mock |
| Renter | Onboarding tour and tips | n/a | n/a | n/a | done | code only | code only |
| Poster | Dashboard (Overview, Listings, Leads) | done | done | done | done | seen on mock | seen on mock |
| Poster | Post listing, Edit listing | done | n/a | done | done | seen on mock | seen on mock |
| Poster | Bulk upload | done | done | done | done | seen on mock | seen on mock |
| Poster | Leads inbox | done | done | done | done | seen on mock | seen on mock |
| Poster | Messages | done | done | done | done | seen on mock | seen on mock |
| Poster | Team, Demand | done | done | done | done | seen on mock | seen on mock |
| Poster | Profile (license, agent page, phone) | done | n/a | done | done | seen on mock | seen on mock |
| Poster | Fill from notes, Listing checkup, Posting help | done | done | done | done | code only | code only |
| Admin | Pending and Verified posters | done | done | done | done | seen on mock | code only |
| Admin | Reports, Flags, Messages | done | done | done | done | seen on mock | seen on mock |
| Admin | Phone, AI | done | done | done | done | seen on mock | code only |
| Admin | Outside agents (flag off) | done (this commit) | done | done with retry (this commit) | done | code only | code only |
| All | Install banner, iPhone guide, update notice | n/a | n/a | n/a | done | code only | code only |
| All, chat flag off | SmartSearch, AssistantPanel, AskAboutListing, NeighborhoodGuide, PostingHelp | done | done | done | done | gap: not restyled, the guide draws a second logo | gap: same |
| Step | Done | Unexpected |
|---|---|---|
| Find the mounts worktree, verify each finding in code | done | The 4% / 0.08% numbers are a recorded decision, not a defect |
| Fix the blocking Feed cache defect | done | none |
| Fix the five flag-blocking design defects (D1 to D5) | done | none |
| Quick polish fixes | done | "Cuna inbox" was in three more places than the audit listed; fixed too |
| Larger items left with reasons | done | see the tables |
| Build and 12 suites | done | all pass, counts unchanged |
| Commit | done | `378161b` |
| Push, PR, database, Vercel, browser | not done, as instructed | none |

## Flags

| Flag | Production | What it does |
|---|---|---|
| `MESSAGING_ENABLED`, `VITE_MESSAGING_ENABLED` | `true` since 2026-12-08 | Messaging |
| `LISTING_FRESHNESS_ENABLED` | `true` since 2026-12-13 (live from deploy 78aaebe) | The 14-day "Is this still available?" check |
| `MESSAGING_REPLY_BY_EMAIL`, `VITE_MESSAGING_REPLY_BY_EMAIL`, `MESSAGING_INBOUND_DOMAIN` (`leads.hellocuna.com`), `RESEND_WEBHOOK_SECRET` | set 2026-12-15; live from the deploy that follows | Replies by email. Needs a Full access `RESEND_API_KEY` (swapped 2026-12-15) |
| `PHONE_VERIFY_ENABLED`, `VITE_PHONE_VERIFY_ENABLED` | `true`, added 2026-12-15; live from the deploy that follows | Phone verification. Twilio keys added by Joseph 2026-12-15 |
| `OUTSIDE_MESSAGING_ENABLED`, `VITE_OUTSIDE_MESSAGING_ENABLED` | not set (code is live since 630607c) | Messaging agents of listings found on the web. Needs 57 applied and replies by email working first. Settings with defaults: see `api/_outside.js` |
| `VITE_ACCOUNT_DELETE_ENABLED` | not set (code is live since 630607c) | Profile → "Delete my account" and the matching policy wording. Needs 58 applied first |
| `VITE_AI_WEB_SEARCH_ENABLED` | not set | Shows the "look beyond Cuna" card on /what-cuna-does. Optional |

## Database changes

Scripts live in the scratchpad `~/Desktop/CUNA/cuna-security/` and are never
committed. Method for every change: fresh backup, then the change plus role
checks in one transaction that ends in ROLLBACK, then apply, then a
read-only check. Limits of that method: it proves what each role can do
under RLS and grants, not what the live app does through PostgREST.

| Script | State | What |
|---|---|---|
| 53, 54, 55 | applied before this round | Do not re-run |
| `56-signup-no-phone.sql` | APPLIED 2026-12-13. Do not re-run | Approved non-additive change 1. `profiles.phone` may be empty, and the sign-up trigger `handle_new_user()` no longer declines a sign-up without a phone (one condition changed; the rest is the live function, copied). Backup `cuna-security/backups/2026-12-13/` (41 groups, 5 users). Role test 27 of 27, rolled back, no dialog. Verify after apply: phone nullable, guard has no phone, trigger attached, not callable by anon or signed-in users, 5 profiles, 0 empty phones, 1 admin. No existing row touched. Rollback script kept (`56-signup-no-phone-rollback.sql`, not run). |
| `57-outside-messaging.sql` | WRITTEN, NOT APPLIED | Additive: 6 tables, 17 functions, 2 policies. Test script has 187 role checks. Supabase showed its "Potential issue detected" box on the test, so the click is Joseph's (sitting, step 4) |
| `58-delete-account.sql` | WRITTEN, NOT APPLIED | Approved non-additive change 2: `delete_my_account()`. Seven columns may be empty, five links change from "delete with the user" to "keep and blank", five messaging functions replaced, one storage policy. 151 role checks. Same box, same step |
| `60-verify-agents.sql` | APPLIED 2026-12-17. Do not re-run | Agent verification. |
| `63-indexes.sql` | APPLIED 2026-12-18. Do not re-run | Six indexes. Test 41 checks, 0 FAIL; verify: all six usable, no duplicates. |
| `64-admin-today.sql` | APPLIED 2026-12-18. Do not re-run | `admin_today()` for /admin Today. Test 42 checks, 0 FAIL; verify: definer, pinned, admins only, visitors refused. |
| `65-job-runs.sql` | APPLIED 2026-12-18. Do not re-run | `job_runs` and `job_run_record()`, service role only. Test 41 checks, 0 FAIL; verify: RLS on, no policies, no client grants, 0 rows. |
| `70-brokerage-invites-colisting.sql` | WRITTEN 2026-12-25, NOT APPLIED, never run | Additive: 3 tables, 26 functions, 1 trigger on `brokerage_members`, no policy. Test script has 223 role checks (untried). Rollback and verify scripts written. |
| `71-close-add-member.sql` | WRITTEN 2026-12-25, NOT APPLIED, never run | NOT additive: revokes execute on `brokerage_add_member(text)` from signed-in people. 9 role checks (untried). Needs an explicit yes. Right after 70. |

Backup taken 2026-12-18 before 63 to 65: `cuna-security/backups/2026-12-18/`
(46 groups; 5 users, 5 profiles, 1 listing).
Backup taken 2026-12-14 before either: `cuna-security/backups/2026-12-14/`
(41 groups; 5 users, 5 profiles, 1 listing, 0 conversations).

## Email volume (1.8)

Checked 2026-12-13 against resend.com/pricing and Resend's quota page; the
volumes are estimates from stated assumptions, not measurements.

- Resend free: 100 emails a day, 3,000 a month, 3 domains, 1 webhook;
  received emails count too. Pro: $20 a month, 50,000, no daily cap, 10
  domains.
- Today (5 accounts, 1 listing): about 2 to 5 emails a day. No upgrade needed
  for volume.
- About 100 active users and 20 listings: about 67 a day on average, about
  130 on a busy day, which hits the 100-a-day cap.
- About 1,000 active users: about 590 a day. Needs Pro.
- Outside-agent messaging at its default cap of 50 a day uses half the free
  plan by itself, and all of it once agents reply.
- What breaks at the cap: sign-up confirmation emails stop (the worst one),
  tour-request emails fail after the request is saved, message emails are
  dropped until the next message.
- **Answer: upgrade to Pro when outside-agent messaging goes on, or the first
  day Resend's Usage page shows 50 or more, whichever is first. The domain
  limit already asks for it now (Joseph's sitting, item 1).**
- Resend may pause an account above 4% bounces or 0.08% spam complaints, which
  is stricter than the 5% and 0.3% in the Phase 4 prompt. Phase 4's auto-pause
  is set at the stricter figures (see Choices).

## Supabase keys (1.8, not done now)

Supabase's docs say the legacy `anon` and `service_role` keys are deprecated
"in early 2027" (no exact day). Moving means: create the new publishable and
secret keys in Supabase (old ones keep working side by side), put the new
values in the same Vercel variables (`VITE_SUPABASE_ANON_KEY`,
`SUPABASE_SERVICE_ROLE_KEY`), redeploy, test, and switch the old keys off a
week later. No library upgrade is needed (supabase-js 2.112 is installed).
One trap: signed links in emails (freshness Yes/No, unsubscribe, reply-by-email
addresses) are signed with a key derived from the service key unless
`LINK_SIGNING_SECRET` is set, so that secret must be pinned to today's derived
value BEFORE the service key changes, or every link already sent stops
working. One script (`scripts/split-neighborhood.mjs:63`) needs a one-line
edit. Target: January 2027, as its own small task.

## Choices made where the prompt did not say

- 1.2: besides the trigger function, the `phone` column on `profiles` had to
  stop being required (it was NOT NULL). No row was changed.
- 1.1: tested the reset email on the renter test account; did not open its
  link (that would need a new password typed).
- 1.3: did not delete the unused Resend domain or upgrade the plan; both are
  Joseph's. No DNS record was added, because the record values come from
  Resend once the domain exists there.
- 1.5: with phone verification off, Profile keeps the plain optional Phone
  field; with it on, the verified Phone card replaces it.
- 1.7: did not make the test listing Active from the SQL editor (that would
  be rewriting existing data); it is step 2 of the smoke checklist.
- Phase 4 auto-pause will use Resend's own stricter lines (4% bounces, 0.08%
  complaints) rather than 5% and 0.3%, so Cuna pauses before Resend does.

- Design pass: the Browse tab always opens the list and the Map entry the
  map, whichever was used last (#68).
- Design pass: the install banner hides while any dialog is open (#68).
- Design pass: section 5B of Privacy and Terms (messages to outside agents)
  appears only when that feature is switched on. No attorney has read it.
- Design pass: em dashes were removed from Privacy, Terms and the tour and
  question emails. Punctuation only, but it touches the all-caps liability
  sentence in Terms; worth a glance.
- Design pass, left on purpose: en dashes in number ranges; the "Verified"
  explainer sheet is on the listing page only, not on the feed card; outside
  conversations have Block but no Report (needs a new database function);
  the five older AI boxes are untouched because the chat hides them; one
  shared inline notice and shared content widths were not unified.
- Browse keeps your place for up to 30 minutes, so a brand-new listing can
  take that long to appear when switching tabs. Un-hiding a home refreshes
  at once.
- Account deletion ships behind its own flag so the policy never promises a
  button that is not there.

## Could not verify

- Phase 1: a real sign-up with the new email and confirm page; any real
  message between two people on production (batching into one email, the
  reply, block, report); the Verified badge on a live listing; whether
  Supabase accepts `{{ if .Data.signup_next }}` in the template (the reset
  email, which has no such line, arrived fine); Twilio; replies by email.
- Phase 2: the listing card, gallery, filters with results and the map pins
  against real data (production has one listing and it is off-market, so the
  live feed is correctly empty). Poster and admin screens against the real
  database. Real phones: everything was checked at 375px in a desktop browser.
- Phase 3: tips appearing on their targets on production (the renter test
  account still has the welcome tour waiting; it was left that way).
- Phase 4: nothing beyond tests. It cannot be switched on until Resend has
  room, 57 is applied and the webhook secret is pasted.
- Phase 5: installing on a real iPhone or Android phone; the iOS project has
  never been compiled (no Xcode on this Mac); account deletion against the
  database (58 not run).

## Smoke checklists (one run each, counts and yes/no only)

### Phase 2, design (hellocuna.com; steps 1 to 5 need Joseph signed in as a renter, 6 to 8 as a poster)
1. Phone width, Browse: is there a bottom bar with 5 tabs? yes/no
2. Browse after step 2 of the Phase 1 list (a listing is Active): cards shown? count
3. Tap the heart, open Saved: count of saved homes (expect 1)
4. Open the listing: one "Request a tour" button visible without scrolling? yes/no
5. Any page scroll sideways on your phone? yes/no (expect no)
6. Poster, Dashboard: four number tiles shown? yes/no
7. Poster, Post a listing: step pills 1 to 5 scroll sideways inside their strip, page does not? yes/no
8. Admin: tabs shown? count (expect 7 with outside messaging off)

### Phase 3, teaching (steps 1 to 4 signed out, 5 to 8 need Joseph signed in as a renter)
1. hellocuna.com: does the chat demo play and loop? yes/no
2. /what-cuna-does opens from the landing footer? yes/no
3. /for-brokers: one solid "Post free" style button in view? yes/no
4. Page title starts "Cuna | Your AI home-finder"? yes/no
5. First visit signed in: welcome tour appears? yes/no. Screens: count (expect 4)
6. After finishing, reload: tour appears again? yes/no (expect no)
7. Ask Cuna, empty chat: prompt groups shown? count (expect 4)
8. Profile → "Show tips again", then Browse: a tip appears? yes/no

### Phase 4, messaging outside agents (NOT live; run only after it is switched on)
1. Ask Cuna for homes beyond Cuna: web cards shown? count
2. A web card shows "Message agent"? yes/no
3. Tap it: a confirmation with the agent's address and your message before anything is sent? yes/no
4. Send to a listing whose contact is your own test address: emails received? count (expect 1)
5. Reply from that mailbox: does the reply appear in Messages? yes/no
6. Admin → Outside agents: sent today? count (expect 1)
7. Reply "stop" from that mailbox, try again: is sending refused? yes/no (expect yes)

### Phase 5, phones (steps 1 to 4 need a phone; 5 to 7 need Joseph signed in and 58 applied)
1. Android Chrome or desktop Chrome: "Install Cuna" offered? yes/no
2. iPhone Safari: "Add to Home Screen" guide offered? yes/no
3. Installed app opens full screen with the Cuna icon? yes/no
4. Airplane mode, open the app: offline page or last screen shown, not a browser error? yes/no
5. Profile: "Delete my account" shown? yes/no (expect no until the flag is added)
6. After the flag: on a throwaway test account, type the word and delete: signed out? yes/no
7. Sign in again with that account: refused? yes/no (expect yes)

## Session notes

- 2026-12-13: round started.
- 2026-12-13: SQL editor tabs opened by Claude today, all new: backup dump,
  56 preflight (read-only), 56 test, 56 apply, 56 verify. Vercel: one new
  Production variable. Supabase: two email templates saved. Resend: opened
  Domains, clicked Add domain, closed the upgrade box; nothing changed.
- 2026-12-13: on hellocuna.com as the renter test account: switched "Email me
  new messages" off and back on (a write to that account's setting, left as
  it was). Sent one password-reset email to the renter test account.
- 2026-12-14: SQL editor tabs opened by Claude, all new: backup dump (ran,
  read-only), 58 test and 57 test (pasted, NOT run, left open and unsaved;
  Supabase's warning box was cancelled both times). On hellocuna.com as the
  renter test account: pages opened only, nothing saved or sent. The welcome
  tour is still waiting on that account.
- Local only: `cuna-security/mock/supabase.js` gained sample homes.
- Local only: `cuna-security/mock/vite.config.mjs` can now point at a
  worktree (MOCK_ROOT), and `.claude/launch.json` has two extra preview
  entries. Neither is committed.

## Part 2: richer web cards (2026-12-25, branch part2/web-cards, not merged)

A home found on another site now looks like a real listing without anyone's
photos or text.

- From the other site's search result, read by the server (api/_chat-check.js):
  address, price ("as listed on [site]"), beds, baths (new field `baths` when
  the size line has none), the listing broker or brokerage (new field
  `broker`, shown as "Listed by X") and the dates. Baths and broker follow
  the same rule as price and fees: the page's own cited words, one clear
  answer or nothing, never the model's.
- From city records and Cuna, added in the browser for a card with a full
  street address: a map where a photo would be, the neighborhood, the nearest
  subway lines, and year built, floors, homes and building class with a link
  to Cuna's building page. The address is matched with the city's own lookup
  and used only on a confident match (src/lib/webCardAddress.js).
- One link out: "See photos on [site]".
- Nothing new is fetched from or stored about the other site. The enrichment
  is remembered for the session only and never saved. The two new card
  fields (`baths`, `broker`) are shown live and taken off before a chat is
  saved to the account or kept in the browser (cardsForSaving).
- After review (same day): the map is one still picture, not a live map per
  card; a borough counts only as a whole part of the area and an area must
  be the neighborhood's own name; the broker reading refuses photo credits,
  listing services, lenders, portals, owners and past or buyer-side
  wordings; a failed lookup is retried instead of shown as "no match"; a
  confirmed no-match removes the map box and the facts box.
- No new route (12), no SQL, no flag.
- Not checked by eye: the map drawing, the layout at 375px and on a desktop,
  and the real lookup's answers for real addresses. Tests cover the rules on
  stand-ins only.
- Left as it was: the "View on [site]" link inside AgentContact's "no
  contact found" state and on the card for a home the person pasted in.

Smoke checklist (preview, Ask Cuna with web search on, signed out is fine):
1. Ask for homes that are not on Cuna. Web cards appear: yes/no.
2. Count the cards that show a map picture at the top.
3. Of those, count the ones that show "From city records and Cuna".
4. Each of those shows a neighborhood or subway lines: yes/no.
5. "See the building on Cuna" opens a /building page: yes/no.
6. Every card ends with exactly one "See photos on [site]" link: yes/no.
7. Swiping the row sideways over a map picture moves the row: yes/no.
8. The word "Verified" appears on zero web cards: count.

## Brokerage invitations and listing agents (2026-12-25, branch feature/brokerage-invites-colisting, not committed, not merged)

Why: the 578 6th Avenue listing was posted from one agent account; the
principal broker of the brokerage is not on Cuna yet. This round lets a
brokerage invite people who must say yes, hand the team to the person who
holds the broker license, and name more listing agents on a listing.

What was built (details in CLAUDE.md, "Team, invitations and listing
agents"):

- Team: "Invite an agent" by email in place of "Add an agent". On Cuna
  already: they see it on their Dashboard and accept or decline. Not on
  Cuna: the page shows a link to copy and send. Cuna emails nobody.
- The link is /register/pro#invite=... (the token is after the #, so it is
  never sent to a server; the app keeps it and takes it out of the address
  bar). The sign-up page says who invited. After sign-up and the normal
  verification the Dashboard shows "[Brokerage] invited you. Join?" with
  Accept and Decline. Before verification it shows the invitation with
  "Get verified" and no Accept.
- If the account that opens a link has a different email address from the
  one that was typed, it cannot join until the inviter confirms on Team:
  "Opened by NAME (different email). Confirm?".
- The person who runs a team is shown as "Principal broker" only when the
  State's record says they hold a broker license; otherwise "Team owner".
  Before script 70 the page still says "Owner". The team can be handed to
  a member with a broker license; it moves when that member accepts. The
  owner removes agents; an agent can leave.
- Listing agents: in Edit listing the poster names up to 3 teammates. Each
  accepts. The listing page then shows the poster and those agents under
  "Listed by", each with their license line and a link to their page, and
  their page lists the home. Requests and messages still go to the poster
  only.
- Team shows each member's license type and, to the owner, whether the
  State's record names this brokerage. Information only.
- Privacy (8D and the two lists that point to it) and Terms describe all
  of this, worded to be true before and after script 70, because the app
  switches itself on the moment 70 is applied. "Last updated" already read
  December 25, 2026.
- No new flag, no new route (12), no email, nothing written to
  `notifications`. Before script 70 is applied every screen is the old one.

SQL (drafts in `cuna-security/`, NOT applied, never run on any database):

- `70-brokerage-invites-colisting.sql`: 3 tables, 26 functions, 1 trigger,
  no policy. Its `-test.sql` has 223 role checks and ends in rollback;
  `-rollback.sql` and `-verify.sql` (read-only) are written.
- `71-close-add-member.sql` with `71-close-add-member-test.sql` (9 checks):
  takes away the permission to call the old `brokerage_add_member()`. NOT
  additive, so it needs Joseph's explicit yes. Run right after 70.
- Order: `docs/OPERATIONS.md`, section 6.

Left as it was, on purpose:

- Listing agents cannot read the listing's requests or messages. A renter
  sends a request to the agent named on the page; showing it to more people
  changes what the renter was told, so it needs a decision first.
- The owner of a team can still edit a member's listing (the 46 policy).
  Plan item 4.7 wants that narrowed to status only.
- A broker license means the State's record only. A type someone typed at
  sign-up never counts, because the database cannot tell whether agent
  verification is switched on in the app. So an old-flow account with no
  State check cannot be handed a team until it checks its license.
- The typed address of an invitation nobody answered is cleared 30 days
  after its link runs out, but there is no timer: it happens the next time
  anyone makes, opens or answers an invitation. A daily-job step would make
  it exact; not built.
- An owner-track account (not licensed) can be invited and can be a listing
  agent like any verified poster. It can never be the principal broker.
- A brokerage name is still free text. Plan item 4.7 (a firm record checked
  by a person) is not built.
- A listing agent's name is not shown on a listing that was never shown
  (off market, no photos) or on a de-listed one.

Not checked: nothing was run against a database or opened in a browser.
The screens were not looked at (375px or desktop). The SQL was read, not
run: the 223 and 9 expected values are untried.

Steps once 70 is applied (Joseph, then Samuel):

1. Joseph: Dashboard, More, Team. If there is no brokerage yet, type
   "Silver Line Realty Group" and Create.
2. Joseph: "Invite an agent", Samuel's email, Invite. Copy the link and
   send it to him (text or email, his choice).
3. Samuel: opens the link, creates an agent account with his license
   number, confirms his email, and finishes /get-verified. A person at Cuna
   (Joseph, in /admin, Review) approves him if the work-email shortcut is
   still off.
4. Samuel: Dashboard shows "Silver Line Realty Group invited you. Join?".
   Accept. (If he signed up with a different email from the one Joseph
   typed, Joseph first sees "Opened by Samuel Silverman (different email).
   Confirm?" on Team and presses Confirm.)
5. Joseph: Team, beside Samuel, "Make principal broker", "Ask them".
   (Shown only when Samuel's license on the State record is a broker
   license and he is fully verified.)
6. Samuel: Dashboard, "Become the principal broker of Silver Line Realty
   Group?", Accept. Joseph is now an agent of the brokerage, and Team shows
   Samuel as "Principal broker".
7. Joseph: Listings, 578 6th Avenue, Edit. Under "Listing agents" choose
   Samuel, "Ask them".
8. Samuel: Dashboard, "Be named as a listing agent on 578 6th Avenue...?",
   Accept. The listing page now shows both under "Listed by".

Smoke checklist (after the code is merged and 70 is applied; steps 3 to 8
need two signed-in accounts, so they need Joseph and a second person):
1. Team shows "Invite an agent": yes/no.
2. Inviting an address not on Cuna shows a link and "Cuna does not email
   them": yes/no.
3. Opening the link signed out shows the brokerage's name above the form,
   and the address bar no longer shows "#invite": yes/no.
4. The invited account, once verified, sees 1 invitation on its Dashboard:
   count.
5. After Accept, Team lists that person as Agent: yes/no.
6. After "Make principal broker" and the other side's Accept, count of
   people marked "Principal broker" on Team: 1.
7. After a listing agent accepts, count of people under "Listed by" on
   that listing page: 2.
8. A tour request on that listing lands in the poster's Inbox only: yes/no.

## The prompt (copied word for word)

```
This is the full launch round for Cuna. Do the whole thing, in order, with as little stopping as possible. Read CLAUDE.md, ~/Desktop/CUNA/cuna-security/HANDOFF.md, docs/growth-build-progress.md, docs/chat-build-progress.md and docs/messaging-web-listings.md first.

==================== HOW TO WORK ====================

PERMISSIONS (these expand the earlier rules for this round)
- You may merge to main and turn features on for Production yourself, once your own checks pass. Don't wait for my word.
- Features that email or text people may go live; their normal emails and texts may go out. For testing, use only my test accounts.
- You may apply ADDITIVE SQL yourself after a fresh backup and a role-simulation test ending in ROLLBACK that passes every check. State the limits of that method in your report.
- Two non-additive database changes are approved by this message: (1) changing the function that creates a profile so it no longer requires a phone number; (2) a user-initiated "delete my account" function. Back up first and test with rollback. No existing data is deleted or rewritten by you.
- You may save the two new email templates in Supabase (back up the current ones first).
- You may add the DNS records for leads.hellocuna.com and its subnames in GoDaddy, and set up the domain, receiving and webhook in Resend. Add only new records on those names. Never edit or delete an existing record, and never touch the Microsoft 365 mail records.
- Still never: delete, drop, truncate or rewrite existing data; change who is admin; commit a secret; type a secret or an authenticator code; work around a security check.

STOPPING AS LITTLE AS POSSIBLE
- Don't ask me questions. Where the prompt doesn't say, choose the simplest option that fits the design rules below, and note the choice.
- Things only I can do (authenticator codes, pasting secrets, creating the Twilio and Apple accounts, billing, signing in somewhere) go into ONE list called "Joseph's sitting" at the top of the progress file, in the order to do them, each with click-by-click steps. Skip the blocked item and keep building everything else.
- To avoid Vercel's authenticator prompt: add new Production flags BEFORE merging the PR that uses them, so the automatic deploy from the merge picks them up. Only use manual Redeploy when there is no other way, and batch those so I enter a code as few times as possible.
- Test on hellocuna.com, not previews. After each phase: verify the production commit, run every check you can yourself (use the test sessions signed in to my Chrome where they exist), then write ONE smoke checklist of at most 8 steps for the parts that need me.
- If production breaks: turn the feature's flag off or revert with a revert PR at once, confirm the site is healthy, record it, and continue with the next item.
- Create docs/launch-build-progress.md: this prompt in full, a checklist, "Joseph's sitting", flags and their state, database changes, and what you could not verify. Update and commit it after every finished item.
- Before every merge: build passes, all tests pass, 375px and full-width desktop, no console errors, fair-housing rules respected.

==================== PHASE 1: FINISH WHAT'S BUILT ====================

1.1 Save the new confirmation and password-reset email templates in Supabase. Sign up once with a test address to confirm the new email and the confirm page work end to end.
1.2 Sign-up asks only for name, email and password. Remove the phone field from every sign-up and complete-profile form. A phone can be added later in Profile. Existing phone numbers stay as they are.
1.3 Replies by email: add the DNS records, set up Resend receiving and the webhook to https://hellocuna.com/api/inbound-email. The webhook signing secret is mine to paste (RESEND_WEBHOOK_SECRET); put it in "Joseph's sitting" and turn reply-by-email on as soon as it's there.
1.4 Turn on LISTING_FRESHNESS_ENABLED for Production.
1.5 Phone verification (PR 62): bring it up to date with main, remove anything that conflicts with 1.2, and merge it with its flags off. The Twilio account, billing, spending cap, fraud protection and keys are mine: put the steps in "Joseph's sitting". When the keys are in Vercel, turn the phone flags on.
1.6 Merge PR 59.
1.7 Test messaging signed in for the first time: three messages in a row arrive as one email; the poster's reply reaches the renter in the app and by email; the "Email me new messages" switch; block and report; the Verified badge. Fix what you find.
1.8 Tell me, with numbers, whether our email volume needs Resend's paid plan (the free plan caps at 100 emails a day), and put the upgrade steps in "Joseph's sitting" if so. Also note that Supabase's legacy API keys retire in early 2027 and what moving to the new keys involves; don't do it now.

==================== PHASE 2: DESIGN PASS, EVERY SCREEN ====================

GOAL: polished, fun, and impossible to get lost in. A first-time visitor understands what Cuna does and how to do it without reading instructions. Use the patterns people already know from iPhone apps and major tech products. Don't invent new ones. Use Cuna's own colors and fonts (terracotta #C4714A, sand #F5F0E8, Cormorant Garamond for large headings only, DM Sans for everything else). Don't copy any other product's visual design.

2.1 ONE DESIGN SYSTEM. Shared tokens for color, type sizes, spacing, radius and shadow, and shared components used everywhere: button, input, toggle, segmented control, card, sheet, menu, tab bar, toast, empty state, skeleton, badge. Replace one-off styles across the site.

2.2 BUTTONS. Softly rounded rectangles (about 12px radius), at least 44px tall. Three levels only: solid terracotta for the one main action on a screen, outlined for secondary, plain text for minor. Destructive actions in red with a confirmation. Every icon button has a text label or an accessible name. The main action sits where a thumb reaches on a phone. Loading and disabled states look clearly different.

2.3 NAVIGATION: everything reachable from anywhere, always labelled.
- Phone: a bottom tab bar with five labelled tabs: Ask Cuna, Browse, Saved, Messages, Profile. Posters get: Dashboard, Listings, Messages, Post, Profile. Back arrow top left on inner pages.
- Desktop: a left sidebar with New chat, Browse, Map, Saved, Messages, Alerts, Profile, then the chat list and folders. Posters see their items in the same sidebar. The sidebar collapses.
- "Ask Cuna" is reachable from every page (the floating button stays, never covering another button).
- A Rent / Buy segmented control wherever listings are shown. Unread counts on Messages and Alerts.
- The same header, the same menus and the same words for the same things on every page.

2.4 LISTINGS: StreetEasy's layout, done better: the most photos and the most information with the least effort.
- Feed card: one large photo carousel you can swipe without opening the listing, with a photo count; price in large type, with net effective rent when there is one; beds, baths, square feet on one line; neighborhood and nearest subway lines; chips for Verified, open house, new, price drop, days on Cuna; a heart to save; Message and Request a tour on the card.
- Desktop: list on the left and map on the right, in sync; hovering a card highlights its pin. Phone: a List / Map toggle that keeps your place.
- Filters as a sheet with a clear count of results, and the active filters shown as removable chips above the list. Sort is one tap.
- Listing page: full-screen swipeable gallery with a thumbnail strip, floor plan and video as tabs; a sticky bar with price, Message and Request a tour; then facts in a scannable grid, fees and total due at signing, amenities, description, map, subway and commute, the building, price and status history, the agent with the Verified badge. Similar homes at the bottom.
- The same card design is used in the feed, in Saved, in chat, on building pages and on agent pages.

2.5 CHAT. Combine the two lines of small print under the composer into one short line ("Cuna is an AI and can be wrong. It recommends homes from Cuna and the web.") with the full wording one tap away. Keep the usage ring. Starter prompts as large tappable cards with an icon each.

2.6 FUN, LIGHTLY. Friendly plain-English copy, small animations on save, send and confirm, a short celebratory moment on firsts (first saved home, first tour request, first listing posted). Respect the reduced-motion setting. Nothing slows the page.

2.7 EVERY SCREEN, all four roles (signed out, renter, poster, admin): consistent spacing, no dead ends, empty states that offer a next step, friendly error messages that say what to do, forms with clear labels and inline validation, readable contrast, keyboard focus, phone and desktop. Go through them one by one and list each in the progress file as you finish it.

==================== PHASE 3: TEACHING PEOPLE WHAT CUNA DOES ====================

The message everywhere: Cuna finds your apartment or home and makes touring easy. Tell it what you want, it searches Cuna and the web, you message agents and schedule tours in a tap, and it alerts you when a match appears.
WORDING: describe Cuna as "your AI home-finder". Never call Cuna a broker or an agent. [Joseph may change this line.]

3.1 Welcome tour on first visit, skippable, four short screens for renters and buyers: tell Cuna what you want; Cuna searches its listings and the web; message agents and book tours; get alerts for new matches. A separate four-screen tour for posters: post free; fill a listing from your notes; leads land in your inbox and email; reply from email or the app. Each ends on a button that starts the real action.
3.2 A "What can Cuna do?" page, linked from the sidebar, Profile and the landing page: each capability with a one-line explanation and a "Try it" button that opens it.
3.3 Example prompts in the chat's empty state, grouped: Find a home, Explore neighborhoods, Tours and messages, For posters.
3.4 One-time tips on each screen ("Swipe the photo to see more", "Tap the heart to save and get alerts", "Draw on the map to search an area"), dismissible, remembered per user, with a "Show tips again" switch in Profile.
3.5 The landing page uses the same message and shows a short looped demo of the chat finding a home.

==================== PHASE 4: MESSAGING AGENTS OF HOMES FOUND ON THE WEB ====================
Behind OUTSIDE_MESSAGING_ENABLED, ON in Production when it passes its checks. Follow docs/messaging-web-listings.md, with these decisions.

4.1 A "Message agent" button on web link cards, for signed-in users with a confirmed email.
4.2 Finding the contact: take the agent's name and brokerage from the search result. Look for that agent's own page on the brokerage's website, or another professional page that names them, using web search, and use an email address published there. The email must appear on a page that names that agent. Never fetch or scrape listing portals such as StreetEasy or Zillow for contact details, and never guess an address from a pattern.
4.3 Before sending, show the renter a confirmation card: the agent's name and brokerage, the page the contact came from (linked), the listing, and the exact message. Nothing sends until they tap Send.
4.4 If no email is found: say so, show the "View on [site]" button, and offer an alert for when a similar home is posted on Cuna.
4.5 The email: from "[Renter name] via Cuna" on the leads subdomain; subject "New lead from Cuna: [beds] at [address or area]"; the message; a link to the original listing; one line explaining why they're receiving it ("A renter on Cuna asked about your listing"); "Reply to this email to answer"; a one-click "Don't email me again" link; the footer with Cuna LLC, 433 Broadway, New York, NY 10013; and one line inviting them to post free on Cuna. Replies flow into the renter's conversation through the relay, with the same batching, threading and privacy as existing messaging.
4.6 Limits and protection:
- One first-contact email per renter per agent per listing. At most 5 outside-agent emails per renter per day.
- A site-wide daily cap (env var, default 50) so volume grows gradually.
- A permanent do-not-contact list, honored instantly. Bounced addresses are never emailed again.
- An address counts as confirmed once the agent replies; reuse confirmed addresses.
- Auto-pause: if bounces pass 5% or spam complaints pass 0.3% over the last 100 sends, turn the feature off by itself and flag it in /admin.
- Store only business contact details (name, brokerage, email, source page, status). Don't store other sites' listing text or photos.
4.7 Admin panel: sends, replies, bounces, complaints, opt-outs, the pause state.
4.8 Update Privacy and Terms for this feature and merge them with it.

==================== PHASE 5: CUNA ON PHONES ====================

5.1 Installable now: web app manifest, icons in all sizes, splash screens, full-screen display, theme color, an "Install Cuna" prompt on Android and desktop, and a short "Add to Home Screen" guide on iPhone. A service worker that keeps the app shell fast but never caches API responses, signed-in data or stale listings, plus a friendly offline page.
5.2 In-app account deletion: Profile → "Delete my account", with a clear confirmation, removing the user's account and personal data (chats, messages they sent stay visible to the other person as "Deleted user"). Update the policy text, which currently says deletion is by email.
5.3 App Store preparation, built but not submitted: a wrapper project for iOS in the repo that loads Cuna and supports sign-in, links, photo upload and the safe-area layout; and docs/app-store.md with everything I must do: Apple Developer account ($99 a year), what Apple requires of apps like ours (in-app account deletion, block and report for user content, Sign in with Apple if Google sign-in is ever turned on, privacy details, AI disclosure), screenshots to take, the listing text, and review notes. Put my steps in "Joseph's sitting".

==================== WHEN YOU STOP, FOR ANY REASON ====================

Update docs/launch-build-progress.md, commit and push, and give me one short report:
1. What is live, by phase.
2. "Joseph's sitting": everything I need to do, in order, with steps.
3. The smoke checklists, one per phase, at most 8 steps each.
4. What you chose where the prompt didn't say.
5. What you could not verify, and the exact next item.
```
