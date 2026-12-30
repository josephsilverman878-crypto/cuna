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
import { LANDING, BROKERS, PAGE_META, landingMeta, landingPhotos, brokersMeta, heroCopy, brokersSub, askBoxLine, hoodGroups, priceChoiceLabel, FOOTER_LINKS, FOOTER_MORE_LINKS, FOOTER_COPYRIGHT, FOOTER_CONTACT, CONTACT_EMAIL, demandSections } from '../src/lib/landingContent.js'
import { LISTING_TYPES } from '../src/lib/listingTypes.js'
import { BEDS_OPTIONS, pricePresets } from '../src/lib/searchFilters.js'
import { topLinks } from '../src/lib/nav.js'
import { fetchFeatured } from '../src/lib/featured.js'
import { pickMostDesirable } from '../src/lib/mostDesirable.js'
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
const COL = 'max-width:1120px;margin:0 auto;padding:72px 20px 0'
// The solid button: white on the deep brick (6.3:1), 12px corners, as in the app.
const CTA = 'display:inline-block;background:#9F4527;color:#FFFFFF;padding:13px 26px;border-radius:12px;font-weight:600;text-decoration:none'
// The search card's pickers: 44px tall, 16px text, as the app's own bar is.
const SELECT = "width:100%;height:44px;padding:0 12px;font:inherit;font-size:16px;color:#2C2420;background:#FFFFFF;border:1px solid #8A7D77;border-radius:12px"
// What inline styles cannot say, so it is one small style block:
// from 900px the hero is centred (with more room above it when there is no
// picture) and the Ask Cuna box is one measure wide; under 1024px the
// plain form shows Rent / Buy, the neighborhood and the button only (the
// price and bedroom pickers are hidden, as the app's bar folds its filters
// into one button there) and the button takes a row of its own; from
// 1024px "Most desirable" is four across; on a phone the hero and the card
// are a little tighter. Rent / Buy is two radio buttons drawn as one
// two-part switch (the checked one is the white part; 50px tall on a touch
// screen, as the app's own switch is, where the send arrow is 44px too). A
// picker's label is there for a screen reader and is not drawn (.cuna-sr):
// the app's bar has none either, so nothing moves when it takes over. All
// as in landing.css.
const HERO_CSS = `<style>@media(min-width:900px){.cuna-hero{text-align:center}.cuna-hero:not(.cuna-on-photo){padding-top:72px!important}.cuna-hero h1,.cuna-hero>p{margin-left:auto!important;margin-right:auto!important}.cuna-ask{max-width:560px;margin-left:auto!important;margin-right:auto!important;text-align:center!important}}@media(max-width:1023px){.cuna-wide{display:none!important}.cuna-go{flex:1 1 100%!important}}@media(min-width:1024px){.cuna-most-grid{grid-template-columns:repeat(4,minmax(0,1fr))!important}}@media(min-width:860px){.cuna-story{padding-top:96px!important;padding-bottom:96px!important}}@media(max-width:560px){.cuna-hero:not(.cuna-on-photo){padding-top:20px!important}.cuna-on-photo{padding-top:24px!important;padding-bottom:24px!important}.cuna-search{padding:16px!important}.cuna-most{padding-top:32px!important}}.cuna-seg{display:flex;padding:3px;gap:2px;height:44px;box-sizing:border-box;border-radius:12px;background:#F3EFEA}.cuna-seg label{flex:1;display:flex;cursor:pointer}.cuna-seg input{position:absolute;opacity:0;width:1px;height:1px}.cuna-seg span{flex:1;display:flex;align-items:center;justify-content:center;padding:0 16px;border-radius:10px;font-size:14px;font-weight:600;color:#6F625C}.cuna-seg input:checked+span{background:#FFFFFF;color:#2C2420;box-shadow:0 2px 8px rgba(44,36,32,0.08)}.cuna-seg input:focus-visible+span{outline:2px solid #8A3B20;outline-offset:2px}@media(pointer:coarse){.cuna-seg{height:50px}.cuna-send{width:44px!important;height:44px!important}}.cuna-sr{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}</style>`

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

