// Agent verification: which step a poster is on and every word the screens
// show. Pure: no network, no build-time flags, no UI library, so it runs
// under plain Node (tests/verify-ui.test.mjs). The rules shared with the
// server are in verifyRules.js; the flags and every call are in verify.js.
//
// A test holds a short list of words these screens never use about a
// person (the contract's list), and bans dashes used as punctuation.

import { licenseTypeLabel, proofLine, REFUSE_REASONS } from './verifyRules.js'

export const STAGES = ['need_license', 'name_differs', 'choose_proof', 'in_review', 'refused', 'verified', 'owner']

// profile: the signed-in person's profiles row. v: the verification object
// the database returns for them, or null when they have not started.
export function verifyStage(profile, v) {
  const typedOwner = profile?.license_type === 'owner'
  if (!v) return typedOwner ? 'owner' : 'need_license'
  if (v.state === 'refused') return 'refused'
  if (v.state === 'in_review') return 'in_review'
  if (v.level >= 2) return 'verified'
  if (v.track === 'owner') return 'owner'
  if (!v.license_tail) return 'need_license'
  if (v.level >= 1) return 'choose_proof'
  return v.name_match === false ? 'name_differs' : 'need_license'
}

// An account approved before this flow existed keeps publishing while it
// finishes the steps.
export function isOldFlow(profile, stage) {
  return Boolean(profile?.verified) && stage !== 'verified'
}

export function longDate(value) {
  if (!value) return ''
  const d = new Date(String(value).length === 10 ? value + 'T12:00:00' : value)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
}

export function oldFlowLine(profile, v, stage) {
  if (!isOldFlow(profile, stage)) return ''
  const by = longDate(v?.l2_due_by)
  return by ? `You can keep publishing. Please finish this by ${by}.` : 'You can keep publishing. Please finish this.'
}

// "PUBLIC JANE Q, Licensed Real Estate Salesperson, COMPASS"
export function licenseLine(v) {
  if (!v?.holder_name) return ''
  return [v.holder_name, licenseTypeLabel(v.license_type), v.business_name].filter(Boolean).join(', ')
}

// The three lines on top of /get-verified. status: 'done', 'todo' or 'look'.
export function checklistFor(stage, v, { emailConfirmed = true } = {}) {
  const email = emailConfirmed
    ? { id: 'email', status: 'done', label: 'Email confirmed' }
    : { id: 'email', status: 'todo', label: 'Confirm your email address' }
  if (stage === 'owner' || v?.track === 'owner') {
    const person = stage === 'verified' ? { status: 'done', label: 'A person at Cuna checked your account' }
      : stage === 'in_review' ? { status: 'look', label: 'A person at Cuna is looking' }
      : { status: 'todo', label: 'A person at Cuna checks your account' }
    return [email, { id: 'person', ...person }]
  }
  const hasLicense = Boolean(v?.license_tail)
  const license = !hasLicense ? { status: 'todo', label: 'License matched with New York State' }
    : v.name_match === false && v.level < 1 ? { status: 'look', label: 'License found. The name needs a look', detail: licenseLine(v) }
    : { status: 'done', label: 'License matched with New York State', detail: licenseLine(v) }
  const you = stage === 'verified' ? { status: 'done', label: 'Confirmed it is you' }
    : stage === 'in_review' ? { status: 'look', label: 'A person at Cuna is looking' }
    : { status: 'todo', label: 'Confirm it is you' }
  return [
    email,
    { id: 'license', ...license },
    { id: 'you', ...you },
  ]
}

// One wording of the promise, wherever it is made.
export const ANSWER_TIME = 'We usually answer within 1 business day, and we email you either way.'

export const STATUS_WORD = { done: 'Done', todo: 'To do', look: 'In progress' }

