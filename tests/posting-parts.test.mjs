// "Post your Cuna" and "Edit Cuna" as four closed parts with a summary
// (src/components/post/Parts.jsx, partRules.js, FormShell.jsx), and the
// "Let Cuna fill this in for you" entry on top of the post page.
// The layout was option B at /preview/post-b; these checks came with it.
// No network, no database. Run: node --test tests/posting-parts.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import {
  FILLED_IN, PART_FIELDS, PART_IDS, cardListing, partFields, partForTab, partList, partMark, partSummary, partTodo, todoRows, todoSentence,
} from '../src/components/post/partRules.js'
import { fieldErrors } from '../src/components/post/formHelpers.js'
import { checkupItems } from '../src/lib/listingCheckup.js'
import { POSTING_RULES } from '../api/_ai-help.js'
import { validateListing } from '../src/lib/listingQuality.js'
import { priceText } from '../src/lib/listingTypes.js'

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')
const there = (p) => existsSync(new URL('../' + p, import.meta.url))
// A file without its comments, so a rule about code is not tripped by a note.
const bare = (p) => read(p).replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')

const EMPTY = {
  source_url: '', source_platform: 'manual', address: '', city: '', state: 'NY', neighborhood: '', zip_code: '',
  price: '', bedrooms: '', bathrooms: '', sqft: '', description: '', available_date: '',
  security_deposit: '', application_fee: '', move_in_fee: '', other_fees: [],
  listing_type: 'rent', property_type: '',
  common_charges: '', maintenance: '', monthly_taxes: '', tax_deductible_pct: '', financing_allowed_pct: '',
  months_free: '', lease_term_months: '12', video_url: '', tour_3d_url: '', pets_policy: '',
  doorman: false, elevator: false, gym: false, laundry: false, dishwasher: false, hardwood: false, roof_deck: false,
  central_air: false, washer_dryer: false, parking: false, storage: false,
}
const FULL = {
  ...EMPTY, address: '123 Sample Street, Apt 4B', city: 'Brooklyn', price: '3500', bedrooms: '2', bathrooms: '1', sqft: '850',
  description: 'Tall windows and a quiet bedroom.', security_deposit: '3500', application_fee: '20', move_in_fee: '0',
  pets_policy: 'allowed', elevator: true, laundry: true, dishwasher: true,
}
const todoFor = (form, photoCount = 0, more = {}) => {
  const errors = fieldErrors({ form, photoCount })
  return Object.fromEntries(partList(form.listing_type === 'sale').map(p => [p.id, partTodo(p.id, { form, errors, photoCount, ...more })]))
}

// ---------------------------------------------------------------------------
// The parts
// ---------------------------------------------------------------------------
test('four parts, in order, with the names on the page', () => {
  assert.deepEqual(PART_IDS, ['details', 'costs', 'amenities', 'photos'])
  assert.deepEqual(partList(false).map(p => p.label), ['The Cuna', 'Fees and lease', 'Pets and amenities', 'Photos and media'])
  assert.equal(partList(true)[1].label, 'Sale details')
  // The old tab numbers (validateListing, the checkup) still lead somewhere.
  assert.deepEqual([0, 1, 2, 3, 4, 99].map(partForTab), ['details', 'costs', 'amenities', 'photos', 'review', 'details'])
  for (const p of validateListing({ form: EMPTY, photoCount: 0 })) assert.ok(PART_IDS.includes(partForTab(p.tab)), p.message)
})

test('every field the form can refuse belongs to exactly one part', () => {
  const all = PART_IDS.flatMap(id => partFields(id))
  assert.equal(new Set(all).size, all.length)
  const rent = Object.keys(fieldErrors({ form: EMPTY, photoCount: 0 }))
  const sale = Object.keys(fieldErrors({ form: { ...EMPTY, listing_type: 'sale' }, photoCount: 0 }))
  for (const key of [...rent, ...sale]) assert.ok(all.includes(key), `${key} has a part`)
  // Edit Cuna asks for a sale's property type in the costs part.
  assert.ok(partFields('details').includes('property_type'))
  assert.ok(partFields('costs', 'costs').includes('property_type'))
  assert.ok(!partFields('details', 'costs').includes('property_type'))
  assert.deepEqual(Object.keys(FILLED_IN), PART_IDS)
  assert.deepEqual(Object.keys(PART_FIELDS), PART_IDS)
})

