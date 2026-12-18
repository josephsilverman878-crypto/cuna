# Growth round — build progress

> **Closed: superseded by `docs/launch-build-progress.md`.** This file is
> history. The "Where things stand" block below is stale (the pull requests
> it lists as open were merged later the same night); do not act on it. For the current
> state read `docs/launch-build-progress.md` and `docs/OPERATIONS.md`.

Started 2026-12-07. This file is the record of the growth round (landing
page, messaging, verification, policy): the prompt it follows (copied word
for word), the checklist, the pull requests, the flags, and what needs
Joseph. Earlier builds: `docs/audit-build-progress.md`,
`docs/ai-build-progress.md`, `docs/chat-build-progress.md`; their rules
still apply.

## Where things stand (2026-12-08, night, after the unattended session)

- **Merged and live:** #55 landing (main 74ad7d4) and #60 sign-up "Check your email" (main cdb7ba2). Nothing else is merged.
- **54-message-batches.sql is APPLIED** (on Joseph's "apply 54") and its read-only check matched. Do not re-run.
- **55-phone.sql is APPLIED** under the session rule (additive only, fresh backup, role test 68 of 68 rolled back, then applied, read-only check matched). Do not re-run.
- **"Confirm email" in Supabase is now ON** (read on the settings page, not changed by the assistant). auth.users went from 4 to 5 accounts, all 5 confirmed.
- **Two new pull requests are open:** [#61](https://github.com/josephsilverman878-crypto/cuna/pull/61) sign-up confirmation flow (page `/auth/confirm` + the two branded emails as files) and [#62](https://github.com/josephsilverman878-crypto/cuna/pull/62) phone verification and contact sharing (stacked on #56).
- Nothing was saved in Supabase's auth or email settings, no DNS, no provider setting, no Production flag, no email or text to anyone, no merge.
- Still open: the three Preview keys, the signed-in smoke checklists, DNS for replies by email, the policy read, the merges.

## Go-live of 2026-12-08 (late)

On Joseph's word, in order: **#61 merged** (main eb272a8), **#57 merged** (ca8c7da), **#56 merged** (25afa48), **#58 merged** (4fb5cfb). Each Production deployment was Ready on its commit before the next merge, and the live bundle was checked for the confirm page, the Verified badge, the messaging screens and the new Terms section. #57 and #56 first needed main merged into their branches: one clash each, the list of test commands in package.json, both sides kept; build and tests passed before pushing. 11 server routes on main.

- `MESSAGING_ENABLED=true` and `VITE_MESSAGING_ENABLED=true` were **added for Production** in Vercel. Vercel asked for an authenticator code on Redeploy; Joseph entered it. **Messaging is LIVE on hellocuna.com since 2026-12-08 (late):** the redeploy of 4fb5cfb is Ready and current, `/api/messages` answers (400 to an empty request instead of 404), `/inbox` asks for sign-in, the landing page loads with no console errors. Not yet exercised signed in: that is the 8-step smoke checklist. `LISTING_FRESHNESS_ENABLED` is not set for Production.
- Email templates: rendered previews shown to Joseph; **not saved in Supabase yet** (waiting for his OK after seeing them).
- DNS for `leads.hellocuna.com`: table shown; today there are no records on `leads`, `send.leads` or `resend._domainkey.leads`, and the Microsoft 365 records (root MX to outlook.com, `autodiscover`, root SPF, root `_dmarc`) are on other names. Nothing changed; waiting for "go".
- #62 (phone) stays open; its base branch `feature/growth-messaging` is now merged, so it needs retargeting to main before it can merge.
- To switch messaging off fast: Vercel → cuna → Settings → Environment Variables → delete the two Production entries (or set them to `false`) → Redeploy.

## Unattended session of 2026-12-08 (summary of the prompt, not word for word)

Joseph: "apply 54", then stepped away. Rules added for the session: additive SQL may be applied without waiting, but only after a fresh backup and a role-simulation test ending in ROLLBACK that passes every check; still Joseph's alone: merging, Production flags, saving anything in Supabase auth or email settings, DNS, email or SMS provider settings, emailing or texting real people, deleting or rewriting data, changing admin, any secret; a security check that blocks is skipped and listed, not routed around. Work asked for: PR A (sign-up confirmation flow), PR B (phone verification and contact sharing), then every PR 56 and PR 57 smoke step the assistant can run itself, then this file and one short report.

## Messaging changes of 2026-12-08

**Change 1, one email for a burst.** Cuna waits until the sender has been quiet for 2 minutes, 5 minutes at most after their first unsent message, then sends ONE email with every unsent message in order, each with its time. Skipped if the recipient read them on Cuna first. At most 6 emails an hour per conversation per recipient; held messages go in the next email. Same subject and threading headers per conversation. The bell waits the same way; the inbox is instant.

**How (chosen and why):** Vercel's free plan runs scheduled jobs once a day, so nothing on our side can wake up two minutes later. The email is handed to Resend at once as a *scheduled send*; when another message arrives the scheduled email is cancelled and a new one scheduled with everything; reading, switching emails off or blocking cancels it. No new service, no paid plan, no timer to look after. The alternatives were a database timer (pg_cron + pg_net: two extensions to switch on in Supabase and a secret stored in the database) or a paid Vercel plan for minute-by-minute cron.

**What it needs from Joseph:** the go-ahead for 54; and possibly a Resend API key with "Full access" in Vercel, if the first preview test shows the current key may not cancel a scheduled email (Resend's docs do not say). If cancelling is refused, nothing is lost or sent twice: each message would simply go out as its own email again.

**Change 2, emails in both directions.** A poster's reply is emailed to the renter: subject "[Poster name] replied about [beds] at [address]", the reply, the listing line, "View on Cuna", "Reply to this email, or answer on Cuna.", same footer and unsubscribe. With replies by email on, each person has their own signed relay address per conversation, From is "[Name] via Cuna" at messages@leads.hellocuna.com, and neither real address appears. Renters can reply by email too. Attachments are dropped with a line in the thread. A reply from another address, to an altered address, in a blocked conversation or for a closed listing is rejected, logged by reason only, and the sender gets a short note. Profile → "Email me new messages" for both roles, on by default.

**New optional settings (defaults in brackets):** `MESSAGING_BATCH_QUIET_SECONDS` (120), `MESSAGING_BATCH_CEILING_SECONDS` (300), `MESSAGING_EMAILS_PER_HOUR` (6), `MESSAGING_FROM_ADDRESS` (messages@ the inbound domain), and for the bell `VITE_MESSAGING_BATCH_QUIET_SECONDS` / `VITE_MESSAGING_BATCH_CEILING_SECONDS`. None needs setting.

**Tests:** `test:growth` 24 of 24 on the messaging branch (fake store, mailer and clock): three messages in a minute give one email with all three; a message 10 minutes later gives a second email in the same thread; a read message gives none; the 7th email in an hour is held; a poster reply reaches the renter in the app and by email; a renter's email reply lands in the thread; no real address in any relayed email; the Profile switch off sends nothing. `test:ai` 82 of 82, build passes.

**Order that matters:** apply 54 BEFORE #56 is merged. Without the table no message email can be queued (messages still save and show; the bell falls back to counting at once).

## Where things stood on 2026-12-07

- All four sections are built and each has an open pull request. **Nothing is merged.** Merging is Joseph's word only ("merge" and the PR number).
- **The database script for this round (`53-growth.sql`) IS APPLIED (2026-12-07). Do not re-run it.** The first rollback test reported 4 failed checks out of 70, all faults in the test; the corrected test (`53-growth-test-v2.sql`) passed 73 of 73 and rolled back; 53 was then applied and the read-only verify script matched. The six new tables are empty. With the Production flags off nothing on hellocuna.com uses them. `/for-brokers` shows the "no counts yet" line because no saved-search group has reached 3.
- No Production flag was touched. Three flags were added in Vercel for **Preview only**.
- No email was sent to anyone. No DNS or email-provider setting was changed.
- The four branches were merged together locally as a trial (the trial branch was deleted): no conflicts, the build passes, `test:ai` 82/82, `test:growth` 30/30, 11 server routes (Vercel Hobby allows 12).

## Pull requests

| Section | Branch | PR | Preview | Commit checked |
|---|---|---|---|---|
| 1 Landing page (+ waiting text) | `feature/growth-landing` | [#55](https://github.com/josephsilverman878-crypto/cuna/pull/55) **MERGED 2026-12-08** | live on hellocuna.com | main 74ad7d4, Production Ready |
| 2 Messaging (+ stage 2 design doc) | `feature/growth-messaging` | [#56](https://github.com/josephsilverman878-crypto/cuna/pull/56) | https://cuna-git-feature-growth-messaging-joseph-m-projects.vercel.app | 7be7349 (empty rebuild commit on top of 0a24ed0), Ready, built with the Preview flags and keys |
| 3 Verification | `feature/growth-verification` | [#57](https://github.com/josephsilverman878-crypto/cuna/pull/57) | https://cuna-git-feature-growth-verification-joseph-m-projects.vercel.app | e0f85da (empty rebuild commit on top of 7cc8d73), Ready, built with the Preview flags and keys |
| 4 Policy | `docs/growth-policy` | [#58](https://github.com/josephsilverman878-crypto/cuna/pull/58) | https://cuna-ke0lz4rjx-joseph-m-projects.vercel.app | 75609e0, Ready |
| Sign-up confirmation flow (PR A) | `feature/auth-confirm` | [#61](https://github.com/josephsilverman878-crypto/cuna/pull/61) | https://cuna-git-feature-auth-confirm-joseph-m-projects.vercel.app | 0f6c15b, checks green; signed out `/auth/confirm` shows "This link isn't complete" |
| Phone verification and contact sharing (PR B) | `feature/phone-verify` (on top of `feature/growth-messaging`) | [#62](https://github.com/josephsilverman878-crypto/cuna/pull/62) | https://cuna-git-feature-phone-verify-joseph-m-projects.vercel.app | ca9bdbd; Privacy 9A present; `/api/phone` answers 404 (flag off) |
| Sign-up "Check your email" | `fix/confirm-email-signup` | [#60](https://github.com/josephsilverman878-crypto/cuna/pull/60) **MERGED 2026-12-08** | live on hellocuna.com | main cdb7ba2, Production Ready |

Merge order when Joseph says so: #61 any time (then the email templates, on "go"); #57; then #56 together with #58 (54 is applied); then #62, which is stacked on #56 and adds its own policy sections. Previews are behind the Vercel login, so open them in the Chrome where you are signed in to Vercel. Each PR's description holds its own smoke checklist and its "could not verify" list.

## Needs Joseph

In the order to do it. Items 1 to 3 of the old list are done (53 applied, "Confirm email" is on, 54 applied).

1. ~~Three Preview keys in Vercel~~ **Done 2026-12-08 by Joseph**: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET` are listed for Preview only (names read, values not). Both previews rebuilt. The messaging route now answers "Sign in first" instead of "Email is not set up here", so the keys are picked up there; the cron secret can only be confirmed by Joseph's own call (#57 step 6). Original steps, for the record: (secrets, so only you can paste them). Vercel → cuna → Settings → Environment Variables → **Add Environment Variable** → Name, Value → Environments: tick **Preview** only, untick the others → tick **Sensitive** → Save. Do it three times:
   - `SUPABASE_URL`: the same value Production has (Supabase → Project Settings → API → Project URL).
   - `SUPABASE_SERVICE_ROLE_KEY`: Supabase → Project Settings → API keys → `service_role` → Reveal → copy.
   - `CRON_SECRET`: the preview value given in chat on 2026-12-08 (or any long random text; it only has to match what you send when calling the cron route).
   Then tell the assistant "keys are in"; it redeploys the previews and checks the commits.
2. **Check "Confirm email" end to end** (it is ON). Sign up at https://hellocuna.com/register with a fresh address: "Check your email" screen appears (yes/no), an email from Cuna <hello@hellocuna.com> arrives (yes/no), its link signs you in (yes/no).
3. **PR #61, in this order.** (a) Run its checklist on the preview, then say "merge 61". (b) Only after it is live, say "go" for the email templates. The assistant then walks you through Supabase → Authentication → Emails: paste `emails/templates/confirm-signup.html` and subject "Confirm your email for Cuna" into "Confirm sign up", and `emails/templates/reset-password.html` and subject "Reset your Cuna password" into "Reset password", Save each. **Do not save the new confirmation template before #61 is live**: its button points at `/auth/confirm`, which does not exist on hellocuna.com until then. Today's templates are saved in `cuna-security/supabase-email-templates-2026-12-08/` to go back to. Redirect URLs need no change (read: Site URL https://hellocuna.com; allowed: the two `/reset-password` addresses).
4. **Smoke checklists for #56 and #57** (after item 1). Every #56 step needs a renter, a poster and the test inbox. For #57: the poster sets "TEST LISTING – please ignore" to Active first (it is the only listing and it is Off-market), then steps 1, 2, 4, 5, 6, 7, 8. Step 3 was run by the assistant: 3 web cards, 0 Verified badges.
5. **Replies by email: DNS and Resend, on your "go".** Unchanged; the records and steps are in #56's description. Add `leads.hellocuna.com` in Resend, copy its four records into GoDaddy on the `leads` subdomain, switch on Receiving, add the webhook `https://hellocuna.com/api/inbound-email`, paste its signing secret into Vercel as `RESEND_WEBHOOK_SECRET`, then `MESSAGING_INBOUND_DOMAIN`, `MESSAGING_REPLY_BY_EMAIL`, `VITE_MESSAGING_REPLY_BY_EMAIL`, Preview first.
6. **Possibly a Resend key with "Full access"** in Vercel, only if the #56 preview test shows scheduled emails cannot be cancelled with the current key.
7. **Twilio for #62** (your account, card and keys). The ten click-by-click steps are in #62's description under "Needs Joseph: Twilio": sign up, add billing with auto-recharge off, a $10 usage alert, a Verify service named Cuna with SMS, Call and WhatsApp, Fraud Guard on, Geo permissions US and Canada, an API key, then the four `TWILIO_…` values into Vercel as Sensitive, Preview only, plus `PHONE_VERIFY_ENABLED=true` and `VITE_PHONE_VERIFY_ENABLED=true` for Preview. Then the #62 checklist (all 8 steps are yours: they need your sign-in and a real phone).
8. **Decide: should sign-up stop asking for a phone?** Today the database function that creates a profile needs one. Making it optional changes that function, which is not an additive change, so it was not done. Say "make sign-up phone optional" and the assistant writes and tests that script.
9. **A lawyer's read** of the policy text (#58, and the two new sections in #62) and of `docs/messaging-web-listings.md`.
10. **Merge**, by saying "merge" and the number: #61; #57; #56 with #58; then #62.
11. **Production flags**, after merging and only on your word: `MESSAGING_ENABLED`, `VITE_MESSAGING_ENABLED`, `LISTING_FRESHNESS_ENABLED`, later `PHONE_VERIFY_ENABLED`, `VITE_PHONE_VERIFY_ENABLED`.

## Flags

| Flag | Where it is read | Production | Preview | What it does |
|---|---|---|---|---|
| `MESSAGING_ENABLED` | server (`api/messages.js`, `api/inbound-email.js`) | not set (off) | `true`, added 2026-12-07 | Lead emails and the unsubscribe route answer; off means 404 |
| `VITE_MESSAGING_ENABLED` | browser (`src/lib/messaging.js`) | not set (off) | `true`, added 2026-12-07 | Message buttons, Inbox, Messages tab, bell row |
| `LISTING_FRESHNESS_ENABLED` | server (`api/_freshness.js`) | not set (off) | `true`, added 2026-12-07 | The 14-day "Is this still available?" check inside the daily cron |
| `MESSAGING_REPLY_BY_EMAIL`, `VITE_MESSAGING_REPLY_BY_EMAIL` | server and browser | not set | not set | After the DNS "go": replies go to a per-conversation address. Off: reply-to is the renter's own address and the email says so |
| `MESSAGING_INBOUND_DOMAIN` | server | not set | not set | `leads.hellocuna.com`, after the DNS "go" |
| `RESEND_WEBHOOK_SECRET` | server | not set | not set | Secret; Joseph adds it |
| `PHONE_VERIFY_ENABLED`, `VITE_PHONE_VERIFY_ENABLED` | server (`api/phone.js`) and browser (`src/lib/phone.js`) | not set (off) | not set (Joseph adds them with the Twilio keys) | #62: phone card, share card, the verified-phone rule on tour requests, /admin → Phone |
| `POSTER_PHONE_REQUIRED`, `VITE_POSTER_PHONE_REQUIRED` | browser gate | not set (off) | not set | #62: a verified phone before publishing a new listing. Do not turn on yet |
| `TWILIO_ACCOUNT_SID`, `TWILIO_VERIFY_SERVICE_SID`, `TWILIO_API_KEY_SID`, `TWILIO_API_KEY_SECRET` | server | not set | not set | Secrets; Joseph adds them |
| `PHONE_CODES_PER_NUMBER_HOUR` (3), `PHONE_CODES_PER_ACCOUNT_DAY` (5), `PHONE_MAX_WRONG_ATTEMPTS` (5), `PHONE_RESEND_WAIT_SECONDS` (30), `PHONE_MAX_ACCOUNTS_PER_NUMBER` (2), `PHONE_DAILY_COST_CAP` (5) | server | not set | not set | Optional; the defaults are in brackets |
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
| Backup `backups/2026-12-08/` | done | 34 public tables + auth.users + storage, row counts match, no password fields |
| `54-message-batches-test.sql` | run 2026-12-08: 23 of 23 pass, rolled back; no confirmation dialog appeared | 54 plus 23 role checks in one transaction ending in ROLLBACK |
| `54-message-batches.sql` | **APPLIED 2026-12-08 on Joseph's "apply 54". Do not re-run** | Additive only. Table `conversation_email_batches` (service role only, RLS on, no policies; times, counts and the provider's id, never text or an address). Function `my_message_bell(quiet, ceiling)` for the bell |
| `54-message-batches-verify.sql` | run 2026-12-08, matched | Table has RLS, 0 policies, 0 grants to signed-out or signed-in people; bell function: signed-in only; 0 rows; admin count still 1 |
| `54-message-batches-rollback.sql` | not run | Removes only what 54 creates; for Joseph's use only |
| Backup `backups/2026-12-08b/` | done | 38 groups, row counts match, 5 accounts all confirmed, no password fields |
| `55-phone-test.sql` | run 2026-12-08: 68 of 68 pass, rolled back; no confirmation dialog appeared | 55 plus 68 role checks in one transaction ending in ROLLBACK. Limits: it proves what each role can do under RLS and grants, not what the live app does through PostgREST |
| `55-phone.sql` | **APPLIED 2026-12-08 under the session rule. Do not re-run** | Additive only. Tables `phone_numbers` (owner-only read), `phone_verification_events` (service role only; no number, no code), `conversation_contact_shares` (the two people in the conversation). Functions `phone_set`, `phone_begin_send`, `phone_check_gate`, `phone_finish_verify` (service role), `share_contact` (signed in), `admin_phone_stats` (admin) |
| `55-phone-verify.sql` | run 2026-12-08, matched | 3 tables with RLS; 2 read policies; 0 grants to signed-out visitors; signed-in people can read two tables and run two functions; 0 rows in all three; the 5 old profile phones untouched; admin count still 1 |
| `55-phone-rollback.sql` | not run | Removes only what 55 created; for Joseph's use only |
| `supabase-email-templates-2026-12-08/` | saved | Today's "Confirm sign up" and "Reset password" templates and subjects, copied before anything changes |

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
| A.1 | Branded confirmation and reset emails as files, with previews | done | #61, `emails/`; not saved in Supabase |
| A.2 | `/auth/confirm` page and the "Check your email" screen with Resend and "wrong address?" | done | #61; `test:auth` 9 of 9 |
| A.3 | PR A | done | #61 |
| B.1 | Provider comparison; Twilio Verify behind an adapter | done | #62 description |
| B.2 | Profile phone card: every country, E.164, text / call / WhatsApp, all states | done | #62; not seen signed in |
| B.3 | Limits, cost cap, no code or number stored, /admin → Phone | done | 55 + #62 |
| B.4 | Private number, no verified-phone label, Share my contact info, verified-only phone on tour requests, POSTER_PHONE_REQUIRED (off) | done | #62; the poster gate is in the browser only |
| B.5 | Privacy 9A and Terms 6B, tests, PR B | done | #62; `test:phone` 15 of 15 |
| B.x | Sign-up without a phone | not done | Needs a non-additive change to the sign-up function: Needs Joseph 8 |
| S.1 | #56 smoke steps run by the assistant | 0 of 8 | Every step needs two signed-in people and the Preview keys |
| S.2 | #57 smoke steps run by the assistant | 1 of 8 | Step 3: 3 web cards, 0 Verified badges. Steps 1 and 2 need an Active listing (the only one is Off-market); 4 to 8 need sign-in, the cron secret or the test inbox |

## Could not verify

- The live app against the real database: 53 is applied and passed its role test, but messaging, the demand counts and the badge have not yet been exercised through the preview with a signed-in person.
- That the server may change a listing's status to Off-market (the freshness check): depends on the service role's rights and the existing status triggers on `listings`.
- Replies by email end to end, including whether Vercel hands the function the raw request body the signature check needs.
- Real email delivery of lead and freshness emails (Preview lacks the server keys; nothing was sent).
- Signed-in behaviour on the previews (needs Joseph's sign-in).
- #61: the confirmation email in real mail apps (rendered previews only), whether Supabase accepts the `{{ if .Data.signup_next }}` line in a template, and the "Check your email" screen after a real sign-up.
- #62: everything signed in (phone card, share card, the tour-form note, /admin → Phone) and every real Twilio answer; Twilio's error codes are mapped from its documentation. Provider prices were read through a summarising tool on 2026-12-08; re-check before relying on them.
- Whether the Resend key in Vercel may cancel a scheduled email, and whether Resend keeps a custom Message-ID (both from the messaging changes; still untested).

## Session notes

- 2026-12-07: built sections 1 to 4, opened #55 to #58, added the three Preview-only flags, pushed one empty commit to each of the messaging and verification branches so their previews rebuilt with the flags. Writes outside git: the three Vercel Preview variables; one real question sent to Ask Cuna on the landing preview while testing the composer. Database: two read-only queries, no writes.

- 2026-12-08: finishing walk-through started (step 1 of 8). Found that on #55 a signed-in renter opening `/` went to the feed, not the chat as the prompt asks; fixed on the branch (a63a6e2): renters go to `/ask` when the chat is on, posters still go to their dashboard. Signed-out checks re-run on the new preview by the assistant: hero, composer, 3 starters, 12 neighborhood tiles plus "All neighborhoods", footer links, one real question answered, waiting text "Cuna running command", no console errors. Waiting on Joseph's own check (desktop and phone) and his "merge 55".

- 2026-12-08: **#55 merged on Joseph's "Merge 55"** (squash, main 74ad7d4). Production deployment for 74ad7d4 Ready. Signed out on hellocuna.com: landing page with composer, 3 starters, 12 neighborhood tiles plus "All neighborhoods", no Message buttons, no console errors. Joseph's signed-in Chrome went from `/` to the chat. #56, #57, #58 still merge cleanly.
- 2026-12-08, for step 2: Supabase's built-in email sends at most 2 emails an hour and ONLY to addresses on the project's team (Supabase docs, auth-smtp). With "Confirm email" on and no custom SMTP, a real person signing up gets no confirmation email and cannot sign in. Sign-up emails need to go through Resend (custom SMTP) before or together with switching it on.

- 2026-12-08, step 2: Joseph said yes to sending sign-up emails through Resend first. Checked (read-only): Supabase custom SMTP is OFF today. Values from Resend's guide: host `smtp.resend.com`, port `465`, username `resend`, password = a Resend API key (Joseph pastes it), sender `hello@hellocuna.com` / `Cuna`. Waiting on Joseph to create the key and fill the form, then to switch on "Confirm email".

- 2026-12-08, step 2: Joseph set Supabase custom SMTP to Resend; checked on the settings page: on, sender hello@hellocuna.com / Cuna, host smtp.resend.com, port 465, user resend (the key was not read). "Confirm email" is still OFF. Found that the sign-up pages do not handle a confirmation step (they say "Welcome" and leave the person signed out), so opened [#60](https://github.com/josephsilverman878-crypto/cuna/pull/60) `fix/confirm-email-signup`: a "Check your email" screen and a "not confirmed yet" notice on sign-in. Order: test the Resend sender with a password reset, merge #60, then switch on "Confirm email", then test a sign-up.
- The repo folder is under a synced Desktop and git's bookkeeping files keep getting stuck half-renamed (`HEAD.lock` on 2026-12-07, `index.lock` on 2026-12-08). Both were restored by renaming the lock back; no work was lost. Worth moving the repo out of Desktop one day.

- 2026-12-08: Joseph confirmed the reset email arrived from the Resend sender and said "merge 60": **#60 merged** (squash, main cdb7ba2), Production Ready for that commit, sign-up page spot-checked signed out. "Confirm email" read again afterwards: still OFF. Then built the two messaging changes on #56 (0a24ed0), updated the policy on #58 (75609e0) and #56's description and checklist, took the 2026-12-08 backup and ran the 54 rollback test (23 of 23). Writes outside git: none to the database (the test rolled back), no settings changed, no email sent. Three new SQL editor tabs opened (counts, backup, 54 test).

- 2026-12-08, unattended session: applied 54 on Joseph's word and verified it. Built and opened #61 and #62. Took backup 2026-12-08b, ran the 55 role test (68 of 68, rolled back), applied 55 and verified it. Ran #57 step 3 on its preview (one real question to Ask Cuna). Read, without changing anything: Supabase URL configuration, the two email templates, the sign-in settings ("Confirm email" is ON). **One mistake, put right at once:** while opening a new SQL tab the click missed and a paste replaced the text of the existing "54 verify" tab; it was undone immediately (text restored and checked), nothing was run in that state. Since then every paste is preceded by a check that the tab is new and empty. Writes outside git: 54 and 55 applied; nothing else. SQL editor tabs opened: 54 apply, 54 verify, counts, backup, 55 test, 55 apply, 55 verify. One request to Supabase with a made-up confirmation token from the local dev page, which Supabase refused, as expected. No email, no text, no setting saved, no merge, no Production flag.

## Exact next item

1. Joseph runs the #56 and #57 checklists on the rebuilt previews (#57 after setting the test listing Active).
2. Joseph checks a fresh sign-up end to end (Needs Joseph 2).
3. Joseph runs the #61 checklist and says "merge 61"; then "go" for the email templates.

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
