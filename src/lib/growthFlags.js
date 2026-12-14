// Browser-side switches for the growth round (docs/growth-build-progress.md).
// Baked in at build time from Vercel env vars; anything but 'true' is off.
// The server has its own switch for each (MESSAGING_ENABLED and so on), and
// both sides must be on.
const on = (v) => String(v || '') === 'true'

// Messaging between a renter and the poster of a Cuna listing.
export const MESSAGING_ON = on(import.meta.env.VITE_MESSAGING_ENABLED)
