import { useState } from 'react'
import { Check, Search, Home, X } from 'lucide-react'
import { compareLicense } from '../lib/licenseCheck'
import { compareOwner } from '../lib/ownerCheck'
import { checkEmailDomain } from '../lib/emailDomainCheck'
import { Button } from './ui'
import '../styles/pages/post.css'

// /admin: on-demand checks of a poster against public records. Both read
// public NYC / NY State open data from the admin's browser and show a
// comparison; approval stays a manual click.
//
//   License: NY DOS Active Real Estate Licensees (data.ny.gov yg7h-zjbf)
//   Owner:   PLUTO recorded owner for the lot the poster named (NYC Open Data 64uk-42ks)

// verdict -> [words, tone]. Tones: good, warn, bad, or none (quiet).
const VERDICT = {
  match: ['Matches the public record', 'good'],
  partial: ['Name, type and expiry match; brokerage differs', 'warn'],
  mismatch: ['Does not match the public record', 'bad'],
  not_found: ['Not in the active-licensee dataset', 'bad'],
  owner: ['Owner account: not licensed', ''],
  no_match: ['Recorded owner does not match this account', 'bad'],
  no_bbl: ['No property address on file', ''],
}
const MAIL_TONE = { match: 'good', differs: 'warn', free: 'warn' }
const tone = (t) => (t ? ` is-${t}` : '')

function Mark({ ok }) {
  if (ok === null || ok === undefined) return <span className="vc-mark" role="img" aria-label="Not checked">·</span>
  return <span className={'vc-mark' + tone(ok ? 'good' : 'bad')} role="img" aria-label={ok ? 'Matches' : 'Does not match'}>{ok ? <Check size={14} aria-hidden="true" /> : <X size={14} aria-hidden="true" />}</span>
}

function Verdict({ v, note }) {
  const [label, t] = VERDICT[v] || [note || 'The check did not finish. Try again.', 'bad']
  return <div className={'vc-verdict' + tone(t)} role="status">{label}</div>
}

export default function VerificationChecks({ poster }) {
  const [license, setLicense] = useState(null)
  const [owner, setOwner] = useState(null)
  const [busy, setBusy] = useState(null)

  async function runLicense() {
    setBusy('license')
    try { setLicense(await compareLicense(poster)) }
    catch (err) { setLicense({ verdict: 'error', note: err.message }) }
    setBusy(null)
  }

  async function runOwner() {
    setBusy('owner')
    try { setOwner(await compareOwner(poster)) }
    catch (err) { setOwner({ verdict: 'error', note: err.message }) }
    setBusy(null)
  }

  const isOwner = poster.license_type === 'owner'
  // Email domain against the brokerage name, and a free-mail flag. Worked
  // out here from the profile; no lookup. Information only.
  const mail = checkEmailDomain(poster)

  return (
    <div className="vc">
      <div>
        <div className="vc-eyebrow">Email address</div>
        <div className={'vc-verdict' + tone(MAIL_TONE[mail.status])}>{mail.label}</div>
        {mail.detail && <div className="vc-note">{mail.detail}</div>}
      </div>
      <div>
        <Button variant="text" size="sm" icon={Search} loading={busy === 'license'} disabled={isOwner} onClick={runLicense}>
          {busy === 'license' ? 'Checking NY DOS...' : 'Check license against NY DOS'}
        </Button>
        {isOwner && <div className="vc-note">Owner accounts have no license to check.</div>}
        {license && (
          <div>
            <Verdict v={license.verdict} note={license.note} />
            {license.note && <div className="vc-note">{license.note}</div>}
            {license.checks?.length > 0 && (
              <div className="vc-grid">
                {license.checks.map(c => (
                  <div key={c.label} className="vc-grid-row">
                    <div><Mark ok={c.ok} /> {c.label}</div>
                    <div className="vc-grid-val">
                      {c.ours ? <>{c.ours} <span className="pl-muted">· DOS:</span> </> : null}{c.theirs || 'nothing on record'}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <div>
        <Button variant="text" size="sm" icon={Home} loading={busy === 'owner'} onClick={runOwner}>
          {busy === 'owner' ? 'Checking PLUTO...' : 'Check property owner (PLUTO)'}
        </Button>
        {poster.owner_property_address && (
          <div className="vc-note">
            Says they own: {poster.owner_property_address}{poster.owner_property_bbl ? ` (BBL ${poster.owner_property_bbl})` : ''}
          </div>
        )}
        {owner && (
          <div>
            <Verdict v={owner.verdict} note={owner.note} />
            {owner.note && <div className="vc-note">{owner.note}</div>}
            {owner.lot && (
              <div className="vc-note is-strong">
                PLUTO: {owner.lot.address} · owner {owner.lot.ownername} · built {owner.lot.yearbuilt || '?'} · {owner.lot.unitsres || '?'} residential units
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
