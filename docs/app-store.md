# Cuna on the App Store

Everything needed to put Cuna on the App Store, in the order to do it. The
app itself is in [`ios/`](../ios/README.md). **It is built but not submitted,
and nothing here has been sent to Apple.**

Apple's rules were read on 13 December 2026. Each rule below links to Apple's
own page. Apple changes these pages; if something on screen differs from this
document, trust the screen.

Contents:

1. Where things stand
2. Joseph's steps (the ordered checklist)
3. The biggest risk: guideline 4.2
4. Close these gaps before submitting
5. What Apple requires, and how Cuna meets each rule
6. Privacy "nutrition labels", answer by answer
7. Age rating answers
8. Export compliance
9. Screenshots
10. App Store listing text (draft)
11. Review notes (draft) and the demo accounts
12. After approval
13. Follow-up: push notifications
14. Sources

---

## 1. Where things stand

| Item | State |
|---|---|
| iPhone and iPad app project (`ios/Cuna.xcodeproj`) | Written. **Not compiled**: the Mac it was written on has no Xcode. Swift type-check and link-rule tests pass |
| App icon, launch screen, offline screen, share sheet, pull to refresh | Written, same caveat |
| Universal links file on the website | Written with a `TEAMID` placeholder. Does nothing until the real Team ID is put in and the site is deployed |
| Apple Developer Program membership | Not started (Joseph) |
| App Store Connect record, screenshots, listing text | Not started. Drafts are below |
| In-app account deletion (Profile, Delete my account) | Being built on another branch. **Must be live before submitting** |
| A notice and permission before Ask Cuna sends text to the AI provider | **Not built.** See section 4 |
| Push notifications | Not built. Described in section 13 as the follow-up |

---

## 2. Joseph's steps

Do these in order. Steps marked (you only) need your Apple Account, a payment
or a code from your phone. Everything else can be prepared for you.

### A. Decide how to enroll (you only, 5 minutes)

Apple offers two kinds of membership. Both cost **99 US dollars a year**.

| | Individual | Organization |
|---|---|---|
| Name shown on the App Store as the seller | Your own legal name | Cuna LLC |
| What Apple checks | Your identity | That Cuna LLC is a legal entity, has a D-U-N-S number, a real website on its own domain, and that you may sign for it. You need an email address at that domain |
| How long | Usually a day or two | Days to a few weeks, mostly waiting for the D-U-N-S number |

Recommendation: **Organization**, so renters see "Cuna LLC" and not a
person's name, and so the account belongs to the company. You cannot use a
trade name; it must be the LLC's exact legal name.

### B. Get a D-U-N-S number for Cuna LLC (you only; skip for Individual)

A D-U-N-S number is a free nine-digit company number from Dun & Bradstreet.
Apple uses it to confirm the company exists.

1. Go to https://developer.apple.com/enroll/duns-lookup/ and sign in with
   your Apple Account.
2. Type Cuna LLC's legal name and the address exactly as on the LLC's
   formation papers (433 Broadway, New York, NY 10013 if that is the
   registered address).
3. If a number is found, Apple emails it to you. If not, the page offers to
   request one for free. Submit it.
4. Wait for the email from Dun & Bradstreet (up to 5 business days, sometimes
   longer). After you have the number, wait 2 more business days before using
   it with Apple.

### C. Join the Apple Developer Program (you only)

1. Your Apple Account must have two-factor authentication on (on your iPhone:
   Settings, your name, Sign-In & Security).
2. Go to https://developer.apple.com/programs/enroll/ and click **Start Your
   Enrollment**. (You can also do this in the Apple Developer app on your
   iPhone, which is often quicker for identity checks.)
3. Choose **Company / Organization** (or **Individual**).
4. Organization only: enter the legal name, the D-U-N-S number, the website
   https://hellocuna.com, and your work email at hellocuna.com. Confirm that
   you have authority to sign for the company. Apple may phone you to verify.
5. When Apple emails that you are approved, sign in again, accept the
   agreement, and pay the 99 dollars with a card in your own name.
6. You are a member when https://developer.apple.com/account shows
   "Apple Developer Program" under Membership details.

### D. Send the Team ID

1. Go to https://developer.apple.com/account and scroll to **Membership
   details**.
2. Copy the **Team ID** (ten letters and digits, for example `A1B2C3D4E5`).
3. It goes into `public/.well-known/apple-app-site-association`, replacing
   `TEAMID` in both places. That change is deployed like any other website
   change (branch, preview, merge). The Team ID is not a secret.

