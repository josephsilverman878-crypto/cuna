// The home page's look: the skyline drawing behind the headline (and its
// one off switch), the home page's own font and where it may be used, the
// same box for each section, and the person icon beside "Sign in".
// No browser, no network.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import { HERO_SKYLINE, LANDING_PHOTOS, landingPhotos } from '../src/lib/landingContent.js'
import { landingBody, brokersBody } from '../scripts/prerender-static.mjs'

const at = (f) => new URL('../' + f, import.meta.url)
const read = (f) => readFileSync(at(f), 'utf8')
const noComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '')

const tokens = read('src/styles/tokens.css')
const token = (name) => {
  const m = tokens.match(new RegExp(name + ':\\s*([^;]+);'))
  assert.ok(m, `${name} is not in tokens.css`)
  const v = m[1].trim()
  const ref = v.match(/^var\((--[a-z0-9-]+)\)$/)
  return ref ? token(ref[1]) : v
}

function filesUnder(dir, out = []) {
  for (const name of readdirSync(at(dir))) {
    const rel = dir + '/' + name
    if (statSync(at(rel)).isDirectory()) filesUnder(rel, out)
    else out.push(rel)
  }
  return out
}

// The drawing's colours: each is one design token, written out in the file.
const SKYLINE = 'public/photos/skyline.svg'
const DRAWING_TOKENS = ['--warm-gray', '--warm-gray-light', '--color-primary-light', '--color-control', '--text-muted', '--charcoal-soft']
const DRAWING_COLOURS = ['#9B8E88', '#C5BBB7', '#DC9378', '#8A7D77', '#6F625C', '#4A3F3A']

