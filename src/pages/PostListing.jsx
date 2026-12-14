import { useState, useRef, useEffect } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { buildFill } from '../lib/fillFromNotes'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import BottomNav from '../components/BottomNav'
import { scanDescription } from '../lib/fairHousing'
import DraftDescription from '../components/DraftDescription'
import FillFromNotes from '../components/FillFromNotes'
import ListingCheckup from '../components/ListingCheckup'
import { validateListing } from '../lib/listingQuality'
import { isDuplicateAddressError, DUPLICATE_ADDRESS_MESSAGE } from '../lib/flags'
import { PETS_POLICY_OPTIONS, PETS_POLICY_NOTE, petsPolicyLabel } from '../lib/petsPolicy'
import LocationCheck from '../components/LocationCheck'
import { geocodeColumns } from '../lib/geocode'
import { netEffective } from '../lib/netEffective'
import { embedUrl } from '../components/ListingMedia'
import SaleFinancialsFields, { saleColumns } from '../components/SaleFinancialsFields'
import { LISTING_TYPES, propertyTypeLabel } from '../lib/listingTypes'
import toast from 'react-hot-toast'
import { POSTER_PHONE_REQUIRED, myPhone } from '../lib/phone'
import { posterMayPublish } from '../lib/phoneShare'
import { Loader, ChevronLeft, X, Upload, ChevronRight, AlertTriangle } from 'lucide-react'
import { IconBadge } from '../components/EmptyState'
import { Clock as ClockBadgeIcon } from 'lucide-react'

const TABS = ['Details', 'Costs & Fees', 'Amenities', 'Photos', 'Review']

const EMPTY_FORM = {
  source_url: '', source_platform: 'manual',
  address: '', city: '', state: 'NY', neighborhood: '', zip_code: '',
  price: '', bedrooms: '', bathrooms: '', sqft: '',
  description: '', available_date: '',
  // costs & fees
  security_deposit: '', application_fee: '', move_in_fee: '', other_fees: [],
  // rent or sale; the sale fields are used only when listing_type = 'sale'
  listing_type: 'rent', property_type: '',
  common_charges: '', maintenance: '', monthly_taxes: '', tax_deductible_pct: '', financing_allowed_pct: '',
  // lease terms (net effective rent = price x (term - free) / term)
  months_free: '', lease_term_months: '12',
  // media links (embedded, never hosted)
  video_url: '', tour_3d_url: '',
  // pets policy: 'allowed' | 'cats_only' | 'none'
  pets_policy: '',
  // amenities as booleans
  doorman: false, elevator: false, gym: false, laundry: false,
  dishwasher: false, hardwood: false, roof_deck: false,
  central_air: false, washer_dryer: false, parking: false, storage: false,
}

