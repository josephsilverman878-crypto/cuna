# Messaging agents of listings found on the web (stage 2)

**Status: on main since 630607c and mounted, switched off.** Every part is
in the app: the "Ask if it's still available" button on web link cards
(`src/components/chat/AgentContact.jsx`, drawn by `WebCards` in
`ChatCards.jsx`), outside conversations in `/inbox` (`Inbox.jsx`,
`OutsideThread.jsx`), the "Outside agents" tab in /admin (`Admin.jsx`) and
section 5B of Privacy and Terms (behind `OUTSIDE_ON`). Nothing shows because
it is behind `OUTSIDE_MESSAGING_ENABLED` (server) and
`VITE_OUTSIDE_MESSAGING_ENABLED` (browser), and it is waiting for
`57-outside-messaging.sql` to be applied. Replies by email are already on in
Production. Section 12 is the go-live list. Section 11 lists what is built
and where it differs from the design below. Section 8 still wants a lawyer's
read before the Production flag goes on.

Stage 1 (built, behind `MESSAGING_ENABLED`) lets a renter message the poster
of a listing that is on Cuna. Both people have a Cuna account.

Stage 2 is different in kind: the renter finds a listing through Ask Cuna's
web search, on another site, and wants to write to the agent named there.
That agent never signed up for Cuna. Cuna would be sending email, on a
renter's behalf, to a stranger. Everything below follows from taking that
seriously.

## 1. What it is, in one paragraph

On a web link card in Ask Cuna, the renter taps "Message the agent". Cuna
shows the agent's name and email address, the page it came from, and the
exact email that will be sent. The renter confirms. Cuna sends one email
from the leads subdomain with the renter's message and a reply address. If
the agent replies, the reply lands in the renter's Cuna inbox and the
conversation continues by email on the agent's side. If the agent never
replies, Cuna never writes to them again about that message.

## 2. Where an address may come from

Only from a page that names that agent. Concretely, all of these must hold:

- The address appears in the text of a page that Ask Cuna's web search
  returned **for this renter's question**, in the search provider's own
  result passage. Cuna does not fetch the page, crawl the site, or follow
  links to find a contact page. That is the rule the chat already follows
  (search results only, no page fetching) and it does not loosen here.
- The same passage names a person or a brokerage, and the address is
  presented there as that person's or brokerage's contact for the listing.
  An address in a footer, a "report a problem" link or a generic
  `info@portal.com` is not an agent's address.
- The address's domain is not the listing site's own domain. A relay address
  on a portal (`reply-123@portal.example`) belongs to that portal's
  messaging system, and using it would be using their product through the
  back door.
- The model never supplies an address. As with web link cards today, the
  server keeps an address only if it appears verbatim in that message's
  search results (the same check `webCards()` does for URLs).

**No scraping of listing sites.** No page fetching, no bulk collection, no
address book built from other sites, no guessing (`first.last@brokerage`),
no enrichment from data brokers. If the search passage has no address, the
feature is simply not offered for that listing and the renter gets the link
to the source page, as today.

Addresses are kept only once a renter has confirmed a send to them: the
address, the source URL, the passage it was read from, and the time. That
record is the answer to "where did you get my email".

## 3. What the renter sees before anything is sent

A confirmation card, built by the server, with:

- the agent's name and brokerage as the source page gives them;
- the address the email goes to;
- the source: site name and a link to the page, with the line "Cuna read
  this address on [site]. Check it before you send.";
- the full email, editable message included;
- what is shared: the renter's name and message. Not their email address
  (replies come through Cuna), not their phone, nothing from the sharing
  toggles;
- "This agent is not on Cuna. Cuna has not checked who they are." and the
  standing warning about money and financial details.

Nothing is sent until the renter taps Send on that card. The model can draw
the card; it cannot send. Same rule as every other chat action.

## 4. The email itself

- From: `Cuna <leads@leads.hellocuna.com>`. Reply-To: a signed
  per-conversation address, exactly as stage 1.
- Subject: `Question about [address or listing title]` — plain, no "lead",
  no urgency, no marketing. (This was the design. What is built is in
  section 11: since Part 3 the subject is "New lead: ...".)
