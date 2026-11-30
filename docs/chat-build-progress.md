# Ask Cuna (chat) — build progress

Started 2026-11-30. This file is the record of the "Ask Cuna" chat build: the
prompt it follows (copied word for word), the checklist, what is merged, the
flags, and what needs Joseph. It is updated and committed after every
finished item. The earlier AI build is in `docs/ai-build-progress.md`; its
rules still apply.

## Where things stand

- Branch `feature/ask-cuna-chat`, cut from main `8be4cbb`. The chat is built: server route, tools, checks, the chat screens, the side panel, the poster tools, the admin rows. `npm run test:ai` 82 pass, `npm run build` passes, every screen checked at 375 px and 1280 px on the local stand-in server (canned answers, no cost).
- Not merged yet. Chat flags: not set anywhere yet.
- **Blocked on Joseph:** the saved-chats tables (NJ-C1: Supabase sign-in). Until then a signed-in person can chat but the chat is not kept, and the sidebar says so.
- **Exact next item:** set the two chat flags for Preview in Vercel, push, open the PR, test the preview with the real model.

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

### NJ-C1 · Sign in to Supabase in Chrome (holds up: saved chats)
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
| `AI_CHAT_ENABLED` | server | not set (off) | not set yet | Lets `/api/chat` answer. Also needs `AI_ENABLED` |
| `VITE_CHAT_ENABLED` | browser | not set (off) | not set yet | Shows Ask Cuna and hides the older AI boxes. Also needs `VITE_AI_ENABLED` |

## Database changes

| Script | State | What |
|---|---|---|
| `52-chat.sql` | **written, NOT applied** (NJ-C1) | `ai_chat_folders`, `ai_chats`, `ai_chat_messages`; owner-only RLS (11 policies, signed-in people only, nothing for visitors); cascade from the account and from a chat to its messages; a deleted folder leaves its chats; limits of 50 folders, 500 chats, 400 messages a chat. Additive only. Test: `52-chat-test.sql`. Check: `52-chat-verify.sql`. Reverse: `52-chat-rollback.sql` (drops the three tables; only on Joseph's command). All in `cuna-security/` |

## Merge log

None yet.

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
| 8 | Saved chats SQL (folders, chats, messages, RLS) | blocked | Written: `cuna-security/52-chat.sql`, `52-chat-test.sql` (48 checks), `52-chat-verify.sql`, `52-chat-rollback.sql`. Not run: NJ-C1 |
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
| 20 | PR, preview with the chat flags on, smoke run, squash-merge with flags off in production | todo | |
| 21 | Policy PR (Privacy 8F, Terms 6A), held for "go live" | todo | |
| 22 | Preview link, smoke checklist, cost per message to Joseph | todo | |
| 23 | Go live (only on Joseph's "go live") | blocked | Waits for Joseph |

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
