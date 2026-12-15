#!/usr/bin/env node
// Draws Cuna's app icons and iPhone/iPad splash screens and writes them
// into public/. Run by hand when the brand mark changes:
//
//   npm run pwa:assets
//
// The files it writes are committed, so the normal build never runs this.
//
// How it works: each image is a small SVG (the "cuna" wordmark, sand on
// terracotta for icons, terracotta on sand for splash screens), turned
// into a PNG by a rasterizer already on the machine:
//   1. `sharp`, if it happens to be installed in node_modules (it is not a
//      dependency of this project and this script does not add it);
//   2. otherwise macOS `sips`, which ships with the system.
// The PNG is then re-encoded here in plain Node, which drops the alpha
// channel where the image must be opaque (Apple's icons and splash
// screens) and keeps the output byte-for-byte repeatable.
//
// Font: the wordmark is set in Cormorant Garamond when that font is
// installed on the machine, and falls back to Georgia when it is not.
// The committed PNGs say which one was used in the script's output.

import { writeFileSync, readFileSync, mkdirSync, rmSync, mkdtempSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import zlib from 'node:zlib'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PUBLIC = resolve(ROOT, 'public')

export const TERRACOTTA = '#C4714A'
export const SAND = '#F5F0E8'
// The shipped .svg files name the whole list. For the PNGs one family is
// named outright (see fontUsed), because `sips` does not walk a list.
let FONT = "'Cormorant Garamond', Georgia, 'Times New Roman', serif"

// Icons. `opaque` images have no alpha channel and no rounded corners
// (the phone rounds them itself). `safe` keeps the word inside the middle
// of the square so a round or squircle mask never clips it.
export const ICONS = [
  { file: 'favicon-32.png', size: 32, mark: 'c', rounded: true },
  { file: 'apple-touch-icon.png', size: 180, mark: 'cuna', opaque: true },
  { file: 'icons/icon-192.png', size: 192, mark: 'cuna', rounded: true },
  { file: 'icons/icon-512.png', size: 512, mark: 'cuna', rounded: true },
  { file: 'icons/maskable-192.png', size: 192, mark: 'cuna', opaque: true, safe: true },
  { file: 'icons/maskable-512.png', size: 512, mark: 'cuna', opaque: true, safe: true },
  { file: 'icons/icon-1024.png', size: 1024, mark: 'cuna', opaque: true },
]

// iPhone and iPad launch screens, portrait. w and h are CSS points, dpr is
// the device pixel ratio; the image is w*dpr by h*dpr pixels. A device
// with no exact match simply shows the background color.
export const SPLASH = [
  { w: 375, h: 667, dpr: 2 },   // iPhone SE, 8
  { w: 414, h: 896, dpr: 2 },   // iPhone XR, 11
  { w: 375, h: 812, dpr: 3 },   // iPhone X, XS, 11 Pro, 13 mini
  { w: 414, h: 896, dpr: 3 },   // iPhone XS Max, 11 Pro Max
  { w: 390, h: 844, dpr: 3 },   // iPhone 12, 13, 14
  { w: 428, h: 926, dpr: 3 },   // iPhone 12/13 Pro Max, 14 Plus
  { w: 393, h: 852, dpr: 3 },   // iPhone 14 Pro, 15, 16
  { w: 430, h: 932, dpr: 3 },   // iPhone 14 Pro Max, 15 Plus, 16 Plus
  { w: 402, h: 874, dpr: 3 },   // iPhone 16 Pro, 17
  { w: 420, h: 912, dpr: 3 },   // iPhone Air
  { w: 440, h: 956, dpr: 3 },   // iPhone 16 Pro Max, 17 Pro Max
  { w: 744, h: 1133, dpr: 2 },  // iPad mini
  { w: 768, h: 1024, dpr: 2 },  // iPad 9.7
  { w: 810, h: 1080, dpr: 2 },  // iPad 10.2
  { w: 820, h: 1180, dpr: 2 },  // iPad 10.9, Air
  { w: 834, h: 1194, dpr: 2 },  // iPad Pro 11
  { w: 1024, h: 1366, dpr: 2 }, // iPad Pro 12.9
  { w: 1032, h: 1376, dpr: 2 }, // iPad Pro 13
]

export const splashFile = s => `splash/apple-splash-${s.w * s.dpr}x${s.h * s.dpr}.png`
export const splashMedia = s => `(device-width: ${s.w}px) and (device-height: ${s.h}px) and (-webkit-device-pixel-ratio: ${s.dpr}) and (orientation: portrait)`
// The <link> tags index.html carries, one per splash screen. `--tags`
// prints them; tests/pwa-manifest.test.mjs checks index.html has them all.
export const splashTags = () => SPLASH.map(s => `<link rel="apple-touch-startup-image" media="${splashMedia(s)}" href="/${splashFile(s)}" />`)

// One word, centered. font-size is chosen from the width the word should
// take: "cuna" is 2.05 times the font size wide and "c" half of it, measured
// in Georgia. Cormorant Garamond is narrower, so with it the word comes
// out a little smaller and still centered.
function word(mark, cx, cy, width, fill) {
  const size = mark === 'c' ? width / 0.5 : width / (2.05)
  return `<text x="${cx}" y="${cy + size * 0.24}" text-anchor="middle" font-family="${FONT}" font-weight="400" font-size="${size.toFixed(1)}" fill="${fill}">${mark}</text>`
}

export function iconSvg({ size, mark, rounded, safe }) {
  const r = rounded ? size * 0.22 : 0
  const width = mark === 'c' ? size * 0.34 : size * (safe ? 0.5 : 0.64)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><rect width="${size}" height="${size}" rx="${r}" fill="${TERRACOTTA}"/>${word(mark, size / 2, size / 2, width, SAND)}</svg>\n`
}

export function splashSvg({ w, h, dpr }) {
  const W = w * dpr, H = h * dpr
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="${SAND}"/>${word('cuna', W / 2, H / 2, Math.min(W * 0.42, 620), TERRACOTTA)}</svg>\n`
}

// ---- PNG: read what the rasterizer wrote, write it back our way ----------

function crc32(buf) {
  let c, crc = ~0
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    crc = (crc >>> 8) ^ c
  }
  return ~crc >>> 0
}

