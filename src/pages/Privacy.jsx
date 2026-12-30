import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { PAGE_META } from '../lib/landingContent'
import LegalPage, { H, P, UL } from '../components/public/LegalPage'
import { ACCOUNT_DELETE_ON as DEL } from '../lib/deleteAccount'
import { OUTSIDE_ON } from '../lib/outside'
import { CLAIM_ON } from '../lib/claim'

// /privacy. The layout (reading width, heading sizes, the list of sections,
// the "Last updated" line) is src/components/public/LegalPage.jsx. This
// file is the words. A design change never edits them.

// Every statement here describes what the app actually does once
// feature/listing-status and feature/saved-alerts are live (33 and 34 SQL),
// plus messaging, the availability check and the Verified badge (53 SQL),
// which are described as "where switched on" because they ship behind flags.
// Before changing a feature that touches personal data, update this page in
// the same change.
//
// Deleting an account: each place that talks about it has two wordings.
// DEL (VITE_ACCOUNT_DELETE_ENABLED) picks the "delete it yourself on Profile"
// wording from docs/delete-account-policy.md; with it off the page keeps the
// "by email" wording, which is what is true until 58-delete-account.sql is
// applied and the card is switched on. When the flag is on for good, keep
// the DEL side of each pair and remove the other.

export default function Privacy() {
  // The tab's title, the same words the page's own file carries for a
  // search engine (PAGE_META, written by scripts/prerender-static.mjs).
  useEffect(() => { document.title = PAGE_META['/privacy'].title }, [])
  return (
          <LegalPage title="Privacy Policy" updated="December 29, 2026">
          <P>
            This Privacy Policy explains what information Cuna collects when you use the Cuna
            website and services (the "Service"), why we collect it, who sees it, how long we keep
            it, and the choices you have. We have tried to write it the way we would explain it to
            you in person. If anything is unclear, ask us.
          </P>
          <P>
            Your use of the Service is also governed by our{' '}
            <Link to="/terms">Terms of Service</Link>. In this policy, "Renters" are people looking
            for a home to rent or buy, and "Posters" are the agents and owners who list homes on Cuna.
          </P>

          <H>Who we are</H>
          <P>
            The Service is operated by <strong>Cuna LLC</strong> ("Cuna," "we," "us," or "our").
            Cuna LLC is the company responsible for your information under this policy.
          </P>
          <P>
            Cuna LLC<br />
            433 Broadway<br />
            New York, NY 10013<br />
            <strong>support@hellocuna.com</strong>
          </P>

          <H>1. What we mean by "personal information"</H>
          <P>
            Personal information is anything that identifies you or could reasonably be linked to
            you: your name, email address and phone number, the details on your account, what you
            do on the Service, and whatever you choose to share in a tour request or a question.
            Counts that are not tied to anyone, such as the number of times a listing has been
            viewed, are not personal information.
          </P>

          <H>2. What we collect, and why</H>
          <P><strong>Information you give us</strong></P>
          <UL>
            <li><strong>Account details</strong>: your email address, a password, your name, whether you signed up as a Renter or a Poster, and the time you accepted our Terms and this policy. A phone number is optional: sign-up does not ask for one, and you can add, change or remove one in Profile. Your password is stored only in scrambled (hashed) form by our sign-in provider; we never see it. We use these to run your account, sign you in, and reach you about things you have asked us to do.</li>
            <li><strong>Poster licence details</strong>: if you sign up as a Poster: your name as it appears on your New York Department of State real estate licence, your licence number, your licence type (salesperson, broker, or owner without a licence), and your brokerage name if you give one. We use these to check that you may publish listings. Section 6 says who sees them.</li>
            <li><strong>Poster page details</strong>: if you are a Poster, an optional short bio for your public agent page, and, if you listed yourself as an owner, the address of the property you own, which we turn into its tax lot number so an administrator can compare it with public ownership records. Section 8D covers agent pages.</li>
            <li><strong>Renter preferences</strong>: if you are a Renter, you can optionally tell us your budget range, bedrooms, minimum square footage, preferred neighborhoods, target move-in date, whether you have pets and what kind, and your credit score range. We use budget, bedrooms, square footage and neighborhoods to filter your feed when you turn filters on. Move-in date, pets and credit range are used for one thing only: they can be included in a tour request if the matching sharing switch is on (Section 5).</li>
            <li><strong>Sharing switches</strong>: four settings on your Renter profile that control what a tour request includes: phone number, move-in date, pets, and credit score range. Two start on (move-in date and pets) and two start off (phone number and credit score range). You can change any of them at any time.</li>
            <li><strong>Saved and hidden listings</strong>: the listings you save with the heart and the ones you hide from your feed. Saving is a private bookmark: the Poster is not told who saved a listing, only how many people did. We do use your saves to tell you when those listings change (see "Alerts about listings you save" below).</li>
            <li><strong>Search settings and saved searches</strong>: the filters you set in the feed (rent or buy, price, bedrooms, bathrooms, size, pets, amenities, neighborhoods, an area you draw on the map and your sort), which we keep on your account so your feed is the same on every device, and any search you save with a name. Section 8A explains saved searches and the counts we show Posters.</li>
            <li><strong>Rental application</strong>: if you are a Renter and choose to fill one in: employer, job title, annual income as an amount, target move-in date, current address, up to three references, notes, and up to five documents you upload. Section 8B explains who can see it and how to delete it.</li>
            <li><strong>Tour requests</strong>: when you ask to tour a listing: whether you want an in-person or video tour, up to three preferred times, any message you write, and a record of exactly which optional details were included. Section 5 covers this in full.</li>
            <li><strong>Questions to Posters</strong>: if you use "Ask a question" on a listing, the question you write. Only your name and email travel with it. Section 5.</li>
            <li><strong>Messages</strong>: where messaging is switched on: the messages you send and receive in a conversation about a listing, when each was sent, whether it came from the app or from an email reply, and when you last read the conversation. For each email we send you about messages we also keep when it was sent or is due, how many messages it covered and our email provider's reference for it, but not the text and not your address. Section 5A.</li>
            <li><strong>Blocks and conversation reports</strong>: whether you blocked a conversation, and, if you report one: the reason you pick, any note you write, and which account reported it. Section 5A.</li>
            <li><strong>Email choices</strong>: whether you have switched off "Email me new messages". Section 11.</li>
            <li><strong>Listing reports</strong>: if you report a listing: the reason you pick, any note you write, and which account reported it. Section 8C.</li>
            <li><strong>Team accounts</strong>: if you are a Poster who creates a brokerage team, is invited to one or joins one: the team's name, who belongs to it and who runs it, invitations that are still open, and which listings name you as a listing agent. Section 8D.</li>
            <li><strong>"New to NY" quiz answers</strong>: if you saved results from the neighborhood quiz before it was removed. Section 9 covers where they are kept.</li>
            <li><strong>Listings</strong>: if you are a Poster: the address, neighborhood, rent or asking price, fees, lease terms and any free months, for a sale the common charges, maintenance, taxes and financing terms, bedrooms, bathrooms, size, description, amenities, availability date, photos, floor plans and links to a video or 3D tour of each listing you post; its status (Active, In contract, Rented, Sold, Off-market or De-listed) and a history of its status and price changes; and any open house times you schedule. When you type an address we look it up with the New York City GeoSearch service and store the map coordinates, the neighborhood the point falls in, and the building's tax lot and building numbers, so the listing can be placed on a map and matched with public building records. Listings, their status, their open houses and their photos are public. Do not put anything in a listing that you would not want anyone on the internet to see. Section 7 explains statuses, history and open houses.</li>
            <li><strong>Availability answers</strong>: if you are a Poster and the availability check is switched on: for each listing, when we last asked whether it is still available, when you last said yes, and when the listing was set to Off-market because nobody answered. Section 7.</li>
            <li><strong>Lead status</strong>: if you are a Poster, the status you set on each tour request or question in your Inbox (new, replied, toured, closed). It is yours to see; the Renter is not told.</li>
            <li><strong>Notifications</strong>: the alerts we create for you about listings you saved: which listing, what changed, when, whether you have read it, and whether it has been emailed to you. See "Alerts about listings you save" below.</li>
            <li><strong>Emails you send us</strong>: anything you send to support@hellocuna.com.</li>
          </UL>
          <P><strong>Information collected automatically</strong></P>
          <UL>
            <li><strong>Listing view counts</strong>: when a listing page is opened, we count one view per visitor per day so the Poster can see how much interest it is getting. To avoid counting the same visitor twice we keep a random string in your browser's storage and store it with the listing and the New York date; it is not tied to your account and we never record who viewed what. Posters see totals and a count per day, never visitors.</li>
            <li><strong>Map and address lookups</strong>: when a page shows a map, your browser loads it from Mapbox, which receives your IP address and the map area. When you type an address, or use the commute calculator or walking times, your browser sends that address or those coordinates to the New York City GeoSearch service or to Mapbox to get the answer. The destination you type into the commute calculator is kept only in your own browser.</li>
            <li><strong>Technical logs</strong>: the companies that host the Service keep ordinary server logs: the pages and functions requested, the time, the result, your IP address and your browser type. We use them only to keep the Service running and to investigate problems. The "Automatic information and browser storage" section says who keeps them and for how long.</li>
            <li><strong>Browser storage</strong>: a small amount of information kept in your own browser so the Service works: your signed-in session, for example. The "Automatic information and browser storage" section explains it.</li>
          </UL>
          <P>
            We do not collect precise location (we never read your device's location; map lookups
            use only what you type), payment or bank details (Cuna never handles money and charges no
            application fee), Social Security or other government identifiers, source-of-income
            information, or advertising identifiers, and we do not build profiles of you from other
            sources.
          </P>

          <H>3. How we use your information</H>
          <UL>
            <li>To create your account, sign you in, and keep it secure;</li>
            <li>To show listings, filter your feed by the preferences you set, and keep your saved and hidden lists;</li>
            <li>To send a tour request or a question to the Poster of a listing when you ask us to, and a confirmation copy to you;</li>
            <li>To limit how many tour requests and questions one account can send in a short period, so Posters are not flooded;</li>
            <li>To show Posters the tour requests, questions, save counts and view counts for their own listings;</li>
            <li>To tell you in the app (in your Inbox under Updates, or under the bell on an agent or owner account) whenever a listing you saved changes (status, price, fees, available date, open houses, description, photos or other details) and, if your email switch is on, to send you a summary by email (see "Alerts about listings you save" below);</li>
            <li>To check that Posters hold a valid licence before they can publish, by comparing the licence details you gave with the New York Department of State's public list of active licensees, and, for owners, by comparing the property address you gave with the city's public ownership record (PLUTO). An administrator looks at the comparison and decides; nothing is approved automatically;</li>
            <li>To email you when a saved search has new matches, and to show verified Posters how many saved searches name a neighborhood, bedroom count or price band (counts only, and only when at least three searches fall in a bucket);</li>
            <li>To refuse a second live listing at the same address and unit, and to flag for human review a listing priced far below comparable ones nearby or using photos from another Poster's listing;</li>
            <li>To show verified Posters' public agent pages, and to build the building, neighborhood and market pages from public records and the listings on Cuna;</li>
            <li>To answer your emails and act on your requests, including privacy requests;</li>
            <li>To keep the Service safe: investigating suspected fraud, fake listings, fair-housing violations, or breaches of our Terms;</li>
            <li>To meet legal obligations.</li>
          </UL>
          <P>
            We do not use your information for advertising, we do not sell or rent it, and we do not
            share it with data brokers.
          </P>

          <H>4. When we share your information</H>
          <UL>
            <li><strong>With the Poster of a listing, when you send a tour request or ask a question.</strong> For a tour request the Poster receives your name, the email address on your account, your tour type, times and message, and only those optional details whose sharing switch was on when you sent it. For a question the Poster receives your name, your email address and the question, and nothing else. Section 5 lists exactly what is and is not included.</li>
            <li><strong>With the other person in a conversation, when you send a message.</strong> They see your name and what you wrote, in their Cuna inbox and in the email we send them about it. Until replies by email are routed through Cuna, that email is addressed so that a reply goes to your own email address, so the other person can see your email address. Section 5A.</li>
            <li><strong>With Renters, if you are a Poster.</strong> Your listings, their status, their open houses and their photos are public, and so is whether a listing currently carries the "Verified" badge (Section 7). A Renter who sends you a tour request or a question learns your name and your email address, because our email to them names you and is addressed so that a reply goes to you. Your licence details and brokerage are never included. Section 6 says what the listing page itself loads.</li>
            <li><strong>With Renters who saved your listing, if you are a Poster.</strong> They are told what changed (a new status, a price change, a fee or available-date change, an open house added, changed or cancelled, or that you updated the details (description, photos, amenities and so on)) in a plain sentence naming the listing. Nothing about you travels with it, and you are never told who was notified.</li>
            <li><strong>With the public.</strong> Listings, their status, open houses and photos can be seen by anyone, with or without an account, including on building and neighborhood pages, and in search engines. A verified Poster's agent page is public too: name, photo if any, bio, brokerage, licence type and licence number, and current and past listings on Cuna (Section 8D).</li>
            <li><strong>With your team, if you are a Poster on a brokerage team.</strong> The person who runs your team (its owner or principal broker) can see and update your listings and sees your name and email on the team page. Your teammates see your name and, where the team page shows it, your licence type. Your leads still go to you. Section 8D.</li>
            <li><strong>With the companies that run the Service for us.</strong> Each sees only what it needs to do its job:
              <ul>
                <li><strong>Supabase</strong>: our database, sign-in system and photo storage. It holds all account, listing and activity data and sends password-reset emails.</li>
                <li><strong>Vercel</strong>: hosts the website, runs the small functions that send tour-request, question and message emails and that receive replies by email, and runs a scheduled job (once a day now, at most twice a day) that prepares and sends saved-listing summary emails, the emails held from the day before when the day's email limit was reached and, where switched on, the availability check. It keeps short-lived request logs.</li>
                <li><strong>Resend</strong>: delivers tour-request, question, message, availability-check, saved-listing and saved-search emails from team@hellocuna.com or, for messages, from an address at leads.hellocuna.com. Where replies by email are routed through Cuna, Resend also receives the reply you send and passes it to us. It handles the contents of each email in order to deliver it. Where this is switched on, Resend also tells us when an email was delivered.</li>
                <li><strong>Mapbox</strong>: draws the maps and answers walking-time and commute requests. It receives your IP address, the map area you look at, and the addresses or coordinates your browser sends for those requests.</li>
                <li><strong>NYC GeoSearch (NYC Planning Labs), NYC Open Data, New York State Open Data and the New York State Department of Health</strong>: public services your browser queries directly: an address to place it on the map, a licence number or a tax lot number for the verification checks an administrator runs, and the public school, hospital, subway, building and sales records behind the building, neighborhood and market pages. They receive the query and your IP address and nothing from your account.</li>
                <li><strong>Anthropic</strong>: only if Ask Cuna or another AI feature is switched on and you use it: it runs the AI model that answers and, for some answers, a web search. It receives the words you type or paste, the earlier messages and answers in the same chat, and the listing and neighborhood facts the answer is built from. We do not add your name, email address, account or IP address to what we send (section 8F).</li>
                <li><strong>Google and Apple</strong>: only if sign-in with Google or Apple is switched on and you choose it: they confirm who you are and give us your name and email address. We do not receive your Google or Apple password. These options are off until this policy says otherwise.</li>
                <li><strong>Google Fonts</strong>: the typefaces on the site load from Google's servers, so Google receives your IP address and browser details when a page loads.</li>
                <li><strong>Unsplash</strong>: when a listing has no photo, a placeholder image is loaded from Unsplash, which receives the same technical details.</li>
              </ul>
            </li>
            <li><strong>With our own team.</strong> Cuna administrators can see Poster licence details in order to verify them, and the people who operate the Service have access to the database to run and fix it. Access is limited to what the job needs. No administrator screen shows the text of a message or of an Ask Cuna chat (Sections 5A and 8F).</li>
            <li><strong>When the law requires it.</strong> We may disclose information to comply with a law, subpoena or court order, or where we believe in good faith that it is necessary to protect the rights, safety or property of Cuna, our users or the public.</li>
            <li><strong>If Cuna changes hands.</strong> If Cuna LLC is merged, acquired, or sells all or part of its business, your information may be transferred to the new owner as part of that deal. This policy would keep applying to it, and we would tell you before your information became subject to a different one.</li>
          </UL>

          <H>5. Tour requests, questions, and the emails we send</H>
          <P>
            There is no matching on Cuna. Your details reach a Poster only when you press
            "Request a tour" on a listing and submit the form, when you press "Ask a question" and
            send one, or, where messaging is switched on, when you send a message (Section 5A). Tour
            requests and questions work for a listing in any status, as long as the Poster can be
            reached.
          </P>
          <P>
            <strong>Tour requests.</strong> Before you send, the form shows you exactly what will be
            shared. When you send, two emails go out from <strong>team@hellocuna.com</strong>: one
            to the Poster of that listing, and a confirmation copy to you at the email address on
            your account. The email to the Poster contains:
          </P>
          <UL>
            <li>Your name and the email address on your account;</li>
            <li>The listing: its address, rent and a link to it on Cuna;</li>
            <li>Whether you asked for an in-person or video tour, the times you offered, and any message you wrote;</li>
            <li><strong>Only</strong> those optional details whose switch was on: your phone number, your target move-in date, whether you have pets (and any pet details), and your credit score range.</li>
          </UL>
          <P>
            Nothing else from your profile is sent: not your budget, not your saved listings, not
            your preferred neighborhoods. If a switch is off, that line is
            left out of the email entirely rather than sent as "not provided." Remember that two
            switches start on (move-in date and pets); turn them off on your profile if you would
            rather not share them.
          </P>
          <P>
            <strong>Your rental application</strong> is never sent by email. The rental application
            is not offered at the moment (Section 8B), so nothing from one is shared with a new tour
            request. Where a Renter shared one with a request in the past, a copy of it as it stood at
            that moment, and the list of documents attached, is stored with that one request, and only
            the Poster of that listing can read it and open those documents, in their Cuna inbox.
            Section 8B has the details.
          </P>
          <P>
            <strong>Questions</strong> work the same way with less in them: two emails from
            team@hellocuna.com, one to the Poster and a copy to you. A question carries only your
            name, the email address on your account, the listing, and the question you wrote. None
            of the sharing switches apply to questions, and nothing from your profile is attached.
          </P>
          <P>
            Each email is addressed so that a reply goes straight to the other person: the Poster's
            email carries your address as its reply-to, and your copy carries the Poster's address.
            If either of you replies, that reply travels by ordinary email between the two of you
            and does not pass through Cuna.
          </P>
          <P>
            <strong>Limits.</strong> To keep the Service usable for Posters, one account can send at
            most 10 tour requests and questions combined in an hour, and at most 3 for the same
            listing in a day. If you reach a limit you are told, nothing is stored, and nothing is
            sent.
          </P>
          <P>
            We keep a record of each tour request and each question. For tour requests the record
            includes a snapshot of exactly which optional details were included at the moment you
            sent it. The snapshot does not change afterwards: if you later switch a detail off,
            requests you already sent still show what you shared at the time, because the Poster
            already received it. Switching a detail off stops it being included in future requests.
            The Poster sees the same record on their dashboard, next to your name, email and the
            times you offered or the question you asked. The record is saved before the email is
            sent, so if an email ever fails to go out the Poster can still see your request there.
          </P>
          <P>
            Email is not an encrypted medium, and once an email reaches the Poster's inbox it is
            outside our control. We cannot recall it or delete it for them. Resend, which delivers
            these emails for us, keeps delivery records for a limited time under its own terms.
          </P>
          <P>
            Where this is switched on, Cuna also keeps its own record of each email it sends through Resend (not the sign-up and password emails, which Supabase sends): what kind of email it was, the internal reference of the request, conversation, listing or account it was about, Resend's reference number for the email, when it was sent, whether it was held for the next day, and when Resend reported it delivered. The record holds no email address and none of the email's words. We use it to stay inside our provider's daily sending limit and to count, in total, how many emails about homes reach the people they were meant for. On a day when Cuna is close to that limit, a tour request or question email, and your copy of it, may go out the next morning; your request is saved and the Poster sees it on Cuna at once.
          </P>

          <H>5A. Messages</H>
          <P>
            Where messaging is switched on, a Renter can write to the Poster of a listing from the
            "Message" button, and the two can continue that conversation in their Cuna inboxes.
            Each conversation is about one listing and has two people in it. With messaging on,
            "Message" takes the place of "Ask a question" on the listing page.
          </P>
          <UL>
            <li><strong>What the other person sees.</strong> Your name, the listing, your messages and when you sent them. Not your phone number, and nothing from your sharing switches or your rental application. A message does not carry your email address inside Cuna; the next point explains when an email does.</li>
            <li><strong>The email we send.</strong> When someone writes to you we also email you what they wrote. This works the same in both directions: a Poster is emailed a Renter's messages, and a Renter is emailed a Poster's replies. The email comes from Cuna, shows the listing, has a link to open the conversation on Cuna, our postal address and an unsubscribe link, and is built from the saved messages. Until replies by email are routed through Cuna, its reply address is the sender's own email address: a Poster receiving a lead can see the Renter's email address there, and a Renter can see the Poster's. The first-message window tells you this before you send. A reply sent that way travels by ordinary email, outside Cuna, and is not stored by us.</li>
            <li><strong>One email for several messages.</strong> We do not send an email for every message. We wait until the sender has been quiet for about two minutes, and never longer than about five minutes after their first message, and then send one email with everything they wrote, in order, each with its time. To do this we hand the email to Resend ahead of time with a send time, and withdraw it if another message arrives (a new one replaces it), if you read the messages on Cuna first, if you switch these emails off, or if the conversation is blocked. We send you at most six emails an hour about one conversation; messages over that still reach your Cuna inbox at once and are included in the next email. The unread count in the app waits the same few minutes; the inbox itself shows a message as soon as it is sent. On a day when Cuna is close to its email provider's daily limit, the email waits and goes out the next morning (or the morning after, if that day is full as well), unless the messages have been read on Cuna by then. The message itself is in the other person's Cuna inbox at once.</li>
            <li><strong>Replies by email through Cuna.</strong> Where this is switched on, the email shows the sender as "[their name] via Cuna" at an address on leads.hellocuna.com, and its reply address is a private relay address on leads.hellocuna.com made for you in that one conversation. Each of the two people has their own relay address, and neither person's own email address appears anywhere in the email, so the Renter does not see the Poster's address and the Poster does not see the Renter's. When you reply, Resend receives the email and passes it to us. We check that the relay address has not been altered and that the reply came from the email address of the person it was made for, discard automatic replies, cut off the quoted earlier text and your signature as well as we can, and add what is left to the conversation; the other person is then told in the usual way. Attachments are not passed on: we keep the text, drop the attachment, and add a line to the conversation saying an attachment was not included. We keep the text we added and the email's identifier; we do not keep the rest of the email. Stripping is automatic and imperfect, so part of a signature can occasionally be kept.</li>
            <li><strong>Replies we do not accept.</strong> A reply sent from a different email address, to an altered relay address, in a blocked conversation, or about a listing that is no longer Active or In contract is not added. We record that a reply was refused and why, without its content, and send the sender a short note pointing them to Cuna. The note quotes nothing from the reply.</li>
            <li><strong>Who can read a conversation.</strong> Our database lets only the two people in a conversation read it. Administrators have no screen that shows message text. The people who operate the database could technically reach stored messages; they do so only when it is necessary to fix a fault, to act on a legal demand, or to protect someone's safety, not to moderate conversations.{DEL && ' If the other person deletes their account, you still see the conversation, with their messages shown as from "Deleted user", and you can no longer write in it.'}</li>
            <li><strong>Blocking and reporting.</strong> Blocking a conversation stops both people sending in it; the other person is told only that the conversation is closed. If you report a conversation, administrators see your name and email address, the other person's name and email address, the listing, your reason and note, how many messages the conversation holds and how many open reports that person has. They do not see the messages. If you want us to consider what was written, send it to support@hellocuna.com yourself.</li>
            <li><strong>Limits.</strong> To stop floods, the database counts the messages you send: until the other person has answered, at most 10 in an hour and 3 a day about one listing, with an overall hourly limit.</li>
            <li><strong>Bounces and complaints.</strong> Where replies by email are routed through Cuna, Resend also tells us when an email about a message bounces or is marked as spam, and we then stop sending those emails to that address.</li>
            <li><strong>Delivery records.</strong> Where this is switched on, we record whether an email about a message was delivered, as described in Section 5. Whether the other person answered is counted from the conversation itself.</li>
          </UL>
          <P>
            Email is not an encrypted medium. Do not put financial or identity details in a message.
          </P>

          {/* Shown only once messages to outside agents are switched on (OUTSIDE_ON). */}
          {OUTSIDE_ON && (
            <>
            <H>5B. Messages to agents who are not on Cuna</H>
            <P>
              When Cuna finds a home on another website for you, you can ask Cuna to pass a message
              on to the agent who advertises it. Cuna looks, using web search, for an email address published for that agent: the agent's own address, shown on their brokerage's website or on their own website, or the inquiries inbox their brokerage publishes on its own website. When it is
              the brokerage's inbox, Cuna tells you so before you send, and other people at that firm
              may read your message. Cuna does not take contact details from listing sites, directories or social networks, and it
              never guesses an address. If Cuna finds no such address, nothing is sent and Cuna
              points you to the original website instead.
              Before anything is sent, Cuna shows you who the message goes to (the agent's name and their brokerage, as far as Cuna could read them), the page it found their contact details on, and the exact message. Cuna does not show you the
              agent's email address. Nothing is sent until you tap Send.
            </P>
            <P>
              <strong>What the agent receives.</strong> Your name, your message, and a link to the
              listing you asked about. The agent does not receive your email address, your phone
              number or your budget. When the message goes to a brokerage's inquiries inbox, whoever
              reads that inbox receives the same. Replies come back through Cuna to your inbox. If you put contact details in the
              message yourself, the agent will see them.
            </P>
            <P>
              <strong>What Cuna keeps about you.</strong> Your messages and the agent's replies, in
              your Cuna inbox, for as long as your account exists or until you ask us to delete them.
              Cuna also keeps a record of when each email was sent, whether it was delivered, and
              whether the agent answered.
              Nobody at Cuna reads your messages as part of running this feature.
            </P>
            <P>
              <strong>What Cuna keeps about the agent.</strong> The agent's name and brokerage, the
              email address the message was sent to (the agent's own work address or their
              brokerage's inquiries inbox), the web page the address was found on, when it was found, and whether
              the agent has replied, the address has stopped working, or the agent has asked not to be
              contacted. Cuna does not keep the text or the photos of listings from other websites. It
              keeps the link to the listing and a short label, such as "2 bed, Astoria".
            </P>
            <P>
              <strong>If you are an agent and Cuna emailed you.</strong> A renter asked Cuna to pass on
              a question about a home you advertise. Cuna used an address that is published for you, or that your brokerage publishes for inquiries, and the email may name the website it was read on. Cuna emails you only when a person has written a message about a home; it sends nothing else. Under that person's message the email may have a short note that agents can post listings on Cuna, and a button. You do not have to use it, and the message reaches you either way. Where this is switched on, Cuna records when the email was delivered and when that button was followed, as times next to the conversation, not next to your address. If an email cannot be delivered at all, that is recorded for the address so that Cuna does not write to it again. The button's link goes to Cuna's own website; no other company's link tracking is used. Every email has a "Don't email
              me again" link.
              One click is enough, you do not need an account, and it is permanent. You can also write
              to support@hellocuna.com and ask us to stop for one address or for your whole firm. When
              you do, Cuna deletes your email address from its records and keeps a coded form of it
              (or of your firm's domain) that cannot be read back, so that it can keep honoring your
              request. Your name, your brokerage, your email domain and the link to the public page
              where the address was found stay with the conversation a renter started, so that the
              renter's inbox still makes sense. To have those removed as well, write to
              support@hellocuna.com.
            </P>
            <P>
              <strong>Email providers.</strong> These emails are sent through Resend, the same
              provider Cuna uses for its other email. Finding an agent's address uses Anthropic's web
              search, as Ask Cuna does. Your message is not sent to Anthropic for this.
            </P>
            </>
          )}

          {/* "Add your photos" (docs/claim-listing-policy.md). Shown only with
              outside messaging AND the claim switch on (CLAIM_ON). */}
          {OUTSIDE_ON && CLAIM_ON && (
            <>
            <H>5C. When an agent adds that home to Cuna</H>
            <P>
              An email Cuna passes on to an agent who is not on Cuna may include a short note inviting the agent to post their listings on Cuna, and one button. In the first email, that button opens a page where the agent can add that home to Cuna. Using it is the agent's choice.
            </P>
            <P>
              <strong>If you sent the message.</strong> If the agent uses the button, creates an agent account, is verified by Cuna and posts the home, your conversation with that agent shows one line, "This home is now on Cuna", with a link to the listing. Your message is not shown on the listing, and the button tells the agent nothing about you that the email did not already say.
            </P>
            <P>
              <strong>What the link holds.</strong> The link to add a home, in the first email's button, is tied to that one agent and that one conversation. It works once and stops working after 14 days, and only an account whose confirmed email address is the one the lead was sent to, or one at the same firm, can use it. Cuna keeps a coded form of the link that cannot be read back, when the link was made and when it was used, which account used it and which listing it led to, and when the agent confirmed that they are authorized to advertise the home.
            </P>
            <P>
              <strong>What Cuna does not take.</strong> Cuna does not copy the text, the photos or the price of the listing on the other website. The form the agent fills in starts with only what Cuna already holds: the number of bedrooms and whether the home is for rent or for sale, with the area shown as a reminder. The agent adds the address, their own photos and their own description.
            </P>
            <P>
              <strong>If you are the agent.</strong> The "Don't email me again" link works the same whether or not you use the button. If you have asked Cuna not to email you, Cuna sends you no email and no button, and a link to add a home that you already received stops working. A link kept in your browser while you sign up is removed when the listing is tied to the conversation, when you sign out, or after 14 days.
            </P>
            </>
          )}

          <H>6. Poster licence information and your contact details</H>
          <P>
            If you sign up as a Poster, we ask for the name on your New York Department of State
            real estate licence, your licence number and type, and your brokerage name. A Cuna
            administrator reviews these details and may check them against the public Department
            of State licence records. Until you are verified you can prepare listings but not
            publish them.
          </P>
          <P>
            Once you are verified, your public agent page (Section 8D) shows your name, brokerage,
            licence type and licence number, which are matters of public record at the Department
            of State, along with the bio you choose to write. The name on your licence, your phone
            number and your email address are not shown there. A Renter who sends you a tour
            request or a question learns your name and email address and nothing more. A Renter who
            messages you sees your name, and your email address in the cases Section 5A describes.
            You can view and update your licence details and your bio on your profile at any time.
          </P>
          <P>
            <strong>Checking your details.</strong> An administrator can run two comparisons from
            the admin page, using public data read live into their browser: your licence number
            against the New York Department of State's active-licensee dataset (name, licence type,
            brokerage and expiry), and, if you signed up as an owner and gave a property address,
            that property's recorded owner in the city's PLUTO dataset against your account name and
            brokerage. The result is shown to the administrator as match or mismatch; we store no
            copy of the public record, and a person makes the decision. The same screen also tells
            the administrator whether the email address on your account is from a free email service
            and whether its domain resembles your brokerage's name. That is worked out from the two
            details you already gave us; nothing is looked up, nothing is stored, and it decides
            nothing by itself.
          </P>
          <P>
            So that the "Request a tour" and "Ask a question" buttons can work, the listing page
            loads your name, your email address and, if you added one, your phone number into the
            visitor's browser without displaying them. A technically minded visitor could read them
            there. A phone number is optional: if you would rather not have one on your account at
            all, you can remove it in Profile.
          </P>

          <H>7. Listing statuses, history and open houses</H>
          <P>
            Every listing has one of five statuses: <strong>Active</strong>, <strong>In contract</strong>,{' '}
            <strong>Rented</strong>, <strong>Off-market</strong> or <strong>De-listed</strong>. The
            Poster can move a listing between them at any time, including back to Active. {DEL
              ? 'Posters cannot delete a single listing: De-listed is the final state, and a listing remains viewable at its own link in every status, marked with its status and the date it changed. If the Poster deletes their account, a listing nobody else saved, asked about, wrote about, reported or flagged is deleted; any other listing stays viewable, off the market, without the Poster\'s name, contact details, description or photos.'
              : 'Posters cannot delete a listing: De-listed is the final state, and a listing remains viewable at its own link in every status, marked with its status and the date it changed.'} Only
            Active and In-contract listings appear in the feed and in search.
          </P>
          <P>
            <strong>History.</strong> We record each change of status and each change of price, with
            the time it happened. That history is written by our database, not by any user, and no
            user can read the raw record. The listing page shows two things computed from it: how
            many days the listing has been on the market, and its most recent price change (the
            amount, the percentage and the date). History describes the listing, not any person.
          </P>
          <P>
            <strong>Open houses.</strong> A Poster can add, change or cancel open house times for a
            listing. Times are entered and shown as New York time. A cancelled open house is kept
            on record, marked cancelled, rather than deleted. Open houses are shown to anyone who
            can see the listing, on the listing page and as a tag on feed cards, and are not tied to
            any person other than the Poster. Renters who saved the listing are told when an open
            house is added, changed or cancelled (see "Alerts about listings you save" below).
          </P>

          <P>
            <strong>The availability check.</strong> Where it is switched on, we email the Poster
            of each Active listing every 14 days to ask whether it is still available. The email
            carries a Yes link and a No link that work without signing in and expire after 30 days.
            Yes is recorded and the listing stays Active. No, or no answer within 4 days, sets the
            listing to Off-market, and we email the Poster when that happens because nobody
            answered. We keep, per listing, when we last asked, when the Poster last said yes, and
            when we set it Off-market. The Poster can see these for their own listings; nobody else
            can. Renters who saved the listing are told of the status change in the usual way, in
            the same words as any other status change.
          </P>
          <P>
            <strong>The "Verified" badge.</strong> A listing shows "Verified" when its Poster's
            account has been approved by an administrator, the listing is Active or In contract,
            its address matched city address records, and it has no open flag and no unresolved
            report (Section 8C). Whether a listing is Verified is public, like its status. It is
            worked out afresh from those facts each time; we do not store it, and it uses nothing
            about any Renter. Because it reflects reports and flags, a badge that disappears can
            reveal that a listing has an open report or flag, though never who reported it or why.
          </P>

          <H>8. Alerts about listings you save</H>
          <P>
            When you save a listing, we use that save to tell you when something about it changes.
            Any change the Poster makes to the listing counts: its status (In contract, Rented,
            Off-market, De-listed, or Active again), its price, its fees, its available date, an
            open house added, changed or cancelled, and edits to the details: the description,
            photos, amenities, pet policy, size or address. We do not alert you about things you
            cannot see, such as a listing's view count or our own bookkeeping, and a save that
            changes nothing creates nothing.
          </P>
          <P>
            <strong>In the app.</strong> Each change becomes a short sentence naming the listing, such as
            "123 Main St was marked Rented", "Price dropped $200 on 123 Main St (now $2,800)", and
            appears right away in your Inbox under Updates (under the bell on an agent or owner
            account), with an unread count. Small edits to the
            details are grouped: however many times a Poster edits the description or photos in a
            day, you get one line, "The agent or owner updated the details (description, photos)".
            Tapping a notification opens the listing; "Mark all read" clears the count.
          </P>
          <P>
            <strong>Summary emails.</strong> Saving a listing also signs you up for its email
            updates: we email you a summary from team@hellocuna.com, grouped by listing, with a
            link to each listing on hellocuna.com. We send one only when
            something has changed since your last summary, and at most twice a day (currently once
            a day, in the morning New York time). Each summary covers everything since the previous
            one, so the same change is never emailed twice. These are not marketing emails: they
            contain only the changes to listings you chose to save. Resend delivers them for us.
          </P>
          <P>
            <strong>What we store.</strong> Each notification is stored on your account: the
            listing, the sentence, which details it covers, when it was created, whether you have
            read it, and whether it has been emailed to you. We keep these records for as long as
            your account exists; deleting your account removes them. Only you can read your
            notifications. Posters are never told who received one; they see only how many people
            saved a listing, never the names.
          </P>
          <P>
            <strong>Stopping the emails.</strong> The updates follow your saves: to stop hearing
            about a listing, unsave it (the heart on the listing, or "Remove" in
            Saved), and both the emails and the in-app updates about it stop. The link at
            the bottom of every summary email takes you to Saved. If you are signed
            out, to the sign-in page first and then straight to Saved. There is no separate
            email switch for these updates. Tour-request, question and password-reset emails are
            not affected either way, because they are the direct result of something you asked us
            to do.
          </P>

          <H>8A. Saved searches and what Posters see of them</H>
          <P>
            You can save a search (your filters, neighborhoods, drawn area and whether you are
            renting or buying) with a name. When a listing is published or updated that matches a
            saved search, we create a notification in your Inbox under Updates and, if saved-search emails are
            switched on for the Service, include it in your summary email. Saved searches are yours
            alone: no Poster can see them. Verified Posters can see <strong>counts</strong> of saved
            searches by neighborhood, by bedroom count and by price band, and only for a bucket that
            holds at least three searches, so no count can point to a person. Delete a saved search
            from your profile at any time.
          </P>

          <H>8B. Rental applications</H>
          <P>
            <strong>The rental application is not offered at the moment.</strong> You cannot fill
            one in, change one or share one with a tour request. The rest of this section describes
            what was collected and how it is kept, for anyone who saved one earlier.
          </P>
          <P>
            A Renter could fill in one reusable rental application on their profile:
            employer, job title, annual income as an amount, target move-in date, current address, up
            to three references, notes, and up to five documents (PDF, JPEG or PNG, such as pay
            stubs, an employment letter or ID). It is optional, it is free, and Cuna never charges an
            application fee.
          </P>
          <P>
            <strong>Only you can read it.</strong> Posters, administrators and other users cannot
            open your application or your documents. Documents are stored in a private folder that
            only your account can read. A Poster can read a copy only where you ticked "share my
            rental application" on a tour request, and then only the Poster of that listing, only
            the copy taken at that moment, and only the documents attached at that moment. That copy
            stays with that request, as Section 5 describes for the other shared details, so the
            Poster still sees what you chose to share even if you later change or delete your
            application.
          </P>
          <P>
            <strong>What we never ask for.</strong> Not your Social Security number, not bank or
            card numbers, and not where your income comes from. Our form refuses text shaped like
            those numbers, and we ask you to black out account numbers on anything you upload.
            Cuna is not a tenant-screening company and does not pull credit or background reports.
          </P>
          <P>
            <strong>Deleting it.</strong> While the application page is not offered, write to
            support@hellocuna.com and we will delete your application and its files. Copies already
            shared with a Poster remain with those requests.
          </P>

          <H>8C. Reports, duplicates and flags</H>
          <P>
            Anyone signed in can report a listing from its page, choosing a reason and adding a
            note. We store the report with your account so we can follow up and so one account cannot
            flood reports (at most five a day, and one per listing per week). Administrators see the
            report, the reason, the note and the email address of the account that sent it; the Poster
            is not told who reported them. Separately, our database refuses a second live listing at
            the same address and unit, and flags for human review a listing priced far below
            comparable live listings in its neighborhood or using photos already on another Poster's
            listing. Flags are seen by administrators only and are about the listing, not a person.
            Reports on a conversation are separate and are described in Section 5A.
          </P>

          <H>8D. Agent pages, team accounts and demand counts</H>
          <P>
            Every verified Poster has a public page at an address like hellocuna.com/agent/… that
            shows their name, photo if they added one, bio, brokerage, licence type and number, and
            their current and past listings on Cuna. Listing pages link to it. A bio must describe the
            service, never the tenants an agent is looking for; we scan it for fair-housing language
            before saving it.
          </P>
          <P>
            A verified Poster can create a brokerage team and bring in other verified Posters by
            email: by adding the email they signed up with or, where the team page offers
            invitations, by inviting them, in which case they join only if they accept. Anyone who
            is on a team is shown that team on their team page. The person who runs a team (its
            owner, called the principal broker when New York State's record shows they hold a
            broker licence) can remove a member. Where the team page offers it, a member can leave
            a team themselves, and the person who runs it can hand that role to a member who holds
            a broker licence, if that member accepts.
          </P>
          <P>
            <strong>What teammates see.</strong> Team members see each other's names on the team
            page and, where the page shows it, each member's licence type (from New York State's
            record, or the type entered at sign-up). The person who runs the team also sees
            members' email addresses, can see the brokerage name that New York State's record
            gives for each member, and can see and update every team listing. Leads still go to the Poster who posted the listing.
          </P>
          <P>
            <strong>Invitations.</strong> To invite someone, the person who runs a team types that
            person's email address. Cuna sends no email to that address: the inviter is given a
            link to send themselves. Anyone who holds an invitation link can see the name of the
            brokerage and the name of the person who invited. We keep the typed address only while
            the invitation is open: it is cleared when the invitation is answered or cancelled,
            and for an invitation nobody answered, 30 days after its link stops working. If an
            invitation link is opened by an account with a different
            email address, the inviter is shown that account's name and asked to confirm it before
            that account can join.
          </P>
          <P>
            <strong>Listing agents.</strong> The Poster of a listing can ask up to three members of
            their own team to be named on it. A person is named only after they accept, and either
            side can take the name off. A listing agent's name, licence details and a link to their
            public page are then shown to everyone on that listing, and the listing appears on their
            public page. Requests and messages about the listing still go only to the Poster who
            posted it.
          </P>
          <P>
            Verified Posters can see how many saved searches name a neighborhood, bedroom count or
            price band. These are counts only, shown only for buckets of three or more searches, and
            carry nothing about who is searching.
          </P>

          <H>8E. Signing in with Google or Apple</H>
          <P>
            If these options are switched on, you can sign in through Google or Apple instead of a
            password. They confirm your identity and give us your name and email address; we never
            receive your Google or Apple password. A new account created this way still chooses a
            role and accepts these Terms and this policy before anything is stored. Until the sign-in
            page shows these buttons, they are off.
          </P>

          <H>8F. Ask Cuna (AI features)</H>
          <P>
            Ask Cuna is a chat that uses an artificial-intelligence model. You type what you are
            looking for, and it answers, suggests neighborhoods and homes, and can set your search
            for you. For Posters it also helps with posting: filling the form from notes, drafting
            a description, checking a listing, and answering posting questions. The same model
            writes the short neighborhood summaries on neighborhood pages and runs the "Fill from
            notes", "Draft description" and "Listing checkup" buttons on the listing forms. Each
            one is labelled where it appears. If these features are not switched on, none of this
            section applies and nothing is sent.
          </P>
          <P><strong>What is sent to the AI provider.</strong> The model is run by Anthropic, PBC. When you use Ask Cuna or one of these features, our server sends Anthropic only what it needs to answer:</P>
          <UL>
            <li>the words you type or paste into Ask Cuna;</li>
            <li><strong>the conversation so far.</strong> So that Ask Cuna can follow a conversation, each new message is sent together with the earlier messages and answers in that same chat;</li>
            <li>facts from Cuna's own data that the answer is built from: neighborhood names, subway lines, schools, hospitals, published price ranges, the public details of listings (address, price, size, amenities, pet policy, dates, fees, the listing's description), and for posting questions the text of our Help page and posting rules;</li>
            <li>if you open Ask Cuna on a listing page, that listing's public details, so it can answer about that home;</li>
            <li>if you are signed in as a Renter: your saved search settings (rent or buy, price, bedrooms, bathrooms, neighborhoods, pets policy, amenities and move-in date), so Ask Cuna does not ask for them again. Nothing else from your profile is sent. You can switch this off for any chat with Start fresh;</li>
            <li>for a Poster who asks Ask Cuna to check one of their listings: that Poster's own listings (address, status, price) and what the checkup found;</li>
            <li>for a description draft, the listing details the Poster gave. From the button on the listing form the street address is not sent;</li>
            <li>for the "Listing checkup" wording fix, the description the Poster wrote.</li>
          </UL>
          <P>
            <strong>Notes you paste into "Fill from notes".</strong> When a Poster pastes notes,
            in Ask Cuna or on the listing form, the whole text of those notes is sent to the AI provider so it can
            read them and pick out listing details (address, price, size, fees, amenities and the
            like). That includes anything else the notes contain, so remove what you do not want
            sent, such as another person's name, phone number or email address, before you paste.
            From the button on the listing form we do not store the notes at all: they are not
            saved to your listing, your account, our database or our logs. Notes pasted into Ask
            Cuna while you are signed in are part of that chat and are saved with it (see "Saved
            chats" below) until you delete the chat. In neither case is the answer cached. The form is only filled in on your
            screen, each filled field is marked for you to check, and nothing is saved until you
            post the listing yourself.
          </P>
          <P>
            We do not add your name, email address, phone number, account ID, IP address, saved
            listings, tour requests, messages to agents or rental application to anything we send
            to the AI provider. Please do not type personal or sensitive information into Ask
            Cuna; it is not needed and Ask Cuna does not use it. Anthropic processes
            what we send in order to return an answer, under its commercial terms, which do not
            allow it to train its models on this content.
          </P>
          <P>
            <strong>Searching the web.</strong> Ask Cuna looks in Cuna's own data first. When that
            does not hold the answer, or when Cuna has no listing that matches what you asked for,
            it may search the web, including for homes advertised on other websites. To do that, a
            search phrase written from your message is sent through Anthropic to the web search
            service it uses. That service receives the search phrase, not your name, account or IP
            address. Homes found this way are shown as link cards marked "Found on the web, not
            verified by Cuna." A card shows the basics as the other website states them (such as
            price, size and area), the name of that website, and a link to it. We do not copy other
            websites' photos or descriptions, and we do not keep a database of their listings. The
            linked pages belong to other organisations, whose own privacy policies apply when you
            open them.
          </P>
          <P>
            <strong>Finding a place you name.</strong> If you tell Ask Cuna where you need to get
            to, we first match the name against subway stations and neighborhoods we already hold.
            A street address is looked up with NYC GeoSearch, the city's public address service,
            which receives that address and our server's request, not your identity.
          </P>
          <P><strong>What we keep.</strong></P>
          <UL>
<li><strong>Saved chats, if you are signed in.</strong> Your conversations with Ask Cuna are saved to your account so you can come back to them, and you can organize them into folders you name. A saved chat holds what you typed, what Ask Cuna answered, and the cards and links it showed. You can delete any chat, or all of them, at any time, and they are deleted when you delete your account. Otherwise we keep them until you delete them. <strong>Who can see them:</strong> your chats are visible to you. They are never shown to Posters and are not used for advertising. The people who operate Cuna can access them only to fix a problem, to investigate misuse, or where the law requires it. If you are not signed in, your chat is not saved. It is held in your own browser tab and cleared when you close it. If you create an account while a chat is open, your browser keeps a copy, marked with the email address you typed, for up to 24 hours so the chat is still there after you confirm your email. That copy stays in your browser and only that account gets it back. It is removed once the chat is added to your account (a note that it was added, with no chat in it, stays for up to 24 hours), when you start a new chat or sign out, or the next time Cuna is opened in that browser after the 24 hours.</li>
            <li><strong>A usage record without content.</strong> For each request we record the date, which feature was used, the model, how much text was processed (token counts), how many web searches were run, an estimated cost, whether the daily allowance was reached and any error code. To apply the daily allowance, the record carries your account ID if you are signed in, or otherwise a scrambled code made from your IP address that changes every day and cannot be turned back into the address. It never contains your words, your notes or the answer.</li>
            <li><strong>A short-lived answer cache.</strong> To avoid asking the model the same thing twice, an answer may be stored for up to 30 days under a scrambled fingerprint of the request. The stored entry holds the answer only, with no account, no IP address and no readable copy of the request. Chat answers, answers that used web search, and anything from "Fill from notes" are never cached.</li>
            <li><strong>Neighborhood summaries</strong> written by the AI model are stored and shown on neighborhood pages, labelled "Written by Cuna's AI from public data". They are about places, not people.</li>
          </UL>
          <P>
            <strong>Your daily usage allowance.</strong> Each person can use a set amount of
            Ask Cuna each day, and there is a daily total for everyone together. The allowance is
            measured from the estimated cost of each answer (how much text the model processed and
            any web searches), using the usage record described above. You see it only as a
            percentage ("40% of today's AI used"), never as an amount. Signed-in users have a
            larger allowance than visitors who are not signed in. Answers served from the cache do
            not use any of it. When your allowance is used up, or the daily total is reached,
            Ask Cuna pauses until midnight New York time and the rest of Cuna keeps working.
          </P>
          <P>
            <strong>Actions Ask Cuna can offer you.</strong> Where this is switched on,
            Ask Cuna can offer to save a listing, save a search, or open a tour request for you. It does so
            only when you tap Confirm on a card that says exactly what will happen and what will be
            shared. Nothing you type can make it act by itself. A tour request started this way is an
            ordinary tour request: it uses the same form, shares only what you switch on there
            (section 5), and counts toward the same limits. Each action you confirm is listed in
            your Profile under "What Cuna did for you"; only you can see that list, and it
            is deleted with your account.
          </P>
          <P>
            <strong>How suggestions are made.</strong> Cuna recommends neighborhoods in
            NYC, listings on Cuna, and homes it finds on the web, based on what you share: price, size, commute, transit,
            amenities and similar criteria you state. Its recommendations of neighborhoods and of
            Cuna listings are built from Cuna's listings and from public data, each figure shown
            with its source and date. A web search is used only when that data does not cover your
            question or Cuna has no matching listing; homes found that way are shown separately,
            as link cards. Ask Cuna does not use, ask for or
            infer race, religion, national origin, family or marital status, age, disability,
            source of income or any other protected characteristic, and it will not answer
            questions about who lives in an area.
          </P>

          <H>9. The "New to NY" quiz (removed)</H>
          <P>
            The neighborhood quiz is no longer part of the Service. Nothing new is collected through
            it. Any in-progress answers the quiz kept in your browser are removed the next time you
            open Cuna. If you were signed in as a Renter and pressed "Save my results" before it was
            removed, those answers and the date you saved them stay on your account, where only you
            could read them, until your account is deleted or you ask us to delete them at
            support@hellocuna.com. Posters cannot see them and we do not use them.
          </P>

          <H>9A. Phone numbers, verification and sharing your contact details</H>
          <P>
            This section applies where phone verification is switched on. A verified phone number
            is optional. You can browse, save listings, use Ask Cuna and message people without
            one, and you can remove your number on your profile at any time.
          </P>
          <UL>
            <li><strong>How verification works.</strong> When you press Verify on your profile, we send the number you entered to Twilio, the company that delivers our verification codes, so it can send you a 6-digit code by text message, by a phone call or on WhatsApp. Twilio uses the number to deliver the code and to detect fraud. When you type the code, we ask Twilio whether it is right and, if it is, we record that the number is verified and when. Your email address and password remain how you sign in. Changing your number makes it unverified until you verify the new one.</li>
            <li><strong>Who sees your number.</strong> Nobody, unless you share it. Your verified number is visible only to you. We do not show other people a badge, a mark or any other sign that your phone is or is not verified.</li>
            <li><strong>Sharing your contact details in a conversation.</strong> Inside a conversation you can choose "Share my contact info". A card lists exactly what will be sent (your phone number, your email address, or both) and you tick each item yourself. A phone number can be shared only once it is verified. What you share appears in that one conversation, and in the email we send the other person about it, and nowhere else. <strong>It cannot be unsent</strong>: the other person keeps what you shared even if you later change or remove your number.{DEL && ' If you delete your account, the phone number and email address you shared are removed from the conversation on Cuna; the email we already sent the other person about it is outside our control.'} Until you share, the other person sees only your name and your messages.</li>
            <li><strong>Tour requests.</strong> A tour request includes your phone number only when your phone sharing switch is on and the number is verified. If it is not verified, the number is left out and the form tells you so.</li>
            <li><strong>What we record.</strong> For each code we record a count, the country of the number, how the code was sent (text, call or WhatsApp), the result (for example sent, verified, wrong code or expired) and an estimate of what it cost. To apply limits we keep a scrambled fingerprint of the number that cannot be turned back into the number. We never store the code, and we do not write your full number into our logs.</li>
            <li><strong>Limits.</strong> To prevent abuse we limit how many codes can be sent to one number and from one account, how many wrong tries a code allows, and how many accounts one number can be verified on (two). You need a confirmed email address before a code is sent.</li>
          </UL>

          <H>10. Automatic information and browser storage</H>
          <P>
            <strong>We set no cookies of our own and use no analytics or advertising trackers.</strong>{' '}
            The Service keeps a few things in your browser's local storage because it cannot work
            without them: the token that keeps you signed in, the random
            string used to count one listing view per visitor per day, the destination you typed into
            the commute calculator, a cached copy of the neighborhood map shapes, a note that this
            browser has signed in to Cuna (no account details), for up to an hour a note of the page
            you were on when you went to sign in or sign up, and, for up to 24 hours after you create
            an account while a chat is open, a copy of your signed-out chat with the email address
            you typed. It also keeps three small notes that only decide what Cuna shows you: how many
            times you have opened Cuna on this device and when the latest visit began (so the offer
            to install the app waits for a second visit), when you last closed that offer, and which
            one-time tips you have dismissed or switched off. Signing out
            clears that chat copy and the page note. Clearing your browser's site data removes all of them.
          </P>
          <P>
            The companies that host the Service keep ordinary technical logs. Vercel logs requests
            to the website, to our email function and to the scheduled job (the address requested,
            the time, the result, your IP address and browser type). Supabase logs requests to the
            database, sign-in and photo storage. These logs are kept for short periods set by each
            provider, measured in hours or days, and we do not combine them with your account to
            track you.
          </P>
          <P>
            Listing pages count views, one per visitor per New York day, using the random string
            described in Section 2. The Poster sees totals and a count per day; we do not keep a list
            of who viewed what, and the view records hold no account identifier.
          </P>

          <H>11. Your email choices</H>
          <P>
            <strong>Service emails</strong> are the direct result of something you did: the tour
            request or question you asked us to send, your confirmation copy, and password-reset
            emails from our sign-in provider when you request one. You cannot opt out of these while
            using those features, because they are the feature.
          </P>
          <P>
            <strong>Saved-listing summary emails</strong> come with saving a listing. They go out
            only when a listing you saved has changed, at most twice a day, and they stop when you
            unsave the listing (see "Alerts about listings you save" above). They are notices about
            something you asked us to watch, not promotions.
          </P>
          <P>
            <strong>Emails about new messages</strong> are sent when someone writes to you in a
            conversation. Every one carries an unsubscribe link that works without signing in, and
            Renters and Posters both have a switch on their profile (for a Renter, under More settings),
            "Email me new messages", which
            starts on. Switching it off stops the emails, including one already waiting to be
            sent; messages still arrive in your Cuna inbox. Several messages
            sent close together arrive as one email (Section 5A).
          </P>
          <P>
            <strong>Availability-check emails</strong> go to Posters only, every 14 days for each
            Active listing, plus one if a listing was set to Off-market because the check went
            unanswered. They are part of keeping a listing Active and cannot be switched off
            separately. They stop for a listing when it is no longer Active.
          </P>
          <P>
            <strong>Promotional emails.</strong> {OUTSIDE_ON
              ? 'We do not send promotional emails to people because they have an account. An email Cuna passes on to an agent about a home advertised on another website may carry a short note about posting listings on Cuna, with a button (section 5B), whether or not that agent also has a Cuna account; every such email has a "Don\'t email me again" link, and using it stops every email from Cuna to that address. If we ever start sending promotional emails to people because they have an account, we will ask first, every such email will carry an unsubscribe link, and saying no will not affect your account.'
              : 'We do not send any. If we ever start, we will ask first, every such email will carry an unsubscribe link, and saying no will not affect your account.'}
          </P>

          <H>12. How long we keep information</H>
          <UL>
            <li><strong>The record of each email Cuna sends</strong> (Section 5): kept for as long as we need it for those counts. It holds no name, no email address and none of the email's words, so it is not removed when an account is deleted.</li>
            {DEL
              ? <li><strong>Your account, preferences, search settings, saved searches, saved and hidden listings, quiz answers, notifications, phone number, team membership, and (for Posters) your licence details, bio and owner address</strong>: for as long as your account exists. Deleting your account removes them at once. If you own a team, deleting your account closes the team for its members.</li>
              : <li><strong>Your account, preferences, search settings, saved searches, saved and hidden listings, quiz answers, notifications, reports you sent, team membership, and (for Posters) your bio and owner address</strong>: for as long as your account exists. Deleting your account removes them.</li>}
            {DEL && <li><strong>Reports you sent</strong>: for as long as we need them to act on the report. If you delete your account, a report you sent stays as a count with its reason, without your name, your email address or your note.</li>}
            <li><strong>Your rental application and its documents</strong>: until you ask us to delete them (Section 8B), or until your account is deleted. Copies shared on a tour request stay with that request as described below.</li>
            <li><strong>Listing view records</strong>: one row per listing, per anonymous browser string, per day, with no account identifier; kept with the listing.</li>
            {DEL
              ? <li><strong>Tour requests and questions</strong>, including the shared details and any shared application copy: for as long as both accounts exist, because the Poster needs the record of who asked about their listing. When a Renter deletes their account, the requests and questions they sent are deleted. When a Poster deletes their account, the requests and questions Renters sent them are no longer linked to the Poster and are no longer shown to anyone; they stay stored as part of each Renter's own record until that Renter deletes their account. The copy already in the Poster's email inbox is theirs and outside our control.</li>
              : <li><strong>Tour requests and questions</strong>, including the shared details and any shared application copy: for as long as your account exists, because the Poster needs the record of who asked about their listing. When your account is deleted the records go with it. The copy already in the Poster's email inbox is theirs and outside our control.</li>}
            {DEL
              ? <li><strong>Conversations and messages</strong>: a message you send is delivered to the other person and stays in the conversation for them. If you delete your account, the messages you sent stay visible to the other person, shown as from "Deleted user", with no name and no link to you. The conversation is closed, so nobody can add to it. Your read markers go, and contact details you shared in a conversation are removed from it. A conversation is deleted completely once both people have deleted their accounts, or when we remove the single listing it is about at a Poster's request. Blocking a conversation closes it but does not delete it. When you delete your account we cancel the notification emails that are still waiting to be sent about your messages; an email about a message you sent in the last few minutes may still be delivered. Copies in either person's email inbox are theirs and outside our control.</li>
              : <li><strong>Conversations and messages</strong>: until either person's account is deleted or the listing is removed; any of those removes the whole conversation for both people, together with its read markers and any reports on it. Blocking a conversation closes it but does not delete it. Copies in either person's email inbox are theirs and outside our control.</li>}
            <li><strong>Your choice about message emails</strong>: for as long as your account exists.</li>
            <li><strong>The record of emails sent about messages</strong> (times, counts and the provider's reference; no text): with the conversation.</li>
            <li><strong>Availability-check dates</strong>: with the listing.</li>
            {DEL
              ? <li><strong>Listings, their status and price history, and their open houses (including cancelled ones)</strong>: for the life of the listing. Posters cannot delete a single listing; a De-listed listing stays stored and viewable at its own link. When a Poster deletes their account, every listing of theirs comes off Cuna. A listing that nobody else saved, asked about, wrote about or reported, and that we have not flagged for review, is deleted, with its history, open houses, view counts and any notifications about it. Any other listing is kept so that other people's saves, requests, conversations and reports are not lost: it is taken off the market (marked De-listed if it was still listed), its upcoming open houses are cancelled, and the Poster's name, contact details, description, photos, floor plans and video links are removed from it. What stays is the address, the facts of the home, the price and the status and price history, viewable at the listing's own link. If we remove a listing at a Poster's request, its history, open houses, tour requests, questions, saves and the notifications about it go with it.</li>
              : <li><strong>Listings, their status and price history, and their open houses (including cancelled ones)</strong>: for the life of the listing. Posters cannot delete a listing; a De-listed listing stays stored and viewable at its own link. If we remove a listing at a Poster's request, its history, open houses, tour requests, questions, saves and the notifications about it go with it.</li>}
            {DEL
              ? <li><strong>Photos and documents</strong>: when you delete your account, your listing photos, floor plans and rental application documents are removed from our storage before the account is deleted. A photo that was already opened in someone's browser, or held for a short time by the network that delivers our images, can remain there for about an hour. If we remove a single listing at a Poster's request while the account stays, its photo files may remain in our storage until we clear them; email us and we will remove them straight away.</li>
              : <li><strong>Photos</strong>: when a listing is removed, its photo files may remain in our storage until we clear them. Email us and we will remove them straight away.</li>}
            {DEL && <li><strong>Phone verification history</strong>: counts, country, result and estimated cost are kept to enforce our limits. When you delete your account these records no longer point to you, and the scrambled fingerprint of your number is removed from them.</li>}
            {DEL && <li><strong>Ask Cuna usage counts</strong>: counts, model and estimated cost, never what you typed or what Cuna answered. When you delete your account these records no longer point to you.</li>}
            <li><strong>Technical logs</strong>: hours to days, at our providers.</li>
            <li><strong>Backups</strong>: our database provider keeps no automatic backups on our current plan. If we take a copy of the database for safekeeping, information deleted afterwards can remain in that copy until the copy is replaced or discarded.</li>
          </UL>
          <P>
            We may keep limited information longer where the law requires it, to resolve a dispute,
            or to enforce our Terms, and we will tell you if that applies to your request.
          </P>

          <H>13. Your rights, and how to use them</H>
          <P>These apply to everyone who uses Cuna, wherever you live:</P>
          <UL>
            <li><strong>See your information.</strong> Ask us and we will send you a copy of the personal information we hold about you, in a common file format.</li>
            <li><strong>Correct it.</strong> You can edit your name, phone, preferences, sharing switches, saved searches and (for Posters) licence details, bio and owner address on your profile. Email us for anything you cannot change yourself.</li>
            <li><strong>Delete parts yourself.</strong> Saved searches and saved listings can be deleted by you on the spot, without asking us.</li>
            {DEL
              ? <li><strong>Delete your account.</strong> Open Profile (for a Renter, under More settings) and choose "Delete my account". You will see what is removed and what stays, and you confirm by typing DELETE. Your account and the personal information tied to it are deleted at once, as described in Section 12, and this cannot be undone. Messages you already sent to another person stay visible to them, shown as from "Deleted user". If you cannot sign in, or you run an admin account, email us from the address on the account and we will delete it for you. Information that already left Cuna, such as an email delivered to someone's inbox, and any safekeeping copy of our database described in Section 12, are not changed by deleting your account.</li>
              : <li><strong>Delete it.</strong> Email us from the address on your account and ask. We will delete your account and the personal information tied to it, as described in Section 12, except where we must keep something for a legal reason, and we will tell you if so.</li>}
          </UL>
          <P>
            To make any request, email <strong>support@hellocuna.com</strong> or write to Cuna LLC,
            433 Broadway, New York, NY 10013. We will confirm it is you by replying to the email
            address on your account, and we will respond within a reasonable time and tell you if
            we need longer. We will never treat you differently for making a request. Depending on
            where you live, your state's law may give you further rights, including the right to
            appeal a decision we make; use the same address for those.
          </P>

          <H>14. We do not sell your information</H>
          <P>
            We have never sold or rented personal information and we do not share it for
            advertising. There are no advertising trackers on the Service, so there is nothing to
            opt out of; if that ever changes, this policy will say so before it does.
          </P>

          <H>15. Children</H>
          <P>
            The Service is for people 18 and older. We do not knowingly collect personal information
            from anyone under 18, and in no event from children under 13. If we learn that we have,
            we will delete it. If you believe a minor has given us information, email us.
          </P>

          <H>16. Links to other sites</H>
          <P>
            Some pages link to outside sites. Replies to
            tour-request and question emails happen in your and the Poster's own email services.
            Those sites and services have their own privacy practices, which we do not control.
          </P>

          <H>17. Security</H>
          <P>
            Passwords are stored hashed, connections use HTTPS, and database rules restrict each
            user to the rows they are allowed to see. Application documents live in a private
            storage area that is not listable or readable by anyone but you, and by the Poster of a
            listing for the files you chose to share on a request to them, through short-lived links. Access by our team is limited to what
            operating the Service needs. No system is perfectly secure, so please use a strong,
            unique password and email us immediately if you suspect someone else has used your
            account.
          </P>

          <H>18. Users outside the United States</H>
          <P>
            The Service is operated from the United States, is intended for people looking for
            homes in New York, and stores information in the United States. If you use it from
            elsewhere, your information will be processed and stored there.
          </P>

          <H>19. Changes to this policy</H>
          <P>
            The date at the top is the date this version took effect. If we make a material change,
            we will tell you before it takes effect, by a notice on the Service or by email to the
            address on your account, and we will update the date. Using the Service after a change
            takes effect means you accept the updated policy.
          </P>

          <H>20. Contact</H>
          <P>
            Questions, requests or concerns about your privacy, including deletion and other
            privacy-rights requests:
          </P>
          <P>
            Cuna LLC<br />
            433 Broadway<br />
            New York, NY 10013<br />
            <strong>support@hellocuna.com</strong>
          </P>
          </LegalPage>
  )
}