- First lines say what this is: "[Renter first name] found your listing on
  [site] through Cuna, an apartment search service in New York, and asked us
  to pass this on." Then the message. Then "Reply to this email to answer
  [first name]."
- One link to a page explaining what Cuna is and why they got this email.
  No pitch to sign up in the first email.
- Footer: Cuna LLC, 433 Broadway, New York, NY 10013; "You got this because
  your address is on [source URL]"; and a one-tap "Don't email me again"
  link (see section 7).
- Plain text and simple HTML. No tracking pixel, no link tracking.

## 5. Deliverability and bounces

- Before the first send to an address: syntax check, an MX lookup on the
  domain, and a check against the do-not-contact list. No "verification"
  service that probes mailboxes.
- Volume limits, per renter and overall: a renter may start at most 5 web
  conversations a day; one message per listing until the agent replies; a
  global daily cap (start at 50) that pauses the feature when reached. One
  agent address receives at most 3 first-contact emails a week across all
  renters, so a popular agent is not flooded.
- A hard bounce puts the address on the do-not-contact list with reason
  `bounced`, tells the renter "That address did not work", and is never
  retried. Soft bounces are retried by the provider and then treated as
  hard.
- A spam complaint (`email.complained`) puts the address on the list with
  reason `complaint`, permanently.
- Watch the numbers: bounce rate over 2% or complaint rate over 0.1% in any
  week switches the feature off automatically until a person looks. The
  leads subdomain is separate from hellocuna.com precisely so that trouble
  here cannot hurt sign-in and alert email.

## 6. A first reply confirms the address

Until the agent replies, the conversation is "unconfirmed": the renter sees
"Sent. Waiting for an answer." and cannot send a second message.

When a reply arrives at the signed reply address from the address the email
was sent to, the address is confirmed for that conversation: the reply
shows in the renter's inbox, and the renter can answer. From then on it is
an ordinary conversation with one side on email.

A reply from a different address (a colleague, a shared inbox) is held, not
shown: the renter sees "A reply came from a different address
([address]). Show it?" That keeps a stranger from joining a conversation by
guessing nothing, since the reply address is signed, while still coping
with how brokerages really answer mail.

Automatic replies (out of office) never confirm anything.

## 7. The do-not-contact list

One table, permanent, checked before every send:

- keyed by a hash of the lowercased address, plus a hash of the domain for
  whole-domain entries, so the list can be checked without Cuna keeping a
  readable list of people who asked to be left alone;
- reasons: `asked` (tapped the link or wrote to us), `bounced`,
  `complaint`, `admin`;
- "Don't email me again" is one tap, no sign-in, no confirmation email, and
  takes effect at once;
- an entry is never removed by the system. Only the person themself can
  lift it, by writing from that address;
- a brokerage can ask for its whole domain to be listed;
- the renter is told "This agent has asked not to be contacted through
  Cuna" and gets the link to the source page instead.

## 8. Anti-spam requirements for email to people who never signed up

This is the part to put in front of a lawyer before any build. The design
above is meant to meet these; it is not legal advice.

- **CAN-SPAM (US).** A renter's question about a specific listing is
  arguably a transactional or relationship message rather than a commercial
  one, but Cuna should not rely on that. The design therefore meets the
  commercial-email rules anyway: accurate From and subject, a physical
  postal address, a clear opt-out that works for at least 30 days and is
  honoured within 10 business days (here: at once), no opt-out fee or
  sign-in, and no selling or sharing of addresses.
- **No harvesting.** CAN-SPAM treats address harvesting and dictionary
  attacks as aggravating. Section 2 exists so that Cuna is never doing
  either: one address, read from one search passage, used for one message a
  person asked to send.
- **The other sites' terms.** Listing portals forbid scraping and often
  forbid using contact details from their pages for anything but contacting
  about that listing. Cuna does not fetch their pages; it uses the address
  only to pass on a question about that listing. That should be checked
  site by site, and any site that objects goes on a per-site block list.
- **New York and fair housing.** The email passes on the renter's own
  words. It goes through the same fair-housing scan as the rest of the
  chat. Cuna does not describe the renter, and adds nothing about them.
