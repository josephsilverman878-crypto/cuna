import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { LANDING, BROKERS, landingMeta, brokersMeta, heroCopy, howSteps, whyPoints, honestLine, brokersSub, FOOTER_LINKS, FOOTER_COPYRIGHT, FOOTER_CONTACT } from '../src/lib/landingContent.js'
import { DEMO, demoSteps, finalFrame, nextStep, restIndex } from '../src/lib/landingDemo.js'
import { WHAT_CUNA_DOES_READY, ROUTES } from '../src/lib/nav.js'
import { landingBody, brokersBody, shellFor } from '../scripts/prerender-static.mjs'
import { scanDescription } from '../src/lib/fairHousing.js'

// The landing page and /for-brokers: the words, the page title, and the
// script of the example chat. No browser, no network. npm run test:landing

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(resolve(ROOT, p), 'utf8')

// Every string a person can read, wherever it sits in the data.
function strings(value, out = []) {
  if (typeof value === 'string') out.push(value)
  else if (Array.isArray(value)) value.forEach(v => strings(v, out))
  else if (value && typeof value === 'object') Object.values(value).forEach(v => strings(v, out))
  return out
}
const COPY = strings([
  LANDING, BROKERS, DEMO, FOOTER_COPYRIGHT, FOOTER_CONTACT, FOOTER_LINKS.map(l => l[1]),
  heroCopy(true), heroCopy(false), howSteps(true, true), howSteps(false, true), howSteps(true, false), howSteps(false, false),
  whyPoints(true), whyPoints(false), honestLine(true), honestLine(false), brokersSub(true), brokersSub(false),
  landingMeta(true), landingMeta(false), brokersMeta(true), brokersMeta(false),
])

test('there is copy to check', () => {
  assert.ok(COPY.length > 80, `only ${COPY.length} strings found`)
})

test('no em dashes or en dashes anywhere in the copy', () => {
  for (const s of COPY) assert.ok(!/[—–]/.test(s), `dash in: ${s}`)
  for (const file of ['src/pages/Landing.jsx', 'src/pages/ForBrokers.jsx', 'src/components/landing/ChatDemo.jsx', 'src/components/landing/SiteFooter.jsx', 'src/lib/landingContent.js', 'src/lib/landingDemo.js']) {
    assert.ok(!/[—–]/.test(read(file)), `dash in ${file}`)
  }
  assert.ok(!/[—–]/.test(read('index.html')), 'dash in index.html')
})

