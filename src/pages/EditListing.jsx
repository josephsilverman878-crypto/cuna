import { useState, useEffect, useRef } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import BottomNav from '../components/BottomNav'
import { scanDescription } from '../lib/fairHousing'
import DraftDescription from '../components/DraftDescription'
import ListingCheckup from '../components/ListingCheckup'
import { validateListing } from '../lib/listingQuality'
import { isDuplicateAddressError, DUPLICATE_ADDRESS_MESSAGE } from '../lib/flags'
import { PETS_POLICY_OPTIONS, PETS_POLICY_NOTE, petsPolicyLabel } from '../lib/petsPolicy'
import LocationCheck from '../components/LocationCheck'
import { geocodeColumns } from '../lib/geocode'
import { netEffective } from '../lib/netEffective'
import { embedUrl } from '../components/ListingMedia'
import SaleFinancialsFields, { saleColumns } from '../components/SaleFinancialsFields'
import { propertyTypeLabel } from '../lib/listingTypes'
import toast from 'react-hot-toast'
import { Loader, ChevronLeft, X, Upload, ChevronRight, AlertTriangle } from 'lucide-react'
import { statusesFor, statusLabel } from '../lib/listingStatus'
import { getOpenHousesForListing, addOpenHouse, updateOpenHouse, cancelOpenHouse, formatOpenHouse, isUpcoming, nyWallClockToIso, isoToNyFields } from '../lib/openHouses'

const TABS = ['Details', 'Costs & Fees', 'Amenities', 'Photos', 'Review']

