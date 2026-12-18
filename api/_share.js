// Link previews for one listing, and the sitemap of listings.
//
// The site is a single-page app: every address without a file of its own is
// answered with the same empty shell (vercel.json), so a link to
// /listing/:id pasted into iMessage, WhatsApp, Slack or X used to show the
// front page's title and no picture, and a search engine saw nothing.
//
// This file is NOT a route (the underscore). Vercel Hobby allows 12 route
// files and all 12 are taken, so the two answers below live inside
// api/recorded-sales.js, the other public read-only route, and are reached
// by two rewrites in vercel.json:
//
//   /listing/:id            only when the User-Agent is a link-preview
//                           fetcher or a search engine (BOT_UA below). A
//                           person's browser never comes here: it gets the
//                           app shell exactly as before.
//   /sitemap-listings.xml   for everyone.
//
// The rules:
//   - Only a listing that is Active or In contract gets a preview or a
//     sitemap line (SHARE_STATUSES). Anything else, and a made-up id, is
//     answered with a real 404 that says nothing about the listing.
//   - The database is read with the public key first (what any visitor may
//     see under row level security) AND the status is checked here too.
//   - Facts about the home only: address, price, beds, baths, size, area,
//     the first photo. Never the poster, a brokerage, a phone number, an
//     email address, or the description a poster typed (free text can hold
//     any of those).
//   - The price is priceText(): a sale never says "/mo".
//   - Nothing from the listing reaches the page except through esc().
//   - A listing answer is not handed to the CDN to keep (no s-maxage): it
//     is different for a fetcher and for a person at the same address. It
//     is kept in this function's memory for a few minutes instead, so a
//     burst of fetchers (a link dropped in a group chat) is one database
//     read. The sitemap is the same for everyone and the CDN keeps it for
//     an hour.
//
// Env: VITE_SUPABASE_URL / SUPABASE_URL, VITE_SUPABASE_ANON_KEY (or the
// service key when the public one is missing), PUBLIC_BASE_URL (optional;
// https://hellocuna.com when unset). No new variable.

import { createClient } from '@supabase/supabase-js'
import { priceText, isSale } from '../src/lib/listingTypes.js'
import { factsLine, locationLine, cardPhotos } from '../src/lib/listingChips.js'

export const SHARE_STATUSES = ['active', 'in_contract']
export const DEFAULT_SITE = 'https://hellocuna.com'
// The default share picture: public/share-card.png, made by
// scripts/share-image.mjs from the wordmark. index.html names the same file.
export const SHARE_IMAGE = { path: '/share-card.png', width: 1200, height: 630, alt: 'Cuna. Find your home in New York City.' }

// The fetchers that read a page's head to draw a preview, and the search
// engines. Written with the capitals each one really sends, because the
// rewrite in vercel.json matches letter for letter; a test keeps the two in
// step. iMessage sends "facebookexternalhit/1.1 Facebot Twitterbot/1.0".
// A name must be one only a fetcher sends: "Pinterestbot", not "Pinterest",
// because the Pinterest app's own browser (a person) says "Pinterest" too,
// and a person must always get the app.
export const BOT_NAMES = [
  'facebookexternalhit', 'Facebot', 'Twitterbot', 'WhatsApp', 'Slackbot', 'Slack-ImgProxy', 'LinkedInBot',
  'Discordbot', 'TelegramBot', 'Pinterestbot', 'redditbot', 'SkypeUriPreview', 'Embedly', 'Iframely', 'vkShare',
  'Googlebot', 'Google-InspectionTool', 'bingbot', 'Applebot', 'DuckDuckBot', 'Bluesky', 'Mastodon',
]
export const BOT_UA = `.*(${BOT_NAMES.join('|')}).*`

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const COLUMNS = 'id, status, address, price, listing_type, property_type, bedrooms, bathrooms, sqft, neighborhood, city, state, photos'
const KEEP_MS = 5 * 60 * 1000
const KEEP_MAX = 500
const SITEMAP_PAGE = 1000
const SITEMAP_MAX = 20000

export const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

export function siteOf(env = process.env) {
  const raw = String(env.PUBLIC_BASE_URL || '').trim().replace(/\/+$/, '')
  return /^https:\/\/[a-z0-9.-]+$/i.test(raw) ? raw : DEFAULT_SITE
}