### E. Install Xcode and run the app

1. On the Mac open the App Store, search "Xcode", install it (it is large;
   allow an hour). Apple requires Xcode 26 or later for uploads.
2. Open Xcode once and let it install the iOS parts it asks for.
3. Follow [`ios/README.md`](../ios/README.md): open the project, run it in
   the Simulator, set your team, run it on your iPhone.
4. Because the project has never been compiled, the first build may stop
   with errors. Copy the red error text and hand it over to be fixed; do not
   try to work around it.

### F. Register the app with Apple

App ID (Xcode normally creates this for you when you pick your team; do it by
hand only if Xcode complains):

1. https://developer.apple.com/account/resources/identifiers/list
2. Click the blue **+**, choose **App IDs**, Continue, **App**, Continue.
3. Description: `Cuna`. Bundle ID: **Explicit**, `com.hellocuna.app`.
4. In the list of capabilities tick **Associated Domains**. Continue, Register.

App record:

1. Go to https://appstoreconnect.apple.com and sign in.
2. First visit only: **Business** (or "Agreements, Tax, and Banking"). Accept
   the free apps agreement. Cuna is free, so no bank or tax forms are needed.
3. Click **Apps**, the blue **+**, **New App**.
4. Platforms: **iOS**. Name: `Cuna: NYC Homes` (see section 10; a name must
   be unique on the App Store, so have a second choice ready). Primary
   language: English (U.S.). Bundle ID: pick `com.hellocuna.app`. SKU:
   `cuna-ios-1`. User Access: Full Access. Click **Create**.

### G. Close the gaps in section 4

These are product changes, not Apple forms. They are done by whoever is
building, then checked by you on the live site.

### H. Create the demo accounts (you only, section 11)

### I. Fill in App Store Connect

In the app record, on the left:

1. **App Information**: subtitle, category Lifestyle, content rights (answer
   "Yes, it contains third-party content, and we have the rights": listings
   are posted by their agents and owners under Cuna's Terms, and web results
   are shown only as links), age rating (section 7).
2. **Pricing and Availability**: Free. Countries: **United States only** to
   start. (Selling in the EU needs extra "trader" details; skip it for now.)
3. **App Privacy**: privacy policy URL `https://hellocuna.com/privacy`, then
   the questionnaire (section 6).
4. The version page (**1.0 Prepare for Submission**): screenshots (section
   9), promotional text, description, keywords, support URL, marketing URL
   (section 10), copyright `2026 Cuna LLC`.
5. **App Review Information** on the same page: your name, phone and email,
   tick **Sign-in required**, enter the demo renter's email and password,
   paste the review notes (section 11).

### J. Upload a build and test it with TestFlight

1. In Xcode, at the top where the device is shown, pick **Any iOS Device
   (arm64)**.
2. Menu **Product**, **Archive**. Wait. The Organizer window opens.
3. Click **Distribute App**, **App Store Connect**, **Upload**, and accept
   the defaults.
4. After 10 to 30 minutes the build appears in App Store Connect under
   **TestFlight**. Add yourself as an internal tester, install the TestFlight
   app on your iPhone, and install Cuna from it.
5. Use it for real for at least 8 days. Run the checks at the end of
   `ios/README.md`. The 8-day sign-in check matters.

### K. Submit

1. On the version page, under **Build**, click **Add Build** and pick the
   one you tested.
2. Click **Add for Review**, then **Submit for Review**.
3. Review usually answers in one to three days. Plan for one rejection round
   (section 3). Reply in the Resolution Center; do not resubmit silently.

---

## 3. The biggest risk: guideline 4.2 (minimum functionality)

Apple's rule 4.2 says an app must offer features, content and an interface
that lift it above "a repackaged website". An app that shows a website in a
web view is the textbook case for this rejection, whatever it is built with.
This is a real chance of rejection, not a formality.

What the app has that a website in Safari does not:

- A native share sheet for listings, buildings, agents and neighborhoods.
- Links to hellocuna.com in Mail and Messages open the app (universal links).
- The iPhone offers the saved Cuna password on the sign-in page.
- Native launch screen, native offline screen that retries by itself, pull
  to refresh, edge-swipe back and forward, no browser bars.
- Camera and photo library for listing photos and application documents.
- iPad layouts, Split View and keyboard shortcuts.

What helps more than code:

- Cuna is an account-based service (saved homes, tour requests, messages,
  posting, Ask Cuna), not a brochure. The review notes walk the reviewer
  through those signed-in features with a demo account.
