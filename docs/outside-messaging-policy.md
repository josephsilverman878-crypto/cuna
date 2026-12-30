# Policy text for messaging agents of homes found on the web

These are the exact paragraphs of section 5B of the Privacy Policy and the
Terms for messaging agents of homes found on the web (launch round 4.8).
**Status (2026-12-18):** they are already in `src/pages/Privacy.jsx` and
`src/pages/Terms.jsx`, shown only while `OUTSIDE_ON` is true
(`OUTSIDE_MESSAGING_ENABLED` and its browser twin). This file is the source
text: keep it and the two pages in step, as CLAUDE.md requires. When the
feature is switched on, update the "Last updated" date on both pages.

A lawyer should read both sections before the Production flag goes on. The
email this feature sends goes to people who never signed up for Cuna.

## Privacy Policy

Add as a new section after the section about messages, with this heading.

**Messages to agents who are not on Cuna**

> When Cuna finds a home on another website for you, you can ask Cuna to pass
> a message on to the agent who advertises it. Cuna looks for that agent's
> published work email address using web search, on the agent's own page or
> their brokerage's website. Cuna does not take contact details from listing
> sites, and it never guesses an address. Before anything is sent, Cuna shows
> you the agent's name, the address, the page it found the address on, and
> the exact message. Nothing is sent until you tap Send.
>
> **What the agent receives.** Your name, your message, and a link to the
> listing you asked about. The agent does not receive your email address or
> your phone number. Replies come back through Cuna to your inbox. If you
> put contact details in the message yourself, the agent will see them.
>
> **What Cuna keeps about you.** Your messages and the agent's replies, in
> your Cuna inbox, for as long as your account exists or until you ask us to
> delete them. Cuna also keeps a record of when each email was sent and
> whether it was delivered. Nobody at Cuna reads your messages as part of
> running this feature.
>
> **What Cuna keeps about the agent.** The agent's name, brokerage and work
> email address, the web page the address was found on, when it was found,
> and whether the agent has replied, the address has stopped working, or the
> agent has asked not to be contacted. Cuna does not keep the text or the
> photos of listings from other websites. It keeps the link to the listing
> and a short label, such as "2 bed, Astoria".
>
> **If you are an agent and Cuna emailed you.** A renter asked Cuna to pass
> on a question about a home you advertise. Every email has a "Don't email
> me again" link. One click is enough, you do not need an account, and it is
> permanent. You can also write to support@hellocuna.com and ask us to stop
> for one address or for your whole firm. When you do, Cuna deletes your
> email address from its records and keeps a coded form of it (or of your
> firm's domain) that cannot be read back, so that it can keep honoring your
> request. Your name, your brokerage, your email domain and the link to the
> public page where the address was found stay with the conversation a
> renter started, so that the renter's inbox still makes sense. To have
> those removed as well, write to support@hellocuna.com.
>
> **Email providers.** These emails are sent through Resend, the same
> provider Cuna uses for its other email. Finding an agent's address uses
> Anthropic's web search, as Ask Cuna does. Your message is not sent to
> Anthropic for this.

## Terms

Add as a new section after the section about messaging, with this heading.

**Messages to agents who are not on Cuna**

> Cuna can pass a message from you to the agent of a home that Cuna found on
> another website. When you use this:
>
> - **You are the sender.** Cuna delivers the message you wrote and approved.
>   Cuna is a home search service. It does not represent you or the agent, it
>   does not negotiate, and it does not arrange tours for homes on other
>   websites.
> - **Use it only to ask about a home you are really interested in.** No
>   advertising, no bulk messages, no messages on behalf of someone else, and
>   nothing unlawful, threatening or discriminatory.
> - **There are limits.** You can send one first message to an agent about a
>   home, and at most 5 messages a day to agents who are not on Cuna. You
>   can write again once the agent replies. Cuna may lower these limits, pause this feature,
>   or switch it off at any time, for everyone or for one account.
> - **Cuna has not checked the agent or the listing.** The home is advertised
>   on another website, not on Cuna. Cuna does not verify the agent, the
>   listing, the price or whether the home is still available. The address
>   Cuna shows you comes from a public web page and may be out of date. Check
>   it before you send.
> - **Protect yourself.** Never send money, bank details or identity
>   documents before you have confirmed who you are dealing with and seen the
>   home. Cuna never processes payments.
> - **An agent may not answer.** Cuna cannot promise a reply. If an agent has
>   asked not to be contacted through Cuna, Cuna will tell you and will not
>   send your message.
> - **Replies.** An agent's reply is passed to your Cuna inbox and to your
>   email. Attachments are not passed on.
>
> If you are an agent who received an email through Cuna and do not want
> another, use the "Don't email me again" link in that email or write to
> support@hellocuna.com. Cuna will stop, permanently.

## One line for the Ask Cuna help text (optional)

> Found a home on another site? Tap "Message agent" on its card and Cuna
> will look for the agent's email address and show you the message before
> anything is sent.
