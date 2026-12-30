import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, Circle, Clock, RefreshCw } from 'lucide-react'
import toast from 'react-hot-toast'
import { useAuth } from '../context/AuthContext'
import { PageHeader } from '../components/shell'
import { Bone, Button, Card, EmptyState, Field } from '../components/ui'
import WorkEmailProof from '../components/verify/WorkEmailProof'
import { WORK_EMAIL_ON, claimLicense, requestReview, useMyVerification } from '../lib/verify'
import { licenseKey } from '../lib/verifyRules'
import { COPY, DRAFT_COPY, STATUS_WORD, checklistFor, oldFlowLine, refusedLine, verifyStage, workEmailRefusal } from '../lib/verifyCopy'
import '../styles/pages/account.css'

const ICON = { done: CheckCircle2, todo: Circle, look: Clock }

function Checklist({ items }) {
  return (
    <ul className="ac-vlist">
      {items.map(i => {
        const Icon = ICON[i.status] || Circle
        return (
          <li key={i.id} className={'ac-vitem is-' + i.status}>
            <Icon size={20} aria-hidden="true" />
            <div className="ac-vitem-text">
              <div className="ac-vitem-label">{i.label}<span className="sr-only">: {STATUS_WORD[i.status]}</span></div>
              {i.detail && <div className="ac-vitem-detail">{i.detail}</div>}
            </div>
          </li>
        )
      })}
    </ul>
  )
}

