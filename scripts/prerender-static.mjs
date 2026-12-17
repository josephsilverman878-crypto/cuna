#!/usr/bin/env node
// Pre-renders the landing page (/) and /for-brokers into dist/ after
// `vite build` and after prerender-neighborhoods.mjs (which uses the
// untouched dist/index.html as its template, so it must run first).
//
// 1. Copies the untouched app shell to dist/app.html. vercel.json sends
//    every address with no file of its own there, so /feed, /listing/:id
//    and the rest start from an empty shell, never from landing-page HTML.
//    (One change to the copy: with Ask Cuna off in this build, the shell's
//    title loses its "AI home-finder" words. See shellFor().)
// 2. Rewrites dist/index.html as the landing page: real text, title,
//    description and canonical link for search engines, with the app's own
//    script tags, so React takes over on load.
// 3. Writes dist/for-brokers/index.html the same way, with the demand
//    counts as they stood at build time (the live page refreshes them).
// 4. Adds /for-brokers to dist/sitemap.xml.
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
import { LANDING, BROKERS, landingMeta, landingPhotos, brokersMeta, heroCopy, countOn, brokersSub, pickGrid, FOOTER_LINKS, FOOTER_COPYRIGHT, FOOTER_CONTACT, FOOTER_QUESTIONS, CONTACT_EMAIL, demandSections } from '../src/lib/landingContent.js'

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
// dark field, the same type, the same order). The colours are the tokens'.
const WRAP = "font-family:'DM Sans',system-ui,sans-serif;color:#2C2420;background:#F5F0E8;min-height:100vh"
const H1 = "font-family:'Cormorant Garamond',Georgia,serif;font-weight:500;font-size:clamp(36px,6vw,64px);line-height:1.05;max-width:15em;margin:0 0 20px"
const H2 = "font-family:'Cormorant Garamond',Georgia,serif;font-weight:500;font-size:clamp(28px,3.6vw,36px);line-height:1.2;margin:0 0 24px"
const H3 = 'font-size:18px;margin:16px 0 4px'
const P = 'font-size:16px;line-height:1.5;color:#4A3F3A;max-width:560px'
const A = 'color:#8F4726'
const COL = 'max-width:1120px;margin:0 auto;padding:72px 20px 0'
const LIST = 'list-style:none;padding:0;margin:0;font-size:18px;line-height:1.5'
// The solid button: white on the darker terracotta (4.6:1), 12px corners, as in the app.
const CTA = 'display:inline-block;background:#B0603A;color:#FFFFFF;padding:13px 26px;border-radius:12px;font-weight:600;text-decoration:none'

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
  return `<p style="margin:0;padding:14px 20px;background:#FDFBF8;border-bottom:1px solid #EDE6D6"><a href="/" style="font-family:'Cormorant Garamond',Georgia,serif;font-size:28px;font-weight:600;color:#C4714A;text-decoration:none">cuna</a></p>`
}

function footer() {
  return `<footer style="max-width:1120px;margin:0 auto;padding:72px 20px 28px;font-size:13px;color:#6F625C">
      <p style="font-size:16px;color:#4A3F3A;margin:0 0 12px">${esc(FOOTER_QUESTIONS)} <a href="mailto:${CONTACT_EMAIL}" style="${A}">${CONTACT_EMAIL}</a>.</p>
      ${esc(FOOTER_COPYRIGHT)} · ${FOOTER_LINKS.map(([to, label]) => `<a href="${to}" style="color:#6F625C">${esc(label)}</a>`).join(' · ')} · <a href="mailto:${CONTACT_EMAIL}" style="color:#6F625C">${esc(FOOTER_CONTACT)}</a>
    </footer>`
}

