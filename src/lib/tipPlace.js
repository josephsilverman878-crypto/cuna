// Where a one-time tip goes for its anchor box. Pure (no React, no page),
// so it can be tested: npm run test:onboarding.

export const TIP_GAP = 10        // between the anchor and the tip
export const TIP_EDGE = 12       // the least distance from the window's edge
export const TIP_ARROW_INSET = 18

// Under the anchor when there is room, otherwise above it; never past the
// window's edge; null when the anchor is out of view or nothing fits.
// `top` and `bottom` are the parts of the window taken by fixed bars.
// `side: 'above'` is for an anchor that is the heading of what it is about
// (the words and boxes right under it): the tip goes above it only, so it
// never lies over them, and steps aside (null) while there is no room.
export function placeTip(anchor, tip, view, { top = 0, bottom = 0, side } = {}) {
  const inView = anchor.bottom > top && anchor.top < view.height - bottom && anchor.right > 0 && anchor.left < view.width
  if (!inView || anchor.width <= 0 || anchor.height <= 0) return null
  const center = anchor.left + anchor.width / 2
  const left = Math.max(TIP_EDGE, Math.min(center - tip.width / 2, view.width - tip.width - TIP_EDGE))
  const arrow = Math.max(TIP_ARROW_INSET, Math.min(center - left, tip.width - TIP_ARROW_INSET))
  const below = anchor.bottom + TIP_GAP
  if (side !== 'above' && below + tip.height <= view.height - bottom - TIP_EDGE) return { side: 'below', top: below, left, arrow }
  const above = anchor.top - TIP_GAP - tip.height
  if (above >= top + TIP_EDGE) return { side: 'above', top: above, left, arrow }
  return null
}

// The selector for the dialogs, sheets and scrims the app has today. A tip
// waits while one of them is on the page.
export const OVERLAY_SELECTOR = '[aria-modal="true"], [role="dialog"], .sheet-scrim, .ck-scrim'

// One page view = one stay on a path. The feed rewrites its own address in
// place (the map switch, clearing a filter); that is still the same view.
export function nextView(prev, pathname) {
  if (prev && prev.pathname === pathname) return prev
  return { pathname, no: (prev?.no || 0) + 1 }
}
