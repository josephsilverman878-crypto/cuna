# Agent verification: build contract (steps 1 and 2)

Written 2026-12-17 against main b549b6e, branch `feature/verify-agents`. The design is `docs/verification-design.md`; this file is the contract three builders (SQL, SERVER, BROWSER) work from in parallel. Where this file and the design differ, this file wins for this build, and section 12 lists every difference.

Nothing here has been run. No SQL is run by anyone in this job. The code is merged with every flag off and the SQL not applied.

## 0. Rules for all three builders

- Work only in this worktree. No new branch, no push, no PR, no Vercel, no Supabase, no browser.
- A file has ONE owner (section 1). Do not edit a file you do not own. If you need a change in someone else's file, it is already in this contract or it does not happen.
- `api/` keeps exactly 12 route files. `api/feed-import.js` is deleted and `api/verify.js` is added in the same commit.
- With the flags off nothing may call a table or function from script 60. Every call site sits behind a flag read named in section 5.
- Never log an email address, a code, or a hash of either. Logs carry action names, result codes and counts.
- Copy: plain English, no em dashes, "license" spelling, never call Cuna a broker or an agent. Never say "suspended", "revoked", "background checked", "vetted", "trusted", "guaranteed", or anything about a phone.
- Checks before a commit: `PRERENDER=0 npm run build`, every `test:*` suite (the 4 date-bound failures in `test:outside` are known), and `npm run test:verify`.

## 1. File map

### SQL builder (all in `/Users/josephsilverman/Desktop/CUNA/cuna-security/`, never committed, pure ASCII)

| File | What |
|---|---|
| `60-preflight.sql` | Read-only. Section 3.5. |
| `60-verify-agents.sql` | Additive only. Section 3.1 to 3.3. |
| `60-verify-agents-test.sql` | Role simulation in one transaction that ends by RAISING the probe report (the 58 pattern: `pg_temp.probe`). |
| `60-verify-agents-verify.sql` | Read-only: every object exists, RLS on, grants as in 3.3. |
| `60-verify-agents-rollback.sql` | Drops every 60 object. Does not touch `profiles.verified`. |
| `61-verify-harden.sql` | Non-additive. Section 3.4. |
| `61-verify-harden-test.sql`, `61-verify-harden-verify.sql`, `61-verify-harden-rollback.sql` | Same conventions. The rollback restores the `guard_profile_privileges()` body the preflight printed. |
| `61-verify-switch.sql` | Two statements, the second commented out: `update public.verification_settings set verify_on = true;` and the same with `false`. Run by Joseph only, after 61, when the flags go on. |

### SERVER builder

| File | New or changed | What |
|---|---|---|
| `api/verify.js` | new (replaces the stub) | The route. Section 4. |
| `api/feed-import.js` | deleted | |
| `api/_verify.js` | new | Flags, settings, messages, the actions (store, fetch and mailer passed in). |
| `api/_verify-store.js` | new | The real store (service-role client, the RPCs in 3.2) and the State fetch. |
| `api/_verify-email.js` | new | The four emails (section 7), `esc()` from `_links.js`. |
| `api/_verify-recheck.js` | new | The daily re-check, `runFromCron(env)`, never throws. Section 8. |
| `api/alerts-digest.js` | changed | Calls the re-check next to `runFreshness()`. |
| `src/lib/verifyRules.js` | new | Pure rules shared by server and browser. Section 2. No imports except `./emailDomainCheck.js`. No `import.meta`. |
| `vercel.json` | changed | Adds `"api/alerts-digest.js": { "maxDuration": 60 }` and `"api/verify.js": { "maxDuration": 30 }`. |
| `package.json` | changed | One line: `"test:verify": "node --test tests/verify-*.test.mjs"`. |
| `tests/verify-rules.test.mjs`, `tests/verify-api.test.mjs`, `tests/verify-email.test.mjs`, `tests/verify-recheck.test.mjs` | new | Fake fetch, fake store. No network. |
| `CLAUDE.md` | changed | New "Agent verification" section after "Verification"; five rows in the Flags table (section 5). |
| `docs/xml-feed-design.md` | changed | One line: the stub route is gone; the feed becomes an action on another route when it is built. |

### BROWSER builder

| File | New or changed | What |
|---|---|---|
| `src/lib/verify.js` | new | The flag reads, `callVerify(action, body)` (fetch to `/api/verify` with the session token, the `src/lib/phone.js` pattern), the RPC wrappers (`myVerification`, `posterBadges`, `adminVerifyQueue`, `adminFirmDomains`, `adminFirmDomainAdd`, `adminFirmDomainRemove`), `previewLicense(number)` (uses `lookupLicense` from `licenseCheck.js` and `pickLicenseRow` from `verifyRules.js`). |
| `src/lib/verifyCopy.js` | new | Pure: `verifyStage(profile, v)`, every screen string, the pill sheet builder. Runs under plain Node. |
| `src/pages/GetVerified.jsx` | new | `/get-verified`. Section 6. |
| `src/components/verify/RegisterProVerify.jsx` | new | The new sign-up form. |
| `src/components/verify/IsThisYouCard.jsx` | new | The preview card. |
| `src/components/verify/WorkEmailProof.jsx` | new | Enter work email, enter code. |
| `src/components/verify/VerifyBanner.jsx` | new | The one-line status banner for the dashboard, Post a listing and Profile. |
| `src/components/verify/LicensedAgentPill.jsx` | new | "Licensed agent" pill and sheet, from `poster_badge()`. |
| `src/components/AdminVerify.jsx` | new | The review queue and the firm-domain form. |
| `src/pages/RegisterPro.jsx` | changed | Flag on: renders `RegisterProVerify`. Flag off: today's form, byte for byte in behaviour. |
| `src/components/CheckEmail.jsx` | changed | Optional `note` prop (one extra line). Absent: today's screen. |
| `src/main.jsx` | changed | `{VERIFY_ON && <Route path="/get-verified" ...ProtectedRoute>}`. |
| `src/pages/Admin.jsx` | changed | Section 6.4. |
| `src/pages/PosterDashboard.jsx`, `src/pages/PostListing.jsx`, `src/pages/Profile.jsx` | changed | Section 6.3. |
| `src/components/listing/detail/AgentCard.jsx`, `src/pages/AgentPage.jsx` | changed | Section 6.5. |
| `src/lib/capabilities.js` | changed only if needed | The poster card that says "a person approves the account" (line 264) is not always true with the flag on. With `VERIFY_ON` it reads: "Cuna checks your license with New York State before a listing can go live." Flag off: today's text. |
| `src/styles/pages/account.css` | changed | New `au-` / `ac-` rules for sign-up and Get verified. Tokens only. |
| `src/styles/pages/admin.css` | changed | New `ad-` rules for the queue. |
| `tests/verify-ui.test.mjs` | new | `verifyCopy.js` stages and strings; greps that prove the flag gates (section 9); the banned-words list. |

Not touched by anyone: `src/context/AuthContext.jsx`, `src/lib/licenseCheck.js`, `src/lib/emailDomainCheck.js`, `src/lib/verified.js`, `src/components/VerifiedBadge.jsx`, `src/components/VerificationChecks.jsx`, `src/lib/listingChips.js`, `BulkUpload.jsx`, `Team.jsx`, Terms, Privacy, Help, landing copy.

