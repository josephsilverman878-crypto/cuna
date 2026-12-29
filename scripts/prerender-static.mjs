#!/usr/bin/env node
// Pre-renders the landing page (/) and /for-brokers into dist/ after
// `vite build` and after prerender-neighborhoods.mjs (which uses the
// untouched dist/index.html as its template, so it must run first).
//
// 1. Copies the untouched app shell to dist/app.html. vercel.json sends
//    every address with no file of its own there, so /feed, /listing/:id
//    and the rest start from an empty shell, never from landing-page HTML.
//    (The copy's title is set to the front page's own title, the same
//    words index.html carries. See shellFor().)
// 2. Rewrites dist/index.html as the landing page: real text, title,
//    description and canonical link for search engines, with the app's own
//    script tags, so React takes over on load.
//    The landing page's search bar is a real form that opens /feed, the
//    same fields as src/components/landing/SearchBar.jsx, so it works
//    before the app has loaded.
// 3. Writes dist/for-brokers/index.html the same way, with the demand
//    counts as they stood at build time (the live page refreshes them).
// 4. Writes dist/feed, dist/market, dist/help, dist/what-cuna-does,
//    dist/terms and dist/privacy index.html: the shell with that page's own
//    title, description and canonical link, and an empty root (PAGE_META in
//    landingContent.js).
// 5. Makes sure dist/sitemap-pages.xml lists the public pages, /for-brokers
//    among them (prerender-sitemap.mjs). /sitemap.xml itself is a committed
//    index in public/ and is not written here.
//
// Step 1 must not fail quietly (the rewrite depends on app.html), so it
// runs first and an error there fails the build. Everything after it is
// best-effort: a data error leaves a page without live data, never a
// broken build. Words come from src/lib/landingContent.js, the same file
// the React pages read.

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createClient } from '@supabase/supabase-js'
import { LANDING, BROKERS, PAGE_META, landingMeta, landingPhotos, brokersMeta, heroCopy, brokersSub, pickGrid, hoodGroups, priceChoiceLabel, searchHref, FOOTER_LINKS, FOOTER_MORE_LINKS, FOOTER_COPYRIGHT, FOOTER_CONTACT, CONTACT_EMAIL, demandSections } from '../src/lib/landingContent.js'
import { LISTING_TYPES } from '../src/lib/listingTypes.js'
import { BEDS_OPTIONS, pricePresets } from '../src/lib/searchFilters.js'
import { writePagesSitemap } from './prerender-sitemap.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DIST = resolve(ROOT, 'dist')
const SITE = process.env.PUBLIC_BASE_URL || 'https://hellocuna.com'