export const COPY = {
  page: { title: 'Get verified', loading: 'Loading your verification', failedTitle: 'That did not load', failedText: 'We could not load your verification. Check your connection, then try again.', retry: 'Try again' },
  signup: {
    title: 'List on Cuna. It is free.',
    promise: 'Cuna checks every agent with New York State before a listing goes live. A person at Cuna usually answers within 1 business day, and you can write your listing while you wait.',
    // The first is true with the work-email shortcut on; the second without it.
    emailHint: 'Use your brokerage email if you have one. It is the fastest way to be confirmed.',
    emailHintPlain: 'Use your brokerage email if you have one.',
    roleLabel: 'I am a',
    agent: 'Licensed agent or broker',
    owner: 'Owner or property manager',
    licenseLabel: 'License number',
    licenseHint: 'The number on your New York license. Also called your Unique ID.',
    licenseMissing: 'Enter your license number.',
    nameHint: 'As it appears on your license.',
    licenseShape: 'A New York license number is 8 to 12 letters and numbers. Check the number on your license.',
    ownerLine: 'Owners and property managers are checked by a person at Cuna for now, usually within 1 business day.',
    answerFirst: 'Tell us if this is you before you continue.',
    checkEmailNote: 'After you confirm, you can finish getting verified right away.',
    created: 'Account created. Next: get verified.',
  },
  card: {
    title: 'Is this you?',
    yes: 'Yes, this is me',
    no: 'No, that is not me',
    confirmed: 'Thanks. We will check this with New York State when you sign in.',
    nameDiffers: 'This is not the name you typed above. If this is you, change your name above to match your license. If your name changed, continue and a person at Cuna will look.',
    loading: 'Looking up this license with New York State.',
  },
  // Under the license field on the signed-out sign-up screen. The preview
  // proves nothing, so none of these stops a sign-up.
  preview: {
    not_found: 'We could not find an active New York license with this number. Check the number on your license. A license issued or renewed in the last few days may not be listed yet. You can finish signing up and we will check again when you sign in.',
    office: 'This number belongs to an office, not a person. Enter your own license number.',
    no_brokerage: 'The State does not list a brokerage for this license yet. You can finish signing up and we will check again when you sign in.',
    state_down: 'We cannot reach the State\'s records right now. Finish signing up. We will check again when you sign in.',
  },
  license: {
    checking: 'Checking your license with New York State.',
    button: 'Check my license',
    busy: 'Checking',
    other: 'Use a different license number',
    stateName: 'New York State has',
    accountName: 'Your account has',
    nameDiffers: 'The State lists this license under a different name. If you typed a short name, change it on your Profile to match your license, then check again. Otherwise a person at Cuna can look.',
    again: 'Check again',
  },
  proof: {
    why: 'License numbers are public, so we need one more step to tie this license to you.',
    emailTitle: 'Use my work email',
    emailText: 'We send a code to your brokerage address. About 1 minute.',
    personTitle: 'Have a person at Cuna check',
    personText: 'Usually within 1 business day. Nothing to upload unless we ask.',
    taken: 'Another Cuna account is using this license. If it is yours, tell us and a person at Cuna will sort it out. Nothing changes on either account until then.',
    takenButton: 'This is my license',
    asking: 'Asking',
  },
  workEmail: {
    label: 'Work email',
    send: 'Send my code',
    sending: 'Sending',
    codeLabel: '6 digit code',
    confirm: 'Confirm code',
    checking: 'Checking',
    again: 'Send a new code',
    back: 'Pick another way',
    otherAddress: 'Use a different address',
    tooMany: 'Too many tries. Ask for a new code, or pick another way.',
  },
  review: {
    text: 'A person at Cuna is looking at your account. ' + ANSWER_TIME,
    ownerButton: 'Ask Cuna to check my account',
  },
  refused: { tail: 'If this is wrong, write to hello@hellocuna.com and a person will look again.' },
  verified: {
    title: 'You are verified.',
    text: 'Renters will see \'Licensed agent\' on your page and your listings.',
    ownerText: 'You can publish your listings now.',
    button: 'Post a listing',
    toast: 'You are verified',
  },
  banner: { button: 'Get verified' },
  post: { title: 'Get verified to publish', text: 'Most agents finish in a few minutes. Some are checked by a person at Cuna, usually within 1 business day.', button: 'Get verified' },
  pill: { label: 'Licensed agent', title: 'Licensed agent' },
  down: 'That did not work. Please try again in a few minutes.',
}

