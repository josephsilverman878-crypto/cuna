# Growth round — build progress

Started 2026-12-07. This file is the record of the growth round (landing
page, messaging, verification, policy): the prompt it follows (copied word
for word), the checklist, the pull requests, the flags, and what needs
Joseph. Earlier builds: `docs/audit-build-progress.md`,
`docs/ai-build-progress.md`, `docs/chat-build-progress.md`; their rules
still apply.

## Where things stand (2026-12-07)

- All four sections are built and each has an open pull request. **Nothing is merged.** Merging is Joseph's word only ("merge" and the PR number).
- **The database script for this round (`53-growth.sql`) IS APPLIED (2026-12-07). Do not re-run it.** The first rollback test reported 4 failed checks out of 70, all faults in the test; the corrected test (`53-growth-test-v2.sql`) passed 73 of 73 and rolled back; 53 was then applied and the read-only verify script matched. The six new tables are empty. With the Production flags off nothing on hellocuna.com uses them. `/for-brokers` shows the "no counts yet" line because no saved-search group has reached 3.
- No Production flag was touched. Three flags were added in Vercel for **Preview only**.
- No email was sent to anyone. No DNS or email-provider setting was changed.
- The four branches were merged together locally as a trial (the trial branch was deleted): no conflicts, the build passes, `test:ai` 82/82, `test:growth` 30/30, 11 server routes (Vercel Hobby allows 12).

## Pull requests

