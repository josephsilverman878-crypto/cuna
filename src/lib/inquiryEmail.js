// What the browser hands /api/send-inquiry: who is asking (their sign-in
// token) and WHICH saved inquiry to email. Nothing else. The server reads
// the inquiry, the listing and both people from the database and builds the
// emails itself (api/_inquiry.js), so no address, name, text or link from
// the browser is ever used. Don't add a field here.
//
// No imports, so the tests (tests/inquiry-email.test.mjs) use the same code.

// The id of a new inquiries row, made in the browser so the row can be named
// to the server without reading it back.
export function newInquiryId() {
  const c = globalThis.crypto
  if (c?.randomUUID) return c.randomUUID()
  const b = new Uint8Array(16)
  c.getRandomValues(b)
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

// The request itself: the second argument of the one fetch in each form.
export function inquiryEmailRequest(inquiryId, token) {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify({ inquiryId }),
  }
}
