## 1. Decisions and purchases only the owner can make

**How to read this plan.** It merges seven read-only audits (hosting, database, front-end speed, server functions, owner visibility, getting users, front page) with a second checker's verdicts. Nothing was edited, built or run. Every platform limit comes from the vendor pages the audits fetched on 2026-12-17. None is from memory. The front page audit had no checker verdicts, so its findings are marked UNVERIFIED BY THE CHECKER. I re-read the main ones on main (4dc8027) and say where.

**The honest starting point.** Cuna has about 5 accounts and 1 listing, and that listing is off market. The live Astoria page says "On Cuna now (0)". Nothing below is failing today. The biggest obstacle to getting users is that there are almost no homes to show, and only the owner's outreach to agents fixes that.

**Total new monthly cost if all three upgrades are bought: about $65** (Vercel $20, Supabase $25, Resend $20), plus usage.

Most urgent first:

1. **Vercel Pro. $20 a month per developer seat.** Checked on vercel.com/legal/terms and vercel.com/docs/plans/hobby.
   - Why: Vercel's terms limit the free Hobby plan to "personal or non-commercial use", and Vercel may remove a Hobby site without notice. Please read section 4 of the terms yourself, because the checker read it through a summarising tool. The checker also says section 3 allows Hobby content to be used for model training.
   - Unlocks: commercial use is allowed. More than 12 server routes (main has exactly 12, the Hobby maximum). Function logs kept 1 day (1 hour today). Overage is billed, where Hobby pauses the whole site, usually for 30 days. The scheduled job can run more than once a day. Named events in visitor analytics.
   - When: before any marketing push and before the App Store. No code change.

2. **Front page choices. No cost. These unblock package 1.**
   - Headline. Recommended: "Find your home in New York City" (already in the code as the chat-off headline). Alternatives: "New York apartments, with every fee on the page." or "Rentals and homes for sale in New York City."
   - Yes or no: drop "AI home-finder" as the public line. Recommended yes. The CLAUDE.md copy rule changes in the same step, or the next change puts the phrase back.
   - Yes or no: people can browse homes without an account. Recommended yes. Saving, messaging and tour requests still need an account.
   - Yes or no: a signed-in renter opens on Browse, with Ask Cuna as the last tab. Recommended yes.
   - Your own or licensed photos for the hero and the link preview picture. If none, a plain branded card made from the logo. Never stock or generated photos.

3. **The supply plan. Your time, no money. This is the real blocker.**
   - Pick 2 or 3 launch neighborhoods from the high-end list (for example Tribeca, West Village, Brooklyn Heights).
   - Personally sign up 10 to 20 agents and small landlords and approve each within the hour.
   - Hold paid marketing and press until each launch neighborhood shows a full screen of homes. A reasonable target is 50 to 100 live rentals with photos.

