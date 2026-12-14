import { useEffect, useRef, useState } from 'react'
import { AlertCircle, Check, FileText, FileWarning, Plus, ShieldCheck, Trash2, Upload } from 'lucide-react'
import toast from 'react-hot-toast'
import { useAuth } from '../context/AuthContext'
import {
  APPLICATIONS_ENABLED, MAX_DOCUMENTS, getMyApplication, saveMyApplication, validateApplication,
  uploadDocument, deleteDocument, documentUrl, deleteMyApplication, documentLabel,
} from '../lib/applications'
import { PageHeader, useBottomBarRef } from '../components/shell'
import { Badge, Bone, Button, Card, ConfirmDialog, EmptyState, Field, IconButton } from '../components/ui'
import '../styles/pages/account.css'

const EMPTY = { employer: '', job_title: '', annual_income: '', move_in_date: '', current_address: '', references_list: [], notes: '', documents: [] }

const filled = (v) => v !== '' && v !== null && v !== undefined && String(v).trim() !== ''

// The sections, in order. `done` only drives the progress bar and the
// ticks; nothing is required, and Save works at any point.
const SECTIONS = [
  { id: 'work', name: 'Work', done: a => filled(a.employer) && filled(a.annual_income) },
  { id: 'move', name: 'Move', done: a => filled(a.move_in_date) },
  { id: 'references', name: 'References', done: a => (a.references_list || []).some(r => filled(r.name)) },
  { id: 'documents', name: 'Documents', done: a => (a.documents || []).length > 0 },
  { id: 'notes', name: 'Notes', optional: true, done: a => filled(a.notes) },
]

