// The optional phone on a profile. Sign-up does not ask for one; a person can
// add, change or remove it in Profile. Pure, so it can be tested without a
// browser (tests/auth-optional-phone.test.mjs).
//
// Self-contained on purpose: phone verification replaces the Profile field
// that uses this, and this file can go with it.

export const PHONE_MAX_LENGTH = 40

// What to write to profiles.phone for what the person typed.
//   { ok: true, value: null }    empty: no phone on the account
//   { ok: true, value: '...' }   a phone number, trimmed
//   { ok: false, message }       not a phone number; nothing should be saved
export function readOptionalPhone(input) {
  const text = String(input ?? '').trim()
  if (!text) return { ok: true, value: null }
  if (text.length > PHONE_MAX_LENGTH) return { ok: false, message: 'That phone number is too long.' }
  const digits = text.replace(/\D/g, '')
  if (!/^[0-9+()\-.\s]+$/.test(text) || digits.length < 7 || digits.length > 15) {
    return { ok: false, message: 'Enter a phone number using digits, like (555) 000-0000, or leave it empty.' }
  }
  return { ok: true, value: text }
}
