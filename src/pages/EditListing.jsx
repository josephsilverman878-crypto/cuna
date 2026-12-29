import { useState, useEffect, useRef } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { scanDescription } from '../lib/fairHousing'
import ListingCheckup from '../components/ListingCheckup'
import { validateListing } from '../lib/listingQuality'
import { isDuplicateAddressError, DUPLICATE_ADDRESS_MESSAGE } from '../lib/listingFlags'
import { friendlyDbError, statusChangeError } from '../lib/friendlyError'
import { embedUrl } from '../components/ListingMedia'
import SaleFinancialsFields from '../components/SaleFinancialsFields'
import { leaseTerms, listingColumns, netPreview as netPreviewOf } from '../components/post/listingColumns'
import { propertyTypeLabel } from '../lib/listingTypes'
import toast from 'react-hot-toast'
import { CloudOff } from 'lucide-react'
import { statusesFor, statusLabel } from '../lib/listingStatus'
import { getOpenHousesForListing, addOpenHouse, updateOpenHouse, cancelOpenHouse, formatOpenHouse, isUpcoming, nyWallClockToIso, isoToNyFields } from '../lib/openHouses'
import { Badge, Button, Card, ConfirmDialog, EmptyState, Field } from '../components/ui'
import { PageHeader } from '../components/shell'
import FormShell from '../components/post/FormShell'
import { FormCard, Group, Notice } from '../components/post/FormBits'
import { Part, Parts, SummaryCard, useParts } from '../components/post/Parts'
import { PART_IDS, cardListing, partForTab, partList, partSummary, partTodo, todoRows } from '../components/post/partRules'
import ListingAgentsSection from '../components/team/ListingAgentsSection'
import {
  AmenitiesCard, DescriptionCard, FairHousingCard, FloorPlansCard, LocationCard, MAX_FLOOR_PLANS, MAX_PHOTOS,
  MediaCard, PetsCard, PhotosCard, RentCostsCards, ReviewCard, UnitCard,
} from '../components/post/ListingSections'
import { amenityFlags, fieldErrors, formProblem, missingColumnMessage, reviewRows, totalDueAtSigning } from '../components/post/formHelpers'
import { addNotes, moveToFront, orderPhotos, pickImages, resizePhotos } from '../lib/photoResize'
import { uploadListingImages } from '../lib/photoUpload'
import { needsPhotosFirst, NEEDS_PHOTOS_MESSAGE } from '../lib/listingStatus'
import { REVIEW_MESSAGE, assessListing, blockMessage, hashToBigintText } from '../lib/listingRisk'
import { listingReview, loadRiskFacts, riskSqlReady, storePhotoHashes } from '../lib/listingRiskFacts'
import { hashImages } from '../lib/photoHash'
import RiskNotice, { RiskList } from '../components/post/RiskNotice'
import '../styles/pages/post.css'
import { ROUTES } from '../lib/nav'

// The parts of this page: status first, then the four parts of the Cuna.
const EDIT_PART_IDS = ['status', ...PART_IDS]

