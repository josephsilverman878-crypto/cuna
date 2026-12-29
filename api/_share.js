// Link previews for one listing and for one agent page, and the sitemap of
// listings and agent pages.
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
//   /agent/:id              the same, for an agent's public page (agent
//                           previews below).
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
//   - schema.org data for a search engine (listingJsonLd) says the same
//     facts the page shows and nothing more: an Offer with the price when
//     there is one, about an Apartment or Residence with its address, beds,
//     baths and size. A page that is not there carries none.
//   - Nothing from the listing reaches the page except through esc().
//   - A listing answer is not handed to the CDN to keep (no s-maxage): it
//     is different for a fetcher and for a person at the same address. It
//     is kept in this function's memory for a few minutes instead, so a
//     burst of fetchers (a link dropped in a group chat) is one database
//     read. The sitemap is the same for everyone and the CDN keeps it for
//     an hour.
//
// Agent previews (/agent/:id) follow the same rules, with these on top:
//   - Only a person agent_public() returns (a verified poster; anon may call
//     it, 46-wave4-broker-tools.sql). Anyone else is the same 404.
//   - Facts only: the name, the license type and the brokerage ONLY from
//     poster_badge() (State data, 60-verify-agents.sql; never the type or
//     name a poster typed), how many homes are live, the member-since month.
//     Without a badge the role is a neutral "Posts Cunas", the
//     schema.org type is Person, and the page says noindex: a search engine
//     never indexes an owner's name or an unchecked license claim.
//     Never an email address, a phone number, a license number or the bio.
//   - The picture is their photo, else their newest home's first photo,
//     else the brand card.
//   - The sitemap does not name /agent/<id>: it cannot tell an owner from
//     an agent, and a page that says noindex must not be in a sitemap. A
//     page with a State badge is found through links.
//
// Env: VITE_SUPABASE_URL / SUPABASE_URL, VITE_SUPABASE_ANON_KEY (or the
// service key when the public one is missing), PUBLIC_BASE_URL (optional;
// https://hellocuna.com when unset). No new variable.

import { createClient } from '@supabase/supabase-js'
import { esc } from './_links.js' // the one HTML escaper
import { priceText, isSale } from '../src/lib/listingTypes.js'
import { factsLine, locationLine, cardPhotos } from '../src/lib/listingChips.js'
import { memberSince } from '../src/lib/agentPage.js'
import { licenseTypeLabel } from '../src/lib/verifyRules.js'

export const SHARE_STATUSES = ['active', 'in_contract']
export const DEFAULT_SITE = 'https://hellocuna.com'
// The default share picture: public/share-card.png, made by
// scripts/share-image.mjs from the wordmark. index.html names the same file.
export const SHARE_IMAGE = { path: '/share-card.png', width: 1200, height: 630, alt: 'Cuna. Find your Cuna in New York City.' }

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


export function siteOf(env = process.env) {
  const raw = String(env.PUBLIC_BASE_URL || '').trim().replace(/\/+$/, '')
  return /^https:\/\/[a-z0-9.-]+$/i.test(raw) ? raw : DEFAULT_SITE
}

// Is this request one of the answers this file gives? Vercel may hand a
// rewritten request over with the address the visitor asked for
// (/listing/<id>) or with the rewrite's own (?share=listing&id=<id>); both
// are read. Returns null (not ours: the route goes on as before),
// { kind: 'sitemap' }, { kind: 'listing', id }, { kind: 'agent', id } or
// { kind: 'bad' }.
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
  const m = path.match(/^\/(listing|agent)\/([^/]+)\/?$/)
  if (!m && share !== 'listing' && share !== 'agent') return share ? { kind: 'bad' } : null
  const kind = m ? m[1] : share
  const id = String(m ? m[2] : typeof query.id === 'string' ? query.id : '').toLowerCase()
  return UUID.test(id) ? { kind, id } : { kind: 'bad' }
}