- **Canada and the EU.** CASL and GDPR/ePrivacy are stricter than
  CAN-SPAM. Stage 2 is New York listings and US agents only. An address on
  a non-US domain, or a listing outside New York, does not get the feature.
- **Sender reputation rules.** Gmail and Yahoo require SPF, DKIM and DMARC
  alignment, one-click unsubscribe headers, and a complaint rate under
  0.3%. The leads subdomain set-up for stage 1 already provides the first
  three.
- **Records.** For every send: who asked, when, the source URL and passage,
  the address hash, and the outcome. Kept so any "why did you email me" can
  be answered exactly.

## 9. What would have to exist

- `web_contacts` (address, source URL, passage, first used) and
  `do_not_contact` (hashes, reason, date), both service-role only.
- Conversations with no poster account: `conversations.poster_id` is
  `not null` today, so stage 2 needs either a nullable poster with a
  `web_contact_id`, or a separate `web_conversations` table. A separate
  table is safer: stage 1's RLS stays exactly as it is.
- A new card type in the chat, built by the server, kept only when the
  address is in that message's search results.
- The inbound route already handles signed reply addresses; it would need
  the "first reply confirms" and "different address is held" rules.
- An admin view of counts only: sends, replies, bounces, complaints,
  do-not-contact entries by reason. No message text, as everywhere else.
- Its own flag, off everywhere, and its own daily cap.

## 10. Open questions for Joseph

1. Is the first email allowed to mention that the agent can list on Cuna
   for free? Recommendation: no, not in the first email. A reply is worth
   more than a pitch, and a pitch turns a renter's question into marketing.
2. Should an agent who replies be invited to claim a Cuna account
   afterwards (in the app, or in a later email)? Recommendation: only on a
   page they reach by their own click.
3. Lawyer review of section 8 before any build.

## 11. What is built (launch round, phase 4)

Everything in sections 1 to 7 is built, with these choices where the design
left room.

**Switch.** `outsideOn()` in `api/_outside.js` is true only when
`OUTSIDE_MESSAGING_ENABLED=true` AND messaging, replies by email
(`MESSAGING_REPLY_BY_EMAIL`, `MESSAGING_INBOUND_DOMAIN`,
`RESEND_WEBHOOK_SECRET`), the chat, web search and the service-role key are
all set. Without replies by email an agent's answer, a bounce and a spam
complaint could not come back, so the feature stays off.

**No new route.** The lookup is `POST /api/chat { action: 'agent_contact' }`,
sending and the stop link are on `/api/messages`, replies, bounces and
complaints arrive at `/api/inbound-email`. `api/` still holds 12 route files.

**Finding the address** (`api/_chat-contact.js`, `verifyContact()` in
`api/_outside.js`). Two web searches, results only, no page fetching. The
first learns who advertises the home. The second looks for that agent's own
page and is told to leave listing portals out. An address is kept only when
it stands, letter for letter, in a passage the answer cites, from a page the
search returned, that is not a listing portal, a directory, a data site, a
social network or a shared site-builder domain, and that is on the website
of the brokerage named in the listing's own passage or on the agent's own
website (`personalSource()`, since 2026-12-29; firms whose domain does not
spell their name are the short list `KNOWN_FIRM_SITES`), when that same passage (with
its page title) names the agent as adjacent words, when the address is
theirs and not a colleague's on the same page (`addressBelongsTo()`: the part
before the @ holds their first or last name, or starts with one of their
initials and stands within 200 characters of the name with no other address
between; never an address named after someone or something else in the
passage), and when the agent is named on the listing. Never a pattern, never a shared mailbox (info@, leasing@),
never a portal relay address, only US-style domains. Each lookup uses the
person's daily AI allowance and logs one `ai_usage` row, feature
`agent_contact`, counts and cost only.

**Confirmation card** (`src/components/chat/AgentContact.jsx`). Name,
brokerage, the address, the page it came from (linked), the listing, the
exact message (editable), what is shared. Nothing is sent before Send. The
server sends only for a card whose token it made: the token covers the link
and the labels (price, bedrooms, area, rent or sale) and runs out after 7
days, and the site names are always worked out from the links. Not
found: the card says so, keeps "View on [site]" and offers an alert for a
similar home on Cuna through the usual saved-search card.