| Section | Branch | PR | Preview | Commit checked |
|---|---|---|---|---|
| 1 Landing page (+ waiting text) | `feature/growth-landing` | [#55](https://github.com/josephsilverman878-crypto/cuna/pull/55) **MERGED 2026-12-08** | live on hellocuna.com | main 74ad7d4, Production Ready |
| 2 Messaging (+ stage 2 design doc) | `feature/growth-messaging` | [#56](https://github.com/josephsilverman878-crypto/cuna/pull/56) | https://cuna-5ggzkwap1-joseph-m-projects.vercel.app | bf52508, Ready, built with the Preview flags |
| 3 Verification | `feature/growth-verification` | [#57](https://github.com/josephsilverman878-crypto/cuna/pull/57) | https://cuna-njlckipu2-joseph-m-projects.vercel.app | 7cc8d73, Ready, built with the Preview flags |
| 4 Policy | `docs/growth-policy` | [#58](https://github.com/josephsilverman878-crypto/cuna/pull/58) | https://cuna-htzfonze5-joseph-m-projects.vercel.app | c351b7d, Ready |

Merge order when Joseph says so (53 is already applied): #55, #57, and #56 together with #58. Each PR's description holds its own smoke checklist and its "could not verify" list.

## Needs Joseph

In the order to do it.

1. ~~Database script 53~~ **Done 2026-12-07** on Joseph's "Run the v2 test": test passed 73/73, 53 applied, verify matched. Limits of the test method: it proves what each role can do under RLS and grants, not what the live app does through PostgREST. The smoke checklists on the previews are what cover the live app.
2. **"Confirm email" is OFF in Supabase Authentication** (checked, not changed). Messaging asks for a verified email, and with this setting off every new account counts as verified the moment it signs up. Decide whether to turn it on. Turning it on changes sign-up for everyone (people must click a link before they can sign in), so it is your call and your click: Supabase → Authentication → Sign In / Providers → Email → Confirm email.
3. **Preview is missing four server settings that Production has**: `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_URL`, `CRON_SECRET`, `PUBLIC_BASE_URL`. Without them a preview saves the message but answers "Email is not set up here" (no lead email), and the freshness check reports "not configured". To test emails on a preview, add the first three to Preview yourself (they are secrets, so the assistant does not type them): Vercel → cuna → Settings → Environment Variables → Add Environment Variable → paste the name and value → Environments: tick Preview only → Save. If you would rather not put the service-role key on previews, skip this and test emails after merge with the flags still off for everyone but you.
4. **Replies by email: DNS and Resend, waiting for your "go".** Nothing has been changed. The records and steps are in PR #56's description under "DNS and Resend steps". In short: add the domain `leads.hellocuna.com` in Resend, copy the four records Resend shows into GoDaddy (all on the `leads` subdomain; the Microsoft 365 mail records on the main domain are not touched), switch on Receiving, add a webhook to `https://hellocuna.com/api/inbound-email`, and put its signing secret in Vercel as `RESEND_WEBHOOK_SECRET` (your paste; it is a secret). Then `MESSAGING_INBOUND_DOMAIN=leads.hellocuna.com`, `MESSAGING_REPLY_BY_EMAIL=true`, `VITE_MESSAGING_REPLY_BY_EMAIL=true`, Preview first.
5. **Signed-in smoke checks.** Each PR has one checklist of at most 8 steps; the steps that need your sign-in are marked. The messaging ones only work after step 1.
6. **A lawyer's read** of the policy text (PR #58) and of `docs/messaging-web-listings.md` (emailing agents who never signed up) before either goes live.
7. **Merge**, by saying "merge" and the PR number. #58 goes with #56.
8. **Production flags**, after merging and only on your word: `MESSAGING_ENABLED`, `VITE_MESSAGING_ENABLED`, `LISTING_FRESHNESS_ENABLED`.

## Flags

| Flag | Where it is read | Production | Preview | What it does |
|---|---|---|---|---|
| `MESSAGING_ENABLED` | server (`api/messages.js`, `api/inbound-email.js`) | not set (off) | `true`, added 2026-12-07 | Lead emails and the unsubscribe route answer; off means 404 |
| `VITE_MESSAGING_ENABLED` | browser (`src/lib/messaging.js`) | not set (off) | `true`, added 2026-12-07 | Message buttons, Inbox, Messages tab, bell row |
| `LISTING_FRESHNESS_ENABLED` | server (`api/_freshness.js`) | not set (off) | `true`, added 2026-12-07 | The 14-day "Is this still available?" check inside the daily cron |
| `MESSAGING_REPLY_BY_EMAIL`, `VITE_MESSAGING_REPLY_BY_EMAIL` | server and browser | not set | not set | After the DNS "go": replies go to a per-conversation address. Off: reply-to is the renter's own address and the email says so |
| `MESSAGING_INBOUND_DOMAIN` | server | not set | not set | `leads.hellocuna.com`, after the DNS "go" |
| `RESEND_WEBHOOK_SECRET` | server | not set | not set | Secret; Joseph adds it |
| `LINK_SIGNING_SECRET` | server | not set | not set | Optional. Without it links are signed with a key derived from the service-role key |

With every flag off the site is exactly the site before this round, plus the landing page (which has no flag).

## Database changes

Files are in the scratchpad `~/Desktop/CUNA/cuna-security/` and are never committed.

| Script | State | What |
|---|---|---|
| Backup `backups/2026-12-07/` | done | 31 tables exported, row counts match |
| `53-growth-test.sql` | run 2026-12-07 on Joseph's yes: 66 pass, 4 FAIL, rolled back | The whole of 53 plus 70 role checks in one transaction ending in ROLLBACK. The 4 failures are faults in the test, see Needs Joseph 1 |
| `53-growth-test-v2.sql` | run 2026-12-07: 73 of 73 pass, rolled back | The same test with the 4 faulty checks corrected |
| `53-growth.sql` | **APPLIED 2026-12-07. Do not re-run** | Additive only. Tables: conversations, conversation_messages, conversation_reads, email_opt_outs, conversation_reports, listing_freshness. Functions: demand_buckets_public, start_conversation, send_message, mark_conversation_read, set_conversation_block, report_conversation, my_conversations, my_unread_conversations, admin_conversation_reports (no message text), admin_resolve_conversation_report, deliver_email_reply (service role), listings_verified |
| `53-growth-verify.sql` | run 2026-12-07, matched | RLS on all six tables; no table grant to signed-out visitors; signed-in people can write only their own email opt-out; 0 rows; admin count still 1. Its line F reads 2: those are the two neighborhood write-up functions from 49-ai.sql, not message text |
| `53-growth-rollback.sql` | not run | Removes only what 53 created; for Joseph's use only |

## Checklist

States: todo · done · blocked.

| # | Item | State | Notes |
|---|---|---|---|
| 0.1 | This file, with the prompt | done | |
| 0.2 | Report: branch `fix/polish-desktop`, PRs 50, 51, 52 | done | The branch holds one commit (48ccd79) that is already in main as PR #53 (c268e16); nothing left on it. PRs 50, 51 and 52 are already merged (9976d5c, e0c2c6d, c7167e8) |
| 1.1 | Landing page at `/` for signed-out visitors; signed-in go to the chat | done | #55 |
| 1.2 | Hero with the real Ask Cuna composer and three starters | done | #55 |
| 1.3 | How it works, Why Cuna, brokers band, neighborhood grid, footer | done | #55 |
| 1.4 | `/for-brokers` with live demand counts (buckets of 3+) | done | Function is live; shows the graceful line until a saved-search group reaches 3 |
| 1.5 | Pre-render `/` and `/for-brokers` with titles and descriptions | done | `scripts/prerender-static.mjs` |
| 1.6 | Waiting text "Cuna running command" | done | #55 |
| 1.7 | Landing PR: build, tests, 375px and desktop, preview SHA check | done | |
| 2.1 | Messaging SQL | done | 53 applied 2026-12-07 |
| 2.2 | "Message" on listing pages, listing cards and Ask Cuna listing cards | done | #56; tested against a local stand-in for the database, not the real one |
| 2.3 | Inbox: list, thread, unread dots, bell; Leads links to the thread | done | Same limit |
| 2.4 | Lead email to the poster, footer, unsubscribe | done | Tested with a fake mailer; no real email sent |
| 2.5 | Reply by email: inbound webhook (built, off), DNS and steps shown | done, waits for "go" | Needs Joseph 4 |
| 2.6 | Limits; block and report; reports in /admin | done | Limits live in 53 |
| 2.7 | Messaging PR | done | #56 |
| 2.8 | Stage 2 design doc `docs/messaging-web-listings.md` (not built) | done | In #56 |
| 3.1 | Freshness check from the daily cron | done | #57; fake store and mailer only |
| 3.2 | Admin poster review: email domain vs brokerage, free-mail flag | done | #57 |
| 3.3 | "Verified" badge on listings and agent pages | done | `listings_verified` is live; not yet looked at on the preview |
| 3.4 | Report whether "Confirm email" is on in Supabase | done | It is OFF; not changed |
| 3.5 | Verification PR | done | #57 |
| 4.1 | Policy PR | done | #58, "Last updated: December 7, 2026", full text in the PR |

## Could not verify

- The live app against the real database: 53 is applied and passed its role test, but messaging, the demand counts and the badge have not yet been exercised through the preview with a signed-in person.
- That the server may change a listing's status to Off-market (the freshness check): depends on the service role's rights and the existing status triggers on `listings`.
- Replies by email end to end, including whether Vercel hands the function the raw request body the signature check needs.
- Real email delivery of lead and freshness emails (Preview lacks the server keys; nothing was sent).
- Signed-in behaviour on the previews (needs Joseph's sign-in).

## Session notes

- 2026-12-07: built sections 1 to 4, opened #55 to #58, added the three Preview-only flags, pushed one empty commit to each of the messaging and verification branches so their previews rebuilt with the flags. Writes outside git: the three Vercel Preview variables; one real question sent to Ask Cuna on the landing preview while testing the composer. Database: two read-only queries, no writes.

- 2026-12-08: finishing walk-through started (step 1 of 8). Found that on #55 a signed-in renter opening `/` went to the feed, not the chat as the prompt asks; fixed on the branch (a63a6e2): renters go to `/ask` when the chat is on, posters still go to their dashboard. Signed-out checks re-run on the new preview by the assistant: hero, composer, 3 starters, 12 neighborhood tiles plus "All neighborhoods", footer links, one real question answered, waiting text "Cuna running command", no console errors. Waiting on Joseph's own check (desktop and phone) and his "merge 55".

- 2026-12-08: **#55 merged on Joseph's "Merge 55"** (squash, main 74ad7d4). Production deployment for 74ad7d4 Ready. Signed out on hellocuna.com: landing page with composer, 3 starters, 12 neighborhood tiles plus "All neighborhoods", no Message buttons, no console errors. Joseph's signed-in Chrome went from `/` to the chat. #56, #57, #58 still merge cleanly.
- 2026-12-08, for step 2: Supabase's built-in email sends at most 2 emails an hour and ONLY to addresses on the project's team (Supabase docs, auth-smtp). With "Confirm email" on and no custom SMTP, a real person signing up gets no confirmation email and cannot sign in. Sign-up emails need to go through Resend (custom SMTP) before or together with switching it on.

- 2026-12-08, step 2: Joseph said yes to sending sign-up emails through Resend first. Checked (read-only): Supabase custom SMTP is OFF today. Values from Resend's guide: host `smtp.resend.com`, port `465`, username `resend`, password = a Resend API key (Joseph pastes it), sender `hello@hellocuna.com` / `Cuna`. Waiting on Joseph to create the key and fill the form, then to switch on "Confirm email".

- 2026-12-08, step 2: Joseph set Supabase custom SMTP to Resend; checked on the settings page: on, sender hello@hellocuna.com / Cuna, host smtp.resend.com, port 465, user resend (the key was not read). "Confirm email" is still OFF. Found that the sign-up pages do not handle a confirmation step (they say "Welcome" and leave the person signed out), so opened [#60](https://github.com/josephsilverman878-crypto/cuna/pull/60) `fix/confirm-email-signup`: a "Check your email" screen and a "not confirmed yet" notice on sign-in. Order: test the Resend sender with a password reset, merge #60, then switch on "Confirm email", then test a sign-up.
- The repo folder is under a synced Desktop and git's bookkeeping files keep getting stuck half-renamed (`HEAD.lock` on 2026-12-07, `index.lock` on 2026-12-08). Both were restored by renaming the lock back; no work was lost. Worth moving the repo out of Desktop one day.

## Exact next item

Walk-through step 2: Joseph tests the Resend sender with "Forgot your password?", says "merge 60", then switches on "Confirm email".

## The prompt (copied verbatim)

```text
Build Cuna's growth round: landing page, messaging, verification. Read CLAUDE.md, ~/Desktop/CUNA/cuna-security/HANDOFF.md, docs/chat-build-progress.md and docs/audit-build-progress.md first and follow their rules, except where this message expands them. Work through as much as you can without stopping for routine questions.

=== PERMISSIONS ===
I explicitly allow you to:
- Create branches, commit, push, and open pull requests. One PR per section below.
- Run ADDITIVE SQL in Supabase (create table/column/index/function/policy), only after a backup export per HANDOFF.md and a role-simulation test in the SQL editor ending in ROLLBACK. State the limits of that test method each time.
- Add new env vars in Vercel for Preview only, to test flagged features on previews.
I do NOT allow, without my explicit command in chat:
- Merging anything. I will say "merge" and the PR number.
- Turning any flag on for Production.
- Emailing real people. On previews, send only to INQUIRY_TEST_RECIPIENT.
- Any SQL that drops, deletes, truncates, renames or rewrites existing data.
- Changing DNS records, email-provider settings, or who is admin. For DNS and email setup, show me the exact records and steps and wait for my "go".
- Committing any secret.
- If a security check (2FA, password, confirmation prompt, permission error) blocks you, stop and ask me. Don't route around it.

=== HOW TO WORK ===
1. Create docs/growth-build-progress.md: this prompt copied in full, a checklist, and a "Needs Joseph" section. Update and commit it after each finished item.
2. If something needs me, don't stop: mark it blocked, put the exact question or click-by-click steps in "Needs Joseph", and continue.
3. Before a PR: npm run build passes, tests pass, works at 375px and full-width desktop, no console errors. Verify the preview's commit SHA before trusting any preview test.
4. Each PR description: what changed, SQL applied, env vars and flags added, and one smoke checklist of at most 8 steps marking steps that need my sign-in. Say plainly what you could not verify.
5. Brand: terracotta #C4714A, sand #F5F0E8, Cormorant Garamond + DM Sans. The assistant is called "Cuna"; the entry point is "Ask Cuna". Fair-housing rules apply to all copy.

=== 1. LANDING PAGE ===
Signed-out visitors see it at /. Signed-in users go straight to the chat.
- Hero: a headline along the lines of "Tell Cuna what you're looking for", the real Ask Cuna composer under it, and three starter prompts.
- How it works, three steps: describe your place; Cuna searches its own listings and the web; message the agent and get alerts for new matches.
- Why Cuna: one search instead of many sites, an AI that does the legwork, screened posters.
- For brokers and owners: "Post free. Leads land in your inbox.", linking to a /for-brokers page that shows live demand counts from the existing demand function (only buckets of 3 or more; a graceful line when there are none).
- Neighborhood grid linking to the existing neighborhood pages.
- Footer: Help, Terms, Privacy, contact.
- Don't promise inventory Cuna doesn't have. The honest pitch: Cuna searches everywhere and alerts you when a match appears.
- Pre-render the landing and /for-brokers pages the way neighborhood pages are, with titles and descriptions for search engines.

=== 2. MESSAGING (behind MESSAGING_ENABLED / VITE_MESSAGING_ENABLED: off in Production, on for Preview) ===
Stage 1, Cuna listings only:
- "Message" on listing pages, listing cards and Ask Cuna listing cards. Sign-in and a verified email required. Starts or opens a conversation tied to that listing.
- Inbox for renters and posters: conversation list, thread view, unread dots, bell notification. The posters' Leads page links to the thread.
- Each new message to a poster also sends an email: subject "New lead from Cuna: [beds] at [address]", the message, a button to answer on Cuna, and the line "Reply to this email, or answer on Cuna." Footer: Cuna LLC, 433 Broadway, New York, NY 10013, and an unsubscribe link for these emails.
- Replies by email flow back into the thread through an inbound-email webhook: a per-conversation reply address on a leads subdomain, signed token, sender checked, quoted text and signatures stripped. Work out what our email provider needs for inbound mail and a separate sending subdomain (leads.hellocuna.com), show me the DNS records and steps, and wait for my "go". Until that's set up, behind a second flag, the email's reply-to is the renter's own address and the email says so, as tour requests do today.
- Limits: reuse the tour-request limits (10 an hour, 3 per listing a day). Block and report on any conversation; reports show in /admin.
- Privacy: only the two people in a conversation can read it (RLS). No admin screen showing message text.
- Tables: conversations, messages, read state, email opt-outs.
Stage 2, design doc only (docs/messaging-web-listings.md): messaging agents of listings found on the web. Cover: only using an address from a page that names that agent; showing the renter the source and requiring confirmation before sending; checking deliverability and handling bounces; treating a first reply as confirming the address; a permanent do-not-contact list; anti-spam requirements for email to people who never signed up. No scraping of listing sites. Don't build it.

=== 3. VERIFICATION ===
- Freshness check, behind LISTING_FRESHNESS_ENABLED (off in Production): every 14 days the poster gets an email "Is this still available?" with one-tap Yes and No links (signed tokens). No answer in 4 days sets the listing Off-market and notifies the poster. Run it from the existing daily cron route, not a new cron.
- Admin poster review: show whether the poster's email domain matches their brokerage, and flag free-mail addresses, beside the existing license check. Information only; I still approve.
- "Verified" badge on listings and agent pages when the poster is approved and the listing passed its checks (address matched, not flagged, no unresolved report). A short explanation on tap. Web listings never get it.
- Check whether "Confirm email" is on in Supabase Authentication and tell me. Don't change it.

=== 4. POLICY (its own PR) ===
Update Privacy and Terms for messaging (the Terms currently say Cuna has no messaging), the freshness emails and the Verified badge, with a new "Last updated" date. Put the full text in the PR description. It merges together with the messaging PR, on my word.

=== ALSO ===
- The chat's waiting text still reads "Cuna is thinking". Change it to "Cuna running command"; keep the specific status lines. Put it in the landing-page PR.
- Tell me what is on the branch fix/polish-desktop, and whether PRs 50, 51 and 52 still merge cleanly.

=== WHEN YOU STOP ===
Update docs/growth-build-progress.md, commit and push, and give me: the PRs with their preview links, the smoke checklists, what you could not verify, the "Needs Joseph" list in the order to do it, and the exact next item.
```
