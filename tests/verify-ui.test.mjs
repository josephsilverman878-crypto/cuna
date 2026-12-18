// Agent verification, the browser side: which step a poster is on, the
// words on each screen, and proof that with the flags off every page is
// today's page. Pure: no network, no database. npm run test:verify
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join, relative } from 'node:path'

import {
  ANSWER_TIME,
  ADMIN_COPY, ADMIN_DECIDE_ERRORS, COPY, DRAFT_COPY, STAGES, badgeLicenseLine, bannerFor, checklistFor, codeSentLine, draftGate, enterWorkEmailLine,
  isOldFlow, licenseCountLine, nextSteps, oldFlowLine, pillSheet, refuseOptions, refusedLine, verifyStage, workEmailRefusal, wrongCodeLine,
} from '../src/lib/verifyCopy.js'
import { REFUSE_REASONS } from '../src/lib/verifyRules.js'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const src = (f) => readFileSync(join(ROOT, f), 'utf8')
function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p, out)
    else if (/\.(js|jsx|css)$/.test(name)) out.push(p)
  }
  return out
}
const SRC_FILES = walk(join(ROOT, 'src')).map(p => relative(ROOT, p))

// The verification object as the database returns it.
const V = (over = {}) => ({
  track: 'agent', level: 1, state: 'open', state_reason: null, license_tail: '4567', holder_name: 'PUBLIC JANE Q',
  license_type: 'REAL ESTATE SALESPERSON', business_name: 'COMPASS', expires_on: '2027-05-01', name_match: true,
  person_proof: null, proved_on: null, review_requested_at: null, l2_due_by: null, taken: false, ...over,
})
const AGENT = { id: 'p1', role: 'poster', verified: false, license_type: null, license_number: '10401234567', name: 'Jane Public' }
const OWNER = { id: 'p2', role: 'poster', verified: false, license_type: 'owner', name: 'Olive Owner' }

// ---------------------------------------------------------------- stages

test('verifyStage: every step of the agent path', () => {
  assert.equal(verifyStage(AGENT, null), 'need_license')
  assert.equal(verifyStage(AGENT, V({ level: 0, license_tail: null, holder_name: null, name_match: null })), 'need_license')
  assert.equal(verifyStage(AGENT, V({ level: 0, name_match: false })), 'name_differs')
  assert.equal(verifyStage(AGENT, V()), 'choose_proof')
  assert.equal(verifyStage(AGENT, V({ state: 'in_review' })), 'in_review')
  assert.equal(verifyStage(AGENT, V({ level: 0, name_match: false, state: 'in_review' })), 'in_review')
  assert.equal(verifyStage(AGENT, V({ state: 'refused', state_reason: 'other_person' })), 'refused')
  assert.equal(verifyStage(AGENT, V({ level: 2, person_proof: 'work_email' })), 'verified')
})

test('verifyStage: refused and in review win over the level', () => {
  assert.equal(verifyStage(AGENT, V({ level: 2, state: 'refused' })), 'refused')
  assert.equal(verifyStage(AGENT, V({ level: 2, state: 'in_review' })), 'in_review')
})

test('verifyStage: the owner path', () => {
  assert.equal(verifyStage(OWNER, null), 'owner')
  assert.equal(verifyStage(OWNER, V({ track: 'owner', level: 0, state: 'in_review', license_tail: null })), 'in_review')
  assert.equal(verifyStage(OWNER, V({ track: 'owner', level: 0, state: 'open', license_tail: null })), 'owner')
  assert.equal(verifyStage(OWNER, V({ track: 'owner', level: 2, state: 'open', license_tail: null, person_proof: 'admin' })), 'verified')
  assert.equal(verifyStage(OWNER, V({ track: 'owner', level: 0, state: 'refused', license_tail: null })), 'refused')
})

test('verifyStage only ever answers a known stage, whatever it is handed', () => {
  for (const p of [null, undefined, {}, AGENT, OWNER]) {
    for (const v of [null, undefined, {}, V(), V({ level: 9 }), V({ state: 'weird' }), V({ track: 'weird', level: 0 })]) {
      assert.ok(STAGES.includes(verifyStage(p, v)))
    }
  }
})

test('an account approved under the old flow keeps publishing and is told by when', () => {
  const old = { ...AGENT, verified: true }
  assert.equal(isOldFlow(old, 'need_license'), true)
  assert.equal(isOldFlow(old, 'verified'), false)
  assert.equal(isOldFlow(AGENT, 'need_license'), false)
  assert.equal(oldFlowLine(old, null, 'need_license'), 'You can keep publishing. Please finish this.')
  assert.equal(oldFlowLine(old, V({ l2_due_by: '2027-01-16T15:00:00Z' }), 'choose_proof'), 'You can keep publishing. Please finish this by January 16, 2027.')
  assert.equal(oldFlowLine(AGENT, V(), 'choose_proof'), '')
  assert.equal(oldFlowLine(old, V({ level: 2 }), 'verified'), '')
})