- Real listings in the feed. An empty or test-looking feed invites a
  rejection under 2.1 (completeness) as well as 4.2.

What would lower the risk further, in order of value:

1. **Push notifications** for new messages and for alerts on saved homes.
   This is the single strongest answer to 4.2, because a website cannot do
   it. It needs backend work and is described in section 13. Not built.
2. A Home Screen widget or a Live Activity for a saved search (later).
3. Native "Add to Calendar" for a confirmed tour (small, later).

If Apple rejects under 4.2: reply once, politely, listing the native features
above and the signed-in walkthrough. If they hold the line, build push
notifications and resubmit.

Rule: https://developer.apple.com/app-store/review/guidelines/#minimum-functionality

---

## 4. Close these gaps before submitting

| # | Gap | Why Apple cares | What to do |
|---|---|---|---|
| 1 | In-app account deletion is not live yet | 5.1.1(v) | Finish and ship Profile, Delete my account. It must delete the account, not just switch it off, and must not send the person to email or a support chat |
| 2 | No notice and permission before text goes to the AI provider | 5.1.2(i) | Before the first Ask Cuna message (and before the first use of "Fill from notes"), show a short sheet once and store the answer. Draft wording below |
| 3 | Ask Cuna does not say on screen that it is an AI and can be wrong | 5.1.2(i), 2.3 accuracy, and plain honesty | One quiet line under the chat box, always visible. Draft wording below |
| 4 | No way to flag a bad Ask Cuna answer | 1.2 lists AI content apps alongside user content | A small "Report this answer" link that opens an email to hello@hellocuna.com with the chat's date (never the text, unless the person adds it) |
| 5 | An administrator can see reports but has no button to remove a reported person | 1.2 expects you to be able to act on reports | Add an admin action that closes the reported conversation and suspends the account, without showing message text |
| 6 | The Terms do not say objectionable content and abusive behaviour are not tolerated | 1.2 | Add one sentence to the Terms, and say reports are looked at within 24 hours |
| 7 | Few real listings | 2.1 | Enough live, real listings that the feed looks alive on the day of review |
| 8 | Google and Apple sign-in buttons must stay hidden inside the app | 4.8, and Google refuses to sign people in inside an app's web view | The site should not show them when the user agent contains `CunaApp/`. They are off today |
| 9 | The privacy policy must be reachable inside the app | 5.1.1(i) | Confirm `/privacy` is linked from Profile and from the sign-up pages on a phone |
| 10 | The privacy policy says to email Cuna to delete an account | 5.1.1(v) | When gap 1 ships, update section 13 of the policy to point to Profile, Delete my account |

Draft wording for gap 2 (a sheet with two buttons):

> **Before you ask Cuna**
>
> Ask Cuna is an AI. To answer you, what you type here is sent to
> Anthropic, the company whose AI model writes the answers. We do not send
> your name, email, phone number or account with it, and it is not used for
> advertising. Please leave out anything private that Cuna does not need.
>
> [ Agree and continue ]   [ Not now ]

"Not now" closes the chat and leaves the rest of Cuna working. The choice is
stored on the account (or in the browser for a visitor) and can be changed in
Profile.

Draft wording for gap 3:

> Cuna is an AI and can get things wrong. Check anything important with the
> person who posted the home.

---

## 5. What Apple requires, and how Cuna meets each rule

All rule numbers are from the App Review Guidelines:
https://developer.apple.com/app-store/review/guidelines/

### Account deletion: 5.1.1(v)

The rule: an app that lets people create an account must let them start
deleting it inside the app. Switching an account off is not enough. Outside
tightly regulated industries, people must not be made to phone, email or chat
with support. Asking "are you sure?" is fine. If deletion takes time, say how
long and confirm when it is done. If the law makes you keep something, say
what. Details: https://developer.apple.com/support/offering-account-deletion-in-your-app/

Cuna: **Profile, Delete my account** (being built now). It runs on the
website, which is inside the app, so it counts as in-app. Until it is live,
do not submit.

### User content: 1.2

The rule: apps where people post or send content need four things: a way to
filter objectionable material, a way to report it with timely responses, a
way to block abusive users, and published contact details.

| Apple asks for | Cuna has |
|---|---|
| Filter | Listing descriptions and agent bios are scanned for fair-housing language before saving. Duplicate addresses are refused, and suspicious prices or reused photos are flagged for a person. Posters are licence-checked by a person before they can publish. Messages have send limits but no word filter: be ready to say so, or add a basic one |
| Report | "Report this listing" on every listing page. Report in the menu of every conversation. Reports go to /admin |
| Timely response | A person reviews reports. Commit to 24 hours in the Terms (gap 6) |
| Block | Block in the menu of every conversation. It stops both people sending |
| Remove content and eject users | Admin can de-list a listing. Suspending a person needs gap 5 |
| Published contact | hello@hellocuna.com and the postal address, in Help, Terms and Privacy |