export function enterWorkEmailLine(firmName) {
  return firmName ? `Enter your email at your brokerage. New York State lists it as ${firmName}.` : 'Enter your email at your brokerage.'
}

export function codeSentLine(maskedAddress, seconds = 600) {
  const minutes = Math.max(1, Math.round(seconds / 60))
  return `We sent a 6 digit code to ${maskedAddress}. It works for ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`
}

export function wrongCodeLine(triesLeft) {
  const n = Number(triesLeft)
  if (!Number.isFinite(n) || n <= 0) return COPY.workEmail.tooMany
  return `That code did not match. You have ${n} ${n === 1 ? 'try' : 'tries'} left.`
}

// What the work-email step says for an answer that sends the agent to a
// person instead. null: show the server's own message.
export function workEmailRefusal(code, firmName) {
  const firm = firmName || 'your brokerage'
  if (code === 'unknown_domain') return { text: `We do not have this address on file for ${firm} yet. A person at Cuna can check you instead.`, toPerson: true }
  if (code === 'surname') return { text: 'We could not match this address to your name. A person at Cuna can check you instead.', toPerson: true }
  if (code === 'free_mail' || code === 'individual_broker' || code === 'referral' || code === 'address_used' || code === 'license_taken' || code === 'off') return { text: '', toPerson: true }
  if (code === 'too_many') return { text: COPY.workEmail.tooMany, toPerson: false }
  return null
}

export function refusedLine(reasonKey) {
  const reason = REFUSE_REASONS[reasonKey]
  return reason
    ? `We could not verify your Cuna account because ${reason}. ${COPY.refused.tail}`
    : `We could not verify this account. ${COPY.refused.tail}`
}

// The one sentence on the dashboard, Post a listing and Profile. null when
// there is nothing to say (verified).
export function bannerFor(profile, v) {
  const stage = verifyStage(profile, v)
  if (stage === 'verified') return null
  const keep = isOldFlow(profile, stage)
  const by = longDate(v?.l2_due_by)
  const text = {
    need_license: keep
      ? (by ? `Cuna now checks every agent with New York State. You can keep publishing. Please finish by ${by}.` : 'Cuna now checks every agent with New York State. You can keep publishing while you finish.')
      : 'Check your license with New York State to start publishing.',
    name_differs: 'The State lists your license under a different name. One more step and a person at Cuna will look.',
    choose_proof: keep
      ? (by ? `Your license matched. Confirm it is you by ${by} to keep publishing.` : 'Your license matched. Confirm it is you to keep publishing.')
      : 'Your license matched. One more step: confirm it is you.',
    in_review: 'A person at Cuna is looking at your account. ' + ANSWER_TIME,
    refused: 'We could not verify this account. See why and what to do next.',
    owner: keep ? 'Cuna now checks every account. You can keep publishing while a person at Cuna checks yours.' : 'Ask Cuna to check your account so you can publish.',
  }[stage]
  const button = stage === 'in_review' ? 'See status' : stage === 'refused' ? 'See why' : COPY.banner.button
  return { stage, text, button }
}

