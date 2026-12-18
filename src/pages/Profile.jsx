import { useState, useEffect, useRef } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import AssistantActivity from '../components/AssistantActivity'
import ChatHistoryCard from '../components/chat/ChatHistoryCard'
import MessageEmailsCard from '../components/MessageEmailsCard'
import PhoneCard from '../components/PhoneCard'
import DeleteAccountCard from '../components/DeleteAccountCard'
import ShowTipsAgain from '../components/onboarding/ShowTipsAgain'
import { InstallButton } from '../components/InstallPrompt'
import { ACCOUNT_DELETE_ON } from '../lib/deleteAccount'
import { PHONE_ON } from '../lib/phone'
import toast from 'react-hot-toast'
import { AlertCircle, Check, ChevronRight, ExternalLink, FileText, HelpCircle, LogOut, Mail, Shield } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { scanDescription } from '../lib/fairHousing'
import { saveAgentFields } from '../lib/agents'
import { geocodeAddress } from '../lib/geocode'
import { APPLICATIONS_ENABLED, getMyApplication } from '../lib/applications'
import { applicationProgress, applicationProgressText } from '../lib/applicationProgress'
import { cleanNames } from '../lib/neighborhoodPicks'
import NeighborhoodPicker from '../components/NeighborhoodPicker'
import { readOptionalPhone, PHONE_MAX_LENGTH } from '../lib/optionalPhone'
import { ROUTES } from '../lib/nav'
import { PageHeader, useShell } from '../components/shell'
import { Badge, Bone, Button, Card, ConfirmDialog, Field, Segmented, Toggle } from '../components/ui'
import VerifyBanner from '../components/verify/VerifyBanner'
import { VERIFY_ON, useMyVerification } from '../lib/verify'
import { licenseTypeLabel } from '../lib/verifyRules'
import { DRAFT_COPY, bannerFor } from '../lib/verifyCopy'
import { browserStorage, draftSummary } from '../lib/listingDraft'
import '../styles/pages/account.css'

const SAVE_FAILED = "That didn't save. Try again."