test('a part is Ready or says how many things it still needs', () => {
  assert.equal(partMark(0), 'Ready')
  assert.equal(partMark(1), '1 to do')
  assert.equal(partMark(3), '3 to do')
  const empty = todoFor(EMPTY)
  assert.deepEqual(PART_IDS.map(id => empty[id].length), [5, 3, 1, 1])
  const full = todoFor(FULL, 3)
  assert.deepEqual(PART_IDS.map(id => full[id].length), [0, 0, 0, 0])
  // The marks agree with the gate: nothing to do means validateListing passes.
  assert.deepEqual(validateListing({ form: FULL, photoCount: 3 }), [])
  assert.deepEqual(PART_IDS.map(id => todoFor(FULL, 2)[id].length), [0, 0, 0, 1])
})

test('what a part needs is named, with the sentence shown next to the field', () => {
  const t = todoFor(EMPTY)
  assert.deepEqual(t.details.map(x => x.label), ['Street address', 'Borough', 'Monthly rent', 'Bedrooms', 'Bathrooms'])
  assert.deepEqual(t.costs.map(x => x.label), ['Security deposit', 'Application fee', 'Move-in fee'])
  assert.deepEqual(t.amenities.map(x => x.label), ['Pets policy'])
  assert.deepEqual(t.photos.map(x => x.label), ['Photos (0 of 3)'])
  const errors = fieldErrors({ form: EMPTY, photoCount: 0 })
  for (const id of PART_IDS) for (const x of t[id]) assert.equal(x.message, errors[x.key])
  // Things that are not one field: wording the scan refuses, a bad link.
  const more = todoFor(FULL, 3, { fhBlocked: 1, riskMessage: 'Remove the phone number.', videoOk: false, tourOk: false })
  assert.deepEqual(more.details.map(x => x.label), ['Description wording', 'Description or price'])
  assert.deepEqual(more.photos.map(x => x.label), ['Video link', '3D tour link'])
})

test('a sale asks for no rental fee, and for its property type in the right part', () => {
  const sale = { ...FULL, listing_type: 'sale', price: '850000', property_type: '' }
  const errors = fieldErrors({ form: sale, photoCount: 3 })
  assert.deepEqual(partTodo('costs', { form: sale, errors, photoCount: 3 }), [])
  assert.deepEqual(partTodo('details', { form: sale, errors, photoCount: 3 }).map(x => x.label), ['Property type'])
  assert.deepEqual(partTodo('costs', { form: sale, errors, photoCount: 3, typeIn: 'costs' }).map(x => x.label), ['Property type'])
  assert.deepEqual(partTodo('details', { form: sale, errors, photoCount: 3, typeIn: 'costs' }), [])
  assert.equal(partTodo('details', { form: { ...sale, price: '' }, errors: fieldErrors({ form: { ...sale, price: '' }, photoCount: 3 }), photoCount: 3 })[0].label, 'Asking price')
})

