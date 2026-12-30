// A reply sent by email, cleaned before it is saved to a conversation.
// Pure: no network, no database, no env.
//
// The thread should show what the person wrote and nothing else: no quoted
// original, no signature block, no "<mailto:...>" residue, no logo file names.
// It also protects privacy: a signature carries a phone number and a real
// address, and neither person's address is shown unless they choose to share it.
//
// The rule that wins every tie: never cut real content. When unsure, the text
// stays. A message that would end up empty keeps its first lines.

import { stripQuotedReply } from './_messaging.js'

const IMAGE_EXT = '(?:png|jpe?g|gif|bmp|svg|webp|tiff?|heic|ico)'

// ---------------------------------------------------------------- link and image residue
// Outlook writes links in plain text as "label<url>" and pictures as
// "[file.png]"; Gmail writes "[image: alt]".
export function stripMailResidue(input) {
  return String(input || '')
    // "[logo.png]", "[cid:image001.png@01DB...]", "[image: Logo]", "[Image]"
    .replace(new RegExp(`\\[[^\\[\\]\\n]{0,150}\\.${IMAGE_EXT}(?:@[^\\[\\]\\s]*)?\\]`, 'gi'), '')
    .replace(/\[cid:[^[\]\n]*\]/gi, '')
    .replace(/\[image(?::[^[\]\n]{0,150})?\]/gi, '')
    .replace(/\bcid:[\w.!#$%&'*+/=?^`{|}~-]+@[\w.-]+/gi, '')
    // "name@x.com<mailto:name@x.com>" keeps the label; a bare "<mailto:a@b.com>" keeps the address.
    .replace(/(\S)<mailto:[^<>\s]*>/gi, '$1')
    .replace(/<mailto:([^<>\s?]*)[^<>\s]*>/gi, '$1')
    // "cuna.com<https://cuna.com/>" keeps the label; a bare "<https://x>" keeps the link.
    .replace(/(\S)<https?:\/\/[^<>\s]*>/gi, '$1')
    .replace(/<(https?:\/\/[^<>\s]*)>/gi, '$1')
    .replace(/[ \t]+$/gm, '')
}

// ---------------------------------------------------------------- what a signature line looks like
const SIGN_OFFS = [
  'best', 'best regards', 'best wishes', 'all the best', 'all best', 'kind regards', 'warm regards', 'regards',
  'thanks', 'thanks so much', 'thanks again', 'many thanks', 'thank you', 'thank you so much', 'thank you again',
  'sincerely', 'yours sincerely', 'sincerely yours', 'yours truly', 'cheers', 'warmly', 'respectfully',
  'talk soon', 'take care',
  // Spanish
  'saludos', 'saludos cordiales', 'un saludo', 'un cordial saludo', 'gracias', 'muchas gracias', 'mil gracias',
  'atentamente', 'cordialmente',
  // French
  'cordialement', 'bien cordialement', 'merci',
]
const SIGN_OFF_RE = new RegExp(`^\\s*(${SIGN_OFFS.join('|')})\\s*[,.!]?\\s*[-–]?\\s*$`, 'i')
// "Thanks, Joseph" on one line: the rest must look like a name.
const SIGN_OFF_NAME_RE = new RegExp(`^\\s*(${SIGN_OFFS.join('|')})\\s*[,!]\\s*(.+)$`, 'i')
// A phone or mail app's own line. Nothing a person typed. It must name a
// device or a mail app, so "Sent via the link you gave me" stays.
const DEVICE_WORD = /(iphone|ipad|ipod|android|galaxy|samsung|pixel|huawei|xiaomi|motorola|blackberry|smartphone|outlook|gmail|yahoo|aol|proton|mail for |mobile device|(my|mi|mon) (mobile|phone|m[oó]vil|tel[eé]fono|celular|t[eé]l[eé]phone)\s*$)/i
const DEVICE_START = /^(?:sent (?:from|via|using|with)|enviado desde|envoy[ée] (?:de|depuis)) (.+)$/i
export function isDeviceLine(line) {
  const s = String(line || '').trim().replace(/\.$/, '')
  if (!s || s.length > 90) return false
  if (/[.!?]\s+\S/.test(s)) return false // a second sentence: a person wrote this
  if (/^get outlook for \S.{0,40}$/i.test(s)) return true
  const m = DEVICE_START.exec(s)
  return !!m && DEVICE_WORD.test(m[1])
}

const PHONE = '(?:\\+?\\d{1,3}[\\s.-]?)?(?:\\(\\d{3}\\)|\\d{3})[\\s.-]?\\d{3}[\\s.-]?\\d{4}(?:\\s*(?:x|ext\\.?)\\s*\\d{1,6})?'
const EMAIL = "[\\w.!#$%&'*+/=?^`{|}~-]+@[\\w-]+(?:\\.[\\w-]+)+"
const URL = '(?:https?:\\/\\/\\S+|www\\.\\S+|[\\w-]+(?:\\.[\\w-]+)*\\.(?:com|net|org|nyc|co|io|us|realty|homes|estate)(?:\\/\\S*)?)'
const LABEL = '(?:(?:cell|mobile|mob|tel|telephone|phone|office|direct|main|fax|email|e-mail|mail|web|website|site|m|c|o|t|p|d|f|e|w|tel[eé]fono|m[oó]vil|celular|correo)\\s*[:.|]?\\s*)'
const SEP = '\\s*[|•·,/-]?\\s*'
// A whole line made of nothing but phone numbers, addresses and links.
const CONTACT_RE = new RegExp(`^\\s*(?:${LABEL}?(?:${PHONE}|${EMAIL}|${URL})${SEP})+$`, 'i')

export const isContactLine = (line) => CONTACT_RE.test(String(line || ''))
// A contact line with a phone number or an email address in it. A line of
// bare links is something people paste, so by itself it is never a signature.
const HARD_RE = new RegExp(`${PHONE}|${EMAIL}`, 'i')
const isHardContactLine = (line) => isContactLine(line) && HARD_RE.test(line)
const BARE_PHONE_RE = new RegExp(`^\\s*${PHONE}\\s*$`)

const ZIP_RE = /\b[A-Za-z .]+,?\s+(?:[A-Z]{2}|New York|New Jersey|Connecticut)\.?\s+\d{5}(?:-\d{4})?\s*$/
const STREET_RE = /^\s*\d{1,5}\s+[\p{L}0-9 .'-]{2,40}(?:,?\s*(?:#|suite|ste|floor|fl|apt|unit)\.?\s*\w+)?\s*,?$/iu
const isZipLine = (line) => ZIP_RE.test(line)
const isAddressLine = (line) => ZIP_RE.test(line) || STREET_RE.test(line)

const DISCLAIMER_RE = /\b(confidential|intended recipient|privileged|equal housing|fair housing|standard operating procedure|licensed real estate|please consider the environment|do not print|wire fraud|aviso de confidencialidad)\b/i

const NAME_PARTICLES = new Set(['de', 'del', 'la', 'las', 'los', 'van', 'von', 'der', 'da', 'dos', 'di', 'y', 'bin', 'al', 'el'])
// Capitalised words that open a sentence far more often than they are a name.
const NOT_A_NAME = new Set([
  'see', 'you', 'yes', 'no', 'ok', 'okay', 'sure', 'today', 'tomorrow', 'tonight', 'works', 'perfect', 'great',
  'sounds', 'good', 'please', 'call', 'text', 'let', 'me', 'know', 'i', 'we', 'the', 'at', 'on', 'for', 'and',
  'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'noon', 'morning', 'afternoon',
  'evening', 'hi', 'hello', 'hey', 'also', 'will', 'can', 'done', 'confirmed', 'available', 'not', 'still',
  'si', 'sí', 'hola', 'vale', 'claro', 'perfecto', 'mañana', 'hoy', 'nos', 'vemos',
  // Words for homes and paperwork: "Garden Duplex" and "Video Tour" are not people.
  'penthouse', 'garden', 'duplex', 'triplex', 'studio', 'loft', 'unit', 'apartment', 'apt', 'floor', 'suite',
  'townhouse', 'building', 'bedroom', 'bedrooms', 'bath', 'option', 'options', 'video', 'tour', 'virtual', 'plan',
  'photos', 'pictures', 'application', 'lease', 'listing', 'open', 'house', 'home', 'street', 'avenue', 'link',
  'attached', 'address', 'deposit', 'rent', 'two', 'three', 'first', 'second', 'new', 'both', 'either',
])

// "Joseph M. Silverman", "María de la Cruz", "J. Silverman, Esq."
export function isNameLine(line) {
  const s = String(line || '').trim().replace(/,\s*(jr|sr|esq|phd|mba|cpa|ii|iii|iv)\.?$/i, '').replace(/^[-–~]\s*/, '')
  if (!s || s.length > 40 || /\d/.test(s) || /[?!:;@/]/.test(s)) return false
  const words = s.split(/\s+/)
  if (words.length > 5) return false
  let capitals = 0
  for (const w of words) {
    const low = w.toLowerCase().replace(/[.,]$/, '')
    if (NAME_PARTICLES.has(low)) continue
    if (NOT_A_NAME.has(low)) return false
    if (!/^\p{Lu}[\p{L}'’-]*\.?$/u.test(w)) return false
    capitals++
  }
  return capitals > 0
}

// "Joseph Silverman | SilverLine Realty": a name, then a company or a title.
function startsWithName(line) {
  const s = String(line || '')
  if (isNameLine(s)) return true
  const parts = s.split(/\s*[|•·]\s*/)
  return parts.length > 1 && parts.length <= 4 && isNameLine(parts[0])
}

// Words that open a sentence. A line after a sign-off that starts with one
// is something the person is saying, not part of a signature.
const SENTENCE_OPENERS = new Set([
  'i', "i'm", "i'll", "i'd", "i've", 'we', "we'll", "we're", 'let', "let's", 'see', 'please', 'can', 'could', 'also',
  'and', 'but', 'if', 'it', "it's", 'is', 'the', 'that', 'this', 'there', 'call', 'text', 'yes', 'no', 'ps',
  'p.s.', 'p.s', 'pd', 'looking', 'talk', 'does', 'do', 'what', 'when', 'where', 'how', 'will', 'would', 'you',
  'your', 'my', 'just', 'here', 'feel', 'happy', 'sorry', 'so', 'btw', 'one', 'hope', 'have', 'are', 'by',
  'yo', 'nos', 'por', 'si', 'sí', 'te', 'me', 'le', 'también', 'tambien', 'puedes', 'puede', 'hasta', 'cualquier',
])
const ENDS_LIKE_A_COMPANY = /\b(inc|llc|corp|co|ltd|esq|jr|sr|pllc|llp|p\.c|s\.a)\.$/i

// A short line that can sit in a signature: a title, a company, pronouns, a licence number.
function isShortSignatureLine(line) {
  const s = line.trim()
  if (s.length > 70) return false
  const words = s.split(/\s+/)
  if (words.length > 8) return false
  if (/[?!]$/.test(s)) return false
  if (/\.$/.test(s) && !ENDS_LIKE_A_COMPANY.test(s)) return false
  const first = words[0].toLowerCase().replace(/[,:]$/, '')
  if (SENTENCE_OPENERS.has(first)) return false
  // A number in a short line is a time, a date or a count ("Tuesday at 3 is
  // also fine"), unless it is a licence or a suite number.
  if (/\d/.test(s) && !/(#|\b(lic|license|licence|licencia|nmls|dre|suite|ste|floor|fl|ext)\b)/i.test(s)) return false
  // A lower-case start is a sentence carried on, except "she/her" and the like.
  if (/^\p{Ll}/u.test(s) && !/^\w+\/\w+/.test(s) && !isContactLine(s)) return false
  return true
}

// Everything after a sign-off, judged as a whole. `needName` asks that the
// first line be a name or a contact detail ("Best," / "Joseph Silverman").
// A title or a company with no phone, email, site or city line near it is
// not enough: "Thanks, / Joseph / Bring ID and two pay stubs" is a message.
function isSignatureTail(tail, needName, needContact = false) {
  const rest = tail.filter((l) => l.trim())
  if (rest.length > 15) return false
  if (needName && rest.length && !startsWithName(rest[0]) && !isContactLine(rest[0])) return false
  let soft = 0
  let hard = 0
  for (let i = 0; i < rest.length; i++) {
    const l = rest[i]
    if (isContactLine(l) || isZipLine(l)) { hard++; continue }
    if (DISCLAIMER_RE.test(l)) {
      // A legal footer under contact details runs to the end of the email.
      if (hard > 0) break
      continue
    }
    if (i === 0 && startsWithName(l)) continue
    if (STREET_RE.test(l) || isShortSignatureLine(l)) { soft++; continue }
    return false
  }
  if (needContact && hard === 0) return false
  return soft === 0 || hard > 0
}

// The person is handing over a number or an address on purpose.
const OFFERS_CONTACT = /(:\s*$|\b(call|text|reach|number|phone|cell|email|e-mail|contact|whatsapp|address|website|link|site|ll[aá]m\w*|escr[ií]b\w*|correo|tel[eé]fono|n[uú]mero|direcci[oó]n)\b)/i

const lastTextLine = (lines, before) => {
  for (let i = before - 1; i >= 0; i--) if (lines[i].trim()) return i
  return -1
}

// ---------------------------------------------------------------- the signature cut
const dropDeviceLines = (lines) => lines.filter((l) => !isDeviceLine(l))

export function stripSignature(input) {
  // "Sent from my iPhone" goes wherever it sits; the lines around it stay.
  const lines = dropDeviceLines(String(input || '').replace(/\r\n?/g, '\n').split('\n'))
  let end = lines.length

  // 1. The standard delimiter.
  for (let i = 0; i < end; i++) if (/^-- ?$/.test(lines[i])) { end = i; break }

  // 2. A sign-off line with only signature lines after it.
  for (let i = 0; i < end; i++) {
    const line = lines[i]
    const tail = lines.slice(i + 1, end)
    const hasTail = tail.some((l) => l.trim())
    if (SIGN_OFF_RE.test(line)) {
      // "Thanks" as the last line is a person being polite. It stays.
      if (hasTail && isSignatureTail(tail, true)) { end = i; break }
      continue
    }
    // "Thanks, Dana" may be said TO Dana, so it needs contact details under it.
    const named = SIGN_OFF_NAME_RE.exec(line)
    if (named && isNameLine(named[2]) && hasTail && isSignatureTail(tail, false, true)) { end = i; break }
  }

  // A long legal footer right under contact details runs to the end of the email.
  for (let i = 1; i < end; i++) {
    if (lines[i].trim().length < 60 || !DISCLAIMER_RE.test(lines[i])) continue
    const up = lastTextLine(lines, i)
    if (up >= 0 && (isContactLine(lines[up]) || isZipLine(lines[up]))) { end = i; break }
  }

  // 3. Trailing contact details (with the address and legal lines mixed in).
  //    Only a block that holds a phone number or an email address counts.
  const passable = (l) => !l.trim() || isContactLine(l) || isAddressLine(l) || DISCLAIMER_RE.test(l)
  let start = end
  while (start > 0 && passable(lines[start - 1])) start--
  while (start < end && !isContactLine(lines[start])) start++
  const block = lines.slice(start, end).filter((l) => l.trim())
  if (block.some(isHardContactLine)) {
    const first = lines.findIndex((l) => l.trim())
    const prev = lastTextLine(lines, start)
    // The name, title and company on top of those details: up to five lines
    // with no gap between them, and the top one must be a name.
    let top = -1
    let p = prev
    for (let n = 0; n < 5 && p > first; n++) {
      const l = lines[p]
      if (startsWithName(l)) top = p
      else if (!(isShortSignatureLine(l) && /^\p{Lu}/u.test(l.trim()))) break
      if (!lines[p - 1].trim()) break
      p--
    }
    const cutAt = top > first ? top : start
    const above = lastTextLine(lines, cutAt)
    const offered = above >= 0 && OFFERS_CONTACT.test(lines[above]) &&
      // Above a name block it must sit right on top of it, or end in a colon:
      // "Please call my assistant to schedule:" / "Dana Whitfield" / number.
      (cutAt === start || above === cutAt - 1 || /:\s*$/.test(lines[above]))
    // A lone number typed straight under the last sentence, with no name and
    // no label, is the person giving their number. It stays.
    const typed = cutAt === start && block.length === 1 && BARE_PHONE_RE.test(block[0]) &&
      start > 0 && !!lines[start - 1].trim()
    if (!offered && !typed) {
      end = cutAt
      // And the sign-off above the name, if there is one.
      if (above > first && SIGN_OFF_RE.test(lines[above])) end = above
    }
  }

  return lines.slice(0, end).join('\n')
}

const tidy = (s) => String(s || '').replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim()

// ---------------------------------------------------------------- the one entry point
// Quoted original off, residue out, signature off. A message with words of
// its own never comes back empty: it keeps its first lines. Only a reply that
// was nothing but a quote, a picture name or "Sent from my iPhone" is empty.
export function cleanReply(input) {
  const unquoted = stripMailResidue(stripQuotedReply(input))
  const cleaned = tidy(stripSignature(unquoted))
  if (cleaned) return cleaned.slice(0, 4000)
  // Everything looked like a signature ("Thanks," / "Joseph"). Keep the start.
  return tidy(dropDeviceLines(tidy(unquoted).split('\n')).filter((l) => l.trim()).slice(0, 3).join('\n')).slice(0, 4000)
}

// ---------------------------------------------------------------- attachments
// Outlook names signature pictures image001.png; an iPhone names a photo image0.jpeg.
const SIGNATURE_IMAGE_NAME = /^(image\d{3,}|outlook[-_][\w-]*|(signature|sig)[-_ ]?\d*|banner|icon|facebook|linkedin|instagram|twitter|youtube|x)$|^(image\d{3,}|outlook[-_])|logo|_sig$/i
const SMALL_INLINE = 60 * 1024
const SMALL_NAMED = 100 * 1024
// Outlook's image001.png in a signature is often several hundred KB.
const LARGE_INLINE_LOGO = 1024 * 1024

// A logo or a picture inside a signature: not something the person sent.
export function isSignatureImage(a) {
  if (!a || typeof a !== 'object') return false
  const type = String(a.content_type || a.contentType || a.type || '')
  const name = String(a.filename || a.name || '')
  const isImage = /^image\//i.test(type) || new RegExp(`\\.${IMAGE_EXT}$`, 'i').test(name)
  if (!isImage) return false
  const size = Number(a.size)
  const known = Number.isFinite(size) && size > 0
  const inline = /inline/i.test(String(a.content_disposition || a.contentDisposition || a.disposition || '')) ||
    !!(a.content_id || a.contentId || a.cid)
  const named = SIGNATURE_IMAGE_NAME.test(name.replace(/\.[^.]+$/, ''))
  // Apple Mail sends every photo inline, so inline alone is not enough: the
  // picture must be tiny, or carry a logo's name. A photo is still mentioned.
  if (inline && known && size <= SMALL_INLINE) return true
  if (!named) return false
  if (!known || size <= SMALL_NAMED) return true
  // A logo saved large is still a logo, but only where a logo is likely and
  // a sent picture is not: inside the message, as a PNG or GIF. Outlook
  // names EVERY pasted picture image001, so a JPEG, a HEIC, or anything
  // attached as a file is still mentioned.
  const logoKind = /^image\/(png|gif)$/i.test(type) || /\.(png|gif)$/i.test(name)
  return inline && logoKind && size <= LARGE_INLINE_LOGO
}

// True when the thread should say an attachment was left out.
export function hasRealAttachment(list) {
  const all = Array.isArray(list) ? list : []
  return all.some((a) => !isSignatureImage(a))
}
