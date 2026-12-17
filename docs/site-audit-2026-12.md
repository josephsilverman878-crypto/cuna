# Cuna site audit and plan, December 2026

Written 2026-12-17 from six audits of the live code (main e773d26, hellocuna.com). Each audit was read a second time by a separate checker. This plan uses only what the checkers confirmed or partly confirmed. Where an item rests on something nobody could check, it says "not checked".

Nothing was changed to make this plan. It is a list of proposed work, in the order you gave: renters first, then lead messages, then the broker side, then the App Store, then marketing.

Sizes: S is about a day or less. M is a few days. L is a week or more, or needs new database work.

---

## A. Where Cuna stands against the goal

The goal is to do for a renter or buyer what a good tenant's broker does: find the place fast, and leave them satisfied on budget, neighborhood, building and dealings with the landlord.

**What works today.** A person can type what they want on the front page with no account and get an answer. Cuna is honest about what it found and where. A signed-in renter can request a tour of a Cuna home in 3 taps, and sees exactly what the agent will see. Neighborhood answers are sourced and quick (about 6 seconds). The safety rules (fair housing, fees, privacy) are built in and hold.

**What does not work yet.**

1. **There are almost no homes.** Production has one Cuna listing, and it is off market. So nearly every search ends in links to other sites. In the team's own test of 7 searches, 4 gave no home at all and only 1 card had a price. The first example on the front page ("2 bed under $4,000 near the L") gave nothing. The search step also found 23 single-home pages and showed only 5 of them.
2. **The app is built around Cuna's own listings.** Browse, Map, Saved and Messages are empty rooms for a new renter. The homes Cuna does find (web results) cannot be saved, compared or messaged.
3. **A visitor hits walls fast.** About 4 to 7 web searches a day, no browsing without an account, and creating an account in the middle of a task loses the task.
4. **After "Sent", nothing follows up.** The renter has no list of what they asked for. Nobody nudges a silent agent. A tenant's broker would chase.
5. **Cuna does not yet remember or advise.** Each new chat asks budget and size again. There is no budget check (the 40 times rent rule), no subway commute time, no side by side compare, no "what to ask at the viewing".
6. **The lead email path has a hole.** The address that sends tour emails accepts requests from anyone on the internet, with no sign-in. Agent email and phone can also be read by anyone. These can hurt Cuna before a single agent arrives.

**What the supply problem means for the order of work.**

- Round 1 should fix the experience a renter really has today, which is web results. Polishing Browse and Messages first would polish empty pages.
- Round 2 should start with the safety fixes to the lead email. The wording work matters less until real leads flow. The message that will carry real leads soonest is the one to agents found on the web, which is built and switched off.
- Round 3 is where supply comes from. The first agent who tries Cuna will judge it in ten minutes: sign-up, approval, posting from a phone, and whether a lead reaches them. Some of Round 3 can run alongside Round 1.
- Round 4 cannot finish without listings. A reviewer who opens an empty app will likely reject it. All the other App Store work can be done while waiting.
- Round 5 should not start until the daily usage limits, the database plan and the lead email are settled. Otherwise the first busy day pauses the assistant for everyone.

---

## B. The rounds

### Round 1. Easier and less AI-looking for renters

