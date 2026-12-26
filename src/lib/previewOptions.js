// The options for review (Part 2 of the round): pages at /preview/... that
// show ideas for the home page, the header and "Post your Cuna". They live
// on the review branch and are NOT meant to be merged.
//
// PREVIEW_OPTIONS_ON is a safety net in case the branch is ever merged by
// mistake: on the live site's own addresses it is false, src/main.jsx then
// draws no /preview route, and those addresses are "Page not found" like any
// other address that does not exist. Everywhere else (a Vercel preview
// address, localhost) it is true.
//
// Pure (no React, no import.meta.env), so it runs under plain Node:
// tests/preview-options.test.mjs. Kept to the switch alone, because
// src/main.jsx imports it and so it is in the first download; the list of
// options is in src/lib/previewList.js, which only the preview pages load.

// The addresses the live site answers at (CLAUDE.md, "Stack").
export const LIVE_HOSTS = ['hellocuna.com', 'www.hellocuna.com', 'cuna-xi.vercel.app']

// True when the options may be shown on this hostname. No hostname at all
// (nothing to go by) counts as live: off.
export function previewOptionsOn(hostname) {
  const host = String(hostname || '').trim().toLowerCase().replace(/\.$/, '')
  if (!host) return false
  return !LIVE_HOSTS.includes(host)
}

export const PREVIEW_OPTIONS_ON = previewOptionsOn(typeof window !== 'undefined' && window.location ? window.location.hostname : '')
