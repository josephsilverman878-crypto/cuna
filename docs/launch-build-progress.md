# Launch round — build progress

Started 2026-12-13. This file is the record of the launch round: Joseph's
sitting (what only Joseph can do), the checklist, the flags, the database
changes, what could not be verified, and the prompt it follows, copied word
for word at the end. Earlier rounds: `docs/growth-build-progress.md`,
`docs/chat-build-progress.md`, `docs/ai-build-progress.md`,
`docs/audit-build-progress.md`; their rules still apply unless this round's
prompt expands them.

## Joseph's sitting

Everything only Joseph can do, in the order to do it. Filled in as items
come up.

Details and click-by-click steps are filled in at the end of each phase.

1. **Resend: make room for the leads.hellocuna.com domain.** Resend's free plan
   allows 3 domains and all 3 are used (hellocuna.com, one for another site,
   and joysliva.com, which shows "Not Started"). Adding a domain showed
   "Upgrade to add new domains", so replies by email (1.3) wait here. Either
   upgrade to Pro ($20 a month; Phase 4 needs it anyway, see 1.8), or delete a
   domain you don't use. Steps: resend.com → Settings → Billing → Upgrade → Pro
   → enter the card. Then tell Claude "Resend has room" and the domain, DNS
   records and webhook get set up.
2. **One test sign-up** (needs a password typed, which is yours): after 1.2 is
   live, go to hellocuna.com/register, sign up with a new test address, open
   the "Confirm your email for Cuna" email, tap the button, and check you land
   signed in.

## Where things stand

- 2026-12-13: round started. Main is 4fb5cfb. Messaging is live (flags on
  since 2026-12-08), not yet tested signed in. SQL 53, 54, 55 applied.

## Checklist

States: todo · doing · done · blocked (see Joseph's sitting).

| # | Item | State | Notes |
|---|---|---|---|
| 0 | This file, with the prompt | done | |
| 1.1 | Save the two email templates in Supabase; one test sign-up end to end | done, sign-up test is Joseph's | Both saved 2026-12-13 and read back after a hard reload (7,132 and 6,688 characters; subjects "Confirm your email for Cuna", "Reset your Cuna password"). Old ones are in `cuna-security/supabase-email-templates-2026-12-08/`. A reset email to the renter test account arrived with the new subject and design. The sign-up test needs a typed password: Joseph's sitting. |
| 1.2 | Sign-up asks only for name, email, password | doing | Database part applied (56, below). Forms in progress. |
| 1.3 | Replies by email: DNS, Resend receiving, webhook | blocked | Resend's 3-domain limit is reached: Joseph's sitting, item 1. No DNS record added. |
| 1.4 | `LISTING_FRESHNESS_ENABLED` on for Production | done | Added in Vercel (Production) before the PR 59 merge; deploy 78aaebe picked it up: `/api/listing-freshness` answers 400 (was 404). First emails go out with the daily run at 14:00 UTC, only for active listings (there are none today). |
| 1.5 | Phone verification (PR 62) merged with flags off | todo | |
| 1.6 | Merge PR 59 | done | main 78aaebe, production deployment success. |
| 1.7 | Messaging tested signed in | todo | |
| 1.8 | Email volume vs Resend's free plan; Supabase legacy keys note | todo | |
| 2.1 | One design system: tokens and shared components | todo | |
| 2.2 | Buttons | todo | |
| 2.3 | Navigation: tab bar, sidebar, Rent / Buy, unread counts | todo | |
| 2.4 | Listings: feed card, list + map, filters, listing page | todo | |
| 2.5 | Chat: one line of small print, starter cards | todo | |
| 2.6 | Fun, lightly: copy, small animations, firsts | todo | |
| 2.7 | Every screen, all four roles | todo | Screens are listed below as they are finished |
| 3.1 | Welcome tours (renter/buyer, poster) | todo | |
| 3.2 | "What can Cuna do?" page | todo | |
| 3.3 | Grouped example prompts in the chat's empty state | todo | |
| 3.4 | One-time tips, "Show tips again" | todo | |
| 3.5 | Landing page: same message, looped demo | todo | |
| 4.1 | "Message agent" on web link cards | todo | |
| 4.2 | Finding the contact | todo | |
| 4.3 | Confirmation card before sending | todo | |
| 4.4 | No email found: say so, link, alert offer | todo | |
| 4.5 | The email and replies through the relay | todo | |
| 4.6 | Limits, do-not-contact, bounces, auto-pause | todo | |
| 4.7 | Admin panel | todo | |
| 4.8 | Privacy and Terms for this feature | todo | |
| 5.1 | Installable: manifest, icons, install prompt, service worker, offline page | todo | |
| 5.2 | In-app account deletion | todo | |
| 5.3 | iOS wrapper project and `docs/app-store.md` | todo | |

## Screens finished in the design pass (2.7)

_(none yet)_

## Flags

| Flag | Production | What it does |
|---|---|---|
| `MESSAGING_ENABLED`, `VITE_MESSAGING_ENABLED` | `true` since 2026-12-08 | Messaging |
| `LISTING_FRESHNESS_ENABLED` | `true` since 2026-12-13 (live from deploy 78aaebe) | The 14-day "Is this still available?" check |
| `MESSAGING_REPLY_BY_EMAIL`, `VITE_MESSAGING_REPLY_BY_EMAIL`, `MESSAGING_INBOUND_DOMAIN`, `RESEND_WEBHOOK_SECRET` | not set | Replies by email |
| `PHONE_VERIFY_ENABLED`, `VITE_PHONE_VERIFY_ENABLED` | not set | Phone verification (needs the Twilio keys) |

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

## Choices made where the prompt did not say

- 1.2: besides the trigger function, the `phone` column on `profiles` had to
  stop being required (it was NOT NULL). No row was changed.
- 1.1: tested the reset email on the renter test account; did not open its
  link (that would need a new password typed).

## Could not verify

_(none yet)_

## Session notes

- 2026-12-13: round started.
- 2026-12-13: SQL editor tabs opened by Claude today, all new: backup dump,
  56 preflight (read-only), 56 test, 56 apply, 56 verify. Vercel: one new
  Production variable. Supabase: two email templates saved. Resend: opened
  Domains, clicked Add domain, closed the upgrade box; nothing changed.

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
