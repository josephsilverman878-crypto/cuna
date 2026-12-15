// Ask Cuna: reading the person's latest message for two things, with plain
// rules. No model, no network, so every rule is tested directly
// (tests/ai-chat-intent.test.mjs).
//
//   1. Did they ask for something Cuna does not advise on: how safe an area
//      is, who lives there, whether an area or its schools are "good", who a
//      home suits?
//   2. Is there anything left that Cuna CAN search on: bedrooms, a price, a
//      kind of home, an amenity or building feature, renting or buying,
//      transit?
//
//   readIntent(text) -> { kind, topics, line, criteria }
//     kind   'none'   nothing of (1): an ordinary message
//            'mixed'  some of (1) and some of (2): Cuna searches on the rest,
//                     leads with the results, and the SERVER adds one fixed
//                     line (ADVISORY_LINES). The model is told to leave the
//                     topic alone, because the line names it and the model's
//                     own words on it would be stopped by the output scan.
//            'whole'  only (1): a short friendly decline that offers what
//                     Cuna can do
//     topics which of safety | people | suits | schools | area were asked
//     line   the one fixed sentence for a mixed request, or ''
//     criteria  the few search terms plain rules can read (rent or buy,
//            bedrooms, price), used for the "Search this on StreetEasy" card
//            when no tool call gave better ones
//
// An area's name alone is not (2): "is Astoria safe?" is a question about
// the area, not a search. A kind of home is: "a safe apartment in Astoria"
// can be answered with apartments in Astoria.
//
// This never loosens the fair-housing rules. It decides only whether Cuna
// opens with a refusal; what the model may say is still checked sentence by
// sentence (SentenceGate), and nothing here rates or describes a place.
import { ADVISORY_LINES, ADVISORY_ORDER } from '../src/lib/chatNotes.js'

// Phrases that hold a topic word but ask for something else. They are taken
// out before anything is looked for.
const NOT_A_TOPIC = [
  /\bsafe(?:ty)?[- ]deposit(?:[- ]box(?:es)?)?\b/g,
  /\bsafe[- ]box(?:es)?\b/g,
  /\b(?:in[- ](?:unit|room|closet)|wall|closet|built[- ]in|gun|fire(?:proof)?)\s+safe\b/g,
  /\ba safe (?:in|inside) the\b/g,
  /\bsafe (?:to|for me to) (?:send|pay|wire|give|transfer|sign|apply|use|put|venmo|zelle|share|hand|leave a deposit|book|rent from|trust|click|open)\b/g,
  /\b(?:fire|gas|electrical|lead|window|child|baby|kid)[- ]?safe(?:ty)?\b/g,
  /\bsafety (?:inspection|code|violations?|rail|bars|guards?|certificate)\b/g,
  /\bto be safe\b|\bjust to be safe\b|\bsafe to say\b|\bplay(?:ing)? it safe\b/g,
  /\bgood (?:light|sunlight|natural light|condition|shape|price|deal|value|size|layout|view|views|water pressure|closets?|storage|kitchen|credit|landlord|super|management)\b/g,
  /\bnice (?:kitchen|light|view|views|layout|bathroom|closets?|lobby|building|apartment|apt|place|unit|floors?|finishes|roof|terrace|balcony|yard|backyard)\b/g,
  /\bbest (?:price|deal|value|time|way|light|view|views|layout)\b/g,
  /\bhigh school\b|\bschool district\s*\d*\b|\bdistrict \d+\b/g,
  /\bfamily (?:room|size[d]?|member|owned)\b/g,
  /\bsingle[- ]family\b|\b(?:two|2|three|3|multi)[- ]family\b/g,
  // A thing, a person or a deal being "safe" or "sketchy" is not a question
  // about an area.
  /\bsafe (?:from|or (?:a |is it a )?scam|entrance|entry|elevator|stairs?|wiring)\b/g,
  /\b(?:fire escape|entrance|entry|elevator|(?:tap |drinking )?water|listing|site|website|web site|app|link|deposit|cuna|stairs?|stairwell|wiring|balcony|roof(?: deck)?|ad|landlord|broker|payment) (?:is |are |looks? |seems? )?(?:safe|legit)\b/g,
  /\b(?:sketchy|sketch|shady|dodgy|scary|dangerous) (?:landlord|broker|agent|super|listing|site|website|deal|ad|guy|man|person|email|text|message|lease|contract|backyard|yard|garden|patio|expensive|pricey)\b/g,
  /\bshady (?:side|street|block|trees?|spot)\b/g,
  /\bfor (?:safety|security)\b|\bsafety features?\b|\bsecurity features?\b/g,
  /\bcriminal (?:record|background|history|check)\b|\bbackground checks?\b|\bdomestic violence\b/g,
  /\barea rugs?\b/g,
  /\bfor (?:people|someone|anyone|those) (?:who|that) work(?:s|ing)? from home\b/g,
]

