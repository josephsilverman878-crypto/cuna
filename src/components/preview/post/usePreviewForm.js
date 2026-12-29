import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { embedUrl } from '../../ListingMedia'
import { MAX_FLOOR_PLANS, MAX_PHOTOS } from '../../post/ListingSections'
import { netPreview as netPreviewOf } from '../../post/listingColumns'
import { reviewRows } from '../../post/formHelpers'
import { moveToFront, pickImages } from '../../../lib/photoResize'
import { EMPTY_FORM, SAMPLE_FORM, formFacts, firstProblem } from './previewRules'

// The state of a layout preview of "Post your Cuna". Everything lives in this
// component's memory and is gone when the page is left. Nothing is kept on
// the device, nothing is sent anywhere, and there is no way from here to a
// saved Cuna. Pictures a person picks are only shown from their own device.
export function usePreviewForm() {
  const [form, setForm] = useState(SAMPLE_FORM)
  const [photos, setPhotos] = useState([])
  const [plans, setPlans] = useState([])
  const [fhAck, setFhAck] = useState(false)
  // The real page reads this from the signed-in account. The preview has no
  // account, so the reviewer picks which of the two cases to look at.
  const [verified, setVerified] = useState(true)
  const [sample, setSample] = useState(true)

  const all = useRef({ photos, plans })
  all.current = { photos, plans }
  useEffect(() => () => {
    [...all.current.photos, ...all.current.plans].forEach(p => URL.revokeObjectURL(p.preview))
  }, [])

  const setField = useCallback((field, value) => setForm(f => ({ ...f, [field]: value })), [])
  const toggleAmenity = useCallback((key) => setForm(f => ({ ...f, [key]: !f[key] })), [])

  const fees = useMemo(() => ({
    add: () => setForm(f => ({ ...f, other_fees: [...f.other_fees, { description: '', amount: '' }] })),
    change: (i, field, value) => setForm(f => {
      const next = [...f.other_fees]
      next[i] = { ...next[i], [field]: value }
      return { ...f, other_fees: next }
    }),
    remove: (i) => setForm(f => ({ ...f, other_fees: f.other_fees.filter((_, idx) => idx !== i) })),
  }), [])

  const show = (files) => files.map(file => ({ file, preview: URL.createObjectURL(file) }))
  const addPhotos = useCallback((files) => {
    setPhotos(prev => [...prev, ...show(pickImages(files, MAX_PHOTOS - prev.length).files)].slice(0, MAX_PHOTOS))
  }, [])
  const addPlans = useCallback((files) => {
    setPlans(prev => [...prev, ...show(pickImages(files, MAX_FLOOR_PLANS - prev.length).files)].slice(0, MAX_FLOOR_PLANS))
  }, [])
  const dropFrom = (setList) => (i) => setList(prev => {
    if (prev[i]) URL.revokeObjectURL(prev[i].preview)
    return prev.filter((_, idx) => idx !== i)
  })
  const removePhoto = dropFrom(setPhotos)
  const removePlan = dropFrom(setPlans)

  // Swap between the made-up sample and an empty form.
  const useSample = useCallback((on) => {
    setPhotos(prev => { prev.forEach(p => URL.revokeObjectURL(p.preview)); return [] })
    setPlans(prev => { prev.forEach(p => URL.revokeObjectURL(p.preview)); return [] })
    setForm(on ? SAMPLE_FORM : EMPTY_FORM)
    setFhAck(false)
    setSample(on)
  }, [])

  const videoOk = !form.video_url.trim() || Boolean(embedUrl('video', form.video_url.trim()))
  const tourOk = !form.tour_3d_url.trim() || Boolean(embedUrl('tour', form.tour_3d_url.trim()))
  const photoCount = photos.length
  const facts = formFacts({ form, photoCount, videoOk, tourOk, fhAck })
  const netPreview = netPreviewOf(form)

  const photoItems = photos.map((p, i) => ({
    key: p.preview, src: p.preview, alt: `Photo ${i + 1}`, name: `photo ${i + 1}`, isNew: true,
    onRemove: () => removePhoto(i), onMakeCover: () => setPhotos(prev => moveToFront(prev, i)),
  }))
  const planItems = plans.map((p, i) => ({
    key: p.preview, src: p.preview, alt: `Floor plan ${i + 1}`, name: `floor plan ${i + 1}`, isNew: true, onRemove: () => removePlan(i),
  }))

  return {
    form, setField, toggleAmenity, fees,
    photoItems, planItems, addPhotos, addPlans, photoCount, planCount: plans.length,
    fhAck, setFhAck, verified, setVerified, sample, useSample,
    videoOk, tourOk, netPreview, ...facts,
    rows: reviewRows({ form, neighborhoodName: '', geo: null, photoCount, planCount: plans.length, netPreview })
      // The map check is switched off here, so its row would only mislead.
      .filter(([label]) => label !== 'Map'),
    problem: () => firstProblem({ form, photoCount, videoOk, tourOk, fhAck }),
  }
}