export default function PostListing() {
  const { user, profile } = useAuth()
  const navigate = useNavigate()
  const [tab, setTab] = useState(0)
  const [form, setForm] = useState(EMPTY_FORM)
  const [submitting, setSubmitting] = useState(false)
  const [uploadProgress, setUploadProgress] = useState('')
  const [photos, setPhotos] = useState([])
  const [floorPlans, setFloorPlans] = useState([])
  const [dragging, setDragging] = useState(false)
  const [fhAck, setFhAck] = useState(false)
  // Fields "Fill from notes" filled and the poster has not checked yet.
  // They are outlined in the form; editing a field clears its outline.
  const [filled, setFilled] = useState({})
  // The map point for the typed address (LocationCheck). Null until the
  // address is found; the neighborhood comes from it, never from typing.
  const [geo, setGeo] = useState(null)
  const fileInputRef = useRef()
  const planInputRef = useRef()

  const fhScan = scanDescription(form.description)
  const neighborhoodName = geo?.neighborhoodName || (geo ? '' : form.neighborhood)

  function clearFilled(field) {
    setFilled(m => (m[field] ? { ...m, [field]: false } : m))
  }

  function update(field, value) {
    setForm(f => ({ ...f, [field]: value }))
    clearFilled(field)
  }

  function toggleAmenity(key) {
    setForm(f => ({ ...f, [key]: !f[key] }))
    clearFilled(key)
  }

  // Fill from notes: fills the form only. Nothing is saved until Post listing.
  function applyFill(patch, keys) {
    setForm(f => ({ ...f, ...patch }))
    setFilled(Object.fromEntries(keys.map(k => [k, true])))
  }

  // Opened from Ask Cuna's "fill from notes" card: the same fill, applied
  // once to the empty form. Every filled field is outlined; nothing is saved.
  const location = useLocation()
  const chatFill = useRef(location.state?.fill || null)
  useEffect(() => {
    if (!chatFill.current) return
    const fill = buildFill(chatFill.current, form)
    chatFill.current = null
    if (fill.keys.length) { applyFill(fill.patch, fill.keys); toast.success('Filled from your notes. Check each outlined field.') }
    navigate(location.pathname, { replace: true, state: null })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // ── OTHER FEES (dynamic list) ─────────────────────────────────
  function addOtherFee() {
    setForm(f => ({ ...f, other_fees: [...f.other_fees, { description: '', amount: '' }] }))
  }

  function updateOtherFee(i, field, value) {
    setForm(f => {
      const next = [...f.other_fees]
      next[i] = { ...next[i], [field]: value }
      return { ...f, other_fees: next }
    })
  }

  function removeOtherFee(i) {
    setForm(f => ({ ...f, other_fees: f.other_fees.filter((_, idx) => idx !== i) }))
  }

  function totalDueAtSigning() {
    const rent = parseInt(form.price) || 0
    const deposit = parseInt(form.security_deposit) || 0
    const appFee = parseInt(form.application_fee) || 0
    const moveIn = parseInt(form.move_in_fee) || 0
    const other = form.other_fees.reduce((sum, f) => sum + (parseInt(f.amount) || 0), 0)
    return rent + deposit + appFee + moveIn + other
  }

  // ── PHOTO HANDLING ──────────────────────────────────────────
  function addFiles(files) {
    const remaining = 10 - photos.length
    if (remaining <= 0) { toast.error('Maximum 10 photos'); return }
    const toAdd = Array.from(files).slice(0, remaining)
    const newPhotos = toAdd.map(file => ({ file, preview: URL.createObjectURL(file) }))
    setPhotos(prev => [...prev, ...newPhotos])
  }

  function removePhoto(i) {
    setPhotos(prev => {
      URL.revokeObjectURL(prev[i].preview)
      return prev.filter((_, idx) => idx !== i)
    })
  }

  function onDragOver(e) { e.preventDefault(); setDragging(true) }
  function onDragLeave() { setDragging(false) }
  function onDrop(e) {
    e.preventDefault(); setDragging(false)
    addFiles(e.dataTransfer.files)
  }

  // Floor plans: up to 4 images, stored next to the photos under a
  // floorplans/ folder so they never mix with the photo carousel.
  function addFloorPlans(files) {
    const remaining = 4 - floorPlans.length
    if (remaining <= 0) { toast.error('Maximum 4 floor plans'); return }
    const toAdd = Array.from(files).slice(0, remaining)
    setFloorPlans(prev => [...prev, ...toAdd.map(file => ({ file, preview: URL.createObjectURL(file) }))])
  }
  function removeFloorPlan(i) {
    setFloorPlans(prev => { URL.revokeObjectURL(prev[i].preview); return prev.filter((_, idx) => idx !== i) })
  }

  async function uploadImages(listingId, items, folder, label) {
    if (!items.length) return []
    const urls = []
    for (let i = 0; i < items.length; i++) {
      setUploadProgress(`Uploading ${label} ${i + 1} of ${items.length}…`)
      const { file } = items[i]
      const ext = file.name.split('.').pop()
      const path = `${user.id}/${listingId}/${folder}${Date.now()}-${i}.${ext}`
      const { error } = await supabase.storage
        .from('listing-photos')
        .upload(path, file, { cacheControl: '3600', upsert: false })
      if (error) throw error
      const { data } = supabase.storage.from('listing-photos').getPublicUrl(path)
      urls.push(data.publicUrl)
    }
    setUploadProgress('')
    return urls
  }
  const uploadPhotos = (listingId) => uploadImages(listingId, photos, '', 'photo')
  const uploadFloorPlans = (listingId) => uploadImages(listingId, floorPlans, 'floorplans/', 'floor plan')

  const netPreview = netEffective(parseInt(form.price) || 0, parseFloat(form.months_free) || 0, parseInt(form.lease_term_months) || 12)
  const videoOk = !form.video_url.trim() || Boolean(embedUrl('video', form.video_url.trim()))
  const tourOk = !form.tour_3d_url.trim() || Boolean(embedUrl('tour', form.tour_3d_url.trim()))
  const isSaleForm = form.listing_type === 'sale'

  // ── SUBMIT ────────────────────────────────────────────────────
  async function handleSubmit() {
    // Fair housing gate — re-scan at submit time so the check can't be bypassed
    // by editing the description after an earlier pass.
    const scan = scanDescription(form.description)
    if (scan.blocked.length > 0) {
      toast.error('Your description may violate fair housing law. Please remove the highlighted language before posting.')
      setTab(0)
      return
    }
    if (!fhAck) {
      toast.error('Please confirm the fair housing acknowledgment before posting.')
      return
    }
    if (!form.pets_policy) {
      toast.error('Please choose a pets policy before posting.')
      setTab(2)
      return
    }
    if (!videoOk || !tourOk) {
      toast.error(!videoOk ? 'The video link must be a YouTube or Vimeo link.' : 'The 3D tour link must be a Matterport link.')
      setTab(3)
      return
    }
    if (isSaleForm && !form.property_type) {
      toast.error('Choose a property type for a sale listing.')
      setTab(0)
      return
    }
    const monthsFree = isSaleForm ? 0 : (parseFloat(form.months_free) || 0)
    const leaseTerm = isSaleForm ? 12 : (parseInt(form.lease_term_months) || 12)
    if (monthsFree < 0 || monthsFree >= leaseTerm || leaseTerm < 1 || leaseTerm > 36) {
      toast.error('Free months must be less than the lease term (1–36 months).')
      setTab(1)
      return
    }

    // Listing quality rules (src/lib/listingQuality.js): price band, FARE
    // fee fields filled in, 3+ photos, fair-housing scan. New and edited
    // listings only; nothing already live is touched by these.
    const quality = validateListing({ form, photoCount: photos.length })
    if (quality.length > 0) {
      toast.error(quality[0].message)
      setTab(quality[0].tab)
      return
    }

    // POSTER_PHONE_REQUIRED (off by default): a verified phone before
    // publishing a new listing. Listings already live are not touched.
    if (POSTER_PHONE_REQUIRED) {
      const { phone } = await myPhone(user.id)
      if (!posterMayPublish({ required: true, phoneRow: phone })) {
        toast.error('Verify your phone number in your profile before publishing a listing.')
        return
      }
    }

    setSubmitting(true)
    try {
      const amenitiesArray = Object.entries({
        doorman: 'Doorman', elevator: 'Elevator', gym: 'Gym',
        laundry: 'Laundry', dishwasher: 'Dishwasher', hardwood: 'Hardwood floors',
        roof_deck: 'Roof deck', central_air: 'Central air',
        washer_dryer: 'Washer/dryer', parking: 'Parking', storage: 'Storage',
      }).filter(([k]) => form[k]).map(([, v]) => v)

      const { data: listing, error: insertError } = await supabase
        .from('listings')
        .insert({
          poster_id: user.id,
          source_url: form.source_url || null,
          source_platform: form.source_platform,
          address: form.address,
          city: form.city,
          state: form.state,
          // With a point, the database trigger sets the neighborhood from the
          // map anyway; this is the same value so the dashboard shows it at once.
          neighborhood: neighborhoodName || null,
          zip_code: form.zip_code || geo?.zip || null,
          ...geocodeColumns(geo),
          price: parseInt(form.price),
          bedrooms: parseInt(form.bedrooms),
          bathrooms: parseFloat(form.bathrooms),
          sqft: form.sqft ? parseInt(form.sqft) : null,
          description: form.description || null,
          ...saleColumns(form),
          security_deposit: !isSaleForm && form.security_deposit ? parseInt(form.security_deposit) : null,
          application_fee: !isSaleForm && form.application_fee ? parseInt(form.application_fee) : null,
          move_in_fee: !isSaleForm && form.move_in_fee ? parseInt(form.move_in_fee) : null,
          other_fees: isSaleForm ? [] : form.other_fees
            .filter(f => f.description && f.amount)
            .map(f => ({ description: f.description, amount: parseInt(f.amount) })),
          amenities: amenitiesArray,
          pets_policy: form.pets_policy,
          available_date: form.available_date || null,
          months_free: monthsFree,
          lease_term_months: leaseTerm,
          video_url: form.video_url.trim() || null,
          tour_3d_url: form.tour_3d_url.trim() || null,
          status: 'active',
          photos: [],
          floor_plans: [],
        })
        .select()
        .single()

      if (insertError) throw insertError

      if (photos.length > 0 || floorPlans.length > 0) {
        const photoUrls = await uploadPhotos(listing.id)
        const planUrls = await uploadFloorPlans(listing.id)
        const { error: updateError } = await supabase
          .from('listings').update({ photos: photoUrls, floor_plans: planUrls }).eq('id', listing.id)
        if (updateError) throw updateError
      }

      toast.success('Listing posted!')
      navigate('/dashboard')
    } catch (err) {
      toast.error(isDuplicateAddressError(err) ? DUPLICATE_ADDRESS_MESSAGE : (err.message || 'Failed to post listing'))
    } finally {
      setSubmitting(false)
      setUploadProgress('')
    }
  }

  // ── VALIDATION per tab ───────────────────────────────────────
  function canAdvance() {
    if (tab === 0) return form.address && form.city && form.state && form.price && form.bedrooms && form.bathrooms
    return true
  }

  // ── STYLES ───────────────────────────────────────────────────
  const inputStyle = { marginTop: '6px' }
  const filledRing = '0 0 0 3px rgba(196,113,74,0.28)'
  // The style of a field's input: outlined while it holds a value that
  // came from the poster's notes and has not been checked.
  const fs = (field) => (filled[field]
    ? { ...inputStyle, borderColor: 'var(--terracotta)', boxShadow: filledRing, background: '#FFF9F5' }
    : inputStyle)
  const TAB_FIELDS = [
    ['listing_type', 'property_type', 'address', 'city', 'zip_code', 'price', 'bedrooms', 'bathrooms', 'sqft', 'available_date'],
    ['security_deposit', 'application_fee', 'move_in_fee', 'other_fees', 'lease_term_months', 'months_free', 'common_charges', 'maintenance', 'monthly_taxes', 'tax_deductible_pct', 'financing_allowed_pct'],
    ['pets_policy', 'doorman', 'elevator', 'gym', 'laundry', 'dishwasher', 'hardwood', 'roof_deck', 'central_air', 'washer_dryer', 'parking', 'storage'],
  ]
  const tabHasFilled = (i) => (TAB_FIELDS[i] || []).some(k => filled[k])
  const rowStyle = { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }

  const amenityBtn = (key, label) => (
    <button
      key={key}
      type="button"
      onClick={() => toggleAmenity(key)}
      style={{
        padding: '10px 14px',
        borderRadius: '10px',
        border: `2px solid ${form[key] ? 'var(--terracotta)' : 'var(--sand-dark)'}`,
        background: form[key] ? 'rgba(180,74,54,0.08)' : 'var(--white)',
        color: form[key] ? 'var(--terracotta)' : 'var(--warm-gray)',
        fontWeight: form[key] ? 600 : 400,
        fontSize: '14px',
        cursor: 'pointer',
        transition: 'all 0.15s',
        textAlign: 'left',
        boxShadow: filled[key] ? filledRing : 'none',
      }}
    >
      {label}
    </button>
  )

  // Fair housing hit box. `blocking` renders red (must fix), otherwise
  // terracotta (soft warning the poster can proceed past).
  const fhHitBox = (hit, blocking) => {
    const color = blocking ? 'var(--pass-red)' : 'var(--terracotta)'
    const bg = blocking ? 'rgba(224,85,85,0.07)' : 'rgba(196,113,74,0.07)'
    const border = blocking ? 'rgba(224,85,85,0.35)' : 'rgba(196,113,74,0.35)'
    return (
      <div key={`${blocking ? 'b' : 'f'}-${hit.phrase}`} style={{
        display: 'flex', alignItems: 'flex-start', gap: '10px',
        background: bg, border: `1px solid ${border}`,
        borderRadius: '10px', padding: '12px 14px',
      }}>
        <AlertTriangle size={16} color={color} style={{ flexShrink: 0, marginTop: '2px' }} />
        <div>
          <p style={{ margin: 0, fontSize: '13px', fontWeight: 600, color }}>
            {hit.label} — “{hit.phrase}”
          </p>
          <p style={{ margin: '4px 0 0', fontSize: '12px', lineHeight: 1.55, color: 'var(--charcoal-soft)' }}>
            {hit.explain}
          </p>
        </div>
      </div>
    )
  }

  // ── RENDER TABS ──────────────────────────────────────────────
  const tabContent = [

    // ── TAB 0: DETAILS ──
    <div key="details" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <FillFromNotes form={form} onApply={applyFill}
        onUndo={(before) => { setForm(before); setFilled({}) }} onDone={() => setFilled({})} />
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <h3 style={{ fontFamily: 'var(--font-display)', fontSize: '18px', margin: 0 }}>What are you listing?</h3>
        <div style={{ display: 'flex', gap: '10px' }}>
          {LISTING_TYPES.map(t => (
            <button key={t.id} type="button" onClick={() => update('listing_type', t.id)} aria-pressed={form.listing_type === t.id} style={{
              flex: 1, padding: '12px 14px', borderRadius: '10px', textAlign: 'center',
              border: `2px solid ${form.listing_type === t.id ? 'var(--terracotta)' : 'var(--sand-dark)'}`,
              background: form.listing_type === t.id ? 'rgba(180,74,54,0.08)' : 'var(--white)',
              color: form.listing_type === t.id ? 'var(--terracotta)' : 'var(--warm-gray)',
              fontWeight: form.listing_type === t.id ? 600 : 400, fontSize: '14px', cursor: 'pointer',
              boxShadow: filled.listing_type && form.listing_type === t.id ? filledRing : 'none',
            }}>{t.verb}</button>
          ))}
        </div>
        {isSaleForm && (
          <div>
            <label className="label">Property type *</label>
            <select value={form.property_type} onChange={e => update('property_type', e.target.value)} style={fs('property_type')}>
              <option value="">Select…</option>
              {['coop', 'condo', 'house', 'multi_family', 'townhouse'].map(v => <option key={v} value={v}>{propertyTypeLabel(v)}</option>)}
            </select>
            <p style={{ fontSize: '12px', color: 'var(--warm-gray)', margin: '6px 0 0' }}>Sales listings are free to post.</p>
          </div>
        )}
      </div>

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
        <h3 style={{ fontFamily: 'var(--font-display)', fontSize: '18px', margin: 0 }}>Location</h3>

        <div>
          <label className="label">Street address *</label>
          <input required placeholder="123 Main St, Apt 4B" value={form.address}
            onChange={e => update('address', e.target.value)} style={fs('address')} />
        </div>

        <div style={rowStyle}>
          <div>
            <label className="label">City *</label>
            <input required placeholder="New York" value={form.city}
              onChange={e => update('city', e.target.value)} style={fs('city')} />
          </div>
          <div>
            <label className="label">State *</label>
            <input required placeholder="NY" maxLength={2} value={form.state}
              onChange={e => update('state', e.target.value.toUpperCase())} style={inputStyle} />
          </div>
        </div>

        <div>
          <label className="label">Zip code</label>
          <input placeholder="11215" inputMode="numeric" value={form.zip_code}
            onChange={e => update('zip_code', e.target.value)} style={fs('zip_code')} />
        </div>

        <LocationCheck
          address={form.address} city={form.city} state={form.state} zip_code={form.zip_code}
          value={geo} onChange={setGeo}
          manualNeighborhood={form.neighborhood} onManualNeighborhood={v => update('neighborhood', v)}
        />
      </div>

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
        <h3 style={{ fontFamily: 'var(--font-display)', fontSize: '18px', margin: 0 }}>Unit details</h3>

        <div>
          <label className="label">{isSaleForm ? 'Asking price ($) *' : 'Monthly rent ($) *'}</label>
          <input required type="number" min="1" placeholder={isSaleForm ? '850000' : '3500'} value={form.price}
            onChange={e => update('price', e.target.value)} style={fs('price')} />
        </div>

        <div style={rowStyle}>
          <div>
            <label className="label">Bedrooms *</label>
            <input required type="number" min="0" placeholder="2" value={form.bedrooms}
              onChange={e => update('bedrooms', e.target.value)} style={fs('bedrooms')} />
          </div>
          <div>
            <label className="label">Bathrooms *</label>
            <input required type="number" min="0.5" step="0.5" placeholder="1" value={form.bathrooms}
              onChange={e => update('bathrooms', e.target.value)} style={fs('bathrooms')} />
          </div>
        </div>

        <div style={rowStyle}>
          <div>
            <label className="label">Square footage</label>
            <input type="number" placeholder="850" value={form.sqft}
              onChange={e => update('sqft', e.target.value)} style={fs('sqft')} />
          </div>
          <div>
            <label className="label">Available date</label>
            <input type="date" value={form.available_date}
              onChange={e => update('available_date', e.target.value)} style={fs('available_date')} />
          </div>
        </div>

        <div>
          <label className="label">Description</label>
          <textarea rows={4} placeholder="Describe the apartment — light, layout, vibe…"
            value={form.description}
            onChange={e => update('description', e.target.value)}
            style={{ ...inputStyle, resize: 'vertical' }} />
          <p style={{ fontSize: '12px', color: 'var(--warm-gray)', lineHeight: 1.55, margin: '8px 0 0' }}>
            Describe the apartment, not the tenant. Do not mention who may or may not
            apply — including vouchers or rental assistance, children, or any protected
            characteristic.
          </p>
          <DraftDescription form={form} onUse={(text) => update('description', text)} />

          {(fhScan.blocked.length > 0 || fhScan.flagged.length > 0) && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '12px' }}>
              {fhScan.blocked.map(hit => fhHitBox(hit, true))}
              {fhScan.flagged.map(hit => fhHitBox(hit, false))}
            </div>
          )}
        </div>
      </div>
    </div>,

    // ── TAB 1: COSTS & FEES (rent) / SALE DETAILS (sale) ──
    <div key="fees" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {isSaleForm ? (
        <SaleFinancialsFields form={form} update={update} inputStyle={inputStyle} fieldStyle={fs} rowStyle={rowStyle} showType={false} />
      ) : (<>
      <div className="card" style={{
        background: 'rgba(180,74,54,0.06)', border: '1px solid rgba(180,74,54,0.2)',
      }}>
        <p style={{ fontSize: '13px', lineHeight: '1.6', margin: 0 }}>
          <strong>FARE Act compliance:</strong> NYC listings must disclose all fees a renter
          will pay. Since you're posting as the landlord's agent, no tenant-paid broker fee
          may be charged. Enter only fees the renter actually owes.
        </p>
      </div>

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
        <h3 style={{ fontFamily: 'var(--font-display)', fontSize: '18px', margin: 0 }}>Standard fees</h3>

        <div style={rowStyle}>
          <div>
            <label className="label">Security deposit ($)</label>
            <input type="number" min="0" placeholder="0" value={form.security_deposit}
              onChange={e => update('security_deposit', e.target.value)} style={fs('security_deposit')} />
          </div>
          <div>
            <label className="label">Application fee ($)</label>
            <input type="number" min="0" placeholder="0" value={form.application_fee}
              onChange={e => update('application_fee', e.target.value)} style={fs('application_fee')} />
          </div>
        </div>

        <div>
          <label className="label">Move-in fee ($)</label>
          <input type="number" min="0" placeholder="0" value={form.move_in_fee}
            onChange={e => update('move_in_fee', e.target.value)} style={fs('move_in_fee')} />
        </div>
      </div>

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ fontFamily: 'var(--font-display)', fontSize: '18px', margin: 0 }}>Other fees</h3>
          <button type="button" onClick={addOtherFee} className="btn-primary"
            style={{ padding: '8px 14px', fontSize: '13px' }}>
            + Add fee
          </button>
        </div>

        {form.other_fees.length === 0 && (
          <p style={{ fontSize: '13px', color: 'var(--warm-gray)', margin: 0 }}>
            No other fees added.
          </p>
        )}
        {filled.other_fees && (
          <p style={{ fontSize: '12px', color: 'var(--terracotta-dark, var(--terracotta))', margin: 0 }}>
            Added from your notes. Check each fee and its amount.
          </p>
        )}

        {form.other_fees.map((fee, i) => (
          <div key={i} style={{ display: 'flex', gap: '10px', alignItems: 'flex-end' }}>
            <div style={{ flex: 2 }}>
              <label className="label">Description</label>
              <input placeholder="e.g. Amenity fee" value={fee.description}
                onChange={e => updateOtherFee(i, 'description', e.target.value)} style={inputStyle} />
            </div>
            <div style={{ flex: 1 }}>
              <label className="label">Amount ($)</label>
              <input type="number" min="0" placeholder="0" value={fee.amount}
                onChange={e => updateOtherFee(i, 'amount', e.target.value)} style={inputStyle} />
            </div>
            <button type="button" onClick={() => removeOtherFee(i)} style={{
              background: 'none', border: 'none', cursor: 'pointer', color: 'var(--warm-gray)',
              padding: '12px 4px', display: 'flex',
            }}>
              <X size={18} />
            </button>
          </div>
        ))}
      </div>

      <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontWeight: 600, fontSize: '15px' }}>Total due at signing</span>
        <span style={{ fontWeight: 700, fontSize: '20px', color: 'var(--terracotta)' }}>
          ${totalDueAtSigning().toLocaleString()}
        </span>
      </div>

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
        <h3 style={{ fontFamily: 'var(--font-display)', fontSize: '18px', margin: 0 }}>Lease terms</h3>
        <div style={rowStyle}>
          <div>
            <label className="label">Lease term (months)</label>
            <input type="number" min="1" max="36" placeholder="12" value={form.lease_term_months}
              onChange={e => update('lease_term_months', e.target.value)} style={fs('lease_term_months')} />
          </div>
          <div>
            <label className="label">Free months</label>
            <input type="number" min="0" max="11" step="0.5" placeholder="0" value={form.months_free}
              onChange={e => update('months_free', e.target.value)} style={fs('months_free')} />
          </div>
        </div>
        <p style={{ fontSize: '13px', color: 'var(--charcoal-soft)', margin: 0, lineHeight: 1.55 }}>
          {parseFloat(form.months_free) > 0 && form.price
            ? <>Net effective rent: <strong>${netPreview.toLocaleString()}/mo</strong> (gross ${parseInt(form.price).toLocaleString()}). Renters see both, clearly labeled.</>
            : 'If you offer free months, enter them here and the net effective rent is shown next to the gross rent.'}
        </p>
      </div>
      </>)}
    </div>,

    // ── TAB 2: AMENITIES ──
    <div key="amenities" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div className="card">
        <h3 style={{ fontFamily: 'var(--font-display)', fontSize: '18px', marginBottom: '6px' }}>Pets policy *</h3>
        <p style={{ fontSize: '13px', color: 'var(--warm-gray)', marginBottom: '16px' }}>Choose one. Required.</p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {PETS_POLICY_OPTIONS.map(opt => (
            <button
              key={opt.value}
              type="button"
              onClick={() => update('pets_policy', opt.value)}
              style={{
                padding: '12px 14px', borderRadius: '10px', textAlign: 'left',
                border: `2px solid ${form.pets_policy === opt.value ? 'var(--terracotta)' : 'var(--sand-dark)'}`,
                background: form.pets_policy === opt.value ? 'rgba(180,74,54,0.08)' : 'var(--white)',
                color: form.pets_policy === opt.value ? 'var(--terracotta)' : 'var(--warm-gray)',
                fontWeight: form.pets_policy === opt.value ? 600 : 400,
                fontSize: '14px', cursor: 'pointer', transition: 'all 0.15s',
                boxShadow: filled.pets_policy && form.pets_policy === opt.value ? filledRing : 'none',
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <p style={{ fontSize: '12px', color: 'var(--warm-gray)', lineHeight: 1.55, margin: '12px 0 0' }}>
          {PETS_POLICY_NOTE}
        </p>
      </div>

      <div className="card">
        <h3 style={{ fontFamily: 'var(--font-display)', fontSize: '18px', marginBottom: '6px' }}>Building & unit amenities</h3>
        <p style={{ fontSize: '13px', color: 'var(--warm-gray)', marginBottom: '20px' }}>Select everything that applies.</p>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
          {amenityBtn('doorman', '🚪 Doorman')}
          {amenityBtn('elevator', '🛗 Elevator')}
          {amenityBtn('gym', '🏋️ Gym')}
          {amenityBtn('laundry', '🧺 Laundry in building')}
          {amenityBtn('dishwasher', '🍽️ Dishwasher')}
          {amenityBtn('hardwood', '🪵 Hardwood floors')}
          {amenityBtn('roof_deck', '🌇 Roof deck')}
          {amenityBtn('central_air', '❄️ Central air')}
          {amenityBtn('washer_dryer', '🫧 Washer/dryer in unit')}
          {amenityBtn('parking', '🚗 Parking')}
          {amenityBtn('storage', '📦 Storage')}
        </div>
      </div>
    </div>,

    // ── TAB 3: PHOTOS, FLOOR PLANS, VIDEO ──
    <div key="photos" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
    <div className="card">
      <h3 style={{ fontFamily: 'var(--font-display)', fontSize: '18px', marginBottom: '6px' }}>Photos</h3>
      <p style={{ fontSize: '13px', color: 'var(--warm-gray)', marginBottom: '20px' }}>
        Add up to 10 photos. The first photo is the cover. JPG, PNG, or HEIC.
      </p>

      {/* Drop zone */}
      {photos.length < 10 && (
        <div
          onDragOver={onDragOver}
          onDragLeave={onDragLeave}
          onDrop={onDrop}
          onClick={() => fileInputRef.current?.click()}
          style={{
            border: `2px dashed ${dragging ? 'var(--terracotta)' : 'var(--sand-dark)'}`,
            borderRadius: '14px',
            padding: '40px 24px',
            display: 'flex', flexDirection: 'column',
            alignItems: 'center', justifyContent: 'center', gap: '10px',
            cursor: 'pointer',
            background: dragging ? 'rgba(180,74,54,0.04)' : 'var(--sand)',
            transition: 'all 0.15s',
            marginBottom: photos.length ? '20px' : 0,
          }}
        >
          <Upload size={28} color={dragging ? 'var(--terracotta)' : 'var(--warm-gray)'} />
          <div style={{ textAlign: 'center' }}>
            <p style={{ fontWeight: 600, fontSize: '15px', margin: 0 }}>
              {photos.length === 0 ? 'Drag & drop photos here' : 'Add more photos'}
            </p>
            <p style={{ fontSize: '13px', color: 'var(--warm-gray)', margin: '4px 0 0' }}>
              or click to browse — {10 - photos.length} remaining
            </p>
          </div>
          <input ref={fileInputRef} type="file" accept="image/*" multiple
            onChange={e => { addFiles(e.target.files); e.target.value = '' }}
            style={{ display: 'none' }} />
        </div>
      )}

      {/* Photo grid */}
      {photos.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px' }}>
          {photos.map((p, i) => (
            <div key={i} style={{ position: 'relative', aspectRatio: '4/3' }}>
              <img src={p.preview} alt={`Photo ${i + 1}`} style={{
                width: '100%', height: '100%', objectFit: 'cover', borderRadius: '10px',
                border: i === 0 ? '2px solid var(--terracotta)' : '2px solid transparent',
              }} />
              {i === 0 && (
                <span style={{
                  position: 'absolute', bottom: '6px', left: '6px',
                  background: 'var(--terracotta)', color: '#fff',
                  fontSize: '10px', fontWeight: 700, padding: '2px 7px',
                  borderRadius: '4px', letterSpacing: '0.5px',
                }}>COVER</span>
              )}
              <button type="button" onClick={() => removePhoto(i)} style={{
                position: 'absolute', top: '6px', right: '6px',
                background: 'rgba(0,0,0,0.55)', border: 'none', borderRadius: '50%',
                width: '26px', height: '26px',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                cursor: 'pointer', color: '#fff',
              }}>
                <X size={13} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>

    <div className="card">
      <h3 style={{ fontFamily: 'var(--font-display)', fontSize: '18px', marginBottom: '6px' }}>Floor plans</h3>
      <p style={{ fontSize: '13px', color: 'var(--warm-gray)', marginBottom: '14px' }}>
        Up to 4 images, shown in their own section, not in the photo carousel.
      </p>
      {floorPlans.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px', marginBottom: '12px' }}>
          {floorPlans.map((p, i) => (
            <div key={i} style={{ position: 'relative', aspectRatio: '4/3' }}>
              <img src={p.preview} alt={`Floor plan ${i + 1}`} style={{ width: '100%', height: '100%', objectFit: 'contain', borderRadius: '10px', background: 'var(--sand)' }} />
              <button type="button" onClick={() => removeFloorPlan(i)} aria-label="Remove floor plan" style={{
                position: 'absolute', top: '6px', right: '6px', background: 'rgba(0,0,0,0.55)', border: 'none', borderRadius: '50%',
                width: '26px', height: '26px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: '#fff',
              }}><X size={13} /></button>
            </div>
          ))}
        </div>
      )}
      {floorPlans.length < 4 && (
        <>
          <button type="button" className="btn-secondary" onClick={() => planInputRef.current?.click()} style={{ padding: '10px 16px', fontSize: '13px' }}>
            + Add floor plan
          </button>
          <input ref={planInputRef} type="file" accept="image/*" multiple
            onChange={e => { addFloorPlans(e.target.files); e.target.value = '' }} style={{ display: 'none' }} />
        </>
      )}
    </div>

    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div>
        <h3 style={{ fontFamily: 'var(--font-display)', fontSize: '18px', marginBottom: '6px' }}>Video and 3D tour</h3>
        <p style={{ fontSize: '13px', color: 'var(--warm-gray)', margin: 0 }}>
          Paste links. Cuna embeds them on the listing page; nothing is uploaded here.
        </p>
      </div>
      <div>
        <label className="label">Video tour (YouTube or Vimeo link)</label>
        <input placeholder="https://www.youtube.com/watch?v=…" value={form.video_url}
          onChange={e => update('video_url', e.target.value)} style={{ ...inputStyle, borderColor: videoOk ? undefined : 'var(--pass-red)' }} />
        {!videoOk && <p style={{ fontSize: '12px', color: 'var(--pass-red)', margin: '6px 0 0' }}>That is not a YouTube or Vimeo link.</p>}
      </div>
      <div>
        <label className="label">3D walkthrough (Matterport link)</label>
        <input placeholder="https://my.matterport.com/show/?m=…" value={form.tour_3d_url}
          onChange={e => update('tour_3d_url', e.target.value)} style={{ ...inputStyle, borderColor: tourOk ? undefined : 'var(--pass-red)' }} />
        {!tourOk && <p style={{ fontSize: '12px', color: 'var(--pass-red)', margin: '6px 0 0' }}>That is not a Matterport link.</p>}
      </div>
    </div>
    </div>,

    // ── TAB 3: REVIEW ──
    <div key="review" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <ListingCheckup form={form} photoCount={photos.length} neighborhoodName={neighborhoodName}
        videoOk={videoOk} tourOk={tourOk} update={update} setTab={setTab} />
      <div className="card">
        <h3 style={{ fontFamily: 'var(--font-display)', fontSize: '18px', marginBottom: '16px' }}>Review your listing</h3>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {[
            ['Listing', isSaleForm ? `For sale · ${propertyTypeLabel(form.property_type) || 'property type not chosen'}` : 'For rent'],
            ['Address', form.address + (neighborhoodName ? ` · ${neighborhoodName}` : '')],
            ['City / State', `${form.city}, ${form.state} ${form.zip_code}`],
            ['Map', geo ? (geo.label || 'Placed on the map') : 'Not on the map — address not found'],
            isSaleForm
              ? ['Asking price', form.price ? `$${parseInt(form.price).toLocaleString()}` : '—']
              : ['Rent', form.price ? `$${parseInt(form.price).toLocaleString()}/mo` : '—'],
            ['Bedrooms', form.bedrooms || '—'],
            ['Bathrooms', form.bathrooms || '—'],
            ['Sqft', form.sqft || '—'],
            ['Available', form.available_date || 'Immediately'],
            ...(isSaleForm ? [
              form.property_type === 'coop'
                ? ['Maintenance', form.maintenance ? `$${parseInt(form.maintenance).toLocaleString()}/mo` : '—']
                : ['Charges + taxes', [form.common_charges && `$${parseInt(form.common_charges).toLocaleString()} common`, form.monthly_taxes && `$${parseInt(form.monthly_taxes).toLocaleString()} taxes`].filter(Boolean).join(', ') || '—'],
              ['Tax deductible', form.tax_deductible_pct ? `${form.tax_deductible_pct}%` : '—'],
              ['Financing allowed', form.financing_allowed_pct ? `${form.financing_allowed_pct}%` : '—'],
            ] : [
              ['Security deposit', form.security_deposit ? `$${parseInt(form.security_deposit).toLocaleString()}` : '—'],
              ['Application fee', form.application_fee ? `$${parseInt(form.application_fee).toLocaleString()}` : '—'],
              ['Move-in fee', form.move_in_fee ? `$${parseInt(form.move_in_fee).toLocaleString()}` : '—'],
              ['Other fees', form.other_fees.length
                ? form.other_fees.map(f => `${f.description}: $${parseInt(f.amount || 0).toLocaleString()}`).join(', ')
                : 'None'],
              ['Total at signing', `$${totalDueAtSigning().toLocaleString()}`],
              ['Lease', `${parseInt(form.lease_term_months) || 12} months${parseFloat(form.months_free) > 0 ? `, ${form.months_free} free → net effective $${netPreview.toLocaleString()}/mo` : ''}`],
            ]),
            ['Photos', `${photos.length} photo${photos.length !== 1 ? 's' : ''}${floorPlans.length ? ` · ${floorPlans.length} floor plan${floorPlans.length !== 1 ? 's' : ''}` : ''}`],
            ['Video / 3D', [form.video_url.trim() && 'video', form.tour_3d_url.trim() && '3D tour'].filter(Boolean).join(', ') || 'None'],
            ['Pets', petsPolicyLabel(form.pets_policy) || 'Not selected'],
            ['Amenities', Object.entries({
              doorman: 'Doorman', elevator: 'Elevator', gym: 'Gym',
              laundry: 'Laundry', dishwasher: 'Dishwasher', hardwood: 'Hardwood floors',
              roof_deck: 'Roof deck', central_air: 'Central air',
              washer_dryer: 'Washer/dryer', parking: 'Parking', storage: 'Storage',
            }).filter(([k]) => form[k]).map(([, v]) => v).join(', ') || 'None selected'],
          ].map(([label, value]) => (
            <div key={label} style={{ display: 'flex', gap: '12px', fontSize: '14px' }}>
              <span style={{ color: 'var(--warm-gray)', minWidth: '90px', flexShrink: 0 }}>{label}</span>
              <span style={{ fontWeight: 500 }}>{value}</span>
            </div>
          ))}
        </div>
      </div>

      {form.description && (
        <div className="card">
          <p style={{ fontSize: '13px', color: 'var(--warm-gray)', marginBottom: '6px' }}>Description</p>
          <p style={{ fontSize: '14px', lineHeight: '1.6' }}>{form.description}</p>
        </div>
      )}

      {photos.length > 0 && (
        <div className="card">
          <p style={{ fontSize: '13px', color: 'var(--warm-gray)', marginBottom: '12px' }}>Photos</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
            {photos.map((p, i) => (
              <img key={i} src={p.preview} alt="" style={{
                width: '100%', aspectRatio: '4/3', objectFit: 'cover', borderRadius: '8px',
                border: i === 0 ? '2px solid var(--terracotta)' : 'none',
              }} />
            ))}
          </div>
        </div>
      )}

      {fhScan.blocked.length > 0 && (
        <div className="card" style={{
          background: 'rgba(224,85,85,0.07)', border: '1px solid rgba(224,85,85,0.35)',
          display: 'flex', flexDirection: 'column', gap: '10px',
        }}>
          <p style={{ margin: 0, fontSize: '13px', fontWeight: 600, color: 'var(--pass-red)' }}>
            Fair housing issues must be fixed before posting
          </p>
          {fhScan.blocked.map(hit => fhHitBox(hit, true))}
          <button type="button" onClick={() => setTab(0)} style={{
            alignSelf: 'flex-start', background: 'none', border: 'none', padding: 0,
            cursor: 'pointer', color: 'var(--terracotta)', fontSize: '13px', fontWeight: 600,
          }}>
            Edit description
          </button>
        </div>
      )}

      <div className="card">
        <label style={{
          display: 'flex', alignItems: 'flex-start', gap: '10px', cursor: 'pointer',
        }}>
          <input
            type="checkbox"
            required
            checked={fhAck}
            onChange={e => setFhAck(e.target.checked)}
            style={{ width: '18px', height: '18px', flexShrink: 0, marginTop: '2px', accentColor: 'var(--terracotta)' }}
          />
          <span style={{ fontSize: '13px', lineHeight: 1.6, color: 'var(--charcoal)' }}>
            I confirm this listing complies with the federal Fair Housing Act, the New
            York State Human Rights Law, and the New York City Human Rights Law, and does
            not state or imply any preference or limitation based on a protected
            characteristic — including lawful source of income such as housing vouchers.
          </span>
        </label>
      </div>
    </div>,
  ]

  if (profile && !profile.verified) {
    return (
      <div style={{ minHeight: '100dvh', background: 'var(--sand)', paddingBottom: '100px' }}>
        <div style={{
          background: 'var(--white)', borderBottom: '1px solid var(--sand-dark)',
          padding: '16px 24px', display: 'flex', alignItems: 'center', gap: '16px',
        }}>
          <button onClick={() => navigate('/dashboard')} style={{
            background: 'none', border: 'none', cursor: 'pointer', color: 'var(--warm-gray)', display: 'flex',
          }}>
            <ChevronLeft size={24} />
          </button>
          <h1 style={{ fontFamily: 'var(--font-display)', fontSize: '22px', fontWeight: 600 }}>
            Post a listing
          </h1>
        </div>

        <div style={{ maxWidth: '600px', margin: '0 auto', padding: '24px' }}>
          <div className="card" style={{ textAlign: 'center', padding: '40px 28px' }}>
            <IconBadge icon={ClockBadgeIcon} tone="warm" style={{ marginBottom: '16px' }} />
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '22px', marginBottom: '12px' }}>
              Verification in progress
            </h2>
            <p style={{ fontSize: '14px', color: 'var(--warm-gray)', lineHeight: 1.6, marginBottom: '24px' }}>
              Your license details are under review. Once verified, you'll be able to
              publish listings. You can check your status anytime in your profile.
            </p>
            <button className="btn-primary" onClick={() => navigate('/profile')}>
              View verification status
            </button>
          </div>
        </div>

        <BottomNav />
      </div>
    )
  }

  return (
    <div style={{ minHeight: '100dvh', background: 'var(--sand)', paddingBottom: '100px' }}>
      {/* Header */}
      <div className="bar-center" style={{
        '--bar-max': '600px',
        background: 'var(--white)', borderBottom: '1px solid var(--sand-dark)',
        padding: '16px 24px',
        position: 'sticky', top: 0, zIndex: 50,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '16px' }}>
          <button onClick={() => tab === 0 ? navigate('/dashboard') : setTab(t => t - 1)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--warm-gray)', display: 'flex' }}>
            <ChevronLeft size={24} />
          </button>
          <h1 style={{ fontFamily: 'var(--font-display)', fontSize: '22px', fontWeight: 600, flex: 1 }}>
            Post a listing
          </h1>
          <span style={{ fontSize: '13px', color: 'var(--warm-gray)' }}>
            {tab + 1} / {TABS.length}
          </span>
        </div>

        {/* Tab bar */}
        <div style={{ display: 'flex', gap: '6px' }}>
          {TABS.map((name, i) => (
            <button key={name} onClick={() => setTab(i)}
              style={{
                flex: 1, padding: '8px 4px',
                background: 'none', border: 'none', cursor: 'pointer',
                fontSize: '12px', fontWeight: i === tab ? 700 : 400,
                color: i === tab ? 'var(--terracotta)' : 'var(--charcoal)',
                borderBottom: `2px solid ${i === tab ? 'var(--terracotta)' : 'transparent'}`,
                transition: 'all 0.15s',
              }}>
              {name}{tabHasFilled(i) && <span aria-label="has fields filled from your notes" title="Fields filled from your notes" style={{ color: 'var(--terracotta)' }}> •</span>}
            </button>
          ))}
        </div>
      </div>

      {/* Content */}
      <div style={{ maxWidth: '600px', margin: '0 auto', padding: '24px' }}>
        {tabContent[tab]}
      </div>

      {/* Footer nav */}
      <div className="bar-center" style={{ '--bar-max': '600px',
        position: 'fixed', bottom: '60px', left: 0, right: 0,
        background: 'var(--white)', borderTop: '1px solid var(--sand-dark)',
        padding: '12px 24px',
        display: 'flex', gap: '12px', zIndex: 99,
      }}>
        {tab > 0 && (
          <button onClick={() => setTab(t => t - 1)}
            style={{
              flex: 1, padding: '14px',
              background: 'var(--sand)', border: 'none', borderRadius: '12px',
              fontWeight: 600, fontSize: '15px', cursor: 'pointer', color: 'var(--charcoal)',
            }}>
            Back
          </button>
        )}

        {tab < TABS.length - 1 ? (
          <button
            onClick={() => setTab(t => t + 1)}
            style={{
              flex: 2, padding: '14px',
              background: canAdvance() ? 'var(--terracotta)' : 'var(--sand-dark)',
              border: 'none', borderRadius: '12px',
              fontWeight: 600, fontSize: '15px', cursor: 'pointer', color: canAdvance() ? '#fff' : 'var(--warm-gray)',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
              transition: 'background 0.2s',
            }}>
            Next <ChevronRight size={16} />
          </button>
        ) : (
          <button
            onClick={handleSubmit}
            disabled={submitting || !fhAck}
            style={{
              flex: 2, padding: '14px',
              background: fhAck ? 'var(--terracotta)' : 'var(--sand-dark)',
              border: 'none', borderRadius: '12px',
              fontWeight: 600, fontSize: '15px',
              cursor: fhAck ? 'pointer' : 'not-allowed', color: fhAck ? '#fff' : 'var(--warm-gray)',
              opacity: submitting ? 0.7 : 1,
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
              transition: 'background 0.2s',
            }}>
            {submitting
              ? <><Loader size={16} style={{ animation: 'spin 0.7s linear infinite' }} /> {uploadProgress || 'Posting…'}</>
              : 'Post listing'}
          </button>
        )}
      </div>

      <BottomNav />
    </div>
  )
}
