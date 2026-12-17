# Cuna verification design

Status: design only. First written 2026-12-17 against main e773d26, then revised the same day after two sceptical reviews (one on abuse, one on friction and law). Nothing here is built. No SQL here has been run or tested.

Sources: the audit of what Cuna checks today, the survey of how other sites do it, the tests of public New York data, and the two reviews (all dated 2026-12-17). Where this file says "today", it means what the code and the SQL scripts on disk show. The live database was not read.

Spelling: "license" throughout, to match the site's copy.

---

## 1. Principles

1. An honest agent with a mailbox at their brokerage passes in minutes, with no person at Cuna involved. Everyone else passes the same day or the next business day, and can write their listing while they wait.
2. Every claim on a badge is one the database can prove, with a date and a source. The words on the badge follow the proof that was actually given.
3. Fail closed: when a check cannot run or cannot be read, nothing new is verified and nothing new goes live. The one softened case is a State outage (2.4).
4. Nobody pays to be verified. Posting stays free. Cuna pays for any paid check.
5. A person reviews the exceptions and the risky firsts (first owner building, first firm claim, first listing of an account proved by ID alone). Every decision by a person is recorded.
6. No proof ever takes something away from an account that already has a proof. A clash between two proofs goes to a person.

---

## 2. Levels

There are two tracks. Agents (licensed) and owners (not licensed). Each account is on one track.

### 2.1 The agent track at a glance

| Level | Name | What is checked | Source | Who checks | Time | What the agent does | What a renter is told |
|---|---|---|---|---|---|---|---|
| L0 | Signed up | Email address is theirs | Supabase confirm link | Machine | 1 minute | Sign up, tap the link | Nothing. No public page. Cannot publish. Can write a draft (text). |
| L1 | License matched | The license number is on the State's active list. The name typed at sign-up matches the State's name. It is a person's license, not an office's. Phone verified. | data.ny.gov dataset `yg7h-zjbf`, read again by the server. Phone through the existing Twilio Verify flow. | Machine | 5 seconds for the license, 1 minute for the phone | Type the license number. Confirm the name and brokerage Cuna reads back. Enter the phone code. | Nothing. Cannot publish. The license is public data, so a match proves nothing about the person. Can add photos to a draft. |
| L2 | Person confirmed | A proof that ties this person to this license. One of four, see 2.2. | Work email, or the brokerage's manager, or the ID check, or a person at Cuna | Machine for a work email that carries the agent's surname. Otherwise a machine plus a person's look at the first listing. | 0 minutes to 1 business day | Nothing extra if the sign-up email is at the brokerage. Otherwise a 2 minute ID check, or wait for a person. | "Licensed agent". **This is the level needed to publish.** |
| L3 | Brokerage confirmed | The firm is confirmed on Cuna (2.7), and a named person at the firm (a manager or a broker of record) confirmed this agent. | `dos_firms` and `dos_firm_members` on Cuna, plus the State dataset | A person once per firm, the first time. Then the firm's own manager. | 0 minutes for the agent once the firm is set up | Tap "Ask my brokerage to confirm me" | "Licensed agent · Brokerage confirmed" |

Publishing needs L2, a verified phone and a confirmed email. L3 is never needed to publish.

The expiry date is not a test. The State keeps some licenses on its active list after the printed expiry date (51 rows on 2026-12-17), so being on the list is the only test. The expiry date only drives reminders.

A license number is held by one account only from L2 up. An L1 claim holds nothing: any account that brings a valid proof takes the number, and the L1 account is told. This stops a script from parking on hundreds of public numbers.

The phone is required but never shown. No badge, line or sheet tells a renter anything about anyone's phone. If the agent removes or changes the verified number, the account stops being verified until a number is verified again (7.1, `poster_recompute`).

### 2.2 L2: which proof, and why

The problem: every license number, name and brokerage in New York is public. Typing them proves nothing. L2 must tie the person at the keyboard to the license. No proof here is perfect, so each one is described on the badge as what it is (section 6), and the weaker ones get a person's look at the first listing.

