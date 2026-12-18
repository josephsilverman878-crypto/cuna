import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Download, Upload, Check, AlertTriangle, AlertCircle, FileSpreadsheet, Clock } from 'lucide-react'
import toast from 'react-hot-toast'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { templateCsv, parseCsv, validateRow, rowToInsert, CSV_COLUMNS } from '../lib/csvListings'
import { geocodeAddress } from '../lib/geocode'
import { POSTER_PHONE_REQUIRED, myPhone } from '../lib/phone'
import { posterMayPublish } from '../lib/phoneShare'
import { isDuplicateAddressError, DUPLICATE_ADDRESS_MESSAGE } from '../lib/listingFlags'
import { DEST } from '../lib/nav'
import { assessListing, serverRiskMessage } from '../lib/listingRisk'
import { riskSqlReady } from '../lib/listingRiskFacts'
import PageHeader from '../components/shell/PageHeader'
import { useShell } from '../components/shell/ShellContext'
import { Button, Card, ConfirmDialog } from '../components/ui'
import '../styles/pages/poster.css'

const plural = (n) => `${n} listing${n === 1 ? '' : 's'}`

// The listing risk check (src/lib/listingRisk.js) on one CSV row: a high
// reason is a problem to fix in the file, a medium one is shown beside a
// ready row. The database checks every row again when 68 is applied.
function rowRisk(row) {
  if (row.errors.length > 0) return { ...row, warnings: [] }
  const risk = assessListing({
    description: row.form.description, listingType: row.form.listing_type, price: row.form.price, bedrooms: row.form.bedrooms,
  })
  return {
    ...row,
    errors: risk.high.map(r => `${r.title}${r.match ? ` ("${r.match}")` : ''}. ${r.fix}`),
    warnings: risk.medium.map(r => r.title),
  }
}

