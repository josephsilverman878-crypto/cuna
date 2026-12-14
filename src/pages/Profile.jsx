import { useState, useEffect, useRef } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import BottomNav from '../components/BottomNav'
import SavedSearchesCard from '../components/SavedSearchesCard'
import AssistantActivity from '../components/AssistantActivity'
import ChatHistoryCard from '../components/chat/ChatHistoryCard'
import MessageEmailsCard from '../components/MessageEmailsCard'
import PhoneCard from '../components/PhoneCard'
import { PHONE_ON } from '../lib/phone'
import toast from 'react-hot-toast'
import { LogOut, Save, ExternalLink, MapPin } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { scanDescription } from '../lib/fairHousing'
import { saveAgentFields } from '../lib/agents'
import { geocodeAddress } from '../lib/geocode'
import { APPLICATIONS_ENABLED } from '../lib/applications'
import { readOptionalPhone, PHONE_MAX_LENGTH } from '../lib/optionalPhone'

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
  // Follow the saved value (first load, after a save) but never overwrite
  // what the person is in the middle of typing.
  const dirty = useRef(false)
  useEffect(() => { if (!dirty.current) setValue(saved) }, [saved])

  async function save() {
    const read = readOptionalPhone(value)
    if (!read.ok) { toast.error(read.message); return }
    setBusy(true)
    try {
      // .select() so a write that changed no row is an error, not a silent
      // "Saved".
      const { data, error } = await supabase.from('profiles')
        .update({ phone: read.value }).eq('id', user.id).select('id')
      if (error) throw error
      if (!data || data.length === 0) throw new Error('Nothing was saved')
      dirty.current = false
      setValue(read.value || '')
      await fetchProfile(user.id)
      toast.success(read.value ? 'Phone saved' : 'Phone removed')
    } catch (err) {
      console.error('Phone save error:', err)
      toast.error('Could not save your phone. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const changed = value.trim() !== saved
  return (
    <div style={{ padding: '8px 0' }}>
      <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
        <label htmlFor="profile-phone" style={{ fontSize: '13px', color: 'var(--warm-gray)', width: '60px', flexShrink: 0 }}>Phone</label>
        <input id="profile-phone" type="tel" autoComplete="tel" placeholder="Optional" maxLength={PHONE_MAX_LENGTH}
          value={value} onChange={e => { dirty.current = true; setValue(e.target.value) }}
          style={{ flex: 1, minWidth: 0 }} />
        <button type="button" className="btn-secondary" onClick={save} disabled={busy || !changed}
          style={{ padding: '8px 14px', fontSize: '13px', flexShrink: 0, opacity: busy || !changed ? 0.5 : 1 }}>
          {busy ? 'Saving...' : 'Save'}
        </button>
      </div>
      <p style={{ fontSize: '12px', color: 'var(--warm-gray)', margin: '6px 0 0', lineHeight: 1.5 }}>
        Optional. {profile?.role === 'renter'
          ? 'An agent sees it only if you turn on "Share my phone number" below.'
          : 'Cuna does not show it on your listings or your agent page. Clear the box and save to remove it.'}
        {changed && !busy && <span role="status" style={{ color: 'var(--terracotta-dark)', fontWeight: 500 }}> Not saved yet: press Save.</span>}
      </p>
    </div>
  )
}

// Module scope on purpose. Declared inside Profile() this was a new component
// type on every render, so React unmounted and remounted all four buttons each
// time `form` changed — which drops rapid clicks and steals focus.
function Toggle({ label, value, onToggle }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 0', borderBottom: '1px solid var(--sand-dark)' }}>
      <span style={{ fontSize: '14px', color: 'var(--charcoal-soft)' }}>{label}</span>
      <button
        onClick={onToggle}
        style={{
          width: '44px', height: '24px', borderRadius: '12px',
          background: value ? 'var(--terracotta)' : 'var(--warm-gray-light)',
          border: 'none', cursor: 'pointer', position: 'relative', transition: 'background 0.2s',
        }}
      >
        <div style={{
          width: '18px', height: '18px', borderRadius: '50%', background: 'white',
          position: 'absolute', top: '3px',
          left: value ? '23px' : '3px',
          transition: 'left 0.2s',
          boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
        }} />
      </button>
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
  const [posterForm, setPosterForm] = useState({
    license_name: '', license_number: '', license_type: '', brokerage_name: '',
  })
  const [form, setForm] = useState({
    move_in_date: '', budget_min: '', budget_max: '',
    bedrooms: '', sqft_min: '', neighborhoods: '',
    credit_score_range: '', has_pets: false, pet_details: '',
    show_phone: false, show_move_in: true, show_pets: true, show_credit: false,
  })

  // Load the renter row exactly ONCE per user. This effect calls setForm(), so
  // every re-run overwrites whatever is on screen — that is how a toggle flipped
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
  // which hands AuthContext a NEW profile object — a real dep change that would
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
    const { data } = await supabase
      .from('renter_profiles')
      .select('*')
      .eq('id', user.id)
      .maybeSingle()
    if (data) {
      // On a slow connection this can resolve after the user has already started
      // typing. Never overwrite unsaved edits.
      if (formDirty.current) return
      setForm({
        move_in_date: data.move_in_date || '',
        budget_min: data.budget_min?.toString() || '',
        budget_max: data.budget_max?.toString() || '',
        bedrooms: data.bedrooms?.toString() || '',
        sqft_min: data.sqft_min?.toString() || '',
        neighborhoods: data.neighborhoods?.join(', ') || '',
        credit_score_range: data.credit_score_range || '',
        has_pets: data.has_pets || false,
        pet_details: data.pet_details || '',
        show_phone: data.show_phone || false,
        show_move_in: data.show_move_in ?? true,
        show_pets: data.show_pets ?? true,
        show_credit: data.show_credit || false,
      })
    }
  }

  function update(field, value) {
    formDirty.current = true
    setForm(f => ({ ...f, [field]: value }))
  }
  function updatePoster(field, value) {
    posterFormDirty.current = true
    setPosterForm(f => ({ ...f, [field]: value }))
  }

  async function savePosterProfile() {
    if (!posterForm.license_name.trim() || !posterForm.license_number.trim() || !posterForm.license_type) {
      toast.error('Licensed name, license number, and license type are required')
      return
    }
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
      toast.success('License details saved — pending review')
    } catch (err) {
      console.error('Poster profile save error:', err)
      toast.error(err.message || 'Failed to save')
    } finally {
      setSavingPoster(false)
    }
  }

  // Agent page text and the owner-verification address. The bio goes through
  // the fair-housing scanner: it describes the service, never the clients.
  async function saveAgentProfile() {
    const scan = scanDescription(agentForm.bio || '')
    if (scan.blocked.length > 0) {
      toast.error('Your bio may violate fair housing law. Describe your service, not the tenants you want.')
      return
    }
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
          toast.error(err.message || 'Could not find that address in New York City')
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
      toast.success('Saved')
    } catch (err) {
      console.error('Agent profile save error:', err)
      toast.error(err.message || 'Failed to save')
    } finally {
      setSavingAgent(false)
    }
  }

  async function saveProfile() {
    setSaving(true)
    try {
      const neighborhoods = form.neighborhoods
        ? form.neighborhoods.split(',').map(n => n.trim()).filter(Boolean)
        : []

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
      toast.success('Profile saved!')
    } catch (err) {
      console.error('Profile save error:', err)
      toast.error(err.message || 'Failed to save')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div style={{ minHeight: '100dvh', background: 'var(--sand)', paddingBottom: '100px' }}>
      <div style={{
        background: 'var(--white)', borderBottom: '1px solid var(--sand-dark)',
        padding: '20px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
      }}>
        <h1 style={{ fontFamily: 'var(--font-display)', fontSize: '28px', fontWeight: 600 }}>Profile</h1>
        <button onClick={signOut} className="btn-ghost" style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--pass-red)', fontSize: '14px' }}>
          <LogOut size={16} /> Sign out
        </button>
      </div>

      <div style={{ maxWidth: '600px', margin: '0 auto', padding: '24px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
        <div className="card">
          <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '20px', marginBottom: '16px' }}>Account</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {[
              { label: 'Name', value: profile?.name },
              { label: 'Email', value: profile?.email },
              { label: 'Role', value: profile?.role === 'renter' ? 'Renter' : 'Landlord / Agent' },
            ].map(({ label, value }) => (
              <div key={label} style={{ display: 'flex', gap: '12px', padding: '8px 0', borderBottom: '1px solid var(--sand-dark)' }}>
                <span style={{ fontSize: '13px', color: 'var(--warm-gray)', width: '60px', flexShrink: 0 }}>{label}</span>
                <span style={{ fontSize: '14px', color: 'var(--charcoal)' }}>{value}</span>
              </div>
            ))}
            {/* With phone verification on, the Phone card below takes over. */}
            {!PHONE_ON && <PhoneField user={user} profile={profile} fetchProfile={fetchProfile} />}
          </div>
        </div>

        {profile?.role === 'poster' && (
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
              <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '20px', margin: 0 }}>License & verification</h2>
              <span style={{
                fontSize: '12px', fontWeight: 600, padding: '4px 10px', borderRadius: '20px',
                background: profile.verified ? 'rgba(74,140,90,0.12)' : 'rgba(155,142,136,0.15)',
                color: profile.verified ? 'var(--like-green)' : 'var(--warm-gray)',
              }}>
                {profile.verified ? '✓ Verified' : 'Pending review'}
              </span>
            </div>
            <p style={{ fontSize: '12px', color: 'var(--warm-gray)', marginBottom: '20px', lineHeight: 1.5 }}>
              To post listings, you must be registered with the New York Department of State,
              Division of Licensing Services. Cuna may request official documents to confirm
              these details.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <label className="label">Full name as licensed *</label>
                <input placeholder="As it appears on your license" value={posterForm.license_name}
                  onChange={e => updatePoster('license_name', e.target.value)} style={{ marginTop: '6px' }} />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label className="label">License number *</label>
                  <input placeholder="10401234567" value={posterForm.license_number}
                    onChange={e => updatePoster('license_number', e.target.value)} style={{ marginTop: '6px' }} />
                </div>
                <div>
                  <label className="label">License type *</label>
                  <select value={posterForm.license_type}
                    onChange={e => updatePoster('license_type', e.target.value)} style={{ marginTop: '6px' }}>
                    <option value="">Select…</option>
                    <option value="salesperson">Salesperson</option>
                    <option value="associate_broker">Associate broker</option>
                    <option value="broker">Broker</option>
                    <option value="owner">Owner (not licensed)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="label">Brokerage</label>
                <input placeholder="Your brokerage name" value={posterForm.brokerage_name}
                  onChange={e => updatePoster('brokerage_name', e.target.value)} style={{ marginTop: '6px' }} />
              </div>

              <button
                className="btn-primary w-full"
                onClick={savePosterProfile}
                style={{ opacity: savingPoster ? 0.7 : 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
                disabled={savingPoster}
              >
                <Save size={16} />
                {savingPoster ? 'Saving...' : 'Save license details'}
              </button>
            </div>
          </div>
        )}

        {profile?.role === 'poster' && (
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', marginBottom: '4px' }}>
              <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '20px', margin: 0 }}>Your public page</h2>
              {profile.verified && (
                <button onClick={() => navigate('/agent/' + user.id)} className="btn-ghost" style={{ fontSize: '12px', padding: '6px 10px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                  View <ExternalLink size={12} />
                </button>
              )}
            </div>
            <p style={{ fontSize: '12px', color: 'var(--warm-gray)', marginBottom: '16px', lineHeight: 1.5 }}>
              Renters see this page from every one of your listings once you are verified: your name, brokerage, license and listings, plus the bio below.
              Describe your service and experience, never the tenants you are looking for.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <label className="label">Bio</label>
                <textarea value={agentForm.bio} maxLength={600} rows={4} placeholder="Fifteen years helping people find homes in Brooklyn and Queens..."
                  onChange={e => { posterFormDirty.current = true; setAgentForm(f => ({ ...f, bio: e.target.value })) }}
                  style={{ marginTop: '6px', width: '100%', resize: 'vertical' }} />
                <div style={{ fontSize: '11px', color: 'var(--warm-gray)', marginTop: '4px' }}>{agentForm.bio.length}/600</div>
                {scanDescription(agentForm.bio || '').blocked.length > 0 && (
                  <div style={{ fontSize: '12px', color: 'var(--pass-red)', marginTop: '4px' }}>
                    This wording may violate fair housing law: {scanDescription(agentForm.bio).blocked.map(h => `"${h.phrase}"`).join(', ')}
                  </div>
                )}
              </div>
              {posterForm.license_type === 'owner' && (
                <div>
                  <label className="label" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}><MapPin size={13} /> Owner verification: the property you own</label>
                  <input placeholder="Street address, e.g. 342 9th Street, Brooklyn" value={agentForm.owner_property_address} maxLength={200}
                    onChange={e => { posterFormDirty.current = true; setAgentForm(f => ({ ...f, owner_property_address: e.target.value })) }} style={{ marginTop: '6px' }} />
                  <div style={{ fontSize: '11px', color: 'var(--warm-gray)', marginTop: '4px', lineHeight: 1.5 }}>
                    Cuna compares this with the recorded owner in NYC property records before approving owner accounts.
                    {agentForm.owner_property_bbl ? ` Tax lot on file: BBL ${agentForm.owner_property_bbl}.` : ''}
                  </div>
                </div>
              )}
              <button className="btn-primary w-full" onClick={saveAgentProfile} disabled={savingAgent}
                style={{ opacity: savingAgent ? 0.7 : 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
                <Save size={16} /> {savingAgent ? 'Saving...' : 'Save page details'}
              </button>
            </div>
          </div>
        )}

        <PhoneCard userId={user?.id} profilePhone={profile?.phone} />
        <MessageEmailsCard userId={user?.id} />

        <ChatHistoryCard />

        {profile?.role === 'renter' && (
          <>
            <SavedSearchesCard userId={user.id} />
            <AssistantActivity />

            {APPLICATIONS_ENABLED && (
              <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
                <div>
                  <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '20px', margin: '0 0 4px' }}>Rental application</h2>
                  <p style={{ fontSize: '12px', color: 'var(--warm-gray)', margin: 0, lineHeight: 1.5 }}>Fill it in once; share it with an agent only when you choose, from a tour request. No application fee.</p>
                </div>
                <button className="btn-secondary" onClick={() => navigate('/application')} style={{ padding: '10px 14px', fontSize: '13px', flexShrink: 0 }}>Open</button>
              </div>
            )}

            <div className="card">
              <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '20px', marginBottom: '4px' }}>Search preferences</h2>
              <p style={{ fontSize: '12px', color: 'var(--warm-gray)', marginBottom: '20px' }}>A starting point for your feed filters the first time you open the feed. Never shown to landlords.</p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label className="label">Budget min ($)</label>
                    <input type="number" min="0" placeholder="2000" value={form.budget_min}
                      onChange={e => update('budget_min', e.target.value)} style={{ marginTop: '6px' }} />
                  </div>
                  <div>
                    <label className="label">Budget max ($)</label>
                    <input type="number" min="0" placeholder="4000" value={form.budget_max}
                      onChange={e => update('budget_max', e.target.value)} style={{ marginTop: '6px' }} />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label className="label">Bedrooms needed</label>
                    <input type="number" min="0" placeholder="2" value={form.bedrooms}
                      onChange={e => update('bedrooms', e.target.value)} style={{ marginTop: '6px' }} />
                  </div>
                  <div>
                    <label className="label">Min sq ft</label>
                    <input type="number" min="0" placeholder="600" value={form.sqft_min}
                      onChange={e => update('sqft_min', e.target.value)} style={{ marginTop: '6px' }} />
                  </div>
                </div>

                <div>
                  <label className="label">Neighborhoods (comma-separated)</label>
                  <input placeholder="Park Slope, Carroll Gardens, Cobble Hill" value={form.neighborhoods}
                    onChange={e => update('neighborhoods', e.target.value)} style={{ marginTop: '6px' }} />
                </div>
              </div>
            </div>

            <div className="card">
              <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '20px', marginBottom: '4px' }}>Optional info</h2>
              <p style={{ fontSize: '12px', color: 'var(--warm-gray)', marginBottom: '20px' }}>Shown to landlords after matching (based on your privacy settings below).</p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div>
                  <label className="label">Target move-in date</label>
                  <input type="date" value={form.move_in_date}
                    onChange={e => update('move_in_date', e.target.value)} style={{ marginTop: '6px' }} />
                </div>

                <div>
                  <label className="label">Credit score range</label>
                  <select value={form.credit_score_range}
                    onChange={e => update('credit_score_range', e.target.value)} style={{ marginTop: '6px' }}>
                    <option value="">Prefer not to say</option>
                    <option value="750_plus">750+ (Excellent)</option>
                    <option value="700_749">700–749 (Good)</option>
                    <option value="650_699">650–699 (Fair)</option>
                    <option value="600_649">600–649 (Below average)</option>
                    <option value="below_600">Below 600</option>
                  </select>
                </div>

                <div>
                  <label className="label">Pets</label>
                  <div style={{ display: 'flex', gap: '12px', marginTop: '8px' }}>
                    {[{ v: false, l: 'No pets' }, { v: true, l: 'I have pets' }].map(({ v, l }) => (
                      <button key={l} type="button" onClick={() => update('has_pets', v)}
                        style={{
                          padding: '8px 16px', borderRadius: '20px', fontSize: '13px',
                          border: `1.5px solid ${form.has_pets === v ? 'var(--terracotta)' : 'var(--warm-gray-light)'}`,
                          background: form.has_pets === v ? 'rgba(196,113,74,0.08)' : 'transparent',
                          color: form.has_pets === v ? 'var(--terracotta)' : 'var(--warm-gray)',
                          cursor: 'pointer',
                        }}>
                        {l}
                      </button>
                    ))}
                  </div>
                  {form.has_pets && (
                    <input placeholder="2 cats, 1 small dog..." value={form.pet_details}
                      onChange={e => update('pet_details', e.target.value)} style={{ marginTop: '10px' }} />
                  )}
                </div>
              </div>
            </div>

            <div className="card">
              <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '20px', marginBottom: '4px' }}>Privacy</h2>
              <p style={{ fontSize: '12px', color: 'var(--warm-gray)', marginBottom: '16px' }}>
                Control what landlords can see after you match. Your name and email are always shared.
              </p>
              <Toggle label="Share my phone number" value={form.show_phone}
                onToggle={() => update('show_phone', !form.show_phone)} />
              {form.show_phone && !profile?.phone && (
                <p style={{ fontSize: '12px', color: 'var(--warm-gray)', margin: '6px 0 0', lineHeight: 1.5 }}>
                  There is no phone on your account yet, so none is shared. Add one under Account above.
                </p>
              )}
              <Toggle label="Share my move-in date" value={form.show_move_in}
                onToggle={() => update('show_move_in', !form.show_move_in)} />
              <Toggle label="Share pet information" value={form.show_pets}
                onToggle={() => update('show_pets', !form.show_pets)} />
              <Toggle label="Share credit score range" value={form.show_credit}
                onToggle={() => update('show_credit', !form.show_credit)} />
            </div>

            <div className="card">
              <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '20px', marginBottom: '4px' }}>Notifications</h2>
              <p style={{ fontSize: '12px', color: 'var(--warm-gray)', marginBottom: '16px', lineHeight: 1.5 }}>
                Whenever a listing you saved changes — status, price, fees, available date, open
                houses or the details — it shows up under the bell, and you get a summary by email
                when something changed, at most twice a day. To stop updates for a listing, unsave it.
                New listings that match a saved search show up under the bell too; to stop those,
                delete the saved search above.
              </p>
            </div>

            <button
              className="btn-primary w-full"
              onClick={saveProfile}
              style={{ opacity: saving ? 0.7 : 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
              disabled={saving}
            >
              <Save size={16} />
              {saving ? 'Saving...' : 'Save profile'}
            </button>
          </>
        )}
      </div>
      <BottomNav />
    </div>
  )
}
