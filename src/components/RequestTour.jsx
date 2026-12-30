import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { AlertCircle, CalendarCheck, Check, CheckCircle2, EyeOff, Mail, MessageCircle } from 'lucide-react'
import { APPLICATION_RENTER_ENTRY, getMyApplication, snapshotOf } from '../lib/applications'
import { PHONE_ON, myPhone } from '../lib/phone'
import { tourPhone, tourMoveIn } from '../lib/phoneShare'
import { nyToday } from '../lib/nyTime'
import { inquiryEmailRequest, newInquiryId } from '../lib/inquiryEmail'
import { Button, Chip, Field, IconBadge, Segmented, Sheet, Toggle } from './ui'
import AddToCalendar from './AddToCalendar'
import { icsFileName, tourTimeEvent } from '../lib/calendarFile'
import { SAFETY_LINE } from '../lib/scamWords'
import { ROUTES } from '../lib/nav'
import '../styles/pages/contact.css'

const MAX_TIMES = 3
const TOUR_TYPES = [
  { value: 'in_person', label: 'In person' },
  { value: 'video', label: 'Video chat' },
]

// A failure before anything was saved, in plain words. The database's own
// limit messages are already plain ("Too many requests in the last hour.
// Please try again later.") and are shown as they are; a dropped connection
// or a technical database message gets a plain sentence instead. `retry`
// says whether pressing the button again right away can help.
function plainError(err, what) {
  const raw = String(err?.message || '').replace(/[.\s]+$/, '')
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(raw)) {
    return { text: "Could not reach Cuna. Check your connection and try again. Nothing was sent.", retry: true }
  }
  if (!raw || /violates|row-level|jwt|permission denied|relation|column|syntax|typeerror|pgrst|constraint|could not save/i.test(raw)) {
    return { text: `${what} could not be sent. Try again.`, retry: true }
  }
  return { text: raw + '. Nothing was sent.', retry: !/later|wait/i.test(raw) }
}

// How a chosen time reads on its chip (the same wording the agent gets).
function timeLabel(t) {
  return new Date(t).toLocaleString('en-US', {
    weekday: 'short', month: 'short', day: 'numeric',
    hour: 'numeric', minute: '2-digit',
  })
}

// A datetime-local value ('YYYY-MM-DDTHH:mm', local time) that has gone by.
function isPast(t) {
  return new Date(t).getTime() < Date.now()
}