// ---------------------------------------------------------------- the drawing
test('the skyline is a small, plain vector file: shapes only, nothing that runs, nothing from elsewhere', () => {
  assert.ok(existsSync(at(SKYLINE)), 'public/photos/skyline.svg is missing')
  assert.ok(statSync(at(SKYLINE)).size < 14 * 1024, `the drawing is ${statSync(at(SKYLINE)).size} bytes`)
  const svg = read(SKYLINE)
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 2400 900" width="2400" height="900">/)
  for (const banned of ['<script', '<text', '<image', '<style', 'href', '<foreignObject', 'font', '@import', 'data:']) {
    assert.ok(!svg.toLowerCase().includes(banned.toLowerCase()), `${banned} in the drawing`)
  }
  // The only address in it is the svg namespace; the only url() is the sky's own gradient.
  assert.deepEqual(svg.match(/https?:\/\/[^"\s]+/g), ['http://www.w3.org/2000/svg'])
  const urls = svg.match(/url\([^)]*\)/g) || []
  assert.ok(urls.length >= 1)
  for (const u of urls) assert.match(u, /^url\(#[a-z]+\)$/, u)
  // The bridge towers let the sky through their arches.
  assert.ok(svg.includes('fill-rule="evenodd"'))
})

test('every colour in the drawing is a design token, and white type over the scrim can be read on each', () => {
  const svg = read(SKYLINE)
  assert.deepEqual(DRAWING_TOKENS.map(t => token(t).toUpperCase()), DRAWING_COLOURS)
  const used = [...new Set((svg.match(/#[0-9a-fA-F]{6}\b/g) || []).map(c => c.toUpperCase()))]
  assert.ok(used.length > 0)
  for (const c of used) assert.ok(DRAWING_COLOURS.includes(c), `${c} in the drawing is not one of its six tokens`)
  for (const c of DRAWING_COLOURS) assert.ok(used.includes(c), `${c} is no longer in the drawing`)
  // No short hex, no rgb(), no named colour slipping past the check above.
  assert.ok(!/#[0-9a-fA-F]{3}\b(?![0-9a-fA-F])/.test(svg.replace(/#[0-9a-fA-F]{6}\b/g, '')), 'a short hex colour in the drawing')
  assert.ok(!/rgba?\(|hsla?\(/.test(svg))
  for (const m of svg.matchAll(/\b(?:fill|stroke|stop-color)="([^"]+)"/g)) {
    assert.match(m[1], /^(#[0-9A-F]{6}|none|url\(#[a-z]+\))$/, `a colour written another way: ${m[1]}`)
  }
  // White over the page's scrim over each colour: 4.5:1 at least (the same sum as landing.test.mjs).
  const s = token('--color-scrim').match(/rgba\((\d+), (\d+), (\d+), ([\d.]+)\)/)
  assert.ok(s, 'the scrim is not an rgba() value')
  const under = (hex) => '#' + [1, 3, 5].map((at, i) => Math.round(Number(s[i + 1]) * Number(s[4]) + parseInt(hex.slice(at, at + 2), 16) * (1 - Number(s[4]))).toString(16).padStart(2, '0')).join('')
  const white = token('--color-on-inverse')
  for (const c of DRAWING_COLOURS) {
    const ratio = contrast(white, under(c))
    assert.ok(ratio >= 4.5, `white over the scrim on ${c} is ${ratio.toFixed(2)}`)
  }
})

function luminance(hex) {
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

// ---------------------------------------------------------------- the off switch
test('one constant switches the drawing on or off, and the hero works either way', () => {
  const data = read('src/lib/landingContent.js')
  assert.match(data, /^export const HERO_SKYLINE = (true|false)$/m)
  assert.ok(data.includes("export const LANDING_PHOTOS = HERO_SKYLINE ? [{ src: '/photos/skyline.svg', alt: 'A drawing of the New York City skyline at dawn', slot: 'hero' }] : []"))
  assert.equal(typeof HERO_SKYLINE, 'boolean')
  if (HERO_SKYLINE) {
    const hero = landingPhotos().hero
    assert.equal(hero.src, '/photos/skyline.svg')
    assert.ok(hero.alt.trim().split(/\s+/).length >= 4, 'the drawing has words for it')
    assert.deepEqual(landingPhotos().bands, [])
  } else {
    assert.deepEqual(LANDING_PHOTOS, [])
    assert.equal(landingPhotos().hero, null)
  }
  // Off: no hero, and nothing stands in for it.
  assert.deepEqual(landingPhotos([]), { hero: null, bands: [] })
  // The page draws the picture only from that list, with its ground line kept in view.
  const jsx = read('src/pages/Landing.jsx')
  assert.ok(jsx.includes("<section className={'lp-hero' + (PHOTOS.hero ? ' lp-hero-photo' : '')} aria-labelledby=\"lp-title\">"))
  assert.ok(jsx.includes('{PHOTOS.hero && <img className="lp-hero-img" src={PHOTOS.hero.src} alt={PHOTOS.hero.alt} />}'))
  assert.ok(!jsx.includes('skyline.svg'), 'the file name belongs in landingContent.js only')
  const css = noComments(read('src/styles/landing.css'))
  assert.match(css, /\.lp-hero-img \{[^}]*object-fit: cover; object-position: center bottom; \}/)
  // The scrim is still the one flat token.
  assert.ok(css.includes(".lp-hero-photo::before { content: ''; position: absolute; inset: 0; z-index: 1; background: var(--color-scrim); }"))
})

// ---------------------------------------------------------------- the page
test('the home page: its own class, the same Card for both sections, the person icon beside Sign in', () => {
  const jsx = read('src/pages/Landing.jsx')
  assert.ok(jsx.includes('className="lp lp-home"'))
  assert.equal((jsx.match(/<Card className="lp-box"/g) || []).length, 2)
  assert.equal((jsx.match(/<Card\b/g) || []).length, 2, 'a third box on the home page')
  assert.ok(jsx.includes("import { Button, Card } from '../components/ui'"))
  // Each box is the whole of its section: the homes, and the neighborhoods with the two lines at its foot.
  const featured = jsx.slice(jsx.indexOf('function FeaturedHomes('), jsx.indexOf('function FeaturedEmpty('))
  assert.match(featured, /<section className="lp-section" aria-labelledby="lp-featured"[^>]*>\s*<Card className="lp-box">\s*<h2 id="lp-featured"/)
  assert.match(featured, /<\/Card>\s*<\/section>/)
  const hoods = jsx.slice(jsx.indexOf('<section className="lp-section" aria-labelledby="lp-hoods">'), jsx.indexOf('{bands.slice(1)}'))
  assert.match(hoods, /^<section className="lp-section" aria-labelledby="lp-hoods">\s*<Card className="lp-box">/)
  for (const part of ['<ul className="lp-hoods">', '<div className="lp-lines">', 'LANDING.askLine', 'LANDING.brokersLine', '</Card>', '</section>']) {
    assert.ok(hoods.includes(part), `${part} is not inside the neighborhoods box`)
  }
  assert.ok(hoods.indexOf('<div className="lp-lines">') > hoods.indexOf('</ul>'))
  // The picture band and the footer stay open: no box in the hero.
  const hero = jsx.slice(jsx.indexOf("<section className={'lp-hero'"), jsx.indexOf('<FeaturedHomes '))
  assert.ok(!/<Card\b|lp-box/.test(hero))
  // Sign in carries the shared person icon; the page itself imports no icon.
  assert.ok(jsx.includes("import { PublicHeader, SignInLink } from '../components/shell'"))
  assert.ok(jsx.includes('<SignInLink to={ROUTES.login} />'))
  assert.ok(!jsx.includes('lucide-react'))
  assert.ok(jsx.includes('<PublicHeader>'))
  // The box is the shared Card as it is; landing.css only makes its padding smaller on a phone.
  const css = noComments(read('src/styles/landing.css'))
  const boxRules = [...css.matchAll(/([^{}]*\.lp-box[^{}]*)\{([^}]*)\}/g)]
  assert.equal(boxRules.length, 1)
  assert.equal(boxRules[0][2].trim(), 'padding: var(--space-4);')
  const phone = css.match(/@media \(max-width: 560px\) \{([\s\S]*?)\n\}/)[1]
  assert.ok(phone.includes('.lp-box { padding: var(--space-4); }'))
  assert.match(noComments(read('src/styles/components.css')), /\.card \{ background: var\(--color-surface\); border-radius: var\(--radius-lg\); box-shadow: var\(--shadow-sm\); padding: var\(--space-6\); \}/)
})

// ---------------------------------------------------------------- the font
const HOME_FONT_SELECTORS = '.lp-home .lp-h1, .lp-home .lp-h2, .lp-home .lp-sub, .lp-home .lp-lead, .lp-home .lp-line, .lp-home .lp-note, .lp-home .lp-hood'

test('the home page font is used on the home page only, at the weights that are loaded', () => {
  const src = filesUnder('src')
  // Every rule, in every stylesheet but the tokens, that names the font.
  const found = []
  for (const f of src.filter(f => f.endsWith('.css') && f !== 'src/styles/tokens.css')) {
    const css = noComments(read(f))
    assert.ok(!/\bLora\b/.test(css), `${f} names the font instead of the token`)
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (m[2].includes('var(--font-home)')) found.push([f, m[1].replace(/\s+/g, ' ').trim()])
    }
    assert.equal((css.match(/--font-home/g) || []).length, f === 'src/styles/landing.css' ? 1 : 0, `--font-home in ${f}`)
  }
  assert.deepEqual(found, [['src/styles/landing.css', HOME_FONT_SELECTORS]])
  // No component or library names it: a page cannot take the font for itself.
  for (const f of src.filter(f => /\.(jsx|js)$/.test(f))) {
    assert.ok(!/--font-home|\bLora\b/.test(read(f)), `${f} names the home page font`)
  }
  assert.equal(token('--font-home'), "'Lora', Georgia, serif")
  // Only the home page has the class, so /for-brokers (which shares .lp-h1 and .lp-h2) is not touched.
  const withClass = src.filter(f => /\.(jsx|js)$/.test(f) && read(f).includes('lp-home'))
  // (The two home page options for review, /preview/home-a and /preview/home-b, are home pages too.)
  assert.deepEqual(withClass, ['src/pages/Landing.jsx', 'src/pages/preview/HomeOptionA.jsx', 'src/pages/preview/HomeOptionB.jsx'])
  // 400 and 500 are loaded; 600 would be faked by the browser.
  const css = noComments(read('src/styles/landing.css'))
  assert.ok(css.includes('.lp-home .lp-h2 { font-weight: 500; }'))
  assert.ok(css.includes('.lp-home .lp-line .lp-link, .lp-home .lp-note .lp-link { font-weight: 500; }'))
  assert.match(read('index.html'), /family=Lora:wght@400;500&/)
  for (const m of css.matchAll(/([^{}]*\.lp-home[^{}]*)\{([^}]*)\}/g)) {
    assert.ok(!/font-weight: (600|700|bold)/.test(m[2]), `${m[1].trim()} asks for a weight that is not loaded`)
  }
  // The display serif keeps its one selector here.
  const display = [...css.matchAll(/([^{}]+)\{([^{}]*var\(--font-display\)[^{}]*)\}/g)].map(m => m[1].trim())
  assert.deepEqual(display, ['.lp-h1'])
})

// ---------------------------------------------------------------- the static page
test('the static home page shows the same picture, boxes and font, and /for-brokers none of them', () => {
  const hoods = [{ slug: 'astoria', name: 'Astoria', borough: 'Queens' }]
  const html = landingBody(hoods, true)
  assert.equal((html.match(/<img\b/g) || []).length, HERO_SKYLINE ? 1 : 0)
  if (HERO_SKYLINE) {
    assert.ok(html.includes('<img src="/photos/skyline.svg" alt="A drawing of the New York City skyline at dawn" style="position:absolute;top:0;left:0;width:100%;height:100%;object-fit:cover;object-position:center bottom" />'))
    assert.ok(html.includes('background:rgba(44,36,32,0.55)'), 'the scrim')
  }
  assert.equal((landingBody([], true).match(/<img\b/g) || []).length, HERO_SKYLINE ? 1 : 0)
  // Two boxes, with the Card's own values, and smaller padding on a phone.
  assert.equal((html.match(/class="cuna-box"/g) || []).length, 2)
  assert.equal((landingBody([], true).match(/class="cuna-box"/g) || []).length, 2)
  const box = `background:${token('--color-surface')};border-radius:${token('--radius-lg')};box-shadow:${token('--shadow-sm')};padding:${token('--space-6')}`
  assert.equal((html.match(new RegExp('<div class="cuna-box" style="' + box.replace(/[()]/g, c => '\\' + c) + '">', 'g')) || []).length, 2)
  assert.match(html, /@media\(max-width:560px\)\{[^}]*\}[^@]*\.cuna-box\{padding:16px!important\}\}/)
  // The two lines are inside the second box, under a hairline, after the names.
  const second = html.slice(html.lastIndexOf('class="cuna-box"'), html.indexOf('</main>'))
  for (const part of ['Astoria', `border-top:1px solid ${token('--line')}`, 'href="/ask"', 'href="/for-brokers"']) assert.ok(second.includes(part), part)
  assert.ok(second.indexOf('border-top') > second.indexOf('Astoria'))
  // The font: on the headline, both headings and the page's own lines; never on the form or the footer.
  assert.ok(html.includes("'Lora'"))
  assert.match(html, /<h1 style="font-family:'Lora',Georgia,serif;font-weight:500;/)
  const h2 = [...html.matchAll(/<h2 style="([^"]*)"/g)].map(m => m[1])
  assert.equal(h2.length, 2)
  for (const style of h2) assert.match(style, /^font-family:'Lora',Georgia,serif;font-weight:500;/)
  const form = html.slice(html.indexOf('<form'), html.indexOf('</form>'))
  assert.ok(!form.includes('Lora'))
  assert.ok(!html.slice(html.indexOf('<footer')).includes('Lora'))
  assert.ok(!/font-weight:(600|700)[^"]*font-family:'Lora'|font-family:'Lora'[^"]*font-weight:(600|700)/.test(html.replace(/<a [^>]*>/g, '')), 'the home font at a weight that is not loaded')
  // Switched off: no picture, the same boxes and words.
  const off = landingBody(hoods, true, landingPhotos([]))
  assert.ok(!/<img\b/.test(off))
  assert.ok(!off.includes('rgba(44,36,32,0.55)'))
  assert.equal((off.match(/class="cuna-box"/g) || []).length, 2)
  // /for-brokers shares the same helpers and keeps its own type.
  const brokers = brokersBody([])
  assert.ok(!brokers.includes('Lora'))
  assert.ok(!brokers.includes('cuna-box'))
  assert.ok(!/<img\b/.test(brokers))
  assert.match(brokers, /<h1 style="font-family:'Cormorant Garamond',Georgia,serif;/)
})