// ---------------------------------------------------------------- the checklist

test('the checklist is three lines for an agent and shows what the State has', () => {
  const start = checklistFor('need_license', null)
  assert.deepEqual(start.map(i => [i.id, i.status]), [['email', 'done'], ['license', 'todo'], ['you', 'todo']])
  const l1 = checklistFor('choose_proof', V())
  assert.deepEqual(l1.map(i => i.status), ['done', 'done', 'todo'])
  assert.equal(l1[1].detail, 'PUBLIC JANE Q, Licensed Real Estate Salesperson, COMPASS')
  assert.equal(checklistFor('name_differs', V({ level: 0, name_match: false }))[1].status, 'look')
  assert.equal(checklistFor('in_review', V({ state: 'in_review' }))[2].label, 'A person at Cuna is looking')
  assert.deepEqual(checklistFor('verified', V({ level: 2 })).map(i => i.status), ['done', 'done', 'done'])
})

test('an owner sees two lines and no license line', () => {
  const o = checklistFor('owner', null)
  assert.deepEqual(o.map(i => [i.id, i.status]), [['email', 'done'], ['person', 'todo']])
  assert.equal(checklistFor('in_review', V({ track: 'owner', state: 'in_review' }))[1].status, 'look')
  assert.equal(checklistFor('verified', V({ track: 'owner', level: 2 }))[1].status, 'done')
})

// ---------------------------------------------------------------- the banner

test('the banner: one sentence and one button for every stage but verified', () => {
  assert.equal(bannerFor(AGENT, V({ level: 2 })), null)
  const cases = [
    [AGENT, null], [AGENT, V({ level: 0, name_match: false })], [AGENT, V()], [AGENT, V({ state: 'in_review' })],
    [AGENT, V({ state: 'refused' })], [OWNER, null], [{ ...AGENT, verified: true }, null], [{ ...AGENT, verified: true }, V({ l2_due_by: '2027-01-16T15:00:00Z' })],
    [{ ...OWNER, verified: true }, null],
  ]
  for (const [p, v] of cases) {
    const b = bannerFor(p, v)
    assert.ok(b && b.text && b.button, verifyStage(p, v))
    assert.ok(b.text.length <= 140, b.text)
  }
  assert.equal(bannerFor(AGENT, null).button, 'Get verified')
  assert.match(bannerFor({ ...AGENT, verified: true }, V({ l2_due_by: '2027-01-16T15:00:00Z' })).text, /keep publishing/)
  assert.match(bannerFor({ ...AGENT, verified: true }, V({ l2_due_by: '2027-01-16T15:00:00Z' })).text, /January 16, 2027/)
  assert.doesNotMatch(bannerFor(AGENT, V()).text, /keep publishing/)
})

// ---------------------------------------------------------------- work email

test('work email: the two answers that send an agent to a person say why', () => {
  const unknown = workEmailRefusal('unknown_domain', 'COMPASS')
  assert.equal(unknown.text, 'We do not have this address on file for COMPASS yet. A person at Cuna can check you instead.')
  assert.equal(unknown.toPerson, true)
  const surname = workEmailRefusal('surname', 'COMPASS')
  // It does not say the address is at the firm: nothing has shown that yet.
  assert.equal(surname.text, 'We could not match this address to your name. A person at Cuna can check you instead.')
  assert.equal(surname.toPerson, true)
  // These keep the server's own sentence and add the button to a person.
  for (const code of ['free_mail', 'individual_broker', 'referral', 'address_used', 'license_taken']) {
    assert.deepEqual(workEmailRefusal(code, 'COMPASS'), { text: '', toPerson: true }, code)
  }
  // Everything else is the server's sentence alone.
  for (const code of ['bad_email', 'wait', 'account_limit', 'address_limit', 'domain_limit', 'send_failed', 'expired', 'no_code']) {
    assert.equal(workEmailRefusal(code, 'COMPASS'), null, code)
  }
  assert.equal(workEmailRefusal('too_many').text, 'Too many tries. Ask for a new code, or pick another way.')
})