// /get-verified: the one place a poster gets verified. A short checklist on
// top, and under it the single next thing to do. Which step shows is decided
// by verifyStage() from what the database returned; every decision (the
// State lookup, the code, the limits) is made by the server.
export default function GetVerified() {
  const { profile, fetchProfile } = useAuth()
  const { v, loaded, failed, reload, setV } = useMyVerification(profile)
  const [mode, setMode] = useState(null)             // null | 'work_email' | 'change_license'
  const [number, setNumber] = useState('')
  const [claiming, setClaiming] = useState(false)
  const [licenseError, setLicenseError] = useState('')
  const [asking, setAsking] = useState(false)
  const [note, setNote] = useState('')
  const autoTried = useRef(false)
  // Why the sign-up address did not confirm this person, when the server
  // said so: then "Have a person at Cuna check" comes first.
  const [autoWhy, setAutoWhy] = useState(null)       // null | { code, text }
  // The code that was sent stays here, so "Pick another way" and back again
  // still shows the field for the code that is already in the inbox.
  const [sentCode, setSentCode] = useState(null)
  const [emailUnconfirmed, setEmailUnconfirmed] = useState(false)

  const stage = verifyStage(profile, v)

  function becameVerified(next) {
    if (next) setV(next); else reload()
    // So the rest of the app (Post a listing) sees the account can publish.
    if (profile?.id) fetchProfile(profile.id)
    toast.success(COPY.verified.toast)
  }

  async function claim(raw) {
    if (claiming) return
    setLicenseError(''); setNote('')
    const key = licenseKey(raw)
    if (!key) { setLicenseError(String(raw || '').trim() ? COPY.signup.licenseShape : COPY.signup.licenseMissing); return }
    setClaiming(true)
    const out = await claimLicense(key)
    setClaiming(false)
    if (!out.ok) {
      setLicenseError(out.message)
      setEmailUnconfirmed(out.code === 'email_unconfirmed')
      // The account is refused, or a person is already looking: show that.
      if (out.code === 'refused' || out.code === 'already') { setMode(null); reload() }
      return
    }
    setEmailUnconfirmed(false)
    setMode(null); setNumber(''); setSentCode(null)
    setAutoWhy(out.auto_code ? { code: out.auto_code, text: workEmailRefusal(out.auto_code, out.verification?.business_name)?.text || out.auto_message || '' } : null)
    if (out.verification?.level >= 2 && out.verification?.state === 'open') becameVerified(out.verification)
    else if (out.verification) setV(out.verification)
    else reload()
  }

  // The number typed at sign-up is checked once, by itself, on the first
  // visit. It was only typed data until now.
  useEffect(() => {
    if (!loaded || failed || v || autoTried.current) return
    if (!profile?.license_number || profile.license_type === 'owner') return
    autoTried.current = true
    setNumber(profile.license_number)
    claim(profile.license_number)
  }, [loaded, failed, v, profile?.license_number]) // eslint-disable-line react-hooks/exhaustive-deps

  async function askPerson() {
    if (asking) return
    setAsking(true); setNote('')
    const out = await requestReview()
    setAsking(false)
    if (out.ok || out.code === 'already' || out.code === 'verified' || out.code === 'refused') { setMode(null); reload(); return }
    setNote(out.message)
  }

  if (!loaded) {
    return (
      <div className="ac-page">
        <PageHeader title={COPY.page.title} fallback="/dashboard" />
        <div className="ac-body ac-verify" role="status" aria-label={COPY.page.loading}>
          <Card className="ac-card"><Bone width="60%" height={22} /><Bone width="80%" /><Bone width="70%" /><Bone width="40%" height={44} /></Card>
        </div>
      </div>
    )
  }

  if (failed) {
    return (
      <div className="ac-page">
        <PageHeader title={COPY.page.title} fallback="/dashboard" />
        <div className="ac-body ac-verify">
          <EmptyState icon={AlertTriangle} tone="alert" title={COPY.page.failedTitle} text={COPY.page.failedText}>
            <Button variant="secondary" icon={RefreshCw} onClick={reload}>{COPY.page.retry}</Button>
          </EmptyState>
        </div>
      </div>
    )
  }

  const keepLine = oldFlowLine(profile, v, stage)
  const changing = mode === 'change_license'
  const showLicenseForm = stage === 'need_license' || changing
  // The sign-up address already failed for a reason another address at the
  // same brokerage cannot fix (or, for a broker in their own name or a
  // referral company, no address can): the person comes first.
  const personFirst = WORK_EMAIL_ON && Boolean(autoWhy)
  const offerWorkEmail = WORK_EMAIL_ON && !['individual_broker', 'referral'].includes(autoWhy?.code)
  const personButton = (variant = 'primary') => (
    <Button variant={variant} block loading={asking} onClick={askPerson}>{asking ? COPY.proof.asking : COPY.proof.personTitle}</Button>
  )

  return (
    <div className="ac-page">
      <PageHeader title={COPY.page.title} fallback="/dashboard" />
      <div className="ac-body ac-verify">
        {keepLine && <p className="au-note">{keepLine}</p>}

        <Card className="ac-card">
          <Checklist items={checklistFor(stage, v, { emailConfirmed: !emailUnconfirmed })} />

          <div className="ac-vstep">
            {showLicenseForm && (claiming ? (
              <p className="ac-vtext ac-vbusy" role="status"><span className="spinner ac-vspin" aria-hidden="true" />{COPY.license.checking}</p>
            ) : (
              <form className="ac-fields" noValidate onSubmit={e => { e.preventDefault(); claim(number) }}>
                <Field
                  label={COPY.signup.licenseLabel} name="license_number" placeholder="10401234567" hint={COPY.signup.licenseHint}
                  autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={20}
                  value={number} onChange={e => { setNumber(e.target.value); if (licenseError) setLicenseError('') }} error={licenseError}
                />
                <Button type="submit" block>{COPY.license.button}</Button>
                {changing && <Button variant="text" block onClick={() => { setMode(null); setLicenseError('') }}>Cancel</Button>}
              </form>
            ))}

            {!changing && stage === 'name_differs' && (
              <>
                <dl className="ac-vfacts">
                  <div><dt>{COPY.license.stateName}</dt><dd>{v.holder_name}</dd></div>
                  <div><dt>{COPY.license.accountName}</dt><dd>{profile?.name}</dd></div>
                </dl>
                <p className="ac-vtext">{COPY.license.nameDiffers}</p>
                {personButton()}
                <Button variant="text" block onClick={() => { setNumber(profile?.license_number || ''); setMode('change_license') }}>{COPY.license.again}</Button>
              </>
            )}

            {!changing && stage === 'choose_proof' && (v.taken ? (
              <>
                <p className="ac-vtext">{COPY.proof.taken}</p>
                <Button block loading={asking} onClick={askPerson}>{asking ? COPY.proof.asking : COPY.proof.takenButton}</Button>
              </>
            ) : mode === 'work_email' && WORK_EMAIL_ON ? (
              <WorkEmailProof
                firmName={v.business_name} personBusy={asking} sent={sentCode} onSent={setSentCode}
                onVerified={becameVerified} onPerson={askPerson} onBack={() => setMode(null)}
              />
            ) : (
              <>
                <p className="ac-vtext">{COPY.proof.why}</p>
                {personFirst && autoWhy.text && <p className="ac-vtext">{autoWhy.text}</p>}
                {personFirst && (
                  <div className="ac-vchoice">
                    {personButton('primary')}
                    <p className="ac-sub">{COPY.proof.personText}</p>
                  </div>
                )}
                {offerWorkEmail && (
                  <div className="ac-vchoice">
                    <Button variant={personFirst ? 'secondary' : 'primary'} block onClick={() => { setNote(''); setMode('work_email') }}>{COPY.proof.emailTitle}</Button>
                    <p className="ac-sub">{COPY.proof.emailText}</p>
                  </div>
                )}
                {!personFirst && (
                  <div className="ac-vchoice">
                    {personButton(offerWorkEmail ? 'secondary' : 'primary')}
                    <p className="ac-sub">{COPY.proof.personText}</p>
                  </div>
                )}
                <Button variant="text" block onClick={() => setMode('change_license')}>{COPY.license.other}</Button>
              </>
            ))}

            {stage === 'owner' && (
              <>
                <p className="ac-vtext">{COPY.signup.ownerLine}</p>
                <Button block loading={asking} onClick={askPerson}>{asking ? COPY.proof.asking : COPY.review.ownerButton}</Button>
              </>
            )}

            {stage === 'in_review' && <p className="ac-vtext" role="status">{COPY.review.text}</p>}
            {/* No dead wait: the listing can be written now and posted after. */}
            {stage === 'in_review' && !profile?.verified && (
              <div className="ac-vchoice">
                <Link className="btn-secondary btn-block" to="/post-listing">{DRAFT_COPY.whileYouWait}</Link>
                <p className="ac-sub">{DRAFT_COPY.whileYouWaitSub}</p>
              </div>
            )}

            {stage === 'refused' && (
              <>
                <p className="ac-vtext">{refusedLine(v.state_reason)}</p>
                <a className="btn-secondary btn-block" href="mailto:support@hellocuna.com?subject=About%20my%20Cuna%20verification">Write to support@hellocuna.com</a>
              </>
            )}

            {stage === 'verified' && !changing && (
              <>
                <h2 className="ac-vdone">{COPY.verified.title}</h2>
                <p className="ac-vtext">{v.track === 'owner' ? COPY.verified.ownerText : COPY.verified.text}</p>
                <Link className="btn-primary btn-block" to="/post-listing">{COPY.verified.button}</Link>
              </>
            )}

            {note && <p className="field-error" role="alert">{note}</p>}
          </div>
        </Card>
      </div>
    </div>
  )
}