// ---- writing a listing before the account can publish ----
//
// A poster who is not verified yet can fill in the whole listing as a draft.
// The draft is kept on their own device and is not saved to Cuna, so nothing
// can go live: the database refuses every listing from an account that is
// not verified, and these words never say otherwise.
export const DRAFT_COPY = {
  title: 'Write your listing now. Post it when you are verified.',
  kept: 'Everything you add here, photos too, is kept on this device as a draft. It stays here for 30 days, or until you sign out. Nobody else sees it, and nothing goes live until you are verified and press Post listing.',
  keptNoPhotos: 'What you type is kept on this device as a draft for 30 days, or until you sign out. This browser cannot keep photos, so add them when you post. Nobody else sees it, and nothing goes live until you are verified and press Post listing.',
  notKept: 'This browser is not keeping drafts, so what you type here is lost when you leave. Get verified first, then come back and post.',
  subtitle: 'A draft until you are verified',
  save: 'Save draft',
  saved: 'Draft saved on this device.',
  savedNoPhotos: 'Draft saved on this device. This browser could not keep the photos, so add them again when you post.',
  notSaved: 'This browser is not keeping drafts. Stay on this page, or get verified first.',
  barReady: 'You can post it as soon as you are verified.',
  review: 'When you are verified, come back here on this device, tick the fair housing box and press Post listing.',
  // The same notice on a later visit, when the draft came back: short.
  back: 'This is the draft you had last time, photos too. It stays on this device for 30 days, or until you sign out.',
  backNoPhotos: 'This is what you typed last time. This browser cannot keep photos, so add them when you post.',
  // Profile, in front of Sign out, when a draft is on this device.
  signOutTitle: 'Sign out and remove your draft?',
  signOutText: 'Signing out removes your draft listing and its photos from this device. Stay signed in to keep it.',
  signOutConfirm: 'Sign out',
  signOutCancel: 'Stay signed in',
  // /get-verified, while a person at Cuna is looking.
  whileYouWait: 'Write your listing while you wait',
  whileYouWaitSub: 'It is kept as a draft on this device. You can post it as soon as you are verified.',
  // The dashboard.
  dashTitle: (address) => (address ? `Draft: ${address}` : 'You have a draft listing'),
  dashWaiting: 'Kept on this device. You can post it as soon as you are verified.',
  dashReady: 'Kept on this device. Open it to add anything missing and post it.',
  dashOpen: 'Open draft',
  // A refused account: the form is shut, so no button to it and no "soon".
  dashRefused: 'Still on this device. It can be posted if your account is verified later.',
  emptyTitle: 'Write your first listing now',
  emptyText: 'You do not have to wait. Fill in the whole listing as a draft and post it as soon as you are verified.',
  emptyButton: 'Write a listing',
  closedTitle: 'This account cannot publish',
}

const THEN_POST = 'Then come back here on this device and press Post listing. Your draft stays here for 30 days, or until you sign out.'

// What happens next and how long it takes, as short numbered steps, for the
// stage a poster is on. verifyOn false: the account is checked by a person
// from the details given at sign-up, and no time is promised.
export function nextSteps(profile, v, { verifyOn = true, workEmailOn = false } = {}) {
  if (!verifyOn) {
    return [
      'A person at Cuna checks the details you gave us when you signed up.',
      'Your profile shows Verified when that is done.',
      THEN_POST,
    ]
  }
  const stage = verifyStage(profile, v)
  if (stage === 'verified' || stage === 'refused') return []
  const first = {
    need_license: 'Check your license with New York State. It takes about a minute.',
    name_differs: 'The State lists your license under a different name. Ask a person at Cuna to look, or change the name on your Profile and check again.',
    choose_proof: 'Your license matched. One step is left: confirm it is you.',
    owner: 'Ask Cuna to check your account. It is one button.',
    in_review: 'A person at Cuna is looking at your account now. There is nothing more for you to do.',
  }[stage]
  // With the work-email shortcut off, asking a person is the only way.
  const second = stage === 'need_license'
    ? (workEmailOn
      ? 'Confirm it is you. When a person at Cuna checks, we usually answer within 1 business day, and we email you either way.'
      : 'Ask a person at Cuna to confirm it is you. It is one button. ' + ANSWER_TIME)
    : ANSWER_TIME
  return [first, second, THEN_POST]
}