### Sign in with Apple: 4.8

The rule: if an app uses a third-party sign-in such as Google for the main
account, it must also offer an equivalent option that takes only name and
email, lets people hide their email, and does not track them for ads (Sign in
with Apple is the usual answer). Apps that use only their own sign-in are
exempt.

Cuna: email and password only, so **nothing is needed today**. If Google
sign-in is ever switched on (`VITE_OAUTH_PROVIDERS`), then before the next
app update: offer Sign in with Apple beside it, keep both hidden inside the
app until it works there (Google blocks sign-in inside web views), and make
account deletion revoke the Apple token as Apple's deletion page describes.

### Privacy policy: 5.1.1(i)

The rule: a link to the privacy policy in App Store Connect and inside the
app, saying what is collected, how, why, who gets it, how long it is kept and
how to delete it.

Cuna: https://hellocuna.com/privacy covers each point. It is a page of the
site, so it is inside the app. Update its deletion wording when in-app
deletion ships (gap 10).

### AI: 5.1.2(i), and honesty about what the chat is

The rule (5.1.2(i), "Data Use and Sharing"): an app must say clearly where
personal data is shared with third parties, and the guideline now names
third-party AI specifically, and must get the person's explicit permission
before sharing. The guideline text does not define a special "AI disclosure"
screen; it asks for clear disclosure plus permission.

Cuna today: the privacy policy (section 8F) names Anthropic and lists exactly
what is sent and what is not (no name, email, phone, account or IP address is
added). That is the disclosure. **The explicit permission is missing**: there
is no screen that asks before the first message. Build gap 2.

Also say on screen that Cuna is an AI and can be wrong (gap 3). Existing
safeguards worth naming in the review notes: answers are built from Cuna's
own listings and public data, every answer passes a fair-housing check before
it is shown, Cuna never acts without a Confirm tap, there is a daily usage
limit, and no admin screen shows chat text.

Rule 4.7 mentions chatbots, but it is about apps that host other people's
software. Ask Cuna is Cuna's own feature, so 4.7 should not apply. If a
reviewer raises it, the answer is the same safeguards as above.

### Completeness and accuracy: 2.1 and 2.3

A working demo account, the backend switched on, no placeholder text, and
screenshots and description that show the real app. See sections 9 to 11.

### Real estate

There is no App Store rule written for rentals. What applies is "follow the
law" (section 5 of the guidelines) and accuracy:

- **Fair housing.** Listings may not state preferences about tenants; Cuna
  scans descriptions and bios, and Ask Cuna will not answer questions about
  who lives in an area. Keep every screenshot and every word of the listing
  text free of anything about who a home is "for".
- **Licensed agents.** Posters give their New York Department of State
  licence and a person approves them before anything is published. Verified
  agents' pages show the licence number.
- **Fees.** Every listing shows all fees. There is no tenant-paid broker fee
  option (FARE Act). Do not write "no fee" as a promise in the listing text;
  write that every fee is shown.
- **What Cuna is.** Cuna is a marketplace for New York City homes. Ask
  Cuna, its AI helper, is one part of it. Never describe Cuna itself as a
  broker or an agent, in the listing text or in replies to Apple.
- **Money.** Nothing is sold in the app, so there is no in-app purchase and
  rule 3.1 does not come into play.

---

## 6. Privacy "nutrition labels"

App Store Connect, **App Privacy**, **Get Started**. Apple's definitions:
https://developer.apple.com/app-store/app-privacy-details/ . Data collected
through a web view counts, so the whole site is in scope, not only the native
shell. These answers come from reading `src/pages/Privacy.jsx` on 13 December
2026. If the policy changes, change these.

First question, "Do you or your third-party partners collect data from this
app?": **Yes.**

Tracking (linking data with other companies' data for advertising, or
sharing with data brokers): **No**, for every type. Cuna has no ads and no
analytics trackers.

