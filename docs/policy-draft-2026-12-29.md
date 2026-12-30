# Policy text draft, round 2026-12-29 (broker leads)

**Status: edits 1, 2, 3, 5 and 6 were written into the pages on branch `chore/lead-email-policy` (2026-12-29), reworded after a check against the code and without the words about "opened"; that branch is merged only on the owner's word. Edit 4 (move-in date) is NOT written: `LEAD_EMAIL_SHARE` stays off. What follows is the original draft.** `src/pages/Privacy.jsx`,
`src/pages/Terms.jsx` and `docs/outside-messaging-policy.md` were NOT edited
in the build branch (`feature/broker-leads`). This file lists each sentence
the build makes stale and a plain-English replacement. The edits go on their
own branch and pull request, and a lawyer should read sections 5B, 5C and 11
before the switches below go on. Every "Now" sentence was read from the code
in this branch, not from memory.

Which switch makes which change necessary:

| # | What changed in the code | Switch | The policy edit must be live before |
|---|---|---|---|
| 1 | The agent's email address is no longer shown to the renter, or sent to the browser | none (part of messaging outside agents) | `OUTSIDE_MESSAGING_ENABLED` goes on |
| 2 | A brokerage's published inquiries inbox may be used | none (part of messaging outside agents) | `OUTSIDE_MESSAGING_ENABLED` goes on |
| 3 | Cuna records whether an email was delivered and opened, and whether "Post your Cuna free" was followed | `EMAIL_BUDGET_ENABLED` (and script 74) | `EMAIL_BUDGET_ENABLED` goes on |
| 4 | A message email may say the renter's move-in date | `LEAD_EMAIL_SHARE` (only with `LEAD_EMAIL_V2`) | `LEAD_EMAIL_SHARE` goes on |
| 5 | Every email to an outside agent carries "Post your listings free" and a button | `LEAD_EMAIL_V2` | `LEAD_EMAIL_V2` goes on while messaging outside agents is on |
| 6 | An email may go out the next morning when the day's limit is reached | `EMAIL_BUDGET_ENABLED` | `EMAIL_BUDGET_ENABLED` goes on |

Sections 5B exist on the pages only while `OUTSIDE_ON` is true, so edits 1
and 2 can be merged at any time: nobody sees them until that feature is on.
Edits 3, 4, 5 and 6 describe things that are off by default. Either merge
them worded as below ("where this is switched on"), or gate each sentence on
its own switch the way `DEL` and `OUTSIDE_ON` are used today. When any of
them goes live, update the "Last updated" date on both pages.

---

## 1. The agent's address is not shown to the renter

**Now in the code.** The confirmation card shows the agent's name, the
brokerage and the linked page the contact details came from. It shows no
address, and the server does not send the address to the browser (it goes
sealed, as `ref`). The card says "Open that page to check it is the right
agent before you send."

### Privacy 5B, first paragraph (also `docs/outside-messaging-policy.md`)

Today:

> Before anything is sent, Cuna shows you the agent's name, the address, the
> page it found the address on, and the exact message. Nothing is sent until
> you tap Send.

Proposed:

> Before anything is sent, Cuna shows you the agent's name, their brokerage,
> the page it found their contact details on, and the exact message. Cuna
> does not show you the agent's email address. Nothing is sent until you tap
> Send.

### Terms 5B, "Cuna has not checked the agent or the listing"

Today:

> The address Cuna shows you comes from a public web page and may be out of
> date. Check it before you send.

Proposed:

> The contact details Cuna uses come from a public web page and may be out
> of date. Cuna shows you that page. Open it and check it is the right agent
> before you send.

### `docs/outside-messaging-policy.md`, the optional help line

Today:

> Found a home on another site? Tap "Message agent" on its card and Cuna
> will look for the agent's email address and show you the message before
> anything is sent.

Proposed:

> Found a home on another site? Tap "Message agent" on its card. Cuna looks
> for a published way to email the agent and shows you who it found and the
> message before anything is sent.

