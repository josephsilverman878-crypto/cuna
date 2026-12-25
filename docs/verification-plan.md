# Cuna's verification plan

Written 2026-12-18 for Joseph. Plain English first, details after.

This file says what Cuna checks today about agents, brokerages, owners,
listings and renters, what is built but switched off, and what to build
next. The full design is `docs/verification-design.md`; what was actually
built for agents is `docs/verification-build-contract.md` (where the two
differ, the contract is what the code does). This plan does not replace
either. It puts them in order and adds the next stage.

Nothing in this file has been switched on or run. The SQL for the next
stage is a draft in the private `cuna-security/` folder:
`66-trust-draft.sql` and its test `66-trust-draft-test.sql`. Neither has
been run.

---

## What you need to do

In this order. Each step is yours; nothing here happens by itself.

1. **Brokerage email domains.** In /admin, open **Review**, then
   "Brokerage email domains". Add the domains of firms you have checked
   yourself (the firm's own website and its State record). Until you add
   one, every agent is checked by a person (you).
2. **Work-email shortcut.** After step 1, in Vercel (Production) set
   `POSTER_WORK_EMAIL_ENABLED=true` and `VITE_POSTER_WORK_EMAIL_ENABLED=true`,
   then redeploy.
3. **Daily license re-check, practice run.** In Vercel set
   `LICENSE_RECHECK_ENABLED=true` and leave `LICENSE_RECHECK_DRY_RUN` unset
   (unset means practice run: it counts, it changes nothing). Redeploy.
   Read the daily job's `license_recheck` counts for a week.
4. **Script 61** (locks the license and brokerage fields so a verified
   agent cannot retype them). After steps 1 to 3: take a backup, run
   `61-verify-harden-test.sql` in a NEW SQL tab (it ends in rollback), then
   `61-verify-harden.sql`, then `61-verify-harden-verify.sql`, then
   `61-verify-switch.sql`. You click Run each time.
5. **Two switches to confirm in Vercel.** `LISTING_FRESHNESS_ENABLED` (the
   notes say on since 2026-12-13, CLAUDE.md says off; look and decide) and
   `VITE_APPLICATIONS_ENABLED` (the renter application; its state is not
   recorded anywhere).
6. **Wording.** Read the "What a renter is told" table below and say yes or
   change it. Put the lawyer points at the end of this file in front of
   your New York lawyer before stage 3 goes live.
7. **Stage 3** (photos, "I am authorized to advertise this home", office
   line, owner proof). When the app code is ready: backup, run
   `66-trust-draft-test.sql` and read every line PASS, then apply 66. A
   rollback and a verify script for 66 must be written first.

---

## 1. The idea

Cuna checks people against public records and first-hand proof, says
exactly what it checked, and never claims more. Four rules run through
everything below:

- **One claim, one proof.** Every word a renter sees ("Licensed agent",
  "Verified") is something the database can prove, with a date and a
  source. A statement the poster made is labeled as theirs.
- **Fail closed.** When a check cannot run, nothing new is verified and
  nothing new goes live.
- **Free.** Nobody pays to be checked or to post. Cuna pays for any paid
  check.
- **A person for the risky cases.** Owners, name mismatches, disputes and
  first claims go to a person at Cuna, and every decision is recorded.

What Cuna never does: credit reports, criminal or eviction searches, Social
Security numbers, or building a file on someone from news or social media.
The State already vets an agent before granting a license; the active
license is the background check. Cuna never prints "background checked",
"vetted", "trusted" or "guaranteed".

---

## 2. What Cuna does today

### 2.1 Agents (on since 2026-12-17)

Switch: `POSTER_VERIFY_ENABLED` and `VITE_POSTER_VERIFY_ENABLED`. Script 60
is applied.

- **Sign-up at /register/pro** asks for the New York license number. The
  page reads the State's public record (data.ny.gov dataset `yg7h-zjbf`) and
  shows "Is this you?" with the name, license type and brokerage. That
  preview proves nothing; it only catches typos.
- **/get-verified** re-reads the State record on the server
  (`api/verify.js`, action `license_claim`). Level 1 means the license is on
  the State's active list under the account's name. An office license, a
  salesperson with no brokerage, or a number not on the list is refused,
  and nothing is stored.
- **Level 2** ties the license to the person at the keyboard. Two proofs
  are built: an email at the brokerage's own domain that carries the
  agent's surname (switched off, see 3.1), or a person at Cuna approving
  in /admin, Review. Only level 2 can publish.
- **One license, one account; one mailbox, one account.** Addresses and
  codes are stored only as keyed hashes.
- **Renters see** a "Licensed agent" pill on the listing's "Listed by" card
  and the agent page. Its sheet says the State's active list shows the
  license, when Cuna last saw it there, how the person was confirmed, the
  license type and brokerage from the State's record, the last four
  characters of the license number, and a caution: "This is not a
  guarantee. See a home in person before you pay anything."
- **Every decision** is written to `verification_events` (codes and public
  State fields only, never an address or a code).
- **/admin, Review** shows each waiting account with the State's name and
  record, whether the names match, whether the email is at a firm on file,
  and the email-domain hints from `src/lib/emailDomainCheck.js` (free mail
  is flagged; information only, a person still decides).

### 2.2 Brokerages

- The State record gives each agent's brokerage name. Cuna shows that
  name, not what the agent typed, once the agent is at level 2.
- `dos_firm_domains` pairs an email domain with a firm name exactly as the
  State writes it. It ships empty; you add rows in /admin.
- National franchise domains and free mail never count as a firm domain.
- The older "Team" feature (`src/lib/teams.js`) is free text and is never a
  source for any badge. It has a known hole (see 4.7).
- Written 2026-12-25, not applied (script 70, see 4.7): the team's owner
  invites and the invited agent must accept; the team can be handed to a
  member with a broker license; Team shows each member's license type and
  tells the owner whether the State's record names the brokerage.
  Information only. Still no badge reads it.

### 2.3 Owners and landlords

- An owner signs up at /register/pro as "Owner or property manager" and is
  checked by a person at Cuna through the same Review queue. They get no
  pill.
- On Profile an owner may give the address of the building they own.
  /admin compares the owner name in the city's PLUTO records with the
  account name (`src/lib/ownerCheck.js`). That comparison is a hint for
  you; it approves nobody.
- Gap: nothing ties an approved owner to the buildings they post. An
  approved owner can list any address. Stage 3 starts closing this.

### 2.4 Listings

- **Only a verified poster can publish.** A database trigger enforces it,
  not only the screen.
- **The address is looked up** in the city's geocoder; the listing stores
  its tax lot (BBL) and map point.
- **One live listing per address line.** A unique index refuses a second
  Active or In-contract listing with the same address text (script 46).
  The form warns first. Gap: it compares text, so "Apt 4B" and "#4B" are
  different homes to it.
- **Automatic flags** (script 46): a rent under half the median of five or
  more similar live homes nearby, and a photo reused from another poster.
  Flags go to /admin.
- **Reports** from renters: not available, wrong price, wrong address,
  duplicate, scam, discriminatory, other.
- **The Verified chip** comes only from `listings_verified()`: an approved
  poster, a live listing, a matched address, no open flag and no open
  report. The browser never decides it, and a home from another website
  never shows it.
- **Fees (FARE Act).** The listing page shows every fee and a "Total due at
  signing" line. There is no tenant-paid broker fee field and there never
  will be.
- **Fair housing.** Listing text and every assistant answer go through the
  fair-housing scan.
- **"Is this still available?"** (`LISTING_FRESHNESS_ENABLED`): every 14
  days the poster gets signed Yes and No links; no answer in 4 days takes
  the listing off the market. See step 5 of the to-do list about whether it
  is on.
- **Days on Cuna.** The database sets `listed_at` itself; the browser
  cannot. Gap: today any return to market after Off-market, Rented or
  De-listed restarts the count (script 33). The 30-day rule in the design
  is not built.

### 2.5 Renters

- **Confirmed email.** Needed to send a message (script 53) and for a
  verified agent's work-email step.
- **Verified phone** (on since 2026-12-15): optional, private. A number
  reaches a poster only when the renter shares it in a conversation or
  turns on show_phone for a tour request. No badge anywhere tells another
  person a phone is verified.
- **The four sharing toggles** decide what a poster sees with a tour
  request: show_phone, show_move_in, show_pets, show_credit. The request
  stores a snapshot of what was shared at that moment.
- **One reusable application** (script 47, behind
  `VITE_APPLICATIONS_ENABLED`): employer, job title, income as an amount,
  move-in date, references and up to five documents, private to the
  renter, shared one tour request at a time. No SSN, no bank or card
  numbers, no source of income.

---

## 3. Built, switched off

| What | Switch | Before switching on |
|---|---|---|
| Work-email shortcut for agents | `POSTER_WORK_EMAIL_ENABLED` and `VITE_POSTER_WORK_EMAIL_ENABLED` (Vercel, Production, then redeploy) | Add brokerage domains in /admin first, or nobody passes by email |
| Daily license re-check | `LICENSE_RECHECK_ENABLED=true`. Practice run until `LICENSE_RECHECK_DRY_RUN=false` | Watch a week of practice counts. Even when live it never pauses, emails or un-verifies anyone in this build |
| Lock on license and brokerage fields | Script 61, then `61-verify-switch.sql` (database switch `verification_settings.verify_on`) | After the two rows above. Order is in `docs/verification-build-contract.md` section 10 |
| Verified phone before a NEW listing | `VITE_POSTER_PHONE_REQUIRED` (browser check only) | Works only while phone verification is on |
| Renter application | `VITE_APPLICATIONS_ENABLED` | Script 47 is applied; state of the switch not recorded |

### 3.1 Notes

- With the work-email flag off, every agent goes to "Have a person at Cuna
  check". That is safe, just slower for you.
- Until 61 is applied, a verified agent can still retype license and
  brokerage fields through the API. The pill does not read them, but the
  old `agent_public()` still returns them, and the agent page falls back to
  the typed brokerage when there is no pill. A small code change should hide
  the typed brokerage while verification is on (audit finding "Script 61 is
  not applied").

---

## 4. What to build next

Each item says what it is for, what the renter sees, and the SQL it needs.
Items 4.1 to 4.4 are stage 3; their SQL is the draft
`cuna-security/66-trust-draft.sql` (additive: new columns, one table, two
Storage buckets, nine policies, eight functions; no existing row changed).
Items 4.5 onward need SQL that changes existing rules, so each gets its own
script later; none is written.

### 4.1 Agent profile photo

**Why.** Every agent shows two initials. A real face is the quickest
"this is a real person" signal, and nothing in the app writes a photo
today.

**How.** "Profile photo" on Profile's "Your public page" card. The file
goes to a public `avatars` bucket, in the agent's own folder. Only posters
can upload, only into their own folder, and a file is never overwritten in
place (a new photo is a new file). The page shows the photo only from
`profiles.avatar_path` (a file in Cuna's own storage, checked by the
database to be in the person's own folder), never from the old free-text
`avatar_url`.

**Shown** only for verified posters, through `poster_trust()`.

**Also.** "Delete my account" must learn the third bucket (files first,
the account last). Add "Add a photo" to the verified agent's checklist.

**SQL (66).** `profiles.avatar_path` with a check that it is in the
owner's folder; `grant update (avatar_path)`; bucket `avatars` (public,
2 MB, JPEG/PNG/WebP); three Storage policies (add, see, remove own files);
`poster_trust(ids)`.

### 4.2 "I am authorized to advertise this home"

**Why.** New York expects an owner's permission before a home is
advertised. A required statement at publish is the main lever against
homes copied from other sites, and it decides fairly between two agents
listing the same home.

**How.** One required choice on the last step of Post and Edit (and one
column in the CSV):

- **Exclusive.** "My brokerage has an exclusive agreement for this home."
- **Open listing.** "The owner or their manager allowed my brokerage to
  advertise this home."
- **I own or manage it.** Owner accounts only.

Under it: "New York requires the owner's permission before a home is
advertised. Cuna may ask to see it." The database stamps the time; the
browser cannot set or backdate it. An owner account can only choose the
third; an agent can never choose it.

**Shown.** "Listed as: Exclusive" on the listing page, as the poster's own
statement. Never "authorization checked". An "Exclusive" chip is a fact
about the home, so it may go in `src/lib/listingChips.js`.

**Backing.** If the owner or another brokerage says a listing is not
authorized, a person looks first. The listing pauses at once only when the
complaint comes with proof. A false statement counts against the poster.

**Also.** Add the rule to `POSTING_RULES` in `api/_ai-help.js`.

**SQL (66).** `listings.listing_authority` (exclusive, open, owner) and
`listings.authority_attested_at`, with a trigger that sets the time.
Nothing requires the choice yet, so posting works as today. Making it
required at publish is 4.5.

### 4.3 The brokerage office line

**Why.** New York advertising rules (19 NYCRR 175.25, for counsel to
confirm) expect a licensee's ad to name the brokerage and give a way to
reach it. A real office line also reads as legitimate to renters.

**How.**

- **Office address:** taken from the State's license record by the server
  after a license check, and shown as "Office on the State record". The
  State notes this address may not be a walk-in office, so the wording says
  where it came from.
- **Office phone:** typed by the agent (the brokerage's main line, not
  their mobile), stored as +1XXXXXXXXXX, and shown as "Office phone (from
  the agent)". It is never shown as checked.

**Shown** under "Listed by" on the listing page and on the agent page, for
verified posters only, through `poster_trust()`.

**SQL (66).** `profiles.office_phone` with a format check and an update
grant; `poster_verification.dos_business_address` written only by the
server through `verify_office_store()`. The server code in
`api/_verify-store.js` must call it after `verify_license_store`.

### 4.4 Owners and landlords prove each building

**Why.** The owner track is the cheapest way in for a rental scam. An ID
check alone would mislead: it proves who someone is, not that they own the
home. Cuna checks the link between the person and the building.

**How.**

1. On Profile, an owner adds a building: the address (looked up to its
   tax lot), an optional unit, "I own it" or "I manage it for the owner",
   and one document. Accepted: a deed or tax bill with their own name on
   it, a utility or insurance bill for the building in their name, the
   building's HPD registration naming them, an LLC paper naming them, or a
   management agreement signed by the owner.
2. The file goes to a private `owner-proofs` bucket in their own folder.
   Only they and an admin can open it.
3. In /admin, a new "Buildings" part of Review shows each waiting proof:
   the account, the address, the tax lot, whether it matches the building
   on their Profile, the PLUTO owner name (from `ownerCheck.js`), and the
   file. You choose Approve or Refuse (with a reason: name not on the
   document, not this building, unreadable, not accepted, other). The owner
   is emailed the result.
4. Promise on the page: "A person at Cuna checks it, usually within 2
   business days."

Limits so it cannot be abused: at most 5 waiting and 10 sent a day per
account; one waiting proof per building; the owner cannot change or delete
a sent proof or set its result; an admin cannot decide their own.

Approving a building does not verify the account; that stays the Review
queue's Approve. Later (4.5) an owner may publish only at approved
buildings.

**Shown.** On an owner's listing at an approved building: "Owner. Cuna
checked a document for this building." It never says "Licensed", and it is
never the same wording as the agent pill.

**Delete my account** must learn this bucket too. Files should be removed
30 days after a decision (a later daily-job step).

**SQL (66).** Table `owner_proof_submissions` (owner may add rows with
chosen columns and read their own; nothing else), bucket `owner-proofs`
(private, 10 MB, PDF/JPEG/PNG), four Storage policies (owner adds, sees and
removes own files; admin sees all), `admin_owner_proofs(status)`,
`admin_owner_proof_decide(id, decision, reason)` (admins only, writes an
audit row), and `listings_owner_confirmed(ids)` for the listing line.

### 4.5 Make the new steps count (later script, not written)

Changes existing rules, so it needs its own script, test and rollback:

- The publish trigger (`require_verified_poster()`) also requires a
  `listing_authority` on any listing going Active, once the form has
  shipped for a while.
- An owner's listing may go Active only at a building approved for them
  (same tax lot; for a condo unit, that unit).
- An owner's first listing is held for a person's look.

### 4.6 One record per home and an honest days count (later script, not written)

**Why.** Relisting a home to look new, or posting a second copy of it,
misleads renters. One record per home keeps the count and the history
honest.

**How.**

- **Days on Cuna:** change the timestamp trigger from script 33 so that a
  home back on the market within 30 days keeps its original `listed_at`.
  After 30 days off the market it starts again, and the checks run again.
- **One record:** move the duplicate rule from the address text to the tax
  lot plus a cleaned unit key ("Apt 4B", "#4-B" and "4B." all become
  `4B`). The same poster is sent to their existing listing to bring it
  back. Another poster's copy is held for a person. A new listing for a
  home that was live on Cuna in the last 30 days carries the old `listed_at`.
- **History on the listing page:** listed, price changes, off market, back
  on, all from `listing_events` (written by triggers, never by the
  browser).

**SQL needed.** A `unit_key` column filled by a trigger, a unique index on
(tax lot, unit key, rent or sale) among live listings replacing the text
index, and a new body for `listings_status_timestamps()`. Not additive.

### 4.7 Brokerages as real records (later)

- A firm record keyed on the State's firm name, with a named broker of
  record whose own State license is a firm-type license, approved once by
  a person who called the firm's published number.
- A firm's broker of record or manager can confirm "Yes, this is our
  agent" (a third proof, and a "Brokerage confirmed" line).
- The team hole: today a team owner can add any verified agent without
  their yes and edit their listings. Fix: drop the "Brokerage owners update
  team listings" policy, replace it with a function that changes status
  only, and add an accept step for the invited agent. Ship both together.
  **Partly done 2026-12-25 (script 70, a draft, not applied; app code on
  branch feature/brokerage-invites-colisting):** the accept step is built
  (an invitation, by link for someone not on Cuna, and it never verifies
  anyone; opened by an account with another email, it waits for the
  inviter's confirmation), and the app stops calling the old add function
  once 70 is in. The old `brokerage_add_member()` is closed by a second
  draft, `71-close-add-member.sql` (not additive: it removes a permission,
  so it needs an explicit yes). NOT done: the policy that lets the team's
  owner edit a member's listing is still there. That needs a later,
  non-additive script.
- **Done in the same draft:** the person who runs a team can hand it to a
  member whose State license is a broker license (not a salesperson, not
  an associate broker; the State's record under the badge rule, never a
  typed type), with that member's yes. Only such a person is shown as
  "Principal broker"; anyone else running a team is "Team owner". This is
  the brokerage's own choice, not Cuna's check: nobody at Cuna called the
  firm, and no "Brokerage confirmed" line is shown.
- **Done in the same draft:** up to 3 more listing agents on a listing,
  from the poster's brokerage, each named only after they accept. The
  listing keeps one poster, who alone gets its requests. Each name shows
  with the same "Licensed agent" rules as the poster. The Verified chip is
  unchanged.
- A brokerage logo only when the team name matches the State firm name.

### 4.8 Lock what the agent typed (later)

After 4.1 and 4.3 ship: stop the browser writing `avatar_url`, and bring
`office_phone` under the same 61-style lock as the license fields if it
starts to be misused.

---

## 5. Renter-side trust

What exists is enough to build on; none of it needs new SQL.

- **Confirmed email** stays the floor for sending anything.
- **Verified phone** stays optional and private. Never a badge.
- **"Ready to apply"**: a private card on the renter's own Profile showing
  how complete their application is, with what New York landlords usually
  ask for (ID, recent pay stubs or a tax return, a reference). Attach it to
  a tour request in one tap. Behind `VITE_APPLICATIONS_ENABLED`.
- **What a poster sees with a lead** is only what the renter chose to
  share: "can be reached by phone" (never "verified"), "application ready",
  move-in month. Leads are never sorted or scored by income or anything
  about the person.
- **Never**: a renter score, a renter badge in a feed, or income or credit
  shown to anyone the renter has not sent a request to.
- **A safety page** renters see before they need it: never wire a deposit
  before seeing a home, check the agent's license yourself (link to the
  State's license search), what the FARE Act means, and where to report
  (the NY Department of State, the Attorney General, the FTC, the city's
  consumer protection office for an unwanted broker fee). Link it from the
  report dialog and the fees section.

---

## 6. What a renter is told

| Situation | Words | Source |
|---|---|---|
| Agent at level 2 | "Licensed agent" pill; sheet as in 2.1 | State record plus proof |
| Owner listing, building approved | "Owner. Cuna checked a document for this building." | Person at Cuna |
| Listing passes `listings_verified()` | "Verified" chip | Database |
| Poster's authority statement | "Listed as: Exclusive" / "Listed as: Open listing" / "Listed by the owner" | The poster's own statement |
| Office address | "Office on the State record: ..." | State record |
| More agents on a listing (script 70, not applied) | Under "Listed by": the poster, then each agent who accepted, with the same pill and license line | The agent's own yes, same brokerage as the poster |
| Office phone | "Office phone (from the agent): ..." | The agent |
| Home from another website | No badge, no Verified, no tour button. Marked as from the web with its source | Link only |

Words never used: background checked, vetted, trusted, guaranteed,
suspended, revoked, anything about a phone being verified, "authorization
confirmed". Cuna is never called a broker or an agent.

---

## 7. For your lawyer

- The authority statement wording (4.2) and what Cuna does on a dispute.
- 19 NYCRR 175.25 and the office line (4.3).
- Holding owners' documents: retention (30 days after a decision), who can
  see them, and the Privacy text for the owner-proofs bucket.
- Where a property manager working for several owners needs a broker
  license.
- Removal notices to renters who saved a home that was taken down.
- Showing State license data on a commercial site (Open NY terms).

---

## 8. Sources

Public pages read for the research on 2026-12-18. Cuna's plan is its own;
nothing here copies another site's names, wording or design.

- https://support.streeteasy.com/hc/en-us/articles/4464251397780-NJ-Brokerage-affiliation
- https://support.streeteasy.com/hc/en-us/articles/360016657851-How-do-I-setup-my-brokerage-to-advertise-listings-on-StreetEasy
- https://streeteasy.com/for-rent-by-owner
- https://streeteasy.com/business/listing-access-standards
- https://support.streeteasy.com/hc/en-us/articles/360059418451-Article-How-can-I-reset-my-listing-days-on-the-market
- https://support.streeteasy.com/hc/en-us/articles/5384558419092-How-can-I-take-over-a-listing-that-has-not-been-off-market-for-more-than-30-days
- https://support.streeteasy.com/hc/en-us/articles/4410771333908-How-do-I-report-a-listing-for-inaccurate-false-information
- https://support.streeteasy.com/hc/en-us/articles/51204531268116-What-does-total-monthly-price-mean-on-a-rental-listing
- https://streeteasy.com/blog/how-to-claim-your-deals-on-streeteasy-and-attract-new-clients
- https://streeteasy.com/blog/fare-act-nyc
- https://www.nyc.gov/site/dca/about/FAQ-Broker-Fees.page
- https://zillow.zendesk.com/hc/en-us/articles/32873619235091-Rental-Applications-Screening-Reports
- https://moneywise.com/news/top-stories/zillow-rental-scam-milwaukee-evicted-tenant-fraud
- https://inman.com/2023/06/12/meade-high-school-kelly-moss-and-the-rise-of-fake-real-estate-listings
- https://www.zillow.com/learn/how-to-spot-rental-scams
- https://www.zillow.com/premieragent/agent-reviews-and-ratings-faq
- https://www.zillow.com/learn/portable-rental-application
- https://renterhelp.apartments.com/article/245-how-do-i-avoid-a-scam
- https://www.renthop.com/blog/?p=617
- https://www.badcredit.org/news/renthop-helps-renters-find-the-best-value/
- https://www.furnishedfinder.com/resources/avoid-scams
- https://www.airbnb.com/help/article/1237
- https://www.rentcafe.com/blog/apartment-search-2/what-is-a-verified-listing/