## 2. `src/lib/verifyRules.js` (SERVER owns; BROWSER imports)

Exact exports. All pure.

| Export | Contract |
|---|---|
| `DATASET_ID` | `'yg7h-zjbf'` |
| `normKey(s)` | Upper case, accents stripped (NFKD), every run of non `A-Z0-9` becomes one space, trimmed. Same result as SQL `verify_norm_key()`. |
| `licenseKey(input)` | Upper case, spaces and hyphens removed. Returns the string when it matches `^[A-Z0-9]{8,12}$`, else `''`. |
| `nameTokens(s)` | `normKey(s).split(' ')` without one-letter words. |
| `typedNameMatches(typed, stateName)` | True when `typed` has at least 2 tokens and every one is among the State name's tokens. |
| `pickLicenseRow(rows)` | Reads EVERY row. Returns `{ status, row }`, status `'found'`, `'not_found'` (no rows), `'office'` (only rows with no holder name or a type containing `OFFICE`), `'no_brokerage'` (salesperson or associate broker with a blank `business_name`). Among person rows: latest `license_expiration_date` first, then `business_name` A to Z. |
| `snapshotFromRow(row)` | `{ license_number, holder_name, license_type, business_name, business_key, business_city, expires_on }`; `license_number` through `licenseKey`, `business_key` through `normKey`, `expires_on` as `YYYY-MM-DD` or null. |
| `licenseTypeLabel(stateType)` | `REAL ESTATE SALESPERSON` gives "Licensed Real Estate Salesperson"; `ASSOCIATE BROKER` gives "Licensed Associate Real Estate Broker"; any other type containing `BROKER` gives "Licensed Real Estate Broker"; else "Licensed". |
| `emailParts(address)` | `{ local, domain }` lower-cased, `+tag` removed from `local`, domain in punycode (`new URL('http://' + domain).hostname`), or null when it is not one address. The domain is the part after the LAST `@`. |
| `surnameInMailbox(local, typedName, stateName)` | SUPERSEDED by section 15, item 1 (the typed name is no longer read). As first written: Surname candidates: the last token of the typed name and the first token of the State name, each kept only if it is among the State name's tokens. Letters only are compared. A candidate of 4 letters or more passes when `local` (letters only) contains it. A shorter one passes only when it equals `local` or is a whole segment of `local` split on `.`, `_`, `-` and digits. `jpublic@`, `jane.public@` pass; `jane@`, `leasing@`, `info@` do not. |
| `isReferralFirm(businessName)` | `normKey` contains the word `REFERRAL`. |
| `FRANCHISE_DOMAINS` | A Set with at least `kw.com`, `remax.net`, `remax.com`, `century21.com`, `bhhs.com`, `exprealty.com`, `coldwellbanker.com`. |
| `workEmailVerdict({ address, typedName, snapshot })` | First that applies: `'bad_email'`, `'free_mail'` (in `FREE_MAIL` from `emailDomainCheck.js` or in `FRANCHISE_DOMAINS`), `'individual_broker'` (State type `INDIVIDUAL BROKER`), `'referral'`, `'surname'`, else `'ok'`. Whether the domain is on file is the database's answer, not this function's. |
| `maskEmail(address)` | `j***@compass.com`. |
| `REFUSE_REASONS` | `{ not_on_list: "the license is not on the State's active list", name_mismatch: 'the name on the account does not match the license', other_person: 'this license belongs to another person', no_answer: 'we could not confirm you with your brokerage', owner_unconfirmed: 'we could not confirm that you own or manage the building' }` |
| `proofLine(proof, firmName)` | `work_email`: "Confirmed through an email address at [firmName]." `admin`: "A person at Cuna checked this agent." |
| `recheckCompare(stored, rows)` | `'same'`, `'changed'` (name key, type or business key differs) or `'missing'`. |
| `recheckSourceFault({ prevCount, count, checked, missing })` | True when `count < prevCount * 0.98`, or `checked >= 20 && missing > checked * 0.05`. |

## 3. Database

House pattern (53 to 58): `begin;`, a guard block that STOPs if any new object exists, plain `create table`, every function `security definer set search_path = public` with `revoke all ... from public, anon, authenticated` before its grants, every table `enable row level security`, `revoke all ... from public, anon, authenticated`, `grant all ... to service_role`, a verify block, `commit;`. No table in 60 has ANY grant or policy for `anon` or `authenticated`: the browser reaches them only through the functions marked "browser" below.

### 3.1 Tables in 60 (all new)

`public.verification_settings` (one row)

| Column | Type |
|---|---|
| `id` | `boolean primary key default true check (id)` |
| `verify_on` | `boolean not null default false` (read only by the 61 guard) |
| `dataset_version` | `bigint` |
| `dataset_row_count` | `integer` |
| `recheck_ran_at` | `timestamptz` |

`public.poster_verification` (one row per poster who has started)