function loadEnv() {
  const p = resolve(ROOT, '.env.local')
  if (!existsSync(p)) return
  for (const line of readFileSync(p, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/)
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
}

export const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// Inline styles: this HTML shows for a moment before the app's own CSS and
// React take over, so it is drawn to look like the page that follows (the
// light band, the white search card, the same type, the same order). The
// colours are the tokens'.
const WRAP = "font-family:'DM Sans',system-ui,sans-serif;color:#2C2420;background:#FAF8F5;min-height:100vh"
const H1 = "font-family:'Cormorant Garamond',Georgia,serif;font-weight:500;font-size:clamp(36px,5vw,48px);line-height:1.05;max-width:15em;margin:0 0 20px"
const H2 = "font-family:'DM Sans',system-ui,sans-serif;font-weight:600;font-size:clamp(22px,3vw,28px);line-height:1.2;margin:0 0 24px"
const H3 = 'font-size:18px;font-weight:600;margin:16px 0 4px'
const P = 'font-size:16px;line-height:1.5;color:#4A3F3A;max-width:560px'
// The front page only: its own words are Lora, as in landing.css (.lp-home).
// /for-brokers keeps H1, H2 and P.
const HOME_FONT = "'Lora',Georgia,serif"
const HOME_H1 = H1.replace("'Cormorant Garamond',Georgia,serif", HOME_FONT)
const HOME_H2 = H2.replace("'DM Sans',system-ui,sans-serif", HOME_FONT).replace('font-weight:600', 'font-weight:500')
const HOME_P = P + ';font-family:' + HOME_FONT
// A section's box on the front page: the shared Card's values (white, 16px
// corners, the soft shadow, 24px padding; 16px on a phone, in HERO_CSS).
const BOX = 'background:#FFFFFF;border-radius:16px;box-shadow:0 2px 8px rgba(44,36,32,0.08);padding:24px'
const A = 'color:#8A3B20'
const COL = 'max-width:1120px;margin:0 auto;padding:72px 20px 0'
const LIST = 'list-style:none;padding:0;margin:0;font-size:18px;line-height:1.5'
// The solid button: white on the deep brick (6.3:1), 12px corners, as in the app.
const CTA = 'display:inline-block;background:#9F4527;color:#FFFFFF;padding:13px 26px;border-radius:12px;font-weight:600;text-decoration:none'
// The outlined button.
const CTA_LINE = 'display:inline-block;padding:12px 24px;border:1.5px solid #2C2420;border-radius:12px;color:#2C2420;font-weight:600;text-decoration:none'
// The search card's pickers: 44px tall, 16px text, as the app's own bar is.
const SELECT = "width:100%;height:44px;padding:0 12px;font:inherit;font-size:16px;color:#2C2420;background:#FFFFFF;border:1px solid #8A7D77;border-radius:12px"
// What inline styles cannot say, so it is one small style block:
// from 900px the hero is centred with more room above it; under 1024px the
// plain form shows Rent / Buy, the neighborhood and the button only (the
// price and bedroom pickers are hidden, as the app's bar folds its filters
// into one button there) and the button takes a row of its own; on a phone
// the hero and the card are a little tighter, so the homes start on the
// first screen. Rent / Buy is two radio buttons drawn as one two-part
// switch (the checked one is the white part; 50px tall on a touch screen,
// as the app's own switch is). A picker's label is there for
// a screen reader and is not drawn (.cuna-sr): the app's bar has none
// either, so nothing moves when it takes over. All as in landing.css.
const HERO_CSS = `<style>@media(min-width:900px){.cuna-hero{text-align:center;padding-top:72px!important}.cuna-hero h1,.cuna-hero>p{margin-left:auto!important;margin-right:auto!important}}@media(max-width:1023px){.cuna-wide{display:none!important}.cuna-go{flex:1 1 100%!important}}@media(max-width:560px){.cuna-hero{padding-top:20px!important}.cuna-search{padding:16px!important}.cuna-now{padding-top:32px!important}.cuna-box{padding:16px!important}}.cuna-seg{display:flex;padding:3px;gap:2px;height:44px;box-sizing:border-box;border-radius:12px;background:#F3EFEA}.cuna-seg label{flex:1;display:flex;cursor:pointer}.cuna-seg input{position:absolute;opacity:0;width:1px;height:1px}.cuna-seg span{flex:1;display:flex;align-items:center;justify-content:center;padding:0 16px;border-radius:10px;font-size:14px;font-weight:600;color:#6F625C}.cuna-seg input:checked+span{background:#FFFFFF;color:#2C2420;box-shadow:0 2px 8px rgba(44,36,32,0.08)}.cuna-seg input:focus-visible+span{outline:2px solid #8A3B20;outline-offset:2px}@media(pointer:coarse){.cuna-seg{height:50px}}.cuna-sr{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}</style>`

function head(page, path) {
  const url = SITE + path
  return `<title>${esc(page.title)}</title>
    <meta name="description" content="${esc(page.description)}" />
    <link rel="canonical" href="${url}" />
    <meta property="og:title" content="${esc(page.title)}" />
    <meta property="og:description" content="${esc(page.description)}" />
    <meta property="og:url" content="${url}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Cuna" />`
}

function topBar() {
  return `<p style="margin:0;padding:14px 20px;background:#FFFFFF;border-bottom:1px solid #E7E1DA"><a href="/" style="font-family:'Cormorant Garamond',Georgia,serif;font-size:28px;font-weight:600;color:#B5532F;text-decoration:none">cuna</a></p>`
}

function footer() {
  const link = ([to, label]) => `<a href="${to}" style="color:#6F625C">${esc(label)}</a>`
  return `<footer style="max-width:1120px;margin:0 auto;padding:72px 20px 28px;font-size:14px;color:#6F625C">
      ${esc(FOOTER_COPYRIGHT)} · ${FOOTER_LINKS.map(link).join(' · ')} · <a href="mailto:${CONTACT_EMAIL}" style="color:#6F625C">${esc(FOOTER_CONTACT)}</a> · ${FOOTER_MORE_LINKS.map(link).join(' · ')}
    </footer>`
}

// The search bar as it stands before the app has loaded: a plain form with
// four pickers, in a white card of the same outer size as the app's own bar
// (src/components/landing/SearchBar.jsx: the same widest width, 20px
// padding, 44px controls, never shorter than 84px), so nothing jumps when
// the app swaps the full bar in. One row from 1024px; under that Rent / Buy
// and the neighborhood, then the button (HERO_CSS).
// Field names (type, hood, price_max, beds_min) are what Browse reads. It
// is a plain GET, so an untouched picker arrives empty, which Browse takes
// as not set. Without the app the price list cannot follow Rent / Buy, so
// it is the rent list (Rent is the one checked): pricePresets('rent'), the
// same amounts the app's Price panel offers.
// `hoods` is every neighborhood ({ slug, name, borough }); none is fine.
function searchForm(hoods) {
  const field = (cls, basis, name, label, options) => `<label${cls ? ` class="${cls}"` : ''} style="position:relative;flex:${basis};min-width:0"><span class="cuna-sr">${esc(label)}</span><select name="${name}" style="${SELECT}">${options}</select></label>`
  const option = (value, label) => `<option value="${esc(value)}">${esc(label)}</option>`
  const hoodOptions = option('', LANDING.hoodAny) + hoodGroups(hoods).map(g => `<optgroup label="${esc(g.borough)}">${g.hoods.map(n => option(n.slug, n.name)).join('')}</optgroup>`).join('')
  const priceOptions = option('', LANDING.priceAny) + pricePresets('rent').map(n => option(n, priceChoiceLabel(n))).join('')
  const bedsOptions = BEDS_OPTIONS.map(o => option(o.value, o.label)).join('')
  return `${HERO_CSS}<form action="/feed" method="get" role="search" aria-label="${esc(LANDING.searchLabel)}" class="cuna-search" style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;box-sizing:border-box;max-width:1120px;min-height:84px;margin:0 auto;padding:20px;background:#FFFFFF;border:1px solid #E7E1DA;border-radius:16px;box-shadow:0 8px 24px rgba(44,36,32,0.12);text-align:left">
            <div role="radiogroup" aria-label="${esc(LANDING.typeLabel)}" class="cuna-seg" style="flex:0 0 auto">${LISTING_TYPES.map((t, i) => `<label><input type="radio" name="type" value="${esc(t.id)}"${i === 0 ? ' checked' : ''} /><span>${esc(t.label)}</span></label>`).join('')}</div>
            ${field('', '1 1 120px', 'hood', LANDING.hoodLabel, hoodOptions)}
            ${field('cuna-wide', '0 1 170px', 'price_max', LANDING.priceLabel, priceOptions)}
            ${field('cuna-wide', '0 1 150px', 'beds_min', LANDING.bedroomsLabel, bedsOptions)}
            <button type="submit" class="cuna-go" style="flex:0 0 auto;height:44px;padding:0 20px;border:0;border-radius:12px;background:#9F4527;color:#FFFFFF;font:inherit;font-size:16px;font-weight:600;cursor:pointer">${esc(LANDING.searchCta)}</button>
          </form>`
}

function bandPhoto(p) {
  return `<figure style="margin:72px 0 0"><img src="${esc(p.src)}" alt="${esc(p.alt)}" loading="lazy" style="display:block;width:100%;aspect-ratio:21/9;object-fit:cover" />${p.caption ? `<figcaption style="max-width:1120px;margin:0 auto;padding:12px 20px 0;font-size:12px;color:#6F625C">${esc(p.caption)}</figcaption>` : ''}</figure>`
}

// The same words in the same order as src/pages/Landing.jsx: the band
// with the headline and the search bar (over the skyline drawing while it
// is switched on), the featured homes' first look in a white box, then a
// second box with ONE row of neighborhoods and, under a hairline, one line
// for Ask Cuna with a link to /ask (only when chatOn says the chat is
// switched on for this build) and one line for agents and owners. Nothing
// here names other sites. The page's own words are Lora, as in the app.
// "On Cuna now": the heading, one plain line and the two links into Browse
// are written here, exactly what the app shows until it has read the homes,
// so nothing moves when it takes over. The homes themselves are live data
// and are drawn by the app only; so is the line that says Cuna is new.
// `hoods` is the neighborhood row; `allHoods` is every neighborhood, for
// the search bar's picker. `photos` is landingPhotos(): nothing is drawn
// for none.
export function landingBody(hoods, chatOn = true, photos = landingPhotos(), allHoods = hoods) {
  const hero = heroCopy(chatOn)
  const onPhoto = photos.hero ? 'color:#FFFFFF' : ''
  return `<div style="${WRAP}">${topBar()}
    <main>
      <div style="position:relative;${onPhoto}">
        ${photos.hero ? `<img src="${esc(photos.hero.src)}" alt="${esc(photos.hero.alt)}" style="position:absolute;top:0;left:0;width:100%;height:100%;object-fit:cover;object-position:center bottom" /><div style="position:absolute;top:0;left:0;width:100%;height:100%;background:rgba(44,36,32,0.55)"></div>` : ''}
        <div class="cuna-hero" style="position:relative;max-width:1120px;margin:0 auto;padding:${photos.hero ? '32px 20px' : '32px 20px 0'}">
          <h1 style="${HOME_H1.replace('margin:0 0 20px', 'margin:0 0 16px')}">${esc(hero.headline)}</h1>
          <p style="font-family:${HOME_FONT};font-size:18px;line-height:1.5;max-width:560px;margin:0 0 24px;${photos.hero ? '' : 'color:#4A3F3A'}">${esc(hero.sub)}</p>
          ${searchForm(allHoods)}
          <p style="font-family:${HOME_FONT};font-size:14px;line-height:1.5;margin:12px 0 0;${photos.hero ? '' : 'color:#6F625C'}">${esc(LANDING.searchNote)}</p>
        </div>
      </div>
      <div class="cuna-now" style="${COL.replace('padding:72px 20px 0', 'padding:48px 20px 0')}">
        <div class="cuna-box" style="${BOX}">
          <h2 style="${HOME_H2}">${esc(LANDING.featuredTitle)}</h2>
          <p style="${HOME_P};margin:-12px 0 24px">${esc(LANDING.featuredLead)}</p>
          <p style="margin:0;display:flex;flex-wrap:wrap;align-items:center;gap:12px 20px"><a href="${searchHref({ type: 'rent' })}" style="${CTA_LINE}">${esc(LANDING.featuredAll)}</a> <a href="${searchHref({ type: 'sale' })}" style="${A};font-weight:600">${esc(LANDING.featuredSales)}</a></p>
        </div>
      </div>
      ${photos.bands.slice(0, 1).map(bandPhoto).join('')}
      <div style="${COL}">
        <div class="cuna-box" style="${BOX}">
          <div style="display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:0 20px;margin:0 0 16px"><h2 style="${HOME_H2.replace('margin:0 0 24px', 'margin:0')}">${esc(LANDING.hoodsTitle)}</h2><a href="/neighborhoods" style="${A};font-weight:600">${esc(LANDING.hoodsAll)}</a></div>
          <ul style="${LIST};display:flex;flex-wrap:nowrap;gap:24px;overflow-x:auto">${hoods.map(n => `<li style="flex:none;padding:8px 0"><a href="/neighborhoods/${esc(n.slug)}" style="font-family:${HOME_FONT};font-size:18px;font-weight:500;color:#2C2420;text-decoration:none;white-space:nowrap">${esc(n.name)}</a></li>`).join('')}</ul>
          <div style="border-top:1px solid #E7E1DA;margin-top:20px;padding-top:16px">
            ${chatOn ? `<p style="${HOME_P};margin:0 0 4px">${esc(LANDING.askLine)} <a href="/ask" style="${A};font-weight:500">${esc(LANDING.askCta)}</a></p>` : ''}
            <p style="${HOME_P};margin:0">${esc(LANDING.brokersLine)} <a href="/for-brokers" style="${A};font-weight:500">${esc(LANDING.brokersCta)}</a></p>
          </div>
        </div>
      </div>
      ${photos.bands.slice(1).map(bandPhoto).join('')}
    </main>${footer()}</div>`
}

export function brokersBody(sections, chatOn = true) {
  const filled = sections.filter(s => s.rows.length > 0)
  return `<div style="${WRAP}">${topBar()}
    <main>
      <div style="${COL}">
        <h1 style="${H1}">${esc(BROKERS.headline)}</h1>
        <p style="${P};font-size:18px;margin:0 0 32px">${esc(brokersSub(chatOn))}</p>
        <p style="margin:0"><a href="/register/pro" style="${CTA}">${esc(BROKERS.cta)}</a></p>
      </div>
      <div style="${COL}">
        <h2 style="${H2}">${esc(BROKERS.pointsTitle)}</h2>
        ${BROKERS.points.map(p => `<h3 style="${H3}">${esc(p.title)}</h3><p style="${P};margin:0">${esc(p.text)}</p>`).join('')}
      </div>
      <div style="${COL}">
        <h2 style="${H2}">${esc(BROKERS.stepsTitle)}</h2>
        <ol style="${P};padding-left:20px;margin:0">${BROKERS.steps.map(s => `<li style="margin:0 0 12px"><strong>${esc(s.title)}.</strong> ${esc(s.text)}</li>`).join('')}</ol>
      </div>
      <div style="${COL}">
        <h2 style="${H2}">${esc(BROKERS.demandTitle)}</h2>
        <p style="${P};color:#6F625C;margin:-12px 0 24px">${esc(BROKERS.demandNote)}</p>
        ${filled.length === 0
          ? `<p style="${P};margin:0">${esc(BROKERS.demandEmpty)}</p>`
          : filled.map(s => `<h3 style="${H3}">${esc(s.title)}</h3><ul style="${P};margin:0">${s.rows.slice(0, 8).map(r => `<li>${esc(r.label)}${r.sub ? ' (' + esc(r.sub) + ')' : ''}: ${r.count} saved searches</li>`).join('')}</ul>`).join('')}
      </div>
    </main>${footer()}</div>`
}

// A signed-in visitor is redirected by the app as soon as it loads; hiding
// the static landing for them avoids a flash of the wrong page.
const HIDE_FOR_SIGNED_IN = `<script>try{for(var i=0;i<localStorage.length;i++){if(/^sb-.*-auth-token/.test(localStorage.key(i)||'')){document.documentElement.className+=' cuna-in';break}}}catch(e){}</script><style>.cuna-in #root>div{display:none}</style>`

// The app shell for this build: every page that starts from it opens with
// the front page's own title in the tab, the words index.html carries. The
// title is the same whether Ask Cuna is on or off; chatOn is passed through
// only because landingMeta() takes it.
export function shellFor(template, chatOn = true) {
  return template.replace(/<title>[^<]*<\/title>/, `<title>${esc(landingMeta(chatOn).title)}</title>`)
}

export function page(template, headHtml, bodyHtml, extraHead = '') {
  if (!/<title>[^<]*<\/title>/.test(template) || !template.includes('<div id="root"></div>')) throw new Error('dist/index.html is not the shape this script expects')
  return template
    .replace(/<title>[^<]*<\/title>/, headHtml + extraHead)
    .replace('<div id="root"></div>', `<div id="root">${bodyHtml}</div>`)
}

async function main() {
  const templatePath = resolve(DIST, 'index.html')
  const shellPath = resolve(DIST, 'app.html')
  if (!existsSync(templatePath)) throw new Error('dist/index.html is missing; run vite build first')
  // Running twice must not copy an already-rewritten index.html over the shell.
  loadEnv()
  // The same rule as CHAT_ENABLED in src/lib/ai.js.
  const chatOn = String(process.env.VITE_AI_ENABLED || '') === 'true' && String(process.env.VITE_CHAT_ENABLED || '') === 'true'
  // The same rule as MESSAGING_ON in src/lib/messaging.js.
  const template = shellFor(existsSync(shellPath) ? readFileSync(shellPath, 'utf8') : readFileSync(templatePath, 'utf8'), chatOn)
  writeFileSync(shellPath, template)
  // The committed /sitemap.xml names this file, so it is there on every
  // build, with or without the pages below.
  try { writePagesSitemap(DIST, SITE) } catch (err) { console.warn('[prerender-static] sitemap-pages.xml not written:', err.message) }
  if (process.env.PRERENDER === '0') { console.log('[prerender-static] shell copied; pages skipped (PRERENDER=0)'); return }

  let hoods = [], allHoods = [], demand = null
  const url = process.env.VITE_SUPABASE_URL, key = process.env.VITE_SUPABASE_ANON_KEY
  if (url && key) {
    try {
      const supabase = createClient(url, key, { auth: { persistSession: false } })
      const n = await supabase.from('neighborhoods').select('slug, name, borough').eq('kind', 'neighborhood')
      if (n.error) console.warn('[prerender-static] neighborhoods unreadable:', n.error.message)
      else { allHoods = n.data || []; hoods = pickGrid(allHoods) }
      const d = await supabase.rpc('demand_buckets_public')
      if (d.error) console.warn('[prerender-static] demand counts unreadable:', d.error.message)
      else demand = d.data
    } catch (err) { console.warn('[prerender-static] data fetch failed:', err.message) }
  } else console.warn('[prerender-static] no Supabase env: pages written without the neighborhoods or demand counts')

  try {
    writeFileSync(templatePath, page(template, head(landingMeta(chatOn), '/'), landingBody(hoods, chatOn, landingPhotos(), allHoods), HIDE_FOR_SIGNED_IN))
    mkdirSync(resolve(DIST, 'for-brokers'), { recursive: true })
    writeFileSync(resolve(DIST, 'for-brokers', 'index.html'), page(template, head(brokersMeta(chatOn), '/for-brokers'), brokersBody(demandSections(demand), chatOn)))
    console.log(`[prerender-static] landing and /for-brokers written (grid ${hoods.length}, demand ${demand ? 'read' : 'not read'})`)
  } catch (err) {
    // Leave a working site behind: the untouched shell at /.
    writeFileSync(templatePath, template)
    console.warn('[prerender-static] pages not written, shell restored:', err.message)
  }
  // Every page in PAGE_META (Browse, Market, Help, What can Cuna do, Terms,
  // Privacy) gets a file of its own with its own title, description and
  // canonical link, and an empty root: the app starts as it
  // does from the shell. A failure here leaves them on the shell, as before.
  try {
    for (const [path, meta] of Object.entries(PAGE_META)) {
      mkdirSync(resolve(DIST, path.slice(1)), { recursive: true })
      writeFileSync(resolve(DIST, path.slice(1), 'index.html'), page(template, head(meta, path), ''))
    }
  } catch (err) { console.warn('[prerender-static] the PAGE_META pages (/feed, /market, /help and the rest) not written:', err.message) }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch(err => { console.error('[prerender-static] failed:', err.message); process.exit(1) })
