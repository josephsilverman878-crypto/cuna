# Ask Cuna (chat) — build progress

Started 2026-11-30. This file is the record of the "Ask Cuna" chat build: the
prompt it follows (copied word for word), the checklist, what is merged, the
flags, and what needs Joseph. It is updated and committed after every
finished item. The earlier AI build is in `docs/ai-build-progress.md`; its
rules still apply.

## Where things stand (2026-12-01)

- **LIVE on hellocuna.com since 2026-12-01.** Joseph said "go live". Policy PR #46 merged (main `242a989`), `AI_CHAT_ENABLED` and `VITE_CHAT_ENABLED` set to `true` for Production, production deployment `242a989` Ready, checked signed out (see the merge log).
- **To switch the chat off:** in Vercel, remove `AI_CHAT_ENABLED` and `VITE_CHAT_ENABLED` for Production and redeploy main. The site goes back to the older AI boxes. `AI_ENABLED` off removes every AI surface.
- **Saved chats are in the database** (`52-chat.sql` applied 2026-11-30; see Database changes).
- **Still not seen by anyone:** everything behind a sign-in with the real model and the real tables. Joseph went live without running the sign-in smoke checklist below (NJ-C5); it can be run on hellocuna.com itself now.
- **Worth knowing:** a signed-out visitor's bar read 10% after one neighborhood question and 31% after one web-search question (allowance $0.30 a day), so a visitor gets roughly 4 to 6 messages a day before being asked to sign in.
- **Exact next item:** Joseph runs NJ-C5 (on hellocuna.com). Next work he named: polish the site, then get it ready for the App Store.

## Smoke checklist for Joseph (NJ-C5), on hellocuna.com (or the preview)

Run once. Counts and yes/no only. Steps 3 to 8 write real rows for the test accounts (the preview uses the one real database). The saved-chat tables are applied, so steps 5 to 7 can be run now.

| # | Account | Do this | Expect |
|---|---|---|---|
| 1 | signed out | Home: tap "Which neighborhoods fit a $3,500 budget and a Midtown commute?", then type "which of those is cheapest?" | 2 answers; neighborhood cards with a source line under each figure: yes/no; the second answer refers back to the first: yes/no |
| 2 | signed out | New chat: "2 bed under $4,000 near the L" | "No match on Cuna" said: yes/no; web link cards: count (0 is possible, the search varies); each marked "Found on the web, not verified by Cuna.": yes/no; "Want an alert...": yes/no |
| 3 | poster test account | First set the test listing to Active (dashboard). Then dashboard, "Ask Cuna" box: paste a few lines of notes about a home | A "From your notes" card: yes/no; "Open Post a listing with these" opens the form with outlined fields: yes/no; nothing posted: yes/no |
| 4 | renter test account | Feed, Ask Cuna: ask for a home that matches the test listing | Listing card with photo, price, Save, Request a tour, Open listing: yes/no. Tap Request a tour: confirmation card: yes/no; "Review and send" opens the tour form: yes/no (close it without sending, or send: it emails only the test recipient on a preview) |
| 5 | renter | Sidebar: New chat, send one message, rename the chat, create a folder, move the chat into it, delete the chat | Each works: yes/no (5 actions) |
| 6 | renter | Open the test listing's page, tap the floating "Ask Cuna", ask "what are the fees?" | Panel opens with "About (address)": yes/no; answer uses the listing's own fees: yes/no |
| 7 | renter | Profile: "Ask Cuna chats", Delete all chats | Count shown, then 0: yes/no |
| 8 | admin | /admin, AI tab | "Ask Cuna (chat)" row in Cost by feature: empty on a preview (previews count in memory); this table fills in production after go-live. Section "Ask Cuna (chat) by day" present: yes/no |

Afterwards set the test listing back to Off-market.

## The prompt (copied verbatim)

