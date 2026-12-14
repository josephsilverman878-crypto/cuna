// DEV ONLY: look at the site as a renter, a poster or an admin without
// signing in, for checking layouts.
//
//   npm run dev, then open  http://localhost:5173/feed?as=renter
//                           .../dashboard?as=poster   .../admin?as=admin
//   ?as=off switches it off. The choice is remembered for the browser tab.
//
// The person is fake: nothing is read from or written to Supabase auth, and
// every database call is made as a signed-out visitor, so lists are empty.
//
// It cannot run on the live site. Every line below sits behind
// import.meta.env.DEV, which Vite replaces with `false` in a production
// build, so the code and its strings are removed from the bundle.
// tests/design-nav.test.mjs (and a grep of dist/ after `npm run build`)
// checks that they are gone.

const KEY = 'cuna_dev_as'

export const devPreview = import.meta.env.DEV
  ? function devPreview() {
      const ROLES = {
        renter: { id: '00000000-0000-4000-8000-00000000000a', role: 'renter', name: 'Preview Renter', is_admin: false },
        poster: { id: '00000000-0000-4000-8000-00000000000b', role: 'poster', name: 'Preview Poster', is_admin: false },
        admin: { id: '00000000-0000-4000-8000-00000000000c', role: 'poster', name: 'Preview Admin', is_admin: true },
      }
      try {
        const asked = new URLSearchParams(window.location.search).get('as')
        if (asked === 'off') sessionStorage.removeItem(KEY)
        else if (asked && ROLES[asked]) sessionStorage.setItem(KEY, asked)
        const who = ROLES[sessionStorage.getItem(KEY)]
        if (!who) return null
        const email = `${who.name.toLowerCase().replace(' ', '.')}@preview.invalid`
        return {
          user: { id: who.id, email, email_confirmed_at: '2026-01-01T00:00:00Z', user_metadata: { name: who.name } },
          profile: {
            id: who.id, email, name: who.name, role: who.role, is_admin: who.is_admin, verified: true,
            phone: '', created_at: '2026-01-01T00:00:00Z', brokerage_name: who.role === 'poster' ? 'Preview Realty' : null,
          },
          off() { try { sessionStorage.removeItem(KEY) } catch { /* nothing to clear */ } },
        }
      } catch { return null }
    }
  : () => null
