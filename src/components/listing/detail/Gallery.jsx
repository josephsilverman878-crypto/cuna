import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, ImageOff } from 'lucide-react'
import { IconButton, Segmented, Sheet, prefersReducedMotion } from '../../ui'
import PhotoCarousel from '../PhotoCarousel'
import CardPhoto from '../CardPhoto'
import { EmbedFrame, mediaKinds } from '../../ListingMedia'
import { cardPhotos } from '../../../lib/listingChips'
import '../../../styles/pages/listing.css'

// The photos at the top of the listing page, and the full-screen viewer
// they open.
//
// On the page: the same swipeable carousel the cards use. On a wide screen
// it is the big photo of a mosaic, with four more beside it (two when the
// home has three or four photos), and "Show all photos", "Floor plan",
// "Video" and "3D tour" (whichever this home has) are small buttons over the
// mosaic's bottom-right corner. On a phone they are a row of links under it.
//
// The viewer is an overlay on this page, not a route. It is a ui/Sheet made
// full-screen, so it gets the Sheet's rules for free: the keyboard stays
// inside it, Escape closes it, the page behind does not scroll, and focus
// returns to where it was. Inside: tabs (Photos / Floor plan / Video /
// 3D tour), a swipeable stage, Left and Right arrow keys, and a strip of
// thumbnails. The video and the 3D tour are the embed pieces from
// ListingMedia.jsx; they load only when their tab is opened.