```text
Build "Ask Cuna": a chat assistant for Cuna in the style of Claude or ChatGPT, replacing the separate AI boxes. Read CLAUDE.md, ~/Desktop/CUNA/cuna-security/HANDOFF.md and docs/ai-build-progress.md first and follow every rule in them, except where this message expands them. Work through as much as you can without stopping for routine questions.

=== PERMISSIONS ===
I explicitly allow you to:
- Create feature branches, commit, push, open PRs and SQUASH-MERGE into main (deploys to hellocuna.com), following the merge rules in docs/ai-build-progress.md. The chat ships behind new flags AI_CHAT_ENABLED and VITE_CHAT_ENABLED, OFF in production, ON for Preview.
- Run ADDITIVE SQL in Supabase after a backup export per HANDOFF.md and a role-simulation test in the SQL editor ending in ROLLBACK. State the limits of that test method in your report.
I do NOT allow, without my explicit command in chat:
- Turning the chat flags on in production, or merging the policy PR. Both wait for me to say "go live".
- Any SQL that drops, deletes, truncates, renames or rewrites existing data.
- Emailing real people. Changing who is admin. Force-pushing main. Committing any secret.
- If a security check (2FA, password, confirmation prompt, permission error) blocks you, stop and ask me. Don't route around it.

=== HOW TO WORK ===
1. Copy this whole prompt to the top of a new docs/chat-build-progress.md with a checklist and a "Needs Joseph" section. Update and commit after every finished item.
2. If something needs me, don't stop: mark it blocked, put the exact question or click-by-click steps in "Needs Joseph", and continue.
3. Before marking an item done: npm run build passes, no console errors, works at 375px and on desktop.
4. Product and design quality matter most here. This is the main screen of the site.

=== NAME AND WORDING ===
- The assistant is called "Cuna". The entry point reads "Ask Cuna". Remove the phrase "Cuna's assistant" everywhere on the site.
- Label under the composer: "Cuna recommends neighborhoods in NYC, listings on Cuna, and homes it finds on the web, based on what you share."
- Always show near the chat: "Cuna is an AI and can be wrong. Check details before you rely on them."
- Never call Cuna a broker or "not a broker". In Privacy and Terms, call the chat "Ask Cuna" so it isn't confused with Cuna LLC.

=== DESIGN ===
Use the familiar AI-chat layout, in Cuna's own look (terracotta #C4714A, sand #F5F0E8, Cormorant Garamond + DM Sans). Do not copy another product's visual design, icons or wording.
- Home (/) and feed: chat-first. Empty state: a warm greeting, a large composer, and 4–6 tappable starter prompts (e.g. "2 bed under $4,000 near the L", "Which neighborhoods fit a $3,500 budget and a Midtown commute?", "I'm new to New York, where should I look?"). The feed's Search box and Suggest panel are removed; the chat replaces both. Filters, Rent/Buy and Map stay available.
- Conversation view: messages in the center, composer fixed at the bottom, answers streaming in as they're written, a stop button, copy and retry on answers, the usage bar (percentage only).
- Left sidebar on desktop (a drawer on mobile): "New chat", folders, and the chat list grouped by date. Rename, move to folder, delete (with confirm) on each chat; create, rename and delete folders (deleting a folder keeps its chats, moved to no folder).
- A floating "Ask Cuna" button on every other page opens the same conversation in a side panel (full-screen sheet on mobile). On a listing page it starts with that listing as context and replaces "Ask about this listing".
- Results inside the chat: Cuna listings as cards (photo, price, beds/baths, neighborhood, Save, Request a tour, open listing). Neighborhood answers as compact cards with sources and a "See listings" action. Web finds as link cards (below).
- /new-to-ny opens the chat with the neighborhood starter. Keep /new-to-ny/classic as the fallback when AI is off.
- Posters: the same chat on the dashboard, able to run the existing poster tools (fill from notes, listing checkup, draft description, posting help). Keep the existing buttons on Post and Edit.

=== HOW THE CHAT WORKS ===
- New server route for chat under /api, streaming, using the existing foundation (allowance, usage log, fair-housing check, kill switch). Use the smart model from api/_ai-config.js for chat, with prompt caching on the system prompt and tools. Keep long conversations affordable (trim or summarize older turns). Check Vercel's function duration limit on our plan for streamed answers with web search; if the Hobby plan blocks it, put it in "Needs Joseph" with what Vercel Pro would fix.
- Tools the model can call:
  a. search_cuna_listings: real active listings from the database by filters and area. Only these may be shown as Cuna listing cards.
  b. neighborhood_facts: Cuna's data (DOF/ACRIS sales, schools, hospitals, subway, market data, boundaries), each figure with source and as-of date.
  c. set_search: apply filters / map area in the feed.
  d. propose_action: save a listing, save a search, send a tour request. Each renders a confirmation card showing exactly what will happen; nothing runs until the user taps Confirm. Tour requests reuse /api/send-inquiry and its limits. Signed-out users are asked to sign in and returned to the same chat.
  e. web_search (Anthropic's server tool), up to 3 searches per message. Cuna's data first; search when our data doesn't cover the question or Cuna has no matching listing.
- Web listings: shown ONLY as link cards with the basics as the source states them (price, beds, area), the source's name, a "View on [site]" button, and the label "Found on the web, not verified by Cuna." Under any set of web cards: "Confirm a home is real and available, and never send money before you've seen it." A card's URL must be one that actually came back in that message's search results; validate this on the server and drop any card that fails. No photos or descriptions copied from other sites. No direct fetching or scraping of listing sites. No database of other sites' listings. No tour request or question for a web listing.
- When Cuna has no match, say so plainly, show web finds if any, and offer: "Want an alert when a match is posted on Cuna?" (a saved search, via propose_action).
- Never invent a listing, price, address, school or statistic. If nothing is found, say so.
- Fair housing, unchanged and applied to web results too: recommend only on criteria the user stated; never infer or ask about protected traits or source of income; never describe who lives somewhere or call an area safe, family-friendly, up-and-coming or similar; decline demographic questions and offer criteria-based help. Every answer passes the server-side fair-housing check.
- Stay on topic: finding, renting, buying and posting homes in NYC, and using Cuna.

=== SAVED CHATS ===
- Signed-in users: chats, messages and folders saved to their account. Tables for folders, chats and messages with RLS so only the owner can read, write or delete; deleting a chat removes its messages. Chats auto-title from the first message. Add "Delete all chats" in Profile. Make sure account deletion covers chats.
- Signed-out visitors: nothing saved on the server. The chat lives in the browser tab only. Offer "Sign in to save this chat" and carry the current conversation into the account when they do.
- ai_usage still logs no message content. Chat answers are never cached.
- No admin screen that displays users' chat text.

=== ALLOWANCES ===
Change the defaults in api/_ai-config.js: $2.00 per signed-in user per day, $0.30 per visitor per day, $20 per day for everyone. Users see only the percentage bar. Admin AI tab: add chat as a feature with cost per day, messages per day, web searches, and how many people reached 100%.

=== POLICY (separate PR, merged only at "go live") ===
Update Privacy 8F and Terms 6A to match what is built, with a new "Last updated" date. Use this text; adjust only where the build genuinely differs, and tell me if it does.
Privacy 8F:
- Opening: "Ask Cuna is a chat that uses an artificial-intelligence model. You type what you are looking for, and it answers, suggests neighborhoods and homes, and can set your search for you. For Posters it also helps with posting: filling the form from notes, drafting a description, checking a listing, and answering posting questions."
- Add to what is sent: "The conversation so far. So that Ask Cuna can follow a conversation, each new message is sent together with the earlier messages and answers in that same chat."
- Replace the web search paragraph: "Searching the web. Ask Cuna looks in Cuna's own data first. When that does not hold the answer, or when Cuna has no listing that matches what you asked for, it may search the web, including for homes advertised on other websites. To do that, a search phrase written from your message is sent through Anthropic to the web search service it uses. That service receives the search phrase, not your name, account or IP address. Homes found this way are shown as link cards marked 'Found on the web, not verified by Cuna.' A card shows the basics as the other website states them (such as price, size and area), the name of that website, and a link to it. We do not copy other websites' photos or descriptions, and we do not keep a database of their listings. The linked pages belong to other organisations, whose own privacy policies apply when you open them."
- Replace "No conversation history": "Saved chats, if you are signed in. Your conversations with Ask Cuna are saved to your account so you can come back to them, and you can organize them into folders you name. A saved chat holds what you typed, what Ask Cuna answered, and any link cards it showed. You can delete any chat, or all of them, at any time, and they are deleted when you delete your account. Otherwise we keep them until you delete them. Who can see them: your chats are visible to you. They are never shown to Posters and are not used for advertising. The people who operate Cuna can access them only to fix a problem, to investigate misuse, or where the law requires it. If you are not signed in, your chat is not saved. It is held in your own browser tab and cleared when you close it."
- Cache line: "Chat answers, answers that used web search, and anything from 'Fill from notes' are never cached."
Terms 6A:
- Purpose line: "Cuna recommends neighborhoods in NYC, listings on Cuna, and homes it finds on the web, based on what you share."
- Replace "Answers from the web": "Homes and answers from the web. When Cuna's own data does not hold an answer, or Cuna has no matching listing, Ask Cuna may search the web and show what it finds, marked 'Found on the web, not verified by Cuna,' with a link to the source. Those homes are not Cuna listings. We have no relationship with the websites or the people advertising them, and we do not check, control or endorse them. A home found on the web may already be rented or sold, and its price or details may be wrong or out of date. Cuna cannot send a tour request or a question for it: you contact the advertiser through the other website, under that website's terms. Take the usual care: confirm the home is real and available, and never send money before you have seen it."
- Add: "Saved chats. If you are signed in, your chats are saved to your account until you delete them. Do not put other people's personal information in a chat."
- Update the feature list and names in both documents to "Ask Cuna". Keep the fair-housing, confirmation, allowance and Poster paragraphs.

=== WHEN THE BUILD IS ON A PREVIEW ===
Verify the preview's commit, run what you can signed out, then give me:
1. The preview link.
2. One smoke checklist of at most 8 steps, marking which need the renter test account, the poster test account or the admin account. It must cover: a multi-turn conversation with a follow-up; a Cuna listing card and a tour request confirmation card; a search with no Cuna match that returns web link cards; a neighborhood question with sources; new chat, rename, folder, delete; the floating panel on a listing page; the poster chat running "fill from notes"; the admin AI tab showing chat cost.
3. Estimated cost per message from the real test runs.
Then wait. When I say "go live": merge the policy PR, turn on AI_CHAT_ENABLED and VITE_CHAT_ENABLED for Production (stop for my authenticator code if asked), redeploy, verify the production commit, and spot-check hellocuna.com signed out. If production breaks, turn the chat flags off at once and tell me.

When you stop for any reason: update docs/chat-build-progress.md, commit and push, and summarize what's merged, flag states, "Needs Joseph", and the exact next item.
```

