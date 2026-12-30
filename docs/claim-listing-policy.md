# Policy text for "Add your photos" (an agent adds a home from a lead to Cuna)

These are the exact paragraphs of section 5C of the Privacy Policy and the
Terms for Part 3, "Add your photos" (2026-12-25). They are in
`src/pages/Privacy.jsx` and `src/pages/Terms.jsx`, shown only while
`OUTSIDE_ON` and `CLAIM_ON` are both true (`OUTSIDE_MESSAGING_ENABLED` and
`OUTSIDE_CLAIM_ENABLED` with their browser twins). With the claim flag off
neither page shows a word of this. This file is the source text: keep it and
the two pages in step. When the feature is switched on, update the "Last
updated" date on both pages.

**Status: a draft for a lawyer's read. Not reviewed.** Nothing in section 5B
(`docs/outside-messaging-policy.md`) was changed by Part 3, and the one line
about Cuna in the email to an outside agent (`passedOnLine()` in
`api/_outside.js`) is word for word what it was.

Things a lawyer should look at before the flag goes on:

1. The first email to an agent who never signed up now carries one line of
   Cuna's own pitch and a button. Until now that email held the renter's
   question and nothing of Cuna's. Whether that changes how the email is
   treated under CAN-SPAM (a commercial message, not only a relayed one), and
   whether the subject line "New lead: ..." is a fair description of it.
2. The pitch says "Post your listings free of charge." and the email's
   existing line says Cuna passed the message on "at no cost to either of
   you". Both must stay true, and the Terms must not say otherwise.
3. The postal address and the "Don't email me again" link are still in every
   email, at the foot, as a plain underlined link.
4. The agent confirms "I am authorized to advertise this home". Whether that
   wording is enough for an exclusive listing, a co-broke or an owner.
5. Section 5B, "What the agent receives", says the agent gets the renter's
   name, message and a link to the listing. That is still everything about
   the RENTER the agent gets; 5C adds what Cuna itself adds to the email.

## Privacy Policy

Add as a new section right after 5B, with this heading.

**5C. When an agent adds that home to Cuna**

> An email Cuna passes on to an agent who is not on Cuna may include a short note inviting the agent to post their listings on Cuna, and one button. In the first email, that button opens a page where the agent can add that home to Cuna. Using it is the agent's choice.
>
> **If you sent the message.** If the agent uses the button, creates an agent account, is verified by Cuna and posts the home, your conversation with that agent shows one line, "This home is now on Cuna", with a link to the listing. Your message is not shown on the listing, and the button tells the agent nothing about you that the email did not already say.
>
> **What the link holds.** The link to add a home, in the first email's button, is tied to that one agent and that one conversation. It works once and stops working after 14 days, and only an account whose confirmed email address is the one the lead was sent to, or one at the same firm, can use it. Cuna keeps a coded form of the link that cannot be read back, when the link was made and when it was used, which account used it and which listing it led to, and when the agent confirmed that they are authorized to advertise the home.
>
> **What Cuna does not take.** Cuna does not copy the text, the photos or the price of the listing on the other website. The form the agent fills in starts with only what Cuna already holds: the number of bedrooms and whether the home is for rent or for sale, with the area shown as a reminder. The agent adds the address, their own photos and their own description.
>
> **If you are the agent.** The "Don't email me again" link works the same whether or not you use the button. If you have asked Cuna not to email you, Cuna sends you no email and no button, and a link to add a home that you already received stops working. A link kept in your browser while you sign up is removed when the listing is tied to the conversation, when you sign out, or after 14 days.

**Section 11, "Promotional emails"** (the existing paragraph, reworded since 2026-12-29 whenever messaging outside agents is on, whatever the claim switch says):

> **Promotional emails.** We do not send promotional emails to people because they have an account. An email Cuna passes on to an agent about a home advertised on another website may carry a short note about posting listings on Cuna, with a button (section 5B), whether or not that agent also has a Cuna account; every such email has a "Don't email me again" link, and using it stops every email from Cuna to that address. If we ever start sending promotional emails to people because they have an account, we will ask first, every such email will carry an unsubscribe link, and saying no will not affect your account.

Before (and still, with messaging outside agents off):

> **Promotional emails.** We do not send any. If we ever start, we will ask first, every such email will carry an unsubscribe link, and saying no will not affect your account.

## Terms

Add as a new section right after 5B, with this heading.

**5C. Adding a home from a lead to Cuna**

> If you are an agent and you received a lead through Cuna for a home you advertise on another website, the email may offer a button to add that home to Cuna. If you use it:
>
> - **The usual rules apply.** You create an agent account and Cuna checks your license the same way it does for every Poster. Nothing is published before that. Everything in these Terms that applies to Posters and to listings applies to you and to this listing.
> - **You confirm that you are authorized.** Before you post, you confirm "I am authorized to advertise this home". Post only a home you have the right to advertise, with photos and a description you have the right to use.
> - **Cuna copies nothing from the other website.** The form starts with the number of bedrooms and rent or sale only. You add the address, your photos and your description.
> - **The link is yours.** It is tied to you and to one conversation, works once and stops working after 14 days. It works only while you are signed in with the email address the lead came to, or one at your firm.
> - **The renter is told.** When your listing is live, the person who wrote to you sees "This home is now on Cuna" with a link to it.
> - **Cuna stays what it is.** Cuna is a home search service. It does not represent you or the person who wrote to you, and it takes no part in any agreement between you.
>
> Using the button is your choice. If you do not want email from Cuna at all, use the "Don't email me again" link in the email.

## The words in the product (for the same read)

- Email, above the button: "Want more leads like this? Post your listings
  free of charge. Cuna markets them, sends you the leads and keeps your
  pipeline organized in one Inbox."
- Email, the button: "Add your photos to this listing on Cuna"
- The page the button opens: "Add your photos to this listing on Cuna",
  "The lead was about", "That is all Cuna holds about this home. You decide
  what the listing says.", "Create your agent account with the email
  address this lead came to.", "Cuna checks your license. Nothing goes live
  before that.", "Add the address, your photos and your description."
- The post form: "From your lead on Cuna", "Add the address, your photos and
  your description.", and the tick "I am authorized to advertise this home".
- The renter's conversation: "This home is now on Cuna".