**The email** (`renderOutsideLeadEmail()`). From "[Renter name] via Cuna" at
the leads subdomain, subject "New lead: [beds] in [area] from [first name]",
a small label "New lead through Cuna", a card (From, Home with where it was
seen and a link to the listing, Message), ONE filled button "Reply to [first
name]" that opens a new email to the agent's own relay address, "Or just
reply to this email. It reaches [first name] through Cuna, without
attachments.", then the small print: one line saying
Cuna passed this on at no cost to either side and is not that person's agent
or broker, "Don't email me again" as a plain underlined link, the postal
address. A home the person typed in says "A home at [address]" and has no
link. The renter's email address is never in it.

History: on 2026-12-17 the invitation to post on Cuna and the word "lead"
were taken OUT of this email (to a stranger, "New lead" plus a sign-up line
reads as vendor mail). Part 3 (2026-12-25) puts a lead layout and, behind
its own switch, one pitch line and one button back, on the owner's call. If
bounces, spam complaints or the reply rate get worse after the switch goes
on, this is the first thing to look at: `OUTSIDE_CLAIM_ENABLED=false` takes
the pitch and the button out again without touching anything else.

**"Add your photos" (Part 3, behind `OUTSIDE_CLAIM_ENABLED` and
`VITE_OUTSIDE_CLAIM_ENABLED`, script `69-claim-listing.sql`).** The first
email, and only the first, may carry "Want more leads like this? Post your
listings free of charge. Cuna markets them, sends you the leads and keeps
your pipeline organized in one Inbox." and an outlined button "Add your
photos to this listing on Cuna". The button's link holds a signed token
tied to that agent and that conversation, good for 14 days, usable once;
the database keeps only its hash (`outside_claims`). The token is after a
`#` in the link, so it reaches no server log; Resend click tracking must
stay off. Only an account whose confirmed email address is the one the lead
was sent to, or one at the same firm (never a shared free-mail domain), can
finish it, and a link held by an agent who has asked not to be contacted
stops working. It opens `/claim` (not indexed), which shows the
bedrooms, the area and rent or sale, and one button to the ordinary agent
sign-up. After the ordinary verification the post form opens with bedrooms
and rent or sale filled in and the note "Add the address, your photos and
your description."; the agent also ticks "I am authorized to advertise this
home". When that listing is live the server records which conversation it
was about (`claim_finish`, which refuses an unverified poster, a listing
that is not the caller's own or not active, and a link that is used or too
old), and the renter's conversation shows "This home is now on Cuna". Cuna
copies nothing from the other site. The do-not-contact list and the pause
work exactly as before: an agent who may not be emailed gets no email, so no
button. /admin shows three counts. The rules are in CLAUDE.md, "Add your
photos"; the policy draft is `docs/claim-listing-policy.md`.

**Limits, all in the database** (`57-outside-messaging.sql`): one first
message per renter per agent per listing link; 5 emails to outside agents
per renter per New York day, first ones and later ones together; a site-wide
daily cap on first messages (`OUTSIDE_DAILY_CAP`, default 50,
passed in by the server); 3 first messages a week to one agent
(`OUTSIDE_AGENT_WEEKLY`); no second message until the agent
replies; a sender needs a confirmed email address.

**Do not contact.** The link in every email (`/api/messages?oa=...&t=...`)
is signed with `api/_links.js` and is answered before any flag is read, so
it works with everything off. A mail app's one-click POST acts at once;
opening the link shows a one-button page. The list holds hashes of an
address or a whole domain, is permanent, and is checked inside the database
function that sends. An admin can add an address or a domain in /admin.

**Bounces and complaints.** A permanent bounce marks the address and it is
never written to again. A spam complaint puts it on the do-not-contact
list. The feature pauses itself when bounces pass 4% or complaints pass
0.08% of the last 100 emails sent (`OUTSIDE_PAUSE_BOUNCE_RATE`,
`OUTSIDE_PAUSE_COMPLAINT_RATE`), once 20 have gone out, or at 3 complaints
at any count. The pause is a row in `outside_state` that only an admin
clears (`admin_outside_resume()`), from /admin.