---

## 2. A brokerage's published inquiries inbox may be used

**Now in the code.** Besides the agent's own work address, Cuna may use the
inquiries inbox a brokerage publishes on its own website (for example
`info@` or `leasing@` at the firm's own domain), and only when the page
names the listing's agent or that brokerage and the brokerage is the one
named on the listing. Other shared addresses (press, careers, support,
no-reply) are never used. For an inbox the card says "Your message goes to
the inquiries inbox [brokerage] publishes on [site]".

### Privacy 5B, first paragraph (also the policy doc)

Today:

> Cuna looks for that agent's published work email address using web search,
> on the agent's own page or their brokerage's website. Cuna does not take
> contact details from listing sites, and it never guesses an address.

Proposed:

> Cuna looks, using web search, for an email address that the agent or their
> brokerage publishes for inquiries: the agent's own work address, or the
> inquiries inbox the brokerage publishes on its own website. When it is the
> brokerage's inbox, Cuna tells you so before you send, and other people at
> that firm may read your message. Cuna does not take contact details from
> listing sites, and it never guesses an address.

### Privacy 5B, "What the agent receives"

Today:

> **What the agent receives.** Your name, your message, and a link to the
> listing you asked about. The agent does not receive your email address or
> your phone number.

Proposed (the bracketed sentence only if edit 4 goes live):

> **What the agent receives.** Your name, your message, and a link to the
> listing you asked about. [If your "Share my move-in date" switch is on,
> the email also says your move-in date.] The agent does not receive your
> email address, your phone number or your budget. When the message goes to
> a brokerage's inquiries inbox, whoever reads that inbox receives the same.

### Privacy 5B, "What Cuna keeps about the agent"

Today:

> **What Cuna keeps about the agent.** The agent's name, brokerage and work
> email address, the web page the address was found on, when it was found,
> and whether the agent has replied, the address has stopped working, or the
> agent has asked not to be contacted.

Proposed:

> **What Cuna keeps about the agent.** The agent's name and brokerage, the
> email address the message was sent to (the agent's own work address or
> their brokerage's inquiries inbox), the web page the address was found on,
> when it was found, and whether the agent has replied, the address has
> stopped working, or the agent has asked not to be contacted.

### Privacy 5B, "If you are an agent and Cuna emailed you"

Add one sentence after "A renter asked Cuna to pass on a question about a
home you advertise.":

> Cuna used an address that you or your brokerage publish for inquiries, and
> the email names the website it was read on.

(The code prints this in every email of the new design: "You got this
because your email address is published on [source site] for inquiries about
this home, and [First name] asked Cuna to pass their message on.")

---

## 3. What Cuna records about an email: delivered, opened, button followed

**Now in the code** (only with `EMAIL_BUDGET_ENABLED` on and script 74
applied). For every email Cuna's own code sends, one row is kept: what kind
of email it is, the id of the Cuna record it is about (a tour request, a
conversation, a listing or an account), whether it was sent, held or failed,
the New York day, the provider's id for the email, and the times the
provider reported it delivered and opened. For an email to an outside agent,
also the time "Post your Cuna free" was first followed. The row holds no
address, no subject and no text. Admins see totals only.

Two facts a lawyer should know:

- "Opened" is only reported if open tracking is switched on for the sending
  domain at Resend. That switch is Joseph's and is OFF today. Switched on,
  Resend adds its own invisible image to every email from that domain, to
  renters and agents alike. Cuna's own code adds no image. If the switch
  stays off, drop the words about opening from every sentence below.
- The record is tied to the Cuna record the email is about, so for a message
  or a tour request it can be tied back to the two people involved.

### Privacy 5, the paragraph that ends "Resend ... keeps delivery records for a limited time under its own terms"

Add after it:

> Where this is switched on, Cuna also keeps its own record of each email it
> sends: what kind of email it was, which request or conversation it was
> about, the day, and whether our email provider reported it delivered and
> opened. The record holds no email address and none of the email's words.
> We use it to stay inside our provider's daily sending limit and to count,
> in total, how many emails about homes reach the people they were meant for.

### Privacy 5A, add one point to the list (after "Bounces and complaints")

> **Delivery records.** Where this is switched on, we record whether an
> email about a message was delivered and opened, as described in Section 5.
> Whether the other person answered is counted from the conversation itself.

### Privacy 5B, "What Cuna keeps about you"

Today:

> Cuna also keeps a record of when each email was sent and whether it was
> delivered.

Proposed:

> Cuna also keeps a record of when each email was sent, whether it was
> delivered and opened, and whether the agent answered.

### Privacy 5B, "If you are an agent and Cuna emailed you"

Add:

> Cuna records whether the email reached you and was opened, and whether
> the "Post your Cuna free" button in it was followed. It records these as
> times next to the conversation, not next to your address. The button's
> link goes to Cuna's own website; no other company's link tracking is used.

### Privacy 10, "We set no cookies of our own and use no analytics or advertising trackers."

This sentence is about the website and stays true of it. Add one sentence,
only if open tracking is switched on at Resend:

> Emails are different in one respect: where open tracking is switched on,
> an email from Cuna carries a small invisible image from our email provider
> that tells us the email was opened (Sections 5, 5A and 5B). Your mail app
> can block it.

### Privacy, the list of providers, "Resend"

Add to the Resend point:

> Resend also tells us when an email was delivered and, where open tracking
> is switched on, when it was opened.

---

## 4. Move-in date in a message email (only if `LEAD_EMAIL_SHARE` goes on)

**Now in the code.** With `LEAD_EMAIL_V2` and `LEAD_EMAIL_SHARE` both on,
the email a Poster or an outside agent gets about a renter's MESSAGE may
carry one line, "Looking for: 2 bed, move-in Feb 1, 2027". The date is read
from the renter's profile when the email is sent, and only when the renter's
own "Share my move-in date" switch is on. Phone, pets and credit score range
are not added to message emails. A budget is never sent: there is no switch
for it. The date is in the EMAIL only; the conversation on Cuna does not
show it. Unlike a tour request, no snapshot is saved: the email says what
the switch said at that moment.

Note for Joseph: that switch starts ON for every renter (Privacy says "Two
start on (move-in date and pets)"). So on the day `LEAD_EMAIL_SHARE` goes
on, renters who never touched the switch begin sharing their move-in date in
message emails, including with agents who are not on Cuna. The window where
a renter writes a message does not yet say so. Recommended before switching
on: the policy text below is live, and the first-message window says it.

### Privacy 3, "Sharing switches"

Today:

> **Sharing switches**: four settings on your Renter profile that control
> what a tour request includes: phone number, move-in date, pets, and credit
> score range.

Proposed:

> **Sharing switches**: four settings on your Renter profile that control
> what a tour request includes: phone number, move-in date, pets, and credit
> score range. The move-in date switch also controls whether the email about
> a message you send says your move-in date (Sections 5A and 5B).

### Privacy 5, after "Nothing else from your profile is sent: not your budget, ..."

No change to the sentence: it stays true. A budget is not sent anywhere.

### Privacy 5A, "What the other person sees"

Today:

> **What the other person sees.** Your name, the listing, your messages and
> when you sent them. Not your phone number, and nothing from your sharing
> switches or your rental application.

Proposed:

> **What the other person sees.** Your name, the listing, your messages and
> when you sent them. Not your phone number, your budget or your rental
> application. One thing from your sharing switches can be included: if you
> are a Renter and your "Share my move-in date" switch is on, the email the
> Poster gets about your message also says your move-in date. Switch it off
> on your profile and later emails leave it out; emails already sent cannot
> be changed.

### Privacy 5B

See the bracketed sentence in edit 2, "What the agent receives".

---

## 5. "Post your listings free" in emails to agents who are not on Cuna

**Now in the code.** With `LEAD_EMAIL_V2` on, EVERY email to an outside
agent (the first one and later ones) carries, under the renter's message:
"This renter found you through Cuna. Post your listings free and get leads
like this." and a button "Post your Cuna free". The button is the claim link
in the first email when `OUTSIDE_CLAIM_ENABLED` is on, and Cuna's page for
agents (/for-brokers) otherwise. This is wider than what
`docs/claim-listing-policy.md` describes ("The first email ... may carry one
line", and only while the claim switches are on). With the claim switches
off, Privacy 11 today says "We do not send any" promotional emails, which
would not be true once `LEAD_EMAIL_V2` is on.

For the lawyer: this makes every such email a message with Cuna's own
promotion in it, sent to someone who never signed up. The emails keep the
one-click "Don't email me again" link, both unsubscribe headers, the postal
address, an accurate sender and subject, and a plain line saying why the
person got it.

### Privacy 11, "Promotional emails"

Today (claim switches off):

> **Promotional emails.** We do not send any. If we ever start, we will ask
> first, every such email will carry an unsubscribe link, and saying no will
> not affect your account.

Proposed (whenever `LEAD_EMAIL_V2` and messaging outside agents are on,
whatever the claim switches say; it replaces the claim-round wording too):

> **Promotional emails.** We do not send any to people who have an account.
> An email Cuna passes on to an agent who is not on Cuna carries a short
> note that agents can post listings on Cuna free, with a button (Sections
> 5B and 5C). Every such email has a "Don't email me again" link, and one
> click stops every email from Cuna to that address. If we ever start
> sending promotional emails to people with an account, we will ask first,
> every such email will carry an unsubscribe link, and saying no will not
> affect your account.

### Privacy 5B, "If you are an agent and Cuna emailed you"

Add:

> Under the renter's message the email has a short note that agents can
> post listings on Cuna free, and a button. You do not have to use it, and
> the renter's message reaches you either way.

### `docs/claim-listing-policy.md`

Its "Promotional emails" paragraph and its sentence "The first email ... may
carry one line" need the same widening ("an email", not "the first email").
Not edited in this branch.

---

## 6. An email may go out the next morning

**Now in the code** (only with `EMAIL_BUDGET_ENABLED` on). When the day's
sending limit is reached, an email is held and sent with the next morning's
daily job, leads first. The request or message itself is saved at once and
shows on Cuna at once. The renter is told: "Your message is saved. Cuna
emails it to the agent tomorrow morning". A verification code is never held.

### Privacy 5A, "One email for several messages"

Add at the end:

> On a day when Cuna has reached its email provider's daily limit, the email
> goes out the next morning. The message itself is in the other person's
> Cuna inbox at once.

### Terms 5B, "An agent may not answer"

Add:

> On a very busy day the email may go out the next morning. Cuna tells you
> when that happens.

---

## Sentences checked and left as they are

- Privacy 5, "Nothing else from your profile is sent: not your budget ...":
  true. No budget line exists in any email.
- Privacy 5A, "Replies by email through Cuna" (neither person's own address
  appears): true in the new design. The big button is "Reply to [first
  name]"; for a Poster it opens the conversation on Cuna.
- Privacy 5A, "The email ... has a link to open the conversation on Cuna,
  our postal address and an unsubscribe link": true in both designs.
- Privacy 5B, "The agent does not receive your email address or your phone
  number": true.
- Privacy 5B, "Cuna does not keep the text or the photos of listings from
  other websites": true. The new email has no picture at all.
- Terms 5B, the limits (one first message, 5 a day): unchanged.
- "Administrators have no screen that shows message text": true. The two
  new admin cards show counts only.

## Not covered by this draft

- The exact wording a lawyer wants for edit 5.
- Whether open tracking is switched on at Resend. That decides whether the
  words about "opened" stay.
- The window where a renter writes a first message does not mention the
  move-in date (edit 4). That is an app change, not policy text.
