# Cuna

Cuna (hellocuna.com, "where you belong") is a site for finding a home in New
York City, to rent or to buy. Renters browse a photo feed, save homes, get
alerts and request tours; agents and owners post listings once Cuna has
verified their license. It aims to be an easier, more renter-friendly
alternative to the big listing sites, in its own design.

## The stack

- React and Vite, deployed on Vercel (`src/` is the site, `api/` the server
  functions; Vercel's Hobby plan allows 12 routes and the repo uses all 12).
- Supabase: Postgres, sign-in and photo storage.
- Resend for email. Anthropic for "Ask Cuna", which is off unless its flags are on.
- `ios/`: a thin iPhone and iPad app around hellocuna.com.

## Run it

```
npm install
npm run dev
```

The site needs a `.env.local` with the public Supabase URL and anon key
(`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`). Never give a secret a
`VITE_` name: Vite puts those in the browser bundle. Server keys live in
Vercel's environment variables and are read only inside `api/`.

## Test it

```
npm test          # every test file, then the time-zone checks
npm run build     # the production build and the pre-rendered pages
```

The tests are plain Node (`node --test`), with no browser, no network and
no database. Each area has its own script too, for example
`npm run test:listings`, `npm run test:design` or `npm run test:posting`
(see `package.json`).

## Ship a change

1. Work on a `fix/`, `feature/`, `chore/` or `refactor/` branch, never on `main`.
2. Run `npm test` and `npm run build`.
3. Push the branch, then test it on its Vercel preview link once Vercel says
   Ready for that commit.
4. Open a pull request, then squash and merge. A merge to `main` deploys to
   production, so only the owner merges.

Database changes are SQL scripts that the owner runs in the Supabase SQL
editor; nothing in this repo changes the database by itself.

## Where to read more

- [`CLAUDE.md`](CLAUDE.md): the rule book. Architecture, the design system,
  the flags, privacy rules and the hard rules every change follows.
- [`docs/README.md`](docs/README.md): an index of every document.
- [`docs/OPERATIONS.md`](docs/OPERATIONS.md): running Cuna day to day.
- [`ios/README.md`](ios/README.md): the iPhone and iPad app.
