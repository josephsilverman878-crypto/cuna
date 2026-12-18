import { useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { Check, CheckCircle2, ClipboardList } from 'lucide-react'
import { Badge, Button, Card, ConfirmDialog, EmptyState, Field, Segmented } from '../ui'
import { PanelLoading, PanelError, Fact } from './shared'
import VerificationChecks from '../VerificationChecks'
import {
  adminDecide, adminFirmDomainAdd, adminFirmDomainRemove, adminFirmDomains, adminVerifyQueue, firmLicenseCount,
} from '../../lib/verify'
import { FRANCHISE_DOMAINS, licenseTypeLabel, normKey } from '../../lib/verifyRules'
import { FREE_MAIL } from '../../lib/emailDomainCheck'
import { ADMIN_COPY, ADMIN_DECIDE_ERRORS, licenseCountLine, longDate, refuseOptions } from '../../lib/verifyCopy'
import '../../styles/pages/admin.css'

const DOMAIN_SHAPE = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/
const cleanDomain = (s) => String(s || '').trim().toLowerCase().replace(/^.*@/, '').replace(/^https?:\/\//, '').replace(/\/.*$/, '')

// The State's license type as the word the older check panel compares with.
function typedType(stateType) {
  const t = normKey(stateType)
  if (t.includes('SALESPERSON')) return 'salesperson'
  if (t.includes('ASSOCIATE')) return 'associate_broker'
  return t.includes('BROKER') ? 'broker' : null
}

// The Refuse dialog: a reason is needed, and the person is emailed it.
export function RefuseDialog({ person, loading, onConfirm, onCancel }) {
  const options = refuseOptions(person?.track)
  const [reason, setReason] = useState('')
  useEffect(() => { setReason('') }, [person?.profile_id])
  return (
    <ConfirmDialog
      open={!!person} title={`Refuse ${person?.name || 'this account'}?`}
      message="They will not be able to publish. They get an email with the reason and can write back."
      confirmLabel="Refuse" loading={loading}
      onConfirm={() => { if (reason) onConfirm(reason); else toast.error(ADMIN_DECIDE_ERRORS.bad_reason) }} onCancel={onCancel}
    >
      <Field label="Reason" as="select" value={reason} onChange={e => setReason(e.target.value)}>
        <option value="">Pick a reason</option>
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </Field>
    </ConfirmDialog>
  )
}

function ReviewCard({ p, busy, onApprove, onRefuse, refusedTab }) {
  const owner = p.track === 'owner'
  return (
    <Card padding="sm" className="ad-card">
      <div className="ad-card-head">
        <div>
          <h2 className="ad-card-title">{p.name || 'No name given'}</h2>
          <div className="ad-card-sub">{p.email}</div>
          <div className="ad-badges">
            {refusedTab ? <Badge tone="danger">Refused</Badge> : <Badge tone="warning">Waiting for review</Badge>}
            {owner && <Badge>Owner (no license)</Badge>}
            {!owner && p.license_number && (p.name_match ? <Badge tone="success">Name matches</Badge> : <Badge tone="warning">Name differs</Badge>)}
            {!owner && (p.domain_known ? <Badge tone="success">Email at a firm on file</Badge> : <Badge>Email not at a firm on file</Badge>)}
            {p.taken && <Badge tone="danger">Another account holds this license</Badge>}
          </div>
        </div>
      </div>

      <dl className="ad-facts">
        {!owner && (
          <>
            <Fact label="State name">{p.holder_name}</Fact>
            <Fact label="License type">{p.license_type ? licenseTypeLabel(p.license_type) : null}</Fact>
            <Fact label="Brokerage">{[p.business_name, p.business_city].filter(Boolean).join(', ')}</Fact>
            <Fact label="License no.">{p.license_number}</Fact>
            <Fact label="Expires">{longDate(p.expires_on)}</Fact>
            <Fact label="Checked">{longDate(p.checked_at)}</Fact>
          </>
        )}
        <Fact label="Email domain">{p.email_domain}</Fact>
        <Fact label="Asked">{longDate(p.review_requested_at)}</Fact>
        <Fact label="Signed up">{longDate(p.signed_up)}</Fact>
        {refusedTab && <Fact label="Reason">{p.state_reason ? p.state_reason.replace(/_/g, ' ') : null}</Fact>}
      </dl>

      {/* The older public-record checks, on demand. Information only. */}
      <VerificationChecks poster={{
        id: p.profile_id, name: p.name, email: p.email,
        license_name: p.holder_name || p.name, license_number: p.license_number,
        license_type: owner ? 'owner' : typedType(p.license_type), brokerage_name: p.business_name,
      }} />

      <div className="ad-decide">
        <Button block icon={Check} loading={busy} onClick={() => onApprove(p)}>
          {busy ? 'Saving' : 'Approve'}<span className="sr-only"> {p.name}</span>
        </Button>
        {!refusedTab && (
          <Button block variant="danger" quiet disabled={busy} onClick={() => onRefuse(p)}>
            Refuse<span className="sr-only"> {p.name}</span>
          </Button>
        )}
      </div>
    </Card>
  )
}

function FirmDomains() {
  const [rows, setRows] = useState(null)
  const [failed, setFailed] = useState(false)
  const [domain, setDomain] = useState('')
  const [name, setName] = useState('')
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const [count, setCount] = useState(undefined)     // undefined: not asked; null: no answer; a number
  const [removing, setRemoving] = useState(null)
  const seq = useRef(0)

  async function load() {
    setFailed(false)
    const { data, error } = await adminFirmDomains()
    if (error) { console.error('Firm domains did not load:', error.code || 'error'); setFailed(true); return }
    setRows(data)
  }
  useEffect(() => { load() }, [])

  // How many active licenses the State lists under this exact name: a
  // number, asked a moment after the admin stops typing.
  const key = normKey(name)
  useEffect(() => {
    setCount(undefined)
    if (key.length < 2) return
    const mine = ++seq.current
    const t = setTimeout(() => { firmLicenseCount(name).then(out => { if (mine === seq.current) setCount(out.count) }) }, 600)
    return () => clearTimeout(t)
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps

  async function add(e) {
    e.preventDefault()
    if (busy) return
    const d = cleanDomain(domain)
    const found = {}
    if (!DOMAIN_SHAPE.test(d)) found.domain = ADMIN_COPY.badDomain
    else if (FREE_MAIL.has(d) || FRANCHISE_DOMAINS.has(d)) found.domain = ADMIN_COPY.freeDomain
    if (!key) found.name = ADMIN_COPY.badName
    setErrors(found)
    if (Object.keys(found).length) return
    setBusy(true)
    const { data, error } = await adminFirmDomainAdd(d, name.trim())
    setBusy(false)
    if (error) { toast.error('That did not save. Try again.'); return }
    if (data === 'exists') { setErrors({ domain: ADMIN_COPY.exists }); return }
    if (data === 'bad_domain') { setErrors({ domain: ADMIN_COPY.badDomain }); return }
    if (data === 'bad_name') { setErrors({ name: ADMIN_COPY.badName }); return }
    toast.success(d + ' added')
    setDomain(''); setName('')
    load()
  }

  async function remove(row) {
    setBusy(true)
    const { error } = await adminFirmDomainRemove(row.domain, row.firm_key)
    setBusy(false)
    setRemoving(null)
    if (error) { toast.error('That did not save. Try again.'); return }
    toast.success(row.domain + ' removed')
    load()
  }

  return (
    <Card padding="sm" className="ad-card ad-firms">
      <div>
        <h2 className="ad-section-title">{ADMIN_COPY.domainsTitle}</h2>
        <p className="ad-note">{ADMIN_COPY.domainsNote}</p>
      </div>

      {failed ? <PanelError what="the brokerage domains" onRetry={load} />
        : rows === null ? <p className="ad-quiet" role="status">Loading</p>
        : rows.length === 0 ? <p className="ad-quiet">{ADMIN_COPY.domainsEmpty}</p>
        : (
          <ul className="ad-firm-list">
            {rows.map(r => (
              <li key={r.domain + '|' + r.firm_key} className="ad-firm-row">
                <div className="ad-firm-text">
                  <strong>{r.domain}</strong>
                  <span>{r.firm_name}</span>
                </div>
                <Button variant="text" size="sm" disabled={busy} onClick={() => setRemoving(r)}>
                  Remove<span className="sr-only"> {r.domain} for {r.firm_name}</span>
                </Button>
              </li>
            ))}
          </ul>
        )}

      <form className="ad-firm-form" onSubmit={add} noValidate>
        <Field
          label={ADMIN_COPY.domainLabel} placeholder="compass.com" autoCapitalize="none" spellCheck={false} autoComplete="off" maxLength={120}
          value={domain} onChange={e => { setDomain(e.target.value); if (errors.domain) setErrors(x => ({ ...x, domain: undefined })) }} error={errors.domain}
        />
        <Field
          label={ADMIN_COPY.nameLabel} placeholder="COMPASS" autoComplete="off" maxLength={200}
          value={name} onChange={e => { setName(e.target.value); if (errors.name) setErrors(x => ({ ...x, name: undefined })) }} error={errors.name}
          hint={count === undefined ? undefined : count === null ? ADMIN_COPY.countFailed : count === 0 ? ADMIN_COPY.zeroLicenses : licenseCountLine(count)}
        />
        <Button type="submit" variant="secondary" loading={busy && !removing}>{busy && !removing ? 'Adding' : 'Add'}</Button>
      </form>

      <ConfirmDialog
        open={!!removing} title={`Remove ${removing?.domain || 'this domain'}?`}
        message="Agents at this brokerage will be checked by a person from now on. Anyone already verified stays verified."
        confirmLabel="Remove" loading={busy && !!removing}
        onConfirm={() => remove(removing)} onCancel={() => setRemoving(null)}
      />
    </Card>
  )
}

// /admin, the "Review" tab, with agent verification on: who is waiting for a
// person at Cuna, Approve and Refuse (each recorded by the database, each
// followed by an email to the person), and the brokerage email domains that
// let an agent confirm by code. Rendered only with the flag on.
export default function AdminVerify() {
  const [state, setState] = useState('in_review')
  const [rows, setRows] = useState(null)
  const [failed, setFailed] = useState(false)
  const [busyId, setBusyId] = useState(null)
  const [refusing, setRefusing] = useState(null)
  const seq = useRef(0)

  async function load(which = state) {
    const mine = ++seq.current
    setRows(null); setFailed(false)
    const { data, error } = await adminVerifyQueue(which)
    if (mine !== seq.current) return
    if (error) { console.error('Review queue did not load:', error.code || 'error'); setFailed(true); return }
    setRows(data)
  }
  useEffect(() => { load(state) }, [state]) // eslint-disable-line react-hooks/exhaustive-deps

  async function decide(p, decision, reason) {
    if (busyId) return
    setBusyId(p.profile_id)
    const out = await adminDecide(p.profile_id, decision, reason)
    setBusyId(null)
    setRefusing(null)
    if (!out.ok) { toast.error(ADMIN_DECIDE_ERRORS[out.code] || out.message); return }
    if (out.result === 'reopened') {
      toast.success((p.name || 'This account') + ADMIN_COPY.reopened)
    } else {
      const done = out.result === 'refused' ? ' is refused' : ' is approved'
      toast.success((p.name || 'This account') + done + (out.emailed ? ' and has been emailed' : '. No email went out.'))
    }
    setRows(prev => (prev || []).filter(r => r.profile_id !== p.profile_id))
  }

  const refusedTab = state === 'refused'
  const empty = refusedTab ? ADMIN_COPY.emptyRefused : ADMIN_COPY.emptyWaiting

  return (
    <div className="ad-panel">
      <div className="ad-toolbar">
        <Segmented
          label="Which accounts" value={state} onChange={setState}
          options={[{ value: 'in_review', label: 'Waiting' }, { value: 'refused', label: 'Refused' }]}
        />
      </div>
      <p className="ad-note">{refusedTab ? ADMIN_COPY.refusedNote : ADMIN_COPY.waitingNote}</p>

      {failed ? <PanelError what="the review queue" onRetry={() => load()} />
        : rows === null ? <PanelLoading />
        : rows.length === 0 ? <EmptyState icon={refusedTab ? ClipboardList : CheckCircle2} tone={refusedTab ? 'quiet' : 'good'} title={empty.title} text={empty.text} />
        : (
          <div className="ad-grid">
            {rows.map(p => (
              <ReviewCard
                key={p.profile_id} p={p} busy={busyId === p.profile_id} refusedTab={refusedTab}
                onApprove={x => decide(x, 'approve')} onRefuse={setRefusing}
              />
            ))}
          </div>
        )}

      <RefuseDialog
        person={refusing} loading={!!refusing && busyId === refusing.profile_id}
        onConfirm={reason => decide(refusing, 'refuse', reason)} onCancel={() => setRefusing(null)}
      />

      <FirmDomains />
    </div>
  )
}
