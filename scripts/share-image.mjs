#!/usr/bin/env node
// Draws the default share picture, public/share-card.png: the picture a
// link to Cuna shows in iMessage, WhatsApp, Slack or X when the page has no
// photo of its own (the front page, a neighborhood, a listing without
// photos). 1200 x 630, the size those apps ask for.
//
// A plain brand card: the wordmark and the front page's own headline on
// sand. No photo, no home, nothing that is not Cuna's. Made the same way
// as the app icons (scripts/pwa-assets.mjs): an SVG turned into a PNG by
// macOS `sips`, which ships with the system, so there is no new dependency.
// The PNG is committed; run this again only when the look changes:
//
//   node scripts/share-image.mjs
//
// index.html and api/_share.js name the file and its size; a test keeps
// them in step.

import { writeFileSync, readFileSync, rmSync, mkdtempSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { TERRACOTTA, SAND, decodePng, encodePng } from './pwa-assets.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export const SHARE_FILE = 'share-card.png'
export const SHARE_W = 1200
export const SHARE_H = 630
export const SHARE_LINE = 'Find your home in New York City'
const CHARCOAL = '#2C2420'

export function shareSvg(font = 'Georgia') {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SHARE_W}" height="${SHARE_H}" viewBox="0 0 ${SHARE_W} ${SHARE_H}"><rect width="${SHARE_W}" height="${SHARE_H}" fill="${SAND}"/><rect x="0" y="${SHARE_H - 16}" width="${SHARE_W}" height="16" fill="${TERRACOTTA}"/><text x="${SHARE_W / 2}" y="330" text-anchor="middle" font-family="${font}" font-weight="400" font-size="220" fill="${TERRACOTTA}">cuna</text><text x="${SHARE_W / 2}" y="440" text-anchor="middle" font-family="${font}" font-weight="400" font-size="52" fill="${CHARCOAL}">${SHARE_LINE}</text></svg>\n`
}

function main() {
  if (process.platform !== 'darwin') throw new Error('Run this on a Mac: it uses the built-in `sips`.')
  let font = 'Georgia'
  try { if (/Cormorant Garamond/i.test(execFileSync('/usr/sbin/system_profiler', ['SPFontsDataType'], { stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 28 }).toString())) font = 'Cormorant Garamond' } catch { /* Georgia */ }
  const tmp = mkdtempSync(join(tmpdir(), 'cuna-share-'))
  try {
    const src = join(tmp, 'in.svg'), out = join(tmp, 'out.png')
    writeFileSync(src, shareSvg(font))
    execFileSync('/usr/bin/sips', ['-s', 'format', 'png', src, '--out', out], { stdio: 'pipe' })
    const img = decodePng(readFileSync(out))
    if (img.width !== SHARE_W || img.height !== SHARE_H) throw new Error(`sips wrote ${img.width}x${img.height}, wanted ${SHARE_W}x${SHARE_H}`)
    const png = encodePng(img, { opaque: true, background: SAND })
    writeFileSync(resolve(ROOT, 'public', SHARE_FILE), png)
    console.log(`[share-image] public/${SHARE_FILE} written (${Math.round(png.length / 1024)} KB). Font: ${font}.`)
  } finally { rmSync(tmp, { recursive: true, force: true }) }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) { try { main() } catch (err) { console.error('[share-image] failed:', err.message); process.exit(1) } }
