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
import { LANDING, BROKERS, landingMeta, brokersMeta, heroCopy, howSteps, whyPoints, honestLine, brokersSub, pickGrid, FOOTER_LINKS, FOOTER_COPYRIGHT, FOOTER_CONTACT, CONTACT_EMAIL, demandSections } from '../src/lib/landingContent.js'
import { DEMO } from '../src/lib/landingDemo.js'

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

const WRAP = "font-family:'DM Sans',system-ui,sans-serif;color:#2C2420;background:#F5F0E8;min-height:100vh"
const H1 = "font-family:'Cormorant Garamond',Georgia,serif;font-weight:500;font-size:clamp(38px,6.4vw,68px);line-height:1.05;margin:0 0 16px"
const H2 = "font-family:'Cormorant Garamond',Georgia,serif;font-weight:500;font-size:32px;margin:40px 0 12px"
const P = 'font-size:16px;line-height:1.6;color:#4A3F3A'
const A = 'color:#8F4726'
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
  return `<footer style="max-width:1040px;margin:0 auto;padding:22px 20px 28px;font-size:13px;color:#6F625C;border-top:1px solid #EDE6D6">
      ${esc(FOOTER_COPYRIGHT)} · ${FOOTER_LINKS.map(([to, label]) => `<a href="${to}" style="color:#6F625C">${esc(label)}</a>`).join(' · ')} · <a href="mailto:${CONTACT_EMAIL}" style="color:#6F625C">${esc(FOOTER_CONTACT)}</a>
    </footer>`
}

// chatOn: is Ask Cuna switched on for this build? With it off the page has
// no chat link, no starters and no example chat, and the words that are
// only true with the chat are swapped (landingContent.js).
export function landingBody(hoods, messagingOn, chatOn = true) {
  const hero = heroCopy(chatOn)
  return `<div style="${WRAP}">${topBar()}
    <main style="max-width:760px;margin:0 auto;padding:48px 20px 20px">
      <div style="text-align:center">
        <p style="font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#8F4726;margin:0 0 14px">${esc(hero.eyebrow)}</p>
        <h1 style="${H1}">${esc(hero.headline)}</h1>
        <p style="${P};max-width:560px;margin:0 auto 20px">${esc(hero.sub)}</p>
        ${chatOn
          ? `<p><a href="/ask" style="${CTA}">Ask Cuna</a></p>
        <ul style="list-style:none;padding:0;${P}">${LANDING.starters.map(s => `<li>“${esc(s)}”</li>`).join('')}</ul>
        <p style="${P};color:#6F625C;font-size:14px">${esc(DEMO.summary)}</p>`
          : `<p><a href="/new-to-ny" style="${CTA}">${esc(hero.primaryCta)}</a></p>`}
      </div>
      <h2 style="${H2}">${esc(LANDING.howTitle)}</h2>
      <ol style="${P}">${howSteps(messagingOn, chatOn).map(s => `<li><strong>${esc(s.title)}.</strong> ${esc(s.text)}</li>`).join('')}</ol>
      <h2 style="${H2}">${esc(LANDING.whyTitle)}</h2>
      ${whyPoints(chatOn).map(w => `<h3 style="font-size:18px;margin:16px 0 4px">${esc(w.title)}</h3><p style="${P};margin:0">${esc(w.text)}</p>`).join('')}
      <p style="${P};color:#6F625C">${esc(honestLine(chatOn))}</p>
      <h2 style="${H2}">${esc(LANDING.brokersHeadline)}</h2>
      <p style="${P}">${esc(LANDING.brokersEyebrow)}. ${esc(LANDING.brokersText)} <a href="/for-brokers" style="${A}">${esc(LANDING.brokersCta)}</a></p>
      <h2 style="${H2}">${esc(LANDING.hoodsTitle)}</h2>
      <p style="${P}">${esc(LANDING.hoodsText)}</p>
      <ul style="${P}">${hoods.map(n => `<li><a href="/neighborhoods/${esc(n.slug)}" style="${A}">${esc(n.name)}</a>, ${esc(n.borough)}</li>`).join('')}<li><a href="/neighborhoods" style="${A}">${esc(LANDING.hoodsAll)}</a></li></ul>
    </main>${footer()}</div>`
}

export function brokersBody(sections, chatOn = true) {
  const filled = sections.filter(s => s.rows.length > 0)
  return `<div style="${WRAP}">${topBar()}
    <main style="max-width:760px;margin:0 auto;padding:48px 20px 20px">
      <p style="font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#8F4726;margin:0 0 14px">${esc(BROKERS.eyebrow)}</p>
      <h1 style="${H1}">${esc(BROKERS.headline)}</h1>
      <p style="${P}">${esc(brokersSub(chatOn))}</p>
      <p><a href="/register/pro" style="${CTA}">${esc(BROKERS.cta)}</a></p>
      <h2 style="${H2}">${esc(BROKERS.pointsTitle)}</h2>
      ${BROKERS.points.map(p => `<h3 style="font-size:18px;margin:16px 0 4px">${esc(p.title)}</h3><p style="${P};margin:0">${esc(p.text)}</p>`).join('')}
      <h2 style="${H2}">${esc(BROKERS.stepsTitle)}</h2>
      <ol style="${P}">${BROKERS.steps.map(s => `<li><strong>${esc(s.title)}.</strong> ${esc(s.text)}</li>`).join('')}</ol>
      <h2 style="${H2}">${esc(BROKERS.demandTitle)}</h2>
      <p style="${P};color:#6F625C">${esc(BROKERS.demandNote)}</p>
      ${filled.length === 0
        ? `<p style="${P}">${esc(BROKERS.demandEmpty)}</p>`
        : filled.map(s => `<h3 style="font-size:18px;margin:16px 0 4px">${esc(s.title)}</h3><ul style="${P};margin:0">${s.rows.slice(0, 8).map(r => `<li>${esc(r.label)}${r.sub ? ' (' + esc(r.sub) + ')' : ''}: ${r.count} saved searches</li>`).join('')}</ul>`).join('')}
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

  const messagingOn = String(process.env.VITE_MESSAGING_ENABLED || '') === 'true'
  try {
    writeFileSync(templatePath, page(template, head(landingMeta(chatOn), '/'), landingBody(hoods, messagingOn, chatOn), HIDE_FOR_SIGNED_IN))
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
