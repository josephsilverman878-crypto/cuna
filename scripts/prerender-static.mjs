#!/usr/bin/env node
// Pre-renders the landing page (/) and /for-brokers into dist/ after
// `vite build` and after prerender-neighborhoods.mjs (which uses the
// untouched dist/index.html as its template, so it must run first).
//
// 1. Copies the untouched app shell to dist/app.html. vercel.json sends
//    every address with no file of its own there, so /feed, /listing/:id
//    and the rest start from an empty shell, never from landing-page HTML.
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

import { readFileSync, writeFileSync, mkdirSync, existsSync, copyFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createClient } from '@supabase/supabase-js'
import { LANDING, BROKERS, howSteps, pickGrid, FOOTER_LINKS, CONTACT_EMAIL, demandSections } from '../src/lib/landingContent.js'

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
const A = 'color:#A85A35'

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
  return `<footer style="max-width:1040px;margin:0 auto;padding:22px 20px 28px;font-size:13px;color:#9B8E88;border-top:1px solid #EDE6D6">
      © 2026 Cuna LLC · ${FOOTER_LINKS.map(([to, label]) => `<a href="${to}" style="color:#9B8E88">${esc(label)}</a>`).join(' · ')} · <a href="mailto:${CONTACT_EMAIL}" style="color:#9B8E88">Contact</a>
    </footer>`
}

export function landingBody(hoods, messagingOn) {
  return `<div style="${WRAP}">${topBar()}
    <main style="max-width:760px;margin:0 auto;padding:48px 20px 20px">
      <div style="text-align:center">
        <p style="font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#C4714A;margin:0 0 14px">${esc(LANDING.eyebrow)}</p>
        <h1 style="${H1}">${esc(LANDING.headline)}</h1>
        <p style="${P};max-width:560px;margin:0 auto 20px">${esc(LANDING.sub)}</p>
        <p><a href="/ask" style="display:inline-block;background:#C4714A;color:#FDFBF8;padding:14px 28px;border-radius:50px;text-decoration:none">Ask Cuna</a></p>
        <ul style="list-style:none;padding:0;${P}">${LANDING.starters.map(s => `<li>“${esc(s)}”</li>`).join('')}</ul>
      </div>
      <h2 style="${H2}">${esc(LANDING.howTitle)}</h2>
      <ol style="${P}">${howSteps(messagingOn).map(s => `<li><strong>${esc(s.title)}.</strong> ${esc(s.text)}</li>`).join('')}</ol>
      <h2 style="${H2}">${esc(LANDING.whyTitle)}</h2>
      ${LANDING.why.map(w => `<h3 style="font-size:18px;margin:16px 0 4px">${esc(w.title)}</h3><p style="${P};margin:0">${esc(w.text)}</p>`).join('')}
      <p style="${P};color:#9B8E88">${esc(LANDING.honest)}</p>
      <h2 style="${H2}">${esc(LANDING.brokersHeadline)}</h2>
      <p style="${P}">${esc(LANDING.brokersText)} <a href="/for-brokers" style="${A}">${esc(LANDING.brokersCta)}</a></p>
      <h2 style="${H2}">${esc(LANDING.hoodsTitle)}</h2>
      <p style="${P}">${esc(LANDING.hoodsText)}</p>
      <ul style="${P}">${hoods.map(n => `<li><a href="/neighborhoods/${esc(n.slug)}" style="${A}">${esc(n.name)}</a>, ${esc(n.borough)}</li>`).join('')}<li><a href="/neighborhoods" style="${A}">All neighborhoods</a></li></ul>
    </main>${footer()}</div>`
}

export function brokersBody(sections) {
  const filled = sections.filter(s => s.rows.length > 0)
  return `<div style="${WRAP}">${topBar()}
    <main style="max-width:760px;margin:0 auto;padding:48px 20px 20px">
      <p style="font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#C4714A;margin:0 0 14px">${esc(BROKERS.eyebrow)}</p>
      <h1 style="${H1}">${esc(BROKERS.headline)}</h1>
      <p style="${P}">${esc(BROKERS.sub)}</p>
      <p><a href="/register/pro" style="display:inline-block;background:#C4714A;color:#FDFBF8;padding:14px 28px;border-radius:50px;text-decoration:none">${esc(BROKERS.cta)}</a></p>
      ${BROKERS.points.map(p => `<h3 style="font-size:18px;margin:16px 0 4px">${esc(p.title)}</h3><p style="${P};margin:0">${esc(p.text)}</p>`).join('')}
      <h2 style="${H2}">${esc(BROKERS.demandTitle)}</h2>
      <p style="${P};color:#9B8E88">${esc(BROKERS.demandNote)}</p>
      ${filled.length === 0
        ? `<p style="${P}">${esc(BROKERS.demandEmpty)}</p>`
        : filled.map(s => `<h3 style="font-size:18px;margin:16px 0 4px">${esc(s.title)}</h3><ul style="${P};margin:0">${s.rows.slice(0, 8).map(r => `<li>${esc(r.label)}${r.sub ? ' (' + esc(r.sub) + ')' : ''}: ${r.count} saved searches</li>`).join('')}</ul>`).join('')}
    </main>${footer()}</div>`
}

// A signed-in visitor is redirected by the app as soon as it loads; hiding
// the static landing for them avoids a flash of the wrong page.
const HIDE_FOR_SIGNED_IN = `<script>try{for(var i=0;i<localStorage.length;i++){if(/^sb-.*-auth-token/.test(localStorage.key(i)||'')){document.documentElement.className+=' cuna-in';break}}}catch(e){}</script><style>.cuna-in #root>div{display:none}</style>`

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
  const template = existsSync(shellPath) ? readFileSync(shellPath, 'utf8') : readFileSync(templatePath, 'utf8')
  if (!existsSync(shellPath)) copyFileSync(templatePath, shellPath)
  if (process.env.PRERENDER === '0') { console.log('[prerender-static] shell copied; pages skipped (PRERENDER=0)'); return }

  loadEnv()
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
    writeFileSync(templatePath, page(template, head(LANDING, '/'), landingBody(hoods, messagingOn), HIDE_FOR_SIGNED_IN))
    mkdirSync(resolve(DIST, 'for-brokers'), { recursive: true })
    writeFileSync(resolve(DIST, 'for-brokers', 'index.html'), page(template, head(BROKERS, '/for-brokers'), brokersBody(demandSections(demand))))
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
