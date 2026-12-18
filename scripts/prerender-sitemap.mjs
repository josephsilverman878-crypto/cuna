// The sitemap of pages, and the "is this build safe to ship" check. Shared
// by prerender-neighborhoods.mjs and prerender-static.mjs. Pure except for
// writePagesSitemap(); nothing here runs on import.
//
// Three files make the sitemap:
//   /sitemap.xml           committed (public/sitemap.xml). An index that
//                          names the two below. The build never writes it,
//                          so a database hiccup at deploy cannot wipe it.
//   /sitemap-pages.xml     written here at build: the public pages and one
//                          line per neighborhood page that was written.
//   /sitemap-listings.xml  answered live from the database (api/_share.js):
//                          every live listing, and the agent page of each
//                          person who posted one.
//
// Only pages anyone may read go in. Nothing signed-in, nothing under /api/.

import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'

export const PAGES_SITEMAP = 'sitemap-pages.xml'

// Public pages that exist whatever the flags say.
export const STATIC_PATHS = ['/', '/feed', '/neighborhoods', '/market', '/help', '/what-cuna-does', '/new-to-ny', '/for-brokers', '/terms', '/privacy']

// Cuna has 209 neighborhoods (42-wave1-search.sql). A Production build that
// writes fewer pages than this floor, or fewer than nine in ten of the
// neighborhoods the database returned, is not shipped.
export const MIN_NEIGHBORHOOD_PAGES = 150

export function sitemapXml(urls) {
  const unique = [...new Set(urls)]
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${unique.map(u => `  <url><loc>${u}</loc></url>`).join('\n')}\n</urlset>\n`
}

export function locsOf(xml) {
  return [...String(xml || '').matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1])
}

// Writes dist/sitemap-pages.xml: what is already there, the static pages,
// and `extra`. Running it twice adds nothing twice.
export function writePagesSitemap(dist, site, extra = []) {
  const file = resolve(dist, PAGES_SITEMAP)
  const before = existsSync(file) ? locsOf(readFileSync(file, 'utf8')) : []
  const urls = [...STATIC_PATHS.map(p => site + p), ...before, ...extra]
  writeFileSync(file, sitemapXml(urls))
  return new Set(urls).size
}

// Why this build must not go live, in plain words, or '' when it may.
//   production  is this the Production build on Vercel?
//   skipped     PRERENDER=0 was set on purpose
//   reason      why nothing was written, when nothing was
//   written     neighborhood pages written
//   total       neighborhoods the database returned
// Outside Production the answer is always '': a preview or a laptop without
// the database still builds, as before.
export function buildProblem({ production, skipped = false, reason = '', written = 0, total = 0 }) {
  if (!production || skipped) return ''
  if (reason) return `no neighborhood pages were written (${reason})`
  const need = Math.max(MIN_NEIGHBORHOOD_PAGES, Math.ceil(total * 0.9))
  if (written < need) return `only ${written} neighborhood pages were written; at least ${need} were expected`
  return ''
}
