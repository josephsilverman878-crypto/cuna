import { useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { PHONE_ON, checkPhoneCode, myPhone, removePhone, savePhone, sendPhoneCode } from '../lib/phone'
import { prettyPhone, resendLeft } from '../lib/phoneShare'

// Profile → Phone number. Optional. The number is private: only its owner
// sees it here, and whether it is verified is shown to its owner only.
// Nobody else is ever shown a "verified phone" mark. Verifying sends a
// 6-digit code by text (or a call, or WhatsApp) through /api/phone.

const CHANNEL_LABEL = { sms: 'Text me a code', call: 'Call me with a code', whatsapp: 'Send it on WhatsApp' }
const SENT_LINE = {
  sms: 'We sent a 6-digit code by text to',
  call: 'We are calling you with a 6-digit code at',
  whatsapp: 'We sent a 6-digit code on WhatsApp to',
}

function useCountries() {
  const [list, setList] = useState(null)
  useEffect(() => {
    let cancelled = false
    import('libphonenumber-js/min').then(lib => {
      if (cancelled) return
      let names = null
      try { names = new Intl.DisplayNames(['en'], { type: 'region' }) } catch { names = null }
      const rows = lib.getCountries().map(iso => {
        let name = iso
        try { name = names?.of(iso) || iso } catch { name = iso }
        return { iso, name, code: lib.getCountryCallingCode(iso) }
      }).sort((a, b) => a.name.localeCompare(b.name))
      const us = rows.find(r => r.iso === 'US')
      setList(us ? [us, ...rows.filter(r => r.iso !== 'US')] : rows)
    }).catch(err => { console.error('Country list failed:', err); if (!cancelled) setList([{ iso: 'US', name: 'United States', code: '1' }]) })
    return () => { cancelled = true }
  }, [])
  return list
}

export default function PhoneCard({ userId, profilePhone }) {
  const countries = useCountries()
  const [row, setRow] = useState(undefined)         // undefined loading, null none
  const [editing, setEditing] = useState(false)
  const [country, setCountry] = useState('US')
  const [number, setNumber] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState(null)             // { tone: 'bad' | 'good', text }
  const [sent, setSent] = useState(null)             // { channel, at, wait }
  const [code, setCode] = useState('')
  const [, tick] = useState(0)

  useEffect(() => {
    if (!PHONE_ON || !userId) return
    myPhone(userId).then(({ phone, error }) => {
      if (error) console.error('Phone number failed:', error)
      setRow(phone)
      if (phone?.country) setCountry(phone.country)
    })
  }, [userId])

  // The "send again" countdown.
  const left = sent ? resendLeft(sent.at, sent.wait) : 0
  useEffect(() => {
    if (!left) return
    const t = setInterval(() => tick(n => n + 1), 1000)
    return () => clearInterval(t)
  }, [left > 0]) // eslint-disable-line react-hooks/exhaustive-deps

  const dial = useMemo(() => countries?.find(c => c.iso === country)?.code || '', [countries, country])

  if (!PHONE_ON || !userId || row === undefined) return null

  const showForm = editing || !row
  const verified = !!row?.verified_at

  function startEdit() {
    setEditing(true); setNote(null); setSent(null); setCode('')
    setNumber('')
    if (row?.country) setCountry(row.country)
  }

  async function save(e) {
    e.preventDefault()
    if (busy) return
    setBusy(true); setNote(null)
    const out = await savePhone(number, country)
    setBusy(false)
    if (!out.ok) { setNote({ tone: 'bad', text: out.message }); return }
    setRow({ e164: out.e164, country: out.country, verified_at: out.verified ? (row?.verified_at || new Date().toISOString()) : null })
    setEditing(false); setSent(null); setCode(''); setNumber('')
    if (out.state === 'changed') toast('Number changed. Verify the new one to share it.')
  }

  async function send(channel) {
    if (busy) return
    setBusy(true); setNote(null)
    const out = await sendPhoneCode(channel)
    setBusy(false)
    if (!out.ok) {
      if (out.code === 'already_verified') { const { phone } = await myPhone(userId); setRow(phone); return }
      setNote({ tone: 'bad', text: out.message })
      return
    }
    setSent({ channel, at: Date.now(), wait: out.waitSeconds || 30 })
    setCode('')
  }

  async function check(e) {
    e.preventDefault()
    if (busy || !code.trim()) return
    setBusy(true); setNote(null)
    const out = await checkPhoneCode(code)
    setBusy(false)
    if (!out.ok) {
      setNote({ tone: 'bad', text: out.message })
      // A dead code: back to asking for a new one.
      if (['expired', 'too_many', 'no_code', 'changed'].includes(out.code)) { setSent(null); setCode('') }
      return
    }
    const { phone } = await myPhone(userId)
    setRow(phone || { ...row, verified_at: new Date().toISOString() })
    setSent(null); setCode('')
    toast.success('Phone number verified')
  }

  async function remove() {
    if (busy) return
    if (!window.confirm('Remove your phone number from Cuna?')) return
    setBusy(true); setNote(null)
    const out = await removePhone()
    setBusy(false)
    if (!out.ok) { setNote({ tone: 'bad', text: out.message }); return }
    setRow(null); setSent(null); setCode(''); setEditing(false); setNumber('')
    toast.success('Phone number removed')
  }

  const label = { fontSize: '12px', color: 'var(--warm-gray)', display: 'block', marginBottom: '4px' }
  const linkBtn = { background: 'none', border: 'none', padding: 0, color: 'var(--terracotta)', fontSize: '13px', fontWeight: 500, cursor: 'pointer', textDecoration: 'underline' }
  const others = ['sms', 'call', 'whatsapp'].filter(c => c !== (sent?.channel || 'sms'))

  return (
    <div className="card" id="phone">
      <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '20px', marginBottom: '4px' }}>Phone number</h2>
      <p style={{ fontSize: '12px', color: 'var(--warm-gray)', marginBottom: '12px', lineHeight: 1.5 }}>
        Optional. Your number stays private. Nobody on Cuna sees it unless you share it in a conversation or include it with a tour request, and only a verified number can be shared.
      </p>

      {showForm ? (
        <form onSubmit={save}>
          {!row && profilePhone && (
            <p style={{ fontSize: '12px', color: 'var(--warm-gray)', marginBottom: '10px', lineHeight: 1.5 }}>
              The number you gave when you signed up ({profilePhone}) has not been verified. Enter it here to verify it.
            </p>
          )}
          <label htmlFor="phone-country" style={label}>Country</label>
          <select id="phone-country" value={country} onChange={e => setCountry(e.target.value)} disabled={!countries} style={{ marginBottom: '10px' }}>
            {(countries || [{ iso: 'US', name: 'United States', code: '1' }]).map(c => (
              <option key={c.iso} value={c.iso}>{c.name} (+{c.code})</option>
            ))}
          </select>
          <label htmlFor="phone-number" style={label}>Phone number</label>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '12px' }}>
            <span aria-hidden="true" style={{ fontSize: '14px', color: 'var(--charcoal-soft)', minWidth: '40px' }}>+{dial}</span>
            <input
              id="phone-number" type="tel" inputMode="tel" autoComplete="tel-national" maxLength={32} required
              value={number} onChange={e => setNumber(e.target.value)} placeholder="Your number"
            />
          </div>
          <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
            <button type="submit" className="btn btn-primary" disabled={busy || !number.trim()}>{busy ? 'Saving…' : 'Save number'}</button>
            {row && <button type="button" style={linkBtn} onClick={() => { setEditing(false); setNote(null) }}>Cancel</button>}
          </div>
        </form>
      ) : (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '12px', padding: '8px 0', borderBottom: '1px solid var(--sand-dark)' }}>
            <span style={{ fontSize: '15px', color: 'var(--charcoal)' }}>{prettyPhone(row.e164)}</span>
            <span style={{ fontSize: '12px', color: 'var(--warm-gray)' }}>
              {verified
                ? 'Verified ' + new Date(row.verified_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
                : 'Not verified'}
            </span>
          </div>

          {!verified && !sent && (
            <div style={{ marginTop: '12px' }}>
              <button type="button" className="btn btn-primary" disabled={busy} onClick={() => send('sms')}>{busy ? 'Sending…' : 'Verify'}</button>
              <p style={{ fontSize: '12px', color: 'var(--warm-gray)', margin: '10px 0 0', lineHeight: 1.6 }}>
                We text a 6-digit code to this number. No text?{' '}
                <button type="button" style={linkBtn} disabled={busy} onClick={() => send('call')}>Get a call</button>{' or '}
                <button type="button" style={linkBtn} disabled={busy} onClick={() => send('whatsapp')}>use WhatsApp</button>.
              </p>
            </div>
          )}

          {!verified && sent && (
            <form onSubmit={check} style={{ marginTop: '12px' }}>
              <p role="status" style={{ fontSize: '13px', color: 'var(--charcoal-soft)', margin: '0 0 10px', lineHeight: 1.5 }}>
                {SENT_LINE[sent.channel]} {prettyPhone(row.e164)}. It works for 10 minutes.
              </p>
              <label htmlFor="phone-code" style={label}>6-digit code</label>
              <div style={{ display: 'flex', gap: '8px', marginBottom: '10px' }}>
                <input
                  id="phone-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]*" maxLength={10}
                  value={code} onChange={e => setCode(e.target.value.replace(/[^\d ]/g, ''))} placeholder="123456"
                  style={{ letterSpacing: '0.2em', maxWidth: '180px' }}
                />
                <button type="submit" className="btn btn-primary" disabled={busy || code.replace(/\s/g, '').length < 4}>{busy ? 'Checking…' : 'Confirm code'}</button>
              </div>
              <p style={{ fontSize: '12px', color: 'var(--warm-gray)', margin: 0, lineHeight: 1.6 }}>
                {left > 0
                  ? <>You can ask for another code in {left} seconds.</>
                  : <>
                      <button type="button" style={linkBtn} disabled={busy} onClick={() => send(sent.channel)}>Send again</button>
                      {others.map(c => (
                        <span key={c}>{' · '}<button type="button" style={linkBtn} disabled={busy} onClick={() => send(c)}>{CHANNEL_LABEL[c]}</button></span>
                      ))}
                    </>}
              </p>
            </form>
          )}

          <div style={{ display: 'flex', gap: '16px', marginTop: '14px' }}>
            <button type="button" style={linkBtn} onClick={startEdit}>Change number</button>
            <button type="button" style={{ ...linkBtn, color: 'var(--warm-gray)' }} disabled={busy} onClick={remove}>Remove</button>
          </div>
          {verified && (
            <p style={{ fontSize: '12px', color: 'var(--warm-gray)', margin: '10px 0 0', lineHeight: 1.5 }}>
              Changing the number means verifying the new one.
            </p>
          )}
        </>
      )}

      {note && (
        <p role="alert" style={{ fontSize: '13px', margin: '12px 0 0', lineHeight: 1.5, color: note.tone === 'bad' ? '#A33A2A' : 'var(--charcoal-soft)' }}>{note.text}</p>
      )}
    </div>
  )
}
