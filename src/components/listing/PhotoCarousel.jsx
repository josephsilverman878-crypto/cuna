import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, ImageOff } from 'lucide-react'
import { cardSources } from '../../lib/photoSizes'
import '../../listings.css'

// The photos of one home, swipeable without opening the listing.
//
//   <PhotoCarousel photos={listing.photos} alt={listing.address} />
//   <PhotoCarousel photo={card.photo} alt={card.address} mode="static" />
//
// mode="swipe" (default): a CSS scroll-snap row. A finger swipes it, a
//   trackpad scrolls it, and the arrows move it one photo at a time. The
//   arrows fade in under a mouse and are always reachable with Tab.
// mode="static": one photo at a time with arrows and a count, and NO sideways
//   scrolling of its own. Use it inside a row that already scrolls sideways
//   (the chat's card row), where a second swipe area would fight the first.
//
// Only the first photo is loaded until the person starts to swipe (or reaches
// for an arrow); from then on, the photo on screen and the one after it. A
// photo that fails to load becomes a quiet tile instead of a broken image.
// `photos` may be an array or missing; `photo` is a single address (older
// chat cards).
// `small` (cards): ask for the card-size copy of each photo when it has one
// (src/lib/photoSizes.js); if that does not load, the photo itself is asked
// for before the tile is shown. Without `small` (the listing page's own
// gallery) the photos are asked for as they are.
// `eager`: the first photo is loaded at once and ahead of other pictures
// (the first card on a page). Every other photo is lazy.
// onActivate(event) fires when a photo is pressed (the card opens the
// listing); the photos themselves are not links, so a screen reader meets
// one link per card, not one per photo.

function clean(photos, photo) {
  const list = Array.isArray(photos) && photos.length ? photos : [photo]
  const out = []
  for (const p of list) if (typeof p === 'string' && p.trim() && !out.includes(p.trim())) out.push(p.trim())
  return out
}

function reducedMotion() {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches } catch { return false }
}

function Fallback({ text }) {
  return (
    <div className="ls-photo-none">
      <ImageOff size={22} aria-hidden="true" />
      <span>{text}</span>
    </div>
  )
}