test('a closed part says in one line what it holds', () => {
  assert.equal(partSummary('details', { form: FULL }), 'For rent · 123 Sample Street, Apt 4B · $3,500/mo · 2 bed, 1 bath')
  assert.equal(partSummary('costs', { form: FULL }), '$7,020 due at signing · 12 month lease')
  assert.equal(partSummary('amenities', { form: FULL }), 'Pets allowed · 3 amenities')
  assert.equal(partSummary('photos', { form: FULL, photoCount: 1, planCount: 1 }), '1 of at least 3 photos · 1 floor plan')
  assert.equal(partSummary('details', { form: EMPTY }), 'For rent · no address yet · no price yet')
  assert.equal(partSummary('costs', { form: EMPTY }), 'No fees entered yet')
  assert.equal(partSummary('details', { form: { ...FULL, bedrooms: '0' } }), 'For rent · 123 Sample Street, Apt 4B · $3,500/mo · Studio, 1 bath')
  // A sale never says /mo.
  const sale = { ...FULL, listing_type: 'sale', property_type: 'condo', price: '850000' }
  assert.match(partSummary('details', { form: sale }), /^For sale, Condo · .* · \$850,000 ·/)
  assert.doesNotMatch(partSummary('details', { form: sale }), /\/mo/)
  assert.equal(partSummary('costs', { form: sale }), 'Nothing entered yet')
  assert.equal(partSummary('costs', { form: { ...sale, common_charges: '900' } }), '1 figure entered')
})

// ---------------------------------------------------------------------------
// Still to do
// ---------------------------------------------------------------------------
test('the Still to do list names every missing thing, then the ticks', () => {
  const parts = partList(false)
  const fairHousing = { key: 'fair-housing', id: 'review', label: 'Fair housing', what: 'Tick the fair housing box' }
  // Notes that gave the address, the rent and the size, and nothing else.
  const fromNotes = { ...EMPTY, address: '245 Example St, Apt 3B', city: 'Brooklyn', price: '3500', bedrooms: '2', bathrooms: '1' }
  const rows = todoRows({ parts, todo: todoFor(fromNotes), ticks: [fairHousing] })
  assert.deepEqual(rows.map(r => [r.id, r.label, r.what]), [
    ['costs', 'Fees and lease', 'Security deposit, Application fee, Move-in fee'],
    ['amenities', 'Pets and amenities', 'Pets policy'],
    ['photos', 'Photos and media', 'Photos (0 of 3)'],
    ['review', 'Fair housing', 'Tick the fair housing box'],
  ])
  assert.equal(todoSentence(rows),
    'Fees and lease: Security deposit, Application fee, Move-in fee. Pets and amenities: Pets policy. Photos and media: Photos (0 of 3). Fair housing: Tick the fair housing box.')
  // Everything in, box ticked: nothing left.
  assert.deepEqual(todoRows({ parts, todo: todoFor(FULL, 3), ticks: [] }), [])
  assert.equal(todoSentence([]), '')
})