function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length)
  out.writeUInt32BE(data.length, 0)
  out.write(type, 4, 'latin1')
  data.copy(out, 8)
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length)
  return out
}

// Decodes an 8-bit RGB or RGBA PNG (what sips and sharp write) to raw RGBA.
export function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG')
  let pos = 8, width = 0, height = 0, depth = 0, color = 0, interlace = 0
  const idat = []
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos), type = buf.toString('latin1', pos + 4, pos + 8), data = buf.subarray(pos + 8, pos + 8 + len)
    if (type === 'IHDR') { width = data.readUInt32BE(0); height = data.readUInt32BE(4); depth = data[8]; color = data[9]; interlace = data[12] }
    else if (type === 'IDAT') idat.push(data)
    pos += 12 + len
  }
  if (depth !== 8 || (color !== 2 && color !== 6) || interlace) throw new Error(`unsupported PNG (depth ${depth}, color type ${color}, interlace ${interlace})`)
  const bpp = color === 6 ? 4 : 3, stride = width * bpp
  const raw = zlib.inflateSync(Buffer.concat(idat))
  const px = Buffer.alloc(height * stride)
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)], inRow = y * (stride + 1) + 1, outRow = y * stride
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? px[outRow + x - bpp] : 0
      const b = y > 0 ? px[outRow - stride + x] : 0
      const c = x >= bpp && y > 0 ? px[outRow - stride + x - bpp] : 0
      let v = raw[inRow + x]
      if (filter === 1) v += a
      else if (filter === 2) v += b
      else if (filter === 3) v += (a + b) >> 1
      else if (filter === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c }
      px[outRow + x] = v & 0xff
    }
  }
  const rgba = Buffer.alloc(width * height * 4)
  for (let i = 0, j = 0; i < px.length; i += bpp, j += 4) { rgba[j] = px[i]; rgba[j + 1] = px[i + 1]; rgba[j + 2] = px[i + 2]; rgba[j + 3] = bpp === 4 ? px[i + 3] : 255 }
  return { width, height, rgba }
}