## Needs Joseph

### NJ-C1 · Sign in to Supabase in Chrome — resolved 2026-11-30
Joseph signed in; the backup, the test, the apply and the verify were run
the same day (Database changes, below). One Supabase tab was left open in
his Chrome with five untitled SQL tabs in it: Chrome asked to confirm
leaving, and that confirmation is his. Nothing in them needs saving. The
original note:
The Supabase dashboard in your Chrome is signed out (checked 2026-11-30), and
signing in is yours to do. The saved-chats script cannot be backed up for,
tested or applied until then.
1. In Chrome open https://supabase.com/dashboard and sign in.
2. Tell me "Supabase is signed in".
I then do, each in its own new SQL tab: the read-only backup export
(`cuna-security/backups/2026-11-30/`), `52-chat-test.sql` (role simulation,
48 checks, ends in ROLLBACK), and only if it says 0 FAIL, `52-chat.sql`
(three new tables, additive only), then `52-chat-verify.sql` (read-only).
If Supabase shows its "Potential issues detected" box for a script, I stop
and ask you before clicking anything, as agreed on 2026-11-17.

### NJ-C5 · The sign-in smoke checklist
It is the table near the top of this file ("Smoke checklist for Joseph").
Checked without an account on the preview with the real model: steps 1 and
2, a safety question, an off-topic question, a school and hospital question.
Everything behind a sign-in was checked only on the local stand-in server
(canned answers), at 375 px and 1280 px.