function PhotoCarousel({ photos, photo, alt = 'Home', mode = 'swipe', onActivate, onIndexChange, eager = false, small = false, className = '', children }) {
  const list = useMemo(() => clean(photos, photo), [photos, photo])
  const total = list.length
  const isStatic = mode === 'static'
  const track = useRef(null)
  const frame = useRef(0)
  const current = useRef(0)
  const [index, setIndex] = useState(0)
  const [reach, setReach] = useState(0)         // the furthest photo seen so far
  const [failed, setFailed] = useState(() => new Set())
  const [large, setLarge] = useState(() => new Set())   // photos whose card-size copy did not load
  const [moved, setMoved] = useState(false)             // has the person started to swipe?

  // A different home in the same card slot starts again at the first photo.
  const signature = list.join('|')
  useEffect(() => {
    current.current = 0
    setIndex(0); setReach(0); setFailed(new Set()); setLarge(new Set()); setMoved(false)
    if (track.current) track.current.scrollLeft = 0
  }, [signature])

  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  const show = useCallback((i) => {
    const next = Math.max(0, Math.min(total - 1, i))
    current.current = next
    setIndex(next)
    setReach(r => Math.max(r, next))
    setMoved(true)
    onIndexChange?.(next)
    const el = track.current
    if (el && !isStatic) el.scrollTo({ left: next * el.clientWidth, behavior: reducedMotion() ? 'auto' : 'smooth' })
  }, [total, isStatic, onIndexChange])

  // Swiping moves the row itself; this only reads where it came to rest.
  const onScroll = () => {
    // The first pixels of a swipe: start loading the next photo now, so it
    // is there by the time the swipe ends.
    if (!moved && track.current && track.current.scrollLeft > 0) setMoved(true)
    cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame(() => {
      const el = track.current
      if (!el || !el.clientWidth) return
      const i = Math.max(0, Math.min(total - 1, Math.round(el.scrollLeft / el.clientWidth)))
      if (i === current.current) return
      current.current = i
      setIndex(i)
      setReach(r => Math.max(r, i))
      onIndexChange?.(i)
    })
  }

  const onKeyDown = (e) => {
    if (total < 2) return
    if (e.key === 'ArrowLeft') { e.preventDefault(); show(index - 1) }
    else if (e.key === 'ArrowRight') { e.preventDefault(); show(index + 1) }
  }

  const add = (i) => (prev) => { const n = new Set(prev); n.add(i); return n }
  // The card-size copy did not load: try the photo itself once, then give up.
  const onImgError = (src, i) => {
    if (small && !large.has(i) && cardSources(src).fallback) setLarge(add(i))
    else setFailed(add(i))
  }
  const sourceOf = (src, i) => (small && !large.has(i) ? cardSources(src).src : src)
  // The first photo only, until the person starts to swipe; then the photo
  // on screen, the one after it, and any already seen.
  const near = (i) => i === 0 || (moved && i <= reach + 1) || i <= reach
  const reachFor = () => { if (!moved) setMoved(true) }
  // A card's photo box is 4 by 3 (3 by 2 when compact) and the CSS fills it;
  // the numbers give the browser the shape before the picture arrives.
  const box = small ? { width: 800, height: 600 } : null
  // The first photo of the first card is what the page is waiting for.
  // (Lower case on purpose: React 18 does not know the camel-case name.)
  const first = (i) => (eager && i === 0 ? { loading: 'eager', fetchpriority: 'high' } : { loading: 'lazy' })

  const slide = (src, i) => (
    failed.has(i)
      ? <Fallback text="Photo unavailable" />
      : near(i)
        ? <img
            src={sourceOf(src, i)} alt={total > 1 ? `${alt}, photo ${i + 1} of ${total}` : alt}
            {...first(i)} {...box} decoding="async" draggable="false"
            onError={() => onImgError(src, i)}
          />
        : null
  )

  const cls = ['ls-photos', isStatic && 'is-static', onActivate && 'is-pressable', className].filter(Boolean).join(' ')

  if (total === 0) {
    return (
      <div className={cls} onClick={onActivate}>
        <Fallback text="No photos yet" />
        {children}
      </div>
    )
  }

  return (
    <div
      className={cls} role="group" aria-roledescription="carousel"
      aria-label={total > 1 ? `Photos of ${alt}, ${total} in all` : `Photo of ${alt}`}
      onKeyDown={onKeyDown}
    >
      {isStatic ? (
        <div className="ls-photos-one" onClick={onActivate}>{slide(list[index], index)}</div>
      ) : (
        <div ref={track} className="ls-photos-track" onScroll={onScroll} onClick={onActivate}>
          {list.map((src, i) => (
            <div key={src} className="ls-photos-slide" aria-hidden={i === index ? undefined : 'true'}>{slide(src, i)}</div>
          ))}
        </div>
      )}

      {total > 1 && (
        <>
          <button
            type="button" className="ls-photos-arrow ls-photos-prev" aria-label="Previous photo"
            disabled={index === 0} onClick={() => show(index - 1)} onPointerEnter={reachFor} onFocus={reachFor}
          ><ChevronLeft size={18} aria-hidden="true" /></button>
          <button
            type="button" className="ls-photos-arrow ls-photos-next" aria-label="Next photo"
            disabled={index === total - 1} onClick={() => show(index + 1)} onPointerEnter={reachFor} onFocus={reachFor}
          ><ChevronRight size={18} aria-hidden="true" /></button>
          <span className="ls-photos-count" aria-live="polite">
            <span aria-hidden="true">{index + 1} / {total}</span>
            <span className="sr-only">Photo {index + 1} of {total}</span>
          </span>
        </>
      )}
      {children}
    </div>
  )
}

export default memo(PhotoCarousel)
