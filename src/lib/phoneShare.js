// The pure rules for phone numbers and contact sharing, with no imports, so
// the browser and the tests (tests/phone-*.test.mjs) use the same code.
//
//   - A phone number is private. Nothing here, and nothing in the app, shows
//     another person whether someone's phone is verified. Don't add a badge.
//   - A number leaves its owner's account in two ways only: its owner shares
//     it inside one conversation (share_contact()), or a renter's tour
//     request includes it because their "show phone" switch is on. Both
//     need the number to be verified.

// What the Share card offers, and what will be sent given the two ticks.
// phoneRow is my own phone_numbers row (or null); email is my own address.
export function shareOptions({ phoneRow, email }) {
  const verified = !!(phoneRow && phoneRow.verified_at && phoneRow.e164)
  return {
    phone: verified ? phoneRow.e164 : null,
    phoneReason: verified ? null : phoneRow && phoneRow.e164 ? 'unverified' : 'none',
    email: email || null,
  }
}

export function shareSelection({ phoneRow, email, wantPhone, wantEmail }) {
  const o = shareOptions({ phoneRow, email })
  const phone = wantPhone && o.phone ? o.phone : null
  const mail = wantEmail && o.email ? o.email : null
  const lines = []
  if (phone) lines.push('Phone: ' + phone)
  if (mail) lines.push('Email: ' + mail)
  return { phone: !!phone, email: !!mail, lines, canSend: lines.length > 0 }
}

// The phone a tour request may carry. With phone verification off this is
// the old behaviour (the profile's phone when the switch is on). With it on,
// only a verified number is ever included; otherwise nothing, and `note`
// tells the renter why on the form.
export function tourPhone({ verifyOn, showPhone, profilePhone, phoneRow }) {
  if (showPhone !== true) return { phone: null, note: null }
  if (!verifyOn) return { phone: profilePhone || null, note: null }
  if (phoneRow && phoneRow.verified_at && phoneRow.e164) return { phone: phoneRow.e164, note: null }
  return {
    phone: null,
    note: 'Your phone number is not included because it is not verified yet. Verify it in your profile to share it with tour requests.',
  }
}

// The move-in date a tour request may carry: the switch must be on and the
// saved date must be today or later. A date that has passed is treated as
// not set, so an agent is never told "moving in" on a day already gone.
// `today` is New York's date, 'YYYY-MM-DD' (nyToday() in src/lib/nyTime.js).
// `past` tells the form why the row stays private.
export function tourMoveIn({ showMoveIn, moveInDate, today }) {
  const none = { date: null, past: false }
  if (showMoveIn !== true) return none
  const day = /^\d{4}-\d{2}-\d{2}/.exec(String(moveInDate || ''))?.[0]
  const now = /^\d{4}-\d{2}-\d{2}$/.test(String(today || '')) ? String(today) : null
  // No readable date, or no "today" to compare with: nothing is shared.
  if (!day || !now) return none
  if (day < now) return { date: null, past: true }
  return { date: moveInDate, past: false }
}

// POSTER_PHONE_REQUIRED: may this poster publish a new listing?
export function posterMayPublish({ required, phoneRow }) {
  if (!required) return true
  return !!(phoneRow && phoneRow.verified_at)
}

// "+1 212 555 0101" for reading. The stored value stays E.164.
export function prettyPhone(e164) {
  const s = String(e164 || '')
  const us = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(s)
  if (us) return '+1 (' + us[1] + ') ' + us[2] + '-' + us[3]
  return s
}

// Seconds left before "send again" is allowed.
export function resendLeft(sentAt, waitSeconds, now = Date.now()) {
  if (!sentAt) return 0
  return Math.max(0, Math.ceil((sentAt + waitSeconds * 1000 - now) / 1000))
}