// One swipeable row of pictures with arrows, a count and thumbnails.
function Stage({ items, alt, noun = 'photo', start = 0, contain = true }) {
  const total = items.length
  const first = Math.max(0, Math.min(total - 1, start))
  const track = useRef(null)
  const strip = useRef(null)
  const frame = useRef(0)
  const current = useRef(first)
  const [index, setIndex] = useState(first)
  const [failed, setFailed] = useState(() => new Set())

  // Open on the photo that was pressed, without an animation.
  useLayoutEffect(() => {
    const el = track.current
    if (el) el.scrollLeft = first * el.clientWidth
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  const go = useCallback((i) => {
    const next = Math.max(0, Math.min(total - 1, i))
    current.current = next
    setIndex(next)
    const el = track.current
    if (el) el.scrollTo({ left: next * el.clientWidth, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
  }, [total])

  // A swipe moves the row itself; this only reads where it came to rest.
  const onScroll = () => {
    cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame(() => {
      const el = track.current
      if (!el || !el.clientWidth) return
      const i = Math.max(0, Math.min(total - 1, Math.round(el.scrollLeft / el.clientWidth)))
      if (i === current.current) return
      current.current = i
      setIndex(i)
    })
  }

  // Left and Right anywhere in the viewer, except on the tabs (they use the
  // arrows to change tab) and anything else that already handled the key.
  useEffect(() => {
    if (total < 2) return
    const onKey = (e) => {
      if (e.defaultPrevented || e.altKey || e.metaKey || e.ctrlKey) return
      if (e.target?.closest?.('[role="radiogroup"], input, textarea, select')) return
      if (e.key === 'ArrowLeft') { e.preventDefault(); go(current.current - 1) }
      else if (e.key === 'ArrowRight') { e.preventDefault(); go(current.current + 1) }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [go, total])

  // Keep the lit thumbnail in view.
  useEffect(() => {
    const el = strip.current?.children?.[index]
    if (el?.scrollIntoView) el.scrollIntoView({ block: 'nearest', inline: 'center', behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
  }, [index])

  const markFailed = (i) => setFailed(prev => { const n = new Set(prev); n.add(i); return n })
  const label = noun === 'photo' ? 'Photo' : 'Floor plan'

  return (
    <div className="ld-stage" role="group" aria-roledescription="carousel" aria-label={`${label}s of ${alt}, ${total} in all`}>
      {/* Focus lands here when the viewer opens (the Sheet looks for
          data-autofocus), so Left and Right move the pictures straight away
          instead of changing tab. */}
      <div className={'ld-stage-view' + (contain ? '' : ' is-cover')} tabIndex={-1} data-autofocus>
        <div ref={track} className="ld-stage-track" onScroll={onScroll}>
          {items.map((src, i) => (
            <div key={i + src} className="ld-stage-slide" aria-hidden={i === index ? undefined : 'true'}>
              {failed.has(i)
                ? <div className="ld-stage-none"><ImageOff size={24} aria-hidden="true" /><span>This {noun} couldn't be loaded</span></div>
                : <img src={src} alt={`${alt}, ${noun} ${i + 1} of ${total}`} loading={i === first ? 'eager' : 'lazy'} decoding="async" draggable="false" onError={() => markFailed(i)} />}
            </div>
          ))}
        </div>
        {total > 1 && (
          <>
            <IconButton solid className="ld-stage-arrow ld-stage-prev" label={`Previous ${noun}`} icon={ChevronLeft} disabled={index === 0} onClick={() => go(index - 1)} />
            <IconButton solid className="ld-stage-arrow ld-stage-next" label={`Next ${noun}`} icon={ChevronRight} disabled={index === total - 1} onClick={() => go(index + 1)} />
            <span className="ld-stage-count" aria-live="polite">
              <span aria-hidden="true">{index + 1} / {total}</span>
              <span className="sr-only">{label} {index + 1} of {total}</span>
            </span>
          </>
        )}
      </div>
      {total > 1 && (
        <div ref={strip} className="ld-thumbs" role="group" aria-label={`All ${noun}s`}>
          {items.map((src, i) => (
            <button
              key={i + src} type="button" className="ld-thumb"
              aria-label={`${label} ${i + 1} of ${total}`} aria-current={i === index ? 'true' : undefined}
              onClick={() => go(i)}
            ><CardPhoto src={src} /></button>
          ))}
        </div>
      )}
    </div>
  )
}

export default function Gallery({ listing }) {
  const alt = listing?.address || 'this Cuna'
  const photos = useMemo(() => cardPhotos(listing, 60), [listing])
  const { plans, video, tour } = useMemo(
    () => mediaKinds({ floorPlans: listing?.floor_plans, videoUrl: listing?.video_url, tour3dUrl: listing?.tour_3d_url }),
    [listing?.floor_plans, listing?.video_url, listing?.tour_3d_url],
  )
  const [tab, setTab] = useState(null)       // null: the viewer is closed
  const [start, setStart] = useState(0)
  const heroIndex = useRef(0)

  const tabs = useMemo(() => [
    photos.length > 0 && { value: 'photos', label: 'Photos', cta: photos.length === 1 ? 'See the photo' : `Show all ${photos.length} photos` },
    plans.length > 0 && { value: 'floor', label: plans.length > 1 ? 'Floor plans' : 'Floor plan', cta: plans.length > 1 ? `${plans.length} floor plans` : 'Floor plan' },
    video && { value: 'video', label: 'Video', cta: 'Video tour' },
    tour && { value: 'tour', label: '3D tour', cta: '3D tour' },
  ].filter(Boolean), [photos.length, plans.length, video, tour])

  const openAt = useCallback((value, i = 0) => { setStart(i); setTab(value) }, [])
  const openPhotos = useCallback(() => openAt('photos', heroIndex.current), [openAt])
  const onHeroIndex = useCallback((i) => { heroIndex.current = i }, [])
  const close = useCallback(() => setTab(null), [])

  // More photos beside the big one on a wide screen (CSS hides them on a
  // phone): four make the mosaic, two make a column.
  const side = photos.length >= 5 ? [1, 2, 3, 4] : photos.length >= 3 ? [1, 2] : []

  return (
    <section className="ld-gallery" aria-label="Photos, floor plan and tours">
      <div className={'ld-hero' + (side.length === 4 ? ' has-mosaic' : side.length ? ' has-side' : '')}>
        <PhotoCarousel
          className="ld-hero-main" photos={photos} alt={alt} eager
          onActivate={photos.length > 0 ? openPhotos : undefined} onIndexChange={onHeroIndex}
        />
        {side.length > 0 && (
          <div className="ld-hero-side">
            {side.map(i => (
              <button key={photos[i]} type="button" className="ld-hero-more" aria-label={`Open photo ${i + 1} of ${photos.length}`} onClick={() => openAt('photos', i)}>
                <CardPhoto src={photos[i]} />
              </button>
            ))}
          </div>
        )}
      </div>

      {tabs.length > 0 && (
        <div className="ld-gallery-tabs">
          {tabs.map(t => (
            <button key={t.value} type="button" className="ld-gallery-link" onClick={() => (t.value === 'photos' ? openPhotos() : openAt(t.value, 0))}>{t.cta}</button>
          ))}
        </div>
      )}

      <Sheet open={Boolean(tab)} onClose={close} title={alt} size="lg" className="ld-viewer">
        {tabs.length > 1 && (
          <Segmented
            className="ld-viewer-tabs" size="sm" label="What to look at"
            options={tabs.map(t => ({ value: t.value, label: t.label }))}
            value={tab} onChange={(v) => openAt(v, 0)}
          />
        )}
        {tab === 'photos' && <Stage key="photos" items={photos} alt={alt} noun="photo" start={start} />}
        {tab === 'floor' && <Stage key="floor" items={plans} alt={alt} noun="floor plan" start={0} />}
        {tab === 'video' && <div className="ld-viewer-embed"><EmbedFrame kind="video" url={listing.video_url} label="Video tour" /></div>}
        {tab === 'tour' && <div className="ld-viewer-embed"><EmbedFrame kind="tour" url={listing.tour_3d_url} label="3D tour" /></div>}
      </Sheet>
    </section>
  )
}
