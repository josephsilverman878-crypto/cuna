import { useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { PHONE_ON, checkPhoneCode, myPhone, removePhone, savePhone, sendPhoneCode } from '../lib/phone'
import { prettyPhone, resendLeft } from '../lib/phoneShare'
import { Badge, Button, Card, ConfirmDialog, Field } from './ui'
import '../styles/pages/account.css'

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
  const [asking, setAsking] = useState(false)       // the "remove it?" question is open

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
    setBusy(true); setNote(null)
    const out = await removePhone()
    setBusy(false)
    setAsking(false)
    if (!out.ok) { setNote({ tone: 'bad', text: out.message }); return }
    setRow(null); setSent(null); setCode(''); setEditing(false); setNumber('')
    toast.success('Phone number removed')
  }

  const others = ['sms', 'call', 'whatsapp'].filter(c => c !== (sent?.channel || 'sms'))

  return (
    <Card className="ac-card" id="phone">
      <div>
        <h2 className="ac-h">Phone number</h2>
        <p className="ac-sub">
          Optional. Your number stays private. Nobody on Cuna sees it unless you share it in a conversation or include it with a tour request, and only a verified number can be shared.
        </p>
      </div>

      {showForm ? (
        <form onSubmit={save} className="ac-fields">
          {!row && profilePhone && (
            <p className="ac-sub">
              The number on your profile ({profilePhone}) has not been verified. Enter it here to verify it.
            </p>
          )}
          <Field label="Country" as="select" id="phone-country" value={country} onChange={e => setCountry(e.target.value)} disabled={!countries}>
            {(countries || [{ iso: 'US', name: 'United States', code: '1' }]).map(c => (
              <option key={c.iso} value={c.iso}>{c.name} (+{c.code})</option>
            ))}
          </Field>
          <Field label="Phone number" id="phone-number">
            {(control) => (
              <div className="ac-dial">
                <span aria-hidden="true" className="ac-dial-code">+{dial}</span>
                <input
                  className="field-input" type="tel" inputMode="tel" autoComplete="tel-national" maxLength={32} required
                  value={number} onChange={e => setNumber(e.target.value)} placeholder="Your number" {...control}
                />
              </div>
            )}
          </Field>
          <div className="ac-foot">
            <Button type="submit" variant="secondary" loading={busy} disabled={!number.trim()}>{busy ? 'Saving' : 'Save number'}</Button>
            {row && <Button variant="text" onClick={() => { setEditing(false); setNote(null) }}>Cancel</Button>}
          </div>
        </form>
      ) : (
        <>
          <div className="ac-between">
            <span>{prettyPhone(row.e164)}</span>
            {verified
              ? <Badge tone="success">{'Verified ' + new Date(row.verified_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</Badge>
              : <Badge tone="warning">Not verified</Badge>}
          </div>

          {!verified && !sent && (
            <div className="ac-fields">
              <p className="ac-sub">We text a 6-digit code to this number.</p>
              <div className="ac-foot">
                <Button variant="secondary" loading={busy} onClick={() => send('sms')}>{busy ? 'Sending' : 'Verify'}</Button>
              </div>
              <div className="ac-links-row">
                <span className="ac-sub">No text?</span>
                <Button variant="text" size="sm" disabled={busy} onClick={() => send('call')}>Get a call</Button>
                <Button variant="text" size="sm" disabled={busy} onClick={() => send('whatsapp')}>Use WhatsApp</Button>
              </div>
            </div>
          )}

          {!verified && sent && (
            <form onSubmit={check} className="ac-fields">
              <p role="status" className="ac-sub">
                {SENT_LINE[sent.channel]} {prettyPhone(row.e164)}. It works for 10 minutes.
              </p>
              <div className="ac-code">
                <Field
                  label="6-digit code" id="phone-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]*" maxLength={10}
                  value={code} onChange={e => setCode(e.target.value.replace(/[^\d ]/g, ''))} placeholder="123456"
                />
                <Button type="submit" variant="secondary" loading={busy} disabled={code.replace(/\s/g, '').length < 4}>{busy ? 'Checking' : 'Confirm code'}</Button>
              </div>
              {left > 0
                ? <p className="ac-sub">You can ask for another code in {left} seconds.</p>
                : (
                  <div className="ac-links-row">
                    <Button variant="text" size="sm" disabled={busy} onClick={() => send(sent.channel)}>Send again</Button>
                    {others.map(c => (
                      <Button key={c} variant="text" size="sm" disabled={busy} onClick={() => send(c)}>{CHANNEL_LABEL[c]}</Button>
                    ))}
                  </div>
                )}
            </form>
          )}

          <div className="ac-links-row">
            <Button variant="text" size="sm" onClick={startEdit}>Change number</Button>
            <Button variant="text" size="sm" className="is-quiet" disabled={busy} onClick={() => setAsking(true)}>Remove</Button>
          </div>
          {verified && <p className="ac-sub">Changing the number means verifying the new one.</p>}
        </>
      )}

      {note && (
        <p role="alert" className={note.tone === 'bad' ? 'field-error' : 'ac-sub'}>{note.text}</p>
      )}

      <ConfirmDialog
        open={asking} title="Remove your phone number?"
        message="It is removed from Cuna and can no longer be shared. You can add a number again at any time."
        confirmLabel="Remove number" loading={busy}
        onConfirm={remove} onCancel={() => setAsking(false)}
      />
    </Card>
  )
}