test('work email: the lines around the code', () => {
  assert.equal(enterWorkEmailLine('COMPASS'), 'Enter your email at your brokerage. New York State lists it as COMPASS.')
  assert.equal(enterWorkEmailLine(''), 'Enter your email at your brokerage.')
  assert.equal(codeSentLine('j***@compass.com', 600), 'We sent a 6 digit code to j***@compass.com. It works for 10 minutes.')
  assert.equal(wrongCodeLine(3), 'That code did not match. You have 3 tries left.')
  assert.equal(wrongCodeLine(1), 'That code did not match. You have 1 try left.')
  assert.equal(wrongCodeLine(0), COPY.workEmail.tooMany)
  assert.equal(wrongCodeLine(undefined), COPY.workEmail.tooMany)
})

// ---------------------------------------------------------------- refused, the pill, /admin

test('a refusal names its reason and where to write', () => {
  for (const key of Object.keys(REFUSE_REASONS)) {
    const line = refusedLine(key)
    assert.ok(line.startsWith('We could not verify your Cuna account because ' + REFUSE_REASONS[key] + '. '), key)
    assert.ok(line.endsWith('If this is wrong, write to hello@hellocuna.com and a person will look again.'))
  }
  assert.equal(refusedLine('made_up'), 'We could not verify this account. If this is wrong, write to hello@hellocuna.com and a person will look again.')
})

test('the pill sheet is built from the badge row only', () => {
  assert.equal(pillSheet(null), null)
  const row = {
    profile_id: 'p1', holder_name: 'PUBLIC JANE Q', license_type: 'REAL ESTATE SALESPERSON', license_tail: '4567',
    brokerage_name: 'COMPASS', person_proof: 'work_email', proved_on: '2026-12-18', last_seen_on: '2026-12-20',
  }
  const s = pillSheet(row)
  assert.equal(s.title, 'Licensed agent')
  assert.deepEqual(s.points, [
    'New York State\'s active list shows a real estate license in this name. Cuna last saw it there on December 20, 2026.',
    'Confirmed through an email address at COMPASS.',
    'PUBLIC JANE Q, Licensed Real Estate Salesperson, COMPASS, license ending 4567',
  ])
  assert.equal(s.caution, 'This is not a guarantee. See a home in person before you pay anything, and never send money to someone you have not met.')
  assert.equal(pillSheet({ ...row, person_proof: 'admin' }).points[1], 'A person at Cuna checked this agent.')
  // No date known: the sentence stops before it instead of printing an empty one.
  assert.equal(pillSheet({ ...row, last_seen_on: null }).points[0], 'New York State\'s active list shows a real estate license in this name.')
  assert.equal(badgeLicenseLine(row), 'Licensed Real Estate Salesperson, license ending 4567')
  assert.equal(badgeLicenseLine(null), '')
  // The full license number is never shown to the public.
  assert.doesNotMatch(JSON.stringify(s), /10401234567/)
})

test('/admin: the refuse reasons are the contract\'s keys, and every answer has words', () => {
  const agent = refuseOptions('agent').map(o => o.value)
  const owner = refuseOptions('owner').map(o => o.value)
  for (const k of [...agent, ...owner]) assert.ok(REFUSE_REASONS[k], k)
  assert.ok(agent.includes('not_on_list') && !agent.includes('owner_unconfirmed'))
  assert.ok(owner.includes('owner_unconfirmed') && !owner.includes('not_on_list'))
  for (const o of refuseOptions('agent')) assert.match(o.label, /^[A-Z]/)
  for (const code of ['not_admin', 'no_check', 'license_taken', 'bad_reason', 'bad_request']) assert.ok(ADMIN_DECIDE_ERRORS[code], code)
  assert.equal(ADMIN_COPY.domainsEmpty, 'No brokerage domains yet. Until you add one, every agent is checked by a person.')
  assert.equal(ADMIN_COPY.freeDomain, 'Agents at this kind of address are checked by a person.')
  assert.equal(licenseCountLine(1), 'The State lists 1 active license under this exact name.')
  assert.equal(licenseCountLine(1234), 'The State lists 1,234 active licenses under this exact name.')
})

// ---------------------------------------------------------------- the words

const COPY_FILES = [
  'src/lib/verifyCopy.js', 'src/pages/GetVerified.jsx', 'src/components/admin/AdminVerify.jsx',
  ...SRC_FILES.filter(f => f.startsWith('src/components/verify/')),
]