| Column | Type and meaning |
|---|---|
| `profile_id` | `uuid primary key references public.profiles(id) on delete cascade` |
| `track` | `text not null default 'agent' check (track in ('agent','owner'))` |
| `level` | `smallint not null default 0 check (level between 0 and 2)` |
| `state` | `text not null default 'open' check (state in ('open','in_review','refused'))` |
| `state_reason` | `text` (a key of `REFUSE_REASONS`, set on refusal) |
| `review_requested_at` | `timestamptz` |
| `dos_license_number` | `text` (normalised key) |
| `dos_holder_name`, `dos_license_type`, `dos_business_name`, `dos_business_key`, `dos_business_city` | `text` |
| `dos_expires_on` | `date` (shown only, never a test) |
| `name_match` | `boolean` |
| `dos_checked_at` | `timestamptz` (the server's claim read) |
| `dos_last_seen_at` | `timestamptz` (moves only when the row is found) |
| `dos_dataset_version` | `bigint` |
| `dos_missing_versions` | `int not null default 0` |
| `person_proof` | `text check (person_proof in ('work_email','admin'))` |
| `person_proved_at` | `timestamptz` |
| `proof_license_key`, `proof_holder_name`, `proof_business_key`, `proof_business_name` | `text` (what the proof was for) |
| `proof_address_hash` | `text` (keyed hash of the work address) |
| `l2_due_by` | `timestamptz` (grace date for an account approved under the old flow) |
| `decided_by` | `uuid`, `decided_at timestamptz` |
| `created_at`, `updated_at` | `timestamptz not null default now()` |

Indexes: `poster_verification_license_once` unique on `(dos_license_number) where dos_license_number is not null and level >= 2 and state <> 'refused'`; `poster_verification_proof_address_once` unique on `(proof_address_hash) where proof_address_hash is not null`.

`public.verification_events` (audit; no foreign keys, so rows outlive accounts): `id bigint generated always as identity primary key`, `profile_id uuid`, `kind text not null`, `result text not null`, `detail jsonb not null default '{}'`, `actor uuid`, `created_at timestamptz not null default now()`. Index on `(profile_id, kind, created_at)`. `detail` holds codes, booleans, hashes and the public State fields; never an address, never a code.

`public.work_email_codes`: `profile_id uuid primary key references public.profiles(id) on delete cascade`, `address_hash text not null`, `domain text not null`, `license_key text not null`, `code_hash text not null`, `expires_at timestamptz not null`, `wrong_tries int not null default 0`, `created_at timestamptz not null default now()`.

`public.dos_firm_domains` (ships EMPTY; a person adds rows in /admin): `domain text not null`, `firm_key text not null` (normalised State `business_name`), `firm_name text not null`, `approved_by uuid`, `approved_at timestamptz not null default now()`, `primary key (domain, firm_key)`. One brand may have several rows (one per State firm name).

### 3.2 Functions in 60 (all new)

"Server" = EXECUTE for `service_role` only. "Browser" = EXECUTE for the roles named. Parameter names are exact: the store calls them by name.

| Function | Who | Contract |
|---|---|---|
| `verify_norm_key(p text) returns text` immutable | server | As `normKey()`. |
| `poster_recompute(p_profile uuid) returns boolean` | server | The one writer of `profiles.verified` for the new flow. No row, or role is not `poster`: changes nothing, returns the current value. Otherwise `want := state <> 'refused' and ( (state = 'open' and level >= 2 and (track = 'owner' or proof_license_key = dos_license_number)) or (l2_due_by is not null and l2_due_by > now()) )`. When `want` differs from `profiles.verified`: sets `verified`, `verified_at` (now or null) and writes an event (`kind 'recompute'`). It is SECURITY DEFINER owned by `postgres`, which is how it passes `guard_profile_privileges()` today and after 61. |
| `verify_event(p_profile uuid, p_kind text, p_result text, p_detail jsonb) returns void` | server | Writes one audit row. |
| `verify_claim_gate(p_profile uuid, p_max_day int) returns jsonb` | server | `{ ok, code, email, name, typed_owner }`. Reads `email` and `email_confirmed_at` from `auth.users` (never `profiles`), `name`, `role`, `license_type` from `profiles`. Codes: `not_poster`, `email_unconfirmed`, `refused` (row state refused), `limit` (`p_max_day` or more `license_check` events for this profile in 24 hours). On ok it writes a `license_check` / `started` event (that is the count). |
| `verify_license_store(p_profile uuid, p_snapshot jsonb, p_name_match boolean, p_version bigint) returns jsonb` | server | Upserts the row from a FOUND license (the shape of `snapshotFromRow`). New row: `l2_due_by = now() + 30 days` when `profiles.verified` is true at that moment. A different license number than the stored one: level and proof are cleared first. `level := case when p_name_match then greatest(1, level) else 0 end`; `state` stays as it is (`in_review` stays). Sets `dos_checked_at`, `dos_last_seen_at` to now. Calls `poster_recompute`. Writes `license_check` / `matched` or `name_differs`. Returns the object V (below). |
| `verify_review_request(p_profile uuid) returns jsonb` | server | `{ code, requested_at }`. Codes: `ok`, `already` (in review), `verified` (level 2 and open), `refused`, `no_license` (agent track with no stored license). When there is no row and `profiles.license_type = 'owner'`, it creates one with `track 'owner'`. Sets `state 'in_review'`, `review_requested_at = now()`. Event `review` / `requested`. |
| `verify_work_email_begin(p_profile uuid, p_address_hash text, p_domain text, p_code_hash text, p_ttl_seconds int, p_wait_seconds int, p_per_account_day int, p_per_address_day int, p_per_domain_day int) returns text` | server | `ok`, or the first that applies: `not_l1` (not track agent, level 1, state open), `license_taken`, `unknown_domain` (no `dos_firm_domains` row with this domain AND this row's `dos_business_key`), `address_used` (hash is another profile's proof), `wait`, `account_limit`, `address_limit`, `domain_limit` (counted from `work_email` / `sent` events in 24 hours, whose `detail` holds `address_hash` and `domain`). On ok: upserts `work_email_codes` (`wrong_tries` 0, `license_key` = the row's number) and writes the event. |
| `verify_work_email_check(p_profile uuid, p_code_hash text, p_max_wrong int) returns text` | server | `no_code`, `expired`, `too_many`, `wrong:<tries left>` (adds one wrong try), or the result of the grant below (`ok`, `license_taken`, `address_used`, `unknown_domain`, `not_l1`). A stored `license_key` that no longer equals the row's number is `no_code`. |
| `verify_work_email_pass(p_profile uuid, p_address_hash text, p_domain text) returns text` | server | For the SIGN-UP address, no code. `email_unconfirmed` unless `auth.users.email_confirmed_at` is set and the part of `auth.users.email` after the last `@`, lower-cased, equals `p_domain`. Then the grant. |
| the grant (a private helper, EXECUTE for nobody; name it `verify_work_email_grant`) | none | Re-checks `not_l1`, `license_taken`, `unknown_domain`, `address_used`. Then: `level 2`, `person_proof 'work_email'`, `person_proved_at now()`, `proof_license_key`, `proof_holder_name`, `proof_business_key`, `proof_business_name` from the snapshot, `proof_address_hash`; deletes the code row; `poster_recompute`; event `work_email` / `pass`. A unique-index clash is caught and returned as `license_taken` or `address_used`. |
| `verify_admin_decide(p_actor uuid, p_profile uuid, p_decision text, p_reason text) returns jsonb` | server | `{ code, email, name, at, reason }` (`email` from `auth.users`). `not_admin` unless `public.is_admin(p_actor)`. `approve`: `no_check` unless the row has a stored license (agent track) or is on the owner track; `license_taken` if another account holds it at level 2. Sets level 2, `person_proof 'admin'`, the `proof_*` fields, `state 'open'`, `decided_by`, `decided_at`. `refuse`: `bad_reason` unless `p_reason` is a key of `REFUSE_REASONS`; creates the row when missing (so an old-flow poster can be refused); sets `state 'refused'`, `state_reason`, `level least(level, 1)`, clears `person_proof`, `proof_*`, `l2_due_by`. Both call `poster_recompute` and write `admin_decision` with `actor`. Codes on success: `approved`, `refused`. |
| `verify_recheck_list(p_limit int) returns jsonb` | server | `{ dataset_version, dataset_row_count, rows: [{ profile_id, license_number, holder_name, license_type, business_key }] }` for rows with a license and `state <> 'refused'`. |
| `verify_recheck_record(p_version bigint, p_row_count int, p_results jsonb) returns jsonb` | server | Only called when the dry run is off. `p_results` is `[{ profile_id, outcome }]`, outcome `same`, `changed`, `missing`. `same` / `changed`: `dos_last_seen_at now()`, `dos_dataset_version`, `dos_missing_versions 0`. `missing`: `dos_missing_versions + 1`, once per version. Updates `verification_settings`. Calls `poster_recompute` for every row whose `l2_due_by` has passed. NEVER changes `level` or `state`. Returns counts. |
| `my_verification() returns jsonb` | browser: `authenticated` | V for `auth.uid()`, or null when there is no row. |
| `poster_badge(p_ids uuid[]) returns table (profile_id uuid, holder_name text, license_type text, license_tail text, brokerage_name text, person_proof text, proved_on date, last_seen_on date)` | browser: `anon`, `authenticated` | At most 200 ids. Rows only where `profiles.role = 'poster' and profiles.verified`, track agent, `level >= 2`, `state = 'open'`, `proof_license_key = dos_license_number`. `holder_name` is `proof_holder_name`; `brokerage_name` is `dos_business_name`; `license_tail` is the last 4 characters. |
| `admin_verify_queue(p_state text) returns jsonb` | browser: `authenticated`, raises 42501 unless `is_admin(auth.uid())` | `p_state` is `in_review` or `refused`. An array, oldest request first: `{ profile_id, name, email, signed_up, track, level, state, state_reason, review_requested_at, license_number, holder_name, license_type, business_name, business_city, expires_on, checked_at, name_match, taken, email_domain, domain_known }`. |
| `admin_firm_domains() returns jsonb` | browser, admin only | `[{ domain, firm_key, firm_name, approved_at }]`. |
| `admin_firm_domain_add(p_domain text, p_business_name text) returns text` | browser, admin only | `ok`, `exists`, `bad_domain` (not `^[a-z0-9-]+(\.[a-z0-9-]+)+$` after lower-casing), `bad_name` (empty key). Stores `firm_key = verify_norm_key(p_business_name)`, `approved_by = auth.uid()`. Writes an event (`firm_domain` / `added`, actor). The free-mail and franchise refusal is in the form (BROWSER, from `verifyRules.js`), and again at use time in `workEmailVerdict`. |
| `admin_firm_domain_remove(p_domain text, p_firm_key text) returns text` | browser, admin only | `ok` or `not_found`. Event. Existing proofs are not touched. |

V, the verification object (returned by `my_verification()`, `verify_license_store()` and inside API answers):

```json
{ "track": "agent", "level": 1, "state": "open", "state_reason": null,
  "license_tail": "4567", "holder_name": "PUBLIC JANE Q",
  "license_type": "REAL ESTATE SALESPERSON", "business_name": "COMPASS",
  "expires_on": "2027-05-01", "name_match": true,
  "person_proof": null, "proved_on": null,
  "review_requested_at": null, "l2_due_by": null,
  "taken": false }
```

`taken` is true when another account holds this license at level 2 and is not refused. It is shown only to the signed-in owner of the row.

### 3.3 Who may call what

| Role | May |
|---|---|
| `anon` | `poster_badge` only |
| `authenticated` | `poster_badge`, `my_verification`; the four `admin_*` functions (each refuses a non-admin) |
| `service_role` | Everything in 3.2 except the private grant helper; ALL on the five tables |
| nobody (owner only) | `verify_work_email_grant` |

### 3.4 Script 61 (non-additive)

One change: `public.guard_profile_privileges()` (09-stage2a.sql) is replaced. The new body is today's body plus, ONLY while `verification_settings.verify_on` is true:

1. `verified` / `verified_at` may change only when `current_user in ('postgres','supabase_admin')`, which is what a SECURITY DEFINER function of 60 runs as. `service_role` and a signed-in admin are refused, so every change goes through `poster_recompute()` and has an audit row.
2. `license_name`, `license_number`, `license_type`, `brokerage_name` may not be changed by a signed-in non-admin (today 19-2c grants them, and a verified poster can rewrite what `agent_public()` shows).

With `verify_on` false the function behaves exactly as today. 61 stops with a STOP message unless the live body matches the one the preflight printed (compare on marker strings).

### 3.5 `60-preflight.sql` (read-only) confirms

- `profiles` has `role`, `is_admin`, `verified`, `verified_at`, `email`, `name`, `license_name`, `license_number`, `license_type`, `brokerage_name`; their types and nullability.
- `auth.users` has `email`, `email_confirmed_at`.
- `public.is_admin(uuid)` exists; its definition.
- `pg_get_functiondef` of `guard_profile_privileges()`, `handle_new_user()`, `require_verified_poster()`, `agent_public(uuid)`; the triggers on `profiles` and `listings`.
- Column privileges of `authenticated` on `profiles` (INSERT and UPDATE lists); table privileges of `anon`, `authenticated`, `service_role` on `profiles`.
- Policies on `profiles`.
- None of the 60 names exists (`to_regclass`, `to_regprocedure`).
- Counts only: posters, verified posters, posters with a license number, license numbers held by two profiles.
- Default privileges for `postgres` in `public` (so a new function is not open to `anon` by default, and the revokes are still written).

### 3.6 What the 60 test must probe

As `anon`, `authenticated` (a poster, a second poster, a renter, an admin) and `service_role`: no direct read or write of the five tables by the first two; `my_verification` returns only one's own row; `poster_badge` returns nothing below level 2; each `admin_*` refuses a non-admin; `verify_*` refuse `authenticated`; a full agent path (gate, store, begin, check with a wrong then a right hash, `profiles.verified` becomes true); the sign-up address path; the same license proved twice is `license_taken`; one address proving two accounts is `address_used`; an old-flow verified poster keeps `verified` after `verify_license_store` and loses it after an admin refusal; an owner review and approval. State the limit: this proves roles, RLS and grants, not what the app does through PostgREST.

## 4. `POST /api/verify`

Order in the handler: `verifyOn()` false: **404** `{ error: 'Not found' }` before anything else is read. Not POST: 405. Unknown action: 400. No store (no service-role key): 503. No valid Bearer token: 401. Then the action. A refusal is HTTP 200 with `ok: false`, a `code` and a `message` (the `api/phone.js` pattern). An exception is 500 with code `down`. The log line is the action and the error text, nothing else.

| Action | Request | Success | Refusal codes |
|---|---|---|---|
| `license_claim` | `{ "action": "license_claim", "license_number": "10401234567" }` | `{ "ok": true, "result": "matched", "auto": null, "verification": V }`. `result` is `matched` or `name_differs`. `auto` is `"work_email"` when the sign-up address proved the person and V is already level 2. | `bad_number`, `email_unconfirmed`, `not_poster`, `refused`, `limit`, `not_found`, `office`, `no_brokerage`, `state_down` |
| `work_email_send` | `{ "action": "work_email_send", "email": "jpublic@compass.com" }` | `{ "ok": true, "sent_to": "j***@compass.com", "expires_in_seconds": 600, "wait_seconds": 60 }` | `off` (work-email flag off), `bad_email`, `free_mail`, `individual_broker`, `referral`, `surname`, `not_l1`, `unknown_domain`, `address_used`, `license_taken`, `wait`, `account_limit`, `address_limit`, `domain_limit`, `send_failed` |
| `work_email_check` | `{ "action": "work_email_check", "code": "123456" }` | `{ "ok": true, "verification": V }` (level 2) | `off`, `wrong` (with `tries_left`), `expired`, `too_many`, `no_code`, `address_used`, `license_taken`, `unknown_domain`, `not_l1` |
| `review_request` | `{ "action": "review_request" }` | `{ "ok": true, "state": "in_review" }` | `already`, `verified`, `refused`, `no_license` |
| `admin_decide` | `{ "action": "admin_decide", "profile_id": "<uuid>", "decision": "approve" }` or `"refuse"` with `"reason": "<key of REFUSE_REASONS>"` | `{ "ok": true, "result": "approved", "emailed": true }` | `not_admin` (HTTP 403), `bad_request`, `no_check`, `license_taken`, `bad_reason` |

How each action works:

- `license_claim`: `licenseKey()` first (bad: `bad_number`, nothing is fetched). `verify_claim_gate`. Fetch the State (below). `pickLicenseRow`. Not found, office, no brokerage: `verify_event` and the refusal; nothing is stored. Found: `verify_license_store` with `typedNameMatches(gate.name, row.license_holder_name)`. Then, only when `workEmailOn()` and the result is level 1 and open: `workEmailVerdict` on `gate.email`; when `ok`, `verify_work_email_pass`; when that answers `ok`, send the "verified" email and answer `auto: 'work_email'` with a fresh V. Any other answer leaves the account at level 1 and is not an error.
- The State fetch: `https://data.ny.gov/resource/yg7h-zjbf.json?$where=upper(license_number)='<KEY>'&$limit=20`, header `X-App-Token` when `SOCRATA_APP_TOKEN` is set, 8 second timeout. The key has already passed `licenseKey()`, so it is letters and digits only. A network error, a timeout or a non-200 is `state_down`: nothing is stored, nothing is verified. Only the number a signed-in person typed is ever looked up.
- `work_email_send`: `workEmailOn()` else `off`. V must be level 1 (`not_l1`). `workEmailVerdict` with the typed address, `profiles.name` (from the gate's data, read again) and the stored snapshot. Then a 6 digit code from `crypto.randomInt`, `verify_work_email_begin` with `verifyHash('address', local + '@' + domain)` and `verifyHash('code', profileId + ':' + code)`. On `ok` the email goes out; a provider refusal is `send_failed` (the count stays; that is the safe side).
- `work_email_check`: digits only, 6 long, else counted as wrong by the database. `verify_work_email_check`. On `ok`: the "verified" email.
- `review_request`: `verify_review_request`. On `ok`: the "someone is waiting" email to the admin.
- `admin_decide`: the caller's id comes from the token; the database checks `is_admin`. On `approved` or `refused`: the matching email to the agent, built from what the function returned.

Settings (server only, defaults): `VERIFY_CLAIMS_PER_DAY` 10, `WORK_EMAIL_CODES_PER_ACCOUNT_DAY` 5, `WORK_EMAIL_CODES_PER_ADDRESS_DAY` 3, `WORK_EMAIL_CODES_PER_DOMAIN_DAY` 20, `WORK_EMAIL_MAX_WRONG` 5, `WORK_EMAIL_CODE_TTL_SECONDS` 600, `WORK_EMAIL_RESEND_WAIT_SECONDS` 60, `VERIFY_ADMIN_EMAIL` (default `hello@hellocuna.com`), `SOCRATA_APP_TOKEN` (optional), `VERIFY_HASH_SECRET` (optional).

`verifyHash(kind, value, env)` = first 40 hex characters of HMAC-SHA256 over `'verify:' + kind + ':' + value`. The key is `VERIFY_HASH_SECRET` when it is 24 characters or longer, otherwise HMAC-SHA256 of `SUPABASE_SERVICE_ROLE_KEY` over `'cuna-verify-hash-v1'` (the `_links.js` pattern). No key: the route answers 503.

## 5. Flag reads (the only places)

| Flag | Read in | As |
|---|---|---|
| `POSTER_VERIFY_ENABLED` | `api/_verify.js` | `verifyOn(env)`: `=== 'true'` |
| `POSTER_WORK_EMAIL_ENABLED` | `api/_verify.js` | `workEmailOn(env)`: `verifyOn(env)` and `=== 'true'` |
| `LICENSE_RECHECK_ENABLED` | `api/_verify-recheck.js` | `recheckOn(env)`: `=== 'true'` |
| `LICENSE_RECHECK_DRY_RUN` | `api/_verify-recheck.js` | `recheckDryRun(env)`: true unless the value is exactly `'false'` |
| `VITE_POSTER_VERIFY_ENABLED` | `src/lib/verify.js` | `export const VERIFY_ON = import.meta.env.VITE_POSTER_VERIFY_ENABLED === 'true'` |
| `VITE_POSTER_WORK_EMAIL_ENABLED` | `src/lib/verify.js` | `export const WORK_EMAIL_ON = VERIFY_ON && import.meta.env.VITE_POSTER_WORK_EMAIL_ENABLED === 'true'` |

No other file reads these names. Every other file imports `VERIFY_ON` / `WORK_EMAIL_ON` or calls `verifyOn()` / `workEmailOn()`. The database switch `verification_settings.verify_on` is read only by the 61 guard.

Rows for the CLAUDE.md Flags table: "Agent verification | POSTER_VERIFY_ENABLED | VITE_POSTER_VERIFY_ENABLED", "Work-email proof | POSTER_WORK_EMAIL_ENABLED | VITE_POSTER_WORK_EMAIL_ENABLED", "Daily license re-check | LICENSE_RECHECK_ENABLED (LICENSE_RECHECK_DRY_RUN, on unless set to false) | none".

## 6. The poster's states and what each screen shows

### 6.1 The states (`verifyStage(profile, v)` in `verifyCopy.js`)

| Stage | When | Can publish |
|---|---|---|
| `need_license` (L0) | No row, or agent track with no stored license | Only if approved under the old flow |
| `name_differs` (L0) | License stored, `name_match` false, level 0, state open | No |
| `choose_proof` (L1) | Level 1, state open | Old-flow accounts only, until `l2_due_by` |
| `in_review` | State `in_review` | Same as above |
| `refused` | State `refused` | No |
| `verified` (L2) | Level 2, state open, `profile.verified` | Yes |
| `owner` | `profile.license_type === 'owner'` and no row | Only if approved under the old flow |

Moves: sign-up to `need_license`; `license_claim` to `choose_proof` (or `name_differs`, or straight to `verified` by the sign-up address); `work_email_check` to `verified`; `review_request` to `in_review`; an admin to `verified` or `refused`; a refused account goes back only by an admin's Approve. Claiming a different license number drops a verified account to `choose_proof` (the proof was for the other license).

### 6.2 `/register/pro` (flag on) and "Check your email"

Heading "List on Cuna. It is free." Line: "Cuna checks every agent with New York State before a listing goes live. Most agents are done the same day."

Fields, in this order: Full name. Email, hint "Use your brokerage email if you have one. It is the fastest way to be confirmed." Password. "I am a" (`Segmented`): "Licensed agent or broker" / "Owner or property manager". For an agent: License number, hint "The number on your New York license. Also called your Unique ID." No brokerage, license type or licensed-name field.

When the number passes `licenseKey()`, `previewLicense()` reads the State's public record from the browser (as `licenseCheck.js` does today) and `IsThisYouCard` shows: **Is this you?**, the holder name, `licenseTypeLabel()`, the business name and city, [Yes, this is me] [No, that is not me]. "No" clears the field. Under the field instead of the card:

- not found: "We could not find an active New York license with this number. Check the number on your license. A license issued or renewed in the last few days may not be listed yet. You can finish signing up and we will check again when you sign in."
- office: "This number belongs to an office, not a person. Enter your own license number."
- State not answering: "We cannot reach the State's records right now. Finish signing up. We will check again when you sign in."
- name differs (inside the card): "The State lists this license under a different name. If your name changed, continue and a person at Cuna will look."

The preview proves nothing and nothing on this signed-out screen says whether a license is already on Cuna. Create account is allowed in every case above except an unanswered card.

Sign-up call: `signUp({ name, email, password, role: 'poster', license_number: <typed key or null>, license_type: owner ? 'owner' : null, next: '/get-verified' })`. `AuthContext` and `handle_new_user()` are unchanged; the number lands in `profiles.license_number` as typed data and proves nothing.

For an owner the license field is replaced by one line: "Owners and property managers are checked by a person at Cuna for now, usually within 1 business day."

`CheckEmail` gets `note="After you confirm, you can finish getting verified right away."`

### 6.3 `/get-verified` and the banners

One screen, one thing to do. A checklist of three lines, then the single next step.

| Stage | Checklist | Below it |
|---|---|---|
| `need_license` | Email confirmed: done. License matched with New York State: to do. Confirm it is you: to do. | On first load, when `profile.license_number` is set and there is no row, `license_claim` runs once by itself ("Checking your license with New York State."). Otherwise the license field and [Check my license]. Refusals show the server's `message` under the field. |
| `name_differs` | License: "needs a look" | The State's name and the account's name, then "The State lists this license under a different name. A person at Cuna can look." [Have a person at Cuna check] and [Use a different license number]. |
| `choose_proof` | License: done, with the holder name, type label and business name. Confirm it is you: to do. | "License numbers are public, so we need one more step to tie this license to you." Then **Use my work email** ("We send a code to your brokerage address. About 1 minute.", only when `WORK_EMAIL_ON`) and **Have a person at Cuna check** ("Usually within 1 business day. Nothing to upload unless we ask."). When `v.taken`: only "Another Cuna account is using this license. If it is yours, tell us and a person at Cuna will sort it out. Nothing changes on either account until then." [This is my license] (calls `review_request`). |
| work email step | | "Enter your email at [business name]." then "We sent a 6 digit code to j***@compass.com. It works for 10 minutes." `unknown_domain`: "We do not have this address on file for [Firm] yet. A person at Cuna can check you instead." [Have a person at Cuna check]. `surname`: "This address shows you are at [Firm]. We need one more step to show which agent you are." [Have a person at Cuna check]. `wrong`: "That code did not match. You have N tries left." `too_many`: "Too many tries. Ask for a new code, or pick another way." |
| `in_review` | Confirm it is you: "A person at Cuna is looking" | "A person at Cuna is looking at your account. We usually answer within 1 business day. We will email you." |
| `refused` | | "We could not verify this account. Reason: [REFUSE_REASONS text]. If this is wrong, write to hello@hellocuna.com and a person will look again." |
| `verified` | all done | **You are verified.** "Renters will see 'Licensed agent' on your page and your listings." [Post a listing] |
| `owner` | Email confirmed: done. A person at Cuna checks your account: to do. | [Ask Cuna to check my account] (calls `review_request`), then the `in_review` text. |

An old-flow account (`profile.verified` and stage below `verified`) sees one extra line on top: "You can keep publishing. Please finish this by [l2_due_by date]." (without the date when there is no row yet).

`VerifyBanner` (flag on, poster, stage not `verified`): one sentence for the stage and one button "Get verified" to `/get-verified`.
- `PosterDashboard.jsx`: replaces today's unverified notice.
- `PostListing.jsx`: the closed-form empty state keeps its place; its title becomes "Get verified to publish", its text "It takes a few minutes for most agents.", its first button goes to `/get-verified`, and the three-step list is not rendered.
- `Profile.jsx`: the "License and verification" card shows V (holder name, type label, business name, license ending) read-only with the banner, and no editable license fields. Before a license is stored it shows only the banner.

### 6.4 `/admin`

Flag on: the "Pending" tab is replaced by "Review" (`AdminVerify`), and the direct `profiles` update in `approve()` is never reached. `AdminVerify`:

- `Segmented`: Waiting / Refused (`admin_verify_queue`).
- A card per person: account name and email, the State name, type label, business name and city, license number, expiry, a "Name matches" or "Name differs" badge, "Email at a firm on file" or not, "Another account holds this license" when `taken`, and for owners "Owner (no license)". Then [Approve] and [Refuse]. Refuse opens a `ConfirmDialog` with the reasons as a select. Both call `callVerify('admin_decide', ...)`. The old `VerificationChecks` panel is still shown under the card as information.
- "Brokerage email domains": the list (`admin_firm_domains`), and a form with two fields, "Email domain" (`compass.com`) and "Brokerage name, exactly as New York State writes it" (`COMPASS`), [Add], with [Remove] on each row. The form refuses a free-mail or franchise domain itself ("Agents at this kind of address are checked by a person."). Under the name field it shows how many active licenses the State lists under that exact name (one count query to data.ny.gov, a number only) and warns at 0. Empty state: "No brokerage domains yet. Until you add one, every agent is checked by a person."

The "Verified" tab (flag on): the list is unchanged; "Revoke verification" calls `admin_decide` with `refuse` and a reason in place of the direct update.

### 6.5 The people badge

Flag on: `AgentCard.jsx` and `AgentPage.jsx` render `<LicensedAgentPill posterId={...} />` where "Verified by Cuna" is today. It asks `poster_badge([id])` once and renders nothing when no row comes back (an owner, or an account approved under the old flow that has not confirmed yet: both still have their page and listings). With a row, the pill says **Licensed agent** and the sheet says:

- "New York State's active list shows a real estate license in this name. Cuna last saw it there on [last_seen_on]."
- `proofLine(person_proof, brokerage_name)`
- "[holder_name], [licenseTypeLabel], [brokerage_name], license ending [license_tail]"
- "This is not a guarantee. See a home in person before you pay anything, and never send money to someone you have not met."

With a row, the brokerage and license lines of the card and the page come from the badge row (State data), not from what the agent typed. The listing chip ("Verified") is not touched.

## 7. Emails

All through Resend from `Cuna <hello@hellocuna.com>`, every value through `esc()`, `recipientFor()` from `_links.js` (outside Production only `INQUIRY_TEST_RECIPIENT`; no test inbox means nothing is sent and the action still succeeds, except `work_email_send`, which answers `send_failed`). The footer is `COMPANY_FOOTER`.

| # | To | Subject | Trigger | Idempotency-Key |
|---|---|---|---|---|
| 1 | The work address the agent typed | "Your Cuna confirmation code" | `work_email_send` answers `ok` | `verify-code-<profile>-<first 16 of the code hash>` |
| 2 | The agent (address from `auth.users`) | "You are verified on Cuna" | Level 2 by the sign-up address, by a code, or by an admin's Approve | `verify-ok-<profile>-<proved or decided time, seconds>` |
| 3 | The agent | "About your Cuna verification" | An admin's Refuse | `verify-no-<profile>-<decided time, seconds>` |
| 4 | `VERIFY_ADMIN_EMAIL` | "Cuna: someone is waiting for review" | `review_request` answers `ok` | `verify-review-<profile>-<requested time, seconds>` |

Body 1: "Your Cuna code is 123456. It works for 10 minutes. Someone asked Cuna to confirm New York real estate license ending 4567 with this address. If that was not you, ignore this email. Nothing happens without the code." Body 2: "You are verified on Cuna. You can publish now." and a link to `/post-listing`. Body 3: "We could not verify this account. Reason: [reason]. If this is wrong, reply to this email and a person will look again." Body 4: the account name, the State name, type and business name, whether the name matched, a link to `/admin`. No agent email address is in body 4.

## 8. The daily re-check

`api/alerts-digest.js` calls `runFromCron()` of `api/_verify-recheck.js` right after the freshness block and before the `ALERT_EMAILS_ENABLED` return, and adds the result to the answer as `license_recheck`. `recheckOn()` false: it returns null and touches nothing.

On: read `rowsUpdatedAt` from `https://data.ny.gov/api/views/yg7h-zjbf.json` and the row count (`$select=count(*)`). `verify_recheck_list(2000)`. Same version as stored: stop. Fetch the licenses in batches of 200 (`$where=upper(license_number) in (...)`, `$limit=5000`), `recheckCompare` each, `recheckSourceFault` on the totals. The result is `{ dry_run, version, checked, same, changed, missing, source_fault }`, logged as counts. Dry run (the default): nothing is written. Dry run off and no source fault: `verify_recheck_record`. Nobody is emailed, paused or un-verified by a missing license in this build. Any error is caught and reported as `{ error: 'failed' }`.

## 9. What "flags off" looks like, file by file

| File | With the flags off |
|---|---|
| `api/verify.js` | 404 for every request, before the body, the token or the database is read. |
| `api/alerts-digest.js` | The re-check returns null; the answer and the logs are today's. |
| `vercel.json` | Two more `maxDuration` entries; no behaviour change. |
| `src/pages/RegisterPro.jsx` | Today's form and today's `signUp` call. |
| `src/components/CheckEmail.jsx` | No `note`, so today's screen. |
| `src/main.jsx` | No `/get-verified` route (falls to the `*` redirect, as today). |
| `src/pages/Admin.jsx` | Today's Pending and Verified tabs, today's direct update. `AdminVerify` is not rendered and asks for nothing. |
| `PosterDashboard.jsx`, `PostListing.jsx`, `Profile.jsx` | Today's notices and today's editable license card. |
| `AgentCard.jsx`, `AgentPage.jsx` | `VerifiedPill kind="agent" label="Verified by Cuna"`, today's lines. `poster_badge` is never called. |
| `src/lib/capabilities.js` | Today's text. |
| `src/lib/verify.js` | Every exported caller returns early when `VERIFY_ON` is false, so a stray call cannot reach the route or an RPC. |
| CSS | New rules only; no existing rule is changed. |

`tests/verify-ui.test.mjs` proves by grep that each changed page reads `VERIFY_ON` before its new branch, that "Verified by Cuna" is still in `AgentCard.jsx` and `AgentPage.jsx`, and that no file outside `src/lib/verify.js` names a script-60 function or `/api/verify`. `tests/verify-api.test.mjs` proves the 404 comes before the store is made.

## 10. Order of switching on, and 60 only versus 60 and 61

1. Merge with flags off. Nothing changes.
2. Joseph runs `60-preflight.sql`, the 60 test, then 60, then the 60 verify. Still nothing changes: nothing calls the new objects.
3. An admin adds brokerage domains in /admin (that needs the browser flag, so in practice: flags on in a Preview first, or step 4 first).
4. Flags on (`POSTER_VERIFY_ENABLED` with `VITE_POSTER_VERIFY_ENABLED`, then the work-email pair), redeploy.
5. Later: the 61 test, 61, then `61-verify-switch.sql`.

With 60 only, everything in this contract works. What is weaker until 61 and its switch:

- A signed-in admin can still change `profiles.verified` straight through the API, with no audit row (the app no longer does, with the flag on).
- The service role can still write `profiles.verified` directly (no code does).
- A verified poster can still edit `license_name`, `license_number`, `license_type` and `brokerage_name` on their own profile through the API. The "Licensed agent" pill and the lines under it do not use those fields (they come from `poster_badge()`), but `agent_public()` still returns them to anything that reads it.

With 61 applied and the switch still false, nothing differs from 60 only. With the switch true and the flags turned off again, the old Approve and Revoke buttons in /admin are refused by the database; turn the switch off with the flags.

Flags on before 60 is applied: every new screen shows its "could not load, try again" state and the route answers 500 `down`. Nothing is verified. Do not do it.

## 11. Firm domains tonight

The design asks for a hand-built list of about 50 firms. Nobody at Cuna has checked a firm's website tonight, so `dos_firm_domains` ships EMPTY and no domain is seeded by script. Until an admin adds a row in /admin (6.4), the work-email proof answers `unknown_domain` for everyone and every agent goes to "Have a person at Cuna check". The automatic path starts working one firm at a time, as rows are added. One row is one (domain, State firm name) pair; a brand with several State names needs one row each.

## 12. Simplifications against the design

1. Proofs: work email and a person only. No ID check, no manager, no owner track beyond "a person checks".
2. Firms: one table of (domain, firm name) pairs. No `dos_firms`, no members, no L3, no claim flow.
3. No phone test in `poster_recompute()`. The existing `POSTER_PHONE_REQUIRED` browser check stays as it is.
4. No blocklist, strikes, suspension or ban. States are `open`, `in_review`, `refused`.
5. No `paused` listing status. Losing `verified` blocks new listings (today's trigger) and takes the pill away; live listings stay up, exactly as today's Revoke does. No change to `require_verified_poster()`, to the listings grants (B2), to the team policy (B11) or to `agent_public()` (B13: replaced by reading `poster_badge()` in the browser).
6. License fields are locked by the 61 guard and its switch, not by a column revoke (B1), so the old Profile form keeps working when the flags are off.
7. No "This was not me" link in the code email. The email says to ignore it.
8. The dispute ("This is my license") is the ordinary review request; the admin card says another account holds the license. Nothing moves by itself.
9. An agent with rows at two offices is stored under one (latest expiry first). A second firm's domain will answer `unknown_domain` and go to a person.
10. The pill does not come down after 7 days without a re-check, because the re-check ships in dry-run. The sheet shows the real "last saw it" date.
11. The re-check never pauses, emails or un-verifies. Expiry reminders, the 3-version rule and the source-fault alert email are not built; the fault is only reported in the cron's answer.
12. The 30 day grace for old-flow accounts starts when the account first claims its license, not on the day the flag goes on. It is enforced when `poster_recompute()` next runs for that account (any verification event, or the re-check once it is live), not by a timer.
13. Drafts stay closed until verified (design: text drafts at L0, photos at L1). No drafts bucket.
14. Admin emails: one per review request. No daily summary, no 2 business day escalation.
15. Wording changes outside the people pill (Terms 4A, Help, landing, the listing chip sheet) are left for the step that turns the flag on for good, because with the flag off they must read as today.
16. No `status` action: the browser reads `my_verification()`.
17. Owners with the flag on are reviewed by a person through the same queue and get no pill.

## 13. The SQL as written (added by the SQL builder)

The scripts are in the private `cuna-security/` folder (not in git), under the names in section 1, plus two build parts (`60-verify-agents-change.sqlpart`, `61-verify-harden-change.sqlpart`) that the apply script and its test are both cut from, so the tested change is the applied change. Nothing has been run. Where the SQL differs from sections 3.1 to 3.4:

1. Three helper functions that section 3.2 does not list:
   - `verify_object(p_profile uuid) returns jsonb` (60, `service_role` only): builds V. `my_verification()` and `verify_license_store()` return it.
   - `verify_work_email_gate(p_profile uuid, p_address_hash text, p_domain text) returns text` (60, EXECUTE for nobody): the four tests `not_l1`, `license_taken`, `unknown_domain`, `address_used`, shared by "send a code" and the grant.
   - `verify_guard_on() returns boolean` (61, `authenticated` and `service_role`, not `anon`): the 61 guard runs as the person making the change, who may not read `verification_settings`, so it asks through this. It answers the one switch value.
   60 therefore creates 21 functions; 61 creates 1 and replaces 1.
2. `dos_business_key` is always made in the database with `verify_norm_key(business_name)`. The `business_key` in the snapshot is ignored, so the key a domain is matched on is made by one function on both sides.
3. `verify_license_store`: when the level ends below 2 the `proof_*` fields and `person_proof` are cleared (the work address is free again). A repeat check of the SAME license with `p_name_match` false keeps level 2 when the proof is an admin's (the admin already settled the name).
4. `verify_review_request`: a new owner row gets the same 30 days (`l2_due_by`) as a new agent row when `profiles.verified` is true at that moment. A non-poster gets `no_license`. On `ok` the answer also carries `track`, `name`, `holder_name`, `license_type`, `business_name`, `name_match` (no address).
5. `verify_claim_gate` counts only `license_check` / `started` events toward the daily limit (a `not_found` written by `verify_event` does not count twice).
6. `admin_firm_domain_add` also answers `bad_domain` for a short list of free-mail and franchise domains (a second lock behind the form).
7. `verify_recheck_record` answers `{ same, changed, missing, grace_passed, grace_unverified }` and writes one `recheck` / `recorded` event per run, plus one per changed or missing license.
8. `poster_badge` reads at most the first 200 ids and ignores the rest.
9. The 61 guard, while the switch is on, also refuses the service role and the auth service an INSERT of a profile that is already verified, and treats an empty license field and no value as the same (a form that sends the fields back untouched still saves).
10. `60-verify-agents-rollback.sql` stops while 61 is applied (roll 61 back first). `61-verify-harden-rollback.sql` also sets the switch to off.

## 14. What the integrator changed (2026-12-17)

Joined after the three builders committed. Where this section and an earlier one differ, this one is what the code and the SQL do.

1. **A refused account with no license check can start again.** As written, an account approved under the old flow and then refused in /admin (the Verified tab's "Revoke verification" with the flag on) had a refused row with no license: `license_claim` answered `refused` and Approve answered `no_check`, so only SQL could bring it back. Now `verify_admin_decide(..., 'approve', ...)` on a row that is `refused`, on the agent track and has no stored license sets `state 'open'`, clears `state_reason`, writes `admin_decision` / `reopened` and answers `{ code: 'reopened', email, name, at, reason: null }`. Nobody is verified by it (level stays 0, `l2_due_by` stays empty). `admin_decide` answers `{ ok: true, result: 'reopened', emailed: false }` and sends no email; the admin sees "[name] can start again. They are not verified until they check a license." The 60 test has two more probes (212, 213), so its report reads "213 lines, 0 FAIL".
2. **`src/lib/capabilities.js`** has two "Checked once" cards, `checked` (needs `personApproves`, today's text) and `checked-state` (needs `licenseCheck`, "Cuna checks your license with New York State before a listing can go live."). `WhatCunaDoes.jsx` sets `personApproves: VERIFY_ON !== true` and `licenseCheck: VERIFY_ON === true`, so exactly one shows and with the flag off the page is today's.
3. Still to do before the flags go on for good (section 12, item 15 stands): the landing page line "a person approves the account" (`src/lib/landingContent.js`), Terms 4A, Help and the listing chip sheet.

## 15. What the review changed (2026-12-17)

Where this section and an earlier one differ, this one is what the code and the SQL do.

1. **The surname rule (section 2, `surnameInMailbox`) no longer reads the typed name.** The surname is taken from the State's name only: its first word, or a short run that opens with `DE`, `DEL`, `DELA`, `DELLA`, `DI`, `DOS`, `VON`, `ST` or `MC` (continued by `LA`, `LOS`, `LAS`, `DER`, `DEN`), always leaving one word as the given name. A surname of 4 letters or more must be a whole part of the mailbox (split on `.`, `_`, `-`, digits) or the whole mailbox, alone or with one of the person's own given names or up to two of their own initials on one side. A shorter one must be a whole part. A word in `ROLE_MAILBOXES` counts only next to a part that is the person's given name or initials. `jpublic@`, `jane.public@`, `janepublic@` pass; `jane@`, `janet.doe@` typed as "Public Jane", `listings@` for TING, `gretchen@` for CHEN, `parker@` for PARK, `sales@` for SALES do not. The third argument order is unchanged; the second is ignored.
2. **`license_claim` may answer two more keys**, `auto_code` (`surname`, `unknown_domain`, `individual_broker` or `referral`) and `auto_message`, when the sign-up address did not confirm the person. /get-verified then shows that sentence and puts "Have a person at Cuna check" first; for the last two codes the work-email choice is not offered.
3. **`verify_claim_gate` answers `already` while the row is `in_review`** (60, additive script; probe 214). `license_claim` passes it on with the `already` message and the screen reloads.
4. **Messages.** `surname`: "We could not match this address to your name. A person at Cuna can check you instead." `not_found` ends "Try again in a few days, or write to hello@hellocuna.com." The refused email and screen say "We could not verify your Cuna account because [reason]." The work-email line is "Enter your email at your brokerage. New York State lists it as [Firm]." The name-differs texts say how to fix a short name, the sign-up name field has the hint "As it appears on your license." and the button on the name-differs screen is "Check again".
5. **The re-check has a 20 second deadline** (`RECHECK_DEADLINE_MS`); `runFromCron` answers `{ error: 'timeout' }` and records nothing after it.
6. **The code screen** is kept by /get-verified across "Pick another way", has "Use a different address", and the code field takes focus. The checklist's first line says "Confirm your email address" after the gate answered `email_unconfirmed`.
7. The flag-on "Checked once" card reads "Cuna checks an agent's license with New York State, and a person checks owners, before a listing can go live."