// chatOn: is Ask Cuna switched on for this build? With it off the page has
// no chat link and no example searches, and the words that are only true
// with the chat are swapped (landingContent.js). The same words in the same
// order as src/pages/Landing.jsx. "On Cuna now" is live data and is drawn
// by the app only. `photos` is landingPhotos(): nothing is drawn for none.
export function landingBody(hoods, chatOn = true, photos = landingPhotos()) {
  const hero = heroCopy(chatOn)
  const onDark = 'color:#FDFBF8'
  return `<div style="${WRAP}">${topBar()}
    <main>
      <div style="position:relative;background:#2C2420;${onDark}">
        ${photos.hero ? `<img src="${esc(photos.hero.src)}" alt="${esc(photos.hero.alt)}" style="position:absolute;top:0;left:0;width:100%;height:100%;object-fit:cover" /><div style="position:absolute;top:0;left:0;width:100%;height:100%;background:rgba(44,36,32,0.55)"></div>` : ''}
        <div style="position:relative;max-width:${photos.hero ? 1120 : 760}px;margin:0 auto;padding:72px 20px">
          <h1 style="${H1}">${esc(hero.headline)}</h1>
          <p style="font-size:18px;line-height:1.5;max-width:560px;margin:0 0 32px;color:#C5BBB7">${esc(hero.sub)}</p>
          ${chatOn
            ? `<p style="margin:0"><a href="/ask" style="${CTA}">Ask Cuna</a></p>
          <ul aria-label="${esc(LANDING.examplesLabel)}" style="list-style:none;padding:0;margin:24px 0 0;font-size:15px;line-height:2;${onDark}">${LANDING.examples.map(s => `<li>${esc(s)}</li>`).join('')}</ul>`
            : `<p style="margin:0"><a href="/new-to-ny" style="${CTA}">${esc(hero.primaryCta)}</a> <a href="/register" style="display:inline-block;padding:13px 26px;font-weight:600;${onDark}">${esc(hero.secondaryCta)}</a></p>`}
        </div>
      </div>
      ${photos.bands.map(p => `<figure style="margin:72px 0 0"><img src="${esc(p.src)}" alt="${esc(p.alt)}" loading="lazy" style="display:block;width:100%;aspect-ratio:21/9;object-fit:cover" />${p.caption ? `<figcaption style="max-width:1120px;margin:0 auto;padding:12px 20px 0;font-size:13px;color:#6F625C">${esc(p.caption)}</figcaption>` : ''}</figure>`).join('')}
      <div style="${COL}">
        <h2 style="${H2}">${esc(LANDING.countTitle)}</h2>
        <ul style="${LIST};max-width:560px">${countOn(chatOn).map(line => `<li style="margin:0 0 16px">${esc(line)}</li>`).join('')}</ul>
      </div>
      <div style="${COL}">
        <h2 style="${H2}">${esc(LANDING.hoodsTitle)}</h2>
        <p style="${P};margin:-12px 0 24px">${esc(LANDING.hoodsText)}</p>
        <ul style="${LIST};columns:2 220px">${hoods.map(n => `<li style="padding:8px 0"><a href="/neighborhoods/${esc(n.slug)}" style="font-family:'Cormorant Garamond',Georgia,serif;font-size:22px;color:#2C2420;text-decoration:none">${esc(n.name)}</a> <small style="font-size:13px;color:#6F625C">${esc(n.borough)}</small></li>`).join('')}<li style="padding:8px 0"><a href="/neighborhoods" style="font-family:'Cormorant Garamond',Georgia,serif;font-size:22px;${A};text-decoration:none">${esc(LANDING.hoodsAll)}</a></li></ul>
      </div>
      <div style="${COL}">
        <h2 style="${H3};margin:0 0 8px">${esc(LANDING.brokersHeadline)}</h2>
        <p style="${P};margin:0 0 24px">${esc(LANDING.brokersText)}</p>
        <p style="margin:0"><a href="/for-brokers" style="${A};font-weight:600">${esc(LANDING.brokersCta)}</a></p>
      </div>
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

// The app shell for this build. index.html carries the Ask Cuna title; a
// build with Ask Cuna off must not claim an AI in the tab of every page
// that starts from the shell.
export function shellFor(template, chatOn = true) {
  return chatOn ? template : template.replace(/<title>[^<]*<\/title>/, `<title>${esc(landingMeta(false).title)}</title>`)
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
  const template = shellFor(existsSync(shellPath) ? readFileSync(shellPath, 'utf8') : readFileSync(templatePath, 'utf8'), chatOn)
  writeFileSync(shellPath, template)
  if (process.env.PRERENDER === '0') { console.log('[prerender-static] shell copied; pages skipped (PRERENDER=0)'); return }

  let hoods = [], demand = null
  const url = process.env.VITE_SUPABASE_URL, key = process.env.VITE_SUPABASE_ANON_KEY
  if (url && key) {
    try {
      const supabase = createClient(url, key, { auth: { persistSession: false } })
      const n = await supabase.from('neighborhoods').select('slug, name, borough').eq('kind', 'neighborhood')
      if (n.error) console.warn('[prerender-static] neighborhoods unreadable:', n.error.message)
      else hoods = pickGrid(n.data)
      const d = await supabase.rpc('demand_buckets_public')
      if (d.error) console.warn('[prerender-static] demand counts unreadable:', d.error.message)
      else demand = d.data
    } catch (err) { console.warn('[prerender-static] data fetch failed:', err.message) }
  } else console.warn('[prerender-static] no Supabase env: pages written without the neighborhood grid or demand counts')

  try {
    writeFileSync(templatePath, page(template, head(landingMeta(chatOn), '/'), landingBody(hoods, chatOn), HIDE_FOR_SIGNED_IN))
    mkdirSync(resolve(DIST, 'for-brokers'), { recursive: true })
    writeFileSync(resolve(DIST, 'for-brokers', 'index.html'), page(template, head(brokersMeta(chatOn), '/for-brokers'), brokersBody(demandSections(demand), chatOn)))
    const sitemap = resolve(DIST, 'sitemap.xml')
    if (existsSync(sitemap)) {
      const xml = readFileSync(sitemap, 'utf8')
      const loc = `${SITE}/for-brokers`
      if (!xml.includes(`<loc>${loc}</loc>`)) writeFileSync(sitemap, xml.replace('</urlset>', `  <url><loc>${loc}</loc></url>\n</urlset>`))
    }
    console.log(`[prerender-static] landing and /for-brokers written (grid ${hoods.length}, demand ${demand ? 'read' : 'not read'})`)
  } catch (err) {
    // Leave a working site behind: the untouched shell at /.
    writeFileSync(templatePath, template)
    console.warn('[prerender-static] pages not written, shell restored:', err.message)
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch(err => { console.error('[prerender-static] failed:', err.message); process.exit(1) })
