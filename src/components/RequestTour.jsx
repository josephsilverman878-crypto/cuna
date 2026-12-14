import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import toast from 'react-hot-toast'
import { X, CalendarCheck } from 'lucide-react'
import { APPLICATIONS_ENABLED, getMyApplication, snapshotOf } from '../lib/applications'
import { IconBadge } from './EmptyState'
import { PHONE_ON, myPhone } from '../lib/phone'
import { tourPhone } from '../lib/phoneShare'
import { CheckCircle2 as CheckCircle2BadgeIcon } from 'lucide-react'

// onSent (optional) is called once, as soon as the request row is saved.
// initialMessage (optional) starts the note box with text the person can edit.
export default function RequestTour({ listing, onClose, onSent, initialMessage = '' }) {
  const { user, profile } = useAuth()
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [tourType, setTourType] = useState('in_person')
  const [times, setTimes] = useState([''])
  // Parallel to `times`. True where the input holds a partial datetime that the
  // browser reports as an empty value — see updateTime.
  const [timeErrors, setTimeErrors] = useState([false])
  const [message, setMessage] = useState(() => String(initialMessage || '').slice(0, 500))
  const [renterProfile, setRenterProfile] = useState(null)
  const [loadingProfile, setLoadingProfile] = useState(true)
  // With phone verification on, a tour request carries the renter's phone
  // only when that number is verified (phone_numbers, the renter's own row).
  // undefined while loading: nothing is shared until it is known.
  const [phoneRow, setPhoneRow] = useState(PHONE_ON ? undefined : null)
  useEffect(() => {
    if (!PHONE_ON) return
    let cancelled = false
    myPhone(user.id).then(({ phone, error }) => {
      if (error) console.error('Phone number fetch failed:', error)
      if (!cancelled) setPhoneRow(phone || null)
    })
    return () => { cancelled = true }
  }, [user.id])
  // The renter's saved rental application (wave 5). Shared only when the
  // box below is ticked, as a snapshot on this one inquiry.
  const [application, setApplication] = useState(null)
  const [shareApplication, setShareApplication] = useState(false)

  useEffect(() => {
    if (!APPLICATIONS_ENABLED) return
    let cancelled = false
    getMyApplication(user.id).then(({ data }) => { if (!cancelled) setApplication(data || null) })
    return () => { cancelled = true }
  }, [user.id])

  // Load the renter's privacy toggles up front so the preview below shows
  // exactly what will be shared — the same object is used to build the payload.
  useEffect(() => {
    let cancelled = false
    async function loadRenterProfile() {
      const { data, error } = await supabase
        .from('renter_profiles')
        .select('move_in_date, has_pets, pet_details, credit_score_range, show_phone, show_move_in, show_pets, show_credit')
        .eq('id', user.id)
        .maybeSingle()
      if (error) console.error('Renter profile fetch failed:', error)
      if (!cancelled) {
        setRenterProfile(data || null)
        setLoadingProfile(false)
      }
    }
    loadRenterProfile()
    return () => { cancelled = true }
  }, [user.id])

  // Only fields whose matching toggle is ON. Absent toggles share nothing.
  // If the profile row is missing entirely, nothing optional is shared.
  // Toggles are compared with === true on purpose: a NULL column or any
  // non-boolean value must fail closed rather than fall through a truthy check.
  function buildSharedDetails() {
    const rp = renterProfile
    const shared = {}
    if (!rp) return shared
    // Phone: the switch must be on and, with phone verification on, the
    // number must be verified. Otherwise it is left out (tourPhone()).
    const tp = tourPhone({ verifyOn: PHONE_ON, showPhone: rp.show_phone, profilePhone: profile?.phone, phoneRow })
    if (tp.phone) shared.renterPhone = tp.phone
    if (rp.show_move_in === true && rp.move_in_date) shared.moveInDate = rp.move_in_date
    if (rp.show_pets === true) {
      shared.hasPets = !!rp.has_pets
      if (rp.has_pets && rp.pet_details) shared.petDetails = rp.pet_details
    }
    if (rp.show_credit === true && rp.credit_score_range) shared.creditScoreRange = rp.credit_score_range
    return shared
  }

  const shared = buildSharedDetails()
  // Why the phone was left out, shown on the form (null when it was not).
  const phoneNote = renterProfile && phoneRow !== undefined
    ? tourPhone({ verifyOn: PHONE_ON, showPhone: renterProfile.show_phone, profilePhone: profile?.phone, phoneRow }).note
    : null

  function formatCredit(range) {
    return range ? range.replace('_', '-') : ''
  }

  // Human-readable list of the optional items being shared, for the preview.
  const sharedLabels = []
  if (shared.renterPhone) sharedLabels.push('Phone: ' + shared.renterPhone)
  // A date-only string through new Date() is read as UTC midnight and shows
  // the previous day in New York; build the date from its parts instead.
  if (shared.moveInDate) {
    const [y, m, d] = String(shared.moveInDate).slice(0, 10).split('-').map(Number)
    sharedLabels.push('Move-in: ' + new Date(y, m - 1, d).toLocaleDateString())
  }
  if (shared.hasPets !== undefined) {
    sharedLabels.push(shared.hasPets
      ? 'Pets: has pets' + (shared.petDetails ? ` (${shared.petDetails})` : '')
      : 'Pets: no pets')
  }
  if (shared.creditScoreRange) sharedLabels.push('Credit: ' + formatCredit(shared.creditScoreRange))

  // badInput is read EAGERLY here. It previously sat inside the setTimeErrors
  // updater, which React defers to render time — and ValidityState is a live
  // object, so that read happened after the event rather than during it.
  function updateTime(i, e) {
    const el = e.target
    const value = el.value
    const bad = el.validity?.badInput === true
    setTimes(prev => prev.map((t, idx) => idx === i ? value : t))
    setTimeErrors(prev => prev.map((b, idx) => idx === i ? bad : b))
  }

  function addTime() {
    if (times.length >= 3) return
    setTimes(prev => [...prev, ''])
    setTimeErrors(prev => [...prev, false])
  }

  function removeTime(i) {
    setTimes(prev => prev.filter((_, idx) => idx !== i))
    setTimeErrors(prev => prev.filter((_, idx) => idx !== i))
  }

  async function submit() {
    // Refuse to send rather than quietly dropping a half-entered time and
    // telling the agent no times were offered.
    if (timeErrors.some(Boolean)) {
      toast.error('One of your preferred times is incomplete')
      return
    }
    // Last line of defence. The callers disable their buttons when poster
    // contact is missing, but this component is rendered from three places, so
    // it refuses here too rather than sending a payload api/send-inquiry.js
    // will reject with a 400 after the renter has filled the form.
    if (!listing?.profiles?.email) {
      toast.error('This listing is no longer accepting tour requests')
      return
    }

    setSending(true)
    try {
      const cleanTimes = times
        .filter(Boolean)
        .map(t => new Date(t).toLocaleString('en-US', {
          weekday: 'short', month: 'short', day: 'numeric',
          hour: 'numeric', minute: '2-digit',
        }))

      const emailPayload = {
        listingAddress: listing.address,
        listingPrice: listing.price,
        posterName: listing.profiles?.name,
        posterEmail: listing.profiles?.email,
        renterName: profile?.name,
        renterEmail: profile?.email,
        listingUrl: window.location.origin + '/listing/' + listing.id,
        tourType,
        times: cleanTimes,
        message: message.trim(),
        // Only toggled-on fields; renterPhone is included here or not at all.
        ...shared,
        // A yes/no only: the application itself never goes by email.
        applicationShared: Boolean(APPLICATIONS_ENABLED && shareApplication && application),
      }

      // The inquiry row goes in FIRST, so the database rate limit
      // (inquiries_rate_limit, 34-saved-alerts.sql) can refuse it before any
      // email leaves. This reverses the old order (email, then row): the old
      // way could never be limited, and a failed row left the poster with an
      // email and no dashboard entry. Now a refused row means no email, and
      // a failed email leaves a row the poster can still see on the dashboard.
      // The snapshot columns record exactly what was shared at this moment.
      const insertPayload = {
        listing_id: listing.id,
        renter_id: user.id,
        poster_id: listing.poster_id,
        kind: 'tour',
        tour_type: tourType,
        preferred_times: cleanTimes,
        message: message.trim() || null,
        shared_phone: shared.renterPhone || null,
        shared_move_in_date: shared.moveInDate || null,
        shared_has_pets: shared.hasPets !== undefined ? shared.hasPets : null,
        shared_pet_details: shared.petDetails || null,
        shared_credit_score_range: shared.creditScoreRange || null,
        // The application travels only on this request, as a copy, and only
        // when the renter ticked the box. The poster then sees it in their
        // inbox and may open the listed documents; nothing else is shared.
        ...(APPLICATIONS_ENABLED && shareApplication && application ? {
          shared_application: snapshotOf(application),
          shared_documents: application.documents || [],
        } : {}),
      }
      const { error: dbError } = await supabase
        .from('inquiries').insert(insertPayload)
      if (dbError) throw new Error(dbError.message || 'Could not save your request')
      // The request now exists for the agent, whatever happens to the email.
      onSent?.(listing)

      const resp = await fetch('/api/send-inquiry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(emailPayload),
      })
      if (!resp.ok) throw new Error('Your request was saved for the agent, but the email could not be sent')

      setSent(true)
    } catch (err) {
      console.error('Tour request failed:', err)
      toast.error(err.message || 'Could not send request')
    } finally {
      setSending(false)
    }
  }

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        zIndex: 300, padding: '24px',
      }}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          background: 'var(--white)', borderRadius: '24px',
          width: '100%', maxWidth: '440px', maxHeight: '85dvh', overflowY: 'auto',
          padding: '24px',
        }}
      >
        {sent ? (
          <div style={{ textAlign: 'center', padding: '20px 0' }}>
            <IconBadge icon={CheckCircle2BadgeIcon} tone="good" style={{ marginBottom: '12px' }} />
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '22px', marginBottom: '10px' }}>
              Request sent
            </h2>
            <p style={{ fontSize: '14px', color: 'var(--warm-gray)', lineHeight: 1.6, marginBottom: '20px' }}>
              Your tour request for {listing.address} is on its way.
              Look for a confirmation email — the agent will reply to you directly.
            </p>
            <button className="btn-primary w-full" onClick={onClose}>Done</button>
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '4px' }}>
              <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '22px', fontWeight: 600, margin: 0 }}>
                Request a tour
              </h2>
              <button onClick={onClose} style={{
                background: 'var(--sand)', border: 'none', borderRadius: '50%',
                width: '32px', height: '32px', display: 'flex', alignItems: 'center', justifyContent: 'center',
                cursor: 'pointer', flexShrink: 0,
              }}>
                <X size={16} />
              </button>
            </div>
            <p style={{ fontSize: '13px', color: 'var(--warm-gray)', marginBottom: '20px' }}>
              {listing.address} · ${listing.price?.toLocaleString()}/mo
            </p>

            <div style={{
              background: 'var(--sand)', borderRadius: '10px', padding: '12px 14px', marginBottom: '20px',
            }}>
              <p style={{ fontSize: '12px', color: 'var(--warm-gray)', margin: 0, lineHeight: 1.5 }}>
                Sent as <strong>{profile?.name}</strong> ({profile?.email}).
                The agent will reply to your email.
              </p>

              {loadingProfile || phoneRow === undefined ? (
                <p style={{ fontSize: '12px', color: 'var(--warm-gray)', margin: '10px 0 0' }}>
                  Checking what you're sharing…
                </p>
              ) : (
                <>
                  <p style={{
                    fontSize: '11px', fontWeight: 700, color: 'var(--charcoal)',
                    textTransform: 'uppercase', letterSpacing: '0.5px', margin: '12px 0 6px',
                  }}>
                    Also shared with this agent
                  </p>
                  {sharedLabels.length > 0 ? (
                    <ul style={{ margin: 0, paddingLeft: '18px' }}>
                      {sharedLabels.map(label => (
                        <li key={label} style={{ fontSize: '12px', color: 'var(--charcoal-soft)', lineHeight: 1.6 }}>
                          {label}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p style={{ fontSize: '12px', color: 'var(--warm-gray)', margin: 0, lineHeight: 1.5 }}>
                      Nothing else — only your name and email.
                    </p>
                  )}
                  {phoneNote && (
                    <p style={{ fontSize: '12px', color: 'var(--charcoal-soft)', margin: '8px 0 0', lineHeight: 1.5 }}>
                      {phoneNote}
                    </p>
                  )}
                  <p style={{ fontSize: '11px', color: 'var(--warm-gray)', margin: '8px 0 0', lineHeight: 1.5 }}>
                    Controlled by the sharing toggles in your profile.
                  </p>
                </>
              )}
            </div>

            <label className="label">Tour type</label>
            <div style={{ display: 'flex', gap: '10px', margin: '8px 0 20px' }}>
              {[
                { v: 'in_person', l: 'In person' },
                { v: 'video', l: 'Video chat' },
              ].map(({ v, l }) => (
                <button key={v} type="button" onClick={() => setTourType(v)}
                  style={{
                    flex: 1, padding: '10px', borderRadius: '10px', fontSize: '14px', fontWeight: 600,
                    border: `2px solid ${tourType === v ? 'var(--terracotta)' : 'var(--sand-dark)'}`,
                    background: tourType === v ? 'rgba(180,74,54,0.08)' : 'var(--white)',
                    color: tourType === v ? 'var(--terracotta)' : 'var(--warm-gray)',
                    cursor: 'pointer',
                  }}>
                  {l}
                </button>
              ))}
            </div>

            <label className="label">Preferred times (optional, up to 3)</label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', margin: '8px 0 6px' }}>
              {times.map((t, i) => (
                <div key={i}>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <input type="datetime-local" value={t}
                      onChange={e => updateTime(i, e)}
                      onBlur={e => updateTime(i, e)}
                      style={{ flex: 1, border: timeErrors[i] ? '1.5px solid var(--pass-red)' : undefined }} />
                    {times.length > 1 && (
                      <button type="button" onClick={() => removeTime(i)} style={{
                        background: 'none', border: 'none', cursor: 'pointer', color: 'var(--warm-gray)', display: 'flex',
                      }}>
                        <X size={16} />
                      </button>
                    )}
                  </div>
                  {timeErrors[i] && (
                    <p style={{ fontSize: '12px', color: 'var(--pass-red)', margin: '6px 0 0' }}>
                      Incomplete — fill in the date and the full time, including AM/PM.
                    </p>
                  )}
                </div>
              ))}
            </div>
            {times.length < 3 && (
              <button type="button" onClick={addTime} style={{
                background: 'none', border: 'none', cursor: 'pointer',
                color: 'var(--terracotta)', fontSize: '13px', fontWeight: 600, padding: 0, marginBottom: '14px',
              }}>
                + Add another time
              </button>
            )}

            <label className="label">Message (optional)</label>
            <textarea rows={3} placeholder="Anything the agent should know…"
              value={message} onChange={e => setMessage(e.target.value)}
              style={{ marginTop: '8px', marginBottom: '20px', resize: 'vertical', width: '100%' }} />

            {APPLICATIONS_ENABLED && application && (

              <label style={{ display: 'flex', gap: '10px', alignItems: 'flex-start', fontSize: '13px', lineHeight: 1.5, padding: '10px 12px', background: 'var(--sand)', borderRadius: '10px', marginBottom: '12px', cursor: 'pointer' }}>

                <input type="checkbox" checked={shareApplication} onChange={e => setShareApplication(e.target.checked)} style={{ marginTop: '3px' }} />

                <span>Share my rental application with this agent{(application.documents || []).length ? ` (${(application.documents || []).length} document${(application.documents || []).length === 1 ? '' : 's'})` : ''}. A copy goes with this request only.</span>

              </label>

            )}

            <button
              className="btn-primary w-full"
              onClick={submit}
              disabled={sending}
              style={{
                opacity: sending ? 0.7 : 1,
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
              }}
            >
              <CalendarCheck size={16} />
              {sending ? 'Sending…' : 'Send request'}
            </button>
          </>
        )}
      </div>
    </div>
  )
}