| Apple's data type | Collected? | What it is in Cuna | Linked to the person? | Purposes to tick |
|---|---|---|---|---|
| **Contact Info** | | | | |
| Name | Yes | Account name; licence name for agents | Yes | App Functionality |
| Email Address | Yes | Account email | Yes | App Functionality |
| Phone Number | Yes | Optional, added in Profile | Yes | App Functionality |
| Physical Address | Yes | Current address in the optional rental application; an owner's property address | Yes | App Functionality |
| Other User Contact Info | No | | | |
| **Health & Fitness** | No | | | |
| **Financial Info** | | | | |
| Payment Info | No | Cuna never handles money | | |
| Credit Info | Yes | Optional credit score range | Yes | App Functionality |
| Other Financial Info | Yes | Annual income in the optional rental application | Yes | App Functionality |
| **Location** | | | | |
| Precise Location | No | The app never reads the device's location | | |
| Coarse Location | No | Maps use only what is typed | | |
| **Sensitive Info** | No | Cuna does not ask for or infer any protected characteristic | | |
| **Contacts** | No | The address book is never read | | |
| **User Content** | | | | |
| Emails or Text Messages | Yes | Messages between a renter and an agent | Yes | App Functionality |
| Photos or Videos | Yes | Listing photos and floor plans; documents in the rental application | Yes | App Functionality |
| Audio Data | No | | | |
| Gameplay Content | No | | | |
| Customer Support | No | Emails to hello@ are sent from the person's own mail app, not collected by the app |  | |
| Other User Content | Yes | Listing text, tour request notes, questions, Ask Cuna chats, quiz answers, references, reports | Yes | App Functionality, Product Personalization |
| **Browsing History** | No | | | |
| **Search History** | Yes | Feed filters and saved searches | Yes | App Functionality, Product Personalization |
| **Identifiers** | | | | |
| User ID | Yes | The account ID | Yes | App Functionality |
| Device ID | Yes | A random string kept in the browser to count one listing view per visitor per day; a daily scrambled code for the AI allowance of signed-out visitors | **No** | Analytics |
| **Purchases** | No | | | |
| **Usage Data** | | | | |
| Product Interaction | Yes | Saved and hidden homes, lead status, AI usage counts, listing view counts | Yes | App Functionality, Analytics |
| Advertising Data | No | | | |
| Other Usage Data | No | | | |
| **Diagnostics** | | | | |
| Crash Data | No | | | |
| Performance Data | No | | | |
| Other Diagnostic Data | Yes | Ordinary server logs at the hosting companies (address requested, time, IP address, browser type), kept hours to days | **No** | App Functionality |
| **Surroundings, Body** | No | | | |
| **Other Data** | No | | | |

Judgement calls, so you know where an answer could reasonably go the other
way:

- **Device ID** and **Other Diagnostic Data** are declared to be safe. Neither
  is tied to an account. Leaving them out would also be defensible.
- **Product Interaction** is marked linked because saves and AI usage are on
  the account, even though view counts are anonymous. Apple wants the
  stricter answer when one type covers both.
- **Analytics** is ticked only for the view and save counts agents see.

The companies that receive data to run the service (Supabase, Vercel, Resend,
Mapbox, Anthropic, Twilio where phone verification is on, Google Fonts) are
service providers, not advertisers. They do not change the answers above, but
they are why the answer to the first question is "you or your partners".

The app also carries Apple's privacy manifest
(`ios/Cuna/PrivacyInfo.xcprivacy`) with the same list. If you change an
answer here, change it there too.

---

## 7. Age rating answers

App Store Connect, **App Information**, **Age Rating**, **Set Up**. Apple's
definitions: https://developer.apple.com/help/app-store-connect/reference/age-ratings-values-and-definitions/

| Question | Answer | Why |
|---|---|---|
| Every content question (violence, profanity, sexual content, alcohol and drugs, horror, gambling, contests, medical information, health topics, mature themes, weapons, loot boxes) | **None** / **No** | A rentals app has none of these |
| Messaging and Chat | **Yes** | Renters and agents message each other |
| User-Generated Content | **Yes** | Agents and owners post listings with photos that anyone can see |
| Social Media | **No** | No feed of people's posts with comments or shares |
| Shared Location | **No** | |
| Advertising | **No** | |
| Unrestricted Web Access | **No** | The app shows only hellocuna.com. A link to another site opens in a Safari sheet for that one page; there is no address bar to browse freely |
| Gambling | **No** | |
| Parental Controls | **No** | |
| Age Assurance | **No** | Cuna asks people to confirm they are 18 in the Terms but does not verify age |
| Any question about AI or chatbots, if the form shows one | **Yes**, the app includes an AI chat | I did not find such a question on Apple's reference page, but the form has changed more than once this year |