// /application: the renter's reusable rental application. Filled once,
// shared only when the renter ticks the box on a tour request, deletable
// here at any time. Cuna charges no application fee.
export default function Application() {
  const { user } = useAuth()
  const fileRef = useRef(null)
  const barRef = useBottomBarRef()
  const [app, setApp] = useState(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [exists, setExists] = useState(false)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(null)       // the name of the file on its way up
  const [uploadError, setUploadError] = useState('')
  const [dirty, setDirty] = useState(false)
  const [saved, setSaved] = useState(false)
  const [problem, setProblem] = useState('')
  const [askDoc, setAskDoc] = useState(null)             // the document path being asked about
  const [removing, setRemoving] = useState(false)
  const [askAll, setAskAll] = useState(false)
  const [deleting, setDeleting] = useState(false)

  function load() {
    setLoadFailed(false)
    setApp(null)
    getMyApplication(user.id).then(({ data, error }) => {
      if (error) { console.error('Application load failed:', error); setLoadFailed(true); return }
      setExists(Boolean(data))
      setApp(data ? { ...EMPTY, ...data, annual_income: data.annual_income ?? '', references_list: data.references_list || [] } : EMPTY)
    })
  }

  useEffect(() => {
    if (!APPLICATIONS_ENABLED) { setApp(EMPTY); return }
    load()
  }, [user.id])

  const touched = () => { setDirty(true); setSaved(false); setProblem('') }
  const set = (k, v) => { touched(); setApp(a => ({ ...a, [k]: v })) }
  const setRef = (i, k, v) => { touched(); setApp(a => ({ ...a, references_list: a.references_list.map((r, j) => j === i ? { ...r, [k]: v } : r) })) }

  async function save() {
    const problems = validateApplication(app)
    if (problems.length) { setProblem(problems[0]); return }
    setSaving(true)
    setProblem('')
    const { data, error } = await saveMyApplication(user.id, app)
    setSaving(false)
    if (error || !data) { console.error('Application save failed:', error); setProblem('That did not save. Check your connection and try again.'); return }
    setExists(true)
    setApp({ ...EMPTY, ...data, annual_income: data.annual_income ?? '', references_list: data.references_list || [] })
    setDirty(false); setSaved(true)
    toast.success('Application saved')
  }

  async function onFile(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if ((app.documents || []).length >= MAX_DOCUMENTS) { setUploadError(`You can keep up to ${MAX_DOCUMENTS} documents. Remove one to add another.`); return }
    setUploading(file.name)
    setUploadError('')
    try {
      const path = await uploadDocument(user.id, file)
      const next = { ...app, documents: [...(app.documents || []), path] }
      const { data, error } = await saveMyApplication(user.id, next)
      if (error) throw error
      setExists(true)
      setApp({ ...EMPTY, ...data, annual_income: data.annual_income ?? '', references_list: data.references_list || [] })
      setDirty(false)
      toast.success('Document added')
    } catch (err) {
      console.error('Document upload failed:', err)
      setUploadError(`${file.name} was not added. ${String(err.message || 'The upload failed').replace(/\.$/, '')}. Please try again.`)
    } finally {
      setUploading(null)
    }
  }

  async function removeDoc(path) {
    setRemoving(true)
    const { error } = await deleteDocument(path)
    if (error) {
      setRemoving(false); setAskDoc(null)
      console.error('Document delete failed:', error)
      setUploadError('That document was not removed. Please try again.')
      return
    }
    const next = { ...app, documents: app.documents.filter(p => p !== path) }
    const { data, error: saveError } = await saveMyApplication(user.id, next)
    if (data) { setApp({ ...EMPTY, ...data, annual_income: data.annual_income ?? '', references_list: data.references_list || [] }); setDirty(false) }
    setRemoving(false); setAskDoc(null)
    // The file is gone but the list was not updated: say so, not "removed".
    if (saveError || !data) {
      console.error('Application save after a document delete failed:', saveError)
      // Show the list as it now is, and leave it for Save to write.
      setApp(a => ({ ...a, documents: (a.documents || []).filter(p => p !== path) }))
      setDirty(true); setSaved(false)
      setUploadError('The file was deleted, but your application did not save. Press Save application to finish.')
      return
    }
    setUploadError('')
    toast.success('Document removed')
  }

  async function openDoc(path) {
    try { window.open(await documentUrl(path), '_blank', 'noopener') }
    catch (err) { console.error('Document open failed:', err); toast.error('We could not open that file. Please try again.') }
  }

  async function deleteAll() {
    setDeleting(true)
    const { error } = await deleteMyApplication(user.id, app.documents || [])
    setDeleting(false); setAskAll(false)
    if (error) { console.error('Application delete failed:', error); setProblem('Your application was not deleted. Please try again.'); return }
    setApp(EMPTY); setExists(false); setDirty(false); setSaved(false)
    toast.success('Application deleted')
  }

  // Go to a section and put the keyboard on its heading.
  function goTo(id) {
    const heading = document.getElementById('ap-' + id)
    if (!heading) return
    let calm = false
    try { calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches } catch { calm = false }
    heading.closest('.ac-card')?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' })
    heading.focus({ preventScroll: true })
  }

  const header = <PageHeader title="Rental application" subtitle="Fill it in once, share it only when you choose" fallback="/profile" />

  if (loadFailed) {
    return (
      <div className="ac-page">
        {header}
        <div className="ac-body ac-body-narrow">
          <EmptyState icon={FileWarning} tone="alert" title="We could not load your application" text="Nothing was lost. Check your connection and try again.">
            <Button onClick={load}>Try again</Button>
          </EmptyState>
        </div>
      </div>
    )
  }

  if (app === null) {
    return (
      <div className="ac-page">
        {header}
        <div className="ac-body ac-body-narrow" role="status" aria-label="Loading your application">
          {[0, 1, 2].map(i => (
            <Card key={i} className="ac-card" aria-hidden="true">
              <Bone width="30%" height={20} />
              <Bone height={44} radius={12} />
              <Bone height={44} radius={12} />
            </Card>
          ))}
        </div>
      </div>
    )
  }

  const counted = SECTIONS.filter(s => !s.optional)
  const doneCount = counted.filter(s => s.done(app)).length
  const percent = Math.round((doneCount / counted.length) * 100)
  const docs = app.documents || []
  const docsFull = docs.length >= MAX_DOCUMENTS
  const state = (s) => s.done(app) ? 'Filled in' : s.optional ? 'Optional' : 'To do'
  const sectionBadge = (id) => {
    const s = SECTIONS.find(x => x.id === id)
    return s.done(app) ? <Badge tone="success" icon={Check}>Filled in</Badge> : <Badge>{s.optional ? 'Optional' : 'To do'}</Badge>
  }

  return (
    <div className="ac-page">
      {header}

      <div className="ac-body ac-body-narrow">
        {!APPLICATIONS_ENABLED && (
          <Card variant="flat" padding="sm">
            <p className="ac-note is-warning"><AlertCircle size={18} aria-hidden="true" /><span>Applications are not switched on yet, so nothing here can be saved.</span></p>
          </Card>
        )}

        <div className="ap-layout">
          <aside className="ap-aside">
            <Card className="ac-card">
              <div className="ap-progress">
                <div className="ap-progress-line">
                  <strong id="ap-progress-label">Your progress</strong>
                  <span>{doneCount} of {counted.length} sections</span>
                </div>
                <div
                  className="ap-bar" role="progressbar" aria-labelledby="ap-progress-label"
                  aria-valuemin={0} aria-valuemax={counted.length} aria-valuenow={doneCount}
                  aria-valuetext={`${doneCount} of ${counted.length} sections filled in`}
                >
                  {/* The one dynamic style on this page: the bar's width is the progress itself. */}
                  <div className="ap-bar-fill" style={{ width: percent + '%' }} />
                </div>
              </div>
              <nav aria-label="Sections of your application">
                <ol className="ap-steps">
                  {SECTIONS.map((s, i) => (
                    <li key={s.id}>
                      <button type="button" className={'ap-step' + (s.done(app) ? ' is-done' : '')} onClick={() => goTo(s.id)}>
                        <span className="ap-step-dot" aria-hidden="true">{s.done(app) ? <Check size={14} /> : i + 1}</span>
                        <span className="ap-step-name">{s.name}</span>
                        <span className="ap-step-state">{state(s)}</span>
                      </button>
                    </li>
                  ))}
                </ol>
              </nav>
              <p className="ac-note">
                <ShieldCheck size={18} aria-hidden="true" />
                <span>
                  Only you can see this page. An agent sees your application only when you tick "share my application" on a tour request, and then only that agent.
                  Cuna charges no application fee and never asks for your Social Security number, bank or card numbers, or where your income comes from.
                </span>
              </p>
            </Card>
          </aside>

          <div className="ap-main">
            <Card className="ac-card">
              <div className="ac-card-head">
                <h2 className="ac-h" id="ap-work" tabIndex={-1}>1. Work</h2>
                {sectionBadge('work')}
              </div>
              <div className="ac-fields">
                <div className="ac-row2">
                  <Field label="Employer" value={app.employer || ''} maxLength={120} autoComplete="organization" onChange={e => set('employer', e.target.value)} />
                  <Field label="Job title" value={app.job_title || ''} maxLength={120} autoComplete="organization-title" onChange={e => set('job_title', e.target.value)} />
                </div>
                <Field
                  label="Annual income ($)" type="number" min="0" step="1000" inputMode="numeric" placeholder="85000"
                  value={app.annual_income} onChange={e => set('annual_income', e.target.value)}
                  hint="The amount only. Many landlords look for income around 40 times the monthly rent. Vouchers and other lawful income count the same."
                />
              </div>
            </Card>

            <Card className="ac-card">
              <div className="ac-card-head">
                <h2 className="ac-h" id="ap-move" tabIndex={-1}>2. Move</h2>
                {sectionBadge('move')}
              </div>
              <div className="ac-row2">
                <Field label="Move-in date" type="date" value={app.move_in_date || ''} onChange={e => set('move_in_date', e.target.value)} />
                <Field label="Current address" value={app.current_address || ''} maxLength={200} autoComplete="street-address" onChange={e => set('current_address', e.target.value)} />
              </div>
            </Card>

            <Card className="ac-card">
              <div>
                <div className="ac-card-head">
                  <h2 className="ac-h" id="ap-references" tabIndex={-1}>3. References</h2>
                  {sectionBadge('references')}
                </div>
                <p className="ac-sub">A former landlord or an employer, up to three. A reference needs a name to be saved.</p>
              </div>
              {app.references_list.map((r, i) => (
                <div key={i} className="ap-ref" role="group" aria-label={`Reference ${i + 1}`}>
                  <div className="ap-ref-head">
                    <span>Reference {i + 1}</span>
                    <Button variant="text" size="sm" aria-label={`Remove reference ${i + 1}`} onClick={() => set('references_list', app.references_list.filter((_, j) => j !== i))}>Remove</Button>
                  </div>
                  <div className="ac-row2">
                    <Field label="Name" value={r.name} maxLength={80} onChange={e => setRef(i, 'name', e.target.value)} />
                    <Field label="Relationship" placeholder="Former landlord" value={r.relationship} maxLength={60} onChange={e => setRef(i, 'relationship', e.target.value)} />
                  </div>
                  <Field label="Email or phone" value={r.contact} maxLength={120} onChange={e => setRef(i, 'contact', e.target.value)} />
                </div>
              ))}
              {app.references_list.length < 3 && (
                <div className="ac-foot">
                  <Button variant="secondary" icon={Plus} onClick={() => set('references_list', [...app.references_list, { name: '', relationship: '', contact: '' }])}>
                    {app.references_list.length === 0 ? 'Add a reference' : 'Add another reference'}
                  </Button>
                </div>
              )}
            </Card>

            <Card className="ac-card">
              <div>
                <div className="ac-card-head">
                  <h2 className="ac-h" id="ap-documents" tabIndex={-1}>4. Documents</h2>
                  {sectionBadge('documents')}
                </div>
                <p className="ac-sub">
                  Pay stubs, an employment letter or ID, as PDF, JPEG or PNG up to 10 MB each. You have {docs.length} of {MAX_DOCUMENTS}.
                  Stored privately. Black out account numbers before you upload.
                </p>
              </div>
              {(docs.length > 0 || uploading) && (
                <ul className="ap-docs">
                  {docs.map(p => (
                    <li key={p} className="ap-doc">
                      <FileText size={18} aria-hidden="true" />
                      <button type="button" className="ap-doc-name" onClick={() => openDoc(p)} title="Open this document">{documentLabel(p)}</button>
                      <IconButton label={`Remove ${documentLabel(p)}`} icon={Trash2} onClick={() => setAskDoc(p)} />
                    </li>
                  ))}
                  {uploading && (
                    <li className="ap-doc is-busy" role="status">
                      <span className="ap-doc-spin" aria-hidden="true" />
                      <span className="ap-doc-name">Uploading {uploading}</span>
                    </li>
                  )}
                </ul>
              )}
              {uploadError && <div className="field-error" role="alert"><AlertCircle size={14} aria-hidden="true" /><span>{uploadError}</span></div>}
              <input ref={fileRef} className="ap-file" type="file" tabIndex={-1} aria-hidden="true" accept="application/pdf,image/jpeg,image/png" onChange={onFile} />
              <div className="ac-foot">
                <Button
                  variant="secondary" icon={Upload} loading={Boolean(uploading)}
                  disabled={!APPLICATIONS_ENABLED || docsFull} onClick={() => fileRef.current?.click()}
                >
                  {uploading ? 'Uploading' : docs.length === 0 ? 'Add a document' : 'Add another document'}
                </Button>
                {docsFull && <span className="ac-status">That is the most you can keep. Remove one to add another.</span>}
              </div>
            </Card>

            <Card className="ac-card">
              <div className="ac-card-head">
                <h2 className="ac-h" id="ap-notes" tabIndex={-1}>5. Notes</h2>
                {sectionBadge('notes')}
              </div>
              <Field
                label="Anything an agent should know" optional as="textarea" rows={3} maxLength={1000}
                placeholder="For example a guarantor, or a flexible start date."
                value={app.notes || ''} onChange={e => set('notes', e.target.value)}
              />
            </Card>

            {exists && (
              <Card className="ac-card" variant="outline">
                <div>
                  <h2 className="ac-h">Delete my application</h2>
                  <p className="ac-sub">Removes everything on this page and every document in it. Applications you already shared with an agent stay with that request.</p>
                </div>
                <div className="ac-foot">
                  <Button variant="danger" quiet onClick={() => setAskAll(true)}>Delete my application and documents</Button>
                </div>
              </Card>
            )}
          </div>
        </div>
      </div>

      <div className="ap-savebar" ref={barRef}>
        <div className="ap-savebar-inner">
          {problem && <div className="field-error" role="alert"><AlertCircle size={14} aria-hidden="true" /><span>{problem}</span></div>}
          {!problem && dirty && <span className="ac-status is-unsaved" role="status">Not saved yet</span>}
          {!problem && !dirty && saved && <span className="ac-status is-saved" role="status"><Check size={14} aria-hidden="true" /> Saved</span>}
          <Button onClick={save} loading={saving} disabled={!APPLICATIONS_ENABLED}>{saving ? 'Saving' : 'Save application'}</Button>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(askDoc)} title="Remove this document?"
        message={askDoc ? `${documentLabel(askDoc)} will be deleted from your application. This cannot be undone.` : ''}
        confirmLabel="Remove document" loading={removing}
        onConfirm={() => removeDoc(askDoc)} onCancel={() => setAskDoc(null)}
      />
      <ConfirmDialog
        open={askAll} title="Delete your application?"
        message="Your application and every document in it will be deleted. This cannot be undone. Applications you already shared with an agent stay with that request."
        confirmLabel="Delete application" loading={deleting}
        onConfirm={deleteAll} onCancel={() => setAskAll(false)}
      />
    </div>
  )
}