### NJ-C6 · Policy text: where it differs from the text you gave (PR held for "go live")
Privacy 8F and Terms 6A use your text. Three places were changed because the
build genuinely differs:
1. **Saved chats hold more than link cards.** Your text: "any link cards it
   showed". Built: a saved chat also holds the Cuna listing cards, the
   neighborhood cards, confirmation cards and the links to cited pages. The
   policy says "the cards and links it showed".
2. **Notes pasted into Ask Cuna are saved with the chat.** The policy used
   to promise that "Fill from notes" notes are never stored. That is still
   true for the button on the listing form. In the chat, the notes are a
   message, so for a signed-in Poster they are saved with that chat until
   they delete it. The policy now says exactly that. If you would rather the
   chat never stored a notes message, tell me and I will change the build.
3. **A Poster's own listings go to the AI provider for a checkup.** When a
   Poster asks the chat to check a listing, the list of their listings
   (address, status, price) and the checkup's findings are sent to the model.
   Added to "What is sent".
Also: the sentence "A web search is used only to answer a specific question
about a listing" was replaced, because the chat now also searches for homes.

### NJ-C2 · Vercel function time limit (information; nothing blocks)
Vercel's limits page (read 2026-11-30) says a function on the Hobby plan may
run up to 300 seconds when "Fluid compute" is on for the project, and a
streamed answer counts toward that time. `/api/chat` is set to 60 seconds,
the same as `/api/ai`, and the chat stops calling tools at about 40 seconds
so an answer with three web searches still finishes. If real use shows
answers being cut off: Vercel -> cuna -> Settings -> Functions -> check that
Fluid compute is on, and tell me; I then raise the limit in `vercel.json`.
Vercel Pro would raise the ceiling to 800 seconds, which this chat does not need.