**Replies.** A reply from the address Cuna wrote to confirms it; a confirmed
address is reused with no new search. A reply from a colleague at the same
firm is delivered but confirms nothing. A reply from any other address is
kept back until the renter taps Show. Automatic replies are ignored.
Later emails in a conversation use the stage 1 batching and threading
(`queueNotification()` with two hooks).

**When a send goes wrong.** If the email provider refuses the first email,
nothing was sent: the conversation is removed and the renter can try again
(the agent's row is kept, so a stop link always finds its agent). If the
provider does not answer at all, Cuna cannot know whether the email went
out: everything is kept, the send is marked `failed` / `unconfirmed`, the
renter is told exactly that, and the same message cannot be sent twice. A
follow-up that no email carried is shown as such in the thread, with a "Try
again" button. A bounce or complaint that cannot be recorded makes the
webhook answer 500, so the provider delivers it again.

**Off means off.** With `OUTSIDE_MESSAGING_ENABLED` off (or anything
`outsideOn()` needs missing), no email goes to an outside agent or to a
renter about an outside conversation, by any path. A renter's reply by email
is not taken (they get the usual short note). An agent's reply is still
saved and shows when the feature is back on. The stop link, bounces and
complaints keep working with every flag off. An email already handed to the
provider for a later time (at most five minutes ahead) still goes.

**Testing without emailing anyone.** Outside Production mail goes only to
`INQUIRY_TEST_RECIPIENT`. In Production, `OUTSIDE_DRY_RUN_TO=<an inbox>`
sends every outside email there instead of to the agent. Such sends are
marked dry runs and count toward no limit and no rate.

**What stays unbuilt.** Phone numbers, text messages, contact forms on other
sites, and any contact taken from a listing portal.

**One button on a web card.** A web link card shows one button, "Ask if
it's still available" (the solid one; "View on [site]" stays outlined). The
agent's own answer is the only sign Cuna can give that a home on another
site is still available. The confirmation card opens with that question and
offers "Write your own message instead", which empties the box. The thread
(`OutsideThread.jsx`) has one status line taken from the messages
themselves: "Agent answered Dec 18" when the newest message is the agent's,
"Waiting for the agent" when it is the renter's (`agentStatusLine()` in
`src/lib/webCards.js`). It never says "Verified".