| Proof | Cost | Time | What it really proves | Verdict |
|---|---|---|---|---|
| A. Email at the brokerage's own domain, confirmed by link or code, where the State record places this license at that brokerage | Free | 0 to 1 minute | That the person has a mailbox the firm issued. It does not say which agent at the firm they are. | **Use first**, with the surname rule below. |
| B. A named manager or broker of record of that confirmed brokerage taps "Yes, this is our agent" | Free | Minutes to a day | That the firm's own supervisor says so. The supervising broker is legally responsible for the agent. | **Use when the firm is on Cuna.** |
| C. Photo ID plus selfie through a vendor, and the name on the ID matches the State license name | About $1.50 | 2 to 3 minutes | That a real person holds a government ID in the same name as the license. The State list has no date of birth, photo or home address, so it cannot prove more. About 5% of licenses share a holder name with another license. | **Use for everyone else**, with the first listing held for a person. |
| D. A person at Cuna checks the agent by hand (calls the firm's published number, reads what was sent) | Free in money, costly in time | Usually 1 business day | What the person found, recorded with their name. | **Keep as a visible choice at launch.** Volume is low and it is what happens today. Nobody is forced to a selfie for a site they have only just heard of. |
| E. A code posted to the office address on the State record | About $1 and 3 to 7 days | Days | Weak. The dataset says the address may not be a physical office. | Rejected. |
| F. A photo of the pocket card | Free | 1 day | Weak. Easy to fake. Makes Cuna hold a document. | Only inside proof D, when the person asks for it. |

The rules:

1. **Work email.** Passes by machine alone only when all of these are true:
   - The address and its confirmation are read from `auth.users`, never from `profiles`.
   - The part after the last `@`, lower-cased and in punycode form, exactly equals an approved row in `dos_firm_domains` for a firm whose normalised name equals the license's normalised `business_name`.
   - The surname the agent typed at sign-up (which must itself be in the State's name) appears in the mailbox name. `jpublic@`, `jane.public@` pass. `jane@`, `leasing@`, `info@` do not.
   - No other account has used this mailbox as a proof. `+tag` is stripped first, and a keyed hash of the address is unique across accounts.
   If the mailbox is at the right firm but fails the surname test, it proves the firm and not the person. The agent is offered B, C or D.
2. **A second address.** If the agent signed up with another address, "Use my work email" sends a 6 digit code to the work one. Same tests. The email names the license being claimed and carries a "This was not me" link. Codes are capped per account, per target address and per domain, so Cuna cannot be used to spam a brokerage.
3. **Manager.** If the agent's brokerage is confirmed on Cuna and has a manager, the agent may ask. The manager sees the State name, the license type and the requester's sign-up email, and taps Yes or No. A Yes gives L2 and L3 together. A manager may confirm 10 agents a day; more than that waits for a person at Cuna.
4. **ID check.** For free-mail addresses, firms not yet in `dos_firm_domains`, national franchise domains (2.7), individual brokers and every owner. Before the check starts, the name typed at sign-up must already match the State name, so a stranger cannot spend Cuna's money. Two attempts per account, then a person. After a pass:
   - If more than one active license carries the same first and last name, a person looks before L2 is given.
   - The first listing of an account proved by ID alone is held for a person's look (usually 1 business day). Later listings are not.
5. **A person at Cuna.** Always offered: "Or a person at Cuna checks you, usually within 1 business day."
6. **Two people, one license.** Nothing moves by itself.
   - The other account is at L1 (no proof): the new proof wins at once.
   - The other account is at L2 or L3: both accounts stay exactly as they are. A review opens. The account already there is told and offered the ID check. A person decides. Two ID passes on one license always go to a person.
   - When a person moves a license, the old row's number is cleared in the same transaction.
7. **The proof is tied to the license it proved.** The row stores the license number, the State name and the business name the proof was for. Claiming a different number resets the account to L1.

Name matching for the ID check. The State's name is one string, "LAST FIRST M", with no separator (a real row: `COOK BROWN RAQUEL S`). So "last name equals last name" cannot be computed. The rule is the order-free one `licenseCheck.js` already uses, made strict: every word of the ID's last name, and the first word of the ID's first name, must be among the words of the State's name. Case, accents, hyphens and apostrophes are ignored. Middle names are ignored. Only a real mismatch (a married name, a nickname) goes to a person, who is shown both names and nothing else from the ID. This keeps people with double, hyphenated or reordered names out of the slow lane.

Why not ID checks for everyone: it costs money and two minutes, and many honest agents already hold a mailbox their brokerage issued. Why not email only: many honest agents at small firms use Gmail, and they need a path.

### 2.3 Salesperson, associate broker, broker

The State record has the real type. Cuna reads it, stores it, and shows it. The agent does not choose it. The types below were confirmed against the dataset on 2026-12-17.

| State `license_type` | Shown as | Notes |
|---|---|---|
| REAL ESTATE SALESPERSON | Licensed Real Estate Salesperson | Has a sponsoring brokerage on the record. A blank `business_name` fails L1. |
| ASSOCIATE BROKER | Licensed Associate Real Estate Broker | Same as above. |
| INDIVIDUAL BROKER | Licensed Real Estate Broker | They are their own firm (`business_name` equals the holder name). L2 is the ID check or a person. They show no "Brokerage confirmed" line, because nobody but themselves confirmed them. |
| CORPORATE BROKER, LIMITED LIABILITY BROKER, PARTNERSHIP BROKER, TRADENAME BROKER | Licensed Real Estate Broker | A firm can have many of these rows, each a different person (Corcoran Group has 23 limited liability broker rows). There is no single "representative broker". Any holder of such a row may ask to claim the firm (2.7). |
| REAL ESTATE PRINCIPAL OFFICE, REAL ESTATE BRANCH OFFICE | Not a person | These rows have no holder name and no expiry date. Never accepted as a sign-up license. |

Every listing and agent page shows the name as licensed, the license type in words, and the brokerage name from the State record. `agent_public()` (script 46) returns what the agent typed today; it is changed to read the stored State snapshot. State advertising rules (19 NYCRR 175.25) ask for the brokerage name and license type in an ad, so this helps the agent comply.

Dataset facts for the build:

- License numbers are 9 or 11 characters today. The format check is 8 to 12 letters and digits, upper-cased, spaces removed, and it runs on the server before the value goes into any query.
- Some numbers sit on two rows (an agent at two offices), and the rows can differ only by letter case. The server reads every row for a number, never only the first, and every batch query carries an explicit `$limit`.
- Names and business names come in mixed case (`COMPASS GREATER NY LLC` and `Compass Greater NY LLC` are one firm). Every comparison uses a normalised key: upper case, punctuation removed, spaces collapsed.
- One account holds one license number at launch. A person with two numbers picks the one they list under.

### 2.4 The daily re-check

It rides on the existing daily cron in `api/alerts-digest.js`. It runs before that file's early return for `ALERT_EMAILS_ENABLED`, next to `runFreshness()`, and it never throws. No new route.

How the State's list behaves (from its own notes): it is "only accurate as of the previous business day", and it leaves out "licenses that have expired but are pending renewal". So an honest agent who renewed on time can drop off the list for a while. The rules are built around that.

Each day:

1. Read the dataset's version stamp (`rowsUpdatedAt` from `/api/views/yg7h-zjbf.json`) and its total row count (about 146,000).
2. If the version is the same as the last run, do nothing. A weekend is not three missing days.
3. If the row count fell by more than 2% since the last version, or more than 5% of checked licenses vanished, or the dataset did not answer: treat it as a fault at the source. Change nothing. Alert the admin. Try again tomorrow.
4. Otherwise, for every poster at L1 or above, ask for their license numbers in batches of 200 and compare the normalised name, type and brokerage to the stored snapshot.

| Finding | Action |
|---|---|
| License found, same as before | Set `dos_last_seen_at` and the version. This date moves only when the row is found. |
| Printed expiry within 30 days, and again within 7 days | Email the agent: "Your license shows an expiry date of [date]. Renew with the State so your listings stay live." Nothing else changes. |
| License missing in this version | Count one missing version. Tell nobody yet. |
| Missing in 3 different versions that span at least 2 business days | If the last seen expiry date was within 30 days (a likely renewal in progress): email the agent, keep the listings live for 10 more business days, then pause. Otherwise: the account moves to "License not found" now. The pill is removed. New listings are blocked. Live listings are paused: hidden from the feed, search and Ask Cuna, kept in full, never deleted. The agent is emailed with a "Check again" button. Renters who saved a paused home see "Not available right now". |
| License is back | Everything returns by itself on the next check or when the agent taps "Check again". No person needed. |
| Brokerage name changed for several agents from one old name to one new name in one run | A firm rename. Change nothing but the stored name. |
| Brokerage name changed for one agent | See 2.5. |
| Name on the license changed | Publishing continues for 14 days. The public name stays the name that was proved. The agent is asked for a new proof. If none comes, the account pauses. |

A State outage must not take every listing off Cuna, so step 3 is the one place "fail closed" is softened on purpose. But the badge must not claim a fresh check it did not have: the pill and the "Last checked" line come down when `dos_last_seen_at` is more than 7 days old, even though the listings stay. New sign-ups do fail closed during an outage: they wait at L0 with the words "We cannot reach the State's records right now. We will try again and email you."

The dataset says a license is no longer on the active list. It never says why. Cuna must never say "suspended" or "revoked". The wording is always "not on the State's active list".

### 2.5 An agent who changes brokerage

The daily check sees a new normalised `business_name` for one agent.

- L2 stays. The person is the same person.
- L3 drops until someone at the new firm confirms them.
- The agent is removed from the old firm's roster on Cuna. The old manager is told. (Counsel should confirm this notice is fine.)
- Listings: in New York a listing belongs to the brokerage, not the agent. The agent sees a banner for 7 days: "You moved to [New firm]. Do you still represent these homes?" One tap per home re-attests it. Listings stay live during those 7 days. Anything not re-attested by then is paused, and goes Off-market 14 days after that.
- A gap between firms (no sponsor on the record) is the "License not found" path in 2.4.

### 2.6 Owners and property managers (not licensed)

A separate track, with different labels. An owner never gets the words "Licensed" or "agent". This track is the cheapest way in for a rental scammer, so it leans on people more than the agent track does.

| Level | Name | What is checked | Source | Who | Time | What a renter is told |
|---|---|---|---|---|---|---|
| O0 | Signed up | Email | Supabase | Machine | 1 minute | Nothing |
| O1 | Person confirmed | Photo ID plus selfie. Phone verified. | ID vendor, Twilio Verify | Machine | 3 minutes | Nothing yet |
| O2 | Building confirmed, one building at a time | The address is a real building (BBL). A person at Cuna has seen something that ties this person, by name, to this building. | City records as evidence for the reviewer, plus a document | A person, for every owner's first building. Later buildings may pass by machine only on a full name match to a current HPD registration. | Usually 1 business day | "Owner" or "Property manager" on listings at that building only |

Rules:

- An owner may publish only at buildings on their own confirmed list (`owner_properties`). Today an approved owner can list any address in the city. That ends. When the confirmed row names a unit (a condo or co-op owner), only that unit.
- City records are evidence, not a pass. Owner names in PLUTO, deed parties in ACRIS and HPD contacts are public and searchable by name, so a scammer can hunt for a building whose contact shares his name. The reviewer is shown: PLUTO `ownername`, the parties on the last deed, and the current HPD registration's IndividualOwner and HeadOfficer. When the last ACRIS deed is newer than PLUTO and the names differ, the deed wins. Only the current HPD registration is used.
- Accepted documents must name the same person as the ID and the building or its LLC: an operating agreement page, the HPD registration naming them, a management agreement with the owner's signature, or an insurance or utility bill for the building in their name. A tax bill or a deed counts only when the person's own name is on it, because anyone can download those for any building.
- For an LLC building, a first-and-last-name match between the ID and the current HPD HeadOfficer or IndividualOwner is the strongest evidence, stronger than any upload.
- A condo unit owner is matched to the ACRIS deed for that unit lot. PLUTO lists a condo under a billing lot, so the unit lot must be looked up. A co-op owner has no deed, so it is always a document.
- The first listing of every owner account is held for a person's look.
- For a rental in a building with 3 or more homes, a current HPD registration is required. Without one the listing is held with the note "This building's HPD registration is not current".
- An owner never types a license number. Today they must. That field goes away for owners.
- Each confirmed building stores how it was proved, the date, and the date of the source record.
- The uploaded file is kept in a private bucket, seen only by the admin, and deleted 30 days after the decision. "Delete my account" must learn about this bucket (7.1, B12).
- A property manager who is an employee of the owner posts on this track with the label "Property manager". A manager who works for many owners for a fee generally needs a broker license in New York, so above 3 buildings for unrelated owners the account goes to review. Counsel should confirm where that line sits.

### 2.7 Brokerages and teams

A brokerage becomes a real thing on Cuna, called a **firm** in the database (`dos_firms`). The names `brokerages` and `brokerage_members` are already taken by the free-text "team" tables from script 46, which `src/lib/teams.js` uses. Those are left alone and are never a source for a badge.

A firm is keyed by its normalised State `business_name`, not by one license number, because one firm has many broker rows and offices. One brand can be several firms: `compass.com` covers COMPASS, COMPASS GREATER NY LLC, COMPASS HAMPTONS and more. So a domain row is the pair (domain, firm), and one domain may point at several firms.

A firm is **confirmed** when both are true:

1. The State dataset has an active firm-type row (corporate, limited liability, partnership or tradename broker) under that normalised name.
2. One of:
   - Cuna added its email domain by hand, after a person checked the firm's own website and the State record. This is the seed list of about 50 large firms.
   - A holder of one of the firm's broker rows, at L2 on Cuna, asked to claim it, and a person at Cuna approved the first claim after calling the firm's published number. A first claim is never automatic.

Never seeded, and treated like free mail: national franchise domains (`kw.com`, `remax.net`, `century21.com`, `bhhs.com`, `exprealty.com` and the like). They cover many separately licensed firms and agents outside New York. Their agents use the ID check or a manager.

Firms whose name contains REFERRAL (for example COMPASS NY REFERRAL LLC, 361 licenses) usually hold parked licenses. Their agents stay at L1 until a person looks.

Roles inside a confirmed firm:

- **Broker of record.** A person whose own State row is a firm-type broker row under the firm's name, approved by Cuna. Can name managers, confirm agents, remove agents, and propose the firm's email domain (a person at Cuna approves a domain before it counts).
- **Manager.** Named by a broker of record. Must be L2 at that firm by a proof of their own. Can confirm and remove agents, 10 confirmations a day.
- **Agent.** On the roster when the State record names the firm and they are L2. "Brokerage confirmed" (L3) needs a manager's or broker of record's tap.

A manager can only confirm an agent whose State record already names that firm. A manager who removes an agent ("no longer with us") drops that agent to L2 and starts the 7 day re-attestation in 2.5.

**The old team feature (script 46) has a hole that must close in step 1.** Today a team owner can add any verified poster by email with no consent, and the policy "Brokerage owners update team listings" lets the owner edit members' listings and move a listing's `poster_id` to any member. A dishonest poster could put his own listing under an honest agent's name and badge. The fix:

- The browser loses the right to write `poster_id` at all (7.1, B2).
- The policy "Brokerage owners update team listings" is dropped. The team page's owner buttons that change a member's listing status (`Team.jsx`) stop working until step 6.
- In step 6 team membership needs the invited agent's Yes, the owner must be verified now and not only on the day the team was made, and an owner may change a member's listing status and nothing else.

### 2.8 Existing accounts

Posters approved under the old flow keep publishing. The server runs L1 on them at once. Each is asked to complete L2 within 30 days. After 30 days without it, the account pauses (listings hidden, kept). The admin can extend one account at a time.

---

## 3. Listing checks before going live

A listing's state stays in the one column it has today, `status`. Today's values are `active`, `in_contract`, `rented`, `sold`, `off_market`, `delisted`. Four hidden values are added:

- `draft`: being written, or sent back to the poster to fix something (`hold_reason` says what).
- `checking`: saved, waiting for the server's checks. Seconds.
- `held`: waiting for a person at Cuna.
- `paused`: hidden because of the poster's account, a report, or a re-attestation that is due.

Why not a second column: about 18 browser call sites and 7 server call sites already filter on `status`, and the server ones use the service role, which skips row security. They all show only `active` or `in_contract` rows, so every one of them hides the new values with no change. A second column would have to be taught to each reader, and one missed reader would show a held scam listing in Ask Cuna.

The target: an honest listing is live a few seconds after tapping Publish. Checks run on the server and in the database. The browser's own checks stay, as fast feedback only.

Going live happens in one place: a database function `listing_go_live()` that only the server may call, and that re-checks the poster, the phone, the fees, the photos and the attestation itself. The browser can never move a listing from a hidden state to a live one (7.1, B3).

| # | Check | How | Result when it fails |
|---|---|---|---|
| 1 | The poster may publish | Database, inside `listing_go_live()`, keyed on the listing's `poster_id` (not on who is signed in, because the server has no signed-in user): L2, or O2 for this building and this unit, phone verified, account not paused or suspended. | Sent back |
| 2 | The address is a real NYC building | Server calls GeoSearch, gets BBL and BIN, then PLUTO. Residential units must be above 0. The server writes `bbl`, `bin`, `lat`, `lng`, `geocoded_at`. The browser loses the right to write them. | Sent back: "We could not find this address in city records." A link "It is a new building" sends it to a person (held). If GeoSearch or PLUTO does not answer: held with reason `address_check_pending`, retried when the poster next opens the dashboard and in the daily cron. Nobody is locked out by a city outage. |
| 3 | The unit is stated | A separate `unit` field, required when the building has more than one home. `unit_key` is the unit with only A to Z and 0 to 9 kept, upper-cased, with look-alike letters from other alphabets mapped ("Apt 4B", "#4-B", "4B." all become `4B`). | Sent back |
| 4 | Unit count is plausible | Live listings at this BBL must not exceed PLUTO `unitsres`. Nothing else: an owner listing 2 of the 4 homes in their own building, or an exclusive agent leasing a new 200-unit building, is normal. | Held |
| 5 | Exact duplicate, same poster | Unique key on poster, BBL, `unit_key` and rent-or-sale, among live listings. | Sent back |
| 6 | Same home, another poster | Same BBL and `unit_key`. Both say "open listing": both may be live. Either says "exclusive": both are asked for proof with the same 2 business day clock. The newcomer stays visible when their level is at least the other's; otherwise the newcomer is held. Whoever cannot show it is removed, with a strike. An owner's own listing at a confirmed building beats an agent's. | Held, or both asked |
| 7 | Near duplicate | Same poster, same BBL, same beds, price within 5%. Or another poster, same BBL, same beds, price within 10% (this catches an invented unit number). Or a photo that is the same stored file as one on another poster's listing, compared by the storage `eTag`, so nothing is downloaded. This extends the existing `listings_flag_suspicious` trigger and `listing_flags` table (script 46), which already flag a reused photo address. | Held for the second. It does not catch a re-saved, resized or cropped copy. A visual match is a later step. |
| 8 | Price sanity | Rent under 50% of the median for that neighbourhood, type and bedroom count (the rule script 46 already flags). With fewer than 5 comparable homes on Cuna, fall back to a table kept by neighbourhood group, not by borough. Runs again on every price cut. Over 3 times the median only warns the poster. | Held. Rent-stabilized, HDFC and income-restricted homes sit under the median by design, so the form has a tick "Rent-stabilized or income-restricted". With the tick, and a poster who already has one approved listing and no strike, the hold becomes a flag for the admin. |
| 9 | Fee disclosure (FARE Act) | Database rule inside `listing_go_live()`, rentals only: security deposit, application fee and move-in fee are all filled in (0 is allowed), none negative. The landlord's application fee above $20, or a deposit above one month's rent, is sent back with the reason. Building or board fees (a condo or co-op application) go in the existing `other_fees` list and are not capped. There is no tenant-paid broker fee field and none is added. Text scan of the description and of every `other_fees` line for a fee asked of the tenant: "broker fee of", "broker's fee of", "brokerage fee", "agent fee", "finder's fee", "commission", "key money", "fee of N%", "one month fee", "tenant pays". A match that follows "no" is skipped, because "No broker fee" is the most common honest phrase and Cuna's own chip. | Sent back on the fields. Held on the text scan. Counsel should confirm the $20 figure, the one-month figure and the board-fee reading. |
| 10 | Photos | At least 3 photos stored under the poster's own folder, checked in the database. Stored photos cannot be overwritten (no UPDATE rule on the bucket), so a file cannot be swapped under an unchanged address after it was checked. | Sent back |
| 11 | Fair housing | The existing scan in `src/lib/fairHousing.js`, run on the server at publish and on every edit of the text. Not loosened. | Sent back, with the phrase shown so the poster can fix it |
| 12 | Money and off-site contact | Description and `other_fees` scanned for: "Zelle", "Venmo", "Cash App", "PayPal", "wire transfer", "wire the", "Western Union", "MoneyGram", "gift card", "crypto", "deposit to hold", "holding fee", "pay before viewing", "sight unseen", "out of the country", "keys by mail". (Not the bare word "wire", which hits "pre-wired".) Also: a phone number, an email address, a link, WhatsApp or Telegram in the description. | Money words: held. Contact details: sent back with "Renters reach you through Cuna. Take the phone number, email or link out of the description." Pulling a renter off the site is step one of every rental scam. |
| 13 | Attestation | Required choice, see 3.1 | Sent back until chosen |
| 14 | New-account cap | Live listings per poster, by proof and age. ID-only L2: the first listing is held, then 3 live in the first 7 days. Work email: 10 in the first 7 days. L3: 50. Owners: the first listing is held. | Held above the cap, never refused |

"Sent back" means `status = 'draft'` with the reason shown at the field. Automatic and instant: 1, 2, 3, 5, 9 (fields), 10, 11, 12 (contact details), 13. Hold for a person: 4, 6, 7, 8, 9 (text), 12 (money words), 14. The hold queue is a tab in /admin with Approve, Ask for proof and Remove.

Target for a held listing: a decision in 1 business day, usually. It is a target, and the Terms say so. The poster sees why it is held and what would help.

### 3.1 "Do you represent this home?"

One required choice at Publish, stored with the time and the poster's level at that moment:

- **Exclusive.** "My brokerage has an exclusive listing agreement for this home."
- **Open listing.** "The owner or their manager gave my brokerage permission to advertise this home."
- **Owner.** "I own this home, or I manage it for the owner." (owner track only, and only at a confirmed building)

The line under it: "New York requires an owner's authorization before a home is advertised. Cuna may ask to see it."

What backs it:

- No document is asked for up front. That is the friction honest agents hate.
- On a dispute (the owner, the owner's manager, or another brokerage says the listing is not authorised), a person looks first, the same day when possible. The poster has 2 business days to send the agreement or an email from the owner. The listing is paused at once only when the complaint comes with the agreement or the owner's proof attached.
- A false attestation is a strike (3.3). Two upheld in 12 months suspend the account.
- For owners, 2.6 is the backing: the building is on their confirmed list.

Public records cannot say which broker has which listing. So the badge never says "authorised" or "exclusive confirmed". The listing page may say "Listed as: Exclusive" as the poster's own statement.

### 3.2 After going live

- **Edits.** A database trigger watches live listings. When anyone but the go-live function changes the address, unit, description, price, photos, floor plans, `other_fees`, any of the three fee fields, rent-or-sale, or the attestation, the listing moves to `checking` and `checked_at` is cleared. It is hidden until the server has run the checks again: 2 to 7 for an address or unit change, 7 and 10 for photos, 9, 11 and 12 for text or fees, 8 for any price change. The edit form calls the server right after saving, so an honest edit is back in seconds. An edit made by calling the database directly simply stays hidden. Other edits (availability date, amenities) go live at once.
- **Notices.** The trigger that writes `listing_events` must ignore moves into and out of the four hidden states, so savers are not told "back on the market" after a typo fix.
- **Relisting.** Moving a listing Off-market and back within 30 days no longer resets `listed_at`, so the "New" chip cannot be refreshed at will. Relisting after more than 30 days runs the checks again.
- **Freshness.** The existing 14 day "Is this still available?" check, unchanged. Turning on `LISTING_FRESHNESS_ENABLED` in Production is Joseph's switch, not a build step.
- **The poster stops being verified, or is suspended.** `poster_recompute()` moves every live listing of theirs to `paused` and remembers the state it had. Today a revoked poster's listings stay live. That ends.

### 3.3 Reports, automatic pauses and strikes

Report reasons (existing, plus two): "Asked me for a broker fee" and "Asked for money before a viewing".

A report **counts** when the reporter is a renter account at least 7 days old with a confirmed email, and has not had 3 reports rejected. Reports from poster accounts never count toward an automatic pause; they go to a person.

A listing is paused automatically, pending a person's look, when any of these is true:

| Trigger | Why |
|---|---|
| 3 different counting reporters within 14 days | Volume from real accounts |
| 1 counting report of "Asked for money before a viewing" or "Looks like a scam" from a renter the poster actually answered (the poster replied in their conversation, or answered their tour request) | A report from someone who really dealt with them is worth more. Sending one question and then reporting is not enough. |
| A "not authorised" report from the building's confirmed owner or manager, or from a confirmed firm's broker of record, with the agreement or proof attached | They are the ones who would know. Without the attachment it goes to the top of the review queue and nothing is paused, or one dishonest broker could take down any competitor. |
| The freshness check gets no answer in 4 days | Exists |

Limits on the automatic pause, so it cannot be used as a weapon:

- One reporter can cause one automatic pause in 30 days. Their further reports go to a person.
- At most 2 automatic pauses per poster per day. More go to a person, marked urgent.
- The "no open report" line on a listing (section 6) is cleared only by a counting report. Today any single open report from any signed-in stranger removes the Verified chip until an admin resolves it. That ends.

A person reviews every pause, usually within 1 business day, and chooses Restore, Remove, or Remove and strike. Remove takes a reason code from a fixed list: `fraud_confirmed`, `not_authorised`, `duplicate`, `no_longer_available`, `rules` (fees, fair housing), `other`. A wrongly paused listing goes back with its original `listed_at`.

Strikes are on the poster:

| Strikes upheld in 12 months | Result |
|---|---|
| 1 | Listing removed. Email with the reason and the Terms section, never the word "fraud". |
| 2 | Publishing suspended for 14 days. Every listing paused. |
| 3, or 1 confirmed fraud (took money for a home that was not theirs, or used someone else's identity) | Permanent ban. |

What a ban blocks, and what it cannot: the license number, the phone number (as a hash) and the sign-up email (as a hash) go into `verification_blocklist`, which has no link to the profile and so survives the account. It is checked when a license is claimed, when an ID check finishes and when an owner adds a building. Cuna keeps no stable identifier from the ID check at launch, so a banned person with a new phone, a new email and the owner track is caught only by a person's review of the first building. Blocking by a keyed hash of ID name plus date of birth is possible later, only if counsel approves and the consent screen says so.

"Delete my account" must not wash a record clean: `delete_my_account()` refuses while the account has a strike in the last 12 months, a suspension, a ban or an open review. Strike rows keep the license key and do not disappear with the profile.

The admin gets two buttons that do not exist today: **Remove listing** and **Suspend poster**. Both write an audit row. `docs/app-store.md` already claims the first one exists.

### 3.4 What a renter can do when a listing was fake

- Report it from the listing page or the conversation ("Looks like a scam"). One tap, one optional line.
- Cuna pauses it under the rules above and a person looks, usually within 1 business day.
- What savers are told depends on the reason code, because a notice that hints at fraud about a named agent, sent to third parties over a duplicate or an exclusivity dispute, would be defamation by implication:
  - `fraud_confirmed` or `not_authorised`: every renter who saved it, asked about it or wrote about it gets "A home you saved was removed from Cuna after a report. If you sent money or documents to the person who posted it, here is what to do."
  - Every other code: "This home is no longer on Cuna."
  - Both are written by a database trigger into `notifications`, never by the browser.
- The "what to do" page: stop contact, call your bank or payment app today, report to the NYS Department of State (which licenses agents), the NY Attorney General, the FTC, and the police. Links, not promises.
- Cuna never promises to get money back and never says an agent was "reported to the State" unless a person at Cuna actually did it.
- Cuna keeps its audit trail and can hand it to the State or the police when lawfully asked.

---

## 4. What "background check" means here

On Cuna it means four things, all from public or first-hand sources:

1. The State's license record: on the active list, in this name, of this type, at this brokerage. Checked at sign-up and on every new version of the list.
2. A proof that ties the person to the license: a brokerage mailbox, the brokerage's own confirmation, a photo ID and selfie in the same name, or a person at Cuna.
3. The brokerage's own State license, and a named broker at the firm.
4. Cuna's own record of that poster: reports, upheld strikes, pauses. Kept internal. Never sold, shared or shown as a score.

For owners: the ID check, and a person's look at the city's records and a document for each building.

**What it must not include.** No credit report. No criminal record search. No eviction or civil court search. No Social Security number. No knowledge questions drawn from a credit file. No scraping of news or social media to build a file on an agent.

Why: a credit or criminal report bought from a screening company is a "consumer report" under the federal Fair Credit Reporting Act. Using one needs a permitted purpose, the person's written consent, a certification to the screening company, and formal notices if Cuna turns someone down because of it. New York State and New York City add their own limits on using criminal history. If Cuna gathered such data itself, or passed its own records about posters to others, Cuna could become a consumer reporting agency. And it would add little: the State already reviews an applicant's record before it grants a license, and it can take the license away. The active license is the background check. This is also why Cuna must never print "background checked" anywhere. The honest words are "license checked with New York State" and "identity checked".

This section is not legal advice. Joseph should have a New York lawyer read the final policy, the badge wording, the ID check consent screen and the privacy text before any of it goes live. Points for that lawyer:

- Biometric data rules for the selfie match. With Stripe Identity, the photos, selfie, date of birth and document number sit in Cuna's own Stripe account until Cuna deletes them (7.4). Cuna is the party responsible for them. The consent and Privacy text must say that.
- The line between an owner's employee and an unlicensed broker (2.6).
- The State's "apartment information vendor" license, which matters only if Cuna ever charges renters.
- Whether public copy such as "does the tenant-side broker's job" or "replaces tenant rep brokers" raises a licensing question for Cuna itself. The house rule already bans calling Cuna a broker or an agent.
- The Open NY terms for showing a license number and type on a commercial site.
- Whether a timely renewal lets an agent keep practising while off the list (2.4), and whether telling an old firm's manager that an agent left is fine (2.5).
- The FARE Act figures and the board-fee reading in check 9.
- The wording of the removal notices in 3.4.

---

## 5. The agent's experience, screen by screen

Honest timing: about 15 minutes from sign-up to a first listing sent for publishing, most of it writing the listing. An agent with a surname mailbox at a seeded firm and photos ready is live at the end of it. An agent proved by ID alone waits for a person's look at the first listing, usually 1 business day. No number is printed on the site until the median has been measured from `verification_events`.

| Minute | Step |
|---|---|
| 0 to 2 | Sign up |
| 2 to 3 | Confirm email |
| 3 | License matched (5 seconds, automatic) |
| 3 to 4 | Phone code |
| 4 | Person confirmed (automatic for a brokerage email; add 3 minutes for the ID check) |
| 4 to 15 | Write the listing (costs, unit, attestation, fair-housing step), add photos |
| 15 | Publish. Live in a few seconds, or held with the reason shown. |

The listing form opens at L0 for text. Photos open at L1 (license matched and phone verified), into a private drafts bucket, so a bare email address cannot use Cuna as free file hosting. Only Publish is locked until L2. (Today the form is closed until approval.)

### Screen 1: /register/pro

Heading: **List on Cuna. It is free.**
Line: "Cuna checks every agent with New York State before a listing goes live. Most agents are done the same day."

Fields: Full name. Email ("Use your brokerage email if you have one. It is the fastest way to be confirmed."). Password. "I am a: Licensed agent or broker / Owner or property manager".

For agents, one more field: **License number** ("The number on your New York license. Also called your Unique ID.")

As soon as the number is typed, the browser reads the State's public record directly (as `licenseCheck.js` does today) and shows a card. This preview proves nothing; the server reads the record again when the account claims the license.

> **Is this you?**
> JANE Q PUBLIC
> Licensed Real Estate Salesperson
> COMPASS, 10 East 53rd St, New York
> [Yes, this is me] [No, that is not me]

No brokerage field. No license type field. No "name as licensed" field. The State supplies all three.

Error states under the license field:

- Not found: "We could not find an active New York license with this number. Check the number on your license. A license issued or renewed in the last few days may not be listed yet. You can finish signing up and we will check again each day."
- Not a person's license: "This number belongs to an office, not a person. Enter your own license number."
- State not answering: "We cannot reach the State's records right now. Finish signing up. We will check again and email you."
- Name differs from what was typed: "The State lists this license under a different name. If your name changed, continue and a person at Cuna will look."

Nothing on this signed-out screen says whether a license is already on a Cuna account. That would be a list, open to anyone, of which agents are and are not on Cuna. The clash is shown only after sign-in, on screen 3.

### Screen 2: Check your email

Existing screen. Add one line for agents: "After you confirm, you can start your first listing right away."

### Screen 3: Get verified (the home screen until L2)

A checklist, never more than four lines, each with a state:

> **Get verified to publish**
> [done] Email confirmed
> [done] License matched with New York State
> [to do] Verify your phone. "We text a code. Your number stays private."
> [to do] Confirm it is you
>
> [Start a listing while you finish]

"Confirm it is you" shows one of these, picked by the server:

**a. Brokerage email already confirmed, surname in the address.** Nothing to do. The line is already ticked: "[done] Confirmed through your Compass email".

**b. Everyone else.**
> **Confirm it is you**
> License numbers are public, so we need one more step to tie this license to you. Pick one:
> **Use my work email.** We send a code to your brokerage address. About 1 minute.
> **Check my ID.** A photo of your ID and a selfie. About 2 minutes.
> **Ask my brokerage.** (Shown only when the firm has a manager on Cuna.) We ask [Firm] to confirm you.
> **Have a person at Cuna check.** Usually within 1 business day. Nothing to upload unless we ask.

**c. This license is already on another verified account.**
> "Another Cuna account is using this license. If it is yours, tell us and a person at Cuna will sort it out. Nothing changes on either account until then." [This is my license]

**Work email.** "Enter your email at [COMPASS]." Then "We sent a 6 digit code to j...@compass.com. It works for 10 minutes."
- Domain not known: "We do not have this address on file for [Firm] yet. Pick another way, or ask us to add your brokerage's email address." [Check my ID] [Have a person check] [Ask Cuna to add it]
- Right firm, surname not in the address: "This address shows you are at [Firm]. We need one more step to show which agent you are." [Ask my brokerage] [Check my ID] [Have a person check]
- Wrong code: "That code did not match. You have 4 tries left."
- Too many tries: "Too many tries. Ask for a new code in 10 minutes, or pick another way."

**ID check.** Before leaving Cuna: "You are going to Stripe, our ID check partner. You will take a photo of a government ID and a selfie. Stripe holds the photos for Cuna. People at Cuna do not look at them, and Cuna has them deleted within [N] days. Cuna keeps the name on the ID and whether it passed." [Continue] [Not now] (The number N and this wording are set with counsel, 7.4.)
- On return, checking: "Checking. This usually takes under a minute. You can keep working on your listing."
- Passed: "You are verified. A person at Cuna takes a quick look at your first listing, usually within 1 business day. After that your listings go live right away."
- Name differs, or the name is shared with another license: "Your ID passed. A person at Cuna needs to take one more look, usually within 1 business day. You do not need to do anything."
- ID not readable: "The photo could not be read. Try again in good light, with the whole ID in frame." [Try again] (2 tries, then a person)
- Failed: "We could not confirm your identity. A person at Cuna will look. You can also write to hello@hellocuna.com."

**Ask my brokerage.** "We asked [Manager first name] at [Firm] to confirm you. We will email you when they answer." After 3 days with no answer: "No answer yet. You can pick another way."

### Screen 4: Verified

> **You are verified**
> Renters will see "Licensed agent" on your page and your listings.
> [Publish my listing] or [Post a listing]

An email goes out at the same moment: "You are verified on Cuna. You can publish now." (No approval email exists today.)

### Screen 5: Publish

The existing form, plus the unit field, the "Rent-stabilized or income-restricted" tick and the attestation (3.1). On Publish:

- Checking: "Checking your listing. A few seconds."
- Live: "Your listing is live." [See it] [Post another]
- Sent back: the reason, at the field. Examples: "We could not find this address in city records." / "Fill in every fee, even when it is $0." / "This phrase may break fair housing rules: '...'. Change it and publish again." / "Renters reach you through Cuna. Take the phone number out of the description."
- Held: "Your listing is saved and waiting for a quick look by a person at Cuna. Reason: the rent is well below others nearby. We usually answer within 1 business day. If you can, add a line here that explains it." [Add a note]
- Held, first listing: "A person at Cuna looks at every new agent's first listing. We usually answer within 1 business day."
- Held, same home: "Another listing for this home is already on Cuna. We are asking both sides who represents it. If you have the listing agreement, you can send it now to speed this up."
- Held, city records down: "We could not reach the city's records to check the address. Your listing is saved. We will try again and email you."

### Waiting and refusal states (account level)

| State | Where | Wording |
|---|---|---|
| In review | Dashboard | "A person at Cuna is looking at your account. We usually answer within 1 business day. You can keep writing listings." |
| More needed | Dashboard and email | "We need one more thing to verify you: [the thing]. [Do it now]" |
| Not verified | Dashboard and email | "We could not verify this account. Reason: [reason]. If this is wrong, reply to this email and a person will look again." Reasons are a fixed list: "the license is not on the State's active list" / "the name on the ID does not match the license" / "this license belongs to another person" / "we could not confirm you own or manage this building". |
| License not found (after being verified) | Dashboard and email | "The State's active list no longer shows your license. Your listings are hidden until it does. If you renewed, it can take a few days to appear." [Check again] |
| Renewal likely in progress | Email | "The State's active list does not show your license right now. That often happens while a renewal is being processed. Your listings stay live until [date]." |
| License expiring | Email | "Your license shows an expiry date of [date]. Renew with the State so your listings stay live." |
| Moved brokerage | Dashboard | "You moved to [New firm]. Do you still represent these homes? Confirm each one by [date]." |
| Phone removed | Dashboard | "Verify a phone number to keep your listings live." |
| Suspended | Dashboard and email | "Publishing is paused on this account until [date] because of [reason, with the Terms section]. Your listings are hidden, not deleted. Reply to this email to ask for a second look." |
| Banned | Email | "This account has been closed under [Terms section]. You can ask for a review once, at hello@hellocuna.com." |

A refusal always carries a reason from the fixed list and a way to ask a person. No pending account sits forever: anything in review for 2 business days is raised to the admin by email.

The admin gets an email for each new item in the review queue, and one daily summary (from the existing cron) with counts only.

### The owner's screens

Same shape. The checklist reads: Email confirmed. Verify your phone. Check my ID. Add your building.

"Add your building": type the address. Results:

- First building: "City records list [OWNER NAME or LLC] for this building. Upload one document that shows your name with this building or its owner: a page of the operating agreement, the HPD registration, a signed management agreement, or an insurance or utility bill for the building. A person at Cuna will look, usually within 1 business day." [Upload]
- A later building, full name match to the current HPD registration: "The city's HPD registration lists you for this building. You can list homes here."
- Refused: "We could not confirm that you own or manage this building. If this is wrong, reply to this email."

---

## 6. What the renter sees

Pills about the poster, and one chip about the home. Each opens a one-tap sheet. The database decides every one of them. The browser never computes a badge.

| Pill or chip | Where | Shown when |
|---|---|---|
| **Licensed agent** | Agent page, agent card on a listing | L2, `profiles.verified`, account in good standing, and the license was seen on the State's active list in the last 7 days |
| **Licensed agent · Brokerage confirmed** | Same | The above, plus a confirmed firm whose name still equals the agent's current State brokerage, plus a manager's or broker of record's confirmation. Worked out at read time, not stored. |
| **Owner** or **Property manager** | Agent card on a listing at a confirmed building only. The profile page says "Owner" and nothing more. | The poster has a confirmed `owner_properties` row for this listing's BBL (and unit, when the row names one) |
| **Address checked** (chip on the home) | Listing card and page | See below |

This replaces "Verified by Cuna" on people and the bare word "Verified" on homes. What counts is the impression the label gives by itself, not the sheet behind a tap. "Verified listing" reads as "Cuna checked this home", and Cuna has not visited the home and cannot prove the poster is authorised. The chip names the one fact about the home that the database proves. (The chip is a fact about the home; the people facts stay on the poster's pill, as the listing card rules already require.) Keeping the word "Verified" is Joseph's decision (section 9).

**Sheet: Licensed agent**

> **Licensed agent**
> - New York State's active list shows a real estate license in this name. Cuna last saw it there on [date].
> - One of these, picked from the stored proof:
>   - "Confirmed through an email address at [Firm]."
>   - "[Firm] confirmed this agent."
>   - "Cuna checked a government ID in the same name as the license."
>   - "A person at Cuna checked this agent."
> - Jane Q Public, Licensed Real Estate Salesperson, [COMPASS], license ending 1234
>
> This is not a guarantee. See a home in person before you pay anything, and never send money to someone you have not met.

The name line is the name that was proved. During the 14 days after the State's name changes (2.4), it stays the proved name.

**Sheet: Brokerage confirmed** (the extra lines)

> - [Compass] holds an active New York broker license.
> - [Compass] confirmed this agent works there.

Shown only when a person at the firm tapped Yes. A firm mailbox alone, or a firm Cuna seeded, does not earn it: the firm did nothing in those cases. An individual broker shows "Licensed Real Estate Broker" with no second line.

**Sheet: Owner / Property manager**

> **Owner** (or **Property manager**)
> - This person is not a licensed agent. They told Cuna they own or manage this building.
> - Cuna checked their ID.
> - One of, from the stored proof: "The city's HPD registration for this address lists them." / "A person at Cuna read a document that ties them to this building, on [date]."
>
> This is not a guarantee. See a home in person before you pay anything, and never send money to someone you have not met.

**Sheet: Address checked**

> **What Cuna checked on this listing**
> - The address is a real New York City building in city records. Cuna has not confirmed the unit.
> - Posted by a licensed agent, or by the building's owner or manager, that Cuna has checked.
> - The poster told Cuna they have the owner's permission to advertise it.
> - No open report that Cuna counts.
>
> Cuna has not visited this home. See it in person before you pay anything.

`listings_verified()` is redefined to match these lines exactly (7.1, B8). Until the server writes the address (step 4), today's chip rests on a map point the browser wrote, so in step 1 the sheet drops the address line and the chip reads "Posted by an approved agent". The address line and the new chip arrive with step 4.

Never said, anywhere:

- "Background checked", "vetted", "safe", "trusted", "guaranteed".
- "Verified phone" or anything about a phone.
- "Exclusive confirmed" or "authorised", because no record can prove it.
- "Suspended" or "revoked" about anyone's license.
- "This person showed the license is theirs." No proof here shows that.
- "The address matched" as if the unit were confirmed. The claim is about the building.
- Anything about the agent as a person (reviews, "top agent", response promises).

Wording to fix in the same change, so no page overclaims: `src/lib/verified.js`, `Terms.jsx` section 4A, `landingContent.js`, `capabilities.js`, `helpContent.js`, `PostListing.jsx`, `listingChips.js` (the chip label), and the "prepare listings" line in `Privacy.jsx` (which becomes true once drafts open at L0).

A listing by a poster below L2 is never shown at all, so there is no "unverified" label to design.

---

## 7. Data model, routes, flags, vendors, cost

### 7.1 Proposed SQL

Sketch for a future `59-verification.sql` and later scripts. **Not run. Not tested.** Every statement about today's grants, policies and triggers comes from the scripts in the scratchpad folder, not from the live database, and must be confirmed first with read-only queries (`information_schema.role_table_grants`, `information_schema.column_privileges`, `pg_policies`, `pg_get_functiondef`). Test by role simulation in a transaction that ends in rollback. That method proves what each role can do under RLS and grants, not what the live app does through PostgREST.

House pattern, as scripts 53 to 58 use: `begin;`, a guard block that STOPs if any new object already exists, plain `create table` (never `if not exists`, which hid the name clash in the first draft), a verify block, `commit;`. Every function: `revoke all ... from public, anon, authenticated` and then grant, because Supabase grants EXECUTE to `anon` directly. Every table: `grant all ... to service_role`.

**Part A. Additive.**

```sql
-- PROPOSAL ONLY. Part A is additive: new tables, new nullable columns, new functions.
begin;

do $guard$
begin
  if to_regclass('public.dos_firms') is not null
     or to_regclass('public.dos_firm_domains') is not null
     or to_regclass('public.dos_firm_members') is not null
     or to_regclass('public.poster_verification') is not null
     or to_regclass('public.verification_blocklist') is not null
     or to_regclass('public.owner_properties') is not null then
    raise exception '%', 'STOP: a verification table already exists. Has this script already run?';
  end if;
end
$guard$;

-- A0. Switches the database can read. One row. Triggers cannot see Vercel flags.
create table public.verification_settings (
  id                    boolean primary key default true check (id),
  verify_on             boolean not null default false,  -- license fields locked, recompute is the gate
  listing_checks_on     boolean not null default false,  -- inserts become drafts, go-live is the only door
  report_autopause_on   boolean not null default false,
  dataset_version       bigint,                          -- rowsUpdatedAt of the last run
  dataset_row_count     integer,
  recheck_paused_reason text                             -- set when a run looked like a source fault
);
insert into public.verification_settings default values;
alter table public.verification_settings enable row level security;
revoke all on public.verification_settings from public, anon, authenticated;
grant all on public.verification_settings to service_role;

-- A1. Firms. NOT public.brokerages / brokerage_members: those are the script-46 team tables.
create table public.dos_firms (
  id                   uuid primary key default gen_random_uuid(),
  name_key             text not null unique,   -- normalised State business_name
  dos_business_name    text not null,          -- as the State spells it
  display_name         text,                   -- "Compass"; set by an admin only
  is_referral          boolean not null default false,
  confirmed_at         timestamptz,            -- null = not confirmed
  confirmed_how        text check (confirmed_how in ('admin_seed','claim_reviewed')),
  confirmed_by         uuid,                   -- the admin
  dos_last_seen_at     timestamptz,            -- a firm-type row under this name was on the list
  created_at           timestamptz not null default now()
);

create table public.dos_firm_domains (
  domain       text not null,                  -- lower case, punycode, e.g. 'compass.com'
  firm_id      uuid not null references public.dos_firms(id) on delete cascade,
  proposed_by  uuid references public.profiles(id) on delete set null,
  approved_at  timestamptz,                    -- null until an admin approves it
  approved_by  uuid,
  primary key (domain, firm_id)                -- one brand, several firms
);

create table public.dos_firm_members (
  firm_id       uuid not null references public.dos_firms(id) on delete cascade,
  profile_id    uuid not null references public.profiles(id) on delete cascade,
  role          text not null default 'agent'
                check (role in ('agent','manager','broker_of_record')),
  status        text not null default 'asked'
                check (status in ('asked','confirmed','removed')),
  confirmed_via text check (confirmed_via in ('manager','broker_of_record','admin')),
  confirmed_by  uuid references public.profiles(id) on delete set null,
  confirmed_at  timestamptz,
  created_at    timestamptz not null default now(),
  primary key (firm_id, profile_id)
);
-- All three: RLS on, no client grants except SELECT of one's own member row.
-- Managers read their roster through a function, so no agent's row leaks.

-- A2. One row per poster: the level and the State snapshot. Server writes only.
create table public.poster_verification (
  profile_id           uuid primary key references public.profiles(id) on delete cascade,
  track                text not null check (track in ('agent','owner')),
  level                smallint not null default 0 check (level between 0 and 2),
                       -- L3 is not stored. poster_badge() works it out.
  state                text not null default 'open'
                       check (state in ('open','in_review','needs_action','refused',
                                        'license_missing','suspended','banned')),
  state_reason         text,                   -- one of a fixed list of codes
  state_until          timestamptz,            -- end of a suspension or a grace period
  -- State license snapshot (public data)
  dos_license_number   text,
  dos_holder_name      text,
  dos_license_type     text,
  dos_business_name    text,
  dos_business_key     text,                   -- normalised
  dos_expires_on       date,                   -- reminders only, never a test
  dos_last_seen_at     timestamptz,            -- moves only when the row is found
  dos_dataset_version  bigint,
  dos_missing_versions int not null default 0,
  dos_first_missing_at timestamptz,
  firm_id              uuid references public.dos_firms(id) on delete set null,
  -- Person proof (L2 / O1). Result only. Never an image, never an ID number.
  person_proof         text check (person_proof in ('work_email','manager','id_check','admin')),
  person_proved_at     timestamptz,
  proof_license_key    text,                   -- the number this proof was for
  proof_holder_name    text,                   -- the State name this proof was for
  proof_business_key   text,
  proof_address_hash   text,                   -- keyed hash of the work address, +tag stripped
  id_provider          text,
  id_session_ref       text,                   -- the vendor's session id, stored by the server
  id_attempts          int not null default 0,
  id_redacted_at       timestamptz,            -- when Cuna had the vendor delete the images
  l2_due_by            timestamptz,            -- grace date for older accounts
  decided_by           uuid,
  updated_at           timestamptz not null default now()
);
alter table public.poster_verification enable row level security;
revoke all on public.poster_verification from public, anon, authenticated;
grant select on public.poster_verification to authenticated;
grant all on public.poster_verification to service_role;
create policy poster_verification_own on public.poster_verification
  for select to authenticated using (profile_id = auth.uid());

-- One license, one PROVED account. An L1 claim holds nothing, so squatting is pointless.
create unique index poster_verification_license_once
  on public.poster_verification (upper(btrim(dos_license_number)))
  where dos_license_number is not null and level >= 2
    and state not in ('refused','banned');
-- One mailbox, one proof.
create unique index poster_verification_proof_address_once
  on public.poster_verification (proof_address_hash)
  where proof_address_hash is not null;

-- A3. Bans that outlive the account. No link to profiles, on purpose.
create table public.verification_blocklist (
  kind        text not null check (kind in ('license','phone','email','id_person')),
  key_hash    text not null,                  -- license: the normalised number; others: keyed hash
  reason_code text not null,
  created_at  timestamptz not null default now(),
  primary key (kind, key_hash)
);
-- 'id_person' (ID name plus date of birth) stays unused until counsel approves it.

-- A4. Audit trail. Who decided what, on which evidence. Service role only.
create table public.verification_events (
  id           bigint generated always as identity primary key,
  profile_id   uuid,                         -- no FK: the row must outlive the account
  listing_id   uuid,                         -- no FK: the row must outlive the listing
  firm_id      uuid,
  kind         text not null,                -- license_check, work_email, id_check, manager_confirm,
                                             -- owner_match, admin_decision, recheck, listing_check,
                                             -- auto_pause, strike, suspend, restore, dispute
  result       text not null,                -- pass, fail, hold, review ...
  detail       jsonb not null default '{}',  -- codes, booleans, hashes; no documents, no ID data
  actor        uuid,                         -- the admin or manager, or null for the machine
  created_at   timestamptz not null default now()
);

-- A5. Work-email codes. Service role only. The code is stored as a keyed hash.
create table public.work_email_codes (
  profile_id   uuid primary key references public.profiles(id) on delete cascade,
  address_hash text not null,                -- for the per-address cap
  domain       text not null,                -- for the per-domain cap
  license_key  text not null,                -- the license this code is for
  code_hash    text not null,
  expires_at   timestamptz not null,
  wrong_tries  int not null default 0,
  sent_count   int not null default 1,
  created_at   timestamptz not null default now()
);
create index work_email_codes_address on public.work_email_codes (address_hash);
create index work_email_codes_domain  on public.work_email_codes (domain, created_at);

-- A6. Buildings an owner or manager may list at.
create table public.owner_properties (
  id                uuid primary key default gen_random_uuid(),
  profile_id        uuid not null references public.profiles(id) on delete cascade,
  bbl               text not null,
  unit_key          text,                    -- for a condo or co-op unit owner; null = whole building
  role              text not null check (role in ('owner','manager')),
  status            text not null default 'in_review'
                    check (status in ('confirmed','in_review','refused')),
  proof             text check (proof in ('hpd_contact','acris_deed','document','admin')),
  proof_source_date date,                    -- the date of the record or document relied on
  doc_path          text,                    -- private bucket; cleared 30 days after the decision
  decided_by        uuid,
  decided_at        timestamptz,
  created_at        timestamptz not null default now()
);
create unique index owner_properties_once
  on public.owner_properties (profile_id, bbl, coalesce(unit_key, ''));
-- RLS on; SELECT of one's own rows only.

-- A7. Listings: where it is, who may list it, and what the server checked.
alter table public.listings
  add column if not exists bbl                   text,
  add column if not exists bin                   text,
  add column if not exists unit                  text,
  add column if not exists unit_key              text,   -- A-Z0-9 only, written by the server
  add column if not exists authority             text
      check (authority in ('exclusive','open_authorized','owner')),
  add column if not exists authority_attested_at timestamptz,
  add column if not exists rent_regulated        boolean,
  add column if not exists hold_reason           text,
  add column if not exists status_before_hold    text,   -- what to restore after a hold or pause
  add column if not exists checked_at            timestamptz,  -- written by the server only
  add column if not exists photo_etags           text[];
create index listings_bbl_unit on public.listings (bbl, unit_key);
-- Additive on its own: nothing reads these yet. The new status values are Part B.

-- A8. Strikes. They outlive the account.
create table public.poster_strikes (
  id          bigint generated always as identity primary key,
  profile_id  uuid references public.profiles(id) on delete set null,
  license_key text,
  listing_id  uuid,
  reason_code text not null,
  decided_by  uuid,
  created_at  timestamptz not null default now()
);

-- A9. Fallback medians for the price check, by neighbourhood group (hand-kept).
create table public.price_floors (
  area_group text not null,                  -- e.g. 'Downtown Manhattan', not a borough
  bedrooms   int  not null,
  kind       text not null check (kind in ('rent','sale')),
  median     numeric not null,
  as_of      date not null,
  primary key (area_group, bedrooms, kind)
);

-- A10. What the public may know about an agent. Facts and dates only.
create function public.poster_badge(p_ids uuid[])
returns table (profile_id uuid, level smallint, license_type text, license_tail text,
               holder_name text, brokerage_name text, person_proof text, last_seen_on date)
language sql stable security definer set search_path = public as $$
  select v.profile_id,
         (case when m.profile_id is not null then 3 else 2 end)::smallint,
         v.dos_license_type,
         right(v.dos_license_number, 4),
         v.proof_holder_name,                       -- the name that was proved
         case when m.profile_id is not null
              then coalesce(f.display_name, f.dos_business_name)
              else v.dos_business_name end,
         v.person_proof,
         v.dos_last_seen_at::date
    from public.poster_verification v
    join public.profiles p
      on p.id = v.profile_id and p.role = 'poster' and p.verified
    left join public.dos_firms f
      on f.id = v.firm_id and f.confirmed_at is not null
     and f.name_key = v.dos_business_key            -- still the agent's firm today
    left join public.dos_firm_members m
      on m.firm_id = f.id and m.profile_id = v.profile_id
     and m.status = 'confirmed'
     and v.dos_license_type <> 'INDIVIDUAL BROKER'
   where v.profile_id = any (p_ids[1:200])
     and v.track = 'agent'
     and v.state = 'open'
     and v.level >= 2
     and v.proof_license_key = upper(btrim(v.dos_license_number))
     and v.dos_last_seen_at > now() - interval '7 days';
$$;
revoke all on function public.poster_badge(uuid[]) from public, anon, authenticated;
grant execute on function public.poster_badge(uuid[]) to anon, authenticated, service_role;

-- A11. The owner pill is per listing, because the proof is per building.
create function public.listing_owner_badge(p_ids uuid[])
returns table (listing_id uuid, role text, proof text, decided_on date)
language sql stable security definer set search_path = public as $$
  select l.id, op.role, op.proof, op.decided_at::date
    from public.listings l
    join public.profiles p on p.id = l.poster_id and p.role = 'poster' and p.verified
    join public.poster_verification v
      on v.profile_id = l.poster_id and v.track = 'owner' and v.state = 'open' and v.level >= 1
    join public.owner_properties op
      on op.profile_id = l.poster_id and op.bbl = l.bbl and op.status = 'confirmed'
     and (op.unit_key is null or op.unit_key = l.unit_key)
   where l.id = any (p_ids[1:200])
     and l.status in ('active','in_contract');
$$;
revoke all on function public.listing_owner_badge(uuid[]) from public, anon, authenticated;
grant execute on function public.listing_owner_badge(uuid[]) to anon, authenticated, service_role;

-- verify block here: RLS on for every new table, no anon grant, no client write grant.
commit;
```

**Part B. Not additive.** Each item changes something that exists. Each needs its own rollback script and its own test. The database cannot see Vercel flags, so "flag off is exactly today's site" is only true for Part B when one of two things holds: the item ships in the same pull request as the browser change that depends on it, or the item reads `verification_settings` and behaves as today while its switch is off. Each item below says which.

```sql
-- PROPOSAL ONLY. Part B is NOT additive.

-- B1. Lock the license fields. Today a verified poster can change them and keep
-- the badge (19-2c grants them). profiles already has column-level grants, so
-- this revoke works as written. Ships WITH the Profile.jsx change that removes
-- the license form (Profile.jsx:228-241), or that form breaks the day this runs.
revoke update (license_name, license_number, license_type, brokerage_name)
  on public.profiles from authenticated;

-- B2. Lock listings to the form's own columns. listings has a TABLE-level
-- INSERT/UPDATE grant today, and a column-level revoke does nothing while that
-- is held (19-2c.sql says so itself). So: drop the table grant, grant columns.
revoke insert, update on public.listings from authenticated;
grant insert (<every column PostListing, EditListing and BulkUpload really write>)
  on public.listings to authenticated;
grant update (<the same list, without poster_id>)
  on public.listings to authenticated;
-- Build the list by reading every .from('listings') call site in src/.
-- Never in either list: bbl, bin, unit_key, hold_reason, status_before_hold,
--   checked_at, photo_etags, authority_attested_at, listed_at, views.
-- Never in the UPDATE list: poster_id (this is what closes the team hijack).
-- lat, lng, geocoded_at leave both lists in step 4, when the server writes them.
-- Step 1 runs this with those three still in.

-- B3. One door to going live, and a gate that does not exempt the server.
-- Today require_verified_poster() (body recorded in 23-view-counter-pin.sql) is:
--   IF auth.uid() IS NOT NULL AND NOT EXISTS (verified poster NEW.poster_id) THEN RAISE
-- auth.uid() is null for the service role, so the server's own publish would
-- skip it, and it raises on every insert by an unverified poster, so drafts
-- cannot exist. Replacement:

alter table public.listings drop constraint listings_status_check;  -- confirm the name first
alter table public.listings add constraint listings_status_check check (status in
  ('draft','checking','held','paused',
   'active','in_contract','rented','sold','off_market','delisted'));

create function public.listing_go_live(p_listing uuid, p_checks jsonb)
returns text language plpgsql security definer set search_path = public as $$
begin
  -- p_checks is what the server found (bbl, bin, lat, lng, unit_key, photo etags,
  -- scan results). This function does not trust the caller for the rest. It:
  --   1. locks the row; requires status in ('checking','held');
  --   2. re-reads the poster by poster_id: profiles.verified, poster_verification
  --      open and level >= 2 (agent) or a confirmed owner_properties row for this
  --      bbl and unit_key (owner);
  --   3. re-checks fees (rentals), photo count >= 3, authority not null;
  --   4. applies the duplicate, price and new-account-cap rules;
  --   5. writes bbl, bin, lat, lng, geocoded_at, unit_key, photo_etags, checked_at;
  --   6. sets status to coalesce(status_before_hold,'active'), or 'held' with a
  --      hold_reason, or 'draft' with a hold_reason; writes a verification_events row;
  --   7. returns 'live', 'held' or 'draft'.
  return 'draft';
end $$;
revoke all on function public.listing_go_live(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.listing_go_live(uuid, jsonb) to service_role;

create function public.listings_gate() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  -- Inside listing_go_live() and the admin functions, current_user is the owner.
  -- The same test guard_profile_privileges (09) uses, minus service_role: a direct
  -- write by the service role is NOT trusted to make a listing live.
  trusted boolean := current_user in ('postgres','supabase_admin');
  live    constant text[] := array['active','in_contract'];
  hidden  constant text[] := array['draft','checking','held','paused'];
begin
  if trusted then return new; end if;
  if not (select listing_checks_on from public.verification_settings) then
    -- Switch off: today's rule, but keyed on the row, with no exemption.
    if (tg_op = 'INSERT' or new.status = any (live))
       and not exists (select 1 from public.profiles
                        where id = new.poster_id and verified) then
      raise exception 'Only verified posters can publish.' using errcode = '42501';
    end if;
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.status := 'draft'; new.checked_at := null; new.hold_reason := null;
    return new;
  end if;
  if new.poster_id is distinct from old.poster_id then
    raise exception 'A listing cannot change hands.' using errcode = '42501';
  end if;
  -- Never from a hidden state straight to a live one.
  if new.status = any (live) and old.status = any (hidden) then
    raise exception 'Use Publish.' using errcode = '42501';
  end if;
  -- Relisting: allowed for a checked listing of a verified poster within 30 days.
  if new.status = any (live) and not (old.status = any (live)) then
    if old.checked_at is null
       or old.status_changed_at < now() - interval '30 days'
       or not exists (select 1 from public.profiles
                       where id = new.poster_id and verified) then
      new.status_before_hold := new.status; new.status := 'checking'; new.checked_at := null;
    end if;
  end if;
  -- A content edit on a live listing hides it until the server re-checks.
  if old.status = any (live) and new.status = any (live) and (
       new.address is distinct from old.address or new.unit is distinct from old.unit
    or new.description is distinct from old.description or new.price is distinct from old.price
    or new.photos is distinct from old.photos or new.floor_plans is distinct from old.floor_plans
    or new.other_fees is distinct from old.other_fees
    or new.security_deposit is distinct from old.security_deposit
    or new.application_fee is distinct from old.application_fee
    or new.move_in_fee is distinct from old.move_in_fee
    or new.listing_type is distinct from old.listing_type
    or new.authority is distinct from old.authority) then
    new.status_before_hold := old.status; new.status := 'checking'; new.checked_at := null;
  end if;
  return new;
end $$;
-- create trigger listings_gate before insert or update on public.listings
--   for each row execute function public.listings_gate();
-- Replaces listings_require_verified_poster. Check the real column names first.
-- The freshness check (service role, active <-> off_market) passes the relist rule.
-- Ships with: the PostListing / EditListing / BulkUpload change that saves a draft
-- and then calls the server's publish action. PostListing.jsx:290 inserts
-- status 'active' today.

-- B4. One writer for profiles.verified, and it pauses listings.
create function public.poster_recompute(p_profile uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  -- With verify_on false: do nothing (the admin's Approve click is the gate, as today).
  -- verified := poster_verification.state = 'open' and level >= 2 (agent) or >= 1
  --   with at least one confirmed building (owner), and a verified phone_numbers row,
  --   and proof_license_key = the current license number, and not on the blocklist.
  -- When verified goes true -> false, or state becomes 'suspended' / 'license_missing':
  --   update listings set status_before_hold = status, status = 'paused',
  --     hold_reason = 'poster_not_verified'
  --   where poster_id = p_profile and status in ('active','in_contract');
  -- When it goes back to true: restore the rows paused for that reason.
  -- Writes a verification_events row either way.
  null;
end $$;
-- Called by triggers: after insert/update on poster_verification; after update or
-- delete on phone_numbers (removing or changing the number un-verifies, which is
-- what keeps the "2 accounts per number" cap meaningful); after update on
-- owner_properties. Called also by admin_decide_poster. Service role and triggers only.
-- The admin's Approve button stays for exceptions: it writes person_proof 'admin'
-- and an event, then calls this.

-- B5. Readers. Because the hidden states are values of status, every existing
-- reader already excludes them (the public select policy in 33 is
-- status in ('active','in_contract')). To change: the poster dashboard (labels
-- for the four new values), /admin (the hold queue), status_label(), the status
-- rules trigger from 45, and listings_record_event (44) must ignore moves into
-- and out of the hidden states. List them from pg_proc and grep before writing.

-- B6. Replace the text-only duplicate index (46: listings_one_live_per_address_idx).
-- drop index public.listings_one_live_per_address_idx;
-- create unique index listings_one_live_per_unit_per_poster
--   on public.listings (poster_id, bbl, coalesce(unit_key, ''), listing_type)
--   where status in ('active','in_contract') and bbl is not null;
-- Two posters at one unit are handled by check 6, not an index. Rows without a
-- bbl (older listings) need the old index kept until they are backfilled.

-- B7. Fee, photo and attestation rules live inside listing_go_live() (B3), not in
-- a separate trigger, so there is one place and the server path cannot skip them.
-- The fee-word scan covers description and every other_fees description.

-- B8. Redefine listings_verified() (53).
-- select l.id
--   from public.listings l
--   join public.profiles p on p.id = l.poster_id and p.role = 'poster' and p.verified
--   join public.poster_verification v on v.profile_id = l.poster_id and v.state = 'open'
--  where l.id = any (p_ids[1:200])
--    and l.status in ('active','in_contract')          -- kept from today's function
--    and l.bbl is not null and l.checked_at is not null and l.authority is not null
--    and (   (v.track = 'agent' and v.level >= 2
--             and v.dos_last_seen_at > now() - interval '7 days')
--         or (v.track = 'owner' and exists (
--               select 1 from public.owner_properties op
--                where op.profile_id = l.poster_id and op.bbl = l.bbl
--                  and op.status = 'confirmed'
--                  and (op.unit_key is null or op.unit_key = l.unit_key))))
--    and not exists (select 1 from public.listing_flags f
--                     where f.listing_id = l.id and f.resolved_at is null)
--    and not exists (select 1 from public.listing_reports r
--                     where r.listing_id = l.id and r.status = 'open' and r.counts);
-- listing_reports gains "counts boolean not null default false", set by
-- listing_report_check() under the rules in 3.3.

-- B9. Storage. Today uploads to listing-photos need verified = true (09).
--   - New private bucket 'listing-drafts': insert into one's own folder at L1 with
--     a verified phone; 20 files and 10 MB each while below L2; no public read.
--     The server copies files to listing-photos at go-live (a storage copy, no download).
--   - New private bucket 'verification-docs': owner insert, admin read, no public read.
--   - No UPDATE policy on listing-photos objects, so a checked file cannot be swapped.

-- B10. Stop relisting from resetting listed_at within 30 days
-- (listings_status_timestamps in 33-listing-status.sql). A first move from
-- 'draft' to live sets listed_at; moves out of 'checking', 'held' and 'paused' do not.

-- B11. Teams (46). Drop policy "Brokerage owners update team listings" on
-- public.listings. Ships with the Team.jsx change that removes the owner's
-- status buttons. Returns in step 6 with the member's consent.

-- B12. Delete my account (58). delete_my_account() counts files in
-- 'listing-photos' and 'applications' only, and src/lib/deleteAccount.js walks
-- exactly those two (FILE_BUCKETS). Add 'listing-drafts' and 'verification-docs'
-- to both, or deletion breaks for anyone with a draft or a document. Also: refuse
-- while the account has a strike in 12 months, a suspension, a ban or an open review.

-- B13. agent_public() (46) returns profiles.brokerage_name and license_type, which
-- the agent typed. Change it to read the State snapshot in poster_verification.

-- B14. Admin actions as functions, each checking is_admin and writing an event:
--   admin_decide_poster(id, decision, reason), admin_remove_listing(id, reason_code, strike),
--   admin_suspend_poster(id, days, reason), admin_release_hold(listing_id),
--   admin_approve_domain(domain, firm_id), admin_decide_property(id, decision),
--   admin_decide_firm_claim(firm_id, profile_id, decision),
--   admin_move_license(from_profile, to_profile)  -- clears the old row's number
--                                                 -- in the same transaction.
-- Report thresholds (3.3) live in one function called by a trigger on
-- listing_reports: listing_report_check(listing_id). It does nothing while
-- report_autopause_on is false. The renter notice trigger reads the reason code (3.4).
```

Before any of this: run the audit's seven read-only queries, confirm the grants and policies named above against the live database, and check for license numbers that are already claimed twice.

### 7.2 Where each server action lives

`api/` holds 12 route files and may not hold 13 (two tests count them). The first draft put these actions in `api/phone.js` and `api/listing-freshness.js`. That was wrong: `api/phone.js` answers 404 unless `PHONE_VERIFY_ENABLED` is on and 401 when signed out, and `api/listing-freshness.js` answers 404 unless `LISTING_FRESHNESS_ENABLED` is on (off in Production). Hanging verification off them would tie it to two unrelated kill switches.

So: **replace the stub `api/feed-import.js` with `api/verify.js`.** The stub answers 501 and imports nothing, and no test or page calls it. The count stays at 12. The cost: the future brokerage feed becomes an action on another route. Shared logic goes in underscore files (`api/_verify.js`, `api/_verify-store.js`, `api/_id-provider.js`, `api/_listing-check.js`), which do not count as routes.

| Action | Where | Notes |
|---|---|---|
| The "Is this you?" preview | The browser, reading data.ny.gov directly | Public data, as `licenseCheck.js` does today. No server lookup for signed-out callers, so nothing to rate limit and nothing that reveals who is on Cuna. |
| `license_claim` (reads the State again, stores the snapshot, sets L1) | `api/verify.js` | Signed in. Format check on the server first. Checks the blocklist. |
| `work_email_send`, `work_email_check` | `api/verify.js` | Counted in the database, per account, per address and per domain. The address comes from `auth.users` or from what the agent typed for the code; never from `profiles`. |
| `id_start` (creates the vendor session, stores its id, returns its link) | `api/verify.js` | Signed in, L1, typed name matches the State name. Caps per account (2), per phone hash, per IP hash, and the daily count and cost caps. |
| `id_finish` (asks the vendor for the result) | `api/verify.js` | Uses the session id stored on the server for that profile, never one sent by the browser. No webhook: the server asks when the person returns, when they next open the dashboard, and in the daily cron. |
| `firm_claim`, `member_ask`, `member_confirm`, `member_remove`, `domain_propose` | `api/verify.js` | Signed in |
| `dispute_license` ("This is my license") | `api/verify.js` | Opens a review. Moves nothing. |
| `property_add` (owner: address to BBL, gathers PLUTO, ACRIS and HPD evidence) | `api/verify.js` | Signed in. Checks the blocklist. |
| `recheck_mine` (the "Check again" button) | `api/verify.js` | Limited to 3 a day |
| `publish` (runs the listing checks, then calls `listing_go_live()`) | `api/verify.js` | Signed in. Also retries `address_check_pending` holds when the poster opens the dashboard. |
| Daily license re-check, firm re-check, unfinished ID sessions, ID image deletion, held-address retries, review queue summary, expiry reminders, deleting old documents | `api/alerts-digest.js` | The existing cron. Placed before the `ALERT_EMAILS_ENABLED` early return, next to `runFreshness()`, wrapped so it never throws. Add `"api/alerts-digest.js": { "maxDuration": 60 }` to `vercel.json`; it has no entry today. |
| Emails (verified, refused, held, license not found, admin alerts) | Sent from inside the action that causes them, through one helper in `api/_verify.js` | Outside Production, mail goes only to `INQUIRY_TEST_RECIPIENT`, as today. Every value through `esc()`. |
| Admin decisions | No route | Database functions called from /admin (B14) |

### 7.3 Flags

All off in Production by default. Turning each on is Joseph's switch. A server flag and its browser twin are set together. `VITE_` flags need a redeploy. Secrets never have a `VITE_` twin.

| Feature | Server | Browser | Database switch |
|---|---|---|---|
| Server license check, L1, new sign-up screens | `POSTER_VERIFY_ENABLED` | `VITE_POSTER_VERIFY_ENABLED` | `verify_on` |
| Work-email proof | `POSTER_WORK_EMAIL_ENABLED` | `VITE_POSTER_WORK_EMAIL_ENABLED` | none |
| ID check | `ID_CHECK_ENABLED` | `VITE_ID_CHECK_ENABLED` | none |
| Owner track | `OWNER_VERIFY_ENABLED` | `VITE_OWNER_VERIFY_ENABLED` | none |
| Daily re-check | `LICENSE_RECHECK_ENABLED` (plus `LICENSE_RECHECK_DRY_RUN=true` to log and change nothing) | none | none |
| Server listing checks | `LISTING_CHECKS_ENABLED` | `VITE_LISTING_CHECKS_ENABLED` | `listing_checks_on` |
| Automatic pause on reports | `REPORT_AUTOPAUSE_ENABLED` | none | `report_autopause_on` |
| Firm accounts | `BROKERAGES_ENABLED` | `VITE_BROKERAGES_ENABLED` | none |
| Availability check (exists) | `LISTING_FRESHNESS_ENABLED` | none | none |
| Verified phone before publishing (exists in the browser; moves into `poster_recompute`) | `POSTER_PHONE_REQUIRED` | `VITE_POSTER_PHONE_REQUIRED` | part of `verify_on` |

A database switch is set together with its flags. It exists because triggers cannot read Vercel settings.

Secrets and settings, server only: `STRIPE_IDENTITY_SECRET_KEY` (a restricted key with no access to sensitive verification results), `SOCRATA_APP_TOKEN`, `VERIFY_HASH_SECRET` (or derived from the service-role key, like the link signing key), `ID_CHECK_DAILY_CAP` (default 50), `ID_CHECK_DAILY_COST_CAP` (default $75), `ID_IMAGE_RETENTION_DAYS`, `VERIFY_ADMIN_EMAIL`.

What "off" means, honestly: with every flag and database switch off, pages and server actions behave as today. The Part B items that are plain grant or policy changes (B1, B2, B11) take effect the moment they are run, whatever the flags say, which is why each ships in the same pull request as its browser change.

### 7.4 Vendors and what is free

Free:

| Thing | Source | Key |
|---|---|---|
| License, brokerage, broker rows, expiry | data.ny.gov `yg7h-zjbf` | None needed. A free Socrata app token lifts the shared limit. Get one. |
| Address to BBL and BIN | NYC GeoSearch (already used) | None |
| Units, building class, owner name | PLUTO `64uk-42ks` | None |
| Last deed and its parties | ACRIS `8h5j-fqxa`, `bnx9-e6tj`, `636b-3b5g` | None |
| Rental registration and contacts | HPD `tesw-yqqr`, `feu5-w2e2` | None. Contact names are for the reviewer only, never shown. |
| Work-email code, all emails | Resend (already used) | Existing |

Paid:

| Thing | Vendor | Price (unconfirmed, re-read before deciding) | Why this one |
|---|---|---|---|
| Photo ID plus selfie | **Stripe Identity** | About $1.50 per completed check, no monthly minimum. A free first batch was reported and is not confirmed. | No minimum, hosted flow. Veriff was reported cheaper per check with a monthly minimum. Persona is worth an application later. |
| Phone code | Twilio Verify (already built) | About $0.06 per verified number | Exists |

**Where the ID photos really are.** The first draft said "Cuna never sees or keeps the photos". That is not true with Stripe Identity as understood here (confirm against Stripe's current Identity terms; they were not fetched). Stripe is the processor and Cuna's Stripe account holds the ID images, the selfie, the date of birth and the document number, viewable in the Stripe Dashboard and by API, until Cuna has the session redacted. So:

- The consent screen and Privacy say what is true: Stripe holds the photos for Cuna, people at Cuna do not look at them, and Cuna has them deleted within N days.
- The server uses a restricted key that cannot read sensitive results. It reads the name and the pass or fail.
- The daily cron calls Stripe's redact action once a decision is final, and stores `id_redacted_at`.
- Dashboard access to Identity is limited to Joseph.
- Privacy gains a retention line. Counsel reads all of it before the ID check goes live.

Not used: credit-bureau identity questions (TransUnion, Experian), any criminal or credit screening, postal codes, REBNY data.

The ID vendor sits behind a small adapter (`api/_id-provider.js`), like the phone provider, so it can be swapped.

### 7.5 Rough cost

Assumptions, to be replaced with real numbers after the first month: 40% of agents pass L2 by brokerage email or manager and need no ID check (lower than the first draft's 50%, because of the surname rule and the franchise domains). 60% use the ID check or a person. Add 20% for retries and owners. Each account is checked once. Monthly steady state after that is new sign-ups only, taken as 5% of the base a month.

| Posters on Cuna | ID checks to get there | One-time ID cost | Phone codes (one-time) | Monthly after that (ID + phone + email) |
|---|---|---|---|---|
| 100 | about 70 | about $105 | about $6 | about $6, and $0 for email on Resend's free tier |
| 1,000 | about 700 | about $1,050 | about $60 | about $55, plus $20 for Resend Pro |
| 10,000 | about 7,000 | about $10,500 | about $600 | about $560, plus $20 to $90 for Resend |

The daily re-check is free at every size: 10,000 licenses is 50 requests a day. All the city and State data is free.

One cost outside this design: Vercel's free plan gives one daily cron and is understood to be for non-commercial use (re-read its terms). A paid plan is about $20 a month. Decide before agents arrive in numbers.

Person time is the real cost, and this revision spends more of it on purpose: every owner's first building, every firm's first claim, the first listing of each ID-only agent and each owner, shared-name ID passes, and every license dispute. At 100 posters that is a few items a day at most. The aim is under 25% of accounts and under 10% of listings reaching a person at launch, falling as firms join. Measure both from `verification_events` and show them in /admin. If the queue outgrows one person, the first thing to relax is the first-listing hold for ID-only agents at firms with a clean record.

---

## 8. Abuse cases

| # | Abuse | How it is stopped |
|---|---|---|
| 8.1 | **Borrowed license number.** Someone copies a real agent's number, name and firm from the public list. | L1 alone cannot publish and holds nothing. L2 needs a surname mailbox at that agent's brokerage, that brokerage's manager, an ID in the same name, or a person at Cuna. |
| 8.2 | **Fake brokerage.** Someone invents a firm, registers a look-alike domain, or makes a script-46 team called "Compass". | A firm exists only as a normalised name with an active firm-type row in the State dataset. A domain counts only after a person at Cuna approves it. A first claim of a firm is always reviewed by a person who calls the firm's published number. Team names are never shown as a brokerage and never feed a badge. |
| 8.3 | **A real agent's license taken by someone else.** A coworker with a mailbox, a namesake with a real ID, or a fake ID. | A coworker fails the surname rule unless they share the surname. One mailbox proves one license. A namesake ID pass goes to a person when the name is shared, and the first listing is held. When the real agent arrives, "This is my license" opens a review: neither account changes until a person decides. An honest agent can never be knocked off by someone else's proof. |
| 8.4 | **An agent verified, then gone rogue.** Bait and switch, fake availability, asking for a fee, listing homes they do not represent. | The attestation is on record per listing. Any edit to the address, text, price, photos or fees hides the listing until the checks run again, even when the edit is sent straight to the database. Fee words are scanned in the description and in every `other_fees` line. Reports from renters they actually answered pause a listing. Strikes escalate to a ban, and the blocklist outlives the account. |
| 8.5 | **Mass fake accounts.** | A confirmed email is needed for anything. L1 holds nothing, so parking on license numbers gains nothing. Photos need L1 and a phone. One phone serves at most 2 accounts, and removing the number un-verifies the account, so a number cannot be passed along. The ID check needs a name that already matches the State record, allows 2 attempts per account, and is capped per phone, per IP and per day. New accounts have a publish cap. Nothing below L2 is ever shown to a renter. |
| 8.6 | **A competitor reporting honest listings.** | Reports from poster accounts never pause anything. A renter's single report pauses only when the poster had actually answered that renter. One reporter, one automatic pause in 30 days. Two automatic pauses per poster per day at most. A broker's "not authorised" pauses only with the agreement attached. A stray report no longer removes the chip. A wrongly paused listing returns with its original `listed_at`. |
| 8.7 | **An owner who does not own it.** The cheapest scam there is. | ID check for every owner. A person reviews every owner's first building. City records are evidence for that person, never a pass by themselves, because they can be searched for a namesake. Documents must carry the person's own name. Publishing only at confirmed buildings, and only the confirmed unit for a unit owner. The first listing is held. The label says "Owner", never "Licensed". |
| 8.8 | **A manager vouching for a friend, or a false claim of a firm.** | A first claim of a firm is reviewed by a person. A manager must have a proof of their own, can only confirm someone the State already places at that firm, sees the requester's sign-up email, and is capped at 10 a day. Every confirmation is recorded under the manager's name. |
| 8.9 | **Someone calls the database directly to skip the form.** | The browser holds grants only on the form's own columns (B2). It cannot write `poster_id`, the building, the check time or the hold reason. It cannot move a hidden listing to live: only `listing_go_live()` can, and only the server can call it (B3). A direct content edit hides the listing. |
| 8.10 | **Moving a listing under an honest agent's badge through a team.** | `poster_id` cannot be written by the browser, the gate refuses a change of hands, and the team-owner update policy is dropped (B11). |
| 8.11 | **Shedding a ban or strikes by deleting the account.** | The blocklist and strike rows do not hang off the profile. Deletion is refused while a strike, suspension, ban or review is open. |
| 8.12 | **Stepping around a check.** A different unit string, three 19% price cuts, a re-saved photo, a fee in "other fees". | `unit_key` keeps letters and digits only. A cross-poster rule on BBL, beds and price catches an invented unit. Every price cut re-runs the price check. Fee and money words are scanned in `other_fees`. A re-saved photo is not caught (section 10). |

---

## 9. Build order

Each step ships alone, behind its own flag, on its own branch and PR.

| # | Step | Size | What it gives |
|---|---|---|---|
| 1 | **Make today's badge true, and close the doors under it.** The license check runs on the server and is stored (A0, A2, A3, A4). License fields lock with the Profile change (B1). Listings lock to the form's columns, with no `poster_id` in the update list (B2). The team-owner update policy is dropped (B11). The gate is keyed on the listing's poster with no server exemption (B3, with the switch off). `poster_recompute` becomes the one writer of `verified`, and losing it pauses live listings (B4; this step adds the `paused` status value). `agent_public()` reads the State snapshot (B13). Approve needs a stored check and writes an audit row. A refuse state with a reason. Emails to the agent (verified, refused) and to the admin (someone is waiting). Admin "Remove listing" with a reason code and "Suspend poster". The chip sheet is cut back to what is proven today, with no address line. | L | The gaps a scammer could use today are closed, while a person still approves. The flow does not change for agents. Larger than in the first draft because the database plumbing every later check stands on moved here. |
| 2 | **Automatic agent path.** `api/verify.js` replaces the feed stub. New sign-up with the "Is this you?" card. Text drafts at L0, photos at L1 into the drafts bucket (B9, B12). Firm domain seed list and work-email proof with the surname rule. L2 by brokerage email sets `verified` with no person. "Have a person at Cuna check" for everyone else. Daily re-check in the cron, first in dry-run mode. Review queue in /admin. | M | Agents at known firms go from sign-up to live in minutes. Everyone else gets a person, usually within a day. |
| 3 | **ID check and the owner track.** Counsel has read the consent and Privacy text. Stripe Identity behind the adapter, with redaction. Order-free name match. Shared-name and dispute reviews. The first-listing hold. Owners: ID, building list, the evidence view for the reviewer, document upload. | M | Free-mail agents pass without waiting for a person on the account, only on the first listing. Owners have a path that a namesake cannot walk through. |
| 4 | **Listing checks on the server.** The remaining hidden statuses, `listing_go_live()` with `listing_checks_on`, BBL and unit, the edit trigger, duplicate rules, fee and photo rules, the scans, price hold, the attestation, publish caps, the hold queue, the new `listings_verified()` and the "Address checked" chip. `lat`, `lng` and `geocoded_at` leave the browser's grants. | L | The chip means what its sheet says. Smaller than it would have been with a second state column, because existing readers already hide the new statuses. |
| 5 | **Reports that act.** Counting rules, automatic pause with its limits, strikes, suspension, the blocklist, reason-coded notices to renters, the "what to do" page. | M | A fake listing comes down in hours, and honest agents are protected from pile-ons. |
| 6 | **Firm accounts.** Reviewed claim by a broker, managers, roster, "Brokerage confirmed" pill, move-brokerage flow, teams with consent. Later: the brokerage feed as a fast lane. | L | A firm's agents join on a manager's tap. This is what makes Cuna easy to adopt firm by firm. |

Steps 1 to 3 answer "is this agent real". Step 4 answers "is this listing real". Steps 5 and 6 keep it that way at scale.

### What only Joseph can do

| Item | Type | Recommendation |
|---|---|---|
| Confirm today's grants and policies with read-only queries, then run each SQL script in the Supabase SQL editor | Action | Part A first, alone. Part B one item at a time, each with its rollback script, each in step with its pull request. |
| Create a Stripe account, switch on Identity, make a restricted key, limit Dashboard access, add the key to Vercel | Account and key | Needed for step 3. Start the account now, since approval can take days. |
| Get a free Socrata app token and add it to Vercel | Key | Needed for step 2. Five minutes. |
| Have a New York real estate or privacy lawyer read sections 2.4 to 2.6, 3.1, 3.3, 3.4, 4 and 6, the ID consent screen, and the Privacy and Terms changes | Legal | Before step 3 goes live. Steps 1 and 2 use public data and existing email only and can ship before the read. |
| Read the Open NY and NYC Open Data terms of use, and Stripe's Identity terms | Legal | The research could not fetch them. Before step 2 (data) and step 3 (Stripe). Use the data only to check people who sign up, never to build a list of agents to email. |
| Badge words for people: keep "Verified by Cuna" or move to "Licensed agent" | Decision | Move to "Licensed agent". It says what was checked and cannot be read as a guarantee. |
| Chip words for homes: keep "Verified" or move to "Address checked" | Decision | Move. "Verified listing" promises more than any record can prove, and the label is what people read. |
| Is L2 required to publish, or is L1 plus a person's approval enough | Decision | L2 required. "A person at Cuna checks" is one of the L2 proofs, so nobody is shut out. |
| Who pays for the ID check | Decision | Cuna. Charging would break "nobody pays to be verified". |
| ID vendor | Decision | Stripe Identity now, after re-reading its price and terms. |
| Are owners allowed at launch | Decision | Yes, but only after step 3, with the ID check and a person's review of each first building. Until then, keep owners on manual review. |
| The seed list of about 50 brokerage email domains | Action | Joseph or a person he trusts builds it by hand from each firm's own website, one row per (domain, firm). No national franchise domains. Start with the 20 largest firms by agent count in the dataset. |
| Review promise | Decision | "Usually within 1 business day", written as a target in the Terms. One person cannot promise more. |
| Grace period for accounts approved under the old flow | Decision | 30 days to reach L2. |
| What happens to listings when a license leaves the State's list | Decision | Pause after 3 missing versions over 2 business days, with 10 business days of grace near a renewal, as in 2.4. Hidden, never deleted. |
| Price check: hold or only flag | Decision | Hold under 50% of the median, with the rent-stabilized tick for posters with a clean record. |
| `api/verify.js` in place of the feed stub | Decision | Yes. The alternative ties verification to the phone and freshness kill switches. |
| A public contact number for agents | Decision | Not in this design. If added later, it is its own opt-in field, never the verified number, and never in the description. |
| Vercel plan | Decision | Move to the paid plan before inviting brokerages. |
| Turning on each Production flag and its database switch, including the availability check | Action | One at a time, in the build order, each after its smoke checklist. |

---

## 10. Limits of this design

- Nothing here proves a listing is authorised by the owner. No public record can. The attestation, the dispute path and the strikes are the answer, and no label claims more.
- No proof here shows that the person at the keyboard is the license holder. A work mailbox proves the firm and a matching surname. An ID proves a real person with the same name. The State list has no date of birth to bind to. The badge says which proof was given, and a person looks where the proof is weakest.
- A colleague at the same firm with the same surname, or a namesake with a real ID whose name is not shared with another licensee, can still pass. The dispute path, the first-listing look and the renter warnings are the backstop.
- The State's list says a license is active. It carries no discipline history. Cuna cannot see a past suspension.
- An agent can be off the State's list for honest reasons (a renewal in progress). The grace period softens this and does not remove it.
- The unit is never confirmed against a record. An invented unit number in a real building is caught only by the cross-poster price rule, the unit count and reports.
- The duplicate photo check catches a copied file, not a re-saved, cropped or resized one.
- A banned person with a new phone and email can try the owner track. Only a person's review of the first building stands in the way, until an ID-based block is approved by counsel.
- The share of agents who pass by brokerage mailbox (taken as 40%) is a guess. It drives the cost and the review load. Measure it in the first month.
- The review promises depend on one person. They are written as targets.
- Vendor prices, Stripe's data handling, Vercel's plan terms, the FARE Act figures and the board-fee reading were not confirmed against the vendors' or the law's own text.
- The live database was not read for this design. Every statement about today's grants, policies and triggers comes from the scripts on disk and must be confirmed before Part B is written in full. Column names in the gate trigger sketch (for example `floor_plans`, `status_changed_at`) must be checked against the live table.