export default function EditListing() {
  const { user } = useAuth()
  const { id } = useParams()
  const navigate = useNavigate()
  const [loading, setLoading] = useState(true)
  // The listing could not be loaded (not "it does not exist": a failed request).
  const [loadError, setLoadError] = useState(false)
  // The poster has pressed Save changes at least once: show what to fix next to each field.
  const [tried, setTried] = useState(false)
  // The last save failed: say so on the page, with a way to try again.
  const [saveError, setSaveError] = useState('')
  // The open house the poster is being asked about cancelling.
  const [ohAsking, setOhAsking] = useState(null)
  const [ohCancelling, setOhCancelling] = useState(false)

  // The same closed-up layout as Post your Cuna (src/components/post/Parts.jsx):
  // "Status and open houses", which save right away, then the four parts of
  // the Cuna, one open at a time. "Open tab n" (validateListing, the checkup)
  // opens that part and scrolls to it; 4 is the block under them.
  const P = useParts(EDIT_PART_IDS, 'status')
  const setTab = (n) => P.jump(partForTab(n))
  const [submitting, setSubmitting] = useState(false)
  const [uploadProgress, setUploadProgress] = useState('')
  const [photos, setPhotos] = useState([])
  const [existingPhotos, setExistingPhotos] = useState([])
  const [floorPlans, setFloorPlans] = useState([])
  const [existingFloorPlans, setExistingFloorPlans] = useState([])
  const [fhAck, setFhAck] = useState(false)
  const [status, setStatus] = useState('active')
  const [statusSaving, setStatusSaving] = useState(false)
  const [openHouses, setOpenHouses] = useState([])
  const [ohForm, setOhForm] = useState({ id: null, date: '', start: '', end: '' })
  const [ohSaving, setOhSaving] = useState(false)
  // The map point (LocationCheck). Loaded from the row; re-looked-up when the
  // address changes. The neighborhood comes from it, never from typing.
  const [geo, setGeo] = useState(null)
  // A new photo was made the cover, so it is saved ahead of the photos
  // already on the listing (orderPhotos in src/lib/photoResize.js).
  const [newFirst, setNewFirst] = useState(false)
  // Photos being made smaller before they are added.
  const [preparing, setPreparing] = useState('')
  // The listing as it was loaded, to tell whether anything has changed
  // (leaving asks first) and how many photos are really saved on it.
  const loaded = useRef({ form: '', photos: '[]', plans: '[]', geo: '', photoCount: 0, held: false })
  // Saved off market with no photos (the upload failed when it was posted):
  // it goes Active by itself when photos are saved.
  const [held, setHeld] = useState(false)
  const geoKey = (g) => (g ? `${g.lat},${g.lng},${g.bbl || ''}` : '')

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
  // Wording and price, as the poster types (the rest is checked on Save).
  const typedRisk = assessListing({ description: form.description, listingType: form.listing_type, price: form.price, bedrooms: form.bedrooms })
  // The listing risk check found medium reasons: { risk, ctx } while asking.
  const [riskAsk, setRiskAsk] = useState(null)
  // 68-no-fake-listings.sql is applied: medium reasons are looked at by Cuna.
  const [riskReviewed, setRiskReviewed] = useState(false)
  useEffect(() => { riskSqlReady(supabase).then(setRiskReviewed) }, [])
  const neighborhoodName = geo?.neighborhoodName || (geo ? '' : form.neighborhood)
  const netPreview = netPreviewOf(form)
  const videoOk = !form.video_url.trim() || Boolean(embedUrl('video', form.video_url.trim()))
  const tourOk = !form.tour_3d_url.trim() || Boolean(embedUrl('tour', form.tour_3d_url.trim()))
  const isSaleForm = form.listing_type === 'sale'

  useEffect(() => { fetchListing() }, [id])

  async function fetchListing() {
    setLoading(true); setLoadError(false)
    const { data, error } = await supabase
      .from('listings').select('*').eq('id', id).single()
    // PGRST116 is "no such row" (or not one this person may see) and 22P02
    // is a link whose id is not a listing id at all: both are "not found",
    // and trying again cannot help. Anything else is a failed request: stay
    // here and offer to try again.
    if (error && error.code !== 'PGRST116' && error.code !== '22P02') { console.error('Listing fetch failed:', error); setLoadError(true); setLoading(false); return }
    if (error || !data) { toast.error('Cuna not found'); navigate('/dashboard'); return }
    // The poster, or the owner of the poster's brokerage team (the update
    // policy "Brokerage owners update team listings" lets the save through;
    // the select above only returned the row because a policy allowed it).
    if (data.poster_id !== user.id) {
      const { data: team } = await supabase.rpc('brokerage_team')
      const me = (team || []).find(m => m.user_id === user.id)
      const theirs = (team || []).some(m => m.user_id === data.poster_id)
      if (!me?.is_owner || !theirs) { toast.error('Not your Cuna'); navigate('/dashboard'); return }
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
    const isHeld = data.status === 'off_market' && (data.photos || []).length === 0
    setHeld(isHeld)
    setNewFirst(false)
    const loadedForm = {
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
      ...amenityFlags(amenities),
    }
    setForm(loadedForm)
    loaded.current = {
      form: JSON.stringify(loadedForm), photos: JSON.stringify(data.photos || []), plans: JSON.stringify(data.floor_plans || []),
      geo: data.lat != null && data.lng != null ? geoKey(data) : '', photoCount: (data.photos || []).length, held: isHeld,
    }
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

  // ── EXISTING PHOTO REMOVAL ──
  function removeExistingPhoto(i) {
    setExistingPhotos(prev => prev.filter((_, idx) => idx !== i))
  }

  // ── NEW PHOTO HANDLING ──
  // Each file is made smaller first (src/lib/photoResize.js); one the browser
  // cannot open is added as it is.
  async function shrink(files, label) {
    const unopened = []
    const small = await resizePhotos(files, { onProgress: (i, n) => setPreparing(`Getting ${label} ${i + 1} of ${n} ready...`), onUnopened: f => unopened.push(f) })
    setPreparing('')
    return { items: small.map(file => ({ file, preview: URL.createObjectURL(file) })), unopened }
  }

  // Nothing picked is dropped without a word (src/lib/photoResize.js, addNotes).
  async function addFiles(files) {
    const picked = pickImages(files, MAX_PHOTOS - existingPhotos.length - photos.length)
    const { items: newPhotos, unopened } = await shrink(picked.files, 'photo')
    addNotes({ ...picked, added: newPhotos.length, unopened, what: 'photos', max: MAX_PHOTOS }).forEach(n => toast.error(n))
    setPhotos(prev => [...prev, ...newPhotos].slice(0, Math.max(0, MAX_PHOTOS - existingPhotos.length)))
  }

  // The first photo is the cover. It can be one already on the listing or a new one.
  function coverFromSaved(i) { setExistingPhotos(prev => moveToFront(prev, i)); setNewFirst(false) }
  function coverFromNew(i) { setPhotos(prev => moveToFront(prev, i)); setNewFirst(true) }

  function removeNewPhoto(i) {
    if (i === 0) setNewFirst(false)
    setPhotos(prev => {
      URL.revokeObjectURL(prev[i].preview)
      return prev.filter((_, idx) => idx !== i)
    })
  }

  // Floor plans: up to 4 in total, kept under a floorplans/ folder so they
  // never mix with the photo carousel.
  async function addFloorPlans(files) {
    const picked = pickImages(files, MAX_FLOOR_PLANS - existingFloorPlans.length - floorPlans.length)
    const { items: added, unopened } = await shrink(picked.files, 'floor plan')
    addNotes({ ...picked, added: added.length, unopened, what: 'floor plans', max: MAX_FLOOR_PLANS }).forEach(n => toast.error(n))
    setFloorPlans(prev => [...prev, ...added].slice(0, Math.max(0, MAX_FLOOR_PLANS - existingFloorPlans.length)))
  }
  function removeFloorPlan(i) {
    setFloorPlans(prev => { URL.revokeObjectURL(prev[i].preview); return prev.filter((_, idx) => idx !== i) })
  }
  function removeExistingFloorPlan(i) {
    setExistingFloorPlans(prev => prev.filter((_, idx) => idx !== i))
  }

  // Photos also get a card-size copy stored next to them (src/lib/photoUpload.js).
  async function uploadImages(items, folder, label) {
    if (!items.length) return []
    const urls = await uploadListingImages({
      storage: supabase.storage, userId: user.id, listingId: id, items, folder, withCards: folder === '',
      onProgress: (i, n) => setUploadProgress(`Uploading ${label} ${i + 1} of ${n}...`),
    })
    setUploadProgress('')
    return urls
  }
  const uploadNewPhotos = () => uploadImages(photos, '', 'photo')
  const uploadNewFloorPlans = () => uploadImages(floorPlans, 'floorplans/', 'floor plan')

  async function handleSubmit() {
    setTried(true)
    setSaveError('')
    // Fair housing gate: re-scan at submit time so the check can't be bypassed
    // by editing the description after an earlier pass.
    const scan = scanDescription(form.description)
    if (scan.blocked.length > 0) {
      toast.error('The description may break fair housing law. Remove the highlighted wording.')
      setTab(0)
      return
    }
    if (!fhAck) {
      toast.error('Tick the fair housing box first.')
      return
    }
    if (!form.pets_policy) {
      toast.error('Choose a pets policy.')
      setTab(2)
      return
    }
    if (!videoOk || !tourOk) {
      toast.error(!videoOk ? 'The video link must be a YouTube or Vimeo link.' : 'The 3D tour link must be a Matterport link.')
      setTab(3)
      return
    }
    if (isSaleForm && !form.property_type) {
      toast.error('Choose a property type for a Cuna for sale.')
      setTab(1)
      return
    }
    const { monthsFree, leaseTerm } = leaseTerms(form)
    if (monthsFree < 0 || monthsFree >= leaseTerm || leaseTerm < 1 || leaseTerm > 36) {
      toast.error('Free months must be less than the lease term (1 to 36 months).')
      setTab(1)
      return
    }

    // The borough is one of the five, and no "other fee" is half filled in.
    const problem = formProblem(form)
    if (problem) {
      toast.error(problem.message)
      setTab(problem.tab)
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

    // The listing risk check (src/lib/listingRisk.js), as on Post listing.
    // High: not saved. Medium: the poster is asked first. (No posting pace
    // here: an edit adds no listing.)
    setSubmitting(true)
    let ctx = { reviewed: false, hashes: [] }
    let risk
    try {
      const reviewed = await riskSqlReady(supabase)
      const hashes = await hashImages(photos.map(p => p.file))
      const facts = await loadRiskFacts(supabase, { posterId: user.id, listingId: id, form, neighborhoodName, hashKnown: !reviewed })
      risk = assessListing({
        description: form.description, listingType: form.listing_type, price: form.price, bedrooms: form.bedrooms,
        address: form.address, posterId: user.id, ...facts, own: undefined, newHashes: hashes,
      })
      ctx = { reviewed, hashes }
    } catch {
      risk = assessListing({ description: form.description, listingType: form.listing_type, price: form.price, bedrooms: form.bedrooms })
    } finally {
      setSubmitting(false)
    }
    if (risk.level === 'high') {
      const message = blockMessage(risk).replace(/^Not posted:/, 'Not saved:')
      setSaveError(message)
      toast.error(message)
      setTab(0)
      return
    }
    if (risk.level === 'medium') {
      setRiskAsk({ risk, ctx })
      return
    }
    await saveChanges(ctx)
  }

  // Everything checked: upload the new pictures and save.
  async function saveChanges(ctx) {
    setRiskAsk(null)
    setSubmitting(true)
    try {
      const newUrls = await uploadNewPhotos()
      const allPhotos = orderPhotos(existingPhotos, newUrls, newFirst)
      const newPlanUrls = await uploadNewFloorPlans()
      const allFloorPlans = [...existingFloorPlans, ...newPlanUrls]
      // With 68: the new photos' picture hashes, before the save that may
      // put the listing live.
      if (ctx.reviewed && newUrls.length > 0) {
        await storePhotoHashes(supabase, id, ctx.hashes.map((h, i) => ({ index: Math.min(59, existingPhotos.length + i), bigint: hashToBigintText(h) })))
      }

      // A listing held off market for having no photos goes Active in the
      // same write that gives it photos (that is the moment renters with a
      // matching saved search are told). Any other status is left alone.
      // A status the poster chose on this page since it loaded (Rented, De-listed) is theirs and stays.
      const goLive = held && status === 'off_market' && allPhotos.length > 0
      // Every column the form decides (src/components/post/listingColumns.js,
      // shared with Post listing). `edit: true` leaves listing_type out: it is
      // fixed (the database refuses a change); only the sale fields travel.
      const save = (extra) => supabase.from('listings').update({
        ...extra,
        ...listingColumns(form, { neighborhoodName, geo, edit: true }),
        floor_plans: allFloorPlans,
        photos: allPhotos,
      }).eq('id', id).select('id, status')

      let { data: savedRows, error } = await save(goLive ? { status: 'active' } : {})
      // A live listing already has this address and unit: save everything
      // else, leave this one off market, and say why.
      const duplicate = goLive && isDuplicateAddressError(error)
      if (duplicate) ({ data: savedRows, error } = await save({}))
      if (error) throw error
      // The database answers "no error" when it changed nothing (a listing
      // this person may no longer edit), so "updated" is said only for a row
      // that really came back.
      if (!savedRows || savedRows.length === 0) throw new Error('Nothing was saved. This Cuna may no longer be yours to edit. Reload and try again.')
      // Asked to go live, still off market: 68 held it for a look by Cuna.
      const waiting = goLive && !duplicate && savedRows[0].status && savedRows[0].status !== 'active'
      if (duplicate) toast.error('Saved, but still off market. ' + DUPLICATE_ADDRESS_MESSAGE)
      else if (waiting) toast((await listingReview(supabase, id))?.held ? REVIEW_MESSAGE : 'Saved, but still off market.', { duration: 8000 })
      else toast.success(goLive ? 'Saved. It is live.' : 'Cuna updated.')
      navigate('/dashboard')
    } catch (err) {
      console.error('Edit listing save failed:', err)
      const message = missingColumnMessage(err) || friendlyDbError(err, 'Not saved. Check your connection and try again.')
      setSaveError(message)
      toast.error(message)
    } finally {
      setSubmitting(false)
      setUploadProgress('')
    }
  }

  // Open houses: add, edit and cancel slots on this listing. The date and time
  // typed here ARE New York times, whatever this computer's clock is set to:
  // nyWallClockToIso converts through America/New_York (DST included) and
  // isoToNyFields converts back for editing. Cancel sets cancelled_at:
  // nothing is ever deleted. Every failure is shown with its reason.
  function ohToIso(date, time) {
    return nyWallClockToIso(date, time)
  }
  async function saveOpenHouse() {
    const startsAt = ohToIso(ohForm.date, ohForm.start)
    const endsAt = ohToIso(ohForm.date, ohForm.end)
    if (!startsAt || !endsAt) { toast.error('Pick a date, a start and an end'); return }
    if (new Date(endsAt) <= new Date(startsAt)) { toast.error('The end must be after the start'); return }
    // No open houses in the past: a new one starts later than now, and one
    // being changed must not already be over.
    if (new Date(ohForm.id ? endsAt : startsAt).getTime() <= Date.now()) { toast.error('That time has passed. Pick a later one.'); return }
    setOhSaving(true)
    const { data, error } = ohForm.id
      ? await updateOpenHouse(ohForm.id, startsAt, endsAt)
      : await addOpenHouse(id, startsAt, endsAt)
    setOhSaving(false)
    if (error) { console.error('Open house save failed:', error); toast.error(friendlyDbError(error, 'Not saved. Try again.')); return }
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
  // Asked first in a ConfirmDialog (ohAsking); this runs on "Cancel open house".
  async function handleCancelOpenHouse(oh) {
    setOhCancelling(true)
    const { data, error } = await cancelOpenHouse(oh.id)
    setOhCancelling(false)
    setOhAsking(null)
    if (error) { console.error('Open house cancel failed:', error); toast.error(friendlyDbError(error, 'Not cancelled. Try again.')); return }
    setOpenHouses(prev => prev.map(o => o.id === data.id ? data : o))
    toast.success('Open house cancelled')
  }

  // Status is saved on its own, immediately, separate from the form: a poster
  // marking a place rented should not have to re-submit the whole listing.
  // There is no delete. Every failure is shown with its reason.
  async function changeStatus(newStatus) {
    if (!newStatus || newStatus === status) return
    // Never live with no photos. Photos count once they are saved.
    if (needsPhotosFirst({ photos: new Array(loaded.current.photoCount) }, newStatus)) {
      toast.error(`${NEEDS_PHOTOS_MESSAGE} Add at least 3 and press Save changes.`)
      P.jump('photos')
      return
    }
    setStatusSaving(true)
    const { data, error } = await supabase
      .from('listings')
      .update({ status: newStatus })
      .eq('id', id)
      .select('status')
      .maybeSingle()
    setStatusSaving(false)
    if (error || !data) { if (error) console.error('Status change failed:', error); toast.error(statusChangeError(error)); return }
    setStatus(data.status)
    // Asked for Active, still off market: 68 is holding it for a look by Cuna.
    if (data.status !== newStatus) {
      const review = await listingReview(supabase, id)
      toast(review?.held ? REVIEW_MESSAGE : `Still ${statusLabel(data.status).toLowerCase()}.`, { duration: 8000 })
      return
    }
    toast.success(`Marked ${statusLabel(data.status).toLowerCase()}`)
  }

  // ── WHAT THE FORM SHOWS ──────────────────────────────────────
  const totalPhotos = existingPhotos.length + photos.length
  const totalPlans = existingFloorPlans.length + floorPlans.length

  if (loading) {
    return (
      <div className="pl-page">
        <PageHeader title="Edit Cuna" fallback={ROUTES.listings} />
        <div className="pl-center pl-stack" aria-busy="true">
          <span className="sr-only" role="status">Loading the Cuna</span>
          {[0, 1].map(n => (
            <Card key={n} className="pl-skeleton" aria-hidden="true">
              <div className="skeleton pl-sk-title" />
              <div className="skeleton pl-sk-label" />
              <div className="skeleton pl-sk-input" />
              <div className="skeleton pl-sk-label" />
              <div className="skeleton pl-sk-input" />
              {n === 1 && <div className="skeleton pl-sk-area" />}
            </Card>
          ))}
        </div>
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="pl-page">
        <PageHeader title="Edit Cuna" fallback={ROUTES.listings} />
        <div className="pl-center">
          <EmptyState icon={CloudOff} tone="alert" title="This did not load"
            text="Check your connection and try again.">
            <Button onClick={fetchListing}>Try again</Button>
            <Button variant="secondary" onClick={() => navigate('/dashboard')}>Back to Dashboard</Button>
          </EmptyState>
        </div>
      </div>
    )
  }

  // Hints only: they describe the gates in handleSubmit. Shown next to a
  // field once the poster has pressed Save changes, or closed that part with "Done".
  const allErrors = fieldErrors({ form, photoCount: totalPhotos })
  const errorsFor = (partId) => (tried || P.tried[partId] ? allErrors : {})
  const parts = partList(isSaleForm)
  const riskMessage = typedRisk.level === 'high' ? blockMessage(typedRisk) : ''
  // On this page the property type of a sale is asked for in the costs part.
  const todo = Object.fromEntries(parts.map(part => [part.id, partTodo(part.id, {
    form, errors: allErrors, photoCount: totalPhotos, videoOk, tourOk, fhBlocked: fhScan.blocked.length, riskMessage, typeIn: 'costs',
  })]))
  const left = parts.filter(part => todo[part.id].length > 0)
  const leftCount = left.reduce((n, part) => n + todo[part.id].length, 0)
  const next = left[0]
  const ticks = fhAck ? [] : [{ key: 'fair-housing', id: 'review', label: 'Fair housing', what: 'Tick the fair housing box' }]
  const stillToDo = todoRows({ parts, todo, ticks })
  const partAfter = (partId) => {
    const rest = parts.slice(parts.findIndex(part => part.id === partId) + 1)
    return (rest.find(part => todo[part.id].length > 0) || rest[0])?.id || null
  }
  const partProps = (part, i) => ({
    id: part.id, n: i + 2, label: part.label,
    summary: partSummary(part.id, { form, photoCount: totalPhotos, planCount: totalPlans }),
    count: todo[part.id].length, warn: tried || Boolean(P.tried[part.id]),
    open: P.open === part.id, onToggle: () => P.toggle(part.id),
    onDone: () => P.done(part.id, todo[part.id].length > 0, partAfter(part.id)),
  })
  const fees = { add: addOtherFee, change: updateOtherFee, remove: removeOtherFee }
  // In the order they are saved: the photos already on the listing, then the new ones.
  // (A new photo made the cover goes first: orderPhotos.)
  const photoItems = orderPhotos(
    existingPhotos.map((url, i) => ({
      key: `saved-${url}`, src: url, alt: `Photo ${i + 1}`, name: `photo ${i + 1}`, isNew: false, onRemove: () => removeExistingPhoto(i),
      onMakeCover: () => coverFromSaved(i),
    })),
    photos.map((p, i) => ({
      key: p.preview, src: p.preview, alt: `New photo ${i + 1}`, name: `new photo ${i + 1}`, isNew: true, onRemove: () => removeNewPhoto(i),
      onMakeCover: () => coverFromNew(i),
    })),
    newFirst,
  )
  const dirty = !submitting && (
    JSON.stringify(form) !== loaded.current.form || photos.length > 0 || floorPlans.length > 0
    || JSON.stringify(existingPhotos) !== loaded.current.photos || JSON.stringify(existingFloorPlans) !== loaded.current.plans
    || geoKey(geo) !== loaded.current.geo
  )
  const planItems = [
    ...existingFloorPlans.map((url, i) => ({
      key: `saved-${i}-${url}`, src: url, alt: `Floor plan ${i + 1}`, name: `floor plan ${i + 1}`, isNew: false, onRemove: () => removeExistingFloorPlan(i),
    })),
    ...floorPlans.map((p, i) => ({
      key: p.preview, src: p.preview, alt: `New floor plan ${i + 1}`, name: `new floor plan ${i + 1}`, isNew: true, onRemove: () => removeFloorPlan(i),
    })),
  ]
  const comingOpenHouses = openHouses.filter(o => new Date(o.ends_at).getTime() > Date.now())

  const comingCount = comingOpenHouses.filter(o => !o.cancelled_at).length
  const statusSummary = `${statusLabel(status)} · ${comingCount === 0 ? 'no open houses' : comingCount === 1 ? '1 open house' : `${comingCount} open houses`}`

  const barText = submitting
    ? (uploadProgress || 'Saving...')
    : saveError
      ? <><strong>Not saved.</strong> {saveError}</>
      : next
        ? <><strong>{leftCount} {leftCount === 1 ? 'thing' : 'things'} left.</strong> Next: {next.label}.</>
        : !fhAck
          ? <><strong>Almost there.</strong> Tick the fair housing box to save.</>
          : <><strong>Ready to save.</strong> Changes show right away.</>

  return (
    <>
      <FormShell
        title="Edit Cuna" subtitle={form.address || undefined}
        dirty={dirty}
        leaveMessage="Your changes are not saved. Leave now and they are lost."
        bar={{
          text: barText,
          children: (
            <>
              {next && !submitting && <Button variant="text" onClick={() => P.jump(next.id)}>Go to {next.label}</Button>}
              {!next && !fhAck && !submitting && <Button variant="text" onClick={() => P.jump('review')}>Go to the last step</Button>}
              <Button onClick={handleSubmit} disabled={!fhAck || Boolean(preparing)} loading={submitting}>{submitting ? 'Saving...' : 'Save changes'}</Button>
            </>
          ),
        }}
        rail={(
          <SummaryCard listing={cardListing(form, { neighborhoodName, geo, photos: existingPhotos })}
            note={existingPhotos.length === 0 ? 'Your cover photo shows here once it is saved.' : undefined}
            rows={stillToDo} onJump={P.jump} total={isSaleForm ? null : totalDueAtSigning(form)} emptyText="Nothing left to do">
            <ReviewCard title="Your Cuna at a glance"
              rows={reviewRows({ form, neighborhoodName, geo, photoCount: totalPhotos, planCount: totalPlans, netPreview })} />
          </SummaryCard>
        )}
        last={(
          <Group id="review" title="Check and save">
            <ListingCheckup form={form} photoCount={totalPhotos} neighborhoodName={neighborhoodName}
              videoOk={videoOk} tourOk={tourOk} update={update} setTab={setTab} typeTab={1} />
            <FairHousingCard fhScan={fhScan} fhAck={fhAck} setFhAck={setFhAck} onEdit={() => setTab(0)} doing="saving" />
            {saveError && !submitting && (
              <Notice tone="danger" role="alert" title="Not saved">
                {saveError} What you typed is still here.
                <div className="pl-note-actions"><Button variant="secondary" size="sm" onClick={handleSubmit}>Try again</Button></div>
              </Notice>
            )}
          </Group>
        )}
      >
        <p className="pl-lede">
          Status and open houses save right away. Everything else saves with Save changes.
        </p>

        {held && status === 'off_market' && (
          <Notice tone="warning" role="status" title="Off market: no photos">
            Add at least 3 photos and save, and it goes live.
            <div className="pl-note-actions"><Button variant="secondary" size="sm" onClick={() => P.jump('photos')}>Go to photos</Button></div>
          </Notice>
        )}

        <Parts>
          <Part id="status" n={1} label="Status and open houses" summary={statusSummary}
            open={P.open === 'status'} onToggle={() => P.toggle('status')}>
          <FormCard title="Status" aside={<Badge tone="success">Saves right away</Badge>}>
            <Field label="Status" as="select" value={status} disabled={statusSaving}
              onChange={e => changeStatus(e.target.value)}
              hint="Only Active and In contract show in Browse. The Cuna keeps its own link in every status, and people can still request a tour.">
              {statusesFor(form.listing_type).map(st => (
                <option key={st.id} value={st.id}>{st.label}</option>
              ))}
            </Field>
            {statusSaving && <p className="pl-status" role="status">Saving...</p>}
          </FormCard>

          <FormCard title="Open houses" aside={<Badge tone="success">Saves right away</Badge>}
            hint="Shown on the Cuna and in Browse. People who saved this Cuna are told of any change.">
            {openHouses.filter(isUpcoming).length === 0 && <p className="pl-sub">No open houses yet.</p>}
            {comingOpenHouses.length > 0 && (
              <div className="pl-stack">
                {comingOpenHouses.map(oh => (
                  <div key={oh.id} className={'pl-oh' + (oh.cancelled_at ? ' is-cancelled' : '')}>
                    <span>{formatOpenHouse(oh.starts_at, oh.ends_at)}{oh.cancelled_at ? ' (cancelled)' : ''}</span>
                    {!oh.cancelled_at && (
                      <span className="pl-oh-actions">
                        <Button variant="text" size="sm" aria-label={`Edit the open house on ${formatOpenHouse(oh.starts_at, oh.ends_at)}`} onClick={() => editOpenHouse(oh)}>Edit</Button>
                        <Button variant="text" size="sm" aria-label={`Cancel the open house on ${formatOpenHouse(oh.starts_at, oh.ends_at)}`} onClick={() => setOhAsking(oh)}>Cancel</Button>
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
            <div className="pl-row-3">
              <Field label="Date" type="date" min={isoToNyFields(new Date().toISOString()).date} value={ohForm.date} onChange={e => setOhForm(f => ({ ...f, date: e.target.value }))} />
              <Field label="Starts" type="time" value={ohForm.start} onChange={e => setOhForm(f => ({ ...f, start: e.target.value }))} />
              <Field label="Ends" type="time" value={ohForm.end} onChange={e => setOhForm(f => ({ ...f, end: e.target.value }))} />
            </div>
            <p className="pl-small">New York time.</p>
            <div className="pl-actions">
              <Button variant="secondary" size="sm" onClick={saveOpenHouse} loading={ohSaving}>
                {ohSaving ? 'Saving...' : ohForm.id ? 'Save open house' : 'Add open house'}
              </Button>
              {ohForm.id && (
                <Button variant="text" size="sm" onClick={() => setOhForm({ id: null, date: '', start: '', end: '' })}>Stop editing</Button>
              )}
            </div>
          </FormCard>

          {/* More listing agents from the poster's brokerage (script 70). Draws nothing for anyone else. */}
          <ListingAgentsSection listingId={id} />
          </Part>

          <Part {...partProps(parts[0], 0)}>
          <LocationCard form={form} update={update} errors={errorsFor('details')} geo={geo} setGeo={setGeo} />
          <UnitCard form={form} update={update} errors={errorsFor('details')}>
            {isSaleForm && (
              <Notice>
                <strong>For sale</strong>{propertyTypeLabel(form.property_type) ? ` · ${propertyTypeLabel(form.property_type)}` : ''}. A Cuna cannot switch between rent and sale.
              </Notice>
            )}
          </UnitCard>
          <DescriptionCard form={form} update={update} fhScan={fhScan} />
          <RiskNotice risk={typedRisk} reviewed={riskReviewed} editing />
          </Part>

          <Part {...partProps(parts[1], 1)}>
            {isSaleForm
              ? <SaleFinancialsFields form={form} update={update} errors={errorsFor('costs')} showType={true} />
              : <RentCostsCards form={form} update={update} errors={errorsFor('costs')} fees={fees} netPreview={netPreview} />}
          </Part>

          <Part {...partProps(parts[2], 2)}>
            <PetsCard form={form} update={update} errors={errorsFor('amenities')} />
            <AmenitiesCard form={form} onToggle={toggleAmenity} />
          </Part>

          <Part {...partProps(parts[3], 3)}>
            <PhotosCard items={photoItems} onFiles={addFiles} error={errorsFor('photos').photos} flagNew progress={preparing || (submitting ? uploadProgress : '')} />
            <FloorPlansCard items={planItems} onFiles={addFloorPlans} flagNew />
            <MediaCard form={form} update={update} videoOk={videoOk} tourOk={tourOk} />
          </Part>
        </Parts>
      </FormShell>

      <ConfirmDialog
        open={Boolean(ohAsking)} title="Cancel this open house?"
        message={ohAsking ? `${formatOpenHouse(ohAsking.starts_at, ohAsking.ends_at)}. People who saved this Cuna are told. This cannot be undone.` : ''}
        confirmLabel="Cancel open house" cancelLabel="Keep it" loading={ohCancelling}
        onCancel={() => setOhAsking(null)} onConfirm={() => handleCancelOpenHouse(ohAsking)}
      />
      <ConfirmDialog
        open={Boolean(riskAsk)} title="Before you save" danger={false}
        message={riskAsk?.ctx.reviewed
          ? 'Worth a look. Change it, or save as is and Cuna checks it.'
          : 'Worth a look. Change it, or save as is.'}
        confirmLabel="Save as is" cancelLabel="Change it"
        onCancel={() => setRiskAsk(null)} onConfirm={() => saveChanges(riskAsk.ctx)}
      >
        <RiskList reasons={riskAsk?.risk.medium} />
      </ConfirmDialog>
    </>
  )
}