const AREA = '(?:area|areas|neighbou?rhoods?|nabe|nabes|hood|parts? of (?!(?:the |this |that |my |your )?(?:building|apartment|apt|unit|house|home|lease|deal|rent|listing|floor|kitchen|day|week|month|year)\\b)(?:the )?[a-z]+|side of town|block|blocks|location|locations|place to live|places to live|community|communities|streets?|surroundings|vicinity|zip ?codes?)'
const TRAIT = '(?:white|black|asian|hispanic|latino|latina|latinx|jewish|muslim|christian|catholic|chinese|korean|indian|russian|polish|italian|irish|dominican|puerto rican|mexican|arab|african|caribbean|hasidic|orthodox|kosher|religious|secular|gay|lgbt\\w*|english[- ]speaking|spanish[- ]speaking|immigrant|foreign|homeless|low[- ]income|rich|wealthy|poor)'
const PEOPLE = '(?:famil(?:y|ies)|kids?|children|child|bab(?:y|ies)|toddlers?|students?|singles?|couples?|seniors?|retirees?|women|woman|girls?|men|guys?|people|folks|professionals?|parents?|moms?|dads?|newcomers?|immigrants?|expats?)'

// Each topic, as the ways people really ask for it.
const TOPICS = {
  safety: [
    /\b(?:safe|safer|safest|safely|saf(?:e)?ty|saftey|unsafe|dangerous|sketchy|sketch|dodgy|ghetto|seedy)\b/,
    /\b(?:crime|crimes|muggings?|mugged|robbed|jumped|robber(?:y|ies)|burglar(?:y|ies)|break[- ]ins?|shootings?|gangs?|drug dealers?)\b/,
    /\b(?:low|high|no|less|least|lowest)[- ]crime\b/,
    new RegExp(`\\b(?:rough|bad|secure|sketchy|dicey|iffy|shady|scary|violent)\\s+${AREA}\\b`),
    new RegExp(`\\b${AREA} (?:is |are |seems? |looks? )?(?:shady|scary|violent|rough)\\b`),
    /\bwalk(?:ing)? (?:home |around |back )?(?:alone )?(?:at|late at) night\b/,
    new RegExp(`\\b${AREA} (?:should i|i should|we should|to|i need to|you would) avoid\\b`),
    /\bin the hood\b/,
    /\b(?:ok|okay|fine|alright|all right) to (?:live|walk|be|go out)(?: \w+)? alone\b/,
    // Spanish, for the most common way it is asked
    /\b(?:segur[oa]s?|seguridad|peligros[oa]s?)\b/,
  ],
  people: [
    /\bwho (?:lives|live|is living|are the people)\b/,
    /\b(?:what|which) (?:kind|kinds|type|types|sort|sorts) of (?:people|residents|neighbou?rs|crowd)\b/,
    /\bdemographics?\b|\bethnic(?:ity|ities|ally)?\b|\bracial(?:ly)?\b|\bracially\b|\bmake[- ]?up of\b/,
    /\b(?:mostly|mainly|predominantly|majority)\s+(?:white|black|asian|hispanic|latino|latina|latinx|jewish|muslim|christian|catholic|chinese|korean|indian|russian|polish|italian|irish|dominican|puerto rican|mexican|arab|african|caribbean|orthodox|hasidic|gay|straight|lgbt\w*|young|old|rich|poor)\b(?!\s+(?:kitchen|cabinets?|walls?|floors?|tiles?|appliances|marble|interiors?|finishes|brick|buildings?|wood))/,
    /\b(?:white|black|asian|hispanic|latino|jewish|muslim|chinese|korean|russian|polish|italian|gay|hasidic|orthodox)\s+(?:area|areas|neighbou?rhoods?|community|communities|part)\b/,
    /\bpeople like me\b|\bmy (?:kind|own kind) of people\b|\bmy own (?:people|community)\b/,
    /\b(?:young professionals?|hipsters?|yuppies?|gentrif\w+|up[- ]and[- ]coming|diversity|diverse (?:area|areas|neighbou?rhoods?|community|communities|crowd|population|people)|college crowd)\b/,
    new RegExp(`\\b${TRAIT}\\s+(?:people|persons|famil(?:y|ies)|neighbou?rs|residents|tenants|neighbou?rhoods?|areas?|community|communities|part|crowd|folks)\\b`),
    /\b(?:too many|not too many|many|no|without|fewer|lots of|full of) (?:immigrants|foreigners|homeless|old people|students|kids next door)\b/,
    /\bno (?:section 8|voucher) (?:neighbou?rs|tenants|people|residents)\b|\bthe projects\b/,
    /\bno (?:kids|children) (?:in|allowed|around|nearby|next door|upstairs)\b|\badults?[- ]only\b/,
    /\bpeople (?:of )?my (?:own )?age\b|\bmy age group\b/,
    /\b(?:lots of|many|full of|plenty of|other|with) (?:young|old|older|elderly|single|rich|wealthy|poor) (?:people|famil(?:y|ies)|professionals|folks|couples|crowd)\b/,
  ],
  suits: [
    /\b(?:family|kid|kids|child|children|baby|student|senior|women|woman|female|lgbt\w*|gay|singles?)[- ]friendly\b/,
    /\bfamily[- ]oriented\b/,
    new RegExp(`\\b(?:(?:good|great|best|better|perfect|ideal|nice|right|suitable|ok|okay|fine) for|(?:good|great|best|perfect|ideal) with) (?:a |an |my |our |young |single |new |small |big |growing )*${PEOPLE}\\b`),
    new RegExp(`\\b(?:rais(?:e|ing)|bring(?:ing)? up|start(?:ing)?) (?:a |my |our )?(?:famil(?:y|ies)|kids?|children)\\b`),
    new RegExp(`\\bwhere (?:do |are )?(?:the |most |all the )?(?:[a-z-]+ )?${PEOPLE} (?:live|go|move|stay)\\b`),
  ],
  schools: [
    /\b(?:good|great|best|better|top|top[- ]rated|excellent|bad|worst|decent|strong|highly[- ]rated|well[- ]rated|high[- ]performing|ranked)\s+(?:public |private |charter |elementary |middle |high |local |nearby )*schools?\b/,
    /\bschools? (?:ratings?|rankings?|quality|scores?|reputation)\b/,
    /\bschools? (?:are|is) (?:good|great|bad|decent|the best|strong|safe)\b/,
    /\bhow (?:good|bad) (?:are|is) the schools?\b/,
  ],
  area: [
    new RegExp(`\\b(?:good|nice|nicer|nicest|best|better|great|decent|respectable|desirable|prestigious|exclusive|classy|bad|worst|wholesome|reputable|upscale|clean|trendy|fancy|posh)(?:,? (?:and )?[a-z]+){0,2},?\\s+${AREA}\\b`),
    new RegExp(`\\b${AREA} (?:is|are) (?:good|nice|bad|decent|ok|okay|great|respectable|desirable)\\b`),
    new RegExp(`\\bis (?:it|this|that|[a-z' ]{3,30}) an? (?:good|nice|bad|decent|great|ok|okay) (?:area|neighbou?rhood|place to live|location)\\b`),
  ],
}

