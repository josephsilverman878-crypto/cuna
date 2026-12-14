import { useEffect, useState } from 'react'
import { Footprints, Car, Search } from 'lucide-react'
import { findDestination, commuteTimes, loadDestination, saveDestination, formatMinutes } from '../lib/commute'
import { mapsEnabled } from '../lib/mapbox'
import { Button, Field } from './ui'
import '../styles/pages/listing.css'

// "How long to get to work?" The renter types a destination; walking and
// driving times come from Mapbox. There is no transit time: Mapbox does not
// route public transit (open question for Joseph, NJ-4). The destination is
// remembered in this browser so every listing answers at once.
export default function CommuteCalculator({ lat, lng }) {
  const [text, setText] = useState('')
  const [dest, setDest] = useState(null)
  const [times, setTimes] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const saved = loadDestination()
    if (saved) { setDest(saved); setText(saved.label) }
  }, [])

  useEffect(() => {
    if (!dest || !Number.isFinite(lat) || !Number.isFinite(lng)) { setTimes(null); return }
    let cancelled = false
    setBusy(true)
    commuteTimes([lng, lat], [dest.lng, dest.lat])
      .then(t => { if (!cancelled) setTimes(t) })
      .catch(err => { console.error('Commute times failed:', err); if (!cancelled) setTimes({ walking: null, driving: null }) })
      .finally(() => { if (!cancelled) setBusy(false) })
    return () => { cancelled = true }
  }, [dest, lat, lng])

  async function lookUp(e) {
    e?.preventDefault?.()
    setError('')
    setBusy(true)
    try {
      const d = await findDestination(text)
      setDest(d)
      setText(d.label)
      saveDestination(d)
    } catch (err) {
      setError(err.message || 'We could not find that place. Try a full street address.')
    } finally {
      setBusy(false)
    }
  }

  function clear() {
    setDest(null); setTimes(null); setText(''); saveDestination(null)
  }

  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !mapsEnabled()) return null

  const waiting = busy && !times
  return (
    <div className="ld-block">
      <h3 className="ld-h3">Commute from here</h3>
      <form onSubmit={lookUp}>
        <Field label="Work or school address" hint="Remembered in this browser, so every listing answers at once." error={error}>
          {(control) => (
            <div className="ld-commute-row">
              <input
                {...control}
                className="field-input"
                value={text}
                onChange={e => setText(e.target.value)}
                placeholder="350 5th Ave, New York"
                autoComplete="off"
              />
              <Button type="submit" variant="secondary" icon={Search} loading={busy} disabled={!text.trim()}>Check</Button>
            </div>
          )}
        </Field>
      </form>
      {dest && (
        <div className="ld-commute-result" aria-live="polite">
          <div className="ld-commute-to">
            <span className="ld-fine ld-clip">To {dest.label}</span>
            <Button variant="text" size="sm" onClick={clear}>Clear</Button>
          </div>
          <div className="ld-commute-times">
            <span><Footprints size={15} aria-hidden="true" /><span className="sr-only">Walking: </span>{waiting ? 'Checking…' : formatMinutes(times?.walking?.minutes)}</span>
            <span><Car size={15} aria-hidden="true" /><span className="sr-only">Driving: </span>{waiting ? 'Checking…' : formatMinutes(times?.driving?.minutes)}</span>
          </div>
          <p className="ld-fine">Walking and driving by Mapbox, typical traffic. Subway times are not available yet.</p>
        </div>
      )}
    </div>
  )
}