// /bulk: post many listings from one CSV. Download the template, fill it in,
// upload it, read the row-by-row preview, then create the valid rows. Every
// row passes the same rules as the single-listing form (fair housing scan,
// FARE fee fields, price band, 3+ photos). Nothing is written before the
// button at the bottom is pressed. Verified posters only (the database
// refuses an unverified poster's listing anyway).
export default function BulkUpload() {
  const { user, profile } = useAuth()
  const navigate = useNavigate()
  const { side } = useShell()
  const fileRef = useRef(null)
  const [rows, setRows] = useState(null)
  const [fileName, setFileName] = useState('')
  const [fileError, setFileError] = useState('')
  const [reading, setReading] = useState(false)
  const [checking, setChecking] = useState(false)
  const [asking, setAsking] = useState(false)
  const [creating, setCreating] = useState(false)
  const [progress, setProgress] = useState(null)   // { done, total, address }
  const [results, setResults] = useState(null)
  // 68-no-fake-listings.sql is applied: rows with a medium reason are looked at by Cuna.
  const [riskReviewed, setRiskReviewed] = useState(false)
  useEffect(() => { riskSqlReady(supabase).then(setRiskReviewed) }, [])

  function downloadTemplate() {
    const blob = new Blob([templateCsv()], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'cuna-listings-template.csv'
    a.click()
    URL.revokeObjectURL(url)
    toast.success('Template downloaded')
  }

  function refuseFile(message) {
    setFileError(message)
    setRows(null)
  }

  async function onFile(e) {
    const file = e.target.files?.[0]
    // Cleared so that picking the same file again (after fixing it) is noticed.
    e.target.value = ''
    if (!file) return
    setFileName(file.name)
    setFileError('')
    setResults(null)
    setReading(true)
    let text = ''
    try {
      text = await file.text()
    } catch (err) {
      console.error('Reading the CSV failed:', err)
      setReading(false)
      refuseFile('We could not read that file. Save it as a CSV and try again.')
      return
    }
    setReading(false)
    const { header, records } = parseCsv(text)
    const missing = CSV_COLUMNS.filter(c => c.required && !header.includes(c.key)).map(c => c.key)
    if (missing.length) {
      refuseFile(`The file is missing these columns: ${missing.join(', ')}. Start from the template.`)
      return
    }
    if (!records.length) { refuseFile('We found no listing rows in that file.'); return }
    if (records.length > 200) { refuseFile('A file can hold up to 200 listings. Split it into smaller files.'); return }
    setRows(records.map(rec => ({ rec, ...rowRisk(validateRow(rec)), state: 'pending' })))
  }

  // The button under the row check. It runs the phone rule, then asks.
  async function askCreate() {
    const valid = rows.filter(r => r.errors.length === 0)
    if (!valid.length) return
    // POSTER_PHONE_REQUIRED (off by default), the same rule as PostListing.
    if (POSTER_PHONE_REQUIRED) {
      setChecking(true)
      const { phone } = await myPhone(user.id)
      setChecking(false)
      if (!posterMayPublish({ required: true, phoneRow: phone })) {
        toast.error('Verify your phone number in your profile before publishing listings.')
        return
      }
    }
    setAsking(true)
  }

  async function createAll() {
    const valid = rows.filter(r => r.errors.length === 0)
    setAsking(false)
    if (!valid.length) return
    setCreating(true)
    const out = []
    for (let i = 0; i < valid.length; i++) {
      const r = valid[i]
      setProgress({ done: i, total: valid.length, address: r.form.address })
      let geo = null, warn = null
      try {
        geo = await geocodeAddress({ address: r.form.address, city: r.form.city, state: 'NY', zip_code: r.form.zip_code })
      } catch (err) {
        warn = `Address not placed on the map (${err.message}). Open the listing and fix the address.`
      }
      const { data, error } = await supabase.from('listings').insert(rowToInsert(r, user.id, geo, null)).select('id, status').single()
      if (error) {
        out.push({ address: r.form.address, ok: false, message: isDuplicateAddressError(error) ? DUPLICATE_ADDRESS_MESSAGE : (serverRiskMessage(error) || error.message) })
      } else {
        // Saved, but held off market by 68 for a look by Cuna.
        const held = data.status && data.status !== 'active'
        out.push({ address: r.form.address, ok: true, id: data.id, message: [held ? 'Saved. It waits for a quick check by Cuna before it goes live.' : null, warn].filter(Boolean).join(' ') || null })
      }
    }
    setCreating(false)
    setProgress(null)
    setResults(out)
    const made = out.filter(o => o.ok).length
    toast[made ? 'success' : 'error'](`${made} of ${valid.length} created`)
  }

  const validCount = (rows || []).filter(r => r.errors.length === 0).length
  const made = (results || []).filter(o => o.ok).length
  // One main button on the screen: choosing a file until there are rows to
  // create, then the create button.
  const createIsMain = Boolean(rows) && !results && validCount > 0

  return (
    <div className="pd-page">
      <PageHeader title={DEST.bulk.label} subtitle="Post many listings from a spreadsheet" back={!side} fallback={DEST.dashboard.path} />

      <div className="pd-body">
        {!profile?.verified && (
          <div className="pd-notice pd-notice-warm">
            <span className="pd-notice-icon"><Clock size={20} aria-hidden="true" /></span>
            <div className="pd-notice-text">
              <div className="pd-notice-title">We are still checking your license</div>
              <div className="pd-notice-sub">You can prepare and check a file now. Listings can be created once your account is verified.</div>
            </div>
            <Button variant="secondary" size="sm" onClick={() => navigate(DEST.profile.path)}>View status</Button>
          </div>
        )}

        <Card className="pd-step">
          <h2 className="pd-h2 pd-h2-icon"><span className="pd-step-num" aria-hidden="true">1</span> Download the template</h2>
          <p className="pd-text">
            One row per listing. The second row explains each column. You can delete it or leave it: it is ignored. Photos are links to images you already host (at least 3). Every fee column must be filled in for a rental, as a number: 3400, or 0 when there is none. A fee written in words, like "one month", is not accepted. Any other fee a renter pays (an amenity fee, a pet fee) goes in the other_fees column as name:amount, like Amenity fee:50, with | between fees. The FARE Act requires every cost to be disclosed.
          </p>
          <Button variant="secondary" icon={Download} onClick={downloadTemplate}>Download the template (CSV)</Button>
        </Card>

        <Card className="pd-step">
          <h2 className="pd-h2 pd-h2-icon"><span className="pd-step-num" aria-hidden="true">2</span> Upload your file</h2>
          <p className="pd-text">Nothing is created yet. You get a row-by-row check first.</p>
          <input ref={fileRef} type="file" accept=".csv,text/csv" onChange={onFile} className="sr-only" tabIndex={-1} aria-hidden="true" />
          <Button
            variant={createIsMain || results ? 'secondary' : 'primary'} icon={Upload} loading={reading} disabled={creating}
            onClick={() => fileRef.current?.click()}
          >
            {reading ? 'Reading the file' : fileName ? 'Choose another file' : 'Choose a CSV file'}
          </Button>
          {fileName && !reading && <div className="pd-file"><FileSpreadsheet size={15} aria-hidden="true" /> {fileName}</div>}
          {fileError && (
            <div className="field-error" role="alert"><AlertCircle size={14} aria-hidden="true" /><span>{fileError}</span></div>
          )}
        </Card>

        {rows && (
          <Card className="pd-step">
            <h2 className="pd-h2 pd-h2-icon"><span className="pd-step-num" aria-hidden="true">3</span> Check the rows</h2>
            <p className="pd-text" role="status">
              {validCount} of {rows.length} row{rows.length === 1 ? '' : 's'} ready.
              {validCount < rows.length ? ' Rows with problems are skipped. Fix them in the file and upload it again.' : ''}
            </p>
            <div className="pd-table-wrap pd-table-wrap-outline">
              <table className="pd-table">
                <thead>
                  <tr>
                    <th scope="col">Row</th>
                    <th scope="col">Address</th>
                    <th scope="col" className="pd-num">Price</th>
                    <th scope="col">Result</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => {
                    const bad = r.errors.length > 0
                    return (
                      <tr key={i} className={bad ? 'is-bad' : undefined}>
                        <td data-label="Row">{r.rec._line}</td>
                        <td data-label="Address">{r.form.address || '(no address)'}</td>
                        <td data-label="Price" className="pd-num">{/^\d+$/.test(r.form.price) ? `$${Number(r.form.price).toLocaleString()}${r.form.listing_type === 'sale' ? '' : '/mo'}` : r.form.price}</td>
                        <td data-label="Result" className={bad ? 'pd-cell-wide' : undefined}>
                          {bad ? (
                            <>
                              <span className="pd-cell-state is-bad"><AlertTriangle size={14} aria-hidden="true" /> Needs fixing</span>
                              <ul className="pd-problems">
                                {r.errors.map((err, j) => <li key={j}>{err}</li>)}
                              </ul>
                            </>
                          ) : (
                            <>
                              <span className="pd-cell-state is-ok"><Check size={14} aria-hidden="true" /> Ready</span>
                              {r.warnings?.length > 0 && (
                                <div className="pd-cell-note">
                                  {riskReviewed ? 'Cuna will look at this: ' : 'Worth a second look: '}{r.warnings.join('; ')}.
                                </div>
                              )}
                              {r.form.other_fees?.length > 0 && (
                                <div className="pd-cell-note">
                                  Other fees: {r.form.other_fees.map(f => `${f.description} $${f.amount.toLocaleString()}`).join(', ')}
                                </div>
                              )}
                            </>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            {creating && progress && (
              <div className="pd-progress" role="status">
                <span>Creating {progress.done + 1} of {progress.total}: {progress.address}</span>
                <progress value={progress.done} max={progress.total} aria-label="Listings created so far" />
              </div>
            )}
            {!results && validCount === 0 && <p className="pd-note">No row is ready yet, so there is nothing to create.</p>}
            {!results && validCount > 0 && (
              <>
                <Button block loading={creating || checking} disabled={!profile?.verified} onClick={askCreate}>
                  {creating ? 'Creating your listings' : `Create ${plural(validCount)}`}
                </Button>
                {!profile?.verified && <p className="pd-note">You can create these once your account is verified.</p>}
              </>
            )}
          </Card>
        )}

        {results && (
          <Card className="pd-step">
            <h2 className="pd-h2 pd-h2-icon">
              <span className="pd-step-num" aria-hidden="true"><Check size={14} /></span>
              {made === results.length ? `Done: ${plural(made)} created` : `${made} of ${results.length} created`}
            </h2>
            <ul className="pd-results">
              {results.map((o, i) => (
                <li key={i} className={'pd-result ' + (o.ok ? 'is-ok' : 'is-bad')}>
                  {o.ok ? <Check size={14} aria-hidden="true" /> : <AlertTriangle size={14} aria-hidden="true" />}
                  <div>
                    <span className="sr-only">{o.ok ? 'Created: ' : 'Not created: '}</span>
                    {o.ok ? <Link to={'/listing/' + o.id}>{o.address}</Link> : <strong>{o.address}</strong>}
                    {o.message && <div>{o.message}</div>}
                  </div>
                </li>
              ))}
            </ul>
            <Button block onClick={() => navigate(DEST.listings.path)}>See my listings</Button>
          </Card>
        )}
      </div>

      <ConfirmDialog
        open={asking}
        danger={false}
        title={`Create ${plural(validCount)} now?`}
        message={riskReviewed
          ? 'They go live right away, except any Cuna holds for a quick check first. You can edit any of them, or change its status, from your dashboard.'
          : 'They go live right away. You can edit any of them, or change its status, from your dashboard.'}
        confirmLabel={`Create ${plural(validCount)}`}
        onConfirm={createAll}
        onCancel={() => setAsking(false)}
      />
    </div>
  )
}