test('the summary card is built for ListingCard: no link, saved photo links only, price through priceText', () => {
  const row = cardListing(FULL)
  assert.equal(row.id, null)
  assert.deepEqual(row.photos, [])
  assert.equal(priceText(row), '$3,500/mo')
  assert.equal(cardListing(EMPTY).price, null)
  assert.equal(cardListing(EMPTY).bedrooms, null)
  assert.deepEqual(cardListing(FULL, { photos: ['https://example.com/a.jpg'] }).photos, ['https://example.com/a.jpg'])
  const parts = read('src/components/post/Parts.jsx')
  assert.match(parts, /<ListingCard listing=\{listing\} size="compact" showActions=\{NO_ACTIONS\}/)
  assert.match(parts, /const NO_ACTIONS = \{ save: false, hide: false, tour: false \}/)
  for (const f of ['src/components/post/Parts.jsx', 'src/pages/PostListing.jsx', 'src/pages/EditListing.jsx']) {
    assert.doesNotMatch(bare(f), /className="ls-/, `${f} draws no card of its own`)
  }
})

// ---------------------------------------------------------------------------
// The two pages
// ---------------------------------------------------------------------------
test('both pages are the parts, the summary, the last step and the bar', () => {
  const post = read('src/pages/PostListing.jsx')
  const edit = read('src/pages/EditListing.jsx')
  assert.match(post, /const P = useParts\(PART_IDS\)/)
  assert.match(edit, /const P = useParts\(EDIT_PART_IDS, 'status'\)/)
  assert.match(edit, /const EDIT_PART_IDS = \['status', \.\.\.PART_IDS\]/)
  for (const [name, src] of [['post', post], ['edit', edit]]) {
    assert.equal((src.match(/<Part \{\.\.\.partProps\(parts\[\d\], \d\)\}>/g) || []).length, 4, `${name}: four parts`)
    assert.match(src, /rail=\{\(\s*<SummaryCard listing=\{cardListing\(form, /, name)
    assert.match(src, /last=\{\(\s*<Group id="review"/, name)
    assert.match(src, /<ReviewCard title="Your Cuna at a glance"/, name)
    assert.match(src, /const setTab = \(n\) => P\.jump\(partForTab\(n\)\)/, name)
    // What is left, a jump to it, and the main button, all in the bar.
    assert.match(src, /\{leftCount\} \{leftCount === 1 \? 'thing' : 'things'\} left\.<\/strong> Next: \{next\.label\}\./, name)
    assert.match(src, /\{next && !submitting && <Button variant="text" onClick=\{\(\) => P\.jump\(next\.id\)\}>Go to \{next\.label\}<\/Button>\}/, name)
    // Each kind of card is inside its part.
    for (const card of ['<LocationCard', '<UnitCard', '<DescriptionCard', '<RiskNotice', '<RentCostsCards', '<SaleFinancialsFields', '<PetsCard', '<AmenitiesCard', '<PhotosCard', '<FloorPlansCard', '<MediaCard', '<ListingCheckup', '<FairHousingCard']) {
      assert.equal(src.split(card).length - 1, 1, `${name}: ${card} once`)
    }
  }
  assert.match(post, /<Button onClick=\{handleSubmit\}[^>]*>\{submitting \? 'Posting\.\.\.' : 'Post Cuna'\}<\/Button>/)
  assert.match(edit, /<Button onClick=\{handleSubmit\}[^>]*>\{submitting \? 'Saving\.\.\.' : 'Save changes'\}<\/Button>/)
  // Edit Cuna: status, open houses and the listing agents are the first part.
  const status = edit.slice(edit.indexOf('<Part id="status"'), edit.indexOf('<Part {...partProps(parts[0], 0)}>'))
  for (const piece of ['changeStatus(e.target.value)', 'saveOpenHouse', '<ListingAgentsSection listingId={id} />']) assert.ok(status.includes(piece), piece)
  // The old side list of five sections is gone.
  for (const src of [post, edit, read('src/components/post/FormShell.jsx'), read('src/styles/pages/post.css')]) assert.doesNotMatch(src, /pl-nav|sectionList\(/)
})

test('a closed part keeps its fields on the page, so the address is still found on the map', () => {
  const parts = bare('src/components/post/Parts.jsx')
  assert.match(parts, /className="pl-part-body" hidden=\{!open\}>\s*\{children\}/)
  assert.doesNotMatch(parts, /\{open && /)
  assert.match(parts, /aria-expanded=\{open \? 'true' : 'false'\} aria-controls=\{`pl-\$\{id\}-body`\}/)
  assert.match(read('src/styles/pages/post.css'), /\.pl-part-body\[hidden\] \{ display: none; \}/)
  // One open at a time: one id, not a set.
  assert.match(parts, /const \[open, setOpen\] = useState\(first\)/)
  assert.match(parts, /setOpen\(o => \(o === id \? null : id\)\)/)
  // The map lookup is in the first part of both pages.
  assert.match(read('src/components/post/ListingSections.jsx'), /<LocationCheck\s/)
})

test('the shell: leave guard, bottom bar, and the summary beside the parts only on a wide page', () => {
  const shell = read('src/components/post/FormShell.jsx')
  assert.match(shell, /useBottomBarRef\(\)/)
  assert.match(shell, /useLeaveGuard\(dirty, '\/dashboard'\)/)
  assert.match(shell, /<div className="pl-main">\{children\}<\/div>\s*\{rail && <aside className="pl-rail" aria-labelledby="pl-summary-title">\{rail\}<\/aside>\}\s*\{last && <div className="pl-last">\{last\}<\/div>\}/)
  assert.match(shell, /'pl-page' \+ \(wide \? ' is-wide' : ''\)/)
  // Measured, not a container query: a container would trap the dialogs inside the page.
  const css = read('src/styles/pages/post.css').replace(/\/\*[\s\S]*?\*\//g, '')
  assert.doesNotMatch(css, /container-type|@container/)
  assert.match(css, /\.pl-page\.is-wide \.pl-layout \{[^}]*grid-template-columns: minmax\(0, 1fr\) var\(--pl-rail-w\)/)
  // One column unless wide: the summary comes after the parts in the page.
  assert.match(css, /\.pl-layout \{[^}]*display: flex; flex-direction: column;/)
})

test('a phone: the bar is part of the page, and every new control is a full control high', () => {
  const css = read('src/styles/pages/post.css').replace(/\/\*[\s\S]*?\*\//g, '')
  // Sticky, in the page's own flow: it takes its own room at the end, so it never sits on the last field.
  assert.match(css, /\.pl-bar \{\s*position: sticky; bottom: var\(--shell-bottom-h, 0px\)/)
  assert.doesNotMatch(css, /\.pl-bar \{[^}]*position: fixed/)
  assert.match(css, /\.pl-part-btn \{[^}]*min-height: var\(--control-h-lg\)/)
  assert.match(css, /\.pl-todo-btn \{[^}]*min-height: var\(--control-h\)/)
  assert.match(css, /\.pl-more > summary \{[^}]*min-height: var\(--control-h\)/)
  const tokens = read('src/styles/tokens.css')
  assert.match(tokens, /--control-h: 44px/)
  // The buttons this layout adds are full size, not the small one.
  const parts = read('src/components/post/Parts.jsx')
  assert.doesNotMatch(parts, /size="sm"/)
  assert.match(read('src/components/FillFromNotes.jsx'), /<Button icon=\{ClipboardPaste\} onClick=\{\(\) => setOpen\(true\)\}>Paste notes<\/Button>/)
})

test('the styles moved into post.css with its own prefix; nothing of the preview is left', () => {
  const css = read('src/styles/pages/post.css')
  for (const cls of ['.pl-parts', '.pl-part-btn', '.pl-part-body', '.pl-rail-card', '.pl-todo-btn', '.pl-rail-total', '.pl-more']) assert.ok(css.includes(cls + ' '), cls)
  assert.doesNotMatch(css, /pvp-|pvi-/)
  for (const gone of [
    'src/pages/preview/PostOptionA.jsx', 'src/pages/preview/PostOptionB.jsx', 'src/pages/preview/PreviewIndex.jsx',
    'src/components/preview/post/PreviewParts.jsx', 'src/components/preview/post/previewRules.js', 'src/components/preview/post/usePreviewForm.js',
    'src/styles/preview/post.css', 'src/styles/preview/index.css', 'src/routes/preview.js', 'src/lib/previewList.js', 'src/lib/previewOptions.js',
  ]) assert.equal(there(gone), false, gone)
  for (const f of ['src/main.jsx', 'src/routes/index.js', 'src/lib/nav.js', 'src/lib/chunkLoad.js', 'src/pages/PostListing.jsx', 'src/pages/EditListing.jsx', 'src/components/post/Parts.jsx']) {
    assert.doesNotMatch(read(f), /\/preview|PREVIEW_OPTIONS|PostOption|pvp-|styles\/preview/, f)
  }
})

// ---------------------------------------------------------------------------
// "Let Cuna fill this in for you"
// ---------------------------------------------------------------------------
test('the entry on top: the owner\'s words, the existing Fill from notes path, only with the poster assistant on', () => {
  const fill = read('src/components/FillFromNotes.jsx')
  assert.match(fill, /<FormCard title="Let Cuna fill this in for you"/)
  assert.ok(fill.includes('Paste your notes or an old ad. Cuna fills in your Cuna in minutes. You check it and tap Post.'))
  // Same flag, same request, same checked fill as before.
  assert.match(fill, /if \(!aiFeature\('poster'\)\) return null/)
  assert.match(fill, /aiRequest\('fill_notes', \{ notes \}\)/)
  assert.match(fill, /buildFill\(r\.output, form\)/)
  assert.equal((fill.match(/aiRequest\(/g) || []).length, 1)
  // On the post page it comes before the parts, once.
  const post = read('src/pages/PostListing.jsx')
  assert.equal(post.split('<FillFromNotes').length - 1, 1)
  assert.ok(post.indexOf('<FillFromNotes') < post.indexOf('<Parts>'))
  assert.match(post, /<FillFromNotes form=\{form\} onApply=\{applyFill\} left=\{todoSentence\(stillToDo\)\} canPost=\{!gate\}/)
  // After a fill the card says what is still missing.
  assert.match(fill, /<strong>Still to do\.<\/strong> \{left\}/)
  // The server still checks every value against the notes.
  assert.match(read('api/_ai-fill.js'), /quote/)
})

test('filling never saves and never posts: posting is the poster\'s own tap', () => {
  const fill = bare('src/components/FillFromNotes.jsx')
  assert.doesNotMatch(fill, /supabase|\.insert\(|\.update\(|handleSubmit|publish|navigate\(|localStorage|sessionStorage/)
  const post = bare('src/pages/PostListing.jsx')
  // handleSubmit runs from two buttons (Post Cuna, Try again) and nowhere else.
  const calls = [...post.matchAll(/handleSubmit/g)].length
  assert.equal(calls, 3, 'the function, and two onClick={handleSubmit}')
  assert.equal((post.match(/onClick=\{handleSubmit\}/g) || []).length, 2)
  // publish() runs only after the checks in handleSubmit, or from "Post as is" in the dialog.
  assert.deepEqual([...post.matchAll(/publish\((\w[\w.]*)\)/g)].map(m => m[1]), ['ctx', 'ctx', 'riskAsk.ctx'])
  // No effect posts, and the fill only sets the form.
  const apply = post.slice(post.indexOf('function applyFill('), post.indexOf('const location = useLocation()'))
  assert.match(apply, /setForm\(f => \(\{ \.\.\.f, \.\.\.patch \}\)\)/)
  assert.doesNotMatch(apply, /handleSubmit|publish|supabase/)
  for (const m of post.matchAll(/useEffect\(\(\) => \{[\s\S]*?\n  \}, \[[^\]]*\]\)/g)) assert.doesNotMatch(m[0], /handleSubmit|publish\(/)
  // What is required to post is unchanged: the same gates, in the same order.
  const submit = post.slice(post.indexOf('async function handleSubmit()'), post.indexOf('async function tellClaim()'))
  const order = ['if (gate) return', 'scan.blocked.length > 0', 'if (!fhAck)', 'leadClaim && !claimAuth', '!form.pets_policy', '!videoOk || !tourOk',
    'isSaleForm && !form.property_type', 'monthsFree < 0', 'formProblem(form)', 'validateListing({ form, photoCount: photos.length })', 'POSTER_PHONE_REQUIRED', "risk.level === 'high'", "risk.level === 'medium'", 'await publish(ctx)']
  let at = -1
  for (const piece of order) { const i = submit.indexOf(piece, at + 1); assert.ok(i > at, piece); at = i }
})

test('the words: no promise of posting by itself, no em dashes, never a broker or an agent', () => {
  const files = ['src/components/FillFromNotes.jsx', 'src/components/post/Parts.jsx', 'src/components/post/partRules.js', 'src/components/post/FormShell.jsx', 'src/pages/PostListing.jsx', 'src/pages/EditListing.jsx']
  for (const f of files) {
    const src = bare(f)
    assert.doesNotMatch(src, /without doing a thing|posts? it for you|post(s|ed)? (your Cuna )?automatically|we post|Cuna posts/i, f)
    assert.doesNotMatch(src, /[\u2014\u2013]/, f)
  }
  for (const f of ['src/components/FillFromNotes.jsx', 'src/components/post/Parts.jsx', 'src/components/post/partRules.js']) {
    assert.doesNotMatch(bare(f), /Cuna (is|as) (a|your) (broker|agent)|your (AI )?(broker|agent)/i, f)
  }
  // The FARE Act line in the summary, and no broker fee field anywhere in the layout.
  assert.ok(read('src/components/post/Parts.jsx').includes('The renter is never charged a broker fee.'))
  for (const f of files) assert.doesNotMatch(read(f), /broker_fee|brokerFee|tenant_fee/, f)
})

// ------------------------------------------------ the checkup's buttons
test('a checkup button that opens a part is named after that part, and opens the part that holds the field', () => {
  const rent = { listing_type: 'rent', price: '3000', security_deposit: '', application_fee: '-1', move_in_fee: '0', pets_policy: '', sqft: '', description: '' }
  const items = checkupItems({ form: rent, photoCount: 0, videoOk: false, tourOk: false })
  const opens = items.flatMap(i => i.fixes).filter(f => f.tab !== undefined && /^Open /.test(f.label))
  const labels = Object.fromEntries(partList(false).map(p => [p.tab, 'Open ' + p.label]))
  assert.ok(opens.length >= 7)
  for (const f of opens) assert.equal(f.label, labels[f.tab])
  assert.deepEqual([...new Set(opens.map(f => f.label))].sort(), ['Open Fees and lease', 'Open Pets and amenities', 'Open Photos and media', 'Open The Cuna'])
  // No word of the old steps anywhere a poster can read.
  const words = JSON.stringify(items) + JSON.stringify(checkupItems({ form: { listing_type: 'sale', price: '900000' }, photoCount: 3 }))
  assert.doesNotMatch(words, /Open Details|Costs & Fees|Open Amenities|Open Photos"|Details step|\bstep\b/)
  assert.match(items.find(i => i.id === 'description').detail, /“Draft description” in The Cuna writes one/)
  // A sale with no property type. Post your Cuna keeps the type in The Cuna; Edit Cuna keeps it in Sale details.
  const sale = { listing_type: 'sale', price: '900000', pets_policy: 'no_pets', sqft: '700', description: 'A quiet one bedroom.' }
  const type = (opts) => checkupItems({ form: sale, photoCount: 3, ...opts }).find(i => i.id === 'property_type').fixes
  assert.deepEqual(type({}), [{ label: 'Open The Cuna', tab: 0 }])
  assert.deepEqual(type({ typeTab: 1 }), [{ label: 'Open Sale details', tab: 1 }])
  assert.equal(partForTab(1), 'costs')
  assert.ok(partFields('costs', 'costs').includes('property_type') && !partFields('details', 'costs').includes('property_type'))
  // Edit Cuna says so, the same way it tells partTodo(); Post your Cuna keeps the default.
  const edit = read('src/pages/EditListing.jsx'), post = read('src/pages/PostListing.jsx')
  assert.match(edit, /<ListingCheckup [^>]*\n?[^>]*typeTab=\{1\} \/>/)
  assert.match(edit, /typeIn: 'costs'/)
  assert.doesNotMatch(post, /typeTab=/)
  assert.match(read('src/components/ListingCheckup.jsx'), /checkupItems\(\{ form, photoCount, neighborhoodName, videoOk, tourOk, typeTab \}\)/)
})

test('Posting help names the parts the page has: no rule sends a poster to a step that is gone', () => {
  const rules = POSTING_RULES.join('\n')
  assert.doesNotMatch(rules, /Costs & Fees|Details step|Amenities step|Photos step|\bstep\b/)
  for (const p of partList(false)) assert.ok(rules.includes(p.label), p.label)
  const total = POSTING_RULES.find(r => /total due at signing/i.test(r))
  assert.match(total, /Fees and lease/)
  assert.match(total, /Your Cuna so far/)
  // Both places really show it.
  assert.match(read('src/components/post/Parts.jsx'), /<span>Total due at signing<\/span>/)
  assert.match(read('src/components/post/ListingSections.jsx'), /Total due at signing/)
})