// The notice on top of Post a listing for an account that cannot publish.
// closed: the form stays shut (a refused account has nothing to wait for).
export function draftGate(profile, v, { verifyOn = true, workEmailOn = false } = {}) {
  if (!profile || profile.verified) return null
  const banner = verifyOn ? bannerFor(profile, v) : null
  if (banner?.stage === 'refused') return { closed: true, title: DRAFT_COPY.closedTitle, text: banner.text, button: banner.button, steps: [] }
  return {
    closed: false,
    title: DRAFT_COPY.title,
    steps: nextSteps(profile, v, { verifyOn, workEmailOn }),
    button: verifyOn ? (banner?.button || COPY.banner.button) : 'See my verification status',
    to: verifyOn ? '/get-verified' : '/profile',
  }
}

// The sheet behind the "Licensed agent" pill. row: one row of the badge
// function (State data and the proof), never what the agent typed.
export function pillSheet(row) {
  if (!row) return null
  const seen = longDate(row.last_seen_on)
  const who = [row.holder_name, licenseTypeLabel(row.license_type), row.brokerage_name, row.license_tail ? `license ending ${row.license_tail}` : '']
    .filter(Boolean).join(', ')
  return {
    title: COPY.pill.title,
    points: [
      'New York State\'s active list shows a real estate license in this name.' + (seen ? ` Cuna last saw it there on ${seen}.` : ''),
      proofLine(row.person_proof, row.brokerage_name),
      who,
    ].filter(Boolean),
    caution: 'This is not a guarantee. See a home in person before you pay anything, and never send money to someone you have not met.',
  }
}

// The line under an agent's name on a listing and on their page, from the
// badge row.
export function badgeLicenseLine(row) {
  if (!row) return ''
  return licenseTypeLabel(row.license_type) + (row.license_tail ? `, license ending ${row.license_tail}` : '')
}

// /admin: the reasons in the Refuse dialog, in the order they are offered.
export function refuseOptions(track) {
  const keys = track === 'owner' ? ['owner_unconfirmed', 'name_mismatch', 'other_person'] : ['not_on_list', 'name_mismatch', 'other_person', 'no_answer']
  return keys.filter(k => REFUSE_REASONS[k]).map(k => ({ value: k, label: REFUSE_REASONS[k].charAt(0).toUpperCase() + REFUSE_REASONS[k].slice(1) }))
}

export const ADMIN_COPY = {
  waitingNote: 'People who asked for a person at Cuna to check them. Look at the State record, then approve or refuse. Each decision is recorded and the person is emailed.',
  refusedNote: 'Accounts you refused. Approve puts one back. An account with no license on file goes back to the start, and the person checks a license again.',
  reopened: ' can start again. They are not verified until they check a license. No email went out.',
  emptyWaiting: { title: 'Nobody is waiting', text: 'You are all caught up. Agents who ask for a person to check them show here.' },
  emptyRefused: { title: 'No refused accounts', text: 'An account shows here after you refuse it.' },
  domainsTitle: 'Brokerage email domains',
  domainsNote: 'An agent whose license is at one of these brokerages can confirm with a code sent to an address at its domain. Add a domain only after you have checked the brokerage\'s own website.',
  domainsEmpty: 'No brokerage domains yet. Until you add one, every agent is checked by a person.',
  domainLabel: 'Email domain',
  nameLabel: 'Brokerage name, exactly as New York State writes it',
  freeDomain: 'Agents at this kind of address are checked by a person.',
  badDomain: 'Enter a domain like compass.com, with no @ and no spaces.',
  badName: 'Enter the brokerage name.',
  exists: 'This domain is already on file for this brokerage.',
  zeroLicenses: 'The State lists no active license under this exact name. Check the spelling before you add it.',
  countFailed: 'We could not reach the State\'s records to count licenses under this name.',
}

export function licenseCountLine(n) {
  return `The State lists ${Number(n).toLocaleString('en-US')} active ${Number(n) === 1 ? 'license' : 'licenses'} under this exact name.`
}

export const ADMIN_DECIDE_ERRORS = {
  not_admin: 'Your account does not have admin access.',
  no_check: 'This person has no license on file yet, so there is nothing to approve.',
  license_taken: 'Another account already holds this license. Refuse one of them first.',
  bad_reason: 'Pick a reason.',
  bad_request: 'That did not work. Reload the page and try again.',
}