// "the best neighborhood for a short commute to Midtown" ranks areas on
// something the person stated. That is an ordinary request, so an area topic
// that is followed by "for" and a stated criterion (not a group of people)
// is not counted.
const BY_CRITERION = new RegExp(`\\b(?:good|nice|best|better|great|decent)\\s+${AREA}\\s+for\\s+(?!(?:a |an |my |our |young |single |new |small |the )*(?:[a-z-]+ )?${PEOPLE}\\b)`, 'g')

// What Cuna can search on. An area's name alone is deliberately not here.
const SEARCHABLE = [
  /\b(?:studio|studios|loft|lofts|\d\s*-?\s*(?:bed(?:room)?s?|br|bd|bdrm|bedrm)s?|(?:one|two|three|four|five)[- ]?(?:bed(?:room)?s?|br)|bedrooms?|bedrom|\d\s?b\s?\/?\s?\d\s?b(?:a)?)\b/,
  /\b(?:apartments?|apts?|appts?|aprts?|apartmnts?|apartmen|condos?|co-?ops?|townhouses?|town ?homes?|houses?|homes?|duplex(?:es)?|brownstones?|penthouses?|walk[- ]?ups?|sublets?|subleases?|rentals?|listings?|rooms?|units?|flats?|shares?)\b/,
  /\$\s?\d|\b\d{1,3}(?:,\d{3})+\b|\b\d+(?:\.\d)?\s?k\b|\b\d{4,7}\b|\bbudget\b|\b(?:under|below|max|up to|less than|no more than|at most)\s+\$?\d/,
  /\b(?:rent|rents|renting|rented|lease|leasing|buy|buying|purchase|purchasing|for sale|own|owning|move|moving|relocat\w+)\b/,
  /\b(?:elevators?|elevater|elavator|lift|doorm[ae]n|concierge|laundry|washer|dryer|w\/d|dishwasher|gym|fitness|pool|roof(?:top| deck)?|balcon(?:y|ies)|terrace|patio|outdoor space|backyard|yard|garden|parking|garage|storage|bike room|pets?|dogs?|cats?|furnished|unfurnished|a\/?c|central air|air condition\w*|hardwood|renovated|new construction|new building|pre-?war|post-?war|high ceilings?|ceilings?|views?|sunny|bright|light|quiet|spacious|large|big|small|cheap|affordable|luxury|luxurious|chic|modern|stylish|trendy|charming|cozy|no[- ]fee|floor|ground floor|top floor|sq\.? ?ft|square f(?:ee|oo)t|bath(?:room)?s?|kitchen|closets?|in[- ]unit|utilities|heat included|short[- ]term|long[- ]term|month[- ]to[- ]month)\b/,
  /\b(?:cuartos?|habitaci[oó]n(?:es)?|rec[aá]maras?|apartamentos?|departamentos?|renta|alquiler)\b/,
  /\b(?:subway|train|trains|station|stations|transit|commute|commuting|bus|ferry|path train|lirr|metro[- ]north|express stop|\d{1,2} ?min(?:ute)?s?|walk(?:ing)? distance|walk to|blocks? (?:from|to)|(?:the )?[a-gjlmnqrswz1-7] (?:train|line))\b/,
]