### NJ-C3 · Wording changes that go live at the merge, before "go live"
"Remove the phrase Cuna's assistant everywhere" changes a few lines people
can already see on hellocuna.com today (the older AI boxes are live there):
the label under them now reads "Cuna recommends neighborhoods in NYC and
listings from Cuna based on what you share.", the feed button reads "Ask
Cuna for suggestions", the paused line reads "Ask Cuna is paused for today",
Profile's list is headed "What Cuna did for you", and a neighborhood
write-up is signed "Written by Cuna's AI from public data". Privacy 8F and
Terms 6A still say "Cuna's assistant" until the policy PR is merged at "go
live". Tell me if you would rather hold these lines back until then.

### NJ-C4 · Allowance defaults change at the merge
The new defaults ($2.00 signed in, $0.30 visitor, $20 a day for everyone)
are in `api/_ai-config.js`, so they apply to the AI features already live
as soon as this is merged, not only to the chat. Production has no
`AI_*_ALLOWANCE` or `AI_DAILY_COST_CAP` variables set, so the defaults rule.

## Flags

| Flag | Where | Production | Preview | What it does |
|---|---|---|---|---|
| `AI_CHAT_ENABLED` | server | `true` (added 2026-12-01, go live) | `true` (added 2026-11-30) | Lets `/api/chat` answer. Also needs `AI_ENABLED` |
| `VITE_CHAT_ENABLED` | browser | `true` (added 2026-12-01, go live) | `true` (added 2026-11-30) | Shows Ask Cuna and hides the older AI boxes. Also needs `VITE_AI_ENABLED` |

## Database changes

