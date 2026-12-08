# Messaging agents of listings found on the web (stage 2)

**Status: design only. Nothing in this document is built, and nothing here
should be built without Joseph's go-ahead and a lawyer's read of section 8.**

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
  no urgency, no marketing.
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