// The header as it stands before the app has loaded: the logo with Rent and
// Buy beside it, the two main links of the app's own header (topLinks() in
// src/lib/nav.js; Neighborhoods is in the footer here, as it is in the phone
// header's menu). Plain links, so the page always has a way into Browse for
// a visitor and for a crawler.
function topBar() {
  const main = topLinks().filter(l => l.kind)
  return `<nav aria-label="Main" style="display:flex;align-items:center;gap:4px;margin:0;padding:14px 20px;background:#FFFFFF;border-bottom:1px solid #E7E1DA"><a href="/" aria-label="Cuna, home" style="font-family:'Cormorant Garamond',Georgia,serif;font-size:28px;font-weight:600;color:#B5532F;text-decoration:none;margin-right:8px">cuna</a>${main.map(l => `<a href="${esc(l.path)}" style="padding:8px 12px;font-size:16px;font-weight:600;color:#2C2420;text-decoration:none">${esc(l.label)}</a>`).join('')}</nav>`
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

// The Ask Cuna box as it stands before the app has loaded
// (src/components/landing/AskBox.jsx): the sentence, one field and the send
// arrow, in the same place and at the same size. It is a plain form that
// opens /ask. The field has no name, so nothing typed is ever put into an
// address; the app takes the box over as soon as it loads and sends the
// words into the chat itself. Words typed before that are not lost: the app
// carries them, and the cursor, into its own box (src/lib/staticPage.js),
// and while there are words in the field the plain form does not leave the
// page (ASK_WAIT), since /ask could not receive them. Written only when the chat is on for this
// build; `webOn` adds "and the wider web" (askBoxLine in landingContent.js).
const ARROW_UP = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 7-7 7 7"/><path d="M12 19V5"/></svg>'
const ASK_WAIT = "return !this.querySelector('input').value.trim()"
function askBox(webOn, onPhoto) {
  return `<div class="cuna-ask" style="margin:20px 0 0;text-align:left">
            <p id="lp-ask-line" style="font-family:${HOME_FONT};font-size:16px;line-height:1.5;margin:0 0 8px;${onPhoto ? '' : 'color:#4A3F3A'}">${esc(askBoxLine(webOn))}</p>
            <form action="/ask" method="get" onsubmit="${ASK_WAIT}" aria-label="${esc(LANDING.askLabel)}" style="position:relative;display:flex;align-items:center;width:100%;min-width:0">
              <input type="text" autocomplete="off" maxlength="500" aria-label="${esc(LANDING.askLabel)}" aria-describedby="lp-ask-line" placeholder="${esc(LANDING.askPlaceholder)}" style="flex:1;width:100%;min-width:0;height:52px;box-sizing:border-box;padding:0 56px 0 20px;font:inherit;font-size:16px;text-align:left;color:#2C2420;background:#FFFFFF;border:1px solid #E7E1DA;border-radius:999px;box-shadow:0 8px 24px rgba(44,36,32,0.12)" />
              <button type="submit" class="cuna-send" aria-label="${esc(LANDING.askSend)}" style="position:absolute;top:50%;right:8px;transform:translateY(-50%);display:flex;align-items:center;justify-content:center;width:36px;height:36px;padding:0;border:0;border-radius:999px;background:#9F4527;color:#FFFFFF;cursor:pointer">${ARROW_UP}</button>
            </form>
          </div>`
}

// The same words in the same order as src/pages/Landing.jsx: the tall band
// with the headline, the search bar and (only when chatOn says the chat is
// switched on for this build) the Ask Cuna box, over the skyline drawing
// while it is switched on; "Most desirable"; one line about how Cuna
// started. The page's own words are Lora, as in the app.
// "Most desirable" (`most`): the build asks once whether there is a Cuna to
// show there (mostToShow below, the app's own read). When there is, the
// heading, its one line and four soft blocks in the cards' grid are written
// here, exactly what the app shows until it has read the Cunas, so nothing
// moves when it takes over. When there is none, or the build could not
// read, the section is left out, and the app leaves it out too while it
// reads (src/lib/staticPage.js), so the page never claims Cunas over empty
// boxes. The Cunas themselves are live data and are drawn by the app only.
// (`most` is true unless a caller says otherwise; the build always says.)
// `allHoods` is every neighborhood ({ slug, name, borough }), for the search
// bar's picker; none is fine. `photos` is landingPhotos(): nothing is drawn
// for none. `webOn` is the chat's web search, for the Ask Cuna sentence.
const WAITING_CARD = '<div><div style="aspect-ratio:3/2;border-radius:12px;background:#F3EFEA"></div><div style="height:74px"></div></div>'
export function landingBody(allHoods = [], chatOn = true, photos = landingPhotos(), webOn = false, most = true) {
  const hero = heroCopy(chatOn)
  const onPhoto = Boolean(photos.hero)
  return `<div style="${WRAP}">${topBar()}
    <main>
      <div style="position:relative;${onPhoto ? 'display:flex;align-items:center;min-height:min(78dvh,720px);color:#FFFFFF' : ''}">
        ${onPhoto ? `<img src="${esc(photos.hero.src)}" alt="${esc(photos.hero.alt)}" style="position:absolute;top:0;left:0;width:100%;height:100%;object-fit:cover;object-position:center bottom" /><div style="position:absolute;top:0;left:0;width:100%;height:100%;background:rgba(44,36,32,0.55)"></div>` : ''}
        <div class="cuna-hero${onPhoto ? ' cuna-on-photo' : ''}" style="position:relative;box-sizing:border-box;width:100%;max-width:1120px;margin:0 auto;padding:${onPhoto ? '48px 20px' : '32px 20px 0'}">
          <h1 style="${HOME_H1.replace('margin:0 0 20px', 'margin:0 0 16px')}">${esc(hero.headline)}</h1>
          <p style="font-family:${HOME_FONT};font-size:18px;line-height:1.5;max-width:560px;margin:0 0 24px;${onPhoto ? '' : 'color:#4A3F3A'}">${esc(hero.sub)}</p>
          ${searchForm(allHoods)}
          ${chatOn ? askBox(webOn, onPhoto) : ''}
          <p style="font-family:${HOME_FONT};font-size:14px;line-height:1.5;margin:12px 0 0;${onPhoto ? '' : 'color:#6F625C'}">${esc(LANDING.searchNote)}</p>
        </div>
      </div>
      ${most ? `<div class="cuna-most" style="${COL.replace('padding:72px 20px 0', 'padding:48px 20px 0')}">
        <h2 style="${HOME_H2.replace('margin:0 0 24px', 'margin:0 0 8px')}">${esc(LANDING.mostTitle)}</h2>
        <p style="${HOME_P};margin:0 0 24px">${esc(LANDING.mostLead)}</p>
        <div class="cuna-most-grid" aria-hidden="true" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,230px),1fr));gap:24px 16px;align-items:start">${WAITING_CARD.repeat(4)}</div>
      </div>` : ''}
      ${photos.bands.slice(0, 1).map(bandPhoto).join('')}
      <div class="cuna-story" style="${COL.replace('padding:72px 20px 0', photos.bands.length > 1 ? 'padding:72px 20px 0' : 'padding:72px 20px')}">
        <p style="font-family:${HOME_FONT};font-size:18px;line-height:1.5;color:#4A3F3A;max-width:560px;margin:0 auto;text-align:center">${esc(LANDING.story)}</p>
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

// Is there a Cuna for "Most desirable" right now? The same anonymous read
// and the same rule as the app (fetchFeatured, pickMostDesirable). Any
// failure, and no client at all, is "no": the section is then left out.
export async function mostToShow(client) {
  if (!client) return false
  try { return pickMostDesirable(await fetchFeatured(client)).length > 0 } catch { return false }
}

// A signed-in visitor is redirected by the app as soon as it loads; hiding
// the static landing for them avoids a flash of the wrong page. drawApp()
// in src/main.jsx takes the class off again before the app draws, or the
// rule would hide the app's own wrapper too.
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
  // The same rule as WEB_SEARCH_ENABLED in src/lib/ai.js.
  const webOn = chatOn && String(process.env.VITE_AI_WEB_SEARCH_ENABLED || '') === 'true'
  const template = shellFor(existsSync(shellPath) ? readFileSync(shellPath, 'utf8') : readFileSync(templatePath, 'utf8'), chatOn)
  writeFileSync(shellPath, template)
  // The committed /sitemap.xml names this file, so it is there on every
  // build, with or without the pages below.
  try { writePagesSitemap(DIST, SITE) } catch (err) { console.warn('[prerender-static] sitemap-pages.xml not written:', err.message) }
  if (process.env.PRERENDER === '0') { console.log('[prerender-static] shell copied; pages skipped (PRERENDER=0)'); return }

  let allHoods = [], demand = null, most = false
  const url = process.env.VITE_SUPABASE_URL, key = process.env.VITE_SUPABASE_ANON_KEY
  if (url && key) {
    try {
      const supabase = createClient(url, key, { auth: { persistSession: false } })
      const n = await supabase.from('neighborhoods').select('slug, name, borough').eq('kind', 'neighborhood')
      if (n.error) console.warn('[prerender-static] neighborhoods unreadable:', n.error.message)
      else allHoods = n.data || []
      const d = await supabase.rpc('demand_buckets_public')
      if (d.error) console.warn('[prerender-static] demand counts unreadable:', d.error.message)
      else demand = d.data
      most = await mostToShow(supabase)
    } catch (err) { console.warn('[prerender-static] data fetch failed:', err.message) }
  } else console.warn('[prerender-static] no Supabase env: pages written without the neighborhoods or demand counts')

  try {
    writeFileSync(templatePath, page(template, head(landingMeta(chatOn), '/'), landingBody(allHoods, chatOn, landingPhotos(), webOn, most), HIDE_FOR_SIGNED_IN))
    mkdirSync(resolve(DIST, 'for-brokers'), { recursive: true })
    writeFileSync(resolve(DIST, 'for-brokers', 'index.html'), page(template, head(brokersMeta(chatOn), '/for-brokers'), brokersBody(demandSections(demand), chatOn)))
    console.log(`[prerender-static] landing and /for-brokers written (neighborhoods ${allHoods.length}, demand ${demand ? 'read' : 'not read'}, most desirable ${most ? 'shown' : 'left out'})`)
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