test('the screens exist and the contract\'s sentences are word for word', () => {
  assert.equal(SRC_FILES.filter(f => f.startsWith('src/components/verify/')).length, 5)
  assert.equal(COPY.signup.title, 'List on Cuna. It is free.')
  // While a person does every check, the sign-up page promises the same time as every later screen.
  assert.equal(COPY.signup.promise, 'Cuna checks every agent with New York State before a listing goes live. A person at Cuna usually answers within 1 business day, and you can write your listing while you wait.')
  assert.equal(COPY.signup.emailHintPlain, 'Use your brokerage email if you have one.')
  assert.match(src('src/components/verify/RegisterProVerify.jsx'), /hint=\{WORK_EMAIL_ON \? COPY\.signup\.emailHint : COPY\.signup\.emailHintPlain\}/, 'the "fastest way" half only with the shortcut on')
  assert.equal(COPY.signup.emailHint, 'Use your brokerage email if you have one. It is the fastest way to be confirmed.')
  assert.equal(COPY.signup.licenseHint, 'The number on your New York license. Also called your Unique ID.')
  assert.equal(COPY.signup.ownerLine, 'Owners and property managers are checked by a person at Cuna for now, usually within 1 business day.')
  assert.equal(COPY.signup.checkEmailNote, 'After you confirm, you can finish getting verified right away.')
  assert.equal(COPY.card.title, 'Is this you?')
  assert.equal(COPY.preview.office, 'This number belongs to an office, not a person. Enter your own license number.')
  assert.equal(COPY.proof.why, 'License numbers are public, so we need one more step to tie this license to you.')
  assert.equal(COPY.proof.emailTitle, 'Use my work email')
  assert.equal(COPY.proof.personTitle, 'Have a person at Cuna check')
  assert.equal(COPY.review.text, 'A person at Cuna is looking at your account. We usually answer within 1 business day, and we email you either way.')
  assert.equal(COPY.verified.title, 'You are verified.')
  assert.equal(COPY.verified.text, 'Renters will see \'Licensed agent\' on your page and your listings.')
  assert.equal(COPY.post.title, 'Get verified to publish')
  assert.equal(COPY.pill.label, 'Licensed agent')
})

test('no banned word, no em dash, and Cuna is never called a broker or an agent', () => {
  const BANNED = /\b(suspended|revoked|vetted|trusted|guaranteed|background.checked|phone)\b/i
  for (const f of COPY_FILES) {
    const code = src(f)
    assert.doesNotMatch(code, BANNED, f)
    assert.ok(!code.includes('—') && !code.includes('–'), f + ' has a dash')
    assert.doesNotMatch(code, /licence/i, f + ' spells license the other way')
    assert.doesNotMatch(code, /Cuna is (a|an|your) (broker|agent|brokerage)/i, f)
  }
})

test('the sign-up preview never says whether a license is already on Cuna', () => {
  const form = src('src/components/verify/RegisterProVerify.jsx') + src('src/components/verify/IsThisYouCard.jsx')
  assert.doesNotMatch(form, /taken|already (on|in|using)|another (Cuna )?account/i)
  for (const line of Object.values(COPY.preview)) assert.doesNotMatch(line, /another|already/i)
  // The sign-up sends the typed number, the owner choice and where to go next. Nothing else about a license.
  assert.match(form, /next: '\/get-verified'/)
  assert.match(form, /license_type: owner \? 'owner' : null/)
  assert.doesNotMatch(form, /brokerage_name|license_name/)
})