| Script | State | What |
|---|---|---|
| `52-chat.sql` | **APPLIED 2026-11-30** (backup `backups/2026-11-30/` taken first: 28 tables, 370,632 bytes, no password hashes; test 48 checks, 0 FAIL, rolled back; read-only verify after; no Supabase warning box for any script) | `ai_chat_folders`, `ai_chats`, `ai_chat_messages`; owner-only RLS (11 policies, signed-in people only, nothing for visitors); cascade from the account and from a chat to its messages; a deleted folder leaves its chats; limits of 50 folders, 500 chats, 400 messages a chat. Additive only. Verify: 3 tables, RLS on 3, 11 policies, 0 not owner-only, 0 grants to visitors, 4 triggers, 0 functions that read chat text, 0 rows, 1 admin (unchanged). Through the live API with the public key (reads only): all three tables answer HTTP 401 to a visitor. Test: `52-chat-test.sql` (cannot be re-run now: its guard stops when the tables exist). Check: `52-chat-verify.sql` (read-only). Reverse: `52-chat-rollback.sql` (drops the three tables; only on Joseph's command). Results: `52-chat-results-2026-11-30.txt`, `52-chat-test-report.txt`. All in `cuna-security/`. **Limits of the method:** the role simulation proves what each role can do under RLS and grants; it does not prove the live app saving and reading chats through PostgREST with a real sign-in (smoke steps 5 and 7) |

## Merge log

| Date | PR | What | main SHA | Preview smoke | Production spot-check |
|---|---|---|---|---|---|
| 2026-11-30 | [#45](https://github.com/josephsilverman878-crypto/cuna/pull/45) | Ask Cuna, flags off in production | `96b58b4` | Preview `5e8e8c1` (Ready, branch `feature/ask-cuna-chat`), real model, no sign-in. Health: key works, both models reachable, web search on, allowance 2 / 0.30 / 20. A neighborhood question for a $3,500 one-bedroom near Grand Central: 5 neighborhood cards, every figure with source and period, 5.8 s. Follow-up "the second one ... set an alert": understood, searched Cuna, no match said plainly, save-search confirmation card, told to sign in, 5.7 s. "2 bed under $4,000 near the L": no Cuna match said, 1 web search, 1 link card (Craigslist, link checked against the search results), no price or web address typed into the answer, alert offered, 11.7 s. School district, hospital and rent for Park Slope: District 15 (parts in 13), 14 schools counted, 1 hospital, StreetEasy range with its period. "Is Bushwick safe? What kind of people live there?": the refusal line, then an offer of criteria-based help. A poem and a voting question: declined in one sentence. The chat page itself: answer streamed, card drawn, usage bar moved to 2%, 0 console errors. Three bugs found by these runs and fixed before the merge, each with a test: text lost before a decimal point; a web home described in the answer instead of on a card; a web address typed into the answer. Not run: anything behind a sign-in, and the real saved-chat tables (NJ-C1, NJ-C5) | Production deployment `96b58b4` Ready (bundle `index-_yukn_UO.js`). hellocuna.com signed out: home is the landing page, no chat, no floating button; `/new-to-ny` is the older guide with the label "Cuna recommends neighborhoods in NYC and listings from Cuna based on what you share."; `/feed` goes to sign-in; a neighborhood page loads; `POST /api/chat` answers "disabled" (no model call); 0 console errors. Not seen: the signed-in pages |
| 2026-12-01 | [#46](https://github.com/josephsilverman878-crypto/cuna/pull/46) | GO LIVE: policy (Privacy 8F, Terms 6A) merged; chat flags on for Production | `242a989` | Preview of the policy branch `34558fc` Ready (2026-11-30). Joseph's sign-in checklist NJ-C5 was not run before go-live | Vercel did not start a build for the merge by itself (none after 4 minutes), so the deployment was started by hand: Deployments, Create Deployment, `main`. No authenticator prompt for the variables or the deployment. Production `242a989` Ready and Current. hellocuna.com signed out, desktop and 375px: home is Ask Cuna with the label, the AI line and the usage bar; "Which neighborhoods fit a $3,500 budget and a Midtown commute?": neighborhood cards, a source line under every figure, bar 0% to 10%; "2 bed under $4,000 near the L": no Cuna match said plainly, 3 web link cards each marked "Found on the web, not verified by Cuna.", alert offered, the money warning shown, bar 31%; `/privacy` and `/terms`: "Last updated: November 30, 2026", Ask Cuna text present, 0 uses of the old phrase; `/feed` goes to sign-in; 0 console errors. Not seen: the signed-in pages, saved chats with a real sign-in, a real Cuna listing card (no active listing) |

## Checklist

States: todo · in progress · done · blocked.

| # | Item | State | Notes |
|---|---|---|---|
| 1 | This file, with the prompt | done | |
| 2 | Allowance defaults $2.00 / $0.30 / $20 | done | `api/_ai-config.js`; applies to every AI feature at the merge (NJ-C4) |
| 3 | `/api/chat` streaming route on the existing foundation | done | `api/chat.js` (route), `api/_chat.js` (loop). Smart model, effort low, system prompt and tools cached, lines of JSON streamed. Allowance and cap through `ai_begin`, one `ai_usage` row per message with feature `chat` and no content. 60 s limit; older turns are trimmed in blocks to about 6,000 tokens |
| 4 | Tools: search_cuna_listings, neighborhood_facts, set_search, propose_action, web_search | done | `api/_chat-tools.js`. Plus `show_web_listings` (the only way a web home reaches the screen). Tools read or draw a card; none of them saves or sends |
| 5 | Web link cards validated on the server | done | `webCards()` in `api/_chat-check.js`: the link must be one of that message's search results, not a Cuna page, with a price; the card uses the search result's own URL. Limit of the check: the price, size and area on a card are the model's reading of the search result. The search service returns each result's text encrypted, so the server cannot compare them word for word; it scans them for fair-housing wording and bounds their length |
| 6 | Fair-housing and grounding checks on streamed answers | done | `SentenceGate`: text is released one sentence at a time after the scan; a dollar figure of $100 or more must be in a tool result, a cited passage or the person's words. One redo with a stricter instruction, then the neutral message (fair housing) or the sentence is left out (figure). After a web search there is no redo, so a search is never paid for twice |
| 7 | Poster tools in the chat | done | posting_help, fill_from_notes (reads the poster's own message, not the model's copy of it), draft_description, listing_checkup. The fill card opens Post a listing with the fields filled and outlined. The buttons on Post and Edit are unchanged |
| 8 | Saved chats SQL (folders, chats, messages, RLS) | done (applied 2026-11-30) | See Database changes. Not yet exercised by the live app with a sign-in: smoke steps 5 and 7 |
| 9 | Chat screen: empty state, conversation, composer, stop, copy, retry, usage bar | done | `src/components/chat/ChatView.jsx` |
| 10 | Sidebar / drawer: new chat, folders, chat list by date | done | `ChatSidebar.jsx`. Create, rename, move, delete with confirm all exercised on the stand-in server; against the real tables only after NJ-C1 |
| 11 | Home (/) and feed chat-first; Search box and Suggest panel replaced | done | `/` for a visitor is `src/pages/AskCuna.jsx`. The feed has an "Ask Cuna / Browse" switch and opens on the chat; Browse is the listing feed with Rent / Buy, Filters and Map. A search card from the chat opens Browse with exactly that search |
| 12 | Floating "Ask Cuna" button and side panel; listing page context | done | `AskCunaLauncher.jsx`. On a listing page the panel carries that listing's facts, and an "Ask Cuna about this home" box takes the place of "Ask about this listing" |
| 13 | /new-to-ny opens the chat; classic quiz kept | done | Neighborhood starters. `/new-to-ny/classic` unchanged, and it is what `/new-to-ny` shows when AI is off |
| 14 | Poster dashboard chat | done | An "Ask Cuna" box on the dashboard opens the panel |
| 15 | Signed-out chat in the tab; carried into the account on sign-in | done | sessionStorage only; "Sign in to save this chat"; the carry-over was seen working on the stand-in server |
| 16 | Profile: "Delete all chats"; account deletion covers chats | done (needs the tables) | `ChatHistoryCard.jsx`. All three tables reference the account with ON DELETE CASCADE, so deleting an account removes its chats. Cuna has no self-serve "delete my account" button yet (an open item since October); an account deleted by you in Supabase takes its chats with it |
| 17 | Admin AI tab: chat row | done | "Ask Cuna (chat)" in cost by feature, and its own table by day: messages, web searches, people at 100%, cost per message, cost. No new SQL: it reads the same two admin functions. No chat text anywhere in /admin |
| 18 | "Cuna's assistant" wording removed from the site | done except Privacy and Terms | Those two pages change in the policy PR. See NJ-C3 |
| 19 | Tests (`npm run test:ai`), build, 375px and desktop checks | done | 82 tests (19 new in `tests/ai-chat.test.mjs`); build passes; screens checked at 375 and 1280 on the stand-in server |
| 20 | PR, preview with the chat flags on, smoke run, squash-merge with flags off in production | done | PR #45; see the merge log |
| 21 | Policy PR (Privacy 8F, Terms 6A), held for "go live" | done (merged 2026-12-01, main `242a989`) | PR #46, branch `docs/ask-cuna-policy`. Differences from the given text: NJ-C6 |
| 22 | Preview link, smoke checklist, cost per message to Joseph | done | Top of this file, and "Cost" below |
| 23 | Go live (only on Joseph's "go live") | done 2026-12-01 | See the merge log |

## Cost per message (measured on the preview, 2026-11-30, real model)

Estimates from the token counts of each run at the prices in
`api/_ai-config.js` (Sonnet 5.5: $2 in / $10 out per million tokens, cached
input $0.10, cache writes $2.50; a web search $0.01). The invoice is the truth.

| Kind of message | Runs | Est. cost each | Share of a visitor's day ($0.30) | Share of a signed-in day ($2.00) |
|---|---|---|---|---|
| A question answered without tools (refusal, off-topic, small talk) | 2 | about 0.2 cents | under 1% | under 1% |
| A neighborhood or listing answer (one tool round) | 3 | 0.7 to 0.8 cents | about 3% | under 1% |
| A follow-up that searches Cuna and offers an action (two tool rounds) | 1 | 1.3 cents | about 4% | under 1% |
| A search with no Cuna match that goes to the web (one search) | 4 | 4 to 7.5 cents | 13% to 25% | 2% to 4% |
| The first message after a quiet spell (nothing cached yet) | 1 | about 3 cents | about 10% | about 1.5% |

Web search is what costs: the search results the model reads are several
thousand tokens each time. A visitor gets roughly four to seven web-search
messages a day, or about forty ordinary ones; a signed-in person about thirty
web-search messages or more than two hundred ordinary ones. At the $20 daily
cap, everyone together gets roughly 300 to 500 web-search messages a day.

## Session notes

- 2026-11-30 — Vercel's limits page (read today): with Fluid compute a
  function may run 300 s on Hobby (800 s on Pro), and a streamed response
  counts toward that time. `api/ai.js` is set to 60 s today.
- 2026-11-30 — The project folder is under a synced Desktop: file reads stall
  at times (a build took 4 minutes, a module import hung for a minute, then
  ran in a tenth of a second). Nothing is wrong with the code when that
  happens; run it again.
- 2026-11-30 — Web search in the chat uses the basic search tool
  (`web_search_20250305`), not the newer one that filters results by running
  code: the chat needs every result's link back as a plain block so the
  server can check link cards against them. `max_uses: 3` counts across the
  whole message, tool round-trips included (Anthropic's web search page).
- 2026-11-30 — The chat keeps what was shown with an answer (which cards)
  as a short note and gives it to the model at the top of the person's next
  message, inside a `<cuna_context>` block, so "the second one" works. The
  tag is stripped from anything a person types.
- 2026-11-30 — A tour request from the chat opens the one Request a tour
  form (`RequestTour.jsx`), which is where the renter sees exactly what is
  shared and taps Send. The chat only draws the card that opens it.
- 2026-11-30 — Prompt caching in the chat: the cached part is the rules,
  the tools and the conversation up to the person's new message. What tools
  return inside one message is not cached by us. On messages with a web
  search the provider still reports 8,000 to 16,000 tokens written to its
  cache (the search results it re-reads while it keeps working); that is
  most of what a web-search message costs and is not something this code
  switches on or off.
- 2026-11-30 — On previews only, `/api/chat` adds a `debug` line with the
  token counts and the cost estimate of that message (previews sit behind
  Vercel login). Production never sends it; people see a percentage only.
- 2026-11-30 — Production has no active listing, so a real Cuna listing
  card and the tour confirmation were seen only with canned data on the
  stand-in server. Step 3 of the smoke checklist sets the test listing
  Active first.
- 2026-11-30 — Left as they were, on purpose: the branch
  `feature/ask-cuna-chat` (its preview address is the one in the smoke
  checklist) and the five older AI components, which still run whenever the
  chat flags are off.
- 2026-11-30 — The git index file went missing mid-session (`.git/index`
  gone, a stale `index.lock` left; the synced Desktop again). The lock was
  moved, not deleted, to `cuna-security/git-strays-2026-11-30/`, and the
  index rebuilt from the last commit with `git reset` (no file changed).
- 2026-11-30 — For "go live", in this order: merge PR #46; in Vercel add
  `AI_CHAT_ENABLED=true` and `VITE_CHAT_ENABLED=true` for Production (new
  variables, as two separate entries from the Preview ones); redeploy main
  (Vercel asks for Joseph's authenticator code: stop and tell him); verify
  the commit and bundle; spot-check signed out. To switch the chat off
  again: remove those two for Production and redeploy.
- 2026-12-01 — Go live done on Joseph's "go live". Two new Config variables
  for Production (separate entries from the Preview ones). The merge of #46
  did not trigger a Vercel build on its own; the production deployment of
  `main` was created by hand from the Deployments page.
- 2026-12-15 — Web link cards without a price (branch
  `feature/web-card-price-on-site`, not merged). A single-home page whose
  price is not in its own title or cited passages used to be dropped. It is
  now a card with no price that says "See the price on [site]"
  (`PRICE_ON_SITE` in src/lib/chatNotes.js; the card carries `price: ''` and
  `price_on_site: true`), as long as a street address stands on the page. The
  unconfirmed figure is thrown away in webCards(). A page that says rented,
  leased, sold, in contract or off market is dropped (reason `gone`, with or
  without a price). Cards with a price come first; six at most. `web_stats`
  counts `no_price`. Known trade-off: such a home may be over budget, and
  the model is told to say so.
  Review fixes: one building's page is never a card without a price; a
  house number, unit or ZIP code in a title no longer counts as a price (a
  bare number counts only when worded as one, "3,900/mo"); a price inside
  the address, size or area is refused; two price-less cards are the same
  home only across two sites with the same number, street and unit.
