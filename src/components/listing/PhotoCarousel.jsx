import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, ImageOff } from 'lucide-react'
import '../../listings.css'

// The photos of one home, swipeable without opening the listing.
//
//   <PhotoCarousel photos={listing.photos} alt={listing.address} />
//   <PhotoCarousel photo={card.photo} alt={card.address} mode="static" />
//
// mode="swipe" (default): a CSS scroll-snap row. A finger swipes it, a
//   trackpad scrolls it, and the arrows move it one photo at a time. The
//   arrows fade in under a mouse and are always reachable with Tab.
// mode="static": one photo at a time with arrows and dots, and NO sideways
//   scrolling of its own. Use it inside a row that already scrolls sideways
//   (the chat's card row), where a second swipe area would fight the first.
//
// Only the photo on screen and its neighbours are loaded; a photo that
// fails to load becomes a quiet tile instead of a broken image. `photos`
// may be an array or missing; `photo` is a single address (older chat cards).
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

const MAX_DOTS = 5

function PhotoCarousel({ photos, photo, alt = 'Home', mode = 'swipe', onActivate, onIndexChange, eager = false, className = '', children }) {
  const list = useMemo(() => clean(photos, photo), [photos, photo])
  const total = list.length
  const isStatic = mode === 'static'
  const track = useRef(null)
  const frame = useRef(0)
  const current = useRef(0)
  const [index, setIndex] = useState(0)
  const [reach, setReach] = useState(0)         // the furthest photo seen so far
  const [failed, setFailed] = useState(() => new Set())

  // A different home in the same card slot starts again at the first photo.
  const signature = list.join('|')
  useEffect(() => {
    current.current = 0
    setIndex(0); setReach(0); setFailed(new Set())
    if (track.current) track.current.scrollLeft = 0
  }, [signature])

  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  const show = useCallback((i) => {
    const next = Math.max(0, Math.min(total - 1, i))
    current.current = next
    setIndex(next)
    setReach(r => Math.max(r, next))
    onIndexChange?.(next)
    const el = track.current
    if (el && !isStatic) el.scrollTo({ left: next * el.clientWidth, behavior: reducedMotion() ? 'auto' : 'smooth' })
  }, [total, isStatic, onIndexChange])

  // Swiping moves the row itself; this only reads where it came to rest.
  const onScroll = () => {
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

  const markFailed = (i) => setFailed(prev => { const n = new Set(prev); n.add(i); return n })
  // The photo on screen, the one after it, and any already seen.
  const near = (i) => i <= reach + 1

  const slide = (src, i) => (
    failed.has(i)
      ? <Fallback text="Photo unavailable" />
      : near(i)
        ? <img
            src={src} alt={total > 1 ? `${alt}, photo ${i + 1} of ${total}` : alt}
            loading={eager && i === 0 ? 'eager' : 'lazy'} decoding="async" draggable="false"
            onError={() => markFailed(i)}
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

  const dots = Math.min(total, MAX_DOTS)
  // With more photos than dots, the lit dot follows how far along you are.
  const litDot = total <= MAX_DOTS ? index : Math.round((index / (total - 1)) * (dots - 1))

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
            disabled={index === 0} onClick={() => show(index - 1)}
          ><ChevronLeft size={18} aria-hidden="true" /></button>
          <button
            type="button" className="ls-photos-arrow ls-photos-next" aria-label="Next photo"
            disabled={index === total - 1} onClick={() => show(index + 1)}
          ><ChevronRight size={18} aria-hidden="true" /></button>
          <span className="ls-photos-count" aria-live="polite">
            <span aria-hidden="true">{index + 1} / {total}</span>
            <span className="sr-only">Photo {index + 1} of {total}</span>
          </span>
          {isStatic && (
            <span className="ls-photos-dots" aria-hidden="true">
              {Array.from({ length: dots }, (_, i) => <span key={i} className={i === litDot ? 'is-on' : undefined} />)}
            </span>
          )}
        </>
      )}
      {children}
    </div>
  )
}

export default memo(PhotoCarousel)
