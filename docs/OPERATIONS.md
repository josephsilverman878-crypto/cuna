# Running Cuna: the one page

For the owner. Plain English, exact clicks, exact commands. Written 2026-12-17
from the code on main (18a8e32) and the notes in `docs/launch-build-progress.md`,
then brought in step with the change it ships with (a listing draft before
approval, link previews, the sitemap and robots.txt, the build check).

Two honest limits of this page:

- Nobody checked the live dashboards while writing it. Where a value could not
  be read from the code or the notes, it says **not checked**.
- A flag's "last recorded" value is what the notes say was set, not what
  Vercel shows today. Vercel is the truth.

No secret, key value or personal address belongs in this file. Questions from
the public go to support@hellocuna.com. It is an alias of the team@hellocuna.com mailbox, which stays the address Cuna's emails are sent from and where owner notices go.

## 1. The four dashboards

| Where | What it is for |
|---|---|
| hellocuna.com/admin (signed in as the admin) | Agents waiting, reports, flags, costs |
| Vercel, project `cuna` | Deploys, the switches (Settings, Environment Variables), logs |
| Supabase, the Cuna project | The database, the SQL editor, sign-in settings, stored photos |
| Resend | Every email Cuna sends, and how many were sent today |

Also: the Anthropic Console (Ask Cuna's bill), Twilio (text-message codes),
GitHub (the code and pull requests), GoDaddy (the domain).

## 2. Each morning (5 minutes)

### 2a. /admin

Open hellocuna.com/admin. The tabs, left to right:

| Tab | What it shows | What you do |
|---|---|---|
| Review (called Pending when agent verification is off) | Agents who asked for a person to check them. Also the list of brokerage email domains. | Look at the State record, then **Approve** or **Refuse** (Refuse asks for a reason; the person is emailed). The promise on the site is "usually within 1 business day". |
| Verified | Approved posters | **Revoke verification** if one must stop posting |
| Reports | Reports people filed on a listing | Open the listing, decide, add a note, mark it resolved |
| Flags | Listings the database flagged: priced under half the area's median, or a photo another poster already uses | Open the listing, decide, resolve. A flag is a prompt to look, not a verdict. |
| Messages (only with messaging on) | Reports on conversations: who, which listing, the reason, counts. Never message text. | Resolve with a note |
| Phone (only with phone verification on) | Codes sent today, estimated cost, "Cap reached: Yes or No" | Nothing, unless it says **Paused today** (section 4) |
| Outside agents (only with outside messaging on) | Counts and the pause. Off today. | Nothing today |
| AI | Today's estimated spend against the daily cap, cost by feature and by day, and a **Run health check** button | Nothing, unless it says **Paused** (section 4) |

A "Today" tab with all the counts on one screen is in the plan (package 13).
It was not in the code when this page was written. If you see it, start there.

An empty tab is good news: "No open reports", "No open flags".

### 2b. The daily job's log line

Once a day Vercel runs one job (`/api/alerts-digest`, set for 14:00 UTC, which
is 9 AM New York in winter and 10 AM in summer; the free plan may start it any
time in that hour). It does four things in order and writes ONE summary line.

Where to look: Vercel, project `cuna`, **Logs**, type `Daily job:` in the
search box. The free plan keeps logs for about 1 hour, so look within an hour
of the run: between 9 and 10 AM New York time in winter, 10 and 11 AM in
summer. Earlier the line is not there yet, and later it is gone. A healthy
line looks like this:

```
Daily job: {"ok":true,"stages":{"keepalive":"ok","digest":"ok","freshness":"ok","license_recheck":"off"},"ms":2140}
```

The four stages:

| Stage | What it does |
|---|---|
| keepalive | One tiny database read, so the free database is touched every day and does not go to sleep |
| digest | The alert emails to renters about homes they saved |
| freshness | The "Is this still available?" email to posters every 14 days |
| license_recheck | Re-checks agent licenses against the State's list |

What each word means:

| Word | Meaning | Do anything? |
|---|---|---|
| `ok` | The stage ran and did its job | No |
| `off` | Its switch is off, so it was skipped on purpose | No, if you meant it to be off |
| `deferred` | Only the license re-check: the job ran out of time before starting it. It runs tomorrow. Nobody is affected. | No. If it says this every day, tell Claude. |
| `failed` | The stage broke, timed out, or sent no email at all. The line turns into an error (red) and `"ok":false`. | Yes, see below |

When a stage failed, the line carries `"errors"` with a short reason, one of
these six:

| Reason | Plain meaning | First check |
|---|---|---|
| `not_configured` | A server setting is missing | Vercel, Settings, Environment Variables (Production) |
| `timeout` | It did not finish in time | Is Supabase awake? Is Resend up? Look again tomorrow. |
| `error` | It could not read the database | Supabase dashboard: is the project paused or restoring? |
| `emails_failed` | It tried to send and not one email got through | Resend, Emails and Usage |
| `unmarked` | An alert email went out but could not be marked as sent, so it goes again tomorrow | Tell Claude if it repeats |
| `failed` | Only the availability check (freshness): it could not finish | Supabase dashboard: is the project paused or restoring? Look again tomorrow. |

Two more lines to know:

- `Email flush: {...}` (only with `EMAIL_BUDGET_ENABLED` on and script 74
  applied). Before anything else the job sends the emails that were held
  yesterday because the day was full, leads first. The line holds counts
  only. The same counts are in the `Daily job:` line as `email_flush`. A
  flush that fails never fails the job: what it did not send stays held
  and /admin, Today shows "Held for tomorrow".

- `Daily job: the email provider says its daily quota is used up.` (it can
  say `monthly` in place of `daily`). Resend's daily or monthly limit was
  reached. Held emails go out with the next run. See section 7.
- No `Daily job:` line at all: the job did not run, or you looked outside
  its hour. Check Vercel, Settings, Cron Jobs, and that the latest deploy is
  "Ready". Also check that `CRON_SECRET` is set for Production (Settings,
  Environment Variables): without it the job is turned away before it starts
  and writes no line.

## 3. Every switch

**Where to flip one.** Vercel, project `cuna`, **Settings**, **Environment
Variables**. Choose **Production**. Set the value to `true` to switch on; to
switch off, set it to `false` or remove it. Then **Deployments**, the top
Production row, the "..." menu, **Redeploy**. Nothing changes until the
redeploy says "Ready".

**Two kinds.** A name starting with `VITE_` is baked into the files the
browser downloads, so it only changes with a redeploy, and people with the
site already open keep the old value until they refresh. Names without
`VITE_` are read by the server. Flip a server switch and its `VITE_` twin
together, then redeploy once.

Vercel may ask for your authenticator code. That click is yours.

| Feature | Server switch | Browser twin | Last recorded in Production |
|---|---|---|---|
| Everything AI (the master switch) | `AI_ENABLED` | `VITE_AI_ENABLED` | on since 2026-11-18 |
| Ask Cuna, the chat | `AI_CHAT_ENABLED` | `VITE_CHAT_ENABLED` | on since 2026-12-01 |
| Web search inside the chat | `AI_WEB_SEARCH_ENABLED` | `VITE_AI_WEB_SEARCH_ENABLED` (only a card on /what-cuna-does) | server on; twin not set |
| Messaging (the inbox) | `MESSAGING_ENABLED` | `VITE_MESSAGING_ENABLED` | on since 2026-12-08 |
| Replies by email | `MESSAGING_REPLY_BY_EMAIL` | `VITE_MESSAGING_REPLY_BY_EMAIL` | on since 2026-12-15 |
| Phone verification | `PHONE_VERIFY_ENABLED` | `VITE_PHONE_VERIFY_ENABLED` | on since 2026-12-15 |
| Agent verification | `POSTER_VERIFY_ENABLED` | `VITE_POSTER_VERIFY_ENABLED` | on since 2026-12-17 |
| Work-email shortcut for agents | `POSTER_WORK_EMAIL_ENABLED` | `VITE_POSTER_WORK_EMAIL_ENABLED` | off; waits for brokerage domains in /admin |
| Daily license re-check | `LICENSE_RECHECK_ENABLED` (a dry run unless `LICENSE_RECHECK_DRY_RUN=false`) | none | off |
| Alert emails for saved homes | `ALERT_EMAILS_ENABLED` | none | on since 2026-11-04 |
| Emails for saved-search matches | `SAVED_SEARCH_EMAILS_ENABLED` | none | not checked |
| "Is this still available?" check | `LISTING_FRESHNESS_ENABLED` | none | the notes say on since 2026-12-13; CLAUDE.md says off. Not checked. Look in Vercel and decide which you intend. |
| Messaging agents of homes found on the web | `OUTSIDE_MESSAGING_ENABLED` | `VITE_OUTSIDE_MESSAGING_ENABLED` | off. Needs script 57 first. |
| "Add your photos": the pitch line and button in the first email to an outside agent, the /claim page, "This home is now on Cuna" | `OUTSIDE_CLAIM_ENABLED` | `VITE_OUTSIDE_CLAIM_ENABLED` | off. Needs script 57, then script 69, then a lawyer's read of `docs/claim-listing-policy.md`. Does nothing unless messaging outside agents is on. Switching it off takes the pitch and the button out of new emails and makes links already sent answer "cannot be used". |
| Delete my account | none (the database decides) | `VITE_ACCOUNT_DELETE_ENABLED` | off. Needs script 58 first. |
| The lead email, second design (round 2026-12-29): the email an agent gets for a message, a tour request or a question, and the email to an agent who is not on Cuna | `LEAD_EMAIL_V2`, together with `LEAD_EMAIL_V2_SINCE` (the date and time you switch it on, for example `2026-12-30T15:00:00Z`) | none | off. Not set. Conversations that began before `LEAD_EMAIL_V2_SINCE` keep their old subject line, so their emails stay in one thread in the agent's inbox; newer ones get "New lead from Cuna: ...". Set it once and leave it, also if you switch the design off again. Without it every conversation keeps the old subject. Look at the samples first: `node scripts/preview-lead-email.mjs`. With messaging outside agents on, it also puts "Post your listings free" and the button "Post your Cuna free" in every email to an outside agent, whatever `OUTSIDE_CLAIM_ENABLED` says; see `docs/policy-draft-2026-12-29.md`, point 5. |
| Move-in date in the email about a message | `LEAD_EMAIL_SHARE`. Does nothing unless `LEAD_EMAIL_V2` is on. | none | off. Not set. Needs the Privacy sentences first (`docs/policy-draft-2026-12-29.md`, point 4): the renter's move-in switch starts on. A budget is never shared. |
| The daily email limit and lead tracking: counts every email per New York day, holds what does not fit for the next morning, shows the count and the lead numbers on /admin, Today | `EMAIL_BUDGET_ENABLED` | none | off. Not set. Does nothing until script 74 is applied; with the script missing every email is sent as before. To switch it off again set it to `false`, do not delete it: the daily job then still sends what was held. |
| A verified phone before posting a new listing | none (checked in the browser, not by the database) | `VITE_POSTER_PHONE_REQUIRED`. Works only while `VITE_PHONE_VERIFY_ENABLED` is on. | off by default; not checked |
| Installable app | none | `VITE_PWA_ENABLED` (on unless set to `false`) | on |

Settings that are not on/off switches but matter:

| Name | What it does |
|---|---|
| `AI_DAILY_COST_CAP` | Estimated dollars Ask Cuna may spend per New York day for everyone together. Default 20. At the cap it pauses for everyone until midnight. |
| `AI_USER_DAILY_ALLOWANCE`, `AI_VISITOR_DAILY_ALLOWANCE` | One signed-in person (default 2.00) and one signed-out visitor (default 0.30) per day |
| `PHONE_DAILY_COST_CAP` | Estimated dollars of text-message codes per day. Default 5. |
| `EMAIL_DAILY_LIMIT`, `EMAIL_LEAD_LIMIT`, `EMAIL_OTHER_LIMIT` | Only with `EMAIL_BUDGET_ENABLED`. The email provider's limit for a day (default 100); where leads, replies and verification codes stop (default 90, ten under the limit); where everything else stops (default 70, thirty under). The last ten are left for sign-in emails, which Supabase sends and Cuna cannot count. Leave all three unset on the free Resend plan. On a paid plan raise `EMAIL_DAILY_LIMIT` and the other two follow. |
| `OUTSIDE_DRY_RUN_TO` | One email address, yours. While it is set, every email meant for an agent who is not on Cuna goes to that inbox instead. Since round 2026-12-29 it fails closed: if the value is set but is not exactly one email address (a typing mistake, two addresses, a name), messaging outside agents switches itself OFF until the value is fixed or removed. Before, a bad value was ignored and mail went to real agents. |
| `INQUIRY_TEST_RECIPIENT` | A test inbox. If it is set in Production, EVERY email Cuna sends goes to that inbox and not to the real person: tour requests, alert emails, message emails, verification emails to agents, and the "someone is waiting for review" notice to you. Not checked. Look before real agents post. |
| `VERIFY_ADMIN_EMAIL` | Where the "Cuna: someone is waiting for review" notice goes. team@hellocuna.com when it is not set. Whether it is set: not checked. |
| `CRON_SECRET` | The key Vercel shows the daily job. If it is missing in Production the job is turned away and writes no log line. Whether it is set: not checked. |
| `PRERENDER` | Leave it unset. `PRERENDER=0` makes a build skip the neighborhood pages and the check in section 4 ("BUILD STOPPED") on purpose. |
| Resend click tracking (a setting in the Resend dashboard, per sending domain, not a Vercel name) | Must stay OFF for hellocuna.com and leads.hellocuna.com. With click tracking on, Resend rewrites every link in an email to pass through its own address. The "Add your photos" link keeps its token after a `#`, which is never sent to any server; a rewritten link would hand that token to the tracking server and may drop it. The "Don't email me again" link must also reach Cuna as written. Open tracking is your decision: off, no email carries any picture and the "Opened (approximate)" number on /admin, Today stays 0; on, Resend adds its own invisible image to every email from that domain (to renters and agents alike), and the Privacy sentences in `docs/policy-draft-2026-12-29.md`, point 3, must be live first. Recommended: leave it off. Whether it is off today: not checked. |
| Resend webhook events (Resend dashboard, Webhooks, the one webhook that points at `/api/inbound-email`) | For the "Delivered" number on /admin, Today the webhook must also send `email.delivered` (and `email.opened` if open tracking is on). Today it sends `email.received`, `email.bounced` and `email.complained`. Adding an event type is a click in Resend, yours. Without it "Delivered" stays 0 and nothing else changes. |
| `LINK_SIGNING_SECRET`, `VERIFY_HASH_SECRET` | Keys for the signed links in emails. Whether they are set: not checked. Never change one casually: links already in inboxes stop working. |

## 4. When something breaks

Rule for all of these: if a screen asks for a code, a password or a
confirmation, that click is yours. Do not look for a way around it.

| What you see | First check | Usual cause | Off switch |
|---|---|---|---|
| **The site is down or blank** | Vercel, Deployments. Is the top Production row "Ready"? Does Vercel show the project as paused? | A bad deploy, or the free plan paused the site for going over a limit | Undo the last change (section 5). A failed build does not replace the site: the last "Ready" one keeps serving. |
| **Sign-in says "Failed to fetch"** | Supabase dashboard, the Cuna project. Does it say "Paused" or "Restoring"? | The free database went to sleep. Not a code bug. | Click **Restore project** and wait a few minutes. Then check why the daily job's keepalive did not run (section 2b). |
| **Emails are not arriving** | Resend, **Emails** (was it sent, delivered, bounced?) and **Usage** (how many today?) | The free plan's 100 a day was reached; or `INQUIRY_TEST_RECIPIENT` is set, so mail goes to the test inbox; or the daily job's digest failed | Alert emails: `ALERT_EMAILS_ENABLED`. Availability emails: `LISTING_FRESHNESS_ENABLED`. Replies by email: the two `MESSAGING_REPLY_BY_EMAIL` switches. Tour-request emails have no switch. |
| **Sign-up confirmation emails are not arriving** | Supabase, Authentication, Rate Limits, and Resend, Usage | Supabase's own hourly email limit (the vendor page says 30 an hour by default; your setting: not checked), or Resend's daily limit | None. Raise the limit once Resend is paid. |
| **Ask Cuna says it is paused** | /admin, **AI**. Does it say "Paused: the daily cap was reached"? | The day's cap was spent. It comes back by itself at midnight New York time. | To stop the spend entirely: `AI_CHAT_ENABLED` and `VITE_CHAT_ENABLED` off (the older search boxes come back), or `AI_ENABLED` and `VITE_AI_ENABLED` off (every AI part goes; search and filters work as before). |
| **Ask Cuna answers with an error, not paused** | /admin, **AI**, **Run health check**. Read "Model key" and "Fast model / Smart model". | "Rejected by the provider" or "Missing": the key or the Anthropic account's own limit. The account's tier and monthly limit: not checked. | Same two switches as above |
| **Phone codes stopped** | /admin, **Phone**. Does it say "Paused today"? | The daily cost cap was reached. It resumes at midnight New York time. | `PHONE_VERIFY_ENABLED` and `VITE_PHONE_VERIFY_ENABLED` off. Profile goes back to a plain optional phone field. |
| **A bad listing, or a report on one** | /admin, **Reports** or **Flags**. Open the listing and read it. | A wrong price, copied photos, a fee not disclosed, wording about who may live there | See "Taking a listing down" below |
| **A report on a conversation** | /admin, **Messages**. You see names, the reason and counts, never the text. | | Resolve with a note. There is no admin button yet to close a conversation or suspend an account. |
| **An agent is waiting for approval** | /admin, **Review**, "Waiting" | They asked for a person to check them | **Approve** or **Refuse**. You get an email, "Cuna: someone is waiting for review" (or "Cuna: 3 accounts are waiting for review"), at the address in `VERIFY_ADMIN_EMAIL` (team@hellocuna.com when unset; the test inbox when `INQUIRY_TEST_RECIPIENT` is set). It is sent once, with no retry, so still look at the tab each morning. No such email has been seen arriving yet: not checked. |
| **A Production deploy failed and its build log says `BUILD STOPPED`** | Supabase dashboard: does the project say "Paused" or "Restoring"? | The database was asleep when the build ran, so the neighborhood pages could not be written. The build stops on purpose so a half-empty site never goes live. | **Restore project**, wait a few minutes, then Vercel, Deployments, the failed row, "...", **Redeploy**. The old site stayed up the whole time. This also stops a redeploy after flipping a switch, and a revert PR, until the database is awake. Instant Rollback (section 5) does not build, so it still works. |
| **The daily job failed or is missing** | Section 2b | | Each stage has its own switch (the table in section 3) |
| **A change you just shipped broke something** | Section 5, "How to undo a change" | | Revert, or roll back in Vercel |

**Taking a listing down.** /admin has no "take this listing down" button
today. Your options, mildest first:

1. Write to the poster and ask them to fix or remove it. Their email
   address is on their card in /admin, **Verified**. Mark the report
   resolved with a note saying what you did.
2. /admin, **Verified**, find the poster, **Revoke verification**. They cannot
   publish again until you approve them. Whether this also hides a listing
   that is already live: not checked.
3. A one-line change in the Supabase SQL editor that sets that one listing to
   Off-market. Ask Claude to write it for the exact listing and to test it first
   in a test tab that undoes itself (section 6). Pressing **Run** is your click. Never
   delete a listing this way: other people's saves and requests point at it.

**Search engines and link previews.** Three committed files and one live
answer: `/robots.txt`, `/sitemap.xml` (a list of the two real sitemaps),
`/sitemap-pages.xml` (written by each build) and `/sitemap-listings.xml`
(read from the database, Active and In contract homes only; a search engine
may see a home up to an hour late). A listing link pasted into iMessage,
WhatsApp or Slack shows the address, price and first photo; a listing that
was taken down can keep its preview for up to 5 minutes. Once, after this
ships: Google Search Console, **Sitemaps**, submit
`https://hellocuna.com/sitemap.xml`. None of this has been seen working on
Vercel yet: not checked.

**A draft listing before approval.** An agent who is not verified yet can
fill in Post a listing as a draft. It is kept in their own browser only
(text and photos), never in the database, so you will not see it in /admin
or Supabase and cannot recover it for them. It goes when they post it, press
Start over, sign out, or after 30 days. If someone writes that their draft
is gone, that is why; nothing on Cuna's side can bring it back.

## 5. How a change reaches the site, and how to undo one

Every change goes: a branch, a pull request (PR), a merge, a deploy. Nothing
is ever edited straight on `main`, because every push to `main` goes live.

The seven steps, and who does each. Usually Claude does 1 to 4, shows you
the diff at step 2 and waits for your yes. Steps 5 to 7 are yours.

| Step | What | Who |
|---|---|---|
| 1 | Make a new branch | Claude |
| 2 | Show exactly what changed | Claude shows, you read |
| 3 | Choose the files and save them (a commit) | Claude |
| 4 | Send the branch to GitHub | Claude |
| 5 | Test the preview | You |
| 6 | Open the PR and merge | You. Merging is your decision and nobody else's. |
| 7 | Watch the deploy | You |

Steps 1 to 4 as commands, typed in Terminal, in case you want to see or do
them. This example is a wording change to the Help page on a branch called
`fix/help-wording`; use your own branch name and file:

```
cd ~/Desktop/CUNA
git status                              # where am I, and what changed
git checkout -b fix/help-wording        # 1. a new branch (the name starts with fix/, feature/, chore/ or refactor/)
git diff                                # 2. show exactly what changed, before saving it
git add src/pages/Help.jsx              # 3. choose the files, by name (never the cuna-security folder)
git commit -m "Help page: clearer wording about fees"
git push -u origin fix/help-wording     # 4. send the branch to GitHub
```

`git status` lists the changed files by name; those names are what goes
after `git add`, one `git add` line per file.

Then:

5. **Test the preview.** Vercel, Deployments: a row for your branch appears.
   Wait for "Ready", open its preview address, and try the change there.
6. **Open the PR and merge.** Open the `cuna` repository on github.com (signed
   in; `git remote get-url origin` in Terminal prints its address). Just after
   a push it shows a yellow bar with **Compare & pull request**: click it. If
   there is no yellow bar: **Pull requests**, **New pull request**, set
   "compare" to your branch, **Create pull request**. Then **Create pull
   request**, **Squash and merge**, **Confirm**.
7. **Watch the deploy.** Vercel, Deployments: a new Production row. Wait for
   "Ready". If it fails and the build log says `BUILD STOPPED`, the database
   was asleep: see section 4.

**Confirm the live commit before trusting any test.**

```
git fetch origin
git log -1 --format=%h origin/main      # the short code of the newest commit on main
```

The top Production row in Vercel must say "Ready" AND show that same short
code. "Building" or "Queued" means you are still looking at the previous
version. Then hard-reload the page (Cmd+Shift+R). If the codes do not match,
the test proves nothing: wait and test again.

**How to undo a change (a revert PR).**

1. GitHub, **Pull requests**, **Closed**, open the PR that caused the trouble.
2. Near the bottom, click **Revert**. GitHub makes a new PR that undoes it.
3. **Create pull request**, **Squash and merge**, **Confirm**.
4. Vercel, Deployments: wait for "Ready", check the short code, hard-reload.

A revert PR is a deploy like any other, so it needs the database awake
(section 4, `BUILD STOPPED`).

Faster, when the site is down right now: Vercel, Deployments, the last good
Production row, "...", **Instant Rollback**. It puts the old version back in
seconds. Then still do the revert PR, or the next merge brings the problem
back. (How far back the free plan lets you go: not checked.)

A revert does NOT undo a database script. Each script has its own
`-rollback.sql` next to it in `cuna-security/`, and running it is your click.

Never delete a branch whose name starts with `backup/`.

## 6. The database scripts

The scripts live in `~/Desktop/CUNA/cuna-security/` on your Mac. That folder
is private and is never put in git. The rule for every one: a fresh backup
first, then a test in a NEW SQL editor tab that ends in rollback, then the
real script. **Pressing Run is always your click.** Never press Run on a
rollback tab, and never run an applied script a second time.

What the rollback test proves, and its limit: it shows what each kind of
account can do under the database's rules. It does not show what the live
site does. That needs the smoke checklist after the deploy.

| Script | State | What it is |
|---|---|---|
| 33 to 47 | Applied in earlier rounds; the live site depends on them. Not re-checked here. | Listing status, saved alerts, search, sales, broker tools |
| 49, 50 | APPLIED (2026-11-17 and 11-18). Do not re-run. | AI usage log, cache, the daily allowance |
| 52 | APPLIED 2026-11-30. Do not re-run. | Saved Ask Cuna chats |
| 53, 54, 55 | APPLIED. Do not re-run. | Messaging, one-email-per-burst, phone verification |
| 56 | APPLIED 2026-12-13. Do not re-run. | Sign-up without a phone |
| 60 | APPLIED 2026-12-17. Do not re-run. | Agent verification |
| 63 | APPLIED 2026-12-18. Do not re-run. | Six indexes for speed |
| 64 | APPLIED 2026-12-18. Do not re-run. | The numbers on /admin Today (`admin_today()`) |
| 65 | APPLIED 2026-12-18. Do not re-run. | A record of each daily job run (`job_runs`) |
| 57 | WRITTEN, NOT APPLIED. Waiting for your Run click. | Messaging agents of homes found on the web. Keep its switches off until it is in. |
| 58 | WRITTEN, NOT APPLIED. Waiting for your Run click. | Delete my account. Apply before switching `VITE_ACCOUNT_DELETE_ENABLED` on. |
| 69 | WRITTEN 2026-12-25, NOT APPLIED, never run (there is no database on the machine that wrote it). Waiting for your Run click. | "Add your photos": one table (`outside_claims`) and six functions. Additive only. Apply AFTER 57. Order: `69-claim-listing-test.sql` in a new tab (ends in rollback, every line PASS), then `69-claim-listing.sql`, then `69-claim-listing-verify.sql`, and only then the two `OUTSIDE_CLAIM` switches. Undo: switches off, redeploy, then `69-claim-listing-rollback.sql`. |
| 74 | WRITTEN 2026-12-29, NOT APPLIED, never run (there is no database on the machine that wrote it). Waiting for your Run click. | The daily email limit and lead tracking: two tables (`email_log`, `email_budget_state`) and eight functions. Additive only. Depends on nothing but `profiles`, so it does not need 57 or 69. The files are in the repository folder `sql/`; copy the four to `cuna-security/` first. Order: `74-email-budget-and-tracking-test.sql` in a new tab (ends in rollback, every line PASS), then `74-email-budget-and-tracking.sql` (last result says `cuna74applied`), then `74-email-budget-and-tracking-verify.sql`, and only then `EMAIL_BUDGET_ENABLED`. Undo: set `EMAIL_BUDGET_ENABLED` to `false` (do not delete it), redeploy, let one daily job run (it sends what is still held and holds nothing new), check /admin, Today says "Held for tomorrow: 0", then `74-email-budget-and-tracking-rollback.sql`. Only after that may the setting be deleted: with it deleted the daily job does not look for held email. The whole round is in `docs/round-2026-12-29.md`. |
| 59 | WRITTEN, NOT RUN. Needs a fresh backup first. | Removes every test account but the admin (4 of 5 accounts, and the one test listing) |
| 61 | WRITTEN, NOT APPLIED. Comes after the work-email flags and the license re-check. | Hardens agent verification; `61-verify-switch.sql` goes with it |
| 62 | A read-only check, not a change | Confirms what signed-out visitors may read |
| 70 | WRITTEN, NOT APPLIED, AND NEVER RUN ANYWHERE. Waiting for your Run click. | Brokerage invitations that need a yes, handing a team over, more listing agents on a listing. Additive: 3 tables, 26 functions, 1 trigger on `brokerage_members`. No switch: the site notices by itself once it is in. |
| 71 | WRITTEN, NOT APPLIED, never run. Needs your explicit yes: it is NOT additive. | Takes away one permission: signed-in people can no longer call the old `brokerage_add_member()`, which adds an agent to a team without asking them. Run right after 70. |

**Scripts 70 and 71, in order.** They depend only on 46 and 60 (both
applied). The files are `70-brokerage-invites-colisting*.sql` and
`71-close-add-member*.sql`. Merge the app code first: Privacy and Terms
already describe invitations, and they ship with it.

1. A fresh backup.
2. In a NEW SQL editor tab, run `70-brokerage-invites-colisting-test.sql`. It
   ends in rollback and shows its report as an error message. Read it: 223
   checks, every line PASS (one line starts with INFO and is not a check).
   This test has never been run, so a FAIL may be a mistake in the test
   itself. Stop and ask before going on.
3. In a NEW tab, run `70-brokerage-invites-colisting.sql` (one script). The
   last result says `cuna70applied`, 3 tables, 26 functions, 1 trigger.
4. In a NEW tab, run `70-brokerage-invites-colisting-verify.sql` (read-only)
   and compare with the list at its top.
5. Reload hellocuna.com. Team now says "Invite an agent". Nothing to deploy
   and no switch to set. A tab that was open before may take up to ten
   minutes to notice.
6. Then 71, with your yes: in a NEW tab run `71-close-add-member-test.sql`
   (9 checks, ends in rollback), then in a NEW tab `71-close-add-member.sql`.
   The last result says `cuna71applied` and
   `signed_in_may_add_without_asking` false. Until 71 runs, someone who
   knows the database can still put a verified agent on their team without
   a yes.
7. To undo 71: the one `grant` line in its header. To undo 70:
   `70-brokerage-invites-colisting-rollback.sql` (undo 71 too, or the old
   Team page cannot add anyone). Open invitations and listing agents are
   lost; teams, and a team that was already handed over, stay as they are.

Not built: a daily step that clears the typed address of an invitation
nobody answered. Today that happens 30 days after the link runs out, the
next time anyone on the site makes, opens or answers an invitation.

Other packages in `docs/readiness-plan-2026-12.md` may hand over more small
scripts (indexes, the Today numbers, the Ask Cuna visitor pool). Each arrives
with its own test file and waits for your Run click the same way.

**Backups.**

- The free Supabase plan makes NO automatic backups. The only copies are the
  ones made by hand before each database change.
- They are in `~/Desktop/CUNA/cuna-security/backups/<date>/backup-all.json`.
  The newest is `2026-12-17` (41 groups, 5 accounts).
- They exist on one Mac. A second, encrypted copy somewhere else is an open
  decision. Never the git repository.
- Stored photos are files, not database rows. Whether any backup includes
  them: not checked. Assume not.
- Supabase Pro ($25 a month) adds automatic daily backups kept 7 days and a
  database that never pauses. `docs/readiness-plan-2026-12.md` recommends it
  before the first real agents post.
- Restoring from a hand-made backup has never been tried. Not checked.

## 7. The paid services

Limits are from the vendor pages read on 2026-12-13 and 2026-12-17, as
recorded in the plan. Check the vendor's page before relying on a number.

| Service | What it does for Cuna | Plan today | The free limit | The sign it has been hit |
|---|---|---|---|---|
| Vercel | Hosts the site and the server functions, runs the daily job | Hobby (free). Its terms say personal or non-commercial use; Pro is $20 a month. | 12 server functions (Cuna uses exactly 12). Logs kept about 1 hour. The daily job once a day only. Visitor counting free to 50,000 page views a month (not switched on). | A deploy refused for a 13th function. Or the whole site paused for going over, usually for 30 days. |
| Supabase | Database, sign-in, photo storage | Free. Pro is $25 a month. | 500 MB database, 1 GB of stored photos, 5 GB of downloads a month (plus 5 GB cached). Pauses after about a week with no activity. No backups. | "Failed to fetch" on sign-in (paused). Photos stop loading, or uploads are refused. An email from Supabase about usage. |
| Resend | Sends every email; receives replies by email | Not checked. The notes say the 3-domain limit was reached, so it may already be paid. Look before paying twice. Pro is $20 a month. | 100 emails a day and 3,000 a month, counting received ones; 3 domains. Over the limit, emails are refused and not retried. | The log line "the email provider says its daily quota is used up". Sign-up confirmations stop. Resend, Usage shows 100. |
| Anthropic | Ask Cuna and the other AI helpers | Pay as you go. Tier and monthly limit: not checked. | No free limit. Cuna's own cap is $20 a day (about $600 a month at most). The audit says the entry tier stops at $500 a month. | /admin, AI says "Paused" (Cuna's cap), or the health check says the key was rejected (Anthropic's own limit). |
| Twilio | Text-message codes for phone verification | Pay per code | No free limit. Cuna's own cap is $5 a day, estimated. Its four safety settings: not checked. | /admin, Phone says "Paused today". |
| Mapbox | The maps | Not checked | Not checked. Whether the token is limited to hellocuna.com: not checked. | Maps stop drawing. |
| NYC Open Data | Recorded sales and license lookups | Free | Not checked | The Market page or recorded sales show nothing; license checks time out. |
| GitHub | Holds the code and the pull requests | Free | Not checked | |
| GoDaddy | The hellocuna.com domain and its DNS records | Paid yearly | | A renewal email. If the domain lapses, the site and all email stop. |

Resend may also pause an account above 4% bounced emails or 0.08% spam
complaints.

All three upgrades together are about $65 a month (Vercel $20, Supabase $25,
Resend $20), plus usage.

## 8. Weekly and monthly

**Weekly (15 minutes)**

1. /admin: Review, Reports, Flags and Messages are all empty or dealt with.
2. /admin, AI: set the days to 7. Is the cost by day about what you expect?
3. /admin, Phone: no "Paused today" this week.
4. Resend, Usage: the busiest day's count. At 50 or more a day, plan the upgrade.
5. Vercel, Usage: nothing close to its limit.
6. Supabase, the project's usage page: database size, stored photos, downloads.
7. Open hellocuna.com signed out on your phone: the front page loads, a search
   opens, a listing opens.
8. Read team@hellocuna.com.

**Monthly (30 minutes)**

1. Make a fresh database backup (ask Claude for the backup tab; Run is your
   click) and confirm the new dated folder exists in `cuna-security/backups/`.
   Copy it to your second, encrypted place once you have chosen one.
2. Read the real invoices: Anthropic, Twilio, Resend, Vercel, Supabase. The
   figures in /admin are estimates; the invoice is the truth.
3. Vercel, Settings, Environment Variables: read the Production list against
   the table in section 3. Fix this page if they differ.
4. GitHub: no pull request left open by accident; no `backup/` branch deleted.
5. Check the domain's renewal date in GoDaddy.
6. Read the "Yours, in this order" list at the top of
   `docs/launch-build-progress.md` and do the next item.

One dated task: Supabase is retiring its old keys "in early 2027". The steps
are under "Supabase keys" in `docs/launch-build-progress.md`. Target: January
2027, as its own small task.

## 9. Things this page could not check

Live flag values in Vercel. The Resend plan. The Anthropic tier and monthly
limit. The Supabase sign-in email limit and whether "Confirm email" is on.
Whether `INQUIRY_TEST_RECIPIENT`, `LINK_SIGNING_SECRET` and
`VERIFY_HASH_SECRET` are set in Production. Twilio's safety settings. The
Mapbox plan and token limits. Whether any backup holds the photos, and whether
a restore works. Whether revoking a poster hides their live listings. How far
back Vercel's free plan can roll back. Whether an uptime monitor or Google
Search Console is set up. Whether `VERIFY_ADMIN_EMAIL` and `CRON_SECRET` are
set, and whether the "waiting for review" email arrives. Whether link
previews, the listings sitemap and the noindex header behave on Vercel as
written (section 4, "Search engines and link previews").

When one of these is checked, replace "not checked" above with the answer and
the date.