test('banned wording: Cuna is never a broker or an agent, and never "Cuna\'s assistant"', () => {
  for (const s of COPY) {
    assert.ok(!/cuna['’]s assistant/i.test(s), `"Cuna's assistant" in: ${s}`)
    assert.ok(!/\bthe assistant\b/i.test(s), `"the assistant" in: ${s}`)
    assert.ok(!/cuna\s+(is|as|,)\s+(a|an|your|the)\s+[^.]*\b(broker|brokerage|agent)\b/i.test(s), `calls Cuna a broker or an agent: ${s}`)
    assert.ok(!/\b(your|an?|the)\s+(ai|digital|virtual|online)\s+(broker|agent)\b/i.test(s), `calls Cuna a broker or an agent: ${s}`)
    assert.ok(!/not a broker/i.test(s), `says what Cuna is not: ${s}`)
    assert.ok(!/tinder/i.test(s), `old positioning in: ${s}`)
  }
})

test('the copy passes the fair-housing scan, and the scan is live', () => {
  for (const s of COPY) {
    const found = scanDescription(s)
    const hits = [...found.blocked, ...found.flagged]
    assert.equal(hits.length, 0, `flagged "${hits.map(h => h.phrase).join(', ')}" in: ${s}`)
  }
  const known = scanDescription('perfect for young professionals, no children')
  assert.ok(known.blocked.length + known.flagged.length > 0)
})

test('the message: "your AI home-finder" for New York City', () => {
  assert.equal(LANDING.title, 'Cuna | Your AI home-finder for New York City')
  assert.match(LANDING.headline, /AI home-finder/)
  assert.match(LANDING.headline, /New York City/)
  assert.match(LANDING.description, /your AI home-finder/)
  assert.match(BROKERS.sub, /^Cuna is an AI home-finder for New York City\./)
})

test('titles and descriptions are a sensible length', () => {
  assert.deepEqual(landingMeta(true), { title: LANDING.title, description: LANDING.description })
  assert.deepEqual(brokersMeta(true), { title: BROKERS.title, description: BROKERS.description })
  for (const page of [landingMeta(true), landingMeta(false), brokersMeta(true), brokersMeta(false)]) {
    assert.ok(page.title.length >= 20 && page.title.length <= 60, `title is ${page.title.length} characters: ${page.title}`)
    assert.ok(page.description.length >= 70 && page.description.length < 160, `description is ${page.description.length} characters`)
  }
})

test('the page shell (index.html) carries the same title, and keeps the shape the prerender needs', () => {
  const html = read('index.html')
  assert.ok(html.includes(`<title>${LANDING.title}</title>`))
  assert.equal((html.match(/<title>/g) || []).length, 1)
  assert.ok(html.includes('<div id="root"></div>'))
  // The prerender writes the description; a second one here would double it.
  assert.ok(!/name="description"/.test(html))
})

test('with Ask Cuna off, nothing claims a chat, an AI or a web search', () => {
  const off = strings([heroCopy(false), howSteps(true, false), howSteps(false, false), whyPoints(false), honestLine(false), brokersSub(false), landingMeta(false), brokersMeta(false)])
  for (const s of off) assert.ok(!/\bAI\b|Ask Cuna|Tell Cuna|the web\b|web result/i.test(s), `chat-only claim with the chat off: ${s}`)
  assert.ok(heroCopy(false).primaryCta && heroCopy(false).secondaryCta)
})

test('with Ask Cuna off, the tab title and the description change too, everywhere they are set', () => {
  assert.notEqual(landingMeta(false).title, LANDING.title)
  assert.match(landingMeta(false).title, /^Cuna \| /)
  assert.notEqual(brokersMeta(false).description, BROKERS.description)
  // The pages set the tab title from the switch, not from the fixed words.
  assert.ok(read('src/pages/Landing.jsx').includes('document.title = landingMeta(chatOn).title'))
  assert.ok(read('src/pages/ForBrokers.jsx').includes('document.title = brokersMeta(CHAT_ENABLED).title'))
  // So does the static HTML, and the app shell every other page starts from.
  const script = read('scripts/prerender-static.mjs')
  assert.ok(script.includes("head(landingMeta(chatOn), '/')"))
  assert.ok(script.includes("head(brokersMeta(chatOn), '/for-brokers')"))
  const shell = read('index.html')
  assert.equal(shellFor(shell, true), shell)
  const off = shellFor(shell, false)
  assert.ok(off.includes(`<title>${landingMeta(false).title}</title>`))
  assert.ok(!/\bAI\b/.test(off.match(/<title>[^<]*<\/title>/)[0]))
  assert.equal(shellFor(off, false), off, 'running the script twice changes nothing more')
  assert.ok(off.includes('<div id="root"></div>'))
})

test('on /for-brokers the button and the section below it do not share a name', () => {
  assert.notEqual(BROKERS.ctaHelp, BROKERS.stepsTitle)
})

test('messaging is only mentioned when it is on', () => {
  for (const chat of [true, false]) {
    assert.match(howSteps(true, chat)[2].title, /Message the agent/)
    const off = strings(howSteps(false, chat))
    for (const s of off) assert.ok(!/\bmessage\b/i.test(s), `messaging claim with messaging off: ${s}`)
    assert.equal(howSteps(true, chat).length, 3)
    assert.equal(howSteps(false, chat).length, 3)
  }
  // Nothing outside step three talks about messaging an agent.
  const rest = strings([LANDING.sub, LANDING.description, whyPoints(true), honestLine(true), LANDING.brokersText, BROKERS])
  for (const s of rest) assert.ok(!/message (the|an|agents?)/i.test(s), `messaging claim outside step three: ${s}`)
})

test('the footer has Help, Terms and Privacy, and "What can Cuna do?" once that page exists', () => {
  const paths = FOOTER_LINKS.map(l => l[0])
  for (const p of ['/help', '/terms', '/privacy']) assert.ok(paths.includes(p))
  assert.equal(paths.includes(ROUTES.whatCunaDoes), WHAT_CUNA_DOES_READY)
  assert.equal(ROUTES.whatCunaDoes, '/what-cuna-does')
  // The footer and the hero read the same switch, so flipping it is the whole change.
  assert.ok(read('src/lib/landingContent.js').includes('WHAT_CUNA_DOES_READY'))
  assert.ok(read('src/pages/Landing.jsx').includes('WHAT_CUNA_DOES_READY'))
})

test('the agents band says the three things: free, fees shown, leads to your inbox', () => {
  const band = LANDING.brokersHeadline + ' ' + LANDING.brokersText
  assert.match(band, /free|no cost/i)
  assert.match(band, /fee/i)
  assert.match(band, /inbox/i)
})

// ---------------------------------------------------------------- the example chat
test('the example chat uses the real web label, word for word', () => {
  const m = read('src/lib/chat.js').match(/export const WEB_LABEL = '([^']+)'/)
  assert.ok(m, 'WEB_LABEL not found in src/lib/chat.js')
  assert.equal(DEMO.web.label, m[1])
  // And the component shows the real constant, not a copy.
  const jsx = read('src/components/landing/ChatDemo.jsx')
  assert.ok(/import \{ WEB_LABEL \} from '..\/..\/lib\/chat'/.test(jsx))
  assert.ok(jsx.includes('{WEB_LABEL}'))
})

test('the example chat shows the same status words as the real chat', () => {
  const tools = read('api/_chat-tools.js')
  for (const line of DEMO.status) assert.ok(tools.includes(`'${line}'`), `"${line}" is not a status line in api/_chat-tools.js`)
})

test('the example homes are plainly examples', () => {
  assert.match(DEMO.listing.place, /Example St/)
  assert.match(DEMO.web.meta, /Sample Ave/)
  assert.match(DEMO.web.source, /example\.com/)
  assert.match(DEMO.web.cta, /example\.com/)
  assert.match(DEMO.caption, /made up/)
  assert.ok(DEMO.summary.length > 60 && DEMO.summary.length < 260)
  // No picture and no link to anywhere.
  for (const s of strings(DEMO)) assert.ok(!/https?:\/\//.test(s), `a URL in the demo: ${s}`)
})

test('the script of the example chat is well formed', () => {
  const { steps, total, holdIndex } = demoSteps()
  assert.ok(steps.length > 20)
  assert.equal(steps[0].at, 0)
  const keys = Object.keys(finalFrame()).sort()
  let last = -1
  for (const s of steps) {
    assert.ok(Number.isInteger(s.at) && s.at > last, `step "${s.name}" at ${s.at} is not after ${last}`)
    last = s.at
    assert.equal(typeof s.name, 'string')
    assert.deepEqual(Object.keys(s.frame).sort(), keys, `step "${s.name}" has a different shape`)
  }
  assert.ok(total > last, 'the loop ends after its last step')
  // The first frame is empty; the held frame is the finished one.
  const first = steps[0].frame
  assert.ok(!first.sent && !first.card1 && !first.card2 && !first.saved && !first.tour && first.words === 0 && first.typed === 0)
  assert.equal(steps[holdIndex].name, 'hold')
  assert.deepEqual(steps[holdIndex].frame, finalFrame())
  assert.equal(steps[steps.length - 1].name, 'fade')
})

test('the example chat follows the storyboard, in order', () => {
  const { steps } = demoSteps()
  const at = (pred) => steps.find(s => pred(s.frame))?.at
  const typedAll = at(f => f.typed === DEMO.question.length)
  const sent = at(f => f.sent)
  const searching = at(f => f.status === 0)
  const web = at(f => f.status === 1)
  const answered = at(f => f.words === DEMO.answer.split(' ').length)
  const card1 = at(f => f.card1)
  const card2 = at(f => f.card2)
  const saved = at(f => f.saved)
  const tour = at(f => f.tour)
  const order = [typedAll, sent, searching, web, answered, card1, card2, saved, tour]
  for (const t of order) assert.equal(typeof t, 'number')
  for (let i = 1; i < order.length; i++) assert.ok(order[i] > order[i - 1], `storyboard step ${i} is out of order`)
  // The question is typed one character at a time, the answer one word at a time.
  assert.equal(steps.filter(s => s.name === 'type').length, DEMO.question.length)
  assert.equal(steps.filter(s => s.name === 'answer').length, DEMO.answer.split(' ').length)
})

test('one loop is under 16 seconds, and the finished frame is held long enough to read', () => {
  const { steps, total, holdIndex } = demoSteps()
  assert.ok(total < 16000, `the loop is ${total} ms`)
  assert.ok(total > 8000, `the loop is only ${total} ms`)
  assert.ok(steps[holdIndex + 1].at - steps[holdIndex].at >= 2000)
})

test('the timer walks every step once, in order, and one lap takes exactly the loop length', () => {
  const { steps, total } = demoSteps()
  let index = 0, elapsed = 0
  const seen = []
  do {
    seen.push(index)
    const { next, wait } = nextStep(steps, total, index)
    assert.ok(Number.isInteger(wait) && wait > 0, `a wait of ${wait} ms after step ${index}`)
    elapsed += wait
    index = next
  } while (index !== 0)
  assert.deepEqual(seen, steps.map((_, i) => i))
  assert.equal(elapsed, total)
  // After the last step it starts again from the first.
  assert.equal(nextStep(steps, total, steps.length - 1).next, 0)
})

test('stopped, the example chat never rests on a blank frame', () => {
  const { steps, holdIndex } = demoSteps()
  steps.forEach((s, i) => {
    const rest = restIndex(steps, i, holdIndex)
    const blank = s.frame.fading || s.name === 'empty'
    assert.equal(rest, blank ? holdIndex : i, `step ${i} "${s.name}"`)
    assert.ok(!steps[rest].frame.fading && steps[rest].name !== 'empty')
  })
  assert.equal(restIndex(steps, 0, holdIndex), holdIndex)
  assert.equal(restIndex(steps, steps.length - 1, holdIndex), holdIndex)
  // The component uses both.
  const jsx = read('src/components/landing/ChatDemo.jsx')
  assert.ok(jsx.includes('restIndex(steps, index, holdIndex)') && jsx.includes('nextStep(steps, total, index)'))
})

test('the example chat is decoration: hidden from screen readers, described in one sentence, and it can be paused', () => {
  const jsx = read('src/components/landing/ChatDemo.jsx')
  assert.ok(jsx.includes('aria-hidden="true"'))
  assert.ok(jsx.includes('<p className="sr-only">{DEMO.summary}</p>'))
  assert.ok(jsx.includes('IntersectionObserver'))
  assert.ok(jsx.includes('visibilitychange'))
  assert.ok(jsx.includes('prefers-reduced-motion'))
  assert.ok(jsx.includes('DEMO.pauseLabel') && jsx.includes('DEMO.playLabel'))
  // Nothing inside the hidden frame can take focus, and it reaches nothing outside the page.
  const frame = jsx.slice(jsx.indexOf('lp-demo-frame'), jsx.indexOf('lp-demo-foot'))
  assert.ok(!/<(button|a|input|textarea|select)\b/i.test(frame), 'a focusable element inside the aria-hidden frame')
  assert.ok(!/<Link\b|<img\b|href=|src=/.test(jsx))
  assert.ok(!/fetch\(|supabase|useChat|streamChat|XMLHttpRequest/.test(jsx), 'the demo must not reach the network or the chat')
})

// ---------------------------------------------------------------- the static pages
test('the static landing page: one h1, the new words, the description of the example chat', () => {
  const hoods = [{ slug: 'astoria', name: 'Astoria', borough: 'Queens' }]
  const html = landingBody(hoods, true, true)
  assert.equal((html.match(/<h1\b/g) || []).length, 1)
  assert.ok(html.includes(LANDING.headline))
  assert.ok(html.includes(DEMO.summary.replace(/"/g, '&quot;')))
  assert.ok(html.includes('href="/ask"'))
  assert.ok(!/[—–]/.test(html))
  // Headings go h1, then h2, then h3: never a jump of two.
  const levels = [...html.matchAll(/<h([1-6])\b/g)].map(m => Number(m[1]))
  for (let i = 1; i < levels.length; i++) assert.ok(levels[i] - levels[i - 1] <= 1, 'a heading level is skipped')

  const off = landingBody(hoods, false, false)
  assert.equal((off.match(/<h1\b/g) || []).length, 1)
  assert.ok(off.includes(heroCopy(false).headline))
  assert.ok(!off.includes('href="/ask"'))
  assert.ok(!off.includes(DEMO.summary))
  assert.ok(!/\bAI\b/.test(off.replace(/<[^>]+>/g, ' ')), 'an AI claim on the chat-off page')
})

test('the static /for-brokers page: one h1 and the new words', () => {
  const html = brokersBody([{ title: 'Neighborhoods', rows: [] }], true)
  assert.equal((html.match(/<h1\b/g) || []).length, 1)
  assert.ok(html.includes('Cuna is an AI home-finder for New York City.'))
  for (const s of BROKERS.steps) assert.ok(html.includes(s.title))
  assert.ok(!brokersBody([], false).includes('AI home-finder'))
})

test('each page has exactly one h1 in its React source, and sections are labelled', () => {
  for (const file of ['src/pages/Landing.jsx', 'src/pages/ForBrokers.jsx']) {
    const jsx = read(file)
    assert.equal((jsx.match(/<h1\b/g) || []).length, 1, file)
    assert.ok(!/<h[456]\b/.test(jsx), file)
    const sections = (jsx.match(/<section\b/g) || []).length
    const labelled = (jsx.match(/<section\b[^>]*aria-labelledby=/g) || []).length
    assert.equal(labelled, sections, `${file}: every section names its heading`)
  }
})

test('the landing composer still sends through the shared chat and opens /ask', () => {
  const jsx = read('src/pages/Landing.jsx')
  assert.ok(jsx.includes('chat.send(v)'))
  assert.ok(jsx.includes("navigate('/ask')"))
  assert.ok(jsx.includes('const chatOn = Boolean(chat?.enabled)'))
  assert.ok(jsx.includes('{chatOn && <ChatDemo />}'))
})

test('landing.css is built on the tokens: no colour written by hand', () => {
  const css = read('src/styles/landing.css').replace(/\/\*[\s\S]*?\*\//g, '')
  assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(css), 'a hex colour in landing.css')
  assert.ok(!/rgba?\(/.test(css), 'an rgb colour in landing.css')
  // The loop animates opacity and transform only.
  const start = css.indexOf('\n.lp-demo {')
  assert.ok(start > 0, 'the example chat block was not found')
  const demo = css.slice(start)
  for (const m of demo.matchAll(/transition:\s*([^;]+);/g)) {
    for (const part of m[1].replace(/\([^)]*\)/g, '').split(',')) assert.match(part.trim(), /^(opacity|transform|background-color|color)\b/, `transition on: ${part.trim()}`)
  }
})
