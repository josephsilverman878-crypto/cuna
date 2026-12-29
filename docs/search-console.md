# Adding hellocuna.com to Google Search Console

Google Search Console is Google's free page for site owners. It shows which
Cuna pages Google has found, lets you hand Google the list of pages (the
sitemap), and lets you ask Google to look at one page right now.

This takes about 15 minutes of clicking, plus a wait of a few minutes to an
hour in the middle. You need two sign-ins:

- A Google account (any Gmail works; use the one you want to own this).
- The GoDaddy account that holds the hellocuna.com domain.

Nothing here changes the website, the database or email. It adds ONE new
line to the domain's settings at GoDaddy and touches nothing else.

## Part 1. Start in Search Console

1. Open https://search.google.com/search-console and sign in with your
   Google account.
2. If this is your first time, you land on a "Welcome" page with two boxes.
   If you already have a property, click the property name at the top left,
   then "Add property".
3. Use the LEFT box, the one named "Domain". Do not use the right box
   ("URL prefix"). Domain covers every version of the site at once:
   hellocuna.com, www.hellocuna.com, http and https.
4. In the Domain box type exactly:

   ```
   hellocuna.com
   ```

   No "https://", no "www.", no slash at the end.
5. Click "Continue".
6. A panel opens named "Verify domain ownership via DNS record". Leave the
   record type on "TXT".
7. Google shows a line of text that starts with
   `google-site-verification=` followed by a long run of letters and
   numbers. Click "Copy" next to it.
8. Leave this tab open. You come back to it in Part 3.

## Part 2. Add the record at GoDaddy

1. In a new tab open https://dcc.godaddy.com/domains and sign in.
2. Click "hellocuna.com" in the list.
3. Click the "DNS" tab (it may say "Manage DNS"). You see a table named
   "DNS Records".
4. Click "Add New Record" (on some screens just "Add").
5. Fill in the four fields:

   | Field | What to put |
   |---|---|
   | Type | TXT |
   | Name | @ |
   | Value | paste the line you copied, the whole thing starting with google-site-verification= |
   | TTL | 1 Hour |

   The "@" means "the domain itself". Paste the value as is: no quote
   marks around it, no space before or after.
6. Click "Save". GoDaddy may ask you to confirm with a code sent to your
   phone or email. That is normal; enter it.
7. Check the table. There is now a new row: Type TXT, Name @, and a value
   that starts with google-site-verification=.

### Records you must not touch

You are ADDING one row. Do not edit or delete any row that is already
there. These rows keep the site and the email working:

| Row | What it does | What breaks if it changes |
|---|---|---|
| A, Name @ | Points hellocuna.com at the website (Vercel) | The site goes down |
| CNAME, Name www | Points www.hellocuna.com at the website (Vercel) | The www address goes down |
| MX (Microsoft 365) | Delivers mail sent to your @hellocuna.com mailboxes | You stop receiving email |
| Resend records (TXT and MX rows whose name has `resend`, `send` or `_domainkey` in it, and the `_dmarc` row) | Let Cuna send email that inboxes trust | Cuna's emails land in spam or are refused |

There may already be other TXT rows with the Name "@" (Microsoft 365 adds
one that starts with `v=spf1` or `MS=`). That is fine. A domain can have
several TXT rows with the same name. Add yours as a NEW row; never paste
over an existing one.

If GoDaddy shows a warning that a record "conflicts", stop and do not
save. Take a screenshot and ask before going on.

## Part 3. Verify

1. Wait about five minutes, then go back to the Search Console tab.
2. Click "Verify".
3. If it says "Ownership verified", click "Go to property". Done.
4. If it says it could not verify, nothing is wrong yet. A new record can
   take up to an hour to be seen (rarely, a day). Click "Verify later",
   wait, then come back: open Search Console, pick hellocuna.com at the top
   left, and click "Verify" again.
5. Still failing after a day? Open the GoDaddy DNS table and check the new
   row letter by letter: Type is TXT, Name is @, and the Value is the full
   line with no quote marks and no missing characters at the end.

Leave the TXT row at GoDaddy for good. If it is removed, Google drops the
verification.

## Part 4. Hand Google the sitemap

The sitemap is the list of Cuna's public pages. It already exists; you are
only telling Google where it is.

1. In Search Console, with hellocuna.com chosen at the top left, click
   "Sitemaps" in the left menu (under "Indexing").
2. Under "Add a new sitemap" type exactly:

   ```
   https://hellocuna.com/sitemap.xml
   ```

3. Click "Submit".
4. A row appears in "Submitted sitemaps". Within a few minutes to a day its
   Status should say "Success". Click the row to see two lists inside it:
   - `sitemap-pages.xml`: the fixed pages (front page, Browse, Market,
     Help, What can Cuna do, For brokers, Terms, Privacy) and one page per
     neighborhood.
   - `sitemap-listings.xml`: one line per home that is Active or In
     contract right now. This one is live, so it changes as homes are
     posted and taken down.
5. If Status says "Couldn't fetch", wait a day and look again before
   worrying. Google often shows that for the first few hours.

## Part 5. Check two pages with URL Inspection

URL Inspection shows one page the way Google sees it.

### The front page

1. Click the search box at the very top of Search Console ("Inspect any
   URL in hellocuna.com").
2. Type `https://hellocuna.com/` and press Enter.
3. On a new site it will say "URL is not on Google". That is expected.
4. Click "Test live URL" at the top right and wait about a minute.
5. You want to see "URL is available to Google" with green ticks.
6. Click "View tested page", then "Screenshot". You should see the Cuna
   front page with its headline and search bar, not a blank page.
7. Close that panel and click "Request indexing". This asks Google to add
   the page soon. It can take a few days.

### One listing

1. Open hellocuna.com in another tab, click any home that is live, and copy
   its address from the browser's address bar. It looks like
   `https://hellocuna.com/listing/` followed by a long id.
2. Paste it into the same search box in Search Console and press Enter.
3. Click "Test live URL".
4. You want "URL is available to Google". Click "View tested page", then
   "HTML". Near the top you should find:
   - a `<title>` with the home's address and price,
   - a line with `application/ld+json` (this is the block that tells
     Google the address, bedrooms and price in a form it can read).
5. Click "Request indexing".

Use a home that is Active or In contract. A home that was taken down
answers "not found" on purpose, and Google will say it cannot index it.
That is the site working as designed.

## What to expect afterwards

- Numbers in Search Console start to fill in after two to three days.
- "Pages" in the left menu shows what Google has indexed and what it has
  left out, with a reason for each. Some pages are left out on purpose and
  will be listed under "Excluded by 'noindex' tag": the sign-in pages
  (/login, /register, /register/pro, /forgot-password) and every page that
  only works signed in (Profile, Inbox, the dashboard, admin). That is
  correct. Do not "fix" it.
- You do not need to submit the sitemap again. Google reads it on its own
  from now on.

## Not in the sitemap, on purpose

- Agent pages (/agent/...). An agent without a State license badge says
  "noindex", and a page that says that must not be in a sitemap. A badged
  agent's page is found through links from their listings.
- Brokerage pages (/brokerage/...). The site can ask the database about one
  brokerage at a time, by its id, but has no way to ask for the list of all
  live brokerages. Adding that needs a small new database function, so it
  was left for a later round. The pages are public and Google can still
  reach them through links from agent and listing pages.