// Is this request one of the two answers this file gives? Vercel may hand a
// rewritten request over with the address the visitor asked for
// (/listing/<id>) or with the rewrite's own (?share=listing&id=<id>); both
// are read. Returns null (not ours: the route goes on as before),
// { kind: 'sitemap' }, { kind: 'listing', id } or { kind: 'bad' }.
export function shareRequest(req) {
  const url = typeof req?.url === 'string' ? req.url : ''
  const path = url.split('?')[0].split('#')[0]
  const query = req?.query && typeof req.query === 'object' ? req.query : {}
  const share = typeof query.share === 'string' ? query.share : ''
  if (path === '/sitemap-listings.xml' || share === 'sitemap') {
    // One spelling only (the rule of api/_query.js): the CDN keeps the
    // sitemap under its whole address, so an extra letter in the query string
    // would be a new copy and every row read again. Refused before any read.
    return Object.keys(query).every(k => k === 'share') && typeof (query.share ?? '') === 'string' ? { kind: 'sitemap' } : { kind: 'bad' }
  }
  const m = path.match(/^\/listing\/([^/]+)\/?$/)
  if (!m && share !== 'listing') return share ? { kind: 'bad' } : null
  const id = String(m ? m[1] : typeof query.id === 'string' ? query.id : '').toLowerCase()
  return UUID.test(id) ? { kind: 'listing', id } : { kind: 'bad' }
}

// The words and the picture for one listing row, or null when the row may
// not have a preview. Pure.
export function listingPreview(listing, site = DEFAULT_SITE) {
  if (!listing || !SHARE_STATUSES.includes(listing.status)) return null
  const address = String(listing.address || '').trim() || 'Home on Cuna'
  const hasPrice = listing.price !== null && listing.price !== undefined && listing.price !== '' && Number.isFinite(Number(listing.price)) && Number(listing.price) > 0
  const price = hasPrice ? priceText(listing) : ''
  const where = locationLine(listing)
  const facts = factsLine(listing)
  const title = [address, price].filter(Boolean).join(' · ') + ' | Cuna'
  const lead = `${isSale(listing) ? 'For sale' : 'For rent'}${where ? ' in ' + where : ''}`
  const description = [lead, facts].filter(Boolean).join(' · ') + '.' + (listing.status === 'in_contract' ? ' In contract.' : '') + ' See the photos and every fee on Cuna.'
  const photo = cardPhotos(listing, 1).find(u => /^https:\/\//i.test(u)) || null
  return {
    url: `${site}/listing/${listing.id}`,
    title, description, address, price, facts, where,
    image: photo || site + SHARE_IMAGE.path,
    ownPhoto: !!photo,
    imageAlt: photo ? `Photo of ${address}` : SHARE_IMAGE.alt,
  }
}

const PAGE_STYLE = "font-family:system-ui,sans-serif;color:#2C2420;background:#F5F0E8;max-width:680px;margin:0 auto;padding:24px"

// The whole page a fetcher gets. Small on purpose: the head is the point,
// and the body says the same facts in plain text for a search engine.
export function renderListingHtml(p, site = DEFAULT_SITE) {
  const size = p.ownPhoto ? '' : `
<meta property="og:image:width" content="${SHARE_IMAGE.width}" />
<meta property="og:image:height" content="${SHARE_IMAGE.height}" />`
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(p.title)}</title>
<meta name="description" content="${esc(p.description)}" />
<link rel="canonical" href="${esc(p.url)}" />
<meta property="og:type" content="website" />
<meta property="og:site_name" content="Cuna" />
<meta property="og:title" content="${esc(p.title)}" />
<meta property="og:description" content="${esc(p.description)}" />
<meta property="og:url" content="${esc(p.url)}" />
<meta property="og:image" content="${esc(p.image)}" />${size}
<meta property="og:image:alt" content="${esc(p.imageAlt)}" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${esc(p.title)}" />
<meta name="twitter:description" content="${esc(p.description)}" />
<meta name="twitter:image" content="${esc(p.image)}" />
</head>
<body style="${PAGE_STYLE}">
<p><a href="${esc(site)}/">Cuna</a></p>
<h1>${esc(p.address)}</h1>
<p>${esc([p.price, p.facts, p.where].filter(Boolean).join(' · '))}</p>
${p.ownPhoto ? `<p><img src="${esc(p.image)}" alt="${esc(p.imageAlt)}" style="max-width:100%" /></p>` : ''}
<p>${esc(p.description)}</p>
<p><a href="${esc(site)}/feed">Browse homes on Cuna</a></p>
</body>
</html>
`
}

// A listing that is gone, never existed, or is not public: the same page
// for all three, so the answer says nothing about which it was.
export function renderGoneHtml(site = DEFAULT_SITE) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex" />
<title>This home is not listed on Cuna | Cuna</title>
</head>
<body style="${PAGE_STYLE}">
<h1>This home is not listed on Cuna</h1>
<p>It may have been rented, sold or taken down.</p>
<p><a href="${esc(site)}/feed">Browse homes on Cuna</a></p>
</body>
</html>
`
}

