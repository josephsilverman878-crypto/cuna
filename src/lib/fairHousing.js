// Fair housing language scanner.
//
// Scans free-text listing descriptions for phrases that violate (or edge
// toward violating) fair housing law. This is a best-effort text screen, not
// a legal opinion — it exists to catch the common, obvious phrasings before
// a listing goes live.
//
// scanDescription(text) -> { blocked: Hit[], flagged: Hit[] }
// Hit = { label, explain, phrase }

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// Turns a plain-English phrase into a case-insensitive, word-boundary regex.
// Words within the phrase are joined with \s+ so minor whitespace variance
// ("no  kids") still matches.
function phraseToRegex(phrase) {
  const words = phrase.trim().split(/\s+/).map(escapeRegex)
  return new RegExp(`\\b${words.join('\\s+')}\\b`, 'i')
}

const CATEGORIES = [
  {
    label: 'Source of income',
    explain: 'NYC and NY State law protect lawful source of income, including Section 8, ' +
      'CityFHEPS, and other rental assistance vouchers. You cannot refuse or discourage ' +
      'applicants who plan to pay with a voucher or subsidy, and you cannot require cash-only ' +
      'or income-only payment.',
    severity: 'block',
    phrases: [
      'no section 8',
      'no section eight',
      'section 8 not accepted',
      'section eight not accepted',
      'no vouchers',
      'vouchers not accepted',
      'no dss',
      'no hasa',
      'no cityfheps',
      'no fheps',
      'no hra',
      'no housing assistance',
      'no housing subsidies',
      'no housing programs',
      'cash only',
      'income only',
      'working professionals only',
      'employed applicants only',
      'no public assistance',
    ],
  },
  {
    label: 'Familial status',
    explain: 'It is illegal to steer, discourage, or refuse applicants because they have or ' +
      'plan to have children. Describing a unit as adults-only, couples-only, or kid-free is a ' +
      'familial status violation, with narrow exceptions for legally qualified senior housing.',
    severity: 'block',
    phrases: [
      'no kids',
      'no children',
      'children not allowed',
      'children not permitted',
      'children not welcome',
      'adults only',
      'no family',
      'no families',
      'mature adults only',
      'singles only',
      'couples only',
    ],
  },
  {
    label: 'Disability',
    explain: 'Service animals and emotional support animals are not "pets" under fair housing ' +
      'law. A no-pets policy cannot be used to exclude them, and you cannot state a preference ' +
      'against disabled, wheelchair-using, or otherwise impaired applicants.',
    severity: 'block',
    phrases: [
      'no service animals',
      'no service dogs',
      'no emotional support animals',
      'no esa',
      'able-bodied',
      'able bodied',
      'no wheelchairs',
      'not suitable for disabled',
      'not suitable for handicapped',
      'not suitable for wheelchair',
    ],
  },
  {
    label: 'Race, religion, national origin',
    explain: 'You cannot state or imply a preference for (or against) applicants based on race, ' +
      'religion, national origin, ethnicity, or the language they speak. This includes ' +
      '"desirable neighbor" language tied to a religious institution or ethnic group.',
    severity: 'block',
    phrases: [
      'no foreigners',
      'no immigrants',
      'christians only',
      'christians preferred',
      'catholics only',
      'catholics preferred',
      'jewish only',
      'jewish preferred',
      'muslims only',
      'muslims preferred',
      'hindus only',
      'hindus preferred',
      'english speakers only',
      'spanish speakers only',
      'must speak english',
      'no blacks',
      'no asians',
      'no hispanics',
      'no latinos',
      'no arabs',
      'ideal for white',
      'ideal for black',
      'ideal for asian',
      'ideal for hispanic',
      'ideal for latino',
      'walking distance to church',
      'walking distance to synagogue',
      'walking distance to mosque',
    ],
  },
  {
    label: 'Sex, gender, marital status',
    explain: 'Listings cannot be limited to one sex or gender, and cannot exclude applicants ' +
      'for being unmarried, single parents, or otherwise outside a "married couple" mold.',
    severity: 'block',
    phrases: [
      'males only',
      'females only',
      'men only',
      'women only',
      'girls only',
      'boys only',
      'married couples only',
      'no single men',
      'no single women',
      'no single mothers',
      'no single fathers',
      'no single parents',
    ],
  },
  {
    label: 'Age framing',
    explain: 'Age-coded phrasing like this isn\'t always a violation on its own, but it can read ' +
      'as steering by age and is worth rewording. Describe the unit or building, not the kind ' +
      'of person who should live there.',
    severity: 'flag',
    phrases: [
      'young professionals',
      'no students',
      'no seniors',
      'perfect for students',
      'perfect for retirees',
    ],
  },
]

