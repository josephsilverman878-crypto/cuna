// The layouts that were picked are the real pages; nothing of the options
// that were shown for review is left: no page, no component, no style file,
// no switch, no address, and no words in the notes that describe the pages
// they replaced. The picks themselves are tested in tests/landing.test.mjs,
// tests/landing-home.test.mjs (the front page), tests/design-header.test.mjs
// (the header) and tests/posting-parts.test.mjs (Post your Cuna).
// No browser, no network. npm run test:design
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs'
import { groupFor } from '../src/lib/chunkLoad.js'
import { LANDING } from '../src/lib/landingContent.js'

const root = new URL('../', import.meta.url)
const read = (f) => readFileSync(new URL(f, root), 'utf8')
const there = (f) => existsSync(new URL(f, root))

function walk(dir, out = []) {
  for (const name of readdirSync(new URL(dir + '/', root))) {
    const path = `${dir}/${name}`
    if (statSync(new URL(path, root)).isDirectory()) walk(path, out)
    else out.push(path)
  }
  return out
}

const CODE = [...walk('src'), ...walk('scripts'), ...walk('api')].filter(f => /\.(jsx?|mjs|css|html)$/.test(f))
// The names the options went by. "preview" alone is an ordinary word here
// (link previews, Vercel preview deploys, the photo preview), so only the
// options' own names, folders, address and class prefixes are looked for.
const STALE = /PREVIEW_OPTIONS|previewOptions|previewList|usePreviewForm|PreviewParts|previewRules|PreviewIndex|(Home|Post|Header)Option|(pages|components|styles|routes)\/preview|['"`]\/preview(\/[\w-]*)?['"`]|\bpv[a-z]-[a-z]/

test('no file of the options for review is left', () => {
  for (const gone of [
    'src/pages/preview', 'src/components/preview', 'src/styles/preview',
    'src/lib/previewOptions.js', 'src/lib/previewList.js', 'src/routes/preview.js',
    'tests/preview-header.test.mjs', 'tests/preview-home.test.mjs', 'tests/preview-options.test.mjs', 'tests/preview-post.test.mjs',
  ]) assert.ok(!there(gone), `${gone} is still there`)
  assert.deepEqual(CODE.filter(f => /(^|\/)preview(\/|\.|s?\/)/i.test(f) || /Option[AB]?\.(jsx?|css)$/.test(f)), [])
})

test('no code names an option, its switch, its address or its class prefix', () => {
  assert.ok(CODE.length > 200, 'the walk found the source tree')
  for (const f of CODE) assert.doesNotMatch(read(f), STALE, f)
  for (const f of ['index.html', 'vercel.json', 'public/sw.js', 'package.json']) assert.doesNotMatch(read(f), STALE, f)
})

test('/preview is not an address any more', () => {
  const main = read('src/main.jsx')
  assert.doesNotMatch(main, /path="\/preview/)
  assert.doesNotMatch(read('src/routes/index.js'), /preview/i)
  for (const path of ['/preview', '/preview/home-a', '/preview/home-b', '/preview/header', '/preview/post-a', '/preview/post-b']) {
    assert.equal(groupFor(path), null, path)
  }
})

test('the picked pages draw from their own page group, with its prefix', () => {
  // Home A: the front page, lp- in landing.css.
  const landing = read('src/pages/Landing.jsx')
  assert.match(landing, /import AskBox from '\.\.\/components\/landing\/AskBox'/)
  assert.match(landing, /import MostDesirable from '\.\.\/components\/landing\/MostDesirable'/)
  const lp = read('src/styles/landing.css')
  for (const cls of ['.lp-ask', '.lp-ask-form', '.lp-most-grid']) assert.ok(lp.includes(cls), `${cls} is not in landing.css`)
  // The Rent / Buy header: the shell, tb- in shell.css.
  assert.ok(there('src/components/shell/AskBar.jsx'))
  assert.match(read('src/styles/shell.css'), /\.tb-ask\b/)
  // Post B: the shared post form, pl- in post.css.
  for (const f of ['src/components/post/Parts.jsx', 'src/components/post/partRules.js']) assert.ok(there(f), f)
  for (const page of ['src/pages/PostListing.jsx', 'src/pages/EditListing.jsx']) {
    assert.match(read(page), /components\/post\/Parts'/, `${page} does not draw the parts`)
  }
  // One stylesheet per group: nothing new beside them.
  assert.deepEqual(walk('src/styles').filter(f => /preview|option|home\.css$|header\.css$/i.test(f)), [])
})

test('the notes describe the pages as they are now', () => {
  const notes = read('CLAUDE.md')
  assert.doesNotMatch(notes, STALE)
  assert.doesNotMatch(notes, /option [AB] at|options for review/i)
  // The front page that was replaced: its row of neighborhoods, "On Cuna
  // now", the agent line and its old headline.
  assert.doesNotMatch(notes, /pickGrid|ONE row of neighborhoods|No broker to\s+hire\."|front page's one-line agent link|under an empty "On Cuna now"/)
  const start = notes.indexOf('The front page is src/pages/Landing.jsx')
  assert.ok(start > 0, 'the front page paragraph is missing')
  const front = notes.slice(start, notes.indexOf('## iPhone app'))
  for (const said of ['AskBox.jsx', 'Most desirable', 'pickMostDesirable()', 'src/lib/featured.js', 'askBoxLine()', 'NOT a second chat']) {
    assert.ok(front.includes(said), `the front page notes do not mention ${said}`)
  }
  assert.doesNotMatch(front, /On Cuna now/)
  // The header and the post form each have their paragraph.
  for (const said of ['shell/AskBar.jsx', '`headerBar()`', 'Parts.jsx', 'partRules.js', 'A closed part is hidden, NOT removed']) {
    assert.ok(notes.includes(said), `the notes do not mention ${said}`)
  }
  // The words in the notes are the words on the page.
  assert.ok(notes.replace(/\s+/g, ' ').includes(`"${LANDING.headline}"`), 'the headline in the notes is not the one on the page')
  assert.match(read('src/lib/featured.js'), /"Most desirable"/)
  assert.doesNotMatch(read('src/lib/featured.js'), /"On Cuna now" row/)
})

test('a tip still has exactly one anchor after the pages moved', async () => {
  const { TIPS } = await import('../src/lib/tips.js')
  const jsx = CODE.filter(f => f.startsWith('src/') && f.endsWith('.jsx')).map(read).join('\n')
  for (const tip of TIPS) {
    const direct = (jsx.match(new RegExp(`data-tip="${tip.id}"`, 'g')) || []).length
    const passed = (jsx.match(new RegExp(`['"]${tip.id}['"]`, 'g')) || []).length
    assert.ok(direct + passed >= 1, `${tip.id} has no anchor`)
    assert.ok(direct <= 1, `${tip.id} has more than one anchor`)
  }
})
