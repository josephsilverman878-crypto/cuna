import { useState, useRef, useEffect } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { buildFill } from '../lib/fillFromNotes'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { scanDescription } from '../lib/fairHousing'
import FillFromNotes from '../components/FillFromNotes'
import ListingCheckup from '../components/ListingCheckup'
import { validateListing } from '../lib/listingQuality'
import { isDuplicateAddressError, DUPLICATE_ADDRESS_MESSAGE } from '../lib/listingFlags'
import { embedUrl } from '../components/ListingMedia'
import SaleFinancialsFields from '../components/SaleFinancialsFields'
import { leaseTerms, listingColumns, netPreview as netPreviewOf } from '../components/post/listingColumns'
import { LISTING_TYPES, PROPERTY_TYPES } from '../lib/listingTypes'
import toast from 'react-hot-toast'
import { POSTER_PHONE_REQUIRED, myPhone } from '../lib/phone'
import { posterMayPublish } from '../lib/phoneShare'
import { markFirst } from '../lib/firsts'
import { Clock, Eye, Share2 } from 'lucide-react'
import { Button, Celebration, ConfirmDialog, EmptyState, Field, Segmented, Sheet } from '../components/ui'
import { PageHeader } from '../components/shell'
import FormShell from '../components/post/FormShell'
import { FormCard, Group, Notice } from '../components/post/FormBits'
import { Part, Parts, SummaryCard, useParts } from '../components/post/Parts'
import { FILLED_IN, PART_IDS, cardListing, partForTab, partList, partSummary, partTodo, todoRows, todoSentence } from '../components/post/partRules'
import {
  AmenitiesCard, DescriptionCard, FairHousingCard, FloorPlansCard, LocationCard, MAX_FLOOR_PLANS, MAX_PHOTOS,
  MediaCard, PetsCard, PhotosCard, RentCostsCards, ReviewCard, UnitCard,
} from '../components/post/ListingSections'
import { duplicatePattern, fieldErrors, formProblem, missingColumnMessage, reviewRows, totalDueAtSigning } from '../components/post/formHelpers'
import { addNotes, moveToFront, pickImages, resizePhotos } from '../lib/photoResize'
import { uploadListingImages } from '../lib/photoUpload'
import { browserStorage, clearDraft, isDirty, loadDraft, saveDraft } from '../lib/listingDraft'
import { browserPhotoStore, clearPhotoDraft, loadPhotoDraft, prunePhotoDrafts, savePhotoDraft } from '../lib/listingDraftPhotos'
import { VERIFY_ON, WORK_EMAIL_ON, useMyVerification } from '../lib/verify'
import { DRAFT_COPY, draftGate } from '../lib/verifyCopy'
import { REVIEW_MESSAGE, assessListing, blockMessage, hashToBigintText } from '../lib/listingRisk'
import { friendlyDbError } from '../lib/friendlyError'
import { listingReview, loadRiskFacts, riskSqlReady, storePhotoHashes } from '../lib/listingRiskFacts'
import { hashImages } from '../lib/photoHash'
import RiskNotice, { RiskList } from '../components/post/RiskNotice'
import { AUTHORIZED_LABEL, CLAIM_ON, POST_NOTE, attachListing, claimPrefill, claimStorage, finishClaim, forgetClaim, homeLine, pendingClaim } from '../lib/claim'
import '../styles/pages/post.css'