| # | What changes for the person | Where | Size | Depends on |
|---|---|---|---|---|
| 1 | A search shows more homes. Today the search step finds single-home pages and most are dropped (23 found, 5 shown in the team's test). The server offers every single-home result that passes its own checks. The checks are not loosened. | api/_chat.js (lines 83 to 93), api/_chat-check.js | M | Nothing |
| 2 | When nothing matches, the "Get an alert" card appears by itself. Today Cuna asks a question, which costs another message and another wait. The card says plainly that the alert covers homes posted on Cuna. | api/_chat.js:93 | S | You confirm alert emails are on in Production (section E) |
| 3 | A web answer carries one quiet caution line, not four. The yellow box goes. The exact legal wording stays (it is quoted in Terms and Privacy and pinned by tests), so this is a layout change only. | src/components/chat/ChatCards.jsx, src/styles/chat.css | S | Nothing |
| 4 | The front page says what the renter gets, in half the words. New headline and one sentence under it. One line of small print with "More", as the chat already does. "How it works" goes. "Why Cuna" becomes a plain four-line list with no icons. Example questions that work today. No sparkle icon on the menu or the "New" chip, no small capital labels above headlines. | src/lib/landingContent.js, src/pages/Landing.jsx, scripts/prerender-static.mjs, NavIcon.jsx, AiLabel.jsx, ListingChips.jsx | M | You pick the headline (section C2) |
| 5 | The example chat on the front page shows what really happens today: a search, "nothing on Cuna yet", two web cards. No Verified badge on a made-up home, no "123 Example St", no tour request. No street at all ("2 bed, Williamsburg"). | src/lib/landingDemo.js, src/components/landing/ChatDemo.jsx, tests/landing.test.mjs | M | Nothing |
| 6 | Empty pages and dead ends point somewhere useful. Empty Browse leads with "Ask Cuna". An empty neighborhood offers "Ask Cuna to look in Astoria" and stops saying other neighborhoods have homes. A listing that is gone offers similar homes. A mistyped link gets a "could not find that page" screen. The out-of-questions notice stops telling visitors that search still works, and its button says "Create a free account". | Feed.jsx:766-784 and :821, Neighborhood.jsx:136-142, ListingDetail.jsx:227, main.jsx:178, api/_ai-config.js:123, ChatView.jsx:98 | S | Nothing |
| 7 | Small navigation fixes that need no decision. "Map" leaves the desktop sidebar (it opens the same screen as Browse). The first sidebar item says "Ask Cuna". Saved gets two parts, "Homes" and "Searches". The back arrow in a conversation really goes back. A tab stays lit on inner pages. Browse gets an "Explore neighborhoods" row, and a neighborhood's "See all in Browse" keeps that neighborhood selected. | src/lib/nav.js, SwipeHistory.jsx, Inbox.jsx:353, Neighborhood.jsx:140 and :153, capabilities.js:153 | S to M | Nothing |
| 8 | Four tabs on a phone, with one Inbox (see C1). Messages, alerts and "what I asked for" live in one place with one unread number. | nav.js, TabBar, PageHeader, ChatShell, Alerts.jsx, NotificationBell.jsx | M | Your yes (it changes a written rule about the bell). Round 2 item 7 fills the "Requests" part |
| 9 | Signing up in the middle of a task keeps the task. New people land on "Create account", not "Sign in". The chat is still there after the email is confirmed. The thing they tapped (Save, tour, alert) reopens. The welcome tour waits when they have somewhere to go back to. | Login.jsx, src/lib/chat.js, ChatContext.jsx, onboarding.js, ChatCards.jsx:395 | M | One sentence in Privacy changes (the chat would be kept across tabs for a short time). Your yes |
| 10 | A home found on another site can be saved. "Save link" on a web card, and a "From the web" part of Saved. Only the link and short labels are kept (beds, area, site name), which your rules already allow. This is the only shortlist possible today. | ChatCards.jsx:164-201, SwipeHistory.jsx, one new small table | L | SQL for you to run |

**Later (Round 1 leftovers)**

- Clean the neighborhood pages: three schools show twice on Astoria (a real bug on a public page, small, can be pulled forward), drop "5.4 km²", write grades as "6 to 8", plain source lines, one name per neighborhood ("Bushwick", not "Bushwick (West)"). The React page and the pre-built page must change together.
- Shrink "What can Cuna do?" to four task headings and take its link out of the front page hero.
- Tell the chat what the renter already saved (budget, size, move-in date), so it stops asking again. M.
- A fixed budget card (40 times rent, guarantors) and a fixed "what to ask at the viewing" card. Fixed text, not advice. S each.
- Compare saved homes side by side. Ask for several tours in one go. M each.
- "Where you belong" on /ask and the repeated system sentence under it (your call, section E).
- /new-to-ny becomes one thing with Ask Cuna. Keep the "New to New York?" greeting for the front page button. Decide whether the quiz stays.
- Wording pass: "Welcome back", "Get started", "Ready when you are", "poster" in visible copy, "/register/pro" inside a Help answer, the tips that all start with a question.
- One of your own photos of a New York block on the front page, train lines under neighborhood names ("Astoria · N W M R"), and a line saying a person reads hello@hellocuna.com.
- On a phone, hide "Your chats" for visitors and put Neighborhoods and Help under the chat box.
- One rule for boxes: a card is a home, a message or a form. Plain text sits on the page.
- Open Browse to visitors and split the big script file. Both wait for listings (Round 5).
- Subway commute time. Needs a data source and your decision. L.

### Round 2. Lead messages to brokers

| # | What changes for the person | Where | Size | Depends on |
|---|---|---|---|---|
| 1 | Nobody can send email in Cuna's name. The tour email is sent only for a signed-in person and only for a request that was really saved. The server builds the link itself. The renter's copy goes out only after the agent's email succeeded. Tests are added (there are none today). | api/send-inquiry.js, RequestTour.jsx:313, AskQuestion.jsx | M | Your yes: it changes the written rule that this file has no database access. No new route file |
| 2 | Agent email and phone stop being readable by anyone. Phone comes out now. Email comes out once item 1 is live. | Two database objects: listing_poster_contacts and get_listing_public | M | SQL for you to run. Item 1 first for the email part |
| 3 | You know whether agents really get lead emails. If the test inbox is catching them, the "sent" screen says so. | api/send-inquiry.js:32-34, RequestTour.jsx:365, AskQuestion.jsx:118 | S | You check one Vercel setting (section E) |
| 4 | The tour and question emails read like a person wrote them (section D). The ask comes first. Beds are shown. A sale says "buyer" and never "/mo". Dates are readable. There is a plain-text version. Times are stored as real times and shown in New York time, and a past time cannot be picked. | api/send-inquiry.js, RequestTour.jsx:254-291 and :470, src/lib/leads.js | S to M | Item 1 (same file, do together) |
| 5 | The first email to an agent found on the web reads like a question about their listing, not a sales blast (section D). | api/_outside.js:490-554, src/lib/webCards.js:92 | S | Your call: it reverses your decision 4.5. Do it before script 57 goes live |
| 6 | A first message makes the renter look serious. The box starts with an editable draft built from what they chose to share. If the email to the agent fails, the renter is told. The message email names the renter in the subject. | MessageButton.jsx:121, src/lib/messaging.js:56, api/_messaging.js:187 | S | Your call on the subject (the current one was specified earlier) |
| 7 | The renter can see what they sent: each tour request and question, with the date and the agent's status. The sent screen's button goes there, not to "See saved homes". | New "Requests" part of the Inbox (or a chip on Saved), RequestTour.jsx:351 | M | A database read rule may be needed (not checked). SQL for you |
| 8 | Somebody follows up. The agent gets one email listing leads still unanswered after 24 hours. The renter gets one after 48 quiet hours. Both ride the daily job that already runs. | api/alerts-digest.js | M | Items 1 and 7 |
| 9 | An agent's emailed "sorry, it's rented" reaches the renter. Today it is thrown away once the listing is closed. The "not added" note gives a reason. | api/inbound-email.js:67 and :181, api/_messaging.js:248 | S | Nothing |
| 10 | One thread per renter per home. A tour request opens or joins the conversation, so times, answers and follow-ups sit in one place for both people. | RequestTour.jsx, new database function | L | SQL for you. Worth it once there are real listings |

**Later (Round 2 leftovers)**

- A "Confirm this time" link in the tour email. Needs item 4's real times first.
- Let a renter share their budget with an agent (a fifth sharing switch). SQL plus a privacy decision.
- Decide whether a rented, sold or off-market home should still take tour requests (section E).
- Fix the 4 failing tests in tests/outside-found.test.mjs. They fail because of a fixed date in the test, not a product fault. Fix before outside messaging is switched on.
- Use the same Cuna email colour and footer in every email.

### Round 3. Broker side flawless

| # | What changes for the person | Where | Size | Depends on |
|---|---|---|---|---|
| 1 | An owner can sign up honestly. Choosing "Owner" hides the license field and asks for the property address instead. The dashboard stops telling owners "We are checking your license". | RegisterPro.jsx:36 and :103, Profile.jsx:228 and :552, PosterDashboard.jsx:273 | S | Nothing (looks like a front-end change only) |
| 2 | The wait for approval has a clock. An honest time is stated. The agent is emailed the moment they are approved. You are emailed when someone signs up. They can fill in their first listing while they wait. The Privacy sentence that says they can already do this is made true. | PostListing.jsx:367, Admin.jsx:95, Privacy.jsx:294, a server email | M | The emails need a home. All 12 route files are in use, so they go inside an existing file, or the unused feed-import stub gives up its slot |
| 3 | A wrong house number is refused, not pinned to a different building. ("9999 9th Street" is accepted today as "127 9 Street".) | src/lib/geocode.js:42 | S | Nothing |
| 4 | A listing never goes live with no photos. It is saved off market and switches to Active once the photos are in. Renters with a matching alert stop being told about an empty listing. | PostListing.jsx:257-306 | S | Nothing |
| 5 | A new lead cannot be missed. A count shows on the Leads item and the Dashboard tab. On a phone, "Leads" replaces "Listings" in the tab bar (Listings is a tab inside Dashboard already). The empty Messages screen says "No messages yet", not "No leads yet". | nav.js:54 and :68, TabBar.jsx:28, Inbox.jsx:135 | S | Nothing |
| 6 | A lead can be answered inside Cuna. "Confirm a time" and "Reply" on the lead card open the conversation with that renter and mark the lead Replied. | LeadInbox.jsx, src/lib/leads.js | M | Round 2 item 10 (today only a renter can start a conversation). SQL for you |
| 7 | Posting from a phone works. Photos are made smaller before upload (this also speeds up every renter's feed). The agent can choose the cover photo. A half-filled form survives a closed tab, and leaving it asks first. | PostListing.jsx, EditListing.jsx, ListingSections.jsx:191 | M | Nothing |
| 8 | Bulk upload stops dropping fees. A fee typed as words ("one month") is refused, not saved as empty. Dates are checked. Tests are added. | src/lib/csvListings.js | S | Nothing. An application fee cap check could be added, but the cap figure was not checked; confirm it first |
| 9 | A buyer is called a buyer. Lead cards, emails and the listing page stop saying "renter" on a home for sale. | LeadInbox.jsx:196 and :256, ListingDetail.jsx:202, api/send-inquiry.js | S | Round 2 item 4 covers the email part |
| 10 | Agents can bring their whole book. The feed import is a stub today. | api/feed-import.js, docs/xml-feed-design.md | L | Your answers to the open questions (item NJ-5). This is the real supply fix |

**Later (Round 3 leftovers)**

- Team: an agent is asked before being added, can leave, and the owner can rename the brokerage.
- "Listing updated" and "approved" only show when the database really changed something.
- Bulk upload with real photo files, not links.
- A quick price-only edit without re-ticking the fair housing box. Open houses at posting time, and no past dates. An "other fee" with no amount should say so, not vanish.
- The poster's Alerts page is always empty: remove it or use it for new leads and approval.
- Widen the fair housing scanner ("Quiet adults preferred" and "ideal for students" pass today).
- City and state as a fixed choice on the single form, as bulk upload already does.
- If Google sign-in is ever switched on, ask agents for a license in that path too.

### Round 4. App Store

| # | What changes for the person | Where | Size | Depends on |
|---|---|---|---|---|
| 1 | The reviewer sees homes, not an empty app. Do not submit until there are real, live listings. Then rewrite the review walkthrough and screenshots around what really shows. | docs/app-store.md | Not code | Round 3 (supply) |
| 2 | The app is built and run on a real iPhone for the first time. It has never been compiled. | ios/ | S for fixes | You install Xcode and run it |
| 3 | Page tops do not hide under the clock. One change so the app keeps clear of the status bar. Then check the chat panel, sheets and the iPad sidebar. (Very likely a fault, not yet seen on a device.) | ios/Cuna/ContentView.swift:14 | S | Item 2 |
| 4 | "Delete my account" is in Profile. Apple rejects apps without it. The code is finished and tested. | Vercel flag | S | You run 58-delete-account.sql, set the flag, redeploy, test once |
| 5 | Cuna asks once before sending what you type to the AI provider. Changeable in Profile. | New one-time sheet before the first Ask Cuna message and "Fill from notes" | S to M | Nothing |
| 6 | An admin can take down a reported listing and suspend a reported account, without reading messages. Today an admin can only mark a report resolved. | Admin screens, new database functions | M | SQL for you |
| 7 | The reviewer can sign in. The free database pauses when idle, and a paused database looks like a failed login. | Supabase plan | Not code | Your decision (section E) |
| 8 | The app opens like an app. Inside the app a signed-out person starts on Ask Cuna or sign-in, not the marketing page. The "check your email" screen tells them to come back to the app. Google and Apple sign-in buttons stay hidden inside the app. | main.jsx:99, Register.jsx:43, src/lib/oauth.js | S to M | Nothing |
| 9 | The paperwork is true on the day. Team ID in the link file. Two Terms sentences on abuse and response time. Untrue lines removed from the review notes (AI permission, suspend, remove listing) until items 5 and 6 exist. One sentence in Privacy saying it covers the iPhone app. | public/.well-known/apple-app-site-association, Terms.jsx, docs/app-store.md, ios/README.md | S | You enroll and send the Team ID. You decide iPhone only or iPad too |
| 10 | Push notifications for new messages and saved-home changes. This is the real answer to "it is only a website in a wrapper". | ios/, existing server files, one table | L | An APNs key from you. Do after items 1 to 9, or alongside gathering listings |

**Later (Round 4 leftovers)**

- A "Report this answer" link in the chat.
- Check on the first build that pull to refresh does not wipe a long form.

### Round 5. Marketing and the growth loop

No audit looked at marketing itself. This round holds only what the six audits found that must be true before you send people to the site.

| # | What changes for the person | Where | Size | Depends on |
|---|---|---|---|---|
| 1 | Ask Cuna does not shut for everyone on the first busy day. The visitor limit (about 4 to 7 web searches) and the site-wide daily cap (roughly 300 to 500 web-search messages in total) are set together. | Vercel settings | S | Your call on cost (section E) |
| 2 | Sign-in does not fail after a quiet night. | Supabase plan | Not code | Same decision as Round 4 item 7 |
| 3 | The front page is ready to use sooner. Today every visitor downloads the whole app, admin and broker screens included, in one file (1.33 MB). | src/main.jsx | M | Nothing |
| 4 | A visitor can browse homes without an account. Sign-in is asked only on Save, Hide, Message and Request a tour. | main.jsx:131, Feed.jsx | M | Listings exist. Until then it would be an empty page |
| 5 | One-tap sign-up with Google. Built and switched off. | OAuthButtons.jsx | S | Your steps (NJ-6). Hide it inside the iPhone app (Round 4 item 8) |
| 6 | The growth loop is switched on: a renter finds a home on the web, taps "Message agent", and the agent hears of Cuna from a real renter. This is the path that brings agents while Cuna has few listings. | Outside messaging flags, script 57 | S to switch on | Round 2 items 1, 3 and 5, the 4 failing tests fixed, then you run 57 |
| 7 | The brokers page leads with real numbers. "What people are looking for right now" moves up to second place. The three-tile template sections become plain lines. | src/pages/ForBrokers.jsx | S | Nothing |
| 8 | What search engines and link previews show matches the site. The front page and neighborhood pages each have a second, pre-built copy that must change whenever the wording changes. | scripts/prerender-static.mjs, scripts/prerender-neighborhoods.mjs | S | Round 1 items 4 and 5, and the neighborhood clean-up |
| 9 | The alert a renter signed up for really emails them. | One Vercel setting | S | You check SAVED_SEARCH_EMAILS_ENABLED |
| 10 | The broker lead email links to the Leads page and carries what the renter is looking for, so an agent's first contact with Cuna is useful. | api/send-inquiry.js | S | Round 2 items 1 and 4 |

**Later (Round 5 leftovers)**

- A marketing plan of its own (channels, launch neighborhoods, the first 50 agents). Nothing in these audits covers it.

---

## C. Round 1 detail

### C1. Proposed renter navigation

**On a phone: 4 tabs**

| Tab | What is in it |
|---|---|
| **Ask Cuna** | The chat. Home for a renter. The "New to New York?" start lands here. |
| **Browse** | Cuna's homes. Rent / Buy stays in the header. Map stays a List / Map button. New: an "Explore neighborhoods" row at the top, with prices inside Neighborhoods. |
| **Saved** | Two parts: "Homes" (Cuna homes, then "From the web" once Round 1 item 10 is built) and "Searches". "Homes you hid" becomes a quiet link at the bottom. |
| **Inbox** | Three parts: "Messages", "Requests" (tours and questions you sent, Round 2 item 7) and "Updates" (today's alerts). One unread number, on this tab. |

**Profile** leaves the tab bar. It becomes a round button at the top right, where the bell is now. Help, What can Cuna do?, Terms, Privacy and Admin stay inside Profile. The saved-search and chat-history copies leave Profile, since they now have their own place.

Two honest cautions from the second read:

- The Profile button has to be added in more than one header, because Ask Cuna on a phone has its own top bar. That makes this an M, not an S.
- Folding alerts into the Inbox removes the bell. A written project rule says the bell, tab bar and sidebar all count unread messages. So this is your decision. If you say no, the fallback is today's five tabs with the small fixes from item 7, and the Messages empty screen pointing at Ask Cuna.

**On a desktop sidebar:** Ask Cuna · Browse · Saved · Inbox, then the Chats list with a small "new chat" pencil beside its heading, then Profile · Help at the bottom. Gone: Map, Alerts, "New chat" as a main item, and the small-print Neighborhoods and Market links.

**Signed out:** unchanged, plus the "could not find that page" screen.

**Keep in step when building:** the nav tests (`npm run test:design`), the tips that point at the Hidden tab and the Rent / Buy switch, the links in capabilities.js, and the welcome tour text that names the tabs.

### C2. Before and after copy

| # | Where | Before | After |
|---|---|---|---|
| 1 | Front page, label and headline | "MEET CUNA" / "Your AI home-finder for New York City" | No label. "Tell Cuna what you need. It searches New York for you." ("Your AI home-finder" stays as the browser tab title and the fixed line elsewhere.) |
| 2 | Front page, sentence under the headline | "Tell Cuna what you want in your own words. It searches its own listings and the web, makes it easy to tour a home on Cuna, and alerts you when a new match is posted." | "Budget, bedrooms, the train you take, to rent or to buy. Cuna checks its own listings and other sites. Cuna is new, so most of what you see today comes from other sites." |
| 3 | Front page, under the search box | Two lines, the first in bold: "Cuna is an AI and can be wrong. Check details before you rely on them." and a second line on what Cuna recommends | One plain line, as in the chat: "Cuna is an AI and can be wrong. It recommends homes from Cuna and the web." with "More" |
| 4 | Front page, "Why Cuna" (four icon columns) | Four titled columns, about 100 words | Heading "What you can count on" and four plain lines: "Every result links to where it came from." / "No tenant-paid broker fee on any Cuna listing, and every other fee is on the page." / "Agents and owners are checked against state license or city property records, and a person approves each one." / "Neighborhood numbers come from city records, and each says which." |
| 5 | Around web results in the chat | A yellow box with two paragraphs, plus a label on every card | One grey line under the group, using the existing wording: "Found on the web, not verified by Cuna. Confirm a home is real and available, and never send money before you've seen it." |
| 6 | Heading over the list of search pages | "Pages with many homes on other sites. Not one home, and not checked by Cuna." | "More to look through on other sites" |
| 7 | Empty Browse | "No rentals yet" / "New homes are on their way. In the meantime, get to know the neighborhoods." Main button "Explore neighborhoods" | "No rentals on Cuna yet" / "Cuna is new and agents are just starting to post. Ask Cuna and it will search other sites for you, or save a search to hear when one is posted here." Main button "Ask Cuna", second "Save a search" |
| 8 | End of the Browse list | "You have seen every home for now. New ones arrive every day." | "You have seen every home on Cuna for now. Ask Cuna to look on other sites." |
| 9 | Empty neighborhood, signed out | "No home here is on Cuna at the moment. Other neighborhoods have some." | "No home here is on Cuna at the moment." Button: "Ask Cuna to look in Astoria" |
| 10 | Out of questions, visitor | "You've used today's AI. It resets at midnight. Signing in gives you a larger daily allowance. Search and filters still work." Button "Sign in for more" | "You've used today's free questions. They reset at midnight. A free account gets a larger daily allowance." Button "Create a free account" |
| 11 | A listing that is gone | "This listing is no longer available" with one button, "Go to Cuna" | Same title. Buttons: "Find similar with Ask Cuna" and "See the neighborhood" |
| 12 | Header button, signed out | "Get started" | "Sign up free" |
| 13 | Sign-up page | "Create your account and meet Cuna, your AI home-finder." | "Free for renters and buyers. Takes a minute." |
| 14 | Tips | "Looking to rent or to buy? Switch here any time." / "Not for you? Open this menu..." | "Rent or Buy. Switch any time." / "Hide takes a home out of Browse. It's in this menu." |
| 15 | After a tour request | "The agent replies to you directly by email." Button "See saved homes" | "If the agent answers, it comes to your email." Button "See my requests" (once Round 2 item 7 exists) |

Notes on these:

- Row 1 is a new proposal. The first audit's headline ("Say what you need. Cuna finds the apartment.") was judged to promise too much and to leave out buyers.
- Row 5 keeps the pinned legal wording on purpose. It is quoted in Terms and Privacy and checked by a test.
- "Find the space where you belong" on /ask is not in this table. It is your positioning line, so removing it is your call (section E).

---

## D. Round 2 detail: subject lines and email bodies

These are proposals. The browser still sends only what the renter chose to share. Beds and rent-or-sale are facts about the listing, so adding them shares nothing new. Every email also gets a plain-text version.

### D1. Tour request, to the agent

**From:** Jane Roe via Cuna (hello@hellocuna.com)
**Subject, with times:** Tour request: 123 Main St #4B · Jane Roe · Tue, Dec 22, 6:00 PM (+2 more)
**Subject, no times:** Tour request: 123 Main St #4B · Jane Roe

> Jane Roe would like to see 123 Main St #4B (2 bed, $3,200/mo) in person.
>
> Times that work for Jane (New York time):
> Tue, Dec 22, 6:00 PM
> Wed, Dec 23, 12:30 PM
> Sat, Dec 26, 11:00 AM
>
> Jane's note: "..."
>
> About Jane (only what she chose to share): Moving in Feb 1, 2027 · One cat · Credit 720 to 779 · 917-555-0100
>
> Reply to this email to reach Jane directly. If this home is no longer available, a one-line reply saves you both time.
>
> See this lead on Cuna
>
> Sent by Cuna for Jane Roe. Cuna LLC, 433 Broadway, New York, NY 10013

With no times, the middle block reads: "Jane did not pick a time. Reply with two or three that work for you."

For a home for sale: "(2 bed, $850,000)" with no "/mo", and "buyer" wherever the email would say "renter".

### D2. Question, to the agent

**Subject:** Question about 123 Main St #4B from Jane Roe

> Jane Roe asked about 123 Main St #4B (2 bed, $3,200/mo):
>
> "..."
>
> Reply to this email to answer Jane directly.
>
> See this lead on Cuna
>
> Sent by Cuna for Jane Roe. Cuna LLC, 433 Broadway, New York, NY 10013

### D3. Confirmation, to the renter or buyer

Sent only after the agent's email went out.

**Subject:** Sent: your tour request for 123 Main St #4B

> Your tour request for 123 Main St #4B is with the agent.
>
> Times you offered (New York time): Tue, Dec 22, 6:00 PM · Wed, Dec 23, 12:30 PM · Sat, Dec 26, 11:00 AM
>
> What you shared: move-in date, pets, credit range, phone.
>
> Nothing is booked until the two of you agree on a time. If the agent answers, it comes to this email address.
>
> Confirm a home is real and available, and never send money before you've seen it.
>
> Cuna LLC, 433 Broadway, New York, NY 10013

Once Round 2 item 8 exists, add: "No answer in two days? Cuna will check in with you."

### D4. Message, to the agent (a listing on Cuna)

**Subject today:** New lead from Cuna: 2 bed at 123 Main St #4B
**Proposed subject:** Jane Roe about 2 bed at 123 Main St #4B (the same for the whole conversation, so the emails still thread)

> Jane Roe wrote about 2 bed at 123 Main St #4B ($3,200/mo):
>
> "..."
>
> [Reply on Cuna]
>
> Reply to this email, or answer on Cuna.
>
> (footer and unsubscribe link unchanged)

The current subject was specified in an earlier round, so this is your call.

**The draft the renter sees in the message box** (editable, built only from sharing switches that are on):

> Hi, I'm Jane. Is the 2 bed at 123 Main St still available? I'm looking to move Feb 1, have one cat, and could see it this week.

### D5. First email to an agent found on the web (switched off today)

**Subject today:** New lead from Cuna: 2 bed at Astoria
**Proposed subject:** Question about your 2 bed listing in Astoria

> Jane found your 2 bed in Astoria on [site] and asked Cuna, a New York home-search service, to pass this on:
>
> "..."
>
> View the listing on [site]
>
> Reply to this email to answer Jane. Your reply goes to her through Cuna. Her address is not shared.
>
> (footer unchanged: why you got this, "Don't email me again", postal address)

The line inviting the agent to post free on Cuna comes out of the first email. It shows only after the agent has replied. Reason: to a stranger, "New lead" plus a sign-up pitch looks like vendor spam, and the feature pauses itself at 3 complaints. This reverses your decision 4.5, so it is yours to make.

### D6. Follow-ups (new, Round 2 item 8)

**To the agent, after 24 hours with leads still marked New**
**Subject:** 2 people are waiting to hear from you on Cuna

> These requests have had no answer yet:
>
> Jane Roe · tour request · 123 Main St #4B · sent Tue, Dec 15
> Sam Lee · question · 123 Main St #4B · sent Wed, Dec 16
>
> See your leads on Cuna
>
> If a home is no longer available, mark it Rented or Off-market and the requests stop.

**To the renter or buyer, after 48 quiet hours**
**Subject:** No answer yet on 123 Main St #4B

> The agent has not answered your tour request from Tue, Dec 15.
>
> You can reply to your original request to nudge them, or ask Cuna to find similar homes.
>
> [Find similar homes]

The follow-up wording never promises that an agent will reply.

---

## E. Things only you can do or decide

| # | What | Recommendation |
|---|---|---|
| 1 | Check in Vercel whether `INQUIRY_TEST_RECIPIENT` is set in Production. If it is, every lead email goes to you and no agent gets one. (Not checked by anyone; the project notes disagree with each other.) | Do this first. Two minutes. Remove it once a real sending domain is verified |
| 2 | Allow the lead email file to read the database, so it can check who is sending. This changes a written project rule. | Yes. It is the only full fix for the open door |
| 3 | Run the SQL that hides agent phone and email from the public (written for you when Round 2 item 2 is built). | Yes. Phone now, email after item 2 above is live |
| 4 | The 4-tab phone layout with one Inbox, which removes the bell. | Yes, but after the small fixes. Fallback is five tabs |
| 5 | Keep a visitor's chat for a short time so it survives sign-up. Needs one changed sentence in Privacy. | Yes |
| 6 | "Find the space where you belong" on /ask. | Keep the line for marketing. On /ask use "Where would you like to live?", which is already in the code |
| 7 | Front page headline (C2 row 1). | Take the proposed one, or write your own. It should name what the renter gets and not promise listings Cuna lacks |
| 8 | Visitor daily allowance and the site-wide daily cap. | Raise both together before any marketing. The cost is yours to set |
| 9 | Paid database plan, so it never pauses. | Yes, before App Store review and before marketing |
| 10 | First email to outside agents: plain subject and no sign-up line (D5). Reverses your decision 4.5. | Yes. Then run script 57 when Round 2 items 1 and 3 are done |
| 11 | Should a rented, sold or off-market home still take tour requests? It was deliberate. Agents will read them as junk leads. | Stop tour requests on Rented, Sold and De-listed. Keep "Ask a question" |
| 12 | Feed import questions (NJ-5), and whether the unused stub keeps its route slot. | Answer them. This is the supply fix. Until it is built, free the slot for the approval emails |
| 13 | How fast you will approve agents, and whether to promise it on screen. | "Usually within one business day", only if you will keep to it |
| 14 | Check `SAVED_SEARCH_EMAILS_ENABLED` in Production. (Not checked.) | On, or the alert a renter signs up for stays silent |
| 15 | Apple: Individual or Organization, pay the fee, send the Team ID, install Xcode, run script 58 and set the delete-account flag, make three demo accounts (none admin). | Start enrollment now. It can take days and blocks nothing else |
| 16 | iPhone only, or iPad too, for version 1. | iPhone only |
| 17 | Google sign-in (NJ-6). | Yes for the website. Hidden inside the iPhone app |
| 18 | One of your own photos of a New York block for the front page. | Yes. Your own photo avoids any licensing question |
| 19 | Terms: promise that reports are reviewed within 24 hours. | Only promise it if you will do it |
| 20 | Keep or remove the classic quiz. | Keep it only if you want it. If kept, give it one visible link on Neighborhoods |

Also yours as always: every merge, every push that deploys, every Run in the SQL editor.

---

## F. What not to change

**Rules that are fixed**

- Fair housing: no rating of areas or people. The lines that decline and offer something useful instead stay as they are.
- FARE Act: no tenant-paid broker fee, anywhere. The three fee fields and the running "total due at signing" stay.
- Cuna is never called a broker or an agent. It is "Cuna", "your AI home-finder".
- Renter privacy: the four sharing switches, the snapshot of what was shared, and the "What the agent will see" panel built from the very thing that is sent.
- 12 server route files at most.
- Do not loosen any check to raise a number: the web-card checks, the price check, the fair housing scan, the contact check for outside agents.

**Things that are good as they are**

- The signed-in tour request: 3 taps, saved before the email, and honest when the email fails ("saved, email not sent").
- The front page input being the real chat, with no account needed.
- Honesty about web results: the "From the web" label, the dashed card, no invented price, "Date not shown". Only the stacked wording around the cards gets cut.
- Nothing is saved or sent until the person taps Confirm or Send.
- The Help answers (net effective rent, the FARE Act, the deposit cap). They are the best writing on the site. Use that voice as the model.
- The example questions ("2 bed under $4,000 near the L", "Which neighborhoods have the G train?"). Real and local. Only swap the first one on the front page until it returns something.
- Cuna's answer rules: two to five sentences, answer first, no headings, tables or emojis.
- One file for all navigation (src/lib/nav.js), one listing page, one listing card, one tour form.
- The shared back rule, and sign-in returning you to the page you were on.
- Empty screens that say what to do next, and "did not load" kept apart from "nothing here".
- Rent / Buy in the Browse header. Browse keeping your place when you come back from a listing.
- The message emails' structure: the person's name as sender, the relay reply address, one email per burst, threading, one-click unsubscribe, built from saved rows.
- The outside-agent safeguards: the confirmation card, the permanent "do not contact" link, the automatic pause on bounces and complaints.
- The posting form: one page, errors next to the field, a failed save keeps what was typed.
- Admin approval staying a person's click. No admin screen that reads message text.
- `esc()` in every email.
- The account deletion order (files first, the account last).
- The iPhone link rules (ios/Cuna/LinkPolicy.swift) and the privacy manifest.
- The live demand counts on /for-brokers, hidden when a group is under 3.
- The sand and terracotta colours and the two fonts. They are not what makes the site look machine-made. The page skeleton is.

**Things the audits looked for and did not find, so no time should go there**

- Buzzwords ("seamless", "unlock", "dream home"): none.
- Soft gradients: 4 on the whole site.
- Capitalised feature names: none.

---

## G. How this plan was made

| Step | Done | Anything unexpected |
|---|---|---|
| Read six audits and six second reads | Done | No finding was judged wrong. Several were only partly right and are used in their corrected form |
| Spot-check the quoted wording against the code | Done | Current copy in C2 was read from the files. The company address in D is the one the other emails already use |
| Re-run tests and the build | Not done for this plan | The audits ran them: 599 of 603 tests pass, the build passes. The 4 failures are a date fault in one test file |
| Check Vercel settings, the live database, or a real iPhone | Not done | Nobody could. Items that rest on these say "not checked" |
| Writes | This one file only | Not committed. No other file, tab, Vercel or Supabase touched |

Limits to keep in mind: the word and style counts in the "looks AI" audit were not re-counted. Database rules were read from the saved SQL scripts, not from the live database. The application fee cap and Apple's exact rule wording come from memory and need confirming before anyone relies on them. Round 5 is thin because no audit covered marketing.
