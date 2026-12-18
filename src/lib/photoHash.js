// The browser half of the photo check: shrink a picture to 9 x 8 grey pixels
// and hand them to dHash() (src/lib/listingRisk.js, pure and tested). Only
// the 16-character hash ever leaves this file; the picture is not sent
// anywhere by it. Anything the browser cannot do gives null, and the listing
// is simply not compared.

import { dHash } from './listingRisk.js'

function canvas9x8() {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(9, 8)
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas')
    c.width = 9; c.height = 8
    return c
  }
  return null
}

// A File or Blob -> 16 hex characters, or null.
export async function hashImage(blob) {
  let bitmap = null
  try {
    if (!blob || typeof createImageBitmap !== 'function') return null
    bitmap = await createImageBitmap(blob)
    const c = canvas9x8()
    const ctx = c?.getContext('2d', { willReadFrequently: true })
    if (!ctx) return null
    ctx.drawImage(bitmap, 0, 0, 9, 8)
    const px = ctx.getImageData(0, 0, 9, 8).data
    const grey = new Array(72)
    for (let i = 0; i < 72; i++) grey[i] = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2]
    return dHash(grey)
  } catch {
    return null
  } finally {
    try { bitmap?.close?.() } catch { /* nothing to free */ }
  }
}

// Several pictures, one at a time. -> [hex or null], same order.
export async function hashImages(blobs) {
  const out = []
  for (const b of blobs || []) out.push(await hashImage(b))
  return out
}

// A picture already on Cuna (a card-size copy). Given up after `ms`.
export async function hashUrl(url, ms = 4000) {
  if (typeof fetch !== 'function' || !url) return null
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null
  const timer = ctrl ? setTimeout(() => ctrl.abort(), ms) : null
  try {
    const res = await fetch(url, { mode: 'cors', signal: ctrl?.signal })
    if (!res.ok) return null
    return await hashImage(await res.blob())
  } catch {
    return null
  } finally {
    if (timer) clearTimeout(timer)
  }
}
