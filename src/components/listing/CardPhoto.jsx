import { useState } from 'react'
import { cardSources } from '../../lib/photoSizes'

// One listing photo at card size, for a thumbnail or a small picture that is
// not a carousel (the inbox row, the gallery's thumbnails and side photos).
//
//   <CardPhoto src={listing.photos[0]} alt="" />
//
// It asks for the card-size copy when the photo has one
// (src/lib/photoSizes.js) and, if that does not load, for the photo itself.
// A photo with no copy is asked for as it is. When nothing loads, `fallback`
// is drawn in its place (nothing by default), never a broken image.
// Below the fold by default: loading="lazy" and decoding="async".
export default function CardPhoto({ src, alt = '', fallback = null, loading = 'lazy', onError, ...rest }) {
  // How many of the sources failed, for THIS src only: a new photo starts
  // again at the card-size copy on its very first render.
  const [state, setState] = useState({ src, tried: 0 })
  const tried = state.src === src ? state.tried : 0
  const setTried = (fn) => setState(s => ({ src, tried: fn(s.src === src ? s.tried : 0) }))
  const sources = cardSources(src)
  if (!sources.src) return fallback
  const now = tried === 0 ? sources.src : tried === 1 ? sources.fallback : null
  if (!now) return fallback
  return (
    <img
      src={now} alt={alt} loading={loading} decoding="async" draggable="false"
      onError={(e) => { setTried(t => t + 1); if (tried > 0 || !sources.fallback) onError?.(e) }}
      {...rest}
    />
  )
}