test('verifyCopy.js is pure: it runs under plain Node and reads no flag', () => {
  const code = src('src/lib/verifyCopy.js')
  assert.doesNotMatch(code, /import\.meta|supabase|fetch\(|from 'react'/)
  const imports = [...code.matchAll(/^import .* from '([^']+)'/gm)].map(m => m[1])
  assert.deepEqual(imports, ['./verifyRules.js'])
})

// ---------------------------------------------------------------- flags off = today

const DB_NAMES = /my_verification|poster_badge|admin_verify_queue|admin_firm_domain|poster_recompute|verification_settings|poster_verification|work_email_codes|dos_firm_domains/
const FLAG_NAMES = /POSTER_VERIFY_ENABLED|POSTER_WORK_EMAIL_ENABLED/

test('src/lib/verify.js is the only browser file that reads the flags, calls the route or names a database function', () => {
  for (const f of SRC_FILES) {
    if (f === 'src/lib/verify.js') continue
    const code = src(f)
    assert.doesNotMatch(code, FLAG_NAMES, f + ' reads a verify flag')
    assert.ok(!code.includes('/api/verify'), f + ' names the route')
    assert.doesNotMatch(code, DB_NAMES, f + ' names a script-60 object')
  }
  const lib = src('src/lib/verify.js')
  assert.match(lib, /export const VERIFY_ON = import\.meta\.env\.VITE_POSTER_VERIFY_ENABLED === 'true'/)
  assert.match(lib, /export const WORK_EMAIL_ON = VERIFY_ON && import\.meta\.env\.VITE_POSTER_WORK_EMAIL_ENABLED === 'true'/)
  // Nothing secret is read in the browser.
  assert.equal([...lib.matchAll(/import\.meta\.env\.(\w+)/g)].map(m => m[1]).sort().join(), 'VITE_POSTER_VERIFY_ENABLED,VITE_POSTER_WORK_EMAIL_ENABLED')
})

test('with the flag off no caller in verify.js reaches the route or the database', () => {
  const lib = src('src/lib/verify.js')
  // Every place that talks to the network or the database...
  const bodies = lib.split(/\nexport (?:async )?function |\nfunction /).slice(1)
  let guarded = 0
  for (const body of bodies) {
    const name = body.slice(0, body.indexOf('('))
    const reaches = /supabase\.(rpc|auth|from)\(|fetch\(|lookupLicense\(/.test(body)
    if (!reaches) continue
    // ...returns before it when VERIFY_ON is false.
    const guard = body.search(/if \(!VERIFY_ON\b/)
    const reach = body.search(/supabase\.(rpc|auth|from)\(|fetch\(|lookupLicense\(/)
    assert.ok(guard >= 0 && guard < reach, name + ' is not guarded by VERIFY_ON')
    guarded++
  }
  assert.ok(guarded >= 9, 'expected at least 9 guarded callers, found ' + guarded)
  // The hooks ask for nothing with the flag off.
  assert.match(lib, /const active = VERIFY_ON && profile\?\.role === 'poster'/)
  assert.match(lib, /const id = VERIFY_ON && posterId \? posterId : null/)
  // The log lines never carry what was typed.
  assert.doesNotMatch(lib, /console\.\w+\([^)]*(email|number|body|payload|token)/)
})

test('every changed page reads VERIFY_ON before its new branch, and keeps today\'s branch', () => {
  const reg = src('src/pages/RegisterPro.jsx')
  assert.match(reg, /return VERIFY_ON \? <RegisterProVerify \/> : <RegisterProClassic \/>/)
  // Today's form and today's sign-up call are still there.
  for (const keep of ['license_name: form.license_name.trim()', 'license_type: form.license_type', 'brokerage_name: form.brokerage_name.trim() || null',
    'We are reviewing your license details', 'title="List your homes on Cuna"', '<option value="owner">Owner (not licensed)</option>']) {
    assert.ok(reg.includes(keep), 'RegisterPro.jsx lost: ' + keep)
  }
  assert.ok(reg.includes('<CheckEmail email={confirmEmail} onWrongAddress={() => setConfirmEmail(\'\')} />'), 'the classic form must not pass a note')

  const check = src('src/components/CheckEmail.jsx')
  assert.match(check, /\{note && <p className="au-text">\{note\}<\/p>\}/)

  const main = src('src/main.jsx')
  assert.match(main, /\{VERIFY_ON && <Route path="\/get-verified" element=\{<ProtectedRoute role="poster"><GetVerified \/><\/ProtectedRoute>\} \/>\}/)
  assert.equal(main.split('/get-verified').length, 2, 'one route only')

  const admin = src('src/pages/Admin.jsx')
  assert.match(admin, /VERIFY_ON && tab === 'pending' \? <AdminVerify \/>/)
  assert.match(admin, /label: VERIFY_ON \? 'Review' : 'Pending'/)
  assert.match(admin, /const posterTab = \(tab === 'pending' && !VERIFY_ON\) \|\| tab === 'verified'/)
  assert.match(admin, /async function approve\(poster\) \{[^}]*if \(VERIFY_ON\) return/)
  assert.match(admin, /async function revoke\(poster\) \{\s*if \(VERIFY_ON\) return/)
  assert.ok(admin.includes(".update({ verified: true, verified_at: new Date().toISOString() })"), 'today\'s approval is gone')
  assert.ok(admin.includes(".update({ verified: false, verified_at: null })"), 'today\'s revoke is gone')
  assert.match(admin, /\{VERIFY_ON && \(\s*<RefuseDialog/)
  assert.match(admin, /open=\{!!revoking && !VERIFY_ON\}/)

  const dash = src('src/pages/PosterDashboard.jsx')
  assert.match(dash, /\{VERIFY_ON && <VerifyBanner as="li" banner=\{verifyBanner\} \/>\}/)
  assert.match(dash, /\{!VERIFY_ON && unverified && \(/)
  // The banner's hook runs on every render: it must sit above the page's early returns.
  assert.ok(dash.indexOf('useVerifyBanner(profile)') > 0 && dash.indexOf('useVerifyBanner(profile)') < dash.indexOf('if (loading) {'))
  assert.ok(dash.includes('We are checking your license'))

  // Post a listing: an account that cannot publish finds the form open as a
  // draft, with the flag on or off. The words differ; the rule does not.
  const post = src('src/pages/PostListing.jsx')
  assert.match(post, /const gate = draftGate\(profile, verification, \{ verifyOn: VERIFY_ON, workEmailOn: WORK_EMAIL_ON \}\)/)
  assert.match(post, /if \(gate && VERIFY_ON && !verifyLoaded\) \{/)
  assert.ok(post.includes('<ol className="pl-steps"'))

  const profile = src('src/pages/Profile.jsx')
  assert.match(profile, /\{VERIFY_ON && <VerifiedLicenseCard profile=\{profile\} \/>\}\s*\{!VERIFY_ON && \(/)
  assert.ok(profile.includes('Save license details') && profile.includes('Pending review'))
})

// ---------------------------------------------------------------- a draft before approval

test('before approval: the form is open as a draft, and the page says what happens next and how long', () => {
  assert.equal(draftGate(null, null), null)
  assert.equal(draftGate({ ...AGENT, verified: true }, null), null, 'a verified account has no gate')
  assert.equal(draftGate({ ...AGENT, verified: true }, V()), null, 'nor one that keeps publishing while it finishes')

  const start = draftGate(AGENT, null)
  assert.equal(start.closed, false)
  assert.equal(start.title, 'Write your listing now. Post it when you are verified.')
  assert.deepEqual([start.button, start.to], ['Get verified', '/get-verified'])
  assert.equal(start.steps.length, 3)
  assert.match(start.steps[0], /about a minute/)

  const waiting = draftGate(AGENT, V({ state: 'in_review' }))
  assert.equal(waiting.button, 'See status')
  assert.match(waiting.steps[0], /A person at Cuna is looking at your account now\./)
  assert.match(waiting.steps[1], /usually answer within 1 business day, and we email you either way/)
  assert.match(waiting.steps[2], /press Post listing/)

  // Every stage that waits says the same time, and ends with the same last step.
  for (const [p, v] of [[AGENT, null], [AGENT, V({ level: 0, name_match: false })], [AGENT, V()], [AGENT, V({ state: 'in_review' })], [OWNER, null]]) {
    const steps = nextSteps(p, v)
    assert.equal(steps.length, 3, verifyStage(p, v))
    assert.match(steps[1], /usually answer within 1 business day/, verifyStage(p, v))
    // The promise names its two limits: this device, and 30 days or a sign-out.
    assert.match(steps[2], /come back here on this device and press Post listing\. Your draft stays here for 30 days, or until you sign out\./)
  }
  assert.deepEqual(nextSteps(AGENT, V({ level: 2 })), [])
  // One wording of the promise on the banner, /get-verified and the Post page.
  assert.ok(bannerFor(AGENT, V({ state: 'in_review' })).text.endsWith(ANSWER_TIME))
  assert.ok(COPY.review.text.endsWith(ANSWER_TIME))
  // A new agent's second step says what to do. With the work-email shortcut
  // off, asking a person is the only way, and the step says so.
  assert.equal(nextSteps(AGENT, null)[1], 'Ask a person at Cuna to confirm it is you. It is one button. ' + ANSWER_TIME)
  assert.match(nextSteps(AGENT, null, { workEmailOn: true })[1], /^Confirm it is you\. When a person at Cuna checks/)

  // A refused account has nothing to wait for: the form stays shut.
  const refused = draftGate(AGENT, V({ state: 'refused' }))
  assert.deepEqual([refused.closed, refused.button, refused.steps.length], [true, 'See why', 0])

  // With the flag off a person checks the sign-up details, and no time is promised.
  const off = draftGate(AGENT, null, { verifyOn: false })
  assert.deepEqual([off.closed, off.to, off.steps.length], [false, '/profile', 3])
  assert.ok(!off.steps.join(' ').includes('business day'))
})

test('before approval: the words never say a draft is live, sent to Cuna, or posted by itself', () => {
  const words = Object.values(DRAFT_COPY).map(v => (typeof v === 'function' ? v('12 Main St') + ' ' + v('') : v))
  for (const w of [...words, ...nextSteps(AGENT, null), ...nextSteps(OWNER, null), ...nextSteps(AGENT, null, { verifyOn: false })]) {
    assert.ok(!/[!—–]/.test(w), w)
    assert.doesNotMatch(w, /\bAI\b|is live|goes live (by itself|automatically)|saved to Cuna|we (will )?post it/i, w)
  }
  for (const k of ['kept', 'keptNoPhotos']) assert.match(DRAFT_COPY[k], /nothing goes live until you are verified and press Post listing/)
  assert.match(DRAFT_COPY.kept, /kept on this device/)
  // A sign-out and 30 days both remove the draft, and the page says so before
  // anyone relies on it.
  for (const k of ['kept', 'keptNoPhotos', 'back']) assert.match(DRAFT_COPY[k], /30 days, or until you sign out/, k)
  assert.match(DRAFT_COPY.keptNoPhotos, /cannot keep photos/)
  assert.equal(DRAFT_COPY.dashTitle('12 Main St'), 'Draft: 12 Main St')
  assert.equal(DRAFT_COPY.dashTitle(''), 'You have a draft listing')

  // The page: no Post button and no write while the gate is up.
  const post = src('src/pages/PostListing.jsx')
  assert.match(post, /async function handleSubmit\(\) \{\n(\s*\/\/[^\n]*\n)*\s*if \(gate\) return\n/, 'Post does nothing for an account that cannot publish')
  const bar = post.slice(post.indexOf('children: gate ? ('), post.indexOf(') : savedId ? ('))
  assert.ok(bar.includes('{DRAFT_COPY.save}') && !bar.includes('handleSubmit') && !bar.includes('Post listing'), 'the draft bar has Save draft only')
  assert.match(post, /\{gate\s*\? <Notice icon=\{Clock\} title="A draft for now">/, 'the fair housing tick waits for posting')
  assert.match(post, /if \(gate\?\.closed\) \{/)
  // Still exactly one insert, and it is inside handleSubmit, after the gate.
  assert.equal((post.match(/\.insert\(/g) || []).length, 1)
  assert.ok(post.indexOf('if (gate) return') < post.indexOf('.insert('))

  // Get verified offers the form while a person is looking; the dashboard shows the draft.
  const page = src('src/pages/GetVerified.jsx')
  assert.match(page, /stage === 'in_review' && !profile\?\.verified && \(\s*<div className="ac-vchoice">\s*<Link className="btn-secondary btn-block" to="\/post-listing">\{DRAFT_COPY\.whileYouWait\}/)
  const dash = src('src/pages/PosterDashboard.jsx')
  assert.match(dash, /useState\(\(\) => draftSummary\(browserStorage\(\), user\?\.id\)\)/)
  assert.match(dash, /\{refused \? DRAFT_COPY\.dashRefused : unverified \? DRAFT_COPY\.dashWaiting : DRAFT_COPY\.dashReady\}/)
  // A refused account finds Post a listing shut, so the dashboard never
  // sends it there or says "soon": no draft wording in its empty state, no
  // Open draft button, and every empty-state button leads to the reason.
  assert.match(dash, /const refused = VERIFY_ON && verifyBanner\?\.stage === 'refused'/)
  assert.match(dash, /const empty = unverified && !refused\n/)
  assert.match(dash, /\{!refused && <Button variant="secondary" size="sm" onClick=\{\(\) => navigate\(DEST\.post\.path\)\}>\{DRAFT_COPY\.dashOpen\}<\/Button>\}/)
  assert.match(dash, /const emptyGo = \(\) => navigate\(refused \? '\/get-verified' : DEST\.post\.path\)/)
  assert.doesNotMatch(DRAFT_COPY.dashRefused, /soon|Open draft/)
  // The Listings tab with a draft talks about the draft, not a first listing.
  assert.match(dash, /const emptyListings = draft\n\s*\? \{ title: DRAFT_COPY\.dashTitle\(draft\.address\)/)
  // Sign out removes the draft, so Profile asks first when there is one.
  const prof = src('src/pages/Profile.jsx')
  assert.match(prof, /const leave = \(\) => \(draftSummary\(browserStorage\(\), user\?\.id\) \? setAskSignOut\(true\) : signOut\(\)\)/)
  assert.match(prof, /icon=\{LogOut\} onClick=\{leave\}>Sign out</)
  assert.match(DRAFT_COPY.signOutText, /removes your draft listing and its photos from this device/)
  // Coming back to a draft: one short notice, not the long one plus "Draft restored".
  assert.match(post, /\{gate && !restored && \(/)
  assert.match(post, /\{gate && restored && \(/)
  assert.match(post, /\{restored && !gate && \(/)
})

test('the people badge: "Licensed agent" behind the flag, "Verified by Cuna" without it', () => {
  for (const f of ['src/components/listing/detail/AgentCard.jsx', 'src/pages/AgentPage.jsx']) {
    const code = src(f)
    assert.ok(code.includes('<VerifiedPill kind="agent" label="Verified by Cuna"'), f + ' lost today\'s pill')
    assert.match(code, /VERIFY_ON\s*\?[\s\S]{0,80}<LicensedAgentPill posterId=/, f)
    // The badge is asked for only with the flag on.
    assert.match(code, /usePosterBadge\(VERIFY_ON && /, f)
    assert.ok(!code.includes('Licensed agent'), f + ' must not write the label itself')
  }
  const pill = src('src/components/verify/LicensedAgentPill.jsx')
  assert.match(pill, /if \(!info\) return null/)
  // The listing chip is a different thing and is not touched.
  assert.ok(!src('src/lib/listingChips.js').includes('Licensed agent'))
  assert.ok(!src('src/lib/verified.js').includes('Licensed agent'))
})

test('the banner and the admin queue render nothing and ask for nothing with the flag off', () => {
  const banner = src('src/components/verify/VerifyBanner.jsx')
  assert.match(banner, /if \(!VERIFY_ON \|\| profile\?\.role !== 'poster'\) return null/)
  assert.match(banner, /if \(!VERIFY_ON \|\| !b\) return null/)
  assert.match(banner, /to="\/get-verified"/)
  // AdminVerify is mounted in one place, behind the flag.
  const mounts = SRC_FILES.filter(f => /<AdminVerify\b/.test(src(f)))
  assert.deepEqual(mounts, ['src/pages/Admin.jsx'])
  // The work-email choice needs its own flag.
  const page = src('src/pages/GetVerified.jsx')
  assert.match(page, /const offerWorkEmail = WORK_EMAIL_ON && /)
  assert.match(page, /const personFirst = WORK_EMAIL_ON && /)
  assert.match(page, /\{offerWorkEmail && \(/)
  assert.match(page, /mode === 'work_email' && WORK_EMAIL_ON \?/)
})

test('new styles: tokens only, in the two page-group files, under the right prefixes', () => {
  const account = src('src/styles/pages/account.css')
  const admin = src('src/styles/pages/admin.css')
  const added = account.slice(account.indexOf('Agent verification (behind')) + admin.slice(admin.indexOf('The Review queue and the brokerage'))
  assert.ok(added.length > 500)
  assert.doesNotMatch(added, /#[0-9a-fA-F]{3,8}\b|rgba?\(/)
  for (const m of added.matchAll(/^\.([a-z]+)-/gm)) assert.ok(['au', 'ac', 'ad'].includes(m[1]), m[0])
  // Every class the new screens use from these groups is defined.
  const used = new Set()
  for (const f of COPY_FILES) for (const m of src(f).matchAll(/\b(a[ucd]-v?[a-z0-9-]+)\b/g)) used.add(m[1])
  for (const cls of used) {
    if (!/^(au|ac|ad)-/.test(cls)) continue
    assert.ok(account.includes('.' + cls) || admin.includes('.' + cls), cls + ' has no style')
  }
})

// ---------------------------------------------------------------- review findings

test('review: the checklist does not say the email is confirmed when the server said it is not', () => {
  assert.deepEqual(checklistFor('need_license', null)[0], { id: 'email', status: 'done', label: 'Email confirmed' })
  assert.deepEqual(checklistFor('need_license', null, { emailConfirmed: false })[0], { id: 'email', status: 'todo', label: 'Confirm your email address' })
  assert.equal(checklistFor('owner', null, { emailConfirmed: false })[0].status, 'todo')
})

test('review: a short name is told how to pass, and no screen promises minutes to everyone', () => {
  assert.match(COPY.card.nameDiffers, /change your name above to match your license/)
  assert.match(COPY.license.nameDiffers, /change it on your Profile to match your license, then check again/)
  assert.equal(COPY.license.again, 'Check again')
  assert.equal(COPY.signup.nameHint, 'As it appears on your license.')
  assert.match(COPY.post.text, /Some are checked by a person at Cuna/)
  const signup = src('src/components/verify/RegisterProVerify.jsx')
  assert.match(signup, /hint=\{owner \? undefined : COPY\.signup\.nameHint\}/)
})

test('review: the code screen survives "Pick another way", and the code field takes focus', () => {
  const proof = src('src/components/verify/WorkEmailProof.jsx')
  assert.doesNotMatch(proof, /data-autofocus/)
  assert.match(proof, /inputClassName="ac-vcode" autoFocus/)
  assert.match(proof, /const sent = held \? \(sentProp \|\| null\) : sentOwn/)
  const page = src('src/pages/GetVerified.jsx')
  assert.match(page, /sent=\{sentCode\} onSent=\{setSentCode\}/)
  // A person is offered first when the sign-up address already failed.
  assert.match(page, /\{personFirst && \(/)
  assert.match(page, /out\.code === 'refused' \|\| out\.code === 'already'/)
})
