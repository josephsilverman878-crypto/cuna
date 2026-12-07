// /admin poster review: does the poster's email domain look like their
// brokerage, and is it a free-mail address? Information for the admin only.
// It approves nothing and blocks nothing; a person still decides.
// Pure: no network. Tested in tests/growth-verification.test.mjs.

export const FREE_MAIL = new Set([
  'gmail.com', 'googlemail.com', 'yahoo.com', 'ymail.com', 'rocketmail.com', 'outlook.com', 'hotmail.com',
  'live.com', 'msn.com', 'aol.com', 'icloud.com', 'me.com', 'mac.com', 'proton.me', 'protonmail.com', 'pm.me',
  'gmx.com', 'gmx.us', 'mail.com', 'zoho.com', 'yandex.com', 'fastmail.com', 'hey.com', 'tutanota.com',
  'comcast.net', 'verizon.net', 'optonline.net', 'optimum.net', 'att.net', 'sbcglobal.net', 'earthlink.net',
  'rcn.com', 'nyc.rr.com', 'rr.com', 'cox.net', 'charter.net', 'qq.com', '163.com',
])

// Words that say "this is a real estate company" but not which one.
const FILLER = new Set([
  'the', 'and', 'of', 'at', 'for', 'real', 'estate', 'realty', 'realtors', 'realtor', 'group', 'llc', 'inc', 'corp',
  'co', 'company', 'ltd', 'lp', 'properties', 'property', 'management', 'mgmt', 'brokerage', 'brokers', 'associates',
  'partners', 'team', 'homes', 'home', 'residential', 'international', 'intl', 'nyc', 'ny', 'new', 'york', 'services',
  'advisors', 'holdings', 'development', 'apartments', 'rentals', 'sales', 'usa',
])

export function emailDomain(email) {
  const m = /@([a-z0-9.-]+\.[a-z]{2,})\s*$/i.exec(String(email || '').trim())
  return m ? m[1].toLowerCase() : ''
}

// "mail.bhsusa.com" -> "bhsusa"; "agent.corcoran.co.uk" -> "corcoran"
export function domainCore(domain) {
  const parts = String(domain || '').toLowerCase().split('.').filter(Boolean)
  if (parts.length < 2) return ''
  const twoPartTld = parts.length >= 3 && parts[parts.length - 2].length <= 3 && parts[parts.length - 1].length === 2
  return parts[parts.length - (twoPartTld ? 3 : 2)]
}

function words(name) {
  return String(name || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean)
}

// Returns { status, domain, label, detail }.
// status: 'match' | 'differs' | 'free' | 'no_brokerage' | 'no_email'
export function checkEmailDomain({ email, brokerage_name: brokerage, license_type: licenseType } = {}) {
  const domain = emailDomain(email)
  if (!domain) return { status: 'no_email', domain: '', label: 'No email address on file', detail: '' }
  const isOwner = licenseType === 'owner'

  if (FREE_MAIL.has(domain)) {
    return {
      status: 'free', domain,
      label: `Free email address (${domain})`,
      detail: isOwner
        ? 'Usual for an owner. It says nothing either way.'
        : 'Anyone can open one, so it does not tie this person to the brokerage. Rely on the license check.',
    }
  }

  const all = words(brokerage)
  if (all.length === 0) {
    return {
      status: 'no_brokerage', domain,
      label: `Company email (${domain})`,
      detail: isOwner ? 'Owner account: no brokerage to compare with.' : 'No brokerage name on file to compare with.',
    }
  }

  const core = domainCore(domain).replace(/[^a-z0-9]/g, '')
  const named = all.filter(w => !FILLER.has(w))
  const squished = all.join('')
  const squishedNamed = named.join('')
  const initials = all.map(w => w[0]).join('')
  const namedInitials = named.map(w => w[0]).join('')

  const hit =
    (squishedNamed.length >= 3 && (core.includes(squishedNamed) || (core.length >= 4 && !FILLER.has(core) && squishedNamed.includes(core)))) ||
    named.some(w => w.length >= 4 && core.includes(w)) ||
    (core.length >= 5 && !FILLER.has(core) && squished.includes(core)) ||
    [initials, namedInitials].some(i => i.length >= 3 && core.startsWith(i) && (core === i || FILLER.has(core.slice(i.length))))

  return hit
    ? { status: 'match', domain, label: `Email domain matches the brokerage (${domain})`, detail: `Brokerage on file: ${brokerage}.` }
    : {
        status: 'differs', domain,
        label: `Email domain does not match the brokerage (${domain})`,
        detail: `Brokerage on file: ${brokerage}. Agents often use a team or personal domain, so this is a prompt to look, not a problem by itself.`,
      }
}