// rows: [{ id, updated_at }]. Pure.
export function listingsSitemap(rows, site = DEFAULT_SITE) {
  const lines = []
  const seen = new Set()
  for (const r of rows || []) {
    const id = String(r?.id || '').toLowerCase()
    if (!UUID.test(id) || seen.has(id)) continue
    seen.add(id)
    const day = typeof r.updated_at === 'string' && /^\d{4}-\d{2}-\d{2}/.test(r.updated_at) ? r.updated_at.slice(0, 10) : ''
    lines.push(`  <url><loc>${site}/listing/${id}</loc>${day ? `<lastmod>${day}</lastmod>` : ''}</url>`)
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${lines.join('\n')}${lines.length ? '\n' : ''}</urlset>\n`
}

function clientFor(env) {
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL
  // The public key first: row level security then shows this function
  // exactly what a signed-out visitor may see.
  const key = env.VITE_SUPABASE_ANON_KEY || env.SUPABASE_ANON_KEY || env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
}

// Listing answers this function has already worked out: id -> { at, status, body }.
const kept = new Map()
export function forgetKept() { kept.clear() }

function send(res, status, type, body, cache, head) {
  res.setHeader('Content-Type', type)
  res.setHeader('Cache-Control', cache)
  res.statusCode = status
  res.end(head ? '' : body)
}

const HTML = 'text/html; charset=utf-8'

async function answerListing(req, res, id, { supabase, site, now, head }) {
  // The same address answers a person's browser with the app, so any cache
  // between here and the reader must tell the two apart.
  res.setHeader('Vary', 'User-Agent')
  const hit = kept.get(id)
  if (hit && now - hit.at < KEEP_MS) return send(res, hit.status, HTML, hit.body, 'public, max-age=300', head)
  if (!supabase) return send(res, 503, HTML, renderGoneHtml(site), 'no-store', head)
  const { data, error } = await supabase.from('listings').select(COLUMNS).eq('id', id).in('status', SHARE_STATUSES).maybeSingle()
  if (error) {
    // Could not be read: not a 404 (a search engine would drop the page).
    console.error('Share preview: the listing could not be read:', error.code || 'error')
    res.setHeader('Retry-After', '120')
    return send(res, 503, HTML, renderGoneHtml(site), 'no-store', head)
  }
  const preview = listingPreview(data, site)
  const status = preview ? 200 : 404
  const body = preview ? renderListingHtml(preview, site) : renderGoneHtml(site)
  if (kept.size >= KEEP_MAX) kept.delete(kept.keys().next().value)
  kept.set(id, { at: now, status, body })
  return send(res, status, HTML, body, 'public, max-age=300', head)
}

async function answerSitemap(req, res, { supabase, site, head }) {
  const XML = 'application/xml; charset=utf-8'
  if (!supabase) return send(res, 503, XML, listingsSitemap([], site), 'no-store', head)
  const rows = []
  for (let from = 0; from < SITEMAP_MAX; from += SITEMAP_PAGE) {
    const { data, error } = await supabase.from('listings').select('id, updated_at').in('status', SHARE_STATUSES)
      .order('id', { ascending: true }).range(from, from + SITEMAP_PAGE - 1)
    if (error) {
      // An empty sitemap would tell a search engine every listing is gone.
      console.error('Listings sitemap: could not be read:', error.code || 'error')
      res.setHeader('Retry-After', '600')
      return send(res, 503, XML, listingsSitemap([], site), 'no-store', head)
    }
    rows.push(...(data || []))
    if (!data || data.length < SITEMAP_PAGE) break
  }
  return send(res, 200, XML, listingsSitemap(rows, site), 'public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400', head)
}

// `ask` is what shareRequest() returned (never null here). `deps` is for the
// tests: { supabase, env, now }.
export async function handleShare(req, res, ask, deps = {}) {
  const env = deps.env || process.env
  const site = siteOf(env)
  const head = String(req?.method || 'GET').toUpperCase() === 'HEAD'
  if (ask.kind === 'bad') return send(res, 404, HTML, renderGoneHtml(site), 'public, max-age=300', head)
  const supabase = deps.supabase !== undefined ? deps.supabase : clientFor(env)
  const now = typeof deps.now === 'number' ? deps.now : Date.now()
  if (ask.kind === 'sitemap') return answerSitemap(req, res, { supabase, site, head })
  return answerListing(req, res, ask.id, { supabase, site, now, head })
}