// The words and the picture for one listing row, or null when the row may
// not have a preview. Pure.
export function listingPreview(listing, site = DEFAULT_SITE) {
  if (!listing || !SHARE_STATUSES.includes(listing.status)) return null
  const address = String(listing.address || '').trim() || 'A Cuna'
  const hasPrice = listing.price !== null && listing.price !== undefined && listing.price !== '' && Number.isFinite(Number(listing.price)) && Number(listing.price) > 0
  const price = hasPrice ? priceText(listing) : ''
  const where = locationLine(listing)
  const facts = factsLine(listing)
  const title = [address, price].filter(Boolean).join(' · ') + ' | Cuna'
  const lead = `${isSale(listing) ? 'For sale' : 'For rent'}${where ? ' in ' + where : ''}`
  const description = [lead, facts].filter(Boolean).join(' · ') + '.' + (listing.status === 'in_contract' ? ' In contract.' : '') + ' See the photos and every fee on Cuna.'
  const photo = cardPhotos(listing, 1).find(u => /^https:\/\//i.test(u)) || null
  // The same facts as numbers, for listingJsonLd(). Each one is here only
  // when the words above say it: the tests of factsLine() and locationLine()
  // are repeated, so the data never says more than the page.
  const has = (v) => v !== null && v !== undefined && v !== ''
  const beds = Number(listing.bedrooms), baths = Number(listing.bathrooms), sqft = Number(listing.sqft)
  const hood = String(listing.neighborhood || '').trim(), city = String(listing.city || '').trim(), state = String(listing.state || '').trim()
  const cityShown = Boolean(city) && (!hood || hood.toLowerCase() !== city.toLowerCase())
  const sale = isSale(listing)
  return {
    url: `${site}/listing/${listing.id}`,
    title, description, address, price, facts, where,
    sale,
    // An apartment unless a sale says it is a house of some kind.
    homeType: sale && ['house', 'multi_family', 'townhouse'].includes(listing.property_type) ? 'Residence' : 'Apartment',
    street: String(listing.address || '').trim(),
    locality: cityShown ? city : hood,
    region: hood ? '' : state,
    amount: hasPrice ? Number(listing.price) : null,
    beds: has(listing.bedrooms) && Number.isFinite(beds) && beds >= 0 ? beds : null,
    baths: has(listing.bathrooms) && Number.isFinite(baths) && baths > 0 ? baths : null,
    sqft: Number.isFinite(sqft) && sqft > 0 ? sqft : null,
    image: photo || site + SHARE_IMAGE.path,
    ownPhoto: !!photo,
    imageAlt: photo ? `Photo of ${address}` : SHARE_IMAGE.alt,
  }
}

// schema.org for a search engine: the facts the page shows, as data. The
// home is an Apartment or a Residence; when there is a price it sits inside
// an Offer (a rent is a price per month, a sale is one price). Escaped
// exactly as agentJsonLd() does it: every "<", ">" and "&" is written as a
// \u escape, so nothing in a value can close the script tag. '' when there
// is no preview, so a listing that is not live gets no data at all.
export function listingJsonLd(p) {
  if (!p || !p.url) return ''
  const place = {
    ...(p.street ? { streetAddress: p.street } : {}),
    ...(p.locality ? { addressLocality: p.locality } : {}),
    ...(p.region ? { addressRegion: p.region } : {}),
  }
  const home = {
    '@type': p.homeType === 'Residence' ? 'Residence' : 'Apartment',
    name: p.address,
    url: p.url,
    ...(Object.keys(place).length ? { address: { '@type': 'PostalAddress', ...place } } : {}),
    ...(p.beds !== null && p.beds !== undefined ? { numberOfBedrooms: p.beds } : {}),
    ...(p.baths ? { numberOfBathroomsTotal: p.baths } : {}),
    ...(p.sqft ? { floorSize: { '@type': 'QuantitativeValue', value: p.sqft, unitCode: 'FTK' } } : {}),
    ...(p.ownPhoto ? { image: p.image } : {}),
  }
  const data = p.amount
    ? {
        '@context': 'https://schema.org',
        '@type': 'Offer',
        url: p.url,
        price: p.amount,
        priceCurrency: 'USD',
        businessFunction: p.sale ? 'http://purl.org/goodrelations/v1#Sell' : 'http://purl.org/goodrelations/v1#LeaseOut',
        // A rent is the price of one month; a sale never says so.
        ...(p.sale ? {} : { priceSpecification: { '@type': 'UnitPriceSpecification', price: p.amount, priceCurrency: 'USD', unitCode: 'MON' } }),
        itemOffered: home,
      }
    : { '@context': 'https://schema.org', ...home }
  return JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')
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
<script type="application/ld+json">${listingJsonLd(p)}</script>
</head>
<body style="${PAGE_STYLE}">
<p><a href="${esc(site)}/">Cuna</a></p>
<h1>${esc(p.address)}</h1>
<p>${esc([p.price, p.facts, p.where].filter(Boolean).join(' · '))}</p>
${p.ownPhoto ? `<p><img src="${esc(p.image)}" alt="${esc(p.imageAlt)}" style="max-width:100%" /></p>` : ''}
<p>${esc(p.description)}</p>
<p><a href="${esc(site)}/feed">Browse Cunas</a></p>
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
<title>This Cuna is not available | Cuna</title>
</head>
<body style="${PAGE_STYLE}">
<h1>This Cuna is not available</h1>
<p>It may have been rented, sold or taken down.</p>
<p><a href="${esc(site)}/feed">Browse Cunas</a></p>
</body>
</html>
`
}

// ---------------------------------------------------------------- agents
const httpsUrl = (u) => {
  const s = String(u || '').trim().replace(/^http:\/\//i, 'https://')
  return /^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(s) && !/^https:\/\/localhost/i.test(s) ? s : ''
}

// The words and the picture for one agent_public() row, or null when there
// is no such public page. `badge` is their poster_badge() row or null. Pure.
export function agentPreview(agent, badge, site = DEFAULT_SITE) {
  if (!agent || !agent.id || !UUID.test(String(agent.id).toLowerCase())) return null
  const name = String(agent.name || '').trim() || 'Agent'
  // A license type only from the State badge; a typed one is not a fact.
  const licensed = Boolean(badge)
  const label = licensed ? licenseTypeLabel(badge.license_type) : ''
  // The State's business name only. A name the poster typed is not a fact.
  const firm = String(badge?.brokerage_name || '').trim()
  const active = Array.isArray(agent.active_listings) ? agent.active_listings : []
  const since = memberSince(agent.member_since)
  const role = licensed ? `${label.charAt(0).toUpperCase()}${label.slice(1).toLowerCase()}${firm ? ' at ' + firm : ''}` : 'Posts Cunas'
  // A search engine reads this, so the plain words stand next to the new
  // one, in brackets, once: in the count when there is one, else at the end.
  const homes = active.length ? `${active.length} Cuna${active.length === 1 ? '' : 's'} (apartments and homes) posted now.` : ''
  const description = [role + '.', homes, since ? `On Cuna since ${since}.` : '', homes ? 'See their Cunas.' : 'See their Cunas (apartments and homes).'].filter(Boolean).join(' ')
  const avatar = httpsUrl(agent.avatar_url)
  const homePhoto = active.map(l => httpsUrl(l?.photo)).find(Boolean) || ''
  const image = avatar || homePhoto
  return {
    url: `${site}/agent/${String(agent.id).toLowerCase()}`,
    title: `${name} | Cuna`,
    name, role, description, firm,
    licensed,
    image: image || site + SHARE_IMAGE.path,
    ownPhoto: Boolean(image),
    portrait: Boolean(avatar),
    imageAlt: avatar ? `Photo of ${name}` : homePhoto ? `A Cuna posted by ${name}` : SHARE_IMAGE.alt,
  }
}

// schema.org for a search engine: facts only. Every "<" is written as
// \u003c so nothing in a value can close the script tag.
export function agentJsonLd(p) {
  const data = {
    '@context': 'https://schema.org',
    '@type': p.licensed ? 'RealEstateAgent' : 'Person',
    name: p.name,
    url: p.url,
    description: p.description,
    ...(p.ownPhoto ? { image: p.image } : {}),
    ...(p.firm ? { parentOrganization: { '@type': 'Organization', name: p.firm } } : {}),
  }
  return JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')
}

export function renderAgentHtml(p, site = DEFAULT_SITE) {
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
<link rel="canonical" href="${esc(p.url)}" />${p.licensed ? '' : '\n<meta name="robots" content="noindex" />'}
<meta property="og:type" content="profile" />
<meta property="og:site_name" content="Cuna" />
<meta property="og:title" content="${esc(p.title)}" />
<meta property="og:description" content="${esc(p.description)}" />
<meta property="og:url" content="${esc(p.url)}" />
<meta property="og:image" content="${esc(p.image)}" />${size}
<meta property="og:image:alt" content="${esc(p.imageAlt)}" />
<meta name="twitter:card" content="${p.portrait ? 'summary' : 'summary_large_image'}" />
<meta name="twitter:title" content="${esc(p.title)}" />
<meta name="twitter:description" content="${esc(p.description)}" />
<meta name="twitter:image" content="${esc(p.image)}" />
<script type="application/ld+json">${agentJsonLd(p)}</script>
</head>
<body style="${PAGE_STYLE}">
<p><a href="${esc(site)}/">Cuna</a></p>
<h1>${esc(p.name)}</h1>
<p>${esc(p.role)}</p>
${p.ownPhoto ? `<p><img src="${esc(p.image)}" alt="${esc(p.imageAlt)}" style="max-width:100%" /></p>` : ''}
<p>${esc(p.description)}</p>
<p><a href="${esc(site)}/feed">Browse Cunas</a></p>
</body>
</html>
`
}

// An agent page that is not public, or never existed: the same for both.
export function renderAgentGoneHtml(site = DEFAULT_SITE) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex" />
<title>This page is not available | Cuna</title>
</head>
<body style="${PAGE_STYLE}">
<h1>This page is not available</h1>
<p>The person may no longer be posting on Cuna, or the link may be wrong.</p>
<p><a href="${esc(site)}/feed">Browse Cunas</a></p>
</body>
</html>
`
}

// rows: [{ id, updated_at }]. One line per listing, nothing else. Pure.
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

async function answerAgent(req, res, id, { supabase, site, now, head }) {
  res.setHeader('Vary', 'User-Agent')
  const key = 'agent:' + id
  const hit = kept.get(key)
  if (hit && now - hit.at < KEEP_MS) return send(res, hit.status, HTML, hit.body, 'public, max-age=300', head)
  if (!supabase) return send(res, 503, HTML, renderAgentGoneHtml(site), 'no-store', head)
  const { data, error } = await supabase.rpc('agent_public', { p_id: id })
  if (error) {
    console.error('Share preview: the agent page could not be read:', error.code || 'error')
    res.setHeader('Retry-After', '120')
    return send(res, 503, HTML, renderAgentGoneHtml(site), 'no-store', head)
  }
  // The State's badge row, when there is one. Without it the preview simply
  // names no brokerage; it never stops the preview.
  let badge = null
  if (data) {
    const got = await supabase.rpc('poster_badge', { p_ids: [id] })
    if (got.error) console.error('Share preview: the badge could not be read:', got.error.code || 'error')
    else badge = (Array.isArray(got.data) ? got.data : []).find(r => String(r?.profile_id || '').toLowerCase() === id) || null
  }
  const preview = agentPreview(data, badge, site)
  const status = preview ? 200 : 404
  const body = preview ? renderAgentHtml(preview, site) : renderAgentGoneHtml(site)
  if (kept.size >= KEEP_MAX) kept.delete(kept.keys().next().value)
  kept.set(key, { at: now, status, body })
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
  if (ask.kind === 'agent') return answerAgent(req, res, ask.id, { supabase, site, now, head })
  return answerListing(req, res, ask.id, { supabase, site, now, head })
}