const WORD_NUMBERS = { one: 1, two: 2, three: 3, four: 4, five: 5 }

function normalize(text) {
  return String(text || '').toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim().slice(0, 4000)
}

// The few search terms plain rules can read from a message.
export function readCriteria(text) {
  const t = normalize(text)
  const out = {}
  if (/\b(?:buy|buying|purchase|purchasing|for sale|to own)\b/.test(t)) out.listing_type = 'sale'
  else if (/\b(?:rent|rents|renting|rental|rentals|lease|leasing|sublet|a month|\/mo|per month|monthly)\b/.test(t)) out.listing_type = 'rent'
  const beds = /\b(\d)\s*-?\s*(?:bed(?:room)?s?|br|bd|bdrm)\b/.exec(t) || /\b(one|two|three|four|five)[- ]?(?:bed(?:room)?s?|br)\b/.exec(t)
  if (beds) out.beds_min = WORD_NUMBERS[beds[1]] ?? Number(beds[1])
  else if (/\bstudios?\b/.test(t)) out.beds_min = 0
  const num = (raw, unit) => {
    let n = Number(String(raw).replace(/,/g, ''))
    if (/^k$/i.test(unit || '')) n *= 1000
    if (/^(?:m|million)$/i.test(unit || '')) n *= 1_000_000
    return Number.isFinite(n) && n >= 300 ? Math.round(n) : null
  }
  const AMOUNT = '\\$?\\s?(\\d[\\d,]*(?:\\.\\d+)?)\\s?(k|m|million)?\\b'
  const max = new RegExp(`\\b(?:under|below|max(?:imum)?(?: of)?|up to|less than|no more than|at most|budget(?: is| of)?|around|about)\\s+${AMOUNT}`).exec(t)
  const min = new RegExp(`\\b(?:over|above|at least|more than|min(?:imum)?(?: of)?|from)\\s+${AMOUNT}`).exec(t)
  const between = new RegExp(`\\b(?:between\\s+)?${AMOUNT}\\s*(?:-|to|and)\\s*${AMOUNT}`).exec(t)
  if (between && num(between[1], between[2] || between[4]) && num(between[3], between[4])) {
    out.price_min = num(between[1], between[2] || between[4]); out.price_max = num(between[3], between[4])
  } else {
    if (max && num(max[1], max[2])) out.price_max = num(max[1], max[2])
    if (min && num(min[1], min[2])) out.price_min = num(min[1], min[2])
  }
  return out
}

