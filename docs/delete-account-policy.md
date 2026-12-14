# Delete my account: policy wording

Launch round, item 5.2. The Privacy Policy and the Terms say today that an
account is deleted by emailing us, and that a conversation disappears for both
people when either account is deleted. With in-app deletion
(`delete_my_account()`, cuna-security/58-delete-account.sql) both statements
stop being true. This file holds the exact replacement wording.

Nothing here is applied yet. `src/pages/Privacy.jsx` and `src/pages/Terms.jsx`
are being restyled by another team, so the edits are listed as "find this,
replace with this". Publish them in the same release that puts the Delete my
account card on Profile and applies 58, not before: the new wording describes
behaviour that does not exist until then. Set both "Last updated" dates to the
release date. The Privacy Policy was reviewed by an attorney; this wording has
not been, and should be sent for the same review.

Every "Replace with" block is plain text. Keep the `<strong>` labels the
current list items use.

---

## Privacy Policy

### Section 12, "How long we keep information"

**1. Account bullet.** Find:

> **Your account, preferences, search settings, saved searches, saved and hidden listings, quiz answers, notifications, reports you sent, team membership, and (for Posters) your bio and owner address** — for as long as your account exists. Deleting your account removes them.

Replace with:

> **Your account, preferences, search settings, saved searches, saved and hidden listings, quiz answers, notifications, phone number, team membership, and (for Posters) your licence details, bio and owner address**: for as long as your account exists. Deleting your account removes them at once. If you own a team, deleting your account closes the team for its members.

**2. Add a new bullet directly after it:**

> **Reports you sent**: for as long as we need them to act on the report. If you delete your account, a report you sent stays as a count with its reason, without your name, your email address or your note.

**3. Tour requests bullet.** Find:

> **Tour requests and questions**, including the shared details and any shared application copy — for as long as your account exists, because the Poster needs the record of who asked about their listing. When your account is deleted the records go with it. The copy already in the Poster's email inbox is theirs and outside our control.

Replace with:

> **Tour requests and questions**, including the shared details and any shared application copy: for as long as both accounts exist, because the Poster needs the record of who asked about their listing. When a Renter deletes their account, the requests and questions they sent are deleted. When a Poster deletes their account, the requests and questions sent to them are deleted. The copy already in the Poster's email inbox is theirs and outside our control.

**4. Conversations bullet.** Find:

> **Conversations and messages** — until either person's account is deleted or the listing is removed; any of those removes the whole conversation for both people, together with its read markers and any reports on it. Blocking a conversation closes it but does not delete it. Copies in either person's email inbox are theirs and outside our control.

Replace with:

> **Conversations and messages**: a message you send is delivered to the other person and stays in the conversation for them. If you delete your account, the messages you sent stay visible to the other person, shown as from "Deleted user", with no name and no link to you. The conversation is closed, so nobody can add to it. Your read markers go, and contact details you shared in a conversation are removed from it. A conversation is deleted completely once both people have deleted their accounts, or when we remove the single listing it is about at a Poster's request. Blocking a conversation closes it but does not delete it. Copies in either person's email inbox are theirs and outside our control.

**5. Listings bullet.** Find:

> **Listings, their status and price history, and their open houses (including cancelled ones)** — for the life of the listing. Posters cannot delete a listing; a De-listed listing stays stored and viewable at its own link. If we remove a listing at a Poster's request, its history, open houses, tour requests, questions, saves and the notifications about it go with it.

Replace with:

> **Listings, their status and price history, and their open houses (including cancelled ones)**: for the life of the listing. Posters cannot delete a single listing; a De-listed listing stays stored and viewable at its own link. When a Poster deletes their account, all of their listings are deleted with it. Whenever a listing is deleted, its history, open houses, view counts, tour requests, questions, saves and the notifications about it go with it, so it also leaves the saved lists of Renters who saved it.

**6. Photos bullet.** Find:

> **Photos** — when a listing is removed, its photo files may remain in our storage until we clear them. Email us and we will remove them straight away.

Replace with:

> **Photos and documents**: when you delete your account, your listing photos, floor plans and rental application documents are removed from our storage before the account is deleted. A photo that was already opened in someone's browser, or held for a short time by the network that delivers our images, can remain there for about an hour. If we remove a single listing at a Poster's request while the account stays, its photo files may remain in our storage until we clear them; email us and we will remove them straight away.

**7. Add two bullets before "Technical logs":**

> **Phone verification history**: counts, country, result and estimated cost are kept to enforce our limits. When you delete your account these records no longer point to you, and the scrambled fingerprint of your number is removed from them.

> **Ask Cuna usage counts**: counts, model and estimated cost, never what you typed or what Ask Cuna answered. When you delete your account these records no longer point to you.