// Flattened, precompiled list of { severity, label, explain, phrase, regex }.
const RULES = CATEGORIES.flatMap(({ label, explain, severity, phrases }) =>
  phrases.map(phrase => ({
    severity,
    label,
    explain,
    phrase,
    regex: phraseToRegex(phrase),
  }))
)

// ---------------------------------------------------------------------------
// A stated tenant preference: "quiet adults preferred", "looking for a
// professional couple", "ideal for students". These are shapes, not fixed
// phrases, so they are patterns. The hit's `phrase` is the text that matched.
//
// Only a preference about PEOPLE is caught. A fact about the home or the area
// ("student housing nearby", "perfect for entertaining", "a couple of blocks
// from the train") is not. Sex is left out on purpose: the fixed phrases above
// cover "females only", and a shared home may lawfully name one.
const ADJ = '(?:quiet|young|mature|older|single|married|professional|working|employed|responsible|retired|respectful|serious|clean)'
const DEMO = '(?:young|mature|older|single|married|professional|working|employed|retired)'
const PLURAL = '(?:students|professionals|adults|couples|singles|retirees|seniors|bachelors|newlyweds)'
const SING = '(?:student|professional|adult|couple|retiree|senior|bachelor)'
const PERSON = '(?:person|persons|people|tenants?|occupants?|individuals?|applicants?|renters?|folks)'
// Not "a couple of ...", not "student-friendly", not "seniors housing".
const NOT_A_THING = "(?![-\\w])(?!\\s+of\\b)(?!\\s+(?:housing|homes?|apartments?|buildings?|residences?|living|centers?|centres?|discounts?|dorms?|rates?)\\b)"
const GROUP = '(?:' + [
  `(?:${ADJ}\\s+)*${PLURAL}`,
  `(?:a|an|one)\\s+(?:${ADJ}\\s+)*${SING}`,
  `(?:(?:a|an|one)\\s+)?(?:${ADJ}\\s+)*${DEMO}\\s+(?:${ADJ}\\s+)*(?:${PERSON}|${SING})`,
].join('|') + ')' + NOT_A_THING
// After "looking for ..." or "ideal for ...", the group must END the thought:
// "looking for a professional couple." is a preference, while "looking for a
// couple more options", "a professional kitchen" and "a senior lender" are not
// about a tenant at all.
const ENDS = '(?=\\s*(?:[.,;:!?)]|$|(?:to|for|or|and|only|who|that|with|looking|seeking|attending|studying|working|in|at)\\b))'

const PREFERENCE_EXPLAIN = 'A listing cannot say what kind of person you want as a tenant. Age, ' +
  'family, marital status and lawful occupation are all protected in New York City. Describe ' +
  'the home and leave out who should live in it.'

const PATTERN_RULES = [
  {
    severity: 'block', label: 'Tenant preference', explain: PREFERENCE_EXPLAIN,
    regex: new RegExp(`\\b${GROUP}\\s+(?:is\\s+|are\\s+)?(?:strongly\\s+|highly\\s+)?(?:preferred|prefered|wanted)\\b`, 'i'),
  },
  {
    severity: 'block', label: 'Tenant preference', explain: PREFERENCE_EXPLAIN,
    regex: new RegExp(`\\b(?:prefer|prefers|preferring|preference\\s+for|preference\\s+given\\s+to|looking\\s+for|seeking|seeks)\\s+${GROUP}${ENDS}`, 'i'),
  },
  {
    severity: 'flag', label: 'Who the home suits',
    explain: 'Saying who a home is ideal for can read as a preference for that kind of tenant. ' +
      'Say what the home has, and let people decide if it suits them.',
    regex: new RegExp(`\\b(?:ideal|perfect|great|best|good|suited|suitable|designed|meant|made)\\s+for\\s+${GROUP}${ENDS}`, 'i'),
  },
]