// The one sentence a poster reads when the listing was saved but is not live.
const SAVED_NO_PHOTOS = 'Saved, but off market: the photos did not upload. Add them and it goes live.'
const SAVED_DUPLICATE = 'Saved, but off market: this address and unit is already live. Yours? Edit that one. Another unit? Add the unit, then set it to Active.'
const SAVED_NOT_LIVE = 'Saved, but still off market. Open the Cuna and set the status to Active.'
const SAVED_UNCHECKED = 'Saved, but not finished. Open the Cuna to see what it needs.'
// Why a saved listing is not live, and what the page says about it.
const SAVED = {
  photos: { line: SAVED_NO_PHOTOS, strong: 'Saved off market.', bar: 'Add the photos and it goes live.', title: 'The photos did not upload', button: 'Add photos' },
  duplicate: { line: SAVED_DUPLICATE, strong: 'Saved off market.', bar: 'A live Cuna already has this address and unit.', title: 'Saved off market', button: 'Open Cuna' },
  status: { line: SAVED_NOT_LIVE, strong: 'Saved off market.', bar: 'Open the Cuna and set it to Active.', title: 'Saved off market', button: 'Open Cuna' },
  unknown: { line: SAVED_UNCHECKED, strong: 'Saved.', bar: 'Open the Cuna to check it.', title: 'Saved, but not finished', button: 'Open Cuna' },
  // 68-no-fake-listings.sql held it for a look by Cuna (a medium reason from a poster not yet established).
  review: { line: REVIEW_MESSAGE, strong: 'Waiting for a check.', bar: 'Cuna looks at it before it goes live.', title: 'Waiting for a check', button: 'Open Cuna' },
}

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
  // An account that cannot publish yet writes a draft: the form is open, the
  // Post button is not offered, and nothing is sent to Cuna. The database
  // refuses a listing from an unverified account whatever this page does.
  // (A verified poster asks for nothing here.)
  const { v: verification, loaded: verifyLoaded } = useMyVerification(profile && !profile.verified ? profile : null)
  const gate = draftGate(profile, verification, { verifyOn: VERIFY_ON, workEmailOn: WORK_EMAIL_ON })
  // What was typed last time, if the tab was closed before posting
  // (src/lib/listingDraft.js: this person's own draft, on this device; the
  // photos are kept beside it, see photoStore below).
  const [draft0] = useState(() => loadDraft(browserStorage(), user?.id, EMPTY_FORM))
  // "Add your photos" (src/lib/claim.js, behind VITE_OUTSIDE_CLAIM_ENABLED):
  // the agent came from a lead email about a home on another site. A new
  // form opens with ONLY what Cuna holds about that home (bedrooms, rent or
  // sale; the area is a hint in the note, never a field). The address, the
  // photos and the description are the agent's own. A draft already under
  // way is left as it is. Every posting rule below applies unchanged, and
  // one more: the agent ticks that they may advertise the home.
  const [claim, setClaim] = useState(() => {
    if (!CLAIM_ON) return null
    const kept = pendingClaim(claimStorage())
    // A listing was already posted for it: nothing to fill, and the
    // Dashboard finishes the claim once that listing is live.
    return kept && !kept.listingId ? kept : null
  })
  const [claimAuth, setClaimAuth] = useState(false)
  // A draft that was already under way may be about another home, so the
  // claim is never tied to it silently: the note asks, and the claim counts
  // for this form only after "Use this for the lead". A new form is the
  // lead's from the start.
  const [claimUsed, setClaimUsed] = useState(!draft0)
  const leadClaim = claim && claimUsed ? claim : null
  const [form, setForm] = useState(draft0 || (claim ? { ...EMPTY_FORM, ...claimPrefill(claim.home) } : EMPTY_FORM))
  const [restored, setRestored] = useState(Boolean(draft0))
  const [askStartOver, setAskStartOver] = useState(false)
  // Once the listing row exists the draft is gone for good and is not written again.
  const draftDone = useRef(false)
  // The browser would not keep the draft (storage blocked or full): the page
  // stops promising it, and leaving asks first.
  const [draftLost, setDraftLost] = useState(false)
  // What the form held when this visit began (or after Start over). Leaving
  // asks only when something changed since then: a restored draft that was
  // not touched is already kept.
  const baseline = useRef(draft0 || EMPTY_FORM)
  useEffect(() => {
    if (draftDone.current) return
    const kept = saveDraft(browserStorage(), user?.id, form, EMPTY_FORM)
    setDraftLost(!kept && isDirty(form, EMPTY_FORM))
  }, [form, user?.id])
  // Photos being made smaller before they are added ("Getting photo 2 of 5 ready...").
  const [preparing, setPreparing] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [uploadProgress, setUploadProgress] = useState('')
  const [photos, setPhotos] = useState([])
  const [floorPlans, setFloorPlans] = useState([])
  const [fhAck, setFhAck] = useState(false)
  // Fields "Fill from notes" filled and the poster has not checked yet.
  // They are outlined in the form; editing a field clears its outline.
  const [filled, setFilled] = useState({})
  // The map point for the typed address (LocationCheck). Null until the
  // address is found; the neighborhood comes from it, never from typing.
  const [geo, setGeo] = useState(null)
  // The poster has pressed Post listing at least once: show what to fix next to each field.
  const [tried, setTried] = useState(false)
  // The row was saved but a later step (the photo upload) failed. Posting
  // again would try to create the same listing twice, so the form offers
  // to open the saved listing instead.
  const [savedId, setSavedId] = useState(null)
  // Why it was saved off market: 'photos' (they did not upload) or 'duplicate'
  // (a live listing already has this address and unit).
  const [savedWhy, setSavedWhy] = useState('photos')
  // The last try failed before anything was saved: say so on the page, with a way to try again.
  const [saveError, setSaveError] = useState('')
  // The first listing this person has posted from this browser (src/lib/firsts.js):
  // a small celebration and a next step. The words do not say "first", because
  // someone on a new device may have posted before.
  const [posted, setPosted] = useState(null)
  const [party, setParty] = useState(false)
  // The listing risk check (src/lib/listingRisk.js) found medium reasons:
  // { risk, ctx } while the poster is asked whether to post it as it is.
  const [riskAsk, setRiskAsk] = useState(null)
  // 68-no-fake-listings.sql is applied: medium reasons are looked at by Cuna.
  const [riskReviewed, setRiskReviewed] = useState(false)
  useEffect(() => { riskSqlReady(supabase).then(setRiskReviewed) }, [])

  // Photos and floor plans are kept on this device too
  // (src/lib/listingDraftPhotos.js), so a draft comes back whole.
  const [photoStore] = useState(() => browserPhotoStore())
  // False until the kept pictures have been read: saving before that would
  // write "no pictures" over them.
  const [photosRead, setPhotosRead] = useState(false)
  // The browser would not keep the pictures: the page stops promising it.
  const [photosLost, setPhotosLost] = useState(!photoStore)
  const photosKept = useRef(Boolean(photoStore))
  // Pictures were added, removed or reordered on this visit.
  const [photosTouched, setPhotosTouched] = useState(false)
  // One save at a time, in order, so an older save never lands on a newer one.
  const photoSaves = useRef(Promise.resolve())
  const [savingDraft, setSavingDraft] = useState(false)
  useEffect(() => {
    let gone = false
    ;(async () => {
      await prunePhotoDrafts(photoStore)
      const kept = await loadPhotoDraft(photoStore, user?.id)
      if (gone) return
      if (kept) {
        const show = (files) => files.map(file => ({ file, preview: URL.createObjectURL(file) }))
        setPhotos(prev => [...show(kept.photos), ...prev].slice(0, MAX_PHOTOS))
        setFloorPlans(prev => [...show(kept.plans), ...prev].slice(0, MAX_FLOOR_PLANS))
        setRestored(true)
      }
      setPhotosRead(true)
    })()
    return () => { gone = true }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!photoStore || !photosRead || draftDone.current) return
    const files = { photos: photos.map(p => p.file), plans: floorPlans.map(p => p.file) }
    const count = files.photos.length + files.plans.length
    photoSaves.current = photoSaves.current
      .then(() => (draftDone.current ? true : savePhotoDraft(photoStore, user?.id, files)))
      .then(kept => { photosKept.current = kept || count === 0; setPhotosLost(!photosKept.current) })
      .catch(() => { photosKept.current = false; setPhotosLost(true) })
  }, [photos, floorPlans, photosRead]) // eslint-disable-line react-hooks/exhaustive-deps

  // The form is four parts on one page, closed up, one open at a time
  // (src/components/post/Parts.jsx). "Open tab n" (validateListing, the
  // checkup) opens that part and scrolls to it; 4 is the block under them.
  const P = useParts(PART_IDS)
  const setTab = (n) => P.jump(partForTab(n))

  const fhScan = scanDescription(form.description)
  // Wording and price, as the poster types (the rest is checked on Post).
  const typedRisk = assessListing({ description: form.description, listingType: form.listing_type, price: form.price, bedrooms: form.bedrooms })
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

  // ── PHOTO HANDLING ──────────────────────────────────────────
  // Each file is made smaller first (src/lib/photoResize.js); one the browser
  // cannot open is added as it is.
  async function shrink(files, label) {
    const unopened = []
    const small = await resizePhotos(files, { onProgress: (i, n) => setPreparing(`Getting ${label} ${i + 1} of ${n} ready...`), onUnopened: f => unopened.push(f) })
    setPreparing('')
    return { items: small.map(file => ({ file, preview: URL.createObjectURL(file) })), unopened }
  }

  // Nothing picked is dropped without a word: a file that is not a picture,
  // one too many, or one the browser could not open each gets a line.
  async function addFiles(files) {
    const picked = pickImages(files, MAX_PHOTOS - photos.length)
    const { items: newPhotos, unopened } = await shrink(picked.files, 'photo')
    setPhotos(prev => [...prev, ...newPhotos].slice(0, MAX_PHOTOS))
    setPhotosTouched(true)
    addNotes({ ...picked, added: newPhotos.length, unopened, what: 'photos', max: MAX_PHOTOS }).forEach(n => toast.error(n))
  }

  // The first photo is the cover.
  function makeCover(i) {
    setPhotos(prev => moveToFront(prev, i))
    setPhotosTouched(true)
  }

  // "Start over": the form, the photos and the kept draft all go.
  function startOver() {
    photos.forEach(p => URL.revokeObjectURL(p.preview))
    floorPlans.forEach(p => URL.revokeObjectURL(p.preview))
    setPhotos([]); setFloorPlans([]); setForm(EMPTY_FORM); setFilled({}); setGeo(null)
    setFhAck(false); setTried(false); setSaveError(''); setRestored(false); setAskStartOver(false)
    baseline.current = EMPTY_FORM
    setPhotosTouched(false)
    P.reset()
    clearDraft(browserStorage(), user?.id)
    clearPhotoDraft(photoStore, user?.id)
  }

  function removePhoto(i) {
    setPhotosTouched(true)
    setPhotos(prev => {
      URL.revokeObjectURL(prev[i].preview)
      return prev.filter((_, idx) => idx !== i)
    })
  }

  // Floor plans: up to 4 images, stored next to the photos under a
  // floorplans/ folder so they never mix with the photo carousel.
  async function addFloorPlans(files) {
    const picked = pickImages(files, MAX_FLOOR_PLANS - floorPlans.length)
    const { items: added, unopened } = await shrink(picked.files, 'floor plan')
    setFloorPlans(prev => [...prev, ...added].slice(0, MAX_FLOOR_PLANS))
    setPhotosTouched(true)
    addNotes({ ...picked, added: added.length, unopened, what: 'floor plans', max: MAX_FLOOR_PLANS }).forEach(n => toast.error(n))
  }
  function removeFloorPlan(i) {
    setPhotosTouched(true)
    setFloorPlans(prev => { URL.revokeObjectURL(prev[i].preview); return prev.filter((_, idx) => idx !== i) })
  }

  // Photos also get a card-size copy stored next to them (src/lib/photoUpload.js).
  async function uploadImages(listingId, items, folder, label) {
    if (!items.length) return []
    const urls = await uploadListingImages({
      storage: supabase.storage, userId: user.id, listingId, items, folder, withCards: folder === '',
      onProgress: (i, n) => setUploadProgress(`Uploading ${label} ${i + 1} of ${n}...`),
    })
    setUploadProgress('')
    return urls
  }
  const uploadPhotos = (listingId) => uploadImages(listingId, photos, '', 'photo')
  const uploadFloorPlans = (listingId) => uploadImages(listingId, floorPlans, 'floorplans/', 'floor plan')

  const netPreview = netPreviewOf(form)
  const videoOk = !form.video_url.trim() || Boolean(embedUrl('video', form.video_url.trim()))
  const tourOk = !form.tour_3d_url.trim() || Boolean(embedUrl('tour', form.tour_3d_url.trim()))
  const isSaleForm = form.listing_type === 'sale'

  // ── SUBMIT ────────────────────────────────────────────────────
  async function handleSubmit() {
    // An account that cannot publish has no Post button; this is the same
    // rule for any other way in.
    if (gate) return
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
    if (leadClaim && !claimAuth) {
      toast.error(`Tick "${AUTHORIZED_LABEL}" first.`)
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
      setTab(0)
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
        toast.error('Verify your phone in Profile first.')
        return
      }
    }

    // The listing risk check (src/lib/listingRisk.js): scam wording, contact
    // details, a price far below the area, the same home under another
    // poster, reused photos, a burst of new listings. High: not posted, the
    // poster is told what to change. Medium: the poster is asked; with 68
    // applied the database holds a first listing for a look and flags the
    // rest (it runs the same wording and price checks itself).
    setSubmitting(true)
    let ctx = { reviewed: false, hashes: [] }
    let risk
    try {
      const reviewed = await riskSqlReady(supabase)
      const hashes = await hashImages(photos.map(p => p.file))
      const facts = await loadRiskFacts(supabase, { posterId: user.id, form, neighborhoodName, hashKnown: !reviewed })
      risk = assessListing({
        description: form.description, listingType: form.listing_type, price: form.price, bedrooms: form.bedrooms,
        address: form.address, posterId: user.id, ...facts, newHashes: hashes,
      })
      ctx = { reviewed, hashes }
    } catch {
      // A fact could not be found: judge the words and the price alone (the
      // database judges them again when 68 is applied).
      risk = assessListing({ description: form.description, listingType: form.listing_type, price: form.price, bedrooms: form.bedrooms })
    } finally {
      setSubmitting(false)
    }
    if (risk.level === 'high') {
      const message = blockMessage(risk)
      setSaveError(message)
      toast.error(message)
      setTab(0)
      return
    }
    if (risk.level === 'medium') {
      setRiskAsk({ risk, ctx })
      return
    }
    await publish(ctx)
  }

  // The listing is live: ask the server to tie it to the lead's conversation
  // (api/_claim.js). The server checks everything again (verified poster,
  // own listing, live, link unused). The listing is posted whatever this
  // answers, so a "no" is only logged; a claim that can still work is kept
  // and tried again from the Dashboard.
  async function tellClaim() {
    if (!leadClaim) return
    try {
      const { data } = await supabase.auth.getSession()
      const out = await finishClaim(claimStorage(), { accessToken: data?.session?.access_token || null })
      if (!out.ok) console.error('Claim was not finished:', out.reason)
    } catch (err) {
      console.error('Claim was not finished:', err?.message)
    }
  }

  // Everything checked: save the row, upload the pictures, go live.
  async function publish(ctx) {
    setRiskAsk(null)
    setSubmitting(true)
    let createdId = null
    try {
      // A live listing already at this address and unit: stop before anything
      // is saved or uploaded, as the form always has. (The row below starts
      // off market, which the database's own duplicate rule does not look at
      // until it goes Active; that later refusal is still handled.) If this
      // question cannot be asked, posting goes on.
      const twin = duplicatePattern(form.address)
      if (twin) {
        const { data: live } = await supabase.from('listings').select('id').in('status', ['active', 'in_contract']).ilike('address', twin).limit(1)
        if (live && live.length > 0) {
          setSaveError(DUPLICATE_ADDRESS_MESSAGE)
          toast.error(DUPLICATE_ADDRESS_MESSAGE)
          return
        }
      }

      const { data: listing, error: insertError } = await supabase
        .from('listings')
        .insert({
          poster_id: user.id,
          source_url: form.source_url || null,
          source_platform: form.source_platform,
          // Every column the form decides (src/components/post/listingColumns.js,
          // shared with Edit listing).
          ...listingColumns(form, { neighborhoodName, geo }),
          // Never live with no photos: the row starts off market, where no
          // renter is shown it and no saved-search alert goes out (the alert
          // trigger fires when a listing BECOMES active). It turns Active
          // below, in the same write that attaches the photos.
          status: 'off_market',
          photos: [],
          floor_plans: [],
        })
        .select()
        .single()

      if (insertError) throw insertError
      createdId = listing.id
      // The listing exists now: posting this form again would make a second one.
      draftDone.current = true
      clearDraft(browserStorage(), user.id)
      clearPhotoDraft(photoStore, user.id)
      // The listing for the lead exists, and the box was ticked: remembered,
      // so the claim is finished when (and only when) the listing is live.
      if (leadClaim) attachListing(claimStorage(), listing.id)

      const photoUrls = await uploadPhotos(listing.id)
      const planUrls = await uploadFloorPlans(listing.id)
      // With 68: the photos' picture hashes go in before the listing goes
      // live, so the database can compare them with every other listing.
      if (ctx.reviewed && photoUrls.length > 0) {
        await storePhotoHashes(supabase, listing.id, ctx.hashes.map((h, index) => ({ index, bigint: hashToBigintText(h) })))
      }
      const attach = (cols) => supabase.from('listings').update(cols).eq('id', listing.id).select('id, status')
      let { data: attached, error: updateError } = await attach({ photos: photoUrls, floor_plans: planUrls, ...(photoUrls.length > 0 ? { status: 'active' } : {}) })
      // A live listing already has this address and unit: keep the photos on
      // this one, leave it off market, and say why.
      const duplicate = isDuplicateAddressError(updateError)
      if (duplicate) ({ data: attached, error: updateError } = await attach({ photos: photoUrls, floor_plans: planUrls }))
      if (updateError) throw updateError
      if (!attached || attached.length === 0) throw new Error('The photos were not attached to the Cuna.')
      if (duplicate || photoUrls.length === 0) {
        setSavedWhy(duplicate ? 'duplicate' : 'photos')
        setSavedId(createdId)
        toast.error(duplicate ? SAVED_DUPLICATE : SAVED_NO_PHOTOS)
        return
      }
      // Asked to go live, still off market: 68 held it for a look by Cuna.
      if (attached[0].status && attached[0].status !== 'active') {
        const review = await listingReview(supabase, listing.id)
        setSavedWhy(review?.held ? 'review' : 'status')
        setSavedId(createdId)
        toast(review?.held ? REVIEW_MESSAGE : SAVED_NOT_LIVE, { duration: 8000 })
        return
      }

      // Live: tell the renter's conversation that this home is on Cuna now.
      await tellClaim()
      // The first listing gets a small celebration and a next step; after
      // that, the usual note and back to the dashboard.
      if (markFirst(user.id, 'first_listing')) {
        setPosted({ id: listing.id })
        setParty(true)
      } else {
        toast.success('Posted. It is live.')
        navigate('/dashboard')
      }
    } catch (err) {
      if (createdId) {
        // Something failed after the listing was saved. Read it back and say
        // what is really there, not a guess: it may have photos, and it may
        // even be live if only the answer to the last write was lost.
        let row = null
        try { ({ data: row } = await supabase.from('listings').select('status, photos').eq('id', createdId).maybeSingle()) } catch { row = null }
        const hasPhotos = (row?.photos || []).length > 0
        if (row?.status === 'active' && hasPhotos) {
          await tellClaim()
          toast.success('Posted. It is live.')
          navigate('/dashboard')
          return
        }
        const why = !row ? 'unknown' : hasPhotos ? 'status' : 'photos'
        setSavedWhy(why)
        setSavedId(createdId)
        toast.error(SAVED[why].line)
      } else {
        console.error('Post listing failed:', err)
        const message = missingColumnMessage(err) || friendlyDbError(err, 'Not posted. Check your connection and try again.')
        setSaveError(message)
        toast.error(message)
      }
    } finally {
      setSubmitting(false)
      setUploadProgress('')
    }
  }

  // ── WHAT THE FORM SHOWS ──────────────────────────────────────
  // Every hint below DESCRIBES the gates in handleSubmit; none of them is a
  // gate. What a part still needs is shown next to its fields once the
  // poster has pressed Post Cuna, or has closed that part with "Done".
  const allErrors = fieldErrors({ form, photoCount: photos.length })
  const errorsFor = (id) => (tried || P.tried[id] ? allErrors : {})
  const parts = partList(isSaleForm)
  const riskMessage = typedRisk.level === 'high' ? blockMessage(typedRisk) : ''
  const todo = Object.fromEntries(parts.map(part => [part.id, partTodo(part.id, {
    form, errors: allErrors, photoCount: photos.length, videoOk, tourOk, fhBlocked: fhScan.blocked.length, riskMessage,
  })]))
  // The parts that still need something, in order.
  const left = parts.filter(part => todo[part.id].length > 0)
  const leftCount = left.reduce((n, part) => n + todo[part.id].length, 0)
  const next = left[0]
  // The ticks that come after the parts. A draft has none: they wait for posting.
  const ticks = gate ? [] : [
    !fhAck && { key: 'fair-housing', id: 'review', label: 'Fair housing', what: 'Tick the fair housing box' },
    leadClaim && !claimAuth && { key: 'claim', id: 'review', label: 'Your right to advertise this home', what: 'Tick the box' },
  ].filter(Boolean)
  const stillToDo = todoRows({ parts, todo, ticks })
  // The part "Done with this part" moves on to.
  const partAfter = (id) => {
    const rest = parts.slice(parts.findIndex(part => part.id === id) + 1)
    return (rest.find(part => todo[part.id].length > 0) || rest[0])?.id || null
  }
  const partProps = (part, i) => ({
    id: part.id, n: i + 1, label: part.label,
    summary: partSummary(part.id, { form, photoCount: photos.length, planCount: floorPlans.length }),
    count: todo[part.id].length, warn: tried || Boolean(P.tried[part.id]),
    marked: FILLED_IN[part.id].some(k => filled[k]),
    open: P.open === part.id, onToggle: () => P.toggle(part.id),
    onDone: () => P.done(part.id, todo[part.id].length > 0, partAfter(part.id)),
  })
  const fees = { add: addOtherFee, change: updateOtherFee, remove: removeOtherFee }
  const photoItems = photos.map((p, i) => ({
    key: p.preview, src: p.preview, alt: `Photo ${i + 1}`, name: `photo ${i + 1}`, isNew: true, onRemove: () => removePhoto(i),
    onMakeCover: () => makeCover(i),
  }))
  const planItems = floorPlans.map((p, i) => ({
    key: p.preview, src: p.preview, alt: `Floor plan ${i + 1}`, name: `floor plan ${i + 1}`, isNew: true, onRemove: () => removeFloorPlan(i),
  }))

  async function shareListing() {
    const url = `${window.location.origin}/listing/${posted.id}`
    try {
      if (navigator.share) { await navigator.share({ title: form.address, url }); return }
      await navigator.clipboard.writeText(url)
      toast.success('Link copied.')
    } catch (err) {
      // Closing the share sheet is not an error.
      if (err?.name !== 'AbortError') toast.error('Could not copy. Open the Cuna and copy its address.')
    }
  }

  // "Save draft": everything is already kept as it is typed. This waits for
  // the pictures to finish being kept, says what happened, and moves on.
  async function saveDraftNow() {
    setSavingDraft(true)
    try { await photoSaves.current } catch { /* said below */ }
    setSavingDraft(false)
    const typedKept = saveDraft(browserStorage(), user?.id, form, EMPTY_FORM) || !isDirty(form, EMPTY_FORM)
    if (!typedKept) { toast.error(DRAFT_COPY.notSaved); return }
    if (!photosKept.current && photos.length + floorPlans.length > 0) toast(DRAFT_COPY.savedNoPhotos, { duration: 7000 })
    else toast.success(DRAFT_COPY.saved)
    navigate('/dashboard')
  }

  // Publishing is refused by the database until the poster is verified. The
  // form is open all the same: what is written is a draft on this device, and
  // the page says what happens next and how long it takes. Only a refused
  // account, which has nothing to wait for, finds the form shut.
  if (gate && VERIFY_ON && !verifyLoaded) {
    return (
      <div className="pl-page">
        <PageHeader title="Post your Cuna" fallback="/dashboard" />
        <div className="pl-center" role="status" aria-label="Loading"><span className="spinner" aria-hidden="true" /></div>
      </div>
    )
  }
  if (gate?.closed) {
    return (
      <div className="pl-page">
        <PageHeader title="Post your Cuna" fallback="/dashboard" />
        <div className="pl-center">
          <EmptyState icon={Clock} tone="warm" title={gate.title} text={gate.text}>
            <Button onClick={() => navigate('/get-verified')}>{gate.button}</Button>
            <Button variant="secondary" onClick={() => navigate('/dashboard')}>Back to Dashboard</Button>
          </EmptyState>
        </div>
      </div>
    )
  }

  const pictureCount = photos.length + floorPlans.length
  // In a draft the fair housing tick and Post wait for later: only the parts count.
  const draftTodo = next
  const draftBarText = draftLost
    ? <><strong>Not kept.</strong> {DRAFT_COPY.notSaved}</>
    : draftTodo
      ? <><strong>Draft.</strong> Next: {draftTodo.label}.</>
      : <><strong>Draft ready.</strong> {DRAFT_COPY.barReady}</>

  const barText = gate
    ? draftBarText
    : submitting
    ? (uploadProgress || 'Posting...')
    : savedId
      ? <><strong>{SAVED[savedWhy].strong}</strong> {SAVED[savedWhy].bar}</>
      : saveError
        ? <><strong>Not posted.</strong> {saveError}</>
      : next
        ? <><strong>{leftCount} {leftCount === 1 ? 'thing' : 'things'} left.</strong> Next: {next.label}.</>
        : !fhAck
          ? <><strong>Almost there.</strong> Tick the fair housing box to post.</>
          : leadClaim && !claimAuth
            ? <><strong>Almost there.</strong> Tick the box about your right to advertise this home.</>
            : <><strong>Ready to post.</strong> {isSaleForm ? 'Buyers' : 'Renters'} can see it as soon as you do.</>

  return (
    <>
      <FormShell
        title="Post your Cuna" subtitle={gate ? DRAFT_COPY.subtitle : 'Nothing goes live until you post'}
        dirty={!savedId && !posted && !submitting && (isDirty(form, baseline.current) || (draftLost && isDirty(form, EMPTY_FORM)) || photosTouched || (photosLost && pictureCount > 0))}
        leaveMessage={draftLost
          ? 'This browser does not keep drafts. Leave now and it is lost.'
          : photosLost
            ? 'Your text is kept on this device. Photos are not, so you would add them again.'
            : 'Your draft is kept on this device. Finish any time.'}
        bar={{
          text: barText,
          children: gate ? (
            <>
              {draftTodo && <Button variant="text" onClick={() => P.jump(draftTodo.id)}>Go to {draftTodo.label}</Button>}
              <Button onClick={saveDraftNow} loading={savingDraft}
                disabled={Boolean(preparing) || (!isDirty(form, EMPTY_FORM) && pictureCount === 0)}>{DRAFT_COPY.save}</Button>
            </>
          ) : savedId ? (
            <Button onClick={() => navigate(`/edit-listing/${savedId}`)}>{SAVED[savedWhy].button}</Button>
          ) : (
            <>
              {next && !submitting && <Button variant="text" onClick={() => P.jump(next.id)}>Go to {next.label}</Button>}
              {!next && ticks.length > 0 && !submitting && <Button variant="text" onClick={() => P.jump('review')}>Go to the last step</Button>}
              <Button onClick={handleSubmit} disabled={!fhAck || (Boolean(leadClaim) && !claimAuth) || Boolean(preparing)} loading={submitting}>{submitting ? 'Posting...' : 'Post Cuna'}</Button>
            </>
          ),
        }}
        rail={(
          <SummaryCard listing={cardListing(form, { neighborhoodName, geo })} note="Your cover photo shows here once the Cuna is posted."
            rows={stillToDo} onJump={P.jump} total={isSaleForm ? null : totalDueAtSigning(form)}
            emptyText={gate ? 'Nothing left to fill in' : 'Nothing left to do'}>
            <ReviewCard title="Your Cuna at a glance"
              rows={reviewRows({ form, neighborhoodName, geo, photoCount: photos.length, planCount: floorPlans.length, netPreview })} />
          </SummaryCard>
        )}
        last={(
          <Group id="review" title={gate ? 'Review' : 'Check and post'}>
            <ListingCheckup form={form} photoCount={photos.length} neighborhoodName={neighborhoodName}
              videoOk={videoOk} tourOk={tourOk} update={update} setTab={setTab} />
            {gate
              ? <Notice icon={Clock} title="A draft for now">{DRAFT_COPY.review}</Notice>
              : <FairHousingCard fhScan={fhScan} fhAck={fhAck} setFhAck={setFhAck} onEdit={() => setTab(0)} doing="posting" />}
            {!gate && leadClaim && (
              <FormCard title="Your right to advertise this home">
                <label className="pl-ack">
                  <input type="checkbox" required checked={claimAuth} onChange={e => setClaimAuth(e.target.checked)} />
                  <span>{AUTHORIZED_LABEL}</span>
                </label>
              </FormCard>
            )}
            {!gate && saveError && !submitting && !savedId && (
              <Notice tone="danger" role="alert" title="Not posted">
                {saveError} What you typed is still here.
                <div className="pl-note-actions"><Button variant="secondary" size="sm" onClick={handleSubmit}>Try again</Button></div>
              </Notice>
            )}
          </Group>
        )}
      >
        {/* The first visit explains everything, steps and all. Coming back to
            a draft, the same person gets one short notice, not two long ones. */}
        {gate && !restored && (
          <Notice tone="brand" icon={Clock} title={gate.title}>
            {draftLost ? DRAFT_COPY.notKept : photosLost ? DRAFT_COPY.keptNoPhotos : DRAFT_COPY.kept}
            {gate.steps.length > 0 && (
              <ol className="pl-steps" aria-label="What happens next">
                {gate.steps.map(step => <li key={step}>{step}</li>)}
              </ol>
            )}
            <div className="pl-note-actions"><Button variant="secondary" size="sm" onClick={() => navigate(gate.to)}>{gate.button}</Button></div>
          </Notice>
        )}
        {gate && restored && (
          <Notice tone="brand" icon={Clock} role="status" title={gate.title}>
            {photosLost ? DRAFT_COPY.backNoPhotos : DRAFT_COPY.back}
            <div className="pl-note-actions">
              <Button variant="secondary" size="sm" onClick={() => navigate(gate.to)}>{gate.button}</Button>
              <Button variant="text" size="sm" onClick={() => setAskStartOver(true)}>Start over</Button>
            </div>
          </Notice>
        )}

        <p className="pl-lede">
          Four parts, any order. Open one, fill it in, and it says Ready. Everything is needed unless marked optional.
          {!gate && <>{' '}{draftLost
            ? 'This browser does not keep drafts, so finish in one go.'
            : photosLost
              ? 'Your text is kept on this device until you post. Photos are not.'
              : 'Your draft is kept on this device until you post.'}</>}
        </p>

        {restored && !gate && (
          <Notice role="status" title="Draft restored">
            {photosLost ? 'Your text is back. Add the photos again.' : 'Your draft is back, photos too.'}
            <div className="pl-note-actions"><Button variant="text" size="sm" onClick={() => setAskStartOver(true)}>Start over</Button></div>
          </Notice>
        )}

        {leadClaim && !savedId && !posted && (
          <Notice tone="brand" role="status" title="From your lead on Cuna">
            The lead was about: {homeLine(claim.home)}. {POST_NOTE}
            <div className="pl-note-actions">
              <Button variant="text" size="sm" onClick={() => { forgetClaim(claimStorage()); setClaim(null); setClaimAuth(false) }}>This is a different home</Button>
            </div>
          </Notice>
        )}
        {/* A draft was already here: ask before the lead is tied to it. "A
            different home" only hides the note; the lead stays for a new form. */}
        {claim && !claimUsed && !savedId && !posted && (
          <Notice tone="brand" role="status" title="Is this draft the home from your lead?">
            The lead was about: {homeLine(claim.home)}.
            <div className="pl-note-actions">
              <Button variant="secondary" size="sm" onClick={() => setClaimUsed(true)}>Use this for the lead</Button>
              <Button variant="text" size="sm" onClick={() => setClaim(null)}>This is a different home</Button>
            </div>
          </Notice>
        )}

        {savedId && (
          <Notice tone={savedWhy === 'review' ? 'brand' : 'danger'} role="alert" title={SAVED[savedWhy].title}>
            {savedWhy === 'photos' ? `${SAVED_NO_PHOTOS} They are still on your device.` : SAVED[savedWhy].line}
            <div className="pl-note-actions">
              <Button variant="secondary" size="sm" onClick={() => navigate(`/edit-listing/${savedId}`)}>{SAVED[savedWhy].button}</Button>
            </div>
          </Notice>
        )}

        {/* The quick way in: paste notes, Cuna fills the parts, the poster
            checks them. It fills the form only. Nothing here saves or posts. */}
        <FillFromNotes form={form} onApply={applyFill} left={todoSentence(stillToDo)} canPost={!gate}
          onUndo={(before) => { setForm(before); setFilled({}) }} onDone={() => setFilled({})} />

        <Parts>
          <Part {...partProps(parts[0], 0)}>
            <FormCard title="What are you posting?">
              <Segmented label="Rent or sale" block value={form.listing_type} onChange={v => update('listing_type', v)}
                className={filled.listing_type ? 'pl-filled-wrap' : ''}
                options={LISTING_TYPES.map(t => ({ value: t.id, label: t.verb }))} />
              {isSaleForm && (
                <Field label="Property type" required as="select" value={form.property_type}
                  onChange={e => update('property_type', e.target.value)} inputClassName={filled.property_type ? 'pl-filled' : ''} error={errorsFor('details').property_type}>
                  <option value="">Choose one</option>
                  {PROPERTY_TYPES.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
                </Field>
              )}
            </FormCard>
            <LocationCard form={form} update={update} filled={filled} errors={errorsFor('details')} geo={geo} setGeo={setGeo} />
            <UnitCard form={form} update={update} filled={filled} errors={errorsFor('details')} />
            <DescriptionCard form={form} update={update} fhScan={fhScan} />
            <RiskNotice risk={typedRisk} reviewed={riskReviewed} />
          </Part>

          <Part {...partProps(parts[1], 1)}>
            {isSaleForm
              ? <SaleFinancialsFields form={form} update={update} filled={filled} errors={errorsFor('costs')} showType={false} />
              : <RentCostsCards form={form} update={update} filled={filled} errors={errorsFor('costs')} fees={fees} netPreview={netPreview} />}
          </Part>

          <Part {...partProps(parts[2], 2)}>
            <PetsCard form={form} update={update} filled={filled} errors={errorsFor('amenities')} />
            <AmenitiesCard form={form} onToggle={toggleAmenity} filled={filled} />
          </Part>

          <Part {...partProps(parts[3], 3)}>
            <PhotosCard items={photoItems} onFiles={addFiles} error={errorsFor('photos').photos} progress={preparing || (submitting ? uploadProgress : '')} />
            <FloorPlansCard items={planItems} onFiles={addFloorPlans} />
            <MediaCard form={form} update={update} videoOk={videoOk} tourOk={tourOk} />
          </Part>
        </Parts>
      </FormShell>

      <ConfirmDialog
        open={askStartOver} title="Start over?"
        message="This clears the form and its photos. It cannot be undone."
        confirmLabel="Start over" cancelLabel="Keep it" onCancel={() => setAskStartOver(false)} onConfirm={startOver}
      />
      <ConfirmDialog
        open={Boolean(riskAsk)} title="Before this goes live" danger={false}
        message={riskAsk?.ctx.reviewed
          ? 'Worth a look. Change it, or post as is. A first Cuna is checked before it goes live.'
          : 'Worth a look. Change it, or post as is.'}
        confirmLabel="Post as is" cancelLabel="Change it"
        onCancel={() => setRiskAsk(null)} onConfirm={() => publish(riskAsk.ctx)}
      >
        <RiskList reasons={riskAsk?.risk.medium} />
      </ConfirmDialog>
      <Celebration active={party} onDone={() => setParty(false)} />
      <Sheet open={Boolean(posted)} onClose={() => navigate('/dashboard')} title="Your Cuna is live"
        footer={posted && (
          <>
            <Button variant="secondary" icon={Share2} onClick={shareListing}>Share</Button>
            <Button icon={Eye} onClick={() => navigate(`/listing/${posted.id}`)}>View</Button>
          </>
        )}>
        <p>{isSaleForm ? 'Buyers' : 'Renters'} can find {form.address || 'it'} on Cuna now.</p>
      </Sheet>
    </>
  )
}