// "License and verification" with agent verification on: what New York
// State has for this license, read only, and the banner that leads to
// /get-verified. There are no license fields to edit here; a different
// number is entered on that screen and checked with the State again.
function VerifiedLicenseCard({ profile }) {
  const { v, loaded } = useMyVerification(profile)
  const done = loaded && v?.level >= 2 && v?.state === 'open'
  return (
    <Card className="ac-card">
      <div className="ac-card-head">
        <h2 className="ac-h">License and verification</h2>
        {done && <Badge tone="success" icon={Check}>Verified</Badge>}
      </div>
      {v?.license_tail && (
        <dl className="ac-dl">
          <div className="ac-dl-row"><dt>Name</dt><dd>{v.holder_name}</dd></div>
          <div className="ac-dl-row"><dt>License</dt><dd>{licenseTypeLabel(v.license_type)}, ending {v.license_tail}</dd></div>
          {v.business_name && <div className="ac-dl-row"><dt>Brokerage</dt><dd>{v.business_name}</dd></div>}
        </dl>
      )}
      {v?.license_tail && <p className="ac-sub">This is what New York State lists for your license. It can't be edited here.</p>}
      {done && !v?.license_tail && <p className="ac-sub">A person at Cuna checked your account. You can post listings.</p>}
      {/* One request for the card and its banner. */}
      <VerifyBanner banner={loaded || !profile?.verified ? bannerFor(profile, v) : null} />
    </Card>
  )
}

// The foot of a section: its own Save button, and beside it what happened
// ("Not saved yet", "Saved", or what went wrong).
function SaveRow({ label = 'Save', busy, dirty, saved, error, onSave, disabled }) {
  return (
    <div className="ac-foot">
      <Button variant="secondary" loading={busy} disabled={disabled} onClick={onSave}>{busy ? 'Saving' : label}</Button>
      {error
        ? <span className="field-error" role="alert"><AlertCircle size={14} aria-hidden="true" /><span>{error}</span></span>
        : dirty
          ? <span className="ac-status is-unsaved" role="status">Not saved yet</span>
          : saved
            ? <span className="ac-status is-saved" role="status"><Check size={14} aria-hidden="true" /> Saved</span>
            : null}
    </div>
  )
}

// "Phone (optional)" on the Account card. Sign-up does not ask for a phone, so
// this is the one place a person adds, changes or removes it. It writes only
// profiles.phone, for the signed-in person's own row (the owner's UPDATE grant
// covers that column). Empty saves NULL (allowed since 56-signup-no-phone.sql).
//
// Self-contained on purpose: phone verification replaces this with a verified
// phone card. To remove it, delete this component, its one use below and
// src/lib/optionalPhone.js.
function PhoneField({ user, profile, fetchProfile }) {
  const saved = profile?.phone || ''
  const [value, setValue] = useState(saved)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  // Follow the saved value (first load, after a save) but never overwrite
  // what the person is in the middle of typing.
  const dirty = useRef(false)
  useEffect(() => { if (!dirty.current) setValue(saved) }, [saved])

  async function save() {
    const read = readOptionalPhone(value)
    if (!read.ok) { setError(read.message); return }
    setBusy(true)
    setError('')
    try {
      // .select() so a write that changed no row is an error, not a silent
      // "Saved".
      const { data, error: saveError } = await supabase.from('profiles')
        .update({ phone: read.value }).eq('id', user.id).select('id')
      if (saveError) throw saveError
      if (!data || data.length === 0) throw new Error('Nothing was saved')
      dirty.current = false
      setValue(read.value || '')
      await fetchProfile(user.id)
      setDone(true)
      toast.success(read.value ? 'Phone saved' : 'Phone removed')
    } catch (err) {
      console.error('Phone save error:', err)
      setError("Couldn't save your phone. Try again.")
    } finally {
      setBusy(false)
    }
  }

  const changed = value.trim() !== saved
  return (
    <div className="ac-fields">
      <Field
        label="Phone" optional id="profile-phone" type="tel" autoComplete="tel" maxLength={PHONE_MAX_LENGTH}
        value={value} onChange={e => { dirty.current = true; setDone(false); setError(''); setValue(e.target.value) }}
        error={error}
        hint={profile?.role === 'renter'
          ? 'An agent sees it only if you turn on "Share my phone number".'
          : "Cuna doesn't show it on your listings or your agent page. Clear the box and save to remove it."}
      />
      <SaveRow label="Save phone" busy={busy} dirty={changed} saved={done && !changed} disabled={!changed} onSave={save} />
    </div>
  )
}

export default function Profile() {
  const { user, profile, signOut, fetchProfile } = useAuth()
  // Which user's row has already been loaded into `form`, and whether the user
  // has typed since. Refs rather than state: both are read inside an async
  // callback, so they must reflect the value at call time, not at render time.
  const loadedForUser = useRef(null)
  const formDirty = useRef(false)
  const loadedPosterForUser = useRef(null)
  const posterFormDirty = useRef(false)
  const [saving, setSaving] = useState(false)
  const [savingPoster, setSavingPoster] = useState(false)
  const [savingAgent, setSavingAgent] = useState(false)
  const [agentForm, setAgentForm] = useState({ bio: '', owner_property_address: '', owner_property_bbl: '' })
  const navigate = useNavigate()
  // Signing out removes a draft listing kept on this device (AuthContext), so
  // a person who has one is asked first. Nobody else sees the question.
  const [askSignOut, setAskSignOut] = useState(false)
  const leave = () => (draftSummary(browserStorage(), user?.id) ? setAskSignOut(true) : signOut())
  // What each section's Save row says. The refs above stay the guards; these
  // only drive what is on screen.
  const [renterLoad, setRenterLoad] = useState('loading')   // 'loading' | 'ready' | 'error'
  const [renterUi, setRenterUi] = useState({ dirty: false, saved: false, error: '' })
  const [licenseUi, setLicenseUi] = useState({ dirty: false, saved: false, error: '' })
  const [agentUi, setAgentUi] = useState({ dirty: false, saved: false, error: '' })
  const [licenseErrors, setLicenseErrors] = useState({})
  // The renter's application, read only to say how far along it is.
  // undefined while loading, null when there is none, false when it failed.
  const [application, setApplication] = useState(undefined)
  useEffect(() => {
    if (!APPLICATIONS_ENABLED || profile?.role !== 'renter' || !user?.id) return
    let cancelled = false
    getMyApplication(user.id).then(({ data, error }) => {
      if (cancelled) return
      if (error) { console.error('Application load failed:', error); setApplication(false); return }
      setApplication(data || null)
    })
    return () => { cancelled = true }
  }, [profile?.role, user?.id])
  const [addressError, setAddressError] = useState('')
  const [posterForm, setPosterForm] = useState({
    license_name: '', license_number: '', license_type: '', brokerage_name: '',
  })
  const [form, setForm] = useState({
    move_in_date: '', budget_min: '', budget_max: '',
    bedrooms: '', sqft_min: '', neighborhoods: [],
    credit_score_range: '', has_pets: false, pet_details: '',
    show_phone: false, show_move_in: true, show_pets: true, show_credit: false,
  })

  // Load the renter row exactly ONCE per user. This effect calls setForm(), so
  // every re-run overwrites whatever is on screen. That is how a toggle flipped
  // OFF got written back as true. Narrowing the deps array is NOT sufficient on
  // its own: AuthContext does setProfile(data) with whatever its query returned,
  // so a transient failure makes profile?.role undefined and the next auth event
  // flips it back, which is a real dep change. Guard on identity instead.
  useEffect(() => {
    if (profile?.role !== 'renter' || !user?.id) return
    if (loadedForUser.current === user.id) return
    loadedForUser.current = user.id
    fetchRenterProfile()
  }, [profile?.role, user?.id])

  // Same one-shot guard as the renter form above, for the same reason. This
  // effect calls setPosterForm(), and a token refresh re-fires onAuthStateChange,
  // which hands AuthContext a NEW profile object: a real dep change that would
  // silently overwrite unsaved license edits with the last-saved values. The deps
  // array is not the guard; the refs are.
  useEffect(() => {
    if (profile?.role !== 'poster' || !user?.id) return
    if (loadedPosterForUser.current === user.id) return
    if (posterFormDirty.current) return
    loadedPosterForUser.current = user.id
    setPosterForm({
      license_name: profile.license_name || '',
      license_number: profile.license_number || '',
      license_type: profile.license_type || '',
      brokerage_name: profile.brokerage_name || '',
    })
    setAgentForm({
      bio: profile.bio || '',
      owner_property_address: profile.owner_property_address || '',
      owner_property_bbl: profile.owner_property_bbl || '',
    })
  }, [profile, user?.id])

  async function fetchRenterProfile() {
    setRenterLoad('loading')
    const { data, error } = await supabase
      .from('renter_profiles')
      .select('*')
      .eq('id', user.id)
      .maybeSingle()
    if (error) {
      console.error('Renter profile load error:', error)
      setRenterLoad('error')
      return
    }
    if (data) {
      // On a slow connection this can resolve after the user has already started
      // typing. Never overwrite unsaved edits.
      if (formDirty.current) { setRenterLoad('ready'); return }
      setForm({
        move_in_date: data.move_in_date || '',
        budget_min: data.budget_min?.toString() || '',
        budget_max: data.budget_max?.toString() || '',
        bedrooms: data.bedrooms?.toString() || '',
        sqft_min: data.sqft_min?.toString() || '',
        neighborhoods: Array.isArray(data.neighborhoods) ? data.neighborhoods : [],
        credit_score_range: data.credit_score_range || '',
        has_pets: data.has_pets || false,
        pet_details: data.pet_details || '',
        show_phone: data.show_phone || false,
        show_move_in: data.show_move_in ?? true,
        show_pets: data.show_pets ?? true,
        show_credit: data.show_credit || false,
      })
    }
    setRenterLoad('ready')
  }

  function update(field, value) {
    formDirty.current = true
    setRenterUi({ dirty: true, saved: false, error: '' })
    setForm(f => ({ ...f, [field]: value }))
  }
  function updatePoster(field, value) {
    posterFormDirty.current = true
    setLicenseUi({ dirty: true, saved: false, error: '' })
    if (licenseErrors[field]) setLicenseErrors(e => ({ ...e, [field]: undefined }))
    setPosterForm(f => ({ ...f, [field]: value }))
  }
  function updateAgent(field, value) {
    posterFormDirty.current = true
    setAgentUi({ dirty: true, saved: false, error: '' })
    if (field === 'owner_property_address') setAddressError('')
    setAgentForm(f => ({ ...f, [field]: value }))
  }

  async function savePosterProfile() {
    if (!posterForm.license_name.trim() || !posterForm.license_number.trim() || !posterForm.license_type) {
      setLicenseErrors({
        license_name: posterForm.license_name.trim() ? undefined : 'Enter your name as it appears on your license.',
        license_number: posterForm.license_number.trim() ? undefined : 'Enter your license number.',
        license_type: posterForm.license_type ? undefined : 'Choose your license type.',
      })
      return
    }
    setLicenseErrors({})
    setSavingPoster(true)
    try {
      const { error } = await supabase.from('profiles').update({
        license_name: posterForm.license_name.trim(),
        license_number: posterForm.license_number.trim(),
        license_type: posterForm.license_type,
        brokerage_name: posterForm.brokerage_name.trim() || null,
      }).eq('id', user.id)
      if (error) throw error
      posterFormDirty.current = false
      await fetchProfile(user.id)
      setLicenseUi({ dirty: false, saved: true, error: '' })
      toast.success('License details saved. We will review them.')
    } catch (err) {
      console.error('Poster profile save error:', err)
      setLicenseUi(u => ({ ...u, saved: false, error: SAVE_FAILED }))
    } finally {
      setSavingPoster(false)
    }
  }

  // Agent page text and the owner-verification address. The bio goes through
  // the fair-housing scanner: it describes the service, never the clients.
  async function saveAgentProfile() {
    const scan = scanDescription(agentForm.bio || '', { preferences: false })
    if (scan.blocked.length > 0) {
      setAgentUi(u => ({ ...u, saved: false, error: 'Your bio may break fair housing law. Describe your service, not the tenants you want.' }))
      return
    }
    setAddressError('')
    setSavingAgent(true)
    try {
      let bbl = agentForm.owner_property_bbl
      if (agentForm.owner_property_address.trim()) {
        // The address is turned into a tax lot (BBL) by NYC GeoSearch so the
        // admin page can compare it with the recorded owner in PLUTO.
        try {
          const g = await geocodeAddress({ address: agentForm.owner_property_address, city: '', state: 'NY', zip_code: '' })
          bbl = g.bbl || ''
        } catch (err) {
          setAddressError(err.message || "Couldn't find that address in New York City. Check the street and borough.")
          setSavingAgent(false)
          return
        }
      } else {
        bbl = ''
      }
      const { data, error } = await saveAgentFields(user.id, { ...agentForm, owner_property_bbl: bbl })
      if (error) throw error
      if (!data) throw new Error('Nothing was saved')
      setAgentForm({ bio: data.bio || '', owner_property_address: data.owner_property_address || '', owner_property_bbl: data.owner_property_bbl || '' })
      posterFormDirty.current = false
      await fetchProfile(user.id)
      setAgentUi({ dirty: false, saved: true, error: '' })
      toast.success('Page details saved')
    } catch (err) {
      console.error('Agent profile save error:', err)
      setAgentUi(u => ({ ...u, saved: false, error: SAVE_FAILED }))
    } finally {
      setSavingAgent(false)
    }
  }

  async function saveProfile() {
    setSaving(true)
    try {
      // The same text[] of names as always (the picker writes names from
      // Cuna's list; Browse matches them with idsForNames()).
      const neighborhoods = cleanNames(form.neighborhoods)

      const { error } = await supabase.from('renter_profiles').upsert({
        id: user.id,
        move_in_date: form.move_in_date || null,
        budget_min: form.budget_min ? parseInt(form.budget_min) : null,
        budget_max: form.budget_max ? parseInt(form.budget_max) : null,
        bedrooms: form.bedrooms ? parseInt(form.bedrooms) : null,
        sqft_min: form.sqft_min ? parseInt(form.sqft_min) : null,
        neighborhoods,
        credit_score_range: form.credit_score_range || null,
        has_pets: form.has_pets,
        pet_details: form.pet_details || null,
        show_phone: form.show_phone,
        show_move_in: form.show_move_in,
        show_pets: form.show_pets,
        show_credit: form.show_credit,
        updated_at: new Date().toISOString(),
      })
      if (error) throw error
      formDirty.current = false
      setRenterUi({ dirty: false, saved: true, error: '' })
      toast.success('Profile saved')
    } catch (err) {
      console.error('Profile save error:', err)
      setRenterUi(u => ({ ...u, saved: false, error: SAVE_FAILED }))
    } finally {
      setSaving(false)
    }
  }

  const isRenter = profile?.role === 'renter'
  const { tabs } = useShell()
  const isPoster = profile?.role === 'poster'
  const bioProblems = scanDescription(agentForm.bio || '', { preferences: false }).blocked

  const helpLinks = [
    { to: ROUTES.help, label: 'Help', icon: HelpCircle },
    { to: ROUTES.terms, label: 'Terms of Service', icon: FileText },
    { to: ROUTES.privacy, label: 'Privacy Policy', icon: Shield },
    ...(profile?.is_admin ? [{ to: ROUTES.admin, label: 'Admin', icon: Shield }] : []),
  ]

  const renterSave = (
    <SaveRow busy={saving} dirty={renterUi.dirty} saved={renterUi.saved} error={renterUi.error} onSave={saveProfile} />
  )
  const renterSkeleton = (
    <div className="ac-sk" role="status" aria-label="Loading">
      <Bone height={44} radius={12} />
      <Bone height={44} radius={12} />
      <Bone height={44} radius={12} />
    </div>
  )
  const renterError = (
    <div className="ac-fields" role="alert">
      <p className="ac-sub">Couldn't load this part of your profile. Nothing was changed.</p>
      <div className="ac-foot"><Button variant="secondary" onClick={fetchRenterProfile}>Try again</Button></div>
    </div>
  )

  return (
    <div className="ac-page">
      {/* A renter's phone has no Profile tab (it is the round button at the
          top right of every page), so this page gets a back arrow there. */}
      <PageHeader title="Profile" back={isRenter && tabs} large />

      <div className="ac-body">
        <div className="ac-cols">
          <div className="ac-col">
            <Card className="ac-card">
              <h2 className="ac-h">Account</h2>
              <dl className="ac-dl">
                {[
                  { label: 'Name', value: profile?.name },
                  { label: 'Email', value: profile?.email },
                  // The database role is 'renter' for anyone looking, to rent or to buy.
                  { label: 'Account', value: isRenter ? 'Looking for a home' : 'Landlord or agent' },
                ].map(({ label, value }) => (
                  <div key={label} className="ac-dl-row">
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
              {/* With phone verification on, the Phone card below takes over. */}
              {!PHONE_ON && <PhoneField user={user} profile={profile} fetchProfile={fetchProfile} />}
            </Card>

            <PhoneCard userId={user?.id} profilePhone={profile?.phone} />

            {isRenter && (
              <>
                <Card className="ac-card">
                  <div>
                    <h2 className="ac-h">Search preferences</h2>
                    <p className="ac-sub">Where Browse starts for rentals. Buying? Pick Buy in Browse. Agents and landlords never see these.</p>
                  </div>
                  {renterLoad === 'loading' ? renterSkeleton : renterLoad === 'error' ? renterError : (
                    <>
                      <div className="ac-fields">
                        <div className="ac-row2">
                          <Field label="Lowest monthly rent ($)" type="number" min="0" inputMode="numeric" placeholder="2,000" value={form.budget_min}
                            onChange={e => update('budget_min', e.target.value)} />
                          <Field label="Highest monthly rent ($)" type="number" min="0" inputMode="numeric" placeholder="4,000" value={form.budget_max}
                            onChange={e => update('budget_max', e.target.value)} />
                        </div>
                        <div className="ac-row2">
                          <Field label="Bedrooms" type="number" min="0" inputMode="numeric" placeholder="2" value={form.bedrooms}
                            onChange={e => update('bedrooms', e.target.value)} />
                          <Field label="Smallest size (sq ft)" type="number" min="0" inputMode="numeric" placeholder="600" value={form.sqft_min}
                            onChange={e => update('sqft_min', e.target.value)} />
                        </div>
                        <div>
                          <div className="ac-group-label" aria-hidden="true">Neighborhoods</div>
                          <NeighborhoodPicker value={form.neighborhoods} onChange={v => update('neighborhoods', v)} />
                        </div>
                      </div>
                      {renterSave}
                    </>
                  )}
                </Card>

                <Card className="ac-card">
                  <div>
                    <h2 className="ac-h" data-tip="profile-privacy">Your details and what you share</h2>
                    <p className="ac-sub">
                      All optional. Your name and email always go with a tour request. The switches decide what else goes with it.
                      A request keeps what you shared when you sent it.
                    </p>
                  </div>
                  {renterLoad === 'loading' ? renterSkeleton : renterLoad === 'error' ? renterError : (
                    <>
                      <div className="ac-fields">
                        <Field label="Target move-in date" type="date" value={form.move_in_date}
                          onChange={e => update('move_in_date', e.target.value)} />
                        <Field label="Credit score range" as="select" value={form.credit_score_range}
                          onChange={e => update('credit_score_range', e.target.value)}>
                          <option value="">Prefer not to say</option>
                          <option value="750_plus">750 or more (excellent)</option>
                          <option value="700_749">700 to 749 (good)</option>
                          <option value="650_699">650 to 699 (fair)</option>
                          <option value="600_649">600 to 649 (below average)</option>
                          <option value="below_600">Below 600</option>
                        </Field>
                        <div>
                          <div className="ac-group-label" aria-hidden="true">Pets</div>
                          <Segmented
                            label="Pets" value={form.has_pets ? 'yes' : 'no'} onChange={v => update('has_pets', v === 'yes')}
                            options={[{ value: 'no', label: 'No pets' }, { value: 'yes', label: 'I have pets' }]}
                          />
                        </div>
                        {form.has_pets && (
                          <Field label="About your pets" placeholder="2 cats, 1 small dog" value={form.pet_details}
                            onChange={e => update('pet_details', e.target.value)} />
                        )}
                      </div>

                      <div className="ac-toggles">
                        <Toggle
                          label="Share my phone number" checked={form.show_phone} onChange={v => update('show_phone', v)}
                          hint={PHONE_ON
                            ? 'Adds your verified phone number to your tour requests.'
                            : 'Adds your phone number to your tour requests.'}
                        />
                        <Toggle
                          label="Share my move-in date" checked={form.show_move_in} onChange={v => update('show_move_in', v)}
                          hint="Adds your target move-in date."
                        />
                        <Toggle
                          label="Share pet information" checked={form.show_pets} onChange={v => update('show_pets', v)}
                          hint="Adds whether you have pets, and what you wrote about them."
                        />
                        <Toggle
                          label="Share credit score range" checked={form.show_credit} onChange={v => update('show_credit', v)}
                          hint="Adds the range you picked. Never a score or a report."
                        />
                      </div>
                      {form.show_phone && !PHONE_ON && !profile?.phone && (
                        <p className="ac-hint-box">
                          There is no phone on your account yet, so none is shared. Add one under Account.
                        </p>
                      )}
                      {form.show_phone && PHONE_ON && (
                        <p className="ac-sub">Only a verified number is shared. You can check yours under Phone number.</p>
                      )}
                      {renterSave}
                    </>
                  )}
                </Card>
              </>
            )}

            {isPoster && (
              <>
                {VERIFY_ON && <VerifiedLicenseCard profile={profile} />}
                {!VERIFY_ON && (
                <Card className="ac-card">
                  <div>
                    <div className="ac-card-head">
                      <h2 className="ac-h">License and verification</h2>
                      {profile.verified
                        ? <Badge tone="success" icon={Check}>Verified</Badge>
                        : <Badge tone="warning">Pending review</Badge>}
                    </div>
                    <p className="ac-sub">
                      {profile.verified
                        ? 'You are verified and can post listings.'
                        : 'You can post listings once we have reviewed these details.'}
                      {' '}To post, you must be registered with the New York Department of State,
                      Division of Licensing Services. Cuna may ask for official documents.
                    </p>
                  </div>

                  <div className="ac-fields">
                    <Field label="Full name as licensed" placeholder="As it appears on your license" value={posterForm.license_name}
                      onChange={e => updatePoster('license_name', e.target.value)} error={licenseErrors.license_name} />
                    <div className="ac-row2">
                      <Field label="License number" placeholder="10401234567" value={posterForm.license_number}
                        onChange={e => updatePoster('license_number', e.target.value)} error={licenseErrors.license_number} />
                      <Field label="License type" as="select" value={posterForm.license_type}
                        onChange={e => updatePoster('license_type', e.target.value)} error={licenseErrors.license_type}>
                        <option value="">Select one</option>
                        <option value="salesperson">Salesperson</option>
                        <option value="associate_broker">Associate broker</option>
                        <option value="broker">Broker</option>
                        <option value="owner">Owner (not licensed)</option>
                      </Field>
                    </div>
                    <Field label="Brokerage" optional placeholder="Your brokerage name" value={posterForm.brokerage_name}
                      onChange={e => updatePoster('brokerage_name', e.target.value)} />
                  </div>
                  <SaveRow label="Save license details" busy={savingPoster} dirty={licenseUi.dirty} saved={licenseUi.saved} error={licenseUi.error} onSave={savePosterProfile} />
                </Card>
                )}

                <Card className="ac-card">
                  <div>
                    <div className="ac-card-head">
                      <h2 className="ac-h">Your public page</h2>
                      {profile.verified && (
                        <Button variant="text" size="sm" iconRight={ExternalLink} onClick={() => navigate('/agent/' + user.id)}>View page</Button>
                      )}
                    </div>
                    <p className="ac-sub">
                      Once you're verified, renters reach this page from each of your listings: your name, brokerage, license and listings, plus the bio below.
                      Describe your service and experience, never the tenants you're looking for.
                    </p>
                  </div>
                  <div className="ac-fields">
                    <Field
                      label="Bio" optional as="textarea" rows={4} maxLength={600} value={agentForm.bio}
                      placeholder="Fifteen years helping people find homes in Brooklyn and Queens"
                      onChange={e => updateAgent('bio', e.target.value)}
                      hint={`${agentForm.bio.length} of 600 characters`}
                      error={bioProblems.length > 0 ? `This wording may break fair housing law: ${bioProblems.map(h => `"${h.phrase}"`).join(', ')}` : undefined}
                    />
                    {posterForm.license_type === 'owner' && (
                      <Field
                        label="The property you own" maxLength={200} value={agentForm.owner_property_address}
                        placeholder="Street address, for example 342 9th Street, Brooklyn"
                        onChange={e => updateAgent('owner_property_address', e.target.value)}
                        error={addressError}
                        hint={'For owner verification. Cuna compares this with the recorded owner in NYC property records before approving owner accounts.'
                          + (agentForm.owner_property_bbl ? ` Tax lot on file: BBL ${agentForm.owner_property_bbl}.` : '')}
                      />
                    )}
                  </div>
                  <SaveRow label="Save page details" busy={savingAgent} dirty={agentUi.dirty} saved={agentUi.saved} error={agentUi.error} onSave={saveAgentProfile} />
                </Card>
              </>
            )}
          </div>

          <div className="ac-col">
            <MessageEmailsCard userId={user?.id} />

            {isRenter && (
              <Card className="ac-card">
                <div>
                  <h2 className="ac-h">Updates on saved homes</h2>
                  <p className="ac-sub">
                    Changes to homes you saved, and new matches for your saved searches, show up in Updates. We email a summary at most twice a day.
                  </p>
                </div>
                <div className="ac-links-row">
                  <Link className="btn-text btn-sm" to={ROUTES.updates}>Open Updates</Link>
                  <Link className="btn-text btn-sm" to={ROUTES.saved}>Open Saved</Link>
                </div>
              </Card>
            )}

            {isRenter && APPLICATIONS_ENABLED && (
              <Card className="ac-card">
                <div>
                  <h2 className="ac-h">Rental application</h2>
                  <p className="ac-sub">Fill it in once. Share it with an agent only when you choose, from a tour request. No application fee.</p>
                </div>
                {application !== undefined && application !== false && (
                  <div className="ap-progress">
                    <div className="ap-progress-line">
                      <strong id="ac-app-progress">{applicationProgressText(application)}</strong>
                    </div>
                    <div
                      className="ap-bar" role="progressbar" aria-labelledby="ac-app-progress"
                      aria-valuemin={0} aria-valuemax={applicationProgress(application).total} aria-valuenow={applicationProgress(application).done}
                    >
                      {/* The bar's width is the progress itself. */}
                      <div className="ap-bar-fill" style={{ width: applicationProgress(application).percent + '%' }} />
                    </div>
                  </div>
                )}
                <div className="ac-foot">
                  <Button variant="secondary" iconRight={ChevronRight} onClick={() => navigate('/application')}>Open my application</Button>
                </div>
              </Card>
            )}

            {/* Saved searches live in Saved. This card stays: it is the one
                place to delete every chat at once, which Privacy promises. */}
            <ChatHistoryCard />
            {isRenter && <AssistantActivity />}

            <Card className="ac-card">
              <h2 className="ac-h">Help and legal</h2>
              <ul className="ac-links">
                {helpLinks.map(({ to, label, icon: Icon }) => (
                  <li key={to}>
                    <Link to={to}><Icon size={18} aria-hidden="true" /><span>{label}</span><ChevronRight size={18} aria-hidden="true" /></Link>
                  </li>
                ))}
                <li>
                  <a href="mailto:hello@hellocuna.com"><Mail size={18} aria-hidden="true" /><span>Email us at hello@hellocuna.com</span><ChevronRight size={18} aria-hidden="true" /></a>
                </li>
              </ul>
            </Card>
          </div>
        </div>

        <div className="ac-end">
          <Button variant="secondary" icon={LogOut} onClick={leave}>Sign out</Button>
          <ConfirmDialog open={askSignOut} title={DRAFT_COPY.signOutTitle} message={DRAFT_COPY.signOutText}
            confirmLabel={DRAFT_COPY.signOutConfirm} cancelLabel={DRAFT_COPY.signOutCancel} danger={false}
            onConfirm={() => { setAskSignOut(false); signOut() }} onCancel={() => setAskSignOut(false)} />

          {/* After Sign out, in this order and nowhere else on this page. The
              tips row and the install button render nothing when they have
              nothing to offer. Delete my account is always last, and only
              shows once VITE_ACCOUNT_DELETE_ENABLED is on (58-delete-account.sql
              must be applied first). */}
          <ShowTipsAgain />
          <Link className="btn-text" to={ROUTES.whatCunaDoes}>What can Cuna do?</Link>
          <InstallButton />
          {ACCOUNT_DELETE_ON && <DeleteAccountCard />}
        </div>
      </div>
    </div>
  )
}