export default function EditListing() {
  const { user } = useAuth()
  const { id } = useParams()
  const navigate = useNavigate()
  const [tab, setTab] = useState(0)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [uploadProgress, setUploadProgress] = useState('')
  const [photos, setPhotos] = useState([])
  const [existingPhotos, setExistingPhotos] = useState([])
  const [floorPlans, setFloorPlans] = useState([])
  const [existingFloorPlans, setExistingFloorPlans] = useState([])
  const planInputRef = useRef()
  const [dragging, setDragging] = useState(false)
  const [fhAck, setFhAck] = useState(false)
  const [status, setStatus] = useState('active')
  const [statusSaving, setStatusSaving] = useState(false)
  const [openHouses, setOpenHouses] = useState([])
  const [ohForm, setOhForm] = useState({ id: null, date: '', start: '', end: '' })
  const [ohSaving, setOhSaving] = useState(false)
  // The map point (LocationCheck). Loaded from the row; re-looked-up when the
  // address changes. The neighborhood comes from it, never from typing.
  const [geo, setGeo] = useState(null)
  const fileInputRef = useRef()

  const [form, setForm] = useState({
    address: '', city: '', state: 'NY', neighborhood: '', zip_code: '',
    price: '', bedrooms: '', bathrooms: '', sqft: '',
    description: '', available_date: '',
    security_deposit: '', application_fee: '', move_in_fee: '', other_fees: [],
    months_free: '', lease_term_months: '12', video_url: '', tour_3d_url: '',
    listing_type: 'rent', property_type: '',
    common_charges: '', maintenance: '', monthly_taxes: '', tax_deductible_pct: '', financing_allowed_pct: '',
    pets_policy: '',
    doorman: false, elevator: false, gym: false, laundry: false,
    dishwasher: false, hardwood: false, roof_deck: false,
    central_air: false, washer_dryer: false, parking: false, storage: false,
  })

  const fhScan = scanDescription(form.description)
  const neighborhoodName = geo?.neighborhoodName || (geo ? '' : form.neighborhood)
  const netPreview = netEffective(parseInt(form.price) || 0, parseFloat(form.months_free) || 0, parseInt(form.lease_term_months) || 12)
  const videoOk = !form.video_url.trim() || Boolean(embedUrl('video', form.video_url.trim()))
  const tourOk = !form.tour_3d_url.trim() || Boolean(embedUrl('tour', form.tour_3d_url.trim()))
  const isSaleForm = form.listing_type === 'sale'

  useEffect(() => { fetchListing() }, [id])

  async function fetchListing() {
    const { data, error } = await supabase
      .from('listings').select('*').eq('id', id).single()
    if (error || !data) { toast.error('Listing not found'); navigate('/dashboard'); return }
    // The poster, or the owner of the poster's brokerage team (the update
    // policy "Brokerage owners update team listings" lets the save through;
    // the select above only returned the row because a policy allowed it).
    if (data.poster_id !== user.id) {
      const { data: team } = await supabase.rpc('brokerage_team')
      const me = (team || []).find(m => m.user_id === user.id)
      const theirs = (team || []).some(m => m.user_id === data.poster_id)
      if (!me?.is_owner || !theirs) { toast.error('Not your listing'); navigate('/dashboard'); return }
    }

    const amenities = data.amenities || []
    setExistingPhotos(data.photos || [])
    setExistingFloorPlans(data.floor_plans || [])
    setStatus(data.status || 'active')
    const { data: ohRows, error: ohError } = await getOpenHousesForListing(id)
    if (ohError) console.error('Open houses fetch failed:', ohError)
    setOpenHouses(ohRows || [])
    setGeo(data.lat != null && data.lng != null ? {
      lat: data.lat, lng: data.lng, bbl: data.bbl, bin: data.bin,
      label: data.geocode_label, geocoded_at: data.geocoded_at,
      neighborhoodName: data.neighborhood_id ? data.neighborhood : null,
      neighborhoodLabel: data.neighborhood || null,
      neighborhoodKind: data.neighborhood_id ? 'neighborhood' : null,
    } : null)
    setForm({
      address: data.address || '',
      city: data.city || '',
      state: data.state || 'NY',
      neighborhood: data.neighborhood || '',
      zip_code: data.zip_code || '',
      price: data.price?.toString() || '',
      bedrooms: data.bedrooms?.toString() || '',
      bathrooms: data.bathrooms?.toString() || '',
      sqft: data.sqft?.toString() || '',
      description: data.description || '',
      available_date: data.available_date || '',
      security_deposit: data.security_deposit?.toString() || '',
      application_fee: data.application_fee?.toString() || '',
      move_in_fee: data.move_in_fee?.toString() || '',
      other_fees: data.other_fees || [],
      months_free: data.months_free && Number(data.months_free) > 0 ? String(Number(data.months_free)) : '',
      lease_term_months: data.lease_term_months ? String(data.lease_term_months) : '12',
      video_url: data.video_url || '',
      tour_3d_url: data.tour_3d_url || '',
      listing_type: data.listing_type === 'sale' ? 'sale' : 'rent',
      property_type: data.property_type || '',
      common_charges: data.common_charges?.toString() || '',
      maintenance: data.maintenance?.toString() || '',
      monthly_taxes: data.monthly_taxes?.toString() || '',
      tax_deductible_pct: data.tax_deductible_pct != null ? String(Number(data.tax_deductible_pct)) : '',
      financing_allowed_pct: data.financing_allowed_pct != null ? String(Number(data.financing_allowed_pct)) : '',
      pets_policy: data.pets_policy || '',
      doorman: amenities.includes('Doorman'),
      elevator: amenities.includes('Elevator'),
      gym: amenities.includes('Gym'),
      laundry: amenities.includes('Laundry'),
      dishwasher: amenities.includes('Dishwasher'),
      hardwood: amenities.includes('Hardwood floors'),
      roof_deck: amenities.includes('Roof deck'),
      central_air: amenities.includes('Central air'),
      washer_dryer: amenities.includes('Washer/dryer'),
      parking: amenities.includes('Parking'),
      storage: amenities.includes('Storage'),
    })
    setLoading(false)
  }

  function update(field, value) { setForm(f => ({ ...f, [field]: value })) }
  function toggleAmenity(key) { setForm(f => ({ ...f, [key]: !f[key] })) }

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

  // ── EXISTING PHOTO REMOVAL ──
  function removeExistingPhoto(i) {
    setExistingPhotos(prev => prev.filter((_, idx) => idx !== i))
  }

  // ── NEW PHOTO HANDLING ──
  function addFiles(files) {
    const remaining = 10 - existingPhotos.length - photos.length
    if (remaining <= 0) { toast.error('Maximum 10 photos'); return }
    const toAdd = Array.from(files).slice(0, remaining)
    const newPhotos = toAdd.map(file => ({ file, preview: URL.createObjectURL(file) }))
    setPhotos(prev => [...prev, ...newPhotos])
  }

  function removeNewPhoto(i) {
    setPhotos(prev => {
      URL.revokeObjectURL(prev[i].preview)
      return prev.filter((_, idx) => idx !== i)
    })
  }

  function onDragOver(e) { e.preventDefault(); setDragging(true) }
  function onDragLeave() { setDragging(false) }
  function onDrop(e) { e.preventDefault(); setDragging(false); addFiles(e.dataTransfer.files) }

  // Floor plans: up to 4 in total, kept under a floorplans/ folder so they
  // never mix with the photo carousel.
  function addFloorPlans(files) {
    const remaining = 4 - existingFloorPlans.length - floorPlans.length
    if (remaining <= 0) { toast.error('Maximum 4 floor plans'); return }
    const toAdd = Array.from(files).slice(0, remaining)
    setFloorPlans(prev => [...prev, ...toAdd.map(file => ({ file, preview: URL.createObjectURL(file) }))])
  }
  function removeFloorPlan(i) {
    setFloorPlans(prev => { URL.revokeObjectURL(prev[i].preview); return prev.filter((_, idx) => idx !== i) })
  }
  function removeExistingFloorPlan(i) {
    setExistingFloorPlans(prev => prev.filter((_, idx) => idx !== i))
  }

  async function uploadImages(items, folder, label) {
    if (!items.length) return []
    const urls = []
    for (let i = 0; i < items.length; i++) {
      setUploadProgress(`Uploading ${label} ${i + 1} of ${items.length}…`)
      const { file } = items[i]
      const ext = file.name.split('.').pop()
      const path = `${user.id}/${id}/${folder}${Date.now()}-${i}.${ext}`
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
  const uploadNewPhotos = () => uploadImages(photos, '', 'photo')
  const uploadNewFloorPlans = () => uploadImages(floorPlans, 'floorplans/', 'floor plan')

  async function handleSubmit() {
    // Fair housing gate — re-scan at submit time so the check can't be bypassed
    // by editing the description after an earlier pass.
    const scan = scanDescription(form.description)
    if (scan.blocked.length > 0) {
      toast.error('Your description may violate fair housing law. Please remove the highlighted language before saving.')
      setTab(0)
      return
    }
    if (!fhAck) {
      toast.error('Please confirm the fair housing acknowledgment before saving.')
      return
    }
    if (!form.pets_policy) {
      toast.error('Please choose a pets policy before saving.')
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
      setTab(1)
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
    const quality = validateListing({ form, photoCount: existingPhotos.length + photos.length })
    if (quality.length > 0) {
      toast.error(quality[0].message)
      setTab(quality[0].tab)
      return
    }

    setSubmitting(true)
    try {
      const amenitiesArray = Object.entries({
        doorman: 'Doorman', elevator: 'Elevator', gym: 'Gym',
        laundry: 'Laundry', dishwasher: 'Dishwasher', hardwood: 'Hardwood floors',
        roof_deck: 'Roof deck', central_air: 'Central air',
        washer_dryer: 'Washer/dryer', parking: 'Parking', storage: 'Storage',
      }).filter(([k]) => form[k]).map(([, v]) => v)

      const newUrls = await uploadNewPhotos()
      const allPhotos = [...existingPhotos, ...newUrls]
      const newPlanUrls = await uploadNewFloorPlans()
      const allFloorPlans = [...existingFloorPlans, ...newPlanUrls]

      const { error } = await supabase.from('listings').update({
        months_free: monthsFree,
        lease_term_months: leaseTerm,
        video_url: form.video_url.trim() || null,
        tour_3d_url: form.tour_3d_url.trim() || null,
        floor_plans: allFloorPlans,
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
        // listing_type itself is fixed (the database refuses a change); only
        // the sale fields travel.
        ...(({ listing_type, ...rest }) => rest)(saleColumns(form)),
        security_deposit: !isSaleForm && form.security_deposit ? parseInt(form.security_deposit) : null,
        application_fee: !isSaleForm && form.application_fee ? parseInt(form.application_fee) : null,
        move_in_fee: !isSaleForm && form.move_in_fee ? parseInt(form.move_in_fee) : null,
        other_fees: isSaleForm ? [] : form.other_fees
          .filter(f => f.description && f.amount)
          .map(f => ({ description: f.description, amount: parseInt(f.amount) })),
        amenities: amenitiesArray,
        pets_policy: form.pets_policy,
        available_date: form.available_date || null,
        photos: allPhotos,
      }).eq('id', id)

      if (error) throw error
      toast.success('Listing updated!')
      navigate('/dashboard')
    } catch (err) {
      toast.error(isDuplicateAddressError(err) ? DUPLICATE_ADDRESS_MESSAGE : (err.message || 'Failed to update listing'))
    } finally {
      setSubmitting(false)
      setUploadProgress('')
    }
  }

  const inputStyle = { marginTop: '6px' }
  const rowStyle = { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }

  const amenityBtn = (key, label) => (
    <button key={key} type="button" onClick={() => toggleAmenity(key)} style={{
      padding: '10px 14px', borderRadius: '10px',
      border: `2px solid ${form[key] ? 'var(--terracotta)' : 'var(--sand-dark)'}`,
      background: form[key] ? 'rgba(180,74,54,0.08)' : 'var(--white)',
      color: form[key] ? 'var(--terracotta)' : 'var(--warm-gray)',
      fontWeight: form[key] ? 600 : 400, fontSize: '14px',
      cursor: 'pointer', transition: 'all 0.15s', textAlign: 'left',
    }}>{label}</button>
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

  const totalPhotos = existingPhotos.length + photos.length

  const tabContent = [

    // ── TAB 0: DETAILS ──
    <div key="details" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
        <h3 style={{ fontFamily: 'var(--font-display)', fontSize: '18px', margin: 0 }}>Location</h3>
        <div>
          <label className="label">Street address *</label>
          <input required placeholder="123 Main St, Apt 4B" value={form.address}
            onChange={e => update('address', e.target.value)} style={inputStyle} />
        </div>
        <div style={rowStyle}>
          <div>
            <label className="label">City *</label>
            <input required placeholder="New York" value={form.city}
              onChange={e => update('city', e.target.value)} style={inputStyle} />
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
            onChange={e => update('zip_code', e.target.value)} style={inputStyle} />
        </div>

        <LocationCheck
          address={form.address} city={form.city} state={form.state} zip_code={form.zip_code}
          value={geo} onChange={setGeo}
          manualNeighborhood={form.neighborhood} onManualNeighborhood={v => update('neighborhood', v)}
        />
      </div>

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
        <h3 style={{ fontFamily: 'var(--font-display)', fontSize: '18px', margin: 0 }}>Unit details</h3>
        {isSaleForm && (
          <div style={{ fontSize: '13px', color: 'var(--charcoal-soft)', background: 'var(--sand)', borderRadius: '10px', padding: '10px 12px' }}>
            <strong>For sale</strong>{propertyTypeLabel(form.property_type) ? ` · ${propertyTypeLabel(form.property_type)}` : ''}. A listing cannot switch between rent and sale; post a new one instead.
          </div>
        )}
        <div>
          <label className="label">{isSaleForm ? 'Asking price ($) *' : 'Monthly rent ($) *'}</label>
          <input required type="number" min="1" placeholder={isSaleForm ? '850000' : '3500'} value={form.price}
            onChange={e => update('price', e.target.value)} style={inputStyle} />
        </div>
        <div style={rowStyle}>
          <div>
            <label className="label">Bedrooms *</label>
            <input required type="number" min="0" placeholder="2" value={form.bedrooms}
              onChange={e => update('bedrooms', e.target.value)} style={inputStyle} />
          </div>
          <div>
            <label className="label">Bathrooms *</label>
            <input required type="number" min="0.5" step="0.5" placeholder="1" value={form.bathrooms}
              onChange={e => update('bathrooms', e.target.value)} style={inputStyle} />
          </div>
        </div>
        <div style={rowStyle}>
          <div>
            <label className="label">Square footage</label>
            <input type="number" placeholder="850" value={form.sqft}
              onChange={e => update('sqft', e.target.value)} style={inputStyle} />
          </div>
          <div>
            <label className="label">Available date</label>
            <input type="date" value={form.available_date}
              onChange={e => update('available_date', e.target.value)} style={inputStyle} />
          </div>
        </div>
        <div>
          <label className="label">Description</label>
          <textarea rows={4} placeholder="Describe the apartment…"
            value={form.description} onChange={e => update('description', e.target.value)}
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

      <div className="card" style={{ marginTop: '16px' }}>
        <label className="label" htmlFor="listing-status">Status</label>
        <select
          id="listing-status"
          value={status}
          disabled={statusSaving}
          onChange={e => changeStatus(e.target.value)}
          style={{ ...inputStyle, cursor: 'pointer', fontWeight: 600 }}
        >
          {statusesFor(form.listing_type).map(st => (
            <option key={st.id} value={st.id}>{st.label}</option>
          ))}
        </select>
        <p style={{ fontSize: '12px', color: 'var(--warm-gray)', lineHeight: 1.55, margin: '8px 0 0' }}>
          Saved as soon as you pick it. Only Active and In contract appear in the feed and
          search; the listing stays viewable at its own link in every status, and renters can
          still request a tour. You can switch back to Active at any time.
        </p>
      </div>

      <div className="card" style={{ marginTop: '16px' }}>
        <label className="label">Open houses</label>
        <p style={{ fontSize: '12px', color: 'var(--warm-gray)', lineHeight: 1.55, margin: '6px 0 12px' }}>
          Shown on the listing page and as a tag in the feed. Renters who saved this listing are
          notified when you add, change or cancel one. Enter times as New York time; they are
          stored and shown that way no matter what clock this computer uses.
        </p>
        {openHouses.filter(isUpcoming).length === 0 && (
          <p style={{ fontSize: '13px', color: 'var(--warm-gray)', margin: '0 0 12px' }}>No upcoming open houses.</p>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '14px' }}>
          {openHouses.filter(o => new Date(o.ends_at).getTime() > Date.now()).map(oh => (
            <div key={oh.id} style={{
              display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px',
              padding: '10px 12px', borderRadius: '10px', background: 'var(--sand)',
              textDecoration: oh.cancelled_at ? 'line-through' : 'none', color: oh.cancelled_at ? 'var(--warm-gray)' : 'var(--charcoal)',
            }}>
              <span style={{ fontSize: '14px' }}>{formatOpenHouse(oh.starts_at, oh.ends_at)}{oh.cancelled_at ? ' (cancelled)' : ''}</span>
              {!oh.cancelled_at && (
                <span style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
                  <button type="button" className="btn-ghost" onClick={() => editOpenHouse(oh)} style={{ fontSize: '12px', padding: '6px 10px' }}>Edit</button>
                  <button type="button" className="btn-ghost" onClick={() => handleCancelOpenHouse(oh)} style={{ fontSize: '12px', padding: '6px 10px', color: 'var(--warm-gray)' }}>Cancel</button>
                </span>
              )}
            </div>
          ))}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr 1fr', gap: '8px' }}>
          <input type="date" aria-label="Open house date (New York)" value={ohForm.date} onChange={e => setOhForm(f => ({ ...f, date: e.target.value }))} />
          <input type="time" aria-label="Start time" value={ohForm.start} onChange={e => setOhForm(f => ({ ...f, start: e.target.value }))} />
          <input type="time" aria-label="End time" value={ohForm.end} onChange={e => setOhForm(f => ({ ...f, end: e.target.value }))} />
        </div>
        <div style={{ display: 'flex', gap: '8px', marginTop: '10px' }}>
          <button type="button" className="btn-secondary" onClick={saveOpenHouse} disabled={ohSaving} style={{ fontSize: '13px', padding: '10px 16px' }}>
            {ohSaving ? 'Saving…' : ohForm.id ? 'Save changes' : 'Add open house'}
          </button>
          {ohForm.id && (
            <button type="button" className="btn-ghost" onClick={() => setOhForm({ id: null, date: '', start: '', end: '' })} style={{ fontSize: '13px', padding: '10px 14px' }}>
              Stop editing
            </button>
          )}
        </div>
      </div>
    </div>,

    // ── TAB 1: COSTS & FEES (rent) / SALE DETAILS (sale) ──
    <div key="fees" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {isSaleForm ? (
        <SaleFinancialsFields form={form} update={update} inputStyle={inputStyle} rowStyle={rowStyle} showType={true} />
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
              onChange={e => update('security_deposit', e.target.value)} style={inputStyle} />
          </div>
          <div>
            <label className="label">Application fee ($)</label>
            <input type="number" min="0" placeholder="0" value={form.application_fee}
              onChange={e => update('application_fee', e.target.value)} style={inputStyle} />
          </div>
        </div>

        <div>
          <label className="label">Move-in fee ($)</label>
          <input type="number" min="0" placeholder="0" value={form.move_in_fee}
            onChange={e => update('move_in_fee', e.target.value)} style={inputStyle} />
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
              onChange={e => update('lease_term_months', e.target.value)} style={inputStyle} />
          </div>
          <div>
            <label className="label">Free months</label>
            <input type="number" min="0" max="11" step="0.5" placeholder="0" value={form.months_free}
              onChange={e => update('months_free', e.target.value)} style={inputStyle} />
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
        {totalPhotos}/10 photos. First photo is the cover. Remove existing or add new ones.
      </p>

      {/* Existing photos */}
      {existingPhotos.length > 0 && (
        <div style={{ marginBottom: '16px' }}>
          <p style={{ fontSize: '12px', color: 'var(--warm-gray)', marginBottom: '8px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px' }}>Current photos</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px' }}>
            {existingPhotos.map((url, i) => (
              <div key={i} style={{ position: 'relative', aspectRatio: '4/3' }}>
                <img src={url} alt="" style={{
                  width: '100%', height: '100%', objectFit: 'cover', borderRadius: '10px',
                  border: i === 0 && photos.length === 0 ? '2px solid var(--terracotta)' : '2px solid transparent',
                }} />
                {i === 0 && photos.length === 0 && (
                  <span style={{
                    position: 'absolute', bottom: '6px', left: '6px',
                    background: 'var(--terracotta)', color: '#fff',
                    fontSize: '10px', fontWeight: 700, padding: '2px 7px',
                    borderRadius: '4px', letterSpacing: '0.5px',
                  }}>COVER</span>
                )}
                <button type="button" onClick={() => removeExistingPhoto(i)} style={{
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
        </div>
      )}

      {/* New photos */}
      {photos.length > 0 && (
        <div style={{ marginBottom: '16px' }}>
          <p style={{ fontSize: '12px', color: 'var(--warm-gray)', marginBottom: '8px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px' }}>New photos</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px' }}>
            {photos.map((p, i) => (
              <div key={i} style={{ position: 'relative', aspectRatio: '4/3' }}>
                <img src={p.preview} alt="" style={{
                  width: '100%', height: '100%', objectFit: 'cover', borderRadius: '10px',
                  border: existingPhotos.length === 0 && i === 0 ? '2px solid var(--terracotta)' : '2px solid transparent',
                }} />
                <button type="button" onClick={() => removeNewPhoto(i)} style={{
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
        </div>
      )}

      {/* Drop zone */}
      {totalPhotos < 10 && (
        <div onDragOver={onDragOver} onDragLeave={onDragLeave} onDrop={onDrop}
          onClick={() => fileInputRef.current?.click()}
          style={{
            border: `2px dashed ${dragging ? 'var(--terracotta)' : 'var(--sand-dark)'}`,
            borderRadius: '14px', padding: '32px 24px',
            display: 'flex', flexDirection: 'column',
            alignItems: 'center', justifyContent: 'center', gap: '10px',
            cursor: 'pointer',
            background: dragging ? 'rgba(180,74,54,0.04)' : 'var(--sand)',
            transition: 'all 0.15s',
          }}>
          <Upload size={24} color={dragging ? 'var(--terracotta)' : 'var(--warm-gray)'} />
          <div style={{ textAlign: 'center' }}>
            <p style={{ fontWeight: 600, fontSize: '14px', margin: 0 }}>Add more photos</p>
            <p style={{ fontSize: '13px', color: 'var(--warm-gray)', margin: '4px 0 0' }}>{10 - totalPhotos} remaining</p>
          </div>
          <input ref={fileInputRef} type="file" accept="image/*" multiple
            onChange={e => { addFiles(e.target.files); e.target.value = '' }}
            style={{ display: 'none' }} />
        </div>
      )}
    </div>

    <div className="card">
      <h3 style={{ fontFamily: 'var(--font-display)', fontSize: '18px', marginBottom: '6px' }}>Floor plans</h3>
      <p style={{ fontSize: '13px', color: 'var(--warm-gray)', marginBottom: '14px' }}>
        Up to 4 images, shown in their own section, not in the photo carousel.
      </p>
      {(existingFloorPlans.length > 0 || floorPlans.length > 0) && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px', marginBottom: '12px' }}>
          {existingFloorPlans.map((url, i) => (
            <div key={url} style={{ position: 'relative', aspectRatio: '4/3' }}>
              <img src={url} alt={`Floor plan ${i + 1}`} style={{ width: '100%', height: '100%', objectFit: 'contain', borderRadius: '10px', background: 'var(--sand)' }} />
              <button type="button" onClick={() => removeExistingFloorPlan(i)} aria-label="Remove floor plan" style={{
                position: 'absolute', top: '6px', right: '6px', background: 'rgba(0,0,0,0.55)', border: 'none', borderRadius: '50%',
                width: '26px', height: '26px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: '#fff',
              }}><X size={13} /></button>
            </div>
          ))}
          {floorPlans.map((p, i) => (
            <div key={i} style={{ position: 'relative', aspectRatio: '4/3' }}>
              <img src={p.preview} alt="New floor plan" style={{ width: '100%', height: '100%', objectFit: 'contain', borderRadius: '10px', background: 'var(--sand)' }} />
              <button type="button" onClick={() => removeFloorPlan(i)} aria-label="Remove floor plan" style={{
                position: 'absolute', top: '6px', right: '6px', background: 'rgba(0,0,0,0.55)', border: 'none', borderRadius: '50%',
                width: '26px', height: '26px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: '#fff',
              }}><X size={13} /></button>
            </div>
          ))}
        </div>
      )}
      {existingFloorPlans.length + floorPlans.length < 4 && (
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
      <ListingCheckup form={form} photoCount={existingPhotos.length + photos.length} neighborhoodName={neighborhoodName}
        videoOk={videoOk} tourOk={tourOk} update={update} setTab={setTab} />
      <div className="card">
        <h3 style={{ fontFamily: 'var(--font-display)', fontSize: '18px', marginBottom: '16px' }}>Review changes</h3>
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
            ['Photos', `${totalPhotos} photo${totalPhotos !== 1 ? 's' : ''}${existingFloorPlans.length + floorPlans.length ? ` · ${existingFloorPlans.length + floorPlans.length} floor plan${existingFloorPlans.length + floorPlans.length !== 1 ? 's' : ''}` : ''}`],
            ['Video / 3D', [form.video_url.trim() && 'video', form.tour_3d_url.trim() && '3D tour'].filter(Boolean).join(', ') || 'None'],
            ['Pets', petsPolicyLabel(form.pets_policy) || 'Not selected'],
            ['Amenities', Object.entries({
              doorman: 'Doorman', elevator: 'Elevator', gym: 'Gym',
              laundry: 'Laundry', dishwasher: 'Dishwasher', hardwood: 'Hardwood floors',
              roof_deck: 'Roof deck', central_air: 'Central air',
              washer_dryer: 'Washer/dryer', parking: 'Parking', storage: 'Storage',
            }).filter(([k]) => form[k]).map(([, v]) => v).join(', ') || 'None'],
          ].map(([label, value]) => (
            <div key={label} style={{ display: 'flex', gap: '12px', fontSize: '14px' }}>
              <span style={{ color: 'var(--warm-gray)', minWidth: '90px', flexShrink: 0 }}>{label}</span>
              <span style={{ fontWeight: 500 }}>{value}</span>
            </div>
          ))}
        </div>
      </div>

      {fhScan.blocked.length > 0 && (
        <div className="card" style={{
          background: 'rgba(224,85,85,0.07)', border: '1px solid rgba(224,85,85,0.35)',
          display: 'flex', flexDirection: 'column', gap: '10px',
        }}>
          <p style={{ margin: 0, fontSize: '13px', fontWeight: 600, color: 'var(--pass-red)' }}>
            Fair housing issues must be fixed before saving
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

  // Open houses: add, edit and cancel slots on this listing. The date and time
  // typed here ARE New York times, whatever this computer's clock is set to:
  // nyWallClockToIso converts through America/New_York (DST included) and
  // isoToNyFields converts back for editing. Cancel sets cancelled_at --
  // nothing is ever deleted. Every failure is shown with its reason.
  function ohToIso(date, time) {
    return nyWallClockToIso(date, time)
  }
  async function saveOpenHouse() {
    const startsAt = ohToIso(ohForm.date, ohForm.start)
    const endsAt = ohToIso(ohForm.date, ohForm.end)
    if (!startsAt || !endsAt) { toast.error('Pick a date, a start time and an end time'); return }
    if (new Date(endsAt) <= new Date(startsAt)) { toast.error('The end time must be after the start time'); return }
    setOhSaving(true)
    const { data, error } = ohForm.id
      ? await updateOpenHouse(ohForm.id, startsAt, endsAt)
      : await addOpenHouse(id, startsAt, endsAt)
    setOhSaving(false)
    if (error) { toast.error(`Could not save the open house: ${error.message}`); return }
    setOpenHouses(prev => {
      const rest = prev.filter(o => o.id !== data.id)
      return [data, ...rest].sort((a, b) => new Date(b.starts_at) - new Date(a.starts_at))
    })
    setOhForm({ id: null, date: '', start: '', end: '' })
    toast.success(ohForm.id ? 'Open house updated' : 'Open house added')
  }
  function editOpenHouse(oh) {
    const s = isoToNyFields(oh.starts_at), e = isoToNyFields(oh.ends_at)
    setOhForm({ id: oh.id, date: s.date, start: s.time, end: e.time })
  }
  async function handleCancelOpenHouse(oh) {
    if (!window.confirm(`Cancel the open house on ${formatOpenHouse(oh.starts_at, oh.ends_at)}? Renters who saved this listing will be told.`)) return
    const { data, error } = await cancelOpenHouse(oh.id)
    if (error) { toast.error(`Could not cancel: ${error.message}`); return }
    setOpenHouses(prev => prev.map(o => o.id === data.id ? data : o))
    toast.success('Open house cancelled')
  }

  // Status is saved on its own, immediately, separate from the form: a poster
  // marking a place rented should not have to re-submit the whole listing.
  // There is no delete. Every failure is shown with its reason.
  async function changeStatus(newStatus) {
    if (!newStatus || newStatus === status) return
    setStatusSaving(true)
    const { data, error } = await supabase
      .from('listings')
      .update({ status: newStatus })
      .eq('id', id)
      .select('status')
      .maybeSingle()
    setStatusSaving(false)
    if (error) { toast.error(`Could not change status: ${error.message}`); return }
    if (!data) { toast.error('Could not change status: the listing was not updated'); return }
    setStatus(data.status)
    toast.success(`Marked ${statusLabel(data.status).toLowerCase()}`)
  }

  if (loading) return <div className="center" style={{ height: '100dvh' }}><div className="spinner" /></div>

  return (
    <div style={{ minHeight: '100dvh', background: 'var(--sand)', paddingBottom: '100px' }}>
      {/* Header */}
      <div className="bar-center" style={{
        '--bar-max': '600px',
        background: 'var(--white)', borderBottom: '1px solid var(--sand-dark)',
        padding: '16px 24px', position: 'sticky', top: 0, zIndex: 50,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '16px' }}>
          <button onClick={() => tab === 0 ? navigate('/dashboard') : setTab(t => t - 1)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--warm-gray)', display: 'flex' }}>
            <ChevronLeft size={24} />
          </button>
          <h1 style={{ fontFamily: 'var(--font-display)', fontSize: '22px', fontWeight: 600, flex: 1 }}>
            Edit listing
          </h1>
          <span style={{ fontSize: '13px', color: 'var(--warm-gray)' }}>{tab + 1} / {TABS.length}</span>
        </div>
        <div style={{ display: 'flex', gap: '6px' }}>
          {TABS.map((name, i) => (
            <button key={name} onClick={() => setTab(i)} style={{
              flex: 1, padding: '8px 4px', background: 'none', border: 'none', cursor: 'pointer',
              fontSize: '12px', fontWeight: i === tab ? 700 : 400,
              color: i === tab ? 'var(--terracotta)' : 'var(--charcoal)',
              borderBottom: `2px solid ${i === tab ? 'var(--terracotta)' : 'transparent'}`,
              transition: 'all 0.15s',
            }}>{name}</button>
          ))}
        </div>
      </div>

      {/* Content */}
      <div style={{ maxWidth: '600px', margin: '0 auto', padding: '24px' }}>
        {tabContent[tab]}
      </div>

      {/* Footer */}
      <div className="bar-center" style={{ '--bar-max': '600px',
        position: 'fixed', bottom: '60px', left: 0, right: 0,
        background: 'var(--white)', borderTop: '1px solid var(--sand-dark)',
        padding: '12px 24px', display: 'flex', gap: '12px', zIndex: 99,
      }}>
        {tab > 0 && (
          <button onClick={() => setTab(t => t - 1)} style={{
            flex: 1, padding: '14px', background: 'var(--sand)',
            border: 'none', borderRadius: '12px',
            fontWeight: 600, fontSize: '15px', cursor: 'pointer', color: 'var(--charcoal)',
          }}>Back</button>
        )}
        {tab < TABS.length - 1 ? (
          <button onClick={() => setTab(t => t + 1)} style={{
            flex: 2, padding: '14px', background: 'var(--terracotta)',
            border: 'none', borderRadius: '12px',
            fontWeight: 600, fontSize: '15px', cursor: 'pointer', color: '#fff',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
          }}>Next <ChevronRight size={16} /></button>
        ) : (
          <button onClick={handleSubmit} disabled={submitting || !fhAck} style={{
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
              ? <><Loader size={16} style={{ animation: 'spin 0.7s linear infinite' }} /> {uploadProgress || 'Saving…'}</>
              : 'Save changes'}
          </button>
        )}
      </div>

      <BottomNav />
    </div>
  )
} 