// Now, in the picker's own form. Local on purpose: toISOString() is UTC.
function localNow() {
  const d = new Date()
  const p = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

// onSent (optional) is called once, as soon as the request row is saved.
// initialMessage (optional) starts the note box with text the person can edit.
export default function RequestTour({ listing, onClose, onSent, initialMessage = '' }) {
  const { user, profile } = useAuth()
  const navigate = useNavigate()
  const [sending, setSending] = useState(false)
  // false: the form. 'sent': saved and emailed. 'saved': the request is saved
  // for the agent but the email did not go out (said plainly, never as a
  // plain success, and without a second send that would save a second row).
  const [sent, setSent] = useState(false)
  const [error, setError] = useState(null)
  // False when the agent's email went out but the renter's own copy did not.
  const [copySent, setCopySent] = useState(true)
  const [tourType, setTourType] = useState('in_person')
  // Times the person has added (each one a chip), and the one still in the
  // picker. Both are datetime-local strings. A filled picker counts even if
  // "Add" was never pressed, so nothing the person entered is dropped.
  const [chosen, setChosen] = useState([])
  const [draft, setDraft] = useState('')
  // True when the picker holds a partial datetime that the browser reports
  // as an empty value (see updateDraft).
  const [draftBad, setDraftBad] = useState(false)
  const draftRef = useRef(null)
  const chipsRef = useRef(null)
  // Set when a time is added or removed, so focus follows (see the effect).
  const refocus = useRef(false)
  // False once the form is gone. In Ask Cuna the card closes this form as
  // soon as the row is saved (onSent), before the email has finished.
  const mounted = useRef(true)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  // A complete time that has already gone by is not offered to the agent.
  const draftPast = Boolean(draft) && !draftBad && isPast(draft)
  const times = [...chosen, ...(draft && !chosen.includes(draft) ? [draft] : [])].slice(0, MAX_TIMES)
  const [message, setMessage] = useState(() => String(initialMessage || '').slice(0, 500))
  const [renterProfile, setRenterProfile] = useState(null)
  const [loadingProfile, setLoadingProfile] = useState(true)
  const [profileError, setProfileError] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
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
    if (!APPLICATION_RENTER_ENTRY) return
    let cancelled = false
    getMyApplication(user.id).then(({ data }) => { if (!cancelled) setApplication(data || null) })
    return () => { cancelled = true }
  }, [user.id])

  // Load the renter's privacy toggles up front so the preview below shows
  // exactly what will be shared: the same object is used to build the payload.
  // reloadKey only re-runs this same read when the person presses "Try again".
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
        setProfileError(Boolean(error))
        setLoadingProfile(false)
      }
    }
    loadRenterProfile()
    return () => { cancelled = true }
  }, [user.id, reloadKey])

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
    // Move-in date: the switch must be on and the date must not have passed
    // (New York's calendar). A past date is left out, as if none were saved.
    const moveIn = tourMoveIn({ showMoveIn: rp.show_move_in, moveInDate: rp.move_in_date, today: nyToday() }).date
    if (moveIn) shared.moveInDate = moveIn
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

  // The privacy summary: one row per thing, read from `shared` (the very
  // object that goes into the payload), so the list cannot say something
  // different from what is sent. Name and email always go. The other four
  // follow the four switches in the profile; show_pets covers both the yes/no
  // and the details. `why` says, in a few words, why a row stays private.
  const rp = renterProfile
  const off = rp ? 'Off in your profile' : profileError ? "Settings didn't load" : 'Not set in your profile'
  let moveInText = null
  // A date-only string through new Date() is read as UTC midnight and shows
  // the previous day in New York; build the date from its parts instead.
  if (shared.moveInDate) {
    const [y, m, d] = String(shared.moveInDate).slice(0, 10).split('-').map(Number)
    moveInText = new Date(y, m - 1, d).toLocaleDateString()
  }
  const privacyRows = [
    { key: 'name', label: 'Name', on: true, value: profile?.name },
    { key: 'email', label: 'Email', on: true, value: profile?.email },
    {
      key: 'phone', label: 'Phone', on: Boolean(shared.renterPhone), value: shared.renterPhone,
      why: rp?.show_phone === true ? (phoneNote ? 'Not included (see below)' : 'No number saved') : off,
    },
    {
      key: 'move_in', label: 'Move-in date', on: Boolean(shared.moveInDate), value: moveInText,
      why: rp?.show_move_in === true ? (tourMoveIn({ showMoveIn: true, moveInDate: rp.move_in_date, today: nyToday() }).past ? 'Saved date has passed' : 'No date saved') : off,
    },
    {
      key: 'pets', label: 'Pets', on: shared.hasPets !== undefined,
      value: shared.hasPets ? 'Has pets' + (shared.petDetails ? ` (${shared.petDetails})` : '') : 'No pets',
      why: off,
    },
    {
      key: 'credit', label: 'Credit score range', on: Boolean(shared.creditScoreRange), value: formatCredit(shared.creditScoreRange),
      why: rp?.show_credit === true ? 'No range saved' : off,
    },
  ]
  const sharedRows = privacyRows.filter(r => r.on)
  const privateRows = privacyRows.filter(r => !r.on)

  // badInput is read EAGERLY here, during the event: ValidityState is a live
  // object, so reading it later (inside a state updater) reads a later state.
  function updateDraft(e) {
    const el = e.target
    const value = el.value
    const bad = el.validity?.badInput === true
    setDraft(value)
    setDraftBad(bad)
  }

  function addTime() {
    if (!draft || draftBad || isPast(draft) || chosen.length >= MAX_TIMES) return
    if (!chosen.includes(draft)) setChosen(prev => [...prev, draft])
    setDraft('')
    refocus.current = true
  }

  function removeTime(t) {
    refocus.current = true
    setChosen(prev => prev.filter(x => x !== t))
  }

  // Adding the third time takes the picker away, and removing a time takes
  // away the button that was pressed. Either way the keyboard would be left
  // on nothing, so move it: to the picker when there is one, otherwise to
  // the last chosen time.
  useEffect(() => {
    if (!refocus.current) return
    refocus.current = false
    if (draftRef.current) draftRef.current.focus()
    else {
      const xs = chipsRef.current?.querySelectorAll('.chip-x')
      xs?.[xs.length - 1]?.focus()
    }
  }, [chosen])

  async function submit() {
    setError(null)
    // Refuse to send rather than quietly dropping a half-entered time and
    // telling the agent no times were offered. The message shows on the field.
    if (draftBad || (draft && isPast(draft))) {
      draftRef.current?.focus()
      return
    }
    // A time that was fine when it was added can pass while the form sits open.
    if (chosen.some(isPast)) {
      setError({ text: 'One of your times has passed. Remove it and pick another.', retry: false })
      return
    }
    // Last line of defence. The callers disable their buttons when poster
    // contact is missing, but this component is rendered from three places, so
    // it refuses here too rather than saving a request api/send-inquiry.js
    // cannot email (it finds no poster) after the renter has filled the form.
    if (!listing?.profiles?.email) {
      setError({ text: 'This Cuna is not taking tour requests.', retry: false })
      return
    }

    // Set once the row is in. From then on a failure is an email failure:
    // the request exists, so the form must not invite a second send.
    let saved = false
    setSending(true)
    try {
      const cleanTimes = times
        .filter(Boolean)
        .map(t => new Date(t).toLocaleString('en-US', {
          weekday: 'short', month: 'short', day: 'numeric',
          hour: 'numeric', minute: '2-digit',
        }))

      // The inquiry row goes in FIRST, so the database rate limit
      // (inquiries_rate_limit, 34-saved-alerts.sql) can refuse it before any
      // email leaves. This reverses the old order (email, then row): the old
      // way could never be limited, and a failed row left the poster with an
      // email and no dashboard entry. Now a refused row means no email, and
      // a failed email leaves a row the poster can still see on the dashboard.
      // The snapshot columns record exactly what was shared at this moment,
      // and they are ALL the agent's email can show: the server builds the
      // email from this row (api/_inquiry.js), not from anything sent below.
      const inquiryId = newInquiryId()
      const insertPayload = {
        id: inquiryId,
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
        ...(APPLICATION_RENTER_ENTRY && shareApplication && application ? {
          shared_application: snapshotOf(application),
          shared_documents: application.documents || [],
        } : {}),
      }
      const { error: dbError } = await supabase
        .from('inquiries').insert(insertPayload)
      if (dbError) throw new Error(dbError.message || 'Could not save your request')
      // The request now exists for the agent, whatever happens to the email.
      saved = true
      onSent?.(listing)

      // The email: the sign-in token and the id of the row just saved, and
      // nothing else. No token (signed out meanwhile) is refused by the server.
      const { data: auth } = await supabase.auth.getSession()
      const resp = await fetch('/api/send-inquiry', inquiryEmailRequest(inquiryId, auth?.session?.access_token))
      if (!resp.ok) throw new Error('Your request was saved for the agent, but the email could not be sent')
      const result = await resp.json().catch(() => ({}))
      if (mounted.current) setCopySent(result?.renterCopy !== false)

      // `held`: the day's email limit was reached, so the agent's email goes
      // out tomorrow. The request is saved and the agent sees it on Cuna
      // now, which is what the "saved" screen says.
      // The done screen's check mark is the only fanfare: no celebration
      // on top of it.
      setSent(result?.held === true ? 'saved' : 'sent')
    } catch (err) {
      console.error('Tour request failed:', err)
      if (saved) setSent('saved')
      else {
        // Nothing was saved and no email left, so sending again is safe.
        setError(plainError(err, 'Your request'))
      }
    } finally {
      setSending(false)
    }
  }

  const sale = listing.listing_type === 'sale'
  const priceText = listing.price ? `$${Number(listing.price).toLocaleString()}${sale ? '' : '/mo'}` : ''
  const docCount = (application?.documents || []).length
  const checking = loadingProfile || phoneRow === undefined

  if (sent) {
    const emailed = sent === 'sent'
    return (
      <>
        <Sheet
          open onClose={onClose} title={emailed ? 'Request sent' : 'Request saved'} hideTitle
          footer={(
            <div className="ct-foot">
              <div className="ct-foot-row">
                {/* The request is listed in the Inbox, above the updates. */}
                <Button variant="secondary" onClick={() => { onClose?.(); navigate(ROUTES.updates) }}>Open Inbox</Button>
                <Button data-autofocus onClick={onClose}>Done</Button>
              </div>
            </div>
          )}
        >
          <div className="ct-done" role="status">
            <IconBadge icon={emailed ? CheckCircle2 : AlertCircle} tone={emailed ? 'good' : 'warm'} />
            <p className="ct-done-title">{emailed ? 'Request sent' : 'Request saved, email not sent'}</p>
            <p className="ct-done-text">
              {emailed
                ? `Sent to the agent for ${listing.address}.`
                : 'Saved. The agent sees it on Cuna, but the email did not go out. No need to resend.'}
            </p>
            <ul className="ct-next">
              {emailed && copySent && <li><Mail size={15} aria-hidden="true" /><span>A copy goes to {profile?.email || 'your email'}.</span></li>}
              <li><MessageCircle size={15} aria-hidden="true" /><span>The agent replies by email{shared.renterPhone ? ' or phone' : ''}.</span></li>
              <li><CalendarCheck size={15} aria-hidden="true" /><span>Nothing is booked until you both agree on a time.</span></li>
            </ul>
            {/* The times asked for, as tentative events the renter can keep.
                Made in the browser; nothing is fetched or stored. */}
            {times.length > 0 && (
              <AddToCalendar
                events={times.map(t => tourTimeEvent(listing, t, window.location.origin))}
                fileName={icsFileName('tour', listing)}
                label="Add to calendar"
              />
            )}
          </div>
        </Sheet>
      </>
    )
  }

  return (
    <Sheet
      open onClose={onClose} title="Request a tour" dismissable={!sending}
      footer={(
        <div className="ct-foot">
          {error && (
            <p className="ct-alert" role="alert">
              <AlertCircle size={16} aria-hidden="true" />
              <span>{error.text}</span>
            </p>
          )}
          <div className="ct-foot-row">
            <Button icon={CalendarCheck} loading={sending} onClick={submit}>
              {sending ? 'Sending…' : error?.retry ? 'Try again' : 'Send request'}
            </Button>
          </div>
        </div>
      )}
    >
      <div className="ct-stack">
        <p className="ct-listing">
          <strong>{listing.address}</strong>{priceText ? ` · ${priceText}` : ''}
        </p>

        <section className="ct-privacy" aria-labelledby="ct-privacy-title" aria-busy={checking ? 'true' : undefined}>
          <h3 className="ct-privacy-title" id="ct-privacy-title">What the agent will see</h3>
          {checking ? (
            <div className="ct-privacy-loading">
              <span className="sr-only">Checking what you share…</span>
              <span className="skeleton ct-bone ct-bone-a" aria-hidden="true" />
              <span className="skeleton ct-bone ct-bone-b" aria-hidden="true" />
              <span className="skeleton ct-bone ct-bone-c" aria-hidden="true" />
            </div>
          ) : (
            <>
              <div>
                <p className="ct-privacy-group">Shared with this agent</p>
                <ul className="ct-privacy-list">
                  {sharedRows.map(r => (
                    <li key={r.key} className="ct-privacy-row is-shared">
                      <Check size={15} aria-hidden="true" />
                      <span><b>{r.label}:</b> {r.value || 'not set'}</span>
                    </li>
                  ))}
                </ul>
              </div>
              {privateRows.length > 0 && (
                <div>
                  <p className="ct-privacy-group">Not shared</p>
                  <ul className="ct-privacy-list">
                    {privateRows.map(r => (
                      <li key={r.key} className="ct-privacy-row is-private">
                        <EyeOff size={15} aria-hidden="true" />
                        <span><b>{r.label}.</b> {r.why}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {phoneNote && <p className="ct-privacy-note">{phoneNote}</p>}
              {profileError ? (
                <div className="ct-inline-retry" role="alert">
                  <p className="ct-privacy-note">
                    Sharing settings didn't load. Only your name and email will go.
                  </p>
                  <Button variant="text" size="sm" onClick={() => { setLoadingProfile(true); setReloadKey(k => k + 1) }}>Try again</Button>
                </div>
              ) : (
                <p className="ct-privacy-note">
                  Set in your profile. The agent replies by email.
                </p>
              )}
            </>
          )}
        </section>

        <div className="ct-group">
          <span className="ct-group-label" aria-hidden="true">Tour type</span>
          <Segmented label="Tour type" block options={TOUR_TYPES} value={tourType} onChange={setTourType} />
        </div>

        <div className="ct-group">
          {chosen.length < MAX_TIMES ? (
            <Field
              label="Times that work for you" optional
              hint={`Up to ${MAX_TIMES}.`}
              error={draftBad ? 'Add the date and the full time, with AM or PM.' : draftPast ? 'Pick a time in the future.' : undefined}
            >
              {(control) => (
                <div className="ct-time-add">
                  <input
                    ref={draftRef} type="datetime-local" className="field-input" value={draft}
                    min={localNow()} onChange={updateDraft} onBlur={updateDraft} {...control}
                  />
                  <Button variant="secondary" onClick={addTime} disabled={!draft || draftBad || draftPast}>Add</Button>
                </div>
              )}
            </Field>
          ) : (
            <>
              <span className="ct-group-label">Times that work for you</span>
              <p className="ct-fine">{MAX_TIMES} is the most. Remove one to pick another.</p>
            </>
          )}
          {chosen.length > 0 && (
            <ul className="ct-chips" aria-label="Times you picked" ref={chipsRef}>
              {chosen.map(t => (
                <li key={t}>
                  <Chip onRemove={() => removeTime(t)} removeLabel={`Remove ${timeLabel(t)}`}>{timeLabel(t)}</Chip>
                </li>
              ))}
            </ul>
          )}
        </div>

        <Field
          as="textarea" label="Message" optional rows={3} inputClassName="ct-textarea"
          placeholder="Anything the agent should know"
          value={message} onChange={e => setMessage(e.target.value)}
        />

        {APPLICATION_RENTER_ENTRY && application && (
          <Toggle
            checked={shareApplication} onChange={setShareApplication}
            label="Share my rental application"
            hint={`Goes to this agent with this request only${docCount ? ` (${docCount} document${docCount === 1 ? '' : 's'})` : ''}.`}
          />
        )}

        <p className="ct-fine">{SAFETY_LINE}</p>
      </div>
    </Sheet>
  )
}
