// Sign-up asks only for name, email and password; a phone is optional and
// lives in Profile. Pure checks only; no browser, no network.
// Run: npm run test:auth
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readOptionalPhone, PHONE_MAX_LENGTH } from '../src/lib/optionalPhone.js'

const src = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')

test('an empty phone is saved as no phone, never as an empty string', () => {
  for (const v of ['', '   ', null, undefined]) {
    assert.deepEqual(readOptionalPhone(v), { ok: true, value: null })
  }
})

test('a phone number is kept as typed, trimmed', () => {
  assert.deepEqual(readOptionalPhone(' (555) 000-0000 '), { ok: true, value: '(555) 000-0000' })
  assert.deepEqual(readOptionalPhone('+1 212.555.0100'), { ok: true, value: '+1 212.555.0100' })
  assert.deepEqual(readOptionalPhone('5550000'), { ok: true, value: '5550000' })
})

test('something that is not a phone number is refused', () => {
  for (const v of ['call me', '555', '555-000-0000 ext 4', '<b>5550000000</b>', '1'.repeat(16), '5 '.repeat(PHONE_MAX_LENGTH)]) {
    const r = readOptionalPhone(v)
    assert.equal(r.ok, false, v)
    assert.equal(typeof r.message, 'string')
    assert.equal('value' in r, false)
  }
})

test('no sign-up or complete-profile form asks for a phone', () => {
  for (const p of ['src/pages/Register.jsx', 'src/pages/RegisterPro.jsx', 'src/pages/CompleteProfile.jsx']) {
    const code = src(p).split('\n').filter(l => !l.trim().startsWith('//')).join('\n')
    assert.equal(/phone/i.test(code), false, p + ' still mentions a phone')
  }
})

test('signUp sends no phone in the account metadata', () => {
  const code = src('src/context/AuthContext.jsx')
  const data = code.slice(code.indexOf('data: {'), code.indexOf('if (error) throw error'))
  const live = data.split('\n').filter(l => !l.trim().startsWith('//')).join('\n')
  assert.equal(/phone/.test(live), false)
  assert.equal(/async function signUp\(\{[^}]*phone/.test(code), false)
})

test('a tour request still shares a phone only when the switch is on and a phone exists', async () => {
  // Since phone verification the rule lives in tourPhone() (src/lib/phoneShare.js)
  // and RequestTour.jsx takes its answer.
  const code = src('src/components/RequestTour.jsx')
  assert.ok(code.includes('tourPhone({ verifyOn: PHONE_ON, showPhone: rp.show_phone, profilePhone: profile?.phone, phoneRow })'))
  assert.ok(code.includes('if (tp.phone) shared.renterPhone = tp.phone'))
  const { tourPhone } = await import('../src/lib/phoneShare.js')
  assert.equal(tourPhone({ verifyOn: false, showPhone: false, profilePhone: '212-555-0100', phoneRow: null }).phone, null)
  assert.equal(tourPhone({ verifyOn: false, showPhone: true, profilePhone: null, phoneRow: null }).phone, null)
  assert.equal(tourPhone({ verifyOn: false, showPhone: true, profilePhone: '212-555-0100', phoneRow: null }).phone, '212-555-0100')
})