Expected result: a low rating (4+), because nothing above raises it. Cuna's
Terms require people to be 18. If the form offers a way to set a higher
minimum age than the calculated one, choose **18+** so the store matches the
Terms. If a reviewer disagrees about "Unrestricted Web Access", there are two
honest options: answer Yes (the rating becomes 16+, which is fine for Cuna),
or change one line in `ios/Cuna/AppConfig.swift`
(`opensOtherSitesInSafariSheet = false`) so outside links open in the Safari
app instead.

---

## 8. Export compliance

Apple asks whether the app uses encryption. Cuna uses only the standard HTTPS
built into iOS, which is exempt.

- Already set in `ios/Cuna/Info.plist`: `ITSAppUsesNonExemptEncryption` =
  `NO`. With that key in place the upload does not ask the question.
- If App Store Connect asks anyway ("Does your app use encryption?"): choose
  **None of the algorithms mentioned above** (or "No"). No documents or
  yearly report are needed for standard HTTPS.

---

## 9. Screenshots

Apple's sizes: https://developer.apple.com/help/app-store-connect/reference/screenshot-specifications/

Rules: 1 to 10 screenshots per size. PNG or JPEG. No transparency. Portrait.

Because the app runs on iPhone and iPad, take all **three sets** below.
Apple's page is not perfectly clear about which iPhone set is the required
one (its table asks for a large display set, its "required device sizes"
list names the medium one), so having both avoids a refused upload.

| Set | Exact size in pixels (portrait) | Simulator to use | Required? |
|---|---|---|---|
| iPhone, medium Dynamic Island display | **1206 x 2622** (or 1179 x 2556) | iPhone 17 Pro (or iPhone 16 / 15 Pro for 1179 x 2556) | **Required** |
| iPhone, large display | **1320 x 2868** (or 1290 x 2796, or 1260 x 2736) | iPhone 17 Pro Max | **Take it.** It covers Apple's large display requirement |
| iPad, 13-inch display | **2064 x 2752** (or 2048 x 2732) | iPad Pro 13-inch | **Required**, because the app runs on iPad |

Apple scales these down for smaller devices. Apple's page also lists two new
sizes for the folding iPhone (1398 x 2034 and 2007 x 2853) that become
required from April 2027 for apps built with the iOS 27.1 SDK or later. Not
needed now.

How to take them:

1. In Xcode pick the simulator from the table and press Play.
2. Sign in with the demo renter (and the demo agent for the posting shot).
3. In the Simulator press **Command-S**. The picture lands on the Desktop at
   exactly the right size.
4. Check each file's size in Finder (Get Info) before uploading.

Which screens, in this order (the first three show in search results, so
they matter most):

1. **The feed** with a good-looking listing and its heart.
2. **A listing page** scrolled to show the rent and the full list of fees.
3. **Request a tour**, with the "what will be shared" switches visible.
4. **Messages**: a conversation with an agent (use the two demo accounts).
5. **A neighborhood page**.
6. **Saved homes**.
7. **Ask Cuna** with a real question answered and listing cards showing.
8. **Post a listing** (agent side), the photo step.

For iPad, the same first five are enough.

Keep out of every screenshot: any other company's name or listings (including
"found on the web" cards), real people's names, emails or phone numbers,
anything about who a home is for, the word "broker" or "agent" used about
Cuna itself, test data, and the Simulator's debug overlays. A short caption
above each picture is allowed; keep captions to what the picture shows, for
example "Every fee, before you ask".

---

## 10. App Store listing text (draft)

Limits are Apple's. Counts were checked.

**Name** (30 max): `Cuna: NYC Homes` (15)
Second choice if taken: `Cuna: NYC Home Finder` (21)

**Subtitle** (30 max): `NYC rentals, every fee shown` (28)

**Promotional text** (170 max, can be changed any time without review):

> Rentals and homes for sale in New York City. See every fee before you ask,
> save the places you like, and request a tour in a few taps.

**Description** (4,000 max):