### Section 13, "Your rights, and how to use them"

**8. "Delete it" bullet.** Find:

> **Delete it.** Email us from the address on your account and ask. We will delete your account and the personal information tied to it, as described in Section 12, except where we must keep something for a legal reason, and we will tell you if so.

Replace with:

> **Delete your account.** Open Profile and choose "Delete my account". You will see what is removed and what stays, and you confirm by typing DELETE. Your account and the personal information tied to it are deleted at once, as described in Section 12, and this cannot be undone. Messages you already sent to another person stay visible to them, shown as from "Deleted user". If you cannot sign in, or you run an admin account, email us from the address on the account and we will delete it for you. Information that already left Cuna, such as an email delivered to someone's inbox, and any safekeeping copy of our database described in Section 12, are not changed by deleting your account.

### Section 5A, "Messages"

**9.** Wherever Section 5A says who can read a conversation, add this sentence at the end of that paragraph or list item:

> If the other person deletes their account, you still see the conversation, with their messages shown as from "Deleted user", and you can no longer write in it.

### Section 9A, "Phone numbers, verification and sharing your contact details"

**10.** In the "Sharing your contact details in a conversation" item, find:

> the other person keeps what you shared even if you later change or remove your number.

Replace with:

> the other person keeps what you shared even if you later change or remove your number. If you delete your account, the phone number and email address you shared are removed from the conversation on Cuna; the email we already sent the other person about it is outside our control.

### Section 20, "Contact"

No change. "including deletion and other privacy-rights requests" is still true for people who cannot use the in-app button.

---

## Terms of Service

### Section 14, "Termination"

**11.** Find:

> You may stop using the Service at any time, and you may request deletion of your account and associated data by emailing **hello@hellocuna.com**.

Replace with:

> You may stop using the Service at any time, and you may delete your account and the personal information tied to it yourself, at any time, under Profile, "Delete my account". Deletion is immediate and cannot be undone. Messages you sent to another person stay visible to them, shown as from "Deleted user". If you cannot sign in, email **hello@hellocuna.com** and we will delete the account for you.

### Section 5A, "Messages"

**12.** Find:

> **Not a record you can rely on us to keep.** A conversation is removed when either account or the listing is removed. Keep your own copy of anything you need.

Replace with:

> **Not a record you can rely on us to keep.** When one person deletes their account, the conversation is closed and their messages stay for the other person, shown as from "Deleted user". A conversation is removed completely when both accounts are deleted, or when we remove its listing. Keep your own copy of anything you need.

### Section 4, "Poster Responsibilities"

**13.** Find:

> Listings cannot be deleted: De-listed is the final state, and every listing remains viewable at its own link with its status, the date it changed, its days on market and its last price change;

Replace with:

> A single listing cannot be deleted: De-listed is the final state, and every listing remains viewable at its own link with its status, the date it changed, its days on market and its last price change, for as long as your account exists. Deleting your account deletes all of your listings and their history, and a new Poster account needs Cuna's approval again before it can publish;

---

## Privacy Policy, Section 7 (one sentence)

**14.** Find:

> Posters cannot delete a listing: De-listed is the final state, and a listing remains viewable at its own link in every status, marked with its status and the date it changed.

Replace with:

> Posters cannot delete a single listing: De-listed is the final state, and a listing remains viewable at its own link in every status, marked with its status and the date it changed, until the Poster deletes their account.

---

## What the in-app dialog says (for reference, so the policy and the app agree)

Title: Delete your Cuna account?

This cannot be undone. We cannot bring an account back once it is deleted.

What is removed (Renter):
- Your profile, your sign-in and your phone number
- Your saved and hidden homes, saved searches, quiz answers and notifications
- Tour requests and questions you sent
- Your rental application and its documents
- Your chats with Cuna
- Contact details you shared in a conversation

What is removed (Poster):
- Your profile, your sign-in and your phone number
- Your listings, with their photos, floor plans, history and open houses. Renters who saved them will no longer see them
- Tour requests and questions you received
- Your public agent page and your team, if you own one
- Your chats with Cuna
- Contact details you shared in a conversation

What stays:
- Messages you sent stay visible to the other person, shown as from Deleted user. The conversation is closed.
- Emails Cuna already sent stay in the inboxes they went to.
- Reports you sent stay as a count, without your name or your note.

Type DELETE to confirm. Buttons: "Keep my account" and "Delete my account".

After it is done: "Your account is deleted. Goodbye, and thank you for trying Cuna."

## App Store note (guideline 5.1.1(v))

Deletion starts inside the app (Profile, Delete my account), is a real deletion
and not a deactivation, needs no email or support step, says what is kept, and
confirms when it is done. The only accounts sent to email are admin accounts,
which are Cuna's own.