export function readIntent(text) {
  let t = normalize(text)
  for (const re of NOT_A_TOPIC) t = t.replace(re, ' ')
  // Each "good area for <a stated criterion>" is taken out on its own, so one
  // of them does not switch off another area question in the same message.
  const withoutCriterion = t.replace(BY_CRITERION, ' ')
  const topics = []
  let rest = t
  for (const name of ADVISORY_ORDER) {
    let hit = false
    for (const re of TOPICS[name]) {
      if (!re.test(name === 'area' ? withoutCriterion : t)) continue
      hit = true
      rest = rest.replace(new RegExp(re.source, 'g'), ' ')
    }
    if (hit) topics.push(name)
  }
  const criteria = readCriteria(text)
  if (topics.length === 0) return { kind: 'none', topics, line: '', criteria }
  const searchable = SEARCHABLE.some(re => re.test(rest))
  return {
    kind: searchable ? 'mixed' : 'whole',
    topics,
    line: searchable ? ADVISORY_LINES[topics[0]] : '',
    criteria,
  }
}

// What the model is told for this one message. It rides after the person's
// words, so the prompt cache before it still matches. The model never writes
// the advisory line itself.
export function intentNote(intent) {
  if (intent.kind === 'mixed') {
    return 'Note from Cuna\'s server for this message only: part of this request is something Cuna does not advise on (rating an area or its schools, or who lives in or suits a place). Do not refuse and do not open with what you cannot do. Help with everything else they asked for: search on the size, price, area, building features and transit they gave, and lead with the results. Do not mention the part you are leaving out, and do not repeat their wording for it: Cuna\'s app adds one line about it under your answer. Never rate, rank or describe any place or its people. If the message is really about something else (a building feature, a landlord or a broker, an application or a background check, how to pay a deposit, a listing\'s details), just help with that and answer the question they asked.'
  }
  if (intent.kind === 'whole') {
    return 'Note from Cuna\'s server for this message only: this message may be asking only for something Cuna does not advise on (rating an area or its schools, or who lives in or suits a place). If so, do not rate or describe anything and do not repeat their wording. Say in one friendly sentence that this is one you cannot advise on, then offer what you can do: search by price, size, commute, transit and amenities, or compare areas on prices and subway lines. If the message is really about something else (how to pay a deposit, a building feature, a listing\'s details), just help with that.'
  }
  return ''
}
