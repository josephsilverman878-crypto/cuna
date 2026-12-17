import { useEffect, useState } from 'react'
import { Button, Field } from '../ui'
import { sendWorkEmailCode, checkWorkEmailCode } from '../../lib/verify'
import { COPY, codeSentLine, enterWorkEmailLine, workEmailRefusal, wrongCodeLine } from '../../lib/verifyCopy'

// "Use my work email": type the address at the brokerage, then the 6 digit
// code sent to it. The server decides everything (the firm's domain, the
// name in the mailbox, the limits); this only shows its answers. When the
// answer is "a person has to check you", the button to ask for that is
// right under the sentence.
export default function WorkEmailProof({ firmName, onVerified, onPerson, onBack, personBusy = false, sent: sentProp, onSent }) {
  const [email, setEmail] = useState(() => sentProp?.email || '')
  // { email, to, seconds, wait, at }. The page may hold it (sent / onSent), so that
  // leaving this step and coming back still shows the code field.
  const [sentOwn, setSentOwn] = useState(null)
  const held = typeof onSent === 'function'
  const sent = held ? (sentProp || null) : sentOwn
  const setSent = held ? onSent : setSentOwn
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState(null)       // { text, toPerson }
  const [now, setNow] = useState(() => Date.now())

  const left = sent ? Math.max(0, Math.ceil((sent.at + sent.wait * 1000 - now) / 1000)) : 0
  useEffect(() => {
    if (left <= 0) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [left > 0])

  async function send(e) {
    e?.preventDefault()
    if (busy || !email.trim()) return
    setBusy(true); setNote(null)
    const out = await sendWorkEmailCode(email.trim())
    setBusy(false)
    if (!out.ok) {
      const special = workEmailRefusal(out.code, firmName)
      setNote({ text: special?.text || out.message, toPerson: Boolean(special?.toPerson) })
      return
    }
    setSent({ email: email.trim(), to: out.sent_to || '', seconds: out.expires_in_seconds || 600, wait: out.wait_seconds || 60, at: Date.now() })
    setNow(Date.now())
    setCode('')
  }

  async function check(e) {
    e.preventDefault()
    const digits = code.replace(/\D/g, '')
    if (busy || digits.length !== 6) return
    setBusy(true); setNote(null)
    const out = await checkWorkEmailCode(digits)
    setBusy(false)
    if (out.ok) { onVerified?.(out.verification || null); return }
    if (out.code === 'wrong') { setNote({ text: wrongCodeLine(out.tries_left), toPerson: false }); setCode(''); return }
    const special = workEmailRefusal(out.code, firmName)
    setNote({ text: special?.text || out.message, toPerson: Boolean(special?.toPerson) })
    // A dead code: back to asking for a new one.
    if (['expired', 'too_many', 'no_code', 'not_l1', 'unknown_domain', 'address_used', 'license_taken', 'off'].includes(out.code)) { setSent(null); setCode('') }
  }

  const problem = note && (
    <div className="ac-vproblem" role="alert">
      <p>{note.text}</p>
      {note.toPerson && (
        <Button variant="secondary" block loading={personBusy} onClick={onPerson}>{personBusy ? COPY.proof.asking : COPY.proof.personTitle}</Button>
      )}
    </div>
  )

  if (!sent) {
    return (
      <form onSubmit={send} className="ac-fields" noValidate>
        <p className="ac-vtext">{enterWorkEmailLine(firmName)}</p>
        <Field
          label={COPY.workEmail.label} type="email" name="work_email" autoComplete="email" inputMode="email" placeholder="you@yourbrokerage.com"
          autoCapitalize="none" spellCheck={false} maxLength={254}
          value={email} onChange={e => { setEmail(e.target.value); if (note) setNote(null) }}
        />
        {problem}
        <Button type="submit" block loading={busy} disabled={!email.trim()}>{busy ? COPY.workEmail.sending : COPY.workEmail.send}</Button>
        <Button variant="text" block onClick={onBack}>{COPY.workEmail.back}</Button>
      </form>
    )
  }

  return (
    <form onSubmit={check} className="ac-fields" noValidate>
      <p className="ac-vtext" role="status">{codeSentLine(sent.to, sent.seconds)}</p>
      <Field
        label={COPY.workEmail.codeLabel} name="work_email_code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]*" maxLength={10}
        placeholder="123456" inputClassName="ac-vcode" autoFocus
        value={code} onChange={e => setCode(e.target.value.replace(/[^\d ]/g, ''))}
      />
      {problem}
      <Button type="submit" block loading={busy} disabled={code.replace(/\D/g, '').length !== 6}>{busy ? COPY.workEmail.checking : COPY.workEmail.confirm}</Button>
      {left > 0
        ? <p className="ac-sub">You can ask for another code in {left} seconds.</p>
        : <Button variant="text" block disabled={busy} onClick={() => send()}>{COPY.workEmail.again}</Button>}
      <Button variant="text" block disabled={busy} onClick={() => { setSent(null); setNote(null); setCode('') }}>{COPY.workEmail.otherAddress}</Button>
      <Button variant="text" block onClick={onBack}>{COPY.workEmail.back}</Button>
    </form>
  )
}