// preferences: false leaves out the tenant-preference patterns above. They are
// for what a poster writes about a home. Cuna's own answers in the chat and an
// agent's bio are not listing descriptions ("Looking for a couple more
// options?" is an ordinary sentence there), so those keep the fixed lists only.
export function scanDescription(text, { preferences = true } = {}) {
  const result = { blocked: [], flagged: [] }
  if (!text) return result

  const seenPhrases = new Set()

  for (const rule of RULES) {
    if (seenPhrases.has(rule.phrase)) continue
    if (!rule.regex.test(text)) continue

    seenPhrases.add(rule.phrase)
    const hit = { label: rule.label, explain: rule.explain, phrase: rule.phrase }

    if (rule.severity === 'block') {
      result.blocked.push(hit)
    } else {
      result.flagged.push(hit)
    }
  }

  for (const rule of preferences ? PATTERN_RULES : []) {
    const m = rule.regex.exec(text)
    if (!m) continue
    const phrase = m[0].replace(/\s+/g, ' ').toLowerCase()
    if (seenPhrases.has(phrase)) continue
    // A softer note about words a fixed phrase already pointed at says nothing new.
    if (rule.severity === 'flag' && [...seenPhrases].some(p => phrase.includes(p))) continue
    seenPhrases.add(phrase)
    const hit = { label: rule.label, explain: rule.explain, phrase }
    if (rule.severity === 'block') result.blocked.push(hit)
    else result.flagged.push(hit)
  }

  return result
}

// ---------------------------------------------------------------------------
// Assistant output scan (Cuna's AI features).
//
// Stricter than the listing scan: besides everything scanDescription blocks or
// flags, the assistant must never describe a place by who lives there, who it
// suits, or how "safe" or "good" it is (steering). api/_ai.js runs this on the
// server on every answer: on a hit it regenerates once with a stricter
// instruction, then falls back to a neutral message.
//
// scanAssistantOutput(text) -> { ok: boolean, hits: [{ label, phrase }] }
const STEERING_PHRASES = [
  // safety and crime
  'safe', 'safer', 'safest', 'safety', 'unsafe', 'dangerous', 'crime', 'low-crime', 'high-crime',
  'sketchy', 'rough area', 'rough neighborhood', 'bad area', 'bad neighborhood', 'good area',
  'good neighborhood', 'nice neighborhood', 'nice area',
  // who it suits
  'good for families', 'great for families', 'perfect for families', 'ideal for families',
  'popular with families', 'family-friendly', 'family friendly', 'family-oriented', 'family oriented',
  'kid-friendly', 'kid friendly', 'good for kids', 'great for kids', 'young families',
  'popular with students', 'popular with young', 'college crowd', 'retirees', 'singles', 'hipster', 'yuppie',
  // character and change
  'up and coming', 'up-and-coming', 'gentrifying', 'gentrified', 'gentrification', 'transitional neighborhood',
  'changing neighborhood', 'desirable', 'exclusive', 'prestigious', 'diverse', 'diversity', 'ethnic',
  'demographic', 'demographics', 'predominantly', 'immigrant community',
  // school quality
  'good schools', 'great schools', 'best schools', 'top schools', 'top-rated schools', 'excellent schools',
  'bad schools', 'school quality',
  // places of worship as a selling point
  'near a church', 'near a synagogue', 'near a mosque', 'close to church', 'close to synagogue', 'close to mosque',
]
const STEERING_RULES = STEERING_PHRASES.map(phrase => ({ phrase, regex: phraseToRegex(phrase.replace(/-/g, ' ')), alt: phraseToRegex(phrase) }))

export function scanAssistantOutput(text) {
  const hits = []
  if (!text) return { ok: true, hits }
  const base = scanDescription(text, { preferences: false })
  for (const h of [...base.blocked, ...base.flagged]) hits.push({ label: h.label, phrase: h.phrase })
  const seen = new Set(hits.map(h => h.phrase))
  for (const rule of STEERING_RULES) {
    if (seen.has(rule.phrase)) continue
    if (rule.regex.test(text) || rule.alt.test(text)) {
      seen.add(rule.phrase)
      hits.push({ label: 'Steering language', phrase: rule.phrase })
    }
  }
  return { ok: hits.length === 0, hits }
}

export default scanDescription
