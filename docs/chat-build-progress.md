# Ask Cuna (chat) — build progress

Started 2026-11-30. This file is the record of the "Ask Cuna" chat build: the
prompt it follows (copied word for word), the checklist, what is merged, the
flags, and what needs Joseph. It is updated and committed after every
finished item. The earlier AI build is in `docs/ai-build-progress.md`; its
rules still apply.

## Where things stand

- Branch `feature/ask-cuna-chat`, cut from main `8be4cbb`. Nothing merged yet.
- Chat flags `AI_CHAT_ENABLED` / `VITE_CHAT_ENABLED`: not set anywhere yet.
- **Exact next item:** see the first row in the checklist that is not "done".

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

Nothing yet.

## Flags

| Flag | Where | Production | Preview | What it does |
|---|---|---|---|---|
| `AI_CHAT_ENABLED` | server | not set (off) | not set yet | Lets `/api/chat` answer. Also needs `AI_ENABLED` |
| `VITE_CHAT_ENABLED` | browser | not set (off) | not set yet | Shows Ask Cuna and hides the older AI boxes. Also needs `VITE_AI_ENABLED` |

## Database changes

None yet.

## Merge log

None yet.

## Checklist

States: todo · in progress · done · blocked.

| # | Item | State | Notes |
|---|---|---|---|
| 1 | This file, with the prompt | done | |
| 2 | Allowance defaults $2.00 / $0.30 / $20 | todo | |
| 3 | `/api/chat` streaming route on the existing foundation | todo | |
| 4 | Tools: search_cuna_listings, neighborhood_facts, set_search, propose_action, web_search | todo | |
| 5 | Web link cards validated on the server | todo | |
| 6 | Fair-housing and grounding checks on streamed answers | todo | |
| 7 | Poster tools in the chat | todo | |
| 8 | Saved chats SQL (folders, chats, messages, RLS) | todo | |
| 9 | Chat screen: empty state, conversation, composer, stop, copy, retry, usage bar | todo | |
| 10 | Sidebar / drawer: new chat, folders, chat list by date | todo | |
| 11 | Home (/) and feed chat-first; Search box and Suggest panel replaced | todo | |
| 12 | Floating "Ask Cuna" button and side panel; listing page context | todo | |
| 13 | /new-to-ny opens the chat; classic quiz kept | todo | |
| 14 | Poster dashboard chat | todo | |
| 15 | Signed-out chat in the tab; carried into the account on sign-in | todo | |
| 16 | Profile: "Delete all chats"; account deletion covers chats | todo | |
| 17 | Admin AI tab: chat row | todo | |
| 18 | "Cuna's assistant" wording removed from the site | todo | |
| 19 | Tests (`npm run test:ai`), build, 375px and desktop checks | todo | |
| 20 | PR, preview with the chat flags on, smoke run, squash-merge with flags off in production | todo | |
| 21 | Policy PR (Privacy 8F, Terms 6A), held for "go live" | todo | |
| 22 | Preview link, smoke checklist, cost per message to Joseph | todo | |
| 23 | Go live (only on Joseph's "go live") | blocked | Waits for Joseph |

## Session notes

- 2026-11-30 — Vercel's limits page (read today): with Fluid compute a
  function may run 300 s on Hobby (800 s on Pro), and a streamed response
  counts toward that time. `api/ai.js` is set to 60 s today.
