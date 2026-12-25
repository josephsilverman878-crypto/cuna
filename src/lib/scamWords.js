// Scam wording in MESSAGES: spots the shape of a rental scam in what a
// poster writes to a renter. Pure, no imports, runs under plain Node
// (tests/listings-scam-words.test.mjs).
//
// Used by src/components/inbox/Thread.jsx: a quiet note under a poster's
// message, in the renter's own browser. Listing descriptions are checked by
// src/lib/listingRisk.js (WORDING_RULES, kept in step with the database).
// The rule codes here use the same ids as listingRisk.js (payment_method,
// money_before_viewing, off_platform, cannot_show, personal_data), so /admin
// names them the same way (src/lib/flagReview.js).
//
// The rules are about what a message or listing ASKS FOR (money before a
// viewing, a payment that cannot be taken back, leaving Cuna, an owner who
// cannot show the home, a code or an SSN). Never about who anyone is: no
// rule may name a person's protected traits (fair housing).
//
// Message text is private. This runs only in the browser of a person who can
// already read the message. Nothing here is sent to the server, logged or
// stored, and a match never blocks a message.
//
// Limits, stated honestly: these are plain word patterns. Someone who spells
// "Z e l l e" or writes in another language gets past them. A match is a
// prompt to be careful, never proof of a scam; no match proves nothing.

