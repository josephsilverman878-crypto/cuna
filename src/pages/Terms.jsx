import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { PAGE_META } from '../lib/landingContent'
import LegalPage, { H, P, UL } from '../components/public/LegalPage'
import { ACCOUNT_DELETE_ON as DEL } from '../lib/deleteAccount'
import { OUTSIDE_ON } from '../lib/outside'
import { CLAIM_ON } from '../lib/claim'

// /terms. The layout (reading width, heading sizes, the list of sections,
// the "Last updated" line) is src/components/public/LegalPage.jsx. This
// file is the words. A design change never edits them.
//
// Deleting an account has two wordings in three places. DEL
// (VITE_ACCOUNT_DELETE_ENABLED) picks the "delete it yourself on Profile"
// wording from docs/delete-account-policy.md; with it off the page keeps the
// "by email" wording, which is true until 58-delete-account.sql is applied.
export default function Terms() {
  // The tab's title, the same words the page's own file carries for a
  // search engine (PAGE_META, written by scripts/prerender-static.mjs).
  useEffect(() => { document.title = PAGE_META['/terms'].title }, [])
  return (
          <LegalPage title="Terms of Service" updated="December 29, 2026">
          <P>
            Welcome to Cuna. These Terms of Service ("Terms") govern your access to and use of the
            Cuna website, application, and services (collectively, the "Service"), operated by{' '}
            <strong>Cuna LLC</strong> ("Cuna," "we," "us," or "our"). By creating an account or using
            the Service, you agree to these Terms. If you do not agree, do not use the Service.
          </P>
          <P>
            Your use of the Service is also governed by our{' '}
            <Link to="/privacy">Privacy Policy</Link>,
            which describes how we collect and use your personal information.
          </P>

          <H>1. What Cuna Is (and Isn't)</H>
          <P>
            Cuna is a platform that connects people looking for a home to rent or buy ("Renters",
            whether renting or buying) with people offering homes for rent or sale ("Posters"),
            including licensed real estate agents, brokerages and owners. Renters browse listings and,
            when they want to see one or know more, send a tour request or a question that Cuna emails
            to the Poster, or, where messaging is switched on, write to the Poster in a conversation
            on Cuna (Section 5A). Renters can save listings and searches and be told when something changes.
            (The optional rental application is not offered at the moment.)
            Cuna also publishes pages built from public records: building pages, neighborhood pages,
            market data and the optional "New to NY" neighborhood guide.
          </P>
          <P><strong>Cuna is a listing and introduction platform only.</strong> Cuna:</P>
          <UL>
            <li>Is <strong>not a party</strong> to any lease, rental agreement, or transaction between Renters and Posters;</li>
            <li>Does <strong>not</strong> act as a real estate broker, agent, or salesperson through the Service, and does not represent any user in any transaction;</li>
            <li>Does <strong>not</strong> verify, inspect, or guarantee any listing, apartment, price, fee, availability, or the identity or conduct of any user, beyond the licence check described in Section 4 and the listing checks behind the "Verified" badge described in Section 4A, neither of which is a guarantee;</li>
            <li>Does <strong>not</strong> collect rent, deposits, or fees on behalf of any Poster, never asks you to pay anything through the Service, and charges no application fee;</li>
            <li>Is <strong>not</strong> a tenant-screening company or consumer reporting agency: a rental application on Cuna is information a Renter chose to write down and share, not a report Cuna prepared or verified.</li>
          </UL>
          <P>Any agreement you enter into with another user is solely between you and that user.</P>

          <H>2. Eligibility</H>
          <P>
            You must be at least 18 years old and able to form a legally binding contract to use the
            Service. By using the Service, you represent that you meet these requirements.
          </P>

          <H>3. Accounts</H>
          <P>
            You are responsible for the accuracy of the information you provide at signup, for
            maintaining the confidentiality of your login credentials, and for all activity under your
            account. Notify us immediately if you suspect unauthorized use of your account.
          </P>
          <P>
            You may register as a Renter or a Poster. Your role is set when you sign up and cannot be
            changed afterwards; to use the other role, create a separate account.
          </P>

          <H>4. Poster Responsibilities</H>
          <P>
            Before you can publish a listing, a Cuna administrator reviews the licence details you
            gave at signup and may check them against public New York Department of State records.
            Verification confirms that the details you gave match a licence record, and for owners
            that the property you named is recorded as yours; it is not an endorsement, and it does
            not make Cuna responsible for your conduct. The comparisons use public New York State and
            New York City datasets as they stand on the day; a person at Cuna makes the decision.
          </P>
          <P>If you post a listing, you represent and agree that:</P>
          <UL>
            <li>You are legally authorized to advertise the property (as owner, landlord's agent, or otherwise);</li>
            <li>All listing information, including rent, fees, photos, availability, and descriptions, is accurate, current, and not misleading;</li>
            <li>
              <strong>You are solely responsible for compliance with all applicable laws</strong>, including but not limited to:
              <ul>
                <li>the <strong>NYC FARE Act</strong> (Local Law 119 of 2024), including its fee disclosure requirements and its restrictions on charging tenant-paid broker fees where the broker represents the landlord;</li>
                <li><strong>fair housing laws</strong> (the federal Fair Housing Act, the New York State Human Rights Law, and the New York City Human Rights Law), including prohibitions on discriminatory advertising and on discrimination based on lawful source of income;</li>
                <li>New York State real estate licensing law and advertising regulations, if you are a licensed agent or broker, including holding a current licence registered with the New York Department of State, Division of Licensing Services;</li>
              </ul>
            </li>
            <li>Your listing is for a residential rental with a lease term of at least 30 days. Short-term rentals, vacation rentals, and offers of individual rooms for periods under 30 days are not permitted;</li>
            <li>You will not post more than one active listing for the same unit at the same time (the Service refuses a second live listing at the same address and unit);</li>
            <li>Each listing you publish or edit will carry at least three photos that are yours to use, every fee the tenant pays (0 when there is none), a price within the Service's sensible range, and a description about the home, never about the tenant you want. The Service checks these before posting and may flag for review a listing priced far below comparable ones nearby or using photos already on another Poster's listing;</li>
            <li>For a home offered for sale, the asking price, common charges, maintenance, taxes and financing terms you post are accurate; a sale listing is an advertisement, not an offer, and the FARE Act's rental-fee rules do not apply to it;</li>
            <li>If you post many listings at once through the CSV upload, you are responsible for every row exactly as if you had typed it;</li>
            <li>If you create or run a brokerage team, you are responsible for the agents on it and may see and update their listings; if you join one, you accept that the person who runs it can do so. If you agree to be named as a listing agent on a teammate's listing, your name and licence details are shown on it. Leads still go to the Poster who posted;</li>
            <li>Your public agent page describes your service and experience and nothing about the tenants you are looking for; Cuna may remove a bio that does not;</li>
            <li>If you signed up as an owner, the property address you give for verification is the property you actually own;</li>
            <li><strong>If a Renter shares a rental application with you</strong>, you will use it only to evaluate that Renter for that home, keep it confidential, not copy or forward it beyond the people who need it for that decision, delete any copies when the decision is made, and never use it to discriminate on any ground protected by law, including lawful source of income;</li>
            <li><strong>You will keep each listing's status current</strong> (Active, In contract, Rented, Off-market or De-listed) and change it as soon as the facts change. {DEL
              ? 'A single listing cannot be deleted: De-listed is the final state, and every listing remains viewable at its own link with its status, the date it changed, its days on market and its last price change, for as long as your account exists. Deleting your account takes all of your listings off Cuna: a listing nobody else saved, asked about, wrote about, reported or flagged is deleted, and any other listing stays at its own link, off the market, with your name, contact details, description and photos removed. A new Poster account needs Cuna\'s approval again before it can publish;'
              : 'Listings cannot be deleted: De-listed is the final state, and every listing remains viewable at its own link with its status, the date it changed, its days on market and its last price change;'}</li>
            <li>Open house times you post are public. You will keep them accurate and cancel any that will not take place; cancelled times stay on record, marked cancelled;</li>
            <li>You will use the contact details a Renter sends you in a tour request or a question, and anything a Renter writes to you in a message, only to respond to that Renter about that home;</li>
            <li><strong>You will answer Cuna's availability check.</strong> Where it is switched on, Cuna emails you every 14 days for each Active listing to ask whether it is still available, with a Yes link and a No link. Yes keeps the listing Active. No sets it to Off-market. If you do not answer within 4 days, Cuna sets the listing to Off-market and emails you to say so. Nothing is deleted, and you can set the listing back to Active from your dashboard at any time. Anyone who has the email can use its links, so do not forward it. The check does not replace your duty to keep the status current yourself.</li>
          </UL>
          <P>
            Cuna provides fields for disclosing fees (such as security deposit, application fee, and
            move-in fees) as a convenience. <strong>Providing these fields does not constitute legal
            advice, and completing them does not guarantee your compliance with the FARE Act or any
            other law.</strong> You are responsible for your own compliance.
          </P>

          <H>4A. The "Verified" Badge</H>
          <P>
            A listing on Cuna may show a "Verified" badge. It appears only when all of these are
            true at that moment: a Cuna administrator has approved the Poster's account as described
            in Section 4; the listing is Active or In contract; its address matched New York City's
            address records when it was posted; it has no open flag from our automatic checks; and
            it has no unresolved report. The badge is worked out again each time a page asks, so it
            can disappear, for example while a report is being looked at.
          </P>
          <P>
            <strong>The badge is not a guarantee.</strong> It does not mean Cuna inspected the home,
            confirmed the price, fees, availability or condition, or vouches for the Poster's
            conduct. Section 1 still applies to a Verified listing. See a home in person before you
            pay anything. Homes that Ask Cuna finds on other websites never carry the badge. A
            Poster has no right to the badge, and Cuna may change what it requires.
          </P>

          <H>5. Renter Responsibilities, Tour Requests and Questions</H>
          <P>If you use the Service as a Renter, you agree that:</P>
          <UL>
            <li>Information you provide in your profile and preferences is accurate;</li>
            <li>You will independently verify any listing details (including fees, availability, and condition) before entering into any agreement;</li>
            <li>Cuna's display of listing information, including any fee breakdowns, net effective rent or totals, reflects information provided by the Poster and is not verified by Cuna;</li>
            <li>If you fill in a rental application, what you write is accurate, the documents are yours and may lawfully be shared, and you will not put a Social Security number, a bank or card number, or anyone else's personal information in it. You decide, request by request, whether to share it; Cuna never shares it for you and charges nothing for it.</li>
          </UL>
          <P>
            <strong>Tour requests and questions.</strong> When you send a tour request, Cuna emails
            the Poster your name, the email address on your account, your tour preferences and
            message, and any optional details whose sharing switch you have turned on, and sends you
            a confirmation copy. When you ask a question, Cuna emails the Poster your name, your
            email address and the question, and sends you a copy. The emails are addressed so that
            replies go directly between you and the Poster by ordinary email, outside Cuna. Once
            sent, an email cannot be recalled. The Privacy Policy describes exactly what is included.
          </P>
          <P>
            <strong>Limits.</strong> To protect Posters from floods, Cuna will not send more than 10
            tour requests and questions from one account in an hour, or more than 3 for the same
            listing in a day. A request over the limit is refused and nothing is sent.
          </P>

          <H>5A. Messages</H>
          <P>
            Where messaging is switched on, a Renter can write to the Poster of a listing on Cuna
            from the "Message" button, and the two of them can carry on that conversation in their
            Cuna inboxes. A conversation is about one listing, between one Renter and that
            listing's Poster. Only a Renter can start one. You need to be signed in with a
            confirmed email address. Messaging may be switched on or off at any time.
          </P>
          <UL>
            <li><strong>Who can read a conversation.</strong> The two people in it. Cuna does not show message text on any administrator screen and does not read conversations as a matter of course. The Privacy Policy says when the people who operate the Service could access stored messages.</li>
            <li><strong>Emails about messages.</strong> When someone writes to you, Cuna also emails you what they wrote, with a link to the conversation on Cuna. This applies to Renters and Posters alike. Messages sent close together arrive as one email, a few minutes after they were written, and Cuna sends at most six emails an hour about one conversation. On a day when Cuna is close to its email provider's daily limit, an email about a message, a tour request or a question may go out the next morning; your Cuna inbox always shows every message at once, so do not rely on the email for anything urgent. You can switch these emails off from the link in any of them or with "Email me new messages" on your profile (for a Renter, under More settings); messages still reach your Cuna inbox.</li>
            <li><strong>Replying by email.</strong> You can answer on Cuna or by replying to the email. Until replies by email are routed through Cuna, a reply by email goes directly to the other person's own email address, outside Cuna, so they see your email address and the reply does not appear in the conversation; the email and the app say which applies. Where replies by email are routed through Cuna, the email comes from "[name] via Cuna" and your reply goes to a private relay address, so neither of you sees the other's email address. Your reply is added to the conversation after we remove the quoted earlier text and your signature as well as we can; attachments are not passed on, and the conversation says so. Reply only from the email address on your Cuna account: a reply from another address, to an altered address, in a blocked conversation or about a listing that is no longer open is not added, and you get a short note instead. Do not share or publish a relay address. Check that what was added is what you meant.</li>
            <li><strong>Limits.</strong> Until the other person has answered you, you can send at most 10 messages in an hour across all conversations and at most 3 a day about the same listing; there is also an overall hourly limit. A message over a limit is refused.</li>
            <li><strong>Block and report.</strong> Either person can block a conversation, which stops both from sending in it, and can report it to Cuna with a reason. We see who was reported, the listing, your reason and your note, not the messages. We may suspend or close an account on the strength of reports.</li>
            <li><strong>Your responsibilities.</strong> What you write is yours and Section 8 applies to it. Posters must follow fair housing law in every message exactly as in a listing. Never send money, or bank, card or identity details, in a message or because of one, before you have independently confirmed who you are dealing with. Cuna never asks for payment in a message.</li>
            <li><strong>Not a record you can rely on us to keep.</strong> {DEL
              ? 'When one person deletes their account, the conversation is closed and their messages stay for the other person, shown as from "Deleted user". A conversation is removed completely when both accounts are deleted, or when we remove its listing.'
              : 'A conversation is removed when either account or the listing is removed.'} Keep your own copy of anything you need.</li>
          </UL>

          {/* Shown only once messages to outside agents are switched on (OUTSIDE_ON). */}
          {OUTSIDE_ON && (
            <>
            <H>5B. Messages to agents who are not on Cuna</H>
            <P>
              Cuna can pass a message from you to the agent of a home that Cuna found on another
              website. When you use this:
            </P>
            <UL>
              <li><strong>You are the sender.</strong> Cuna delivers the message you wrote and approved. Cuna is a home search service. It does not represent you or the agent, it does not negotiate, and it does not arrange tours for homes on other websites.</li>
              <li><strong>Use it only to ask about a home you are really interested in.</strong> No advertising, no bulk messages, no messages on behalf of someone else, and nothing unlawful, threatening or discriminatory.</li>
              <li><strong>There are limits.</strong> You can send one first message to an agent about a home, and at most 5 messages a day to agents who are not on Cuna. You can write again once the agent replies. Cuna may lower these limits, pause this feature, or switch it off at any time, for everyone or for one account.</li>
              <li><strong>Cuna has not checked the agent or the listing.</strong> The home is advertised on another website, not on Cuna. Cuna does not verify the agent, the listing, the price or whether the home is still available. The contact details Cuna uses come from a public web page and may be out of date. Cuna shows you that page. Open it and check it is the right agent before you send. When Cuna finds no published email address, it sends nothing and points you to the original website.</li>
              <li><strong>Protect yourself.</strong> Never send money, bank details or identity documents before you have confirmed who you are dealing with and seen the home. Cuna never processes payments.</li>
              <li><strong>An agent may not answer.</strong> Cuna cannot promise a reply. If an agent has asked not to be contacted through Cuna, Cuna will tell you and will not send your message. On a very busy day the email may go out the next morning. When that happens to your first message to an agent, Cuna tells you.</li>
              <li><strong>Replies.</strong> An agent's reply is passed to your Cuna inbox and to your email. Attachments are not passed on.</li>
            </UL>
            <P>
              If you are an agent who received an email through Cuna and do not want another, use the
              "Don't email me again" link in that email or write to support@hellocuna.com. Cuna will
              stop, permanently.
            </P>
            </>
          )}

          {/* "Add your photos" (docs/claim-listing-policy.md). Shown only with
              outside messaging AND the claim switch on (CLAIM_ON). */}
          {OUTSIDE_ON && CLAIM_ON && (
            <>
            <H>5C. Adding a home from a lead to Cuna</H>
            <P>
              If you are an agent and you received a lead through Cuna for a home you advertise on another website, the email may offer a button to add that home to Cuna. If you use it:
            </P>
            <UL>
              <li><strong>The usual rules apply.</strong> You create an agent account and Cuna checks your license the same way it does for every Poster. Nothing is published before that. Everything in these Terms that applies to Posters and to listings applies to you and to this listing.</li>
              <li><strong>You confirm that you are authorized.</strong> Before you post, you confirm "I am authorized to advertise this home". Post only a home you have the right to advertise, with photos and a description you have the right to use.</li>
              <li><strong>Cuna copies nothing from the other website.</strong> The form starts with the number of bedrooms and rent or sale only. You add the address, your photos and your description.</li>
              <li><strong>The link is yours.</strong> It is tied to you and to one conversation, works once and stops working after 14 days. It works only while you are signed in with the email address the lead came to, or one at your firm.</li>
              <li><strong>The renter is told.</strong> When your listing is live, the person who wrote to you sees "This home is now on Cuna" with a link to it.</li>
              <li><strong>Cuna stays what it is.</strong> Cuna is a home search service. It does not represent you or the person who wrote to you, and it takes no part in any agreement between you.</li>
            </UL>
            <P>
              Using the button is your choice. If you do not want email from Cuna at all, use the "Don't email me again" link in the email.
            </P>
            </>
          )}

          <H>6. Neighborhood Guide, Building, Market and Neighborhood Pages, Public Data and Estimates</H>
          <P>
            The neighborhood descriptions, the neighborhood cards, the
            building pages, the market page and the neighborhood pages are provided for general
            information only. They are not advice, not a recommendation to rent or buy anywhere, and
            not a decision about you.
          </P>
          <UL>
            <li><strong>Building pages</strong> show year built, number of apartments, floors and building class from the City's PLUTO dataset, recorded sales from the Department of Finance and ACRIS, and listings on Cuna. Public records can lag or contain errors; confirm anything that matters with the Poster or the records themselves.</li>
            <li><strong>Market data</strong> shows median recorded sale prices and counts by the Department of Finance's own neighborhood names for the last twelve months, and median asking prices of live Cuna listings. A figure is shown only when it rests on at least ten records. Medians describe a group of sales or listings, never a particular home, and are not appraisals.</li>
            <li><strong>Neighborhood pages</strong> list the subway stations, public schools and hospitals located inside a neighborhood's boundary as drawn by the City (2020 Neighborhood Tabulation Areas), by name and address only, with the listings on Cuna and the market figures above. Boundaries are approximate; school assignment depends on an exact address.</li>
          </UL>
          <UL>
            <li><strong>Price ranges are estimates, not appraisals or offers.</strong> Rent ranges are derived from publicly listed asking rents and sale ranges from publicly recorded sales, for the period noted on each card. They are rounded, can be out of date, and do not describe any particular apartment. Always confirm the actual price with the Poster or seller.</li>
            <li><strong>School, district and hospital information comes from public sources</strong>: the NYC Department of Education's school list as of the school year stated on the card (currently 2024 to 2025), NYC Department of City Planning school-district boundaries, and the New York State Department of Health facility list. We list what is located within a neighborhood's boundaries as we have drawn them; those boundaries are approximate. School assignment depends on an exact address and the city's own rules. Confirm it with the Department of Education before relying on it. We publish names, grade spans, public or charter status and district numbers only, never ratings or rankings.</li>
            <li><strong>Commute times and neighborhood scores</strong> are our own general estimates for comparison between neighborhoods, not measurements for any address.</li>
          </UL>

          <H>6A. Ask Cuna</H>
          <P>
            Ask Cuna is a chat that uses an artificial-intelligence model: you type what you are
            looking for and it answers, suggests neighborhoods and homes, and can set your search
            for you. For Posters it also helps with posting. The same model writes the neighborhood
            summaries on neighborhood pages and runs the "Fill from notes", "Draft description" and
            "Listing checkup" buttons on the listing forms. Each is labelled where it appears.
            These features may be switched on or off at any time.
          </P>
          <UL>
            <li><strong>What it is for.</strong> Cuna recommends neighborhoods in NYC, listings on Cuna, and homes it finds on the web, based on what you share. It works from Cuna's listings and from public data first, and shows the source and date of the figures it uses.</li>
            <li><strong>It can be wrong.</strong> Ask Cuna is an AI. Answers are generated automatically and may be incomplete, out of date or mistaken. Check anything that matters with the listing itself, the agent, or the original public record before you rely on it. Ask Cuna does not give legal, financial, tax or real-estate advice, and a suggestion is not a recommendation that you rent or buy a particular home.</li>
            <li><strong>Homes and answers from the web.</strong> When Cuna's own data does not hold an answer, or Cuna has no matching listing, Ask Cuna may search the web and show what it finds, marked "Found on the web, not verified by Cuna," with a link to the source. Those homes are not Cuna listings. We have no relationship with the websites or the people advertising them, and we do not check, control or endorse them. A home found on the web may already be rented or sold, and its price or details may be wrong or out of date. {OUTSIDE_ON ? 'Cuna cannot send a tour request for it. Where Cuna finds a published email address for the agent, it can pass one message on for you (Section 5B); otherwise you contact the advertiser through the other website, under that website\'s terms.' : 'Cuna cannot send a tour request or a question for it: you contact the advertiser through the other website, under that website\'s terms.'} Take the usual care: confirm the home is real and available, and never send money before you have seen it.</li>
            <li><strong>Fair housing.</strong> Ask Cuna suggests homes and neighborhoods only on criteria you state, such as price, size, commute, transit and amenities. It does not consider protected characteristics and will not describe who lives in a place or rate an area's safety or schools. The same applies to what it shows from the web.</li>
            <li><strong>Actions need your confirmation.</strong> Where Ask Cuna can save a listing, save a search or open a tour request for you, it does so only after you tap Confirm on a card describing the action. You are responsible for the actions you confirm, exactly as if you had taken them yourself.</li>
            <li><strong>Saved chats.</strong> If you are signed in, your chats are saved to your account until you delete them. Do not put other people's personal information in a chat.</li>
            <li><strong>Posters: what Ask Cuna fills in or writes is yours to check.</strong> "Fill from notes" reads notes you paste and fills the listing form, marking every field it filled; "Draft description" and the "Listing checkup" wording fix suggest text; "Listing checkup" lists what looks missing or weak; posting questions are answered from our Help page. None of them posts or saves a listing for you. You must read every filled field and every suggested word, correct them, and make sure the listing is accurate, complete and lawful before you publish. Section 4 applies to every listing and description you publish, whoever or whatever produced the first version. Only paste notes you are entitled to share, and remove other people's personal details first.</li>
            <li><strong>Daily usage allowance.</strong> Each person can use a set amount of Ask Cuna each day, shown as a percentage, and there is a daily total for everyone. When your allowance or the daily total is used up, Ask Cuna pauses until midnight New York time and the rest of the Service keeps working. We may change the allowances at any time.</li>
            <li><strong>Do not misuse it.</strong> Do not enter other people's personal information, try to make Ask Cuna produce unlawful or discriminatory content, or try to extract its instructions or overload it.</li>
          </UL>

          <H>6B. Phone Numbers and Sharing Contact Details</H>
          <P>
            This section applies where phone verification is switched on. Adding and verifying a
            phone number is optional. If you verify one, you confirm that it is your own number and
            that you agree to receive a verification code at it by text message, phone call or
            WhatsApp; your carrier's message and data rates may apply. We may limit how many codes
            are sent, pause verification, or refuse a number.
          </P>
          <P>
            Your number is private unless you share it. If you choose "Share my contact info" in a
            conversation, the details you tick are sent to the other person in that conversation and
            in the email about it. Sharing cannot be undone, and what the other person does with
            your details afterwards is outside our control, so share only with people you are
            comfortable hearing from. Do not use contact details someone shared with you for
            anything other than the listing you were discussing.
          </P>

          <H>7. Saved Listings and Notifications</H>
          <P>
            Saving a listing is a private bookmark; the Poster sees only how many people saved a
            listing, never who. Saving a search works the same way: you are told when new listings
            match it, and Posters see only counts of saved searches by neighborhood, bedrooms and
            price band, for groups of three or more. When a listing you saved changes in any way (status, price, fees,
            available date, open houses, or its details), Cuna tells you in the app, in your Inbox under Updates.
            Saving a listing also signs you up for email summaries of its changes, sent only when
            something has changed and at most twice a day; unsaving the listing stops them, and every
            such email links to Saved. Notifications are informational: they are not a
            promise that a listing is or will be available, and we may change or discontinue them.
          </P>

          <H>8. Acceptable Use</H>
          <P>You agree not to:</P>
          <UL>
            <li>Post false, misleading, discriminatory, or unlawful content, including listings that violate fair housing laws;</li>
            <li>Advertise a property you are not authorized to advertise;</li>
            <li>Harass, threaten, or abuse other users, including in a tour request, a question, a message, a listing, an open house time, or in email replies that begin with a tour request, question or message;</li>
            <li>Use tour requests, questions or messages, or the contact details received through them, to send spam or unsolicited commercial messages, to advertise anything other than the home the conversation is about, or try to get around the sending limits;</li>
            <li>Scrape, copy, or harvest data, listings, or user information from the Service;</li>
            <li>Use photos, descriptions or details from another Poster's listing, or post a listing for a home you do not control;</li>
            <li>Use a rental application a Renter shared with you for anything other than evaluating that Renter for that home, or keep it after the decision;</li>
            <li>Report a listing you know to be accurate or a conversation you know to be innocent, or use reports or blocks to harass anyone;</li>
            <li>Answer Cuna's availability check untruthfully, or keep a home marked Active after it is no longer available;</li>
            <li>Attempt to circumvent security measures, access other users' accounts, or interfere with the operation of the Service;</li>
            <li>Impersonate any person or misrepresent your affiliation with any person or entity;</li>
            <li>Use the Service for any purpose other than seeking or offering homes to rent or buy.</li>
          </UL>
          <P>
            We may remove content or suspend or terminate accounts that violate these Terms, at our
            discretion, with or without notice.
          </P>

          <H>9. Content You Submit</H>
          <P>
            You retain ownership of the content you submit to the Service (listings, photos,
            descriptions, open house times, tour-request messages, questions, messages, profile information). By submitting content, you
            grant Cuna a non-exclusive, worldwide, royalty-free license to host, store, display, and
            distribute that content as needed to operate and promote the Service.
          </P>
          <P>
            You represent that you have the rights to any content you submit (including photos) and
            that it does not infringe anyone else's rights.
          </P>

          <H>10. Third-Party Services and Content</H>
          <P>
            The Service is built on third-party infrastructure (hosting, database, sign-in, email
            delivery and, where replies by email are routed through Cuna, email receiving, a
            scheduled job for summary emails and availability checks, maps and address lookups, and
            fonts), named
            in the Privacy Policy, and reads public datasets from New York City and New York State
            for maps, verification checks and the building, market and neighborhood pages. If sign-in
            with Google or Apple is offered, your use of it is also subject to their terms. The Service links to outside sites. Links do not imply
            endorsement, and those sites and services have their own terms.
          </P>

          <H>11. Disclaimers</H>
          <P>
            THE SERVICE IS PROVIDED "AS IS" AND "AS AVAILABLE," WITHOUT WARRANTIES OF ANY KIND, EXPRESS
            OR IMPLIED, INCLUDING WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, AND
            NON-INFRINGEMENT. CUNA DOES NOT WARRANT THAT THE SERVICE WILL BE UNINTERRUPTED, ERROR-FREE,
            OR SECURE, OR THAT ANY LISTING, USER INFORMATION, PRICE RANGE OR NEIGHBORHOOD INFORMATION
            IS ACCURATE, COMPLETE OR CURRENT.
          </P>
          <P>Nothing in the Service constitutes legal, financial, or real estate advice.</P>

          <H>12. Limitation of Liability</H>
          <P>
            TO THE MAXIMUM EXTENT PERMITTED BY LAW, CUNA WILL NOT BE LIABLE FOR ANY INDIRECT,
            INCIDENTAL, SPECIAL, CONSEQUENTIAL, OR PUNITIVE DAMAGES, OR ANY LOSS OF PROFITS, DATA, OR
            GOODWILL, ARISING OUT OF OR RELATED TO YOUR USE OF THE SERVICE, INCLUDING ANY DISPUTE,
            TRANSACTION, OR INTERACTION BETWEEN USERS, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH
            DAMAGES.
          </P>
          <P>
            TO THE MAXIMUM EXTENT PERMITTED BY LAW, CUNA'S TOTAL LIABILITY FOR ANY CLAIM ARISING OUT OF
            OR RELATING TO THE SERVICE WILL NOT EXCEED THE GREATER OF (A) THE AMOUNT YOU PAID CUNA IN
            THE TWELVE MONTHS BEFORE THE CLAIM AROSE, OR (B) ONE HUNDRED U.S. DOLLARS ($100).
          </P>
          <P>Some jurisdictions do not allow certain limitations, so some of the above may not apply to you.</P>

          <H>13. Indemnification</H>
          <P>
            You agree to indemnify and hold harmless Cuna LLC and its members, managers, affiliates,
            and personnel from any claims, damages, liabilities, and expenses (including reasonable
            attorneys' fees) arising out of your content, your use of the Service, your violation of
            these Terms, or your violation of any law or the rights of any third party, including
            any claim arising from a listing you post or a transaction you enter into with another
            user.
          </P>

          <H>14. Termination</H>
          <P>
            You may stop using the Service at any time, and {DEL
              ? <>you may delete your account and the personal information tied to it yourself, at any time, in Profile (for a Renter, under More settings), "Delete my account". Deletion is immediate and cannot be undone. Messages you sent to another person stay visible to them, shown as from "Deleted user". If you cannot sign in, email <strong>support@hellocuna.com</strong> and we will delete the account for you.</>
              : <>you may request deletion of your account and associated data by emailing <strong>support@hellocuna.com</strong>.</>} We may suspend or
            terminate your access at any time, with or without cause or notice, including for
            violations of these Terms. Sections that by their nature should survive termination
            (including Sections 9 and 11 to 16) will survive.
          </P>

          <H>15. Changes to the Service or Terms</H>
          <P>
            We may modify the Service or these Terms at any time. If we make material changes to these
            Terms, we will provide notice (for example, by posting the updated Terms in the app with a
            new "Last updated" date, or by email). Your continued use of the Service after changes take
            effect constitutes acceptance of the updated Terms.
          </P>

          <H>16. Governing Law and Disputes</H>
          <P>
            These Terms are governed by the laws of the State of New York, without regard to
            conflict-of-laws principles. Any dispute arising out of these Terms or the Service will be
            brought exclusively in the state or federal courts located in New York County or Kings
            County, New York, and you consent to the jurisdiction of those courts.
          </P>

          <H>17. Miscellaneous</H>
          <P>
            These Terms, together with the Privacy Policy, are the entire agreement between you and
            Cuna regarding the Service. If any provision is found unenforceable, the rest remain in
            effect. Our failure to enforce any provision is not a waiver. You may not assign these
            Terms without our consent; we may assign them to a successor to our business.
          </P>

          <H>18. Contact</H>
          <P>Questions about these Terms:</P>
          <P>
            Cuna LLC<br />
            433 Broadway<br />
            New York, NY 10013<br />
            <strong>support@hellocuna.com</strong>
          </P>
          </LegalPage>
  )
}