**How old a web card is.** `webCards()` reads only the dates the search
result already states (the card's "Listed ..." words and the result's page
date). A rental whose own listing date ("Listed", "Posted", "Added") is more
than 45 days old, or a sale more than 120, is not shown (counted as `gone`).
One that is that old only by an "Updated" date or the page's date is kept
and shown after the rest. The card carries the day (`listed_on`,
`page_on`) and the app prints its age on the day it is read ("Listed 12
days ago"), so a card in an old saved chat looks its age. Nothing is
fetched for this.

**The lead email, second design (round 2026-12-29, behind `LEAD_EMAIL_V2`,
off).** `renderOutsideLeadEmail({ ..., v2: true })` builds the email from the
shared shell in `api/_lead-email.js`. Subject: `New lead from Cuna: 2 bed in
Astoria` (the area when there is no address, `2 bed at 350 W 42nd St` when
there is one). From the top: "[First name] is interested in [the home]", one
line of what they are looking for, where it was seen with the link, their
message, ONE filled button "Reply to [first name]" (the same `mailto:` to the
agent's signed relay address as before) and "Or just hit reply. Your answer
goes straight to them." Then the block "This renter found you through Cuna.
Post your listings free and get leads like this." with the outline button
"Post your Cuna free": the claim link in the first email when the claim
feature made one, `/for-brokers` otherwise ("This buyer" for a sale; a later
email does not know which, so it says the first name). The small print keeps
everything section 8 asks for and gains the why line: "You got this because
your email address is published on [source site] for inquiries about this
home, and [First name] asked Cuna to pass their message on." No picture and
no tracking pixel. With `LEAD_EMAIL_SHARE` also on, the looking-for line may
say the renter's move-in date, and only when their own "Share my move-in
date" switch is on; a budget is never shared. With `LEAD_EMAIL_V2` unset the
email is byte for byte the old one. Look at it before switching on:
`node scripts/preview-lead-email.mjs`.

### Round 2026-12-29 (broker leads), Part 2

**The brokerage's inquiries inbox (item 6).** Until this round every shared
mailbox was refused. The owner's rule is now "only an address the broker or
their brokerage publishes publicly for inquiries about that place", so ONE
kind is allowed: an inquiries inbox (`info@`, `contact@`, `contactus@`,
`hello@`, `office@`, `leasing@`, `sales@`, `rentals@`, `inquiries@`,
`inquiry@`, `enquiries@`, `listings@`; the exact name, so not `info2@` or
`info+tag@`). `verifyContact()` keeps it only when all of these hold, on top
of "letter for letter in a cited passage of a page the search returned" and
"never a portal's or Cuna's page":

1. the address is at the domain of the page it was read on
   (`info@examplerealty.com` on `www.examplerealty.com`; not a subdomain's
   address, not another firm's inbox quoted there), and that domain is not a
   free-mail domain or a site many people publish on (Wix, Facebook, LinkedIn
   and so on). `inboxProblem()`.
2. the cited passage itself names the listing's agent or the brokerage, as
   adjacent words. The page's title does not count, so a footer line under
   any title is refused.
3. the page is that brokerage's own website, decided by the DOMAIN the
   address is at (`firmOwnsPage()`), never by a title alone. The domain,
   without its ending, must be made only of the firm's words, in the order
   of its name, with trade words around them (`examplerealty`, `corcoran`
   for Corcoran Group, `brownharrisstevens`), and must hold a word that is
   the firm's own. Place and trade words are nobody's own ("Manhattan",
   "City", "Park", "Homes", "Living"), so "Manhattan Peak Group" is not
   `manhattanliving.com`, and a firm with no word of its own ("City
   Realty") never gets an inbox. A short form (`elliman.com`, or initials
   such as `bhsusa.com`) passes only when the page's title also names the
   firm, in its first or last part and alone there. Directories, data
   sites, franchise platforms and site builders (`DIRECTORY_HOSTS`:
   PropertyShark, RentCafe, LoopNet, kw.com and so on) are refused
   outright: their inbox is the site's, whoever the page is about. This
   stops an inbox on another firm's site ("Listing courtesy of ..."), on a
   directory page about the agent and on a building's own site.
   It needs a brokerage, so a lookup that found no brokerage gets no inbox.
4. the brokerage is the one named on the listing, in what the search
   returned for the listing's page or site. When the passage names only the
   agent, the agent must be tied to the listing as before. For a home the
   person typed in, their words are not evidence: either a page the search
   returned holds the street address they typed and names the firm, or
   they named the firm and an agent whose name stands on the firm's page
   the address was read on.
5. the name. An inbox is the firm's, so the agent's name is not what made
   it acceptable and the model's word for it is only a hint. The contact
   carries the agent's name only when the server read it itself, on the
   listing's page or site or on that firm's page. Otherwise it carries the
   brokerage's name, and the card and the saved agent row say the firm.

An address is read from its first character: the tail of a longer address
(`info@` inside `jose.info@` written with an accent) is not an address.

Points 3 to 5 are stricter than the rule as written. They cost some hits (a
firm whose domain is a nickname and whose page title does not name it, a
firm named only after a place) and are there because a wrong "found" sends
a renter's message to another firm.
Everything else is unchanged: `noreply@`, `press@`, `careers@`, `support@`
and the rest are refused, and so are a colleague's address, a pattern and a
relay address. The lookup still needs the agent's name: a listing that names
only a brokerage is "not found".

**Which rule, which source.** Every contact carries `rule` (`personal` or
`brokerage_inbox`) and `source_url`. The rule is worked out from the address
by `contactRule()`, the same way at the lookup, at send time and for a saved
agent, and is never read from a request. The page is saved as
`outside_agents.source_url` (script 57, nothing new). /admin shows no count
per rule: `admin_outside_stats()` is SQL and this part changed no SQL. Until
it does, this read-only query answers "which sources were used":

```sql
select case when split_part(email, '@', 1) in ('info','contact','contactus','hello','office','leasing','sales','rentals','inquiries','inquiry','enquiries','listings')
            then 'brokerage_inbox' else 'personal' end as rule,
       source_site, count(*)
  from public.outside_agents where email is not null group by 1, 2 order by 3 desc;
```

**The address is not shown and not sent to the browser (item 10).** The
lookup answers with the agent's name, brokerage, the page, the rule and
`ref`: the address sealed with a key only the server has (AES-256-GCM,
`sealAddress()` / `openAddress()`). The confirmation card shows the name,
the brokerage and the linked page; for an inbox it says "Your message goes to
the inquiries inbox [brokerage] publishes on [site]". The send hands `ref`
back; the server opens it and checks the proof against the opened address as
before. ONLY the sealed address is read: a plain `email` in the request is
ignored (a page that was open during the deploy looks the agent up again),
and an empty or too long message is answered before the contact is looked
at. Otherwise the send would answer yes or no to a guess at the hidden
address, with nothing sent or counted. The inbox list and the thread never
had the address. This replaces "the address the email
goes to" in section 3.

**No address found (item 7).** Nothing is sent. The card says so and its
main button is "Contact on the original site" (the listing's own page, new
tab, `rel="noopener noreferrer nofollow"`); "Get an alert" is the second,
outlined one. The button on the chat card becomes the same link, so a second
tap does not search again. A typed-in home with no page keeps today's text.

**No orphan email (item 8).** `tests/outside-no-orphan.test.mjs` walks every
file under `api/`: an agent's address can be read in three files, only
`api/_outside-store.js` of them can send, the first email is built from the
row the database saved and a later one from the renter's saved rows, and the
queue sends nothing when none is waiting. The behaviour is tested with the
fake store in `tests/outside-send.test.mjs` ("no orphan email").

**`OUTSIDE_DRY_RUN_TO` fails closed.** A value that is not one email address
used to be ignored, which sent real mail to real agents. Now it makes
`outsideOn()` false: no lookup, no first email, no later email, until the
value is fixed or removed.

**Policy sentences this makes stale** (Privacy 5B, Terms 5B and
docs/outside-messaging-policy.md; not edited in this branch): "The address
Cuna shows you comes from a public web page ... Check it before you send"
(no address is shown now), and any sentence that says only an agent's own
address is used (a brokerage's published inquiries inbox may be used).

### Round 2026-12-29 (broker leads), the daily email limit and tracking

Behind EMAIL_BUDGET_ENABLED (off) and sql/74-email-budget-and-tracking.sql
(not applied). With either missing, nothing here changes.

- A first email to an agent on a day that has reached the limit is held,
  not refused: the conversation and the message stay, and the renter reads
  "Your message is saved. Cuna emails it to the agent tomorrow morning".
  The send row stays `pending` with the reason `held`. It is not closed,
  because the limits of script 57 count rows that are pending or sent: a
  held first message counts toward the renter's 5 a day, the site-wide cap
  and the agent's 3 a week exactly as a sent one does. The next daily job
  sends it through queueOutsideNotification(), on that same row (still a
  `first`), so do not contact, the pause and the dry run are all applied
  again at that moment. It goes out with the claim link that was made for
  it the day before (worked out again from the claim row and checked
  against its saved hash; no second claim is made) and with "renter" or
  "buyer" from that row. Without a claim row it uses the first name.
- While the feature is paused, a held lead stays held and goes out after an
  admin clears the pause. It is dropped only for an agent who may never be
  written to (do not contact, a bounced address) or a closed conversation.
- A follow-up or a reply to the renter on a full day is held the same way.
- Dry-run emails count toward the day's limit (they are real emails).
- Tracking of the first email: delivered and opened come from the
  provider's webhook; replied is an agent message in the conversation;
  "Post your Cuna free" is counted when the claim page checks its link, or
  through the signed link /api/messages?lc=... to /for-brokers. /admin
  shows totals only.
- email_log never holds the agent's address, a name, a subject or any text.

**Policy sentences this makes stale** (not edited in this branch): the
privacy text does not yet say that Cuna records whether a lead email was
delivered, opened and whether its button was followed.

**The address rule and the policy.** See `docs/policy-draft-2026-12-29.md`
for every sentence of Privacy, Terms and docs/outside-messaging-policy.md
this round makes stale, with a proposed replacement. One point there is not
about wording: with `LEAD_EMAIL_V2` on, the pitch and "Post your Cuna free"
are in EVERY email to an outside agent, first and later, with or without
`OUTSIDE_CLAIM_ENABLED`. Section 4 ("No pitch to sign up in the first
email") and the claim round's "one pitch line, first email only, its own
switch" no longer describe the second design. Until the lawyer has read
that, keep `LEAD_EMAIL_V2` off while messaging outside agents is on.

## 12. Going live

Joseph's steps are marked J.

1. Take a fresh backup.
2. In a NEW SQL tab, paste `57-outside-messaging-test.sql` (it ends in
   rollback). J clicks Run. Expect every check to pass. This proves what
   each role can do under RLS and grants, not what the live app does
   through PostgREST. The role test was written on 2026-12-14; scripts 60,
   61, 63, 64, 65 and 67 have been applied since, so it must be run again
   against today's database.
3. J applies `57-outside-messaging.sql`, then runs
   `57-outside-messaging-verify.sql`.
4. J: upgrade Resend to a paid plan, or start with a small daily cap.
5. J: the lawyer's read of section 8, and the postal address in the footer.
6. In Vercel Production set `OUTSIDE_MESSAGING_ENABLED=true`,
   `VITE_OUTSIDE_MESSAGING_ENABLED=true`, `OUTSIDE_DRY_RUN_TO=<J's inbox>`
   and `OUTSIDE_DAILY_CAP=15` for the first weeks, then redeploy (VITE_
   flags are read at build time). Messaging, replies by email, the webhook
   secret, the chat, web search and the service-role key are already set.
7. Run the dry-run test, then remove `OUTSIDE_DRY_RUN_TO` and redeploy.
8. Smoke checks: "Ask if it's still available" shows on a web card (yes/no);
   /admin shows the Outside agents tab (yes/no); outside sends today (count).

**"Add your photos" goes on later, by itself, after steps 1 to 8.** In this
order (J marks Joseph's steps):

1. J: the lawyer's read of `docs/claim-listing-policy.md` (the pitch and the
   button in an email to someone who never signed up, and sections 5C).
2. A fresh backup.
3. In a NEW SQL tab, `69-claim-listing-test.sql` (ends in rollback). J
   clicks Run. Every line PASS. It proves what each role can do under RLS
   and grants and that the rules hold in the database, not what the live
   app does through PostgREST.
4. J applies `69-claim-listing.sql`, then runs `69-claim-listing-verify.sql`.
5. In Vercel Production set `OUTSIDE_CLAIM_ENABLED=true` and
   `VITE_OUTSIDE_CLAIM_ENABLED=true` with `OUTSIDE_DRY_RUN_TO=<J's inbox>`,
   redeploy, send one first message from a test renter account, and read
   the email in J's inbox: the pitch line and the button are there. Open
   the button's link: the page shows the bedrooms and the area.
6. Remove `OUTSIDE_DRY_RUN_TO`, redeploy, update "Last updated" on Privacy
   and Terms.
7. Smoke checks: /claim with no token says the link cannot be used
   (yes/no); /admin, Outside agents shows "Add your photos" (yes/no);
   links made (count).

Also before step 5: J checks in the Resend dashboard that click tracking and
open tracking are OFF for hellocuna.com and leads.hellocuna.com.

**Round 2026-12-29 goes on after that, one switch at a time.** The steps,
the SQL order for script 74 and a test with J's own inbox as the outside
broker are in `docs/round-2026-12-29.md`. In short: nothing of this round
needs script 74 except `EMAIL_BUDGET_ENABLED`; `LEAD_EMAIL_V2` and
`LEAD_EMAIL_SHARE` need no SQL; the brokerage inbox rule, the hidden
address, "Contact on the original site" and the fail-closed dry run have no
switch of their own and arrive with `OUTSIDE_MESSAGING_ENABLED`. Click
tracking at Resend stays OFF. Open tracking is J's decision (the "Opened"
number needs it; the policy draft, point 3, comes first).