// Writes RGBA (alpha kept) or RGB (opaque: any see-through pixel is laid
// over `background` first).
export function encodePng({ width, height, rgba }, { opaque = false, background = TERRACOTTA } = {}) {
  const bg = [1, 3, 5].map(i => parseInt(background.slice(i, i + 2), 16))
  const bpp = opaque ? 3 : 4, stride = width * bpp
  const raw = Buffer.alloc(height * (stride + 1))
  for (let y = 0; y < height; y++) {
    const row = y * (stride + 1) + 1 // filter byte stays 0 (None): flat color deflates well as it is
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4, o = row + x * bpp, a = rgba[i + 3] / 255
      if (opaque) for (let k = 0; k < 3; k++) raw[o + k] = Math.round(rgba[i + k] * a + bg[k] * (1 - a))
      else rgba.copy(raw, o, i, i + 4)
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = opaque ? 2 : 6
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))])
}

// Width, height and color type straight from a PNG's header.
export function pngInfo(buf) {
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), hasAlpha: buf[25] === 4 || buf[25] === 6 }
}

// ---- rasterizer ----------------------------------------------------------

async function pickRasterizer() {
  try {
    const sharp = (await import('sharp')).default
    return { name: 'sharp', run: async (svg) => sharp(Buffer.from(svg)).png().toBuffer() }
  } catch { /* not installed: use the system tool */ }
  if (process.platform !== 'darwin') throw new Error('No rasterizer: install nothing new, run this on a Mac (it uses the built-in `sips`).')
  const tmp = mkdtempSync(join(tmpdir(), 'cuna-pwa-'))
  return {
    name: 'sips',
    run: async (svg) => {
      const src = join(tmp, 'in.svg'), out = join(tmp, 'out.png')
      writeFileSync(src, svg)
      execFileSync('/usr/bin/sips', ['-s', 'format', 'png', src, '--out', out], { stdio: 'pipe' })
      return readFileSync(out)
    },
    done: () => rmSync(tmp, { recursive: true, force: true }),
  }
}

function fontUsed() {
  try { return /Cormorant Garamond/i.test(execFileSync('/usr/sbin/system_profiler', ['SPFontsDataType'], { stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 28 }).toString()) ? 'Cormorant Garamond' : 'Georgia' } catch { return 'Georgia' }
}

async function main() {
  if (process.argv.includes('--tags')) { console.log(splashTags().map(t => '    ' + t).join('\n')); return }
  const raster = await pickRasterizer()
  const font = raster.name === 'sips' ? fontUsed() : null
  mkdirSync(resolve(PUBLIC, 'icons'), { recursive: true })
  mkdirSync(resolve(PUBLIC, 'splash'), { recursive: true })

  // The scalable versions, shipped as they are.
  writeFileSync(resolve(PUBLIC, 'favicon.svg'), iconSvg({ size: 64, mark: 'c', rounded: true }))
  writeFileSync(resolve(PUBLIC, 'icons/icon.svg'), iconSvg({ size: 512, mark: 'cuna', rounded: true }))

  if (font) FONT = font
  let bytes = 0
  const write = async (file, svg, size, opts) => {
    const img = decodePng(await raster.run(svg))
    if (img.width !== size.w || img.height !== size.h) throw new Error(`${file}: rasterizer wrote ${img.width}x${img.height}, wanted ${size.w}x${size.h}`)
    const png = encodePng(img, opts)
    writeFileSync(resolve(PUBLIC, file), png)
    bytes += png.length
  }
  for (const icon of ICONS) await write(icon.file, iconSvg(icon), { w: icon.size, h: icon.size }, { opaque: !!icon.opaque, background: TERRACOTTA })
  for (const s of SPLASH) await write(splashFile(s), splashSvg(s), { w: s.w * s.dpr, h: s.h * s.dpr }, { opaque: true, background: SAND })
  raster.done?.()
  console.log(`[pwa-assets] ${ICONS.length} icons and ${SPLASH.length} splash screens written with ${raster.name} (${Math.round(bytes / 1024)} KB). Wordmark font: ${font ? font + (font === 'Georgia' ? ' (Cormorant Garamond is not installed on this machine)' : '') : 'the first family sharp could find'}.`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch(err => { console.error('[pwa-assets] failed:', err.message); process.exit(1) })