> Cuna is a home search for New York City. Browse rentals and homes for
> sale, see every fee up front, and reach the agent in a few taps.
>
> EVERY FEE, UP FRONT
> Each home on Cuna shows the rent and every fee before you reach out. No
> surprises at the end.
>
> SCROLL, SAVE, COME BACK
> Scroll through homes, tap the heart to save the ones you like, and hide the
> ones you do not. Saving is private. Cuna tells you when a saved home
> changes price or status, or gets an open house.
>
> REQUEST A TOUR OR SEND A MESSAGE
> Pick a few times that work and send a tour request, or message the person
> who posted the home. You see exactly what will be shared before you send.
>
> ASK CUNA
> Ask about neighborhoods, commutes, prices and homes the way you would ask a
> friend who knows the city. Cuna answers from its own listings and from
> public data, and shows where each figure comes from.
>
> YOU DECIDE WHAT YOU SHARE
> Your phone number, move-in date, pets and credit range each have their own
> switch. Off means it is left out completely.
>
> GET TO KNOW THE CITY
> Neighborhood pages with subway lines, schools, price ranges and what is
> nearby, plus building and market pages built from public records.
>
> POSTING A HOME
> Licensed New York agents and owners can post a home from their phone, with
> photos straight from the camera. A person checks every licence before a
> listing goes live, and listings are checked again to make sure they are
> still available.
>
> GOOD TO KNOW
> Cuna is an AI and can get things wrong. Check anything important with the
> person who posted the home. Cuna supports equal housing opportunity:
> listings may not state preferences about who can live in a home.
>
> Questions? hello@hellocuna.com
> Terms: https://hellocuna.com/terms
> Privacy: https://hellocuna.com/privacy

**Keywords** (100 max, commas, no spaces after commas, do not repeat words
from the name):

`apartments,rentals,rent,new york,brooklyn,manhattan,queens,bronx,lease,tour,neighborhood,real estate`

**Category**: Primary **Lifestyle**. Secondary: none (or Reference).

**Support URL**: `https://hellocuna.com/help`
**Marketing URL**: `https://hellocuna.com`
**Privacy Policy URL**: `https://hellocuna.com/privacy`
**Copyright**: `2026 Cuna LLC`
**Price**: Free. **Availability**: United States.

Do not use: other companies' names, "best" or "#1", a promise of "no fee",
or any words about who a home suits.

---

## 11. Review notes (draft) and the demo accounts

### Demo accounts (you only)

Apple's reviewer cannot confirm an email or wait for an agent to be
approved, so create these on the live site first:

1. **Demo renter**: sign up at hellocuna.com/register with an address you
   control, for example `appreview@hellocuna.com`. Confirm the email. Add a
   name, set preferences, save two homes, and send one message to the demo
   agent so the inbox is not empty.
2. **Demo agent**: sign up at hellocuna.com/register/pro with a second
   address. Approve it yourself in /admin. Post one real-looking listing with
   photos (your own, or one you have permission to show).
   Put that listing's name into step 3 of the notes below, where it says
   `[demo listing name]`. A tour request on any other home sends a real
   email to the real agent who posted it, so the reviewer must be pointed
   at this one.
3. **Spare renter**: a third account, so the reviewer can test "Delete my
   account" on the first one and still have one to sign in with.
4. Use passwords made only for these accounts. **Type them only into App
   Store Connect** (App Review Information). Never put them in this file, the
   repo, or a chat.
5. Before each submission, sign in to each account once to make sure it still
   works, and re-create the first renter if a reviewer deleted it.

### Notes to paste into "App Review Information"

> Cuna is a home-finding service for New York City. Renters browse homes,
> save them, ask Cuna (an AI chat) questions, request tours and message the
> licensed agent or owner who posted a home. Agents and owners post homes.
>
> SIGN IN
> Use the demo renter account in the sign-in fields above. A second renter
> account and an approved agent account are listed at the end of these
> notes. Accounts use Cuna's own email and password sign-in. No third-party
> sign-in is offered.
>
> WHAT TO TRY
> 1. Feed: scroll homes, tap the heart to save one.
> 2. Open a home: rent and every fee are shown. Tap the round Share button
>    at the right edge to open the native share sheet.
> 3. Request a tour: the form shows exactly what will be shared. Please use
>    the home posted by our demo agent account, "[demo listing name]", so
>    the request goes to that demo account and not to a real agent.
> 4. Messages (bottom bar): open the conversation. The menu at the top right
>    has Block and Report.
> 5. On any home: "Report this listing".
> 6. Ask Cuna: ask "two bedroom near the L train under $4,000".
> 7. Profile: "Delete my account" deletes the account and its data. You are
>    welcome to delete the first demo renter; use the second one afterwards.
> 8. Agent account: Post a listing, add a photo with the camera or the photo
>    library.
>
> NATIVE FEATURES
> Share sheet, universal links (hellocuna.com links open the app), password
> autofill, pull to refresh, edge-swipe navigation, a native offline screen
> (turn on Airplane Mode and pull to refresh), camera and photo upload,
> iPad Split View and keyboard shortcuts.
>
> USER CONTENT (1.2)
> Listings can be posted only by people whose New York real estate licence
> (or ownership) a member of our team has checked. Listing text is scanned
> for fair-housing language before it is saved. Every listing and every
> conversation can be reported, and a conversation can be blocked. We review
> reports within 24 hours and can remove a listing and suspend an account.
> Contact: hello@hellocuna.com.
>
> AI (5.1.2)
> Ask Cuna uses an AI model run by Anthropic. Before the first message the
> app explains this and asks for permission. We do not send the person's
> name, email, phone number or account to the AI provider. Answers are built
> from Cuna's own listings and public data and are checked before they are
> shown. Cuna never saves, sends or books anything without a Confirm tap.
>
> ACCOUNT DELETION (5.1.1(v))
> Profile, Delete my account. It completes inside the app.
>
> OTHER
> The app is free. Nothing is sold in it. It uses only standard HTTPS.
> It does not use location, contacts, tracking or advertising.
>
> Second renter: [email]   Agent: [email]   (passwords: [enter here only])