4. **Supabase Pro. $25 a month.** Checked on supabase.com/pricing.
   - Unlocks: automatic daily backups kept 7 days (Free has none, and today's only copies are hand-made exports on one Mac). The database never pauses. 250 GB of photo downloads a month (5 GB plus 5 GB cached today). 100 GB of photo storage (1 GB today). 8 GB database (500 MB today).
   - Limits to know: Pro's processor is still shared. Stored photos are probably not in the database backups (not confirmed on a vendor page), so photos need their own copy.
   - When: before the first real agents post. Their data is what has no backup.
   - Also decide where a second, encrypted copy of the backups lives. Never the git repo.

5. **Resend: check the plan, then Pro at $20 a month if it is Free.** Checked on resend.com/pricing.
   - Free stops at 100 emails a day for everything: tour requests (2 emails each), messages, alerts, sign-up confirmations. Over the limit, emails are refused and not retried.
   - The notes say the 3-domain limit was reached and replies by email were switched on later, so the account may already be paid. Look before paying twice.
   - When: before agents are invited in number.

6. **Switch on Vercel Web Analytics and approve one Privacy sentence. Free** up to 50,000 page views a month (vercel.com/docs/analytics/limits-and-pricing). Today nothing counts visitors at all. The free tier shows page views and referrers, not campaign tags or named events.

7. **Ask Cuna budget. Your call; up to about $600 a month at the current $20 a day cap.**
   - In the Anthropic Console: check the tier, set a monthly limit and a spend alert. The audit says the entry tier stops at $500 a month, which the $20 daily cap can pass.
   - Decide: no web search for signed-out visitors (recommended, it is the costliest step), and whether the daily cap stays at $20.
   - One click: a single Vercel firewall speed-limit rule on the /api/ path. Hobby allows exactly one.

8. **Flags to check in Vercel (5 minutes each, no money).** None of these could be seen from the code.
   - LISTING_FRESHNESS_ENABLED: the live site behaves as if it is ON in Production; CLAUDE.md says off. Say which you intend.
   - INQUIRY_TEST_RECIPIENT: if it is still set in Production, tour-request emails go to you, not to the agent.
   - SAVED_SEARCH_EMAILS_ENABLED, and the work-email shortcut for agents.
   - Add LINK_SIGNING_SECRET and VERIFY_HASH_SECRET now, while few signed links are in people's inboxes.
   - Is "Fluid compute" on for the project? The longer run time in package 8 depends on it.

9. **Supabase sign-in settings (15 minutes).** Read the hourly email limit under Authentication, Rate Limits (the vendor page says 30 an hour by default with custom mail) and raise it once Resend is paid. Decide "Confirm email" on or off; it was last recorded as off, while messaging needs a confirmed address.

10. **A free uptime monitor account (15 minutes).** It texts you when the site or database is down. No vendor's free limits were verified.

11. **Run clicks on small SQL scripts, as each package hands them over:** indexes, the Today numbers, the Ask Cuna visitor pool.

12. **Google Search Console:** verify hellocuna.com and submit the sitemap, if not done.

13. **Smaller checks:** the four Twilio safety settings; that the Mapbox token is limited to hellocuna.com; an approval time you will keep for new agents ("usually within 1 business day" is the promise today).

## 2. Build next, in order

Each package is one pull request on its own branch, tested on its preview, with one smoke checklist of at most 8 steps after deploy.

**A file warning first.** The look pass (feature/look-pass) is editing src/components/listing/*, Feed.jsx, ListingDetail.jsx, SwipeHistory.jsx, listings.css, browse.css and listing.css. Any package below that touches those files waits until it merges.

**What can run at the same time (lanes).** Packages in different lanes do not share files. Inside a lane, go in the order shown.

| Lane | Packages, in order | Shared files that force the order |
|---|---|---|
| A. Public pages | 1, then 6, then 3, then 11 | src/main.jsx, index.html, Landing, Feed |
| B. Server functions | 8, then 9, then 10, then 14 | api/alerts-digest.js, api/_chat-tools.js |
| C. Posting | 2, then 7 | src/pages/PostListing.jsx |
| D. Search pages | 4, then 5 | scripts/prerender-neighborhoods.mjs |
| E. Database and admin | 12, then 13 | SQL scripts, src/pages/Admin.jsx |
| F. Documents | 15, any time | none |

Three files cross lanes with small edits: vercel.json (8, 4, 11, merge in that order), src/main.jsx (1, 3, 11, 14) and Privacy.jsx (5, 6). Whoever merges second rebases.

### Front page

**1. Listings-first front page, plain search bar, and the wording sweep.** UNVERIFIED BY THE CHECKER. I confirmed on main: the title and headline wording, the chat-off wording already in the code, that /feed needs a renter sign-in, the address parameters /feed reads, and that the featured row disappears when empty.
- Goal: a visitor lands and sees a home search with homes, not a chat box and not "AI".
- What changes:
  - Light hero with the chosen headline, then a search bar: Rent or Buy, Neighborhood, Max price, Bedrooms, Search.
  - The bar uses only paths that exist: /feed; /feed?hood=<id>&type=rent|sale; or stashSearch() then /feed?apply=1 for price or bedrooms. Until package 3, a signed-out neighborhood-only search goes to the public /neighborhoods/<slug> page.
  - "On Cuna now" moves directly under the bar. With no homes it shows one honest line ("Cuna is new. The first homes are being posted now.") and two buttons: get an alert, post a home free. Never a stand-in card.
  - Then neighborhoods, the rules strip (first line no longer about chat results), Ask Cuna as a quiet helper section, and the agents row with the button "Post a listing free".
  - The pre-built static page is rewritten to match, or visitors see the old page flash first.
  - "AI home-finder" is replaced in the tab title, manifest, install prompt, welcome tour, capabilities page, /for-brokers and the App Store draft. Honest "Cuna is an AI and can be wrong" lines stay.
  - A default link preview picture (og:image, the picture shown when a link is shared) once a picture exists.
  - If approved: a signed-in renter's home becomes /feed and Browse is the first tab.
- Files: src/pages/Landing.jsx, src/components/landing/*, src/lib/landingContent.js, src/styles/landing.css, scripts/prerender-static.mjs, index.html, public/manifest.webmanifest, src/components/InstallPrompt.jsx, src/lib/tourContent.js, src/lib/capabilities.js, src/pages/Terms.jsx (one sentence, in step with docs/outside-messaging-policy.md), src/lib/nav.js, src/main.jsx (one line), docs/app-store.md, CLAUDE.md copy rule. Tests rewritten in the same change, not loosened: tests/landing.test.mjs, growth-landing, onboarding, pwa-install, pwa-manifest, what-cuna-does, design-nav.
- Done when: the live title, description, h1 and manifest contain no "AI"; the search bar works at 375 px and on desktop; the empty featured state draws no image and no card; the static HTML matches the app; `npm run test:landing`, `test:design`, `test:onboarding`, `test:pwa` and `test:capabilities` pass.
- Effort: 3 to 4 days.

### Getting users

**2. Agent path: no dead wait before a first listing.** (Supply comes first.)
- Goal: an agent who signs up can fill in a whole listing while waiting for approval, and you hear the moment someone is waiting.
- What changes: an unapproved poster can save a full listing as a draft that goes live after approval (the database trigger still blocks publishing). You get an email the instant someone enters review. A "For agents" link in the phone header. Lead /for-brokers with what the agent gets.
- Check first in the SQL: may an unapproved poster insert an off-market row. If not, one small script for your Run click.
- Files: src/pages/PostListing.jsx, src/pages/PosterDashboard.jsx, src/lib/verifyCopy.js, api/verify.js, the public header in src/components/shell/.
- Done when: a new test agent can save a draft before approval and publish it in one tap after; the owner email arrives on a preview.
- Effort: 1 to 2 days.
- Optional part 2b, when the first agent asks for bulk upload: copy the linked photos into Cuna's own storage at import (1 to 2 days).

**3. Browse without an account, and searches that live in the address.** Waits for the look pass.
- Goal: Search leads to homes, not to a sign-in page. A search can be linked, shared and used in ads.
- What changes: /feed is readable signed out. Save, Hide, Message and Request a tour ask for an account and return to the same page. Feed reads type, hood, price_max and beds_min from the address. The frozen hiddenIds rule stays (empty and frozen for a visitor).
- Check first: every function the feed and map call is granted to signed-out visitors. search_listings is (I confirmed it in 45-wave3-sales.sql). The map pins, count, subway and verified calls were not checked and may need a grant.
- Files: src/main.jsx (the /feed route), src/pages/Feed.jsx, src/lib/search.js, src/pages/Neighborhood.jsx, the front page search bar.
- Done when: a signed-out visitor on a preview can search, page and open a home; the heart prompts sign-up and returns; `npm run test:listings` passes.
- Effort: 3 to 4 days.

**4. Link previews, listing page titles, a live sitemap, and a safe build.**
- Goal: a shared listing shows its photo and price in iMessage and WhatsApp; Google can find listings; a database hiccup at deploy cannot wipe the sitemap.
- What changes:
  - A server answer for /listing/:id that puts the title, price and first photo into the page head, with a short cache so preview bots do not hit the database each time. A listing that is gone answers a real 404.
  - A sitemap generated from the database, cached for an hour.
  - A committed public/robots.txt. The Production build fails loudly when fewer neighborhood pages are written than expected, which leaves the previous deploy serving.
  - A page title on every public page.
- On Pro this is its own route; then change the two tests that pin 12 routes, keeping the check that secrets never carry a VITE_ name. On Hobby it must be folded into an existing route.
- Files: vercel.json, one api/ route plus a new underscore helper, scripts/prerender-neighborhoods.mjs, public/robots.txt, src/pages/AgentPage.jsx, Building, Market, Help; ListingDetail.jsx title only (after the look pass).
- Done when: curl of a listing address shows og:title and og:image; a made-up listing id answers 404; /sitemap.xml lists live listings.
- Effort: 2 to 3 days. Its value grows with the number of homes, so ship it alongside the agent push.

**5. "Email me when a home like this is posted", and neighborhood pages that lead with homes.**
- Goal: a visitor who finds nothing leaves an address, so Cuna can bring them back when supply arrives.
- What changes: one field on empty neighborhood pages and empty results. It creates the account by a confirmation link with no password and saves the search in the same step. Neighborhood pages show all their homes to visitors, use the names people search for the best-known areas, and stop listing schools twice.
- Files: src/pages/Neighborhood.jsx, scripts/prerender-neighborhoods.mjs, src/lib/savedSearches.js, the sign-in pages, src/pages/Privacy.jsx (one sentence).
- Done when: a visitor on a preview can leave an address, confirm, and see the saved search in the account.
- Effort: 2 to 3 days.

**6. Count visitors.** Tiny. Merge right after package 1.
- Files: index.html or src/main.jsx (the analytics script), src/pages/Privacy.jsx, the privacy answers in docs/app-store.md, and a check that public/sw.js leaves /_vercel/insights alone.
- Done when: page views show in the Vercel dashboard the next day.
- Effort: 1 to 2 hours plus your Enable click.

### Protecting the site under traffic

**7. Smaller photos for cards.** The first thing to hit a free-tier ceiling.
- Goal: a card loads a photo about 5 times lighter, and photos stay cached for a year.
- What changes: at upload, also store one card-size copy (about 800 px). Cards and thumbnails use it; the listing gallery keeps the large file. If the small copy is missing (old listings, bulk-upload links), fall back to the original. Cache set to one year; paths never change.
- Files: src/lib/photoResize.js, src/pages/PostListing.jsx, src/pages/EditListing.jsx, then src/components/listing/PhotoCarousel.jsx and Gallery.jsx (after the look pass), src/pages/Inbox.jsx.
- Done when: a new upload creates two files; a feed card requests the small one; an old listing still shows its photo.
- Effort: 1 to 2 days. Backfilling existing photos is your call.

**8. The daily job and email sending cannot fail quietly.**
- Goal: no listing goes off market without its poster being asked; alert emails are not starved; a slow provider cannot hang a request.
- What changes: the alert digest runs first; the "still available?" email is sent before its clock starts; a time limit on every call to Resend and NYC Open Data; a do-not-send-twice tag on digest and freshness emails; a longer run time for the job (after the Fluid compute check); "daily quota reached" is told apart from other failures; one cheap database read at the top of the job so the database is touched daily whatever the flags say.
- Files: api/alerts-digest.js, api/_freshness.js, api/send-inquiry.js, api/_messaging-store.js, api/market.js, api/recorded-sales.js, a new shared fetch helper, vercel.json (run times), tests.
- Done when: `npm run test:growth` and the inquiry tests pass, with new tests for the order and the time limits.
- Effort: about a day.

**9. Close the open doors a script could abuse.**
- What changes: /api/recorded-sales looks up only lots that belong to a Cuna listing and stores no empty results; /api/market rejects unknown parameters; a reply to a made-up relay address gets no "that did not work" note; repeated "notify" calls do nothing when the waiting email already covers the newest message; a cached AI answer no longer writes a database row per request.
- Files: api/recorded-sales.js, api/market.js, api/inbound-email.js, api/_messaging-store.js, api/_ai.js, api/_ai-store.js, tests.
- Done when: each has a test; `npm run test:ai` and `test:growth` pass.
- Effort: about a day.

**10. Ask Cuna: visitors cannot pause it for members, and it sees every listing.**
- What changes: no web search for signed-out visitors; each model call gets a deadline so its cost is always recorded; a spend-limit error is told apart from a rate limit. Then one SQL script for your Run click: a separate visitor share of the daily cap. Then the chat and the recommendations feature search through search_listings, not the newest 300 rows. That last part must handle four differences (in-contract homes, rent and sale together, missing square footage, the cats rule) or answers change.
- Files: api/_chat.js, api/chat.js, api/_chat-tools.js, api/_ai.js, api/_ai-recommend.js, api/_ai-config.js, tests; one new SQL file.
- Done when: `npm run test:ai` passes, including a test with more than 300 fake listings.
- Effort: 1.5 to 2 days.

**11. Faster first load.**
- What changes, in this order: missing /assets files answer a real 404; hashed files are cached for a year; admin, posting, legal, chat and inbox code load only when opened (the front page, feed and listing stay in the first download); when an open tab needs a file from an older deploy it shows the existing "New version available. Refresh" card, because Cuna never reloads by itself; the map loads only when scrolled near; fonts are served from Cuna.
- Files: vercel.json, src/main.jsx, vite.config.js, src/lib/pwa.js, src/components/InstallPrompt.jsx, src/components/MapView.jsx, index.html, src/styles/tokens.css.
- Done when: curl shows the immutable header on a real asset and 404 on a made-up one; the first script is well under half today's 419 KB compressed; `npm run test:pwa` passes; every route clicks through signed in as renter, poster and admin (needs your sign-in on the preview).
- Effort: 2 to 3 days.

**12. Database housekeeping.**
- 12a: a read-only query listing the indexes (database lookup shortcuts) on the original tables, saved in cuna-security. Then one script adding the missing ones, plus the one-line index for the reused-photo check. Effort: 1 to 2 hours plus a rollback-tab test and your Run click.
- 12b: stop five reads silently cutting off at 1,000 rows (quiz results, market medians, saved homes, swipes, an agent's dashboard). Effort: 1.5 days. Touches src/lib/swipes.js and SwipeHistory.jsx, so after the look pass.
- Done when: the index list is on file; each of the five reads pages or filters in the database.

### Visibility for the owner

**13. One morning page: a "Today" tab in /admin.**
- What changes: one admin-only database function returning counts for today, 7 days and 30 days: sign-ups by role, listings live and new, tour requests, questions, conversations, saved searches, the four review queues, AI and phone cost. Counts only, never message text. A "Needs your click" list linking to the existing tabs.
- Files: one new SQL file, src/components/AdminOverview.jsx, src/pages/Admin.jsx, src/styles/pages/admin.css.
- Done when: role simulation in a rollback tab shows an admin gets numbers and nobody else does; /admin opens on Today.
- Effort: about a day plus your Run click.

**14. Hear about failures: error counts, a daily email, a real health check.**
- What changes: a small count-only table for errors (kind, page, day, count; never content or addresses; a hard daily ceiling so it cannot be filled). An error screen in the app in place of a blank page. The daily job records that it ran and sends you one plain email with yesterday's numbers and anything that needs a click. /api/ai?feature=health checks the database and answers 503 when it is down, cached for a minute, so the outside monitor has something true to watch.
- Files: one SQL file, src/main.jsx, a new server helper, api/alerts-digest.js, api/ai.js, a pure email renderer with a test.
- Done when: a forced error on a preview shows up as a count on Today; the daily email arrives; the health address answers 503 with the database unreachable.
- Effort: 2 days. The outside monitor is still what catches a paused database, because this table lives in that database.

**15. docs/OPERATIONS.md and a "Switches" card.**
- One page in plain English: the morning routine, then "if X, click Y" for site down, database paused, emails stopped, Ask Cuna paused, daily job missed, a bad deploy; where each dashboard is; which flag switches what off. A card on Today showing each feature on or off (names and true or false only, never values).
- Effort: half a day for the page, a few hours for the card.

## 3. Before the App Store

The iPhone app is a thin wrapper around hellocuna.com, so everything above ships to it automatically. This list comes from docs/app-store.md on main (sections 1, 3 and 4) plus the audits. I did not check Apple's own pages, so treat the rule numbers as that document's reading.

**Paid plans first.** Vercel Pro before submitting (the checker's advice, because an app backed by a site that can be removed without notice is a risk). Supabase Pro and paid Resend too, so a reviewer never meets a paused database or a refused email.

**Real homes.** docs/app-store.md lists "few real listings" as a rejection risk (its gap 7, rule 2.1). An empty feed on review day invites a rejection. This is the same cold-start problem as section 1, item 3.

**Apple's biggest risk, in that document's own words: rule 4.2, "a repackaged website".** Push notifications are named there as the strongest answer and are not built. They need a server route, which is one more reason for Vercel Pro. Plan: submit with the native features already written; build push if Apple rejects, or earlier if there is time.

**Gaps that document says must be closed before submitting:**
1. In-app account deletion must be live. Script 58 is written and not applied (your Run click), then VITE_ACCOUNT_DELETE_ENABLED on and a redeploy. The Privacy page then points to Profile, not email.
2. A one-time notice and permission before text is sent to the AI provider. Not built. Its draft wording says "Cuna is your AI home-finder"; reword it in step with package 1.
3. A always-visible line that Cuna is an AI and can be wrong. This honest line stays through the wording sweep.
4. A "Report this answer" link in the chat.
5. An admin action to close a reported conversation and suspend the account, without showing message text.
6. One sentence in the Terms that abusive content is not tolerated, and that reports are looked at within 24 hours. That is a promise you must be able to keep; the Today tab (package 13) is what makes it practical.
7. Google and Apple sign-in buttons stay hidden inside the app.
8. /privacy is reachable from Profile and the sign-up pages on a phone.

**Things only you can do (docs/app-store.md, section 2):** join the Apple Developer Program (the fee is on Apple's page; not checked here), get a D-U-N-S number if enrolling as the LLC, install Xcode (the project has never been compiled), send the Team ID so the universal links file stops using its placeholder, create the demo accounts, fill in App Store Connect, test with TestFlight.

**Text and privacy answers to redo after the packages above:**
- The App Store subtitle and description lose "AI home-finder" (package 1). A suggested subtitle from the audit: "NYC rentals, every fee shown".
- The privacy "nutrition label" answers must be redone once visitor counting is on (package 6). Today the document says there are no analytics.
- Screenshots are taken after the new front page and the look pass ship, with real listings in them.

**Order.** Packages 1 to 7 and the three paid plans, then gaps 1 to 8, then screenshots and submission.

## 4. Later, for monetising

Short on purpose. Pricing is your decision and is not designed here.

- **Vercel Pro comes first.** Charging anyone on the Hobby plan is plainly outside its terms.
- **A payment route.** Payments need a server address the payment company can call. On Pro it gets its own route. Do not fold it into /api/messages or /api/chat. The two tests that pin the route count at 12 are changed, not deleted, because the same test guards that no secret carries a VITE_ name.
- **Who pays.** The FARE Act rule in CLAUDE.md stands: no tenant-paid broker fee exists or should be added. Whatever is charged, it is not that.
- **Proof for agents before any price.** The Today numbers (package 13) and the demand counts on /for-brokers are the evidence an agent will ask for: how many renters, how many tour requests. Collect them from the first week.
- **Named analytics events** (started sign-up, opened a listing, posted a listing) become possible on Pro and show where people drop off.
- **Terms and Privacy** need a payments section, and the App Store privacy answers change again.
- **Revenue tiles** on the Today tab, counts and totals only.
- **Spend that should wait for revenue:** a bigger Supabase processor (buy only when measured load asks for it) and point-in-time database recovery.
- **Your accountant, not the engineer:** invoices, sales tax, and how the LLC records the income.

## 5. Not worth doing now

Each with the one-line reason. Several are audit findings the checker marked as overstated; they are corrected here, not dropped silently.

| Item | Why not now |
|---|---|
| Rewriting search_listings so sorting happens inside the database | Checker: not "high". Cost grows with listings, not visitors. Schedule it before about 1,000 to 2,000 active listings, with a measured before and after. |
| Rewriting the saved-search matching that runs when a listing is published | Checker: fails only near 100,000 saved searches. Put a saved-search count on the Today tab and revisit at 10,000. |
| Narrowing the suspicious-listing check | Checker: overstated. Only its one-line index is worth doing, and that is in package 12a. |
| Rewriting the row-security rules for speed | Fine at today's size. Do it with the search rewrite. |
| Changing how listing views are counted | Only shows when one listing gets several views a second. |
| Combining the badge counters into one call | Matters at about 1,000 signed-in tabs open at once. |
| Monthly clean-up of growing tables | Checker: 500 MB is roughly two million listing views away. |
| Supabase's paid image resizing | Billed per image. The copy made in the browser (package 7) is cheaper. |
| Two photo sizes plus a second image format | Checker: one card-size copy gets most of the gain. |
| An automated off-site database dump | No tools for it on the Mac. Pro's daily backups plus a monthly download are enough for now. |
| Splitting every page into its own download | Splitting by group (package 11) removes most of the weight with far less testing. |
| A static map picture on listing pages | Loading the map only when scrolled near is enough. |
| Writing the featured homes into the pre-built front page | Do it when listings are steady. Today there are none to write. |
| The XML feed import for brokerages | Design only. Build it when the first brokerage asks. |
| Switching on messaging to agents of homes found on the web (script 57) | Checker: it emails people who never signed up and needs a clean sending record. A separate decision, not a quick supply lever. |
| Share and referral extras | After link previews work (package 4) and there are homes to share. |
| Paid ads and press | They would send people to empty pages. Wait for 50 to 100 live rentals. |
| An outside error-tracking vendor | The count-only table in package 14 is enough, with no new vendor or privacy line. Its free limits were not verified. |
| Pre-building Help and Market pages for search engines | Low value until there are homes; half a day when convenient. |
| Small server tidy-ups (lighter phone library, local sign-in check) | Hours of work for savings nobody would notice yet. |
| Raising the phone verification cap | Only before a phone is made required for posters. |
| Deleting the five older AI boxes | CLAUDE.md: not until you say the chat is staying. |

**Things nobody could verify, so no plan depends on them:** real photo file sizes; the Resend plan; the Anthropic tier; live flag values in Vercel; whether Supabase Pro backups include stored photos; whether Search Console is set up; any timing figure (all are estimates from reading the code, not measurements).

**Method and its limits.** This plan is a synthesis of read-only audits. It proves what the code, the SQL files, a handful of public page fetches and vendor pages say. It does not prove what the live dashboards show or how the site behaves under real load.

| Step | Done | Anything unexpected |
|---|---|---|
| Merge the seven audits with the checker's verdicts | Done | Three database findings and several severities were lowered by the checker; reflected above |
| Mark blocker and high findings with no verdict | Done | All ten front page findings had no verdict; marked in package 1 |
| Re-read the front page facts on main (4dc8027) | Done | Confirmed: wording, the /feed sign-in wall, the feed's address parameters, the empty featured row, 12 routes, search open to visitors in the SQL |
| Read docs/app-store.md for section 3 | Done | Its AI-notice draft still says "AI home-finder" |
| Writes, edits, builds, tests, git changes, browser tabs | None made | Read-only git and file reads only; no web requests made by me |