// Each rule: a stable code (safe to store or count), a short label for
// /admin, and the patterns. Patterns run on normalised text (see norm()).
export const SCAM_RULES = [
  {
    code: 'money_before_viewing',
    label: 'Money before a viewing',
    patterns: [
      /\b(hold|holding|reserve|reservation|reserving|good faith|lock[- ]?in)\s+(fee|deposit|payment)\b/,
      /\bdeposit\s+(to|so\s+i\s+can|and\s+i\s*(will|'ll))\s+(hold|secure|reserve|lock|keep)\b/,
      /\b(secure|hold|reserve|lock)\s+(the|this|your|it)\s*(apartment|unit|place|home|room|spot|listing)?\s+(with|for)\s+(a\s+)?(deposit|payment|fee|\$)/,
      /\b(pay|send|transfer|wire)\b[^.?!\n]{0,25}(\b(deposit|fee|money|payment|rent|funds)\b|\$\d)[^.?!\n]{0,40}\bbefore\b[^.?!\n]{0,30}\b(view|viewing|showing|tour|see|seeing|visit|visiting|walk ?through)/,
      /\bbefore\b[^.?!\n]{0,30}\b(viewing|showing|tour|see it|seeing it|visit)\b[^.?!\n]{0,40}\b(pay|send|transfer|wire)\b[^.?!\n]{0,25}(\b(deposit|fee|money|payment|rent|funds)\b|\$\d)/,
      /\b(refundable|first month'?s?)\b[^.?!\n]{0,30}\b(to|before)\s+(get|receive|send|mail)\s+(you\s+)?(the\s+)?keys\b/,
    ],
  },
  {
    code: 'payment_method',
    label: 'Wire, Zelle, gift card or crypto',
    patterns: [
      /\bzelle\b/,
      /\bvenmo\b/,
      /\bcash\s?app\b/,
      /\bwestern\s+union\b/,
      /\bmoney\s?gram\b/,
      // Paying by gift card; "a $300 Amazon gift card when you sign" is a perk.
      /\b(pay|paid|paying|send|buy|purchase|accept|in|with|by|via)\s+(\S+\s+){0,2}(gift|itunes|google\s+play|steam)\s+cards?\b/,
      /\b(bitcoin|btc|crypto|cryptocurrency|usdt|tether|ethereum)\b/,
      /\bwire\s+(transfer|the\s+(money|funds|deposit|payment|rent)|money|funds|payment|it|me)\b/,
      /\bwired?\s+(the\s+)?(deposit|rent|first month)/,
      /\bprepaid\s+(debit\s+)?card\b/,
      /\bpaypal\s+(friends|family)\b/,
    ],
  },
  {
    code: 'off_platform',
    label: 'Asks to move off Cuna',
    patterns: [
      /\b(whatsapp|whats\s+app|telegram|wechat|kik|viber)\b/,
      /\bsignal\s+app\b/,
      /\b(on|via|over)\s+signal\b/,
      /\b(text|txt|sms)\s+me\s+(only|instead)\b/,
      /\b(email|e-mail|mail)\s+me\s+(at|on|directly)\b/,
      /\b(reach|contact|message)\s+me\s+(directly\s+)?(at|on|via)\b/,
      /\bmy\s+personal\s+(email|e-mail|number|phone|cell)\b/,
      /\b(off|outside(\s+of)?)\s+(of\s+)?(cuna|this\s+(app|site|website|platform))\b/,
      /\b(stop|don'?t|do\s+not)\s+(use|using|message|messaging|write|writing)\s+(on\s+)?(here|cuna|this\s+(app|site))\b/,
    ],
  },
  {
    code: 'cannot_show',
    label: 'Owner away or keys by mail',
    patterns: [
      // The writer, or the owner, away: "out of town this weekend" is fine.
      /\b(i'?m|i\s+am|we'?re|we\s+are|owner\s+is|landlord\s+is)\s+(currently\s+|now\s+)?(out\s+of\s+the\s+country|overseas|abroad)\b/,
      /\b(missionary|mission\s+trip|deployed|deployment)\b/,
      /\b(mail|ship|send|courier|fedex|ups)\s+(you\s+)?(the\s+)?keys\b/,
      /\bkeys\s+(by|via|through|in\s+the)\s+(mail|post|courier|fedex|ups)\b/,
      /\bdrive\s+by\b[^.?!\n]{0,40}\b(but|don'?t|do\s+not|can'?t|cannot)\b/,
      /\b(can'?t|cannot|can\s+not|unable\s+to)\s+(show|let\s+you\s+(in|inside|see))\b[^.?!\n]{0,40}\b(in\s+person|myself|personally|out\s+of|away|travel)/,
    ],
  },
  {
    code: 'personal_data',
    label: 'Asks for an SSN or a code',
    patterns: [
      // A request, not a mention: "We accept Social Security income" is fine.
      /\b(send|provide|share|give|need|require|text|email)\s+(me\s+|us\s+)?(your\s+|a\s+|the\s+)?(ssn|social\s+security\s+(number|card))\b/,
      /\b(ssn|social\s+security\s+number)\s+(is\s+)?(required|needed|up\s?front)\b/,
      /\b(send|give|tell|read|forward)\s+(me\s+)?(back\s+)?(the|that|your)\s+(\d\s*-?\s*digit\s+)?(code|verification\s+code|pin)\b/,
      /\bcredit\s+(report|check|score)\b[^.?!\n]{0,60}(\b(this|that|the\s+following|my)\s+(link|site|website)\b|https?:\/\/|www\.|\.com\b|\.net\b)/,
    ],
  },
]

// Lower case, straight apostrophes, single spaces.
export function norm(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[‘’ʼ`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
}

// The codes of every rule the text matches, in SCAM_RULES order.
//   scamCodes('Send a hold deposit by Zelle') -> ['money_before_viewing', 'payment_method']
export function scamCodes(text) {
  const t = norm(text)
  if (!t) return []
  return SCAM_RULES.filter(r => r.patterns.some(p => p.test(t))).map(r => r.code)
}

export function hasScamWords(text) {
  return scamCodes(text).length > 0
}

export function scamLabel(code) {
  return SCAM_RULES.find(r => r.code === code)?.label || code
}

// ---- Words a renter reads. Plain, calm, no em dashes. ----

// The line on the listing page and in Request a tour.
export const SAFETY_LINE =
  "No one on Cuna should ask you to pay before a viewing. Never send money by wire, Zelle or gift card to someone you haven't met at the Cuna."

// One calm sentence per rule, for the note under a message.
export const MESSAGE_ADVICE = {
  money_before_viewing: "Don't pay anything before you've seen the Cuna in person.",
  payment_method: 'Payments by wire, Zelle, gift card or crypto are hard to get back. Pay only after a viewing, and only to the brokerage or through your lease or contract.',
  off_platform: "Keeping the conversation on Cuna until you've seen the place keeps a record of what was agreed.",
  cannot_show: 'Only rent or buy a Cuna you, or someone you trust, have been inside with the agent there.',
  personal_data: "Don't share your Social Security number or a code sent to your phone in a message.",
}

// Money first: when a message matches several rules the most useful advice
// leads. -> null when nothing matched, else { codes, text }.
const ADVICE_ORDER = ['money_before_viewing', 'payment_method', 'personal_data', 'cannot_show', 'off_platform']

export function messageWarning(body) {
  const codes = scamCodes(body)
  if (codes.length === 0) return null
  const lead = ADVICE_ORDER.find(c => codes.includes(c))
  return { codes, text: MESSAGE_ADVICE[lead] }
}