Remove any line that is not true on the day you submit. In particular the AI
permission line and the suspend line depend on gaps 2 and 5 in section 4.

---

## 12. After approval

- **Release**: choose "Manually release this version" so you pick the day.
- **Website changes** go live in the app the moment they are deployed. No new
  app version, no review.
- **A new app version** is needed only when something in `ios/` changes. Raise
  the Build number, archive, upload, submit.
- **Every year**: renew the membership (99 dollars). If it lapses the app
  leaves the store.
- **Xcode**: each spring Apple raises the minimum Xcode version for uploads.
  That affects only the next upload, not the app already on the store.
- **To pull the app**: App Store Connect, Pricing and Availability, Remove
  from Sale.

---

## 13. Follow-up: push notifications (not built)

The strongest way to make Cuna more than its website, and the thing renters
and agents would notice most: a notification when a message arrives and when
a saved home changes.

What it takes:

1. **Apple side (Joseph)**: in the developer account create an APNs key
   (Certificates, Identifiers & Profiles, Keys, +, tick Apple Push
   Notifications service). Download the `.p8` file once. It, its Key ID and
   the Team ID become server-only settings in Vercel (never a `VITE_` name).
   Tick Push Notifications on the App ID.
2. **App**: add the Push Notifications capability; ask for permission at a
   sensible moment (after the first message is sent or the first home is
   saved, never at launch); hand the device token to the page through the
   existing bridge; open the right page when a notification is tapped; show
   the unread count on the app icon.
3. **Database**: one new table of device tokens (account, token, last seen),
   owner-only, removed on sign-out and on account deletion.
4. **Server**: a helper (`api/_push.js`, not a new route: the project is at
   Vercel's limit of 12) that signs and sends to APNs. Call it from the
   message email queue in `api/messages.js` (same batching and the same "do
   not notify once read" rule) and from the daily alerts job in
   `api/alerts-digest.js`. Token registration rides on an existing route.
5. **Rules to keep**: a notification shows the listing and "New message",
   never the message text on the lock screen by default; the existing email
   switch gains a twin for notifications; privacy policy and the privacy
   labels are updated (a device token is a Device ID, linked, App
   Functionality).

Size: a few days of work plus a TestFlight round on a real phone (push does
not work fully in the Simulator).

---

## 14. Sources

Read on 13 December 2026.

- App Review Guidelines (1.2, 2.1, 2.3, 4.2, 4.7, 4.8, 5.1.1, 5.1.2):
  https://developer.apple.com/app-store/review/guidelines/
- Offering account deletion in your app:
  https://developer.apple.com/support/offering-account-deletion-in-your-app/
- App privacy details (the label definitions):
  https://developer.apple.com/app-store/app-privacy-details/
- Screenshot specifications:
  https://developer.apple.com/help/app-store-connect/reference/screenshot-specifications/
- Age ratings values and definitions:
  https://developer.apple.com/help/app-store-connect/reference/age-ratings-values-and-definitions/
- Upcoming requirements (Xcode 26 for uploads since 28 April 2026; new age
  rating questions since 31 January 2026):
  https://developer.apple.com/news/upcoming-requirements/
- Enrollment (cost, individual and organization, D-U-N-S):
  https://developer.apple.com/support/enrollment/ and
  https://developer.apple.com/programs/enroll/

Not confirmed against a page read that day, so check on screen: the exact
wording of the age rating form and whether it has an AI question or a
higher-age override; D-U-N-S waiting times; the click path names inside App
Store Connect and Xcode, which Apple renames from time to time; simulator
names for each screenshot size.
