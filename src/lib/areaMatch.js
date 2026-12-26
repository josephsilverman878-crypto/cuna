// The ONE matcher for neighborhood type-ahead (the header's quick search,
// and any other box where a person types a place name). Pure, no imports,
// so it runs under plain Node (tests/design-shared-a.test.mjs).
//
// One file on purpose: a second matcher would rank the same names in a
// different order somewhere else. Add an option here instead; the defaults
// and the order rule stay as they are.

// What a name or a typed text is compared as: lower case, accents removed,
// every run of anything that is not a letter or a digit turned into one
// space, trimmed. 'Bedford-Stuyvesant' -> 'bedford stuyvesant'.
export function foldText(s) {
  return String(s ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

// The rows of `list` ({ id, slug, name, borough }, anything else passes
// through) whose name matches what was typed. The same row objects come
// back, at most `limit`, in this order:
//   1. names that START with the text          'park' -> Park Slope
//   2. names where a later WORD starts with it 'park' -> Sunset Park
//   3. names that contain it anywhere          'ark'  -> Park Slope
// Inside each group the order of `list` is kept. Nothing typed, or a list
// that is not a list, gives []. A row without a name is skipped.
//
// { boroughs: true } also offers whole boroughs, FIRST: every borough the
// list holds whose name starts with the text ('bro' or 'all bro' ->
// 'All Brooklyn'), in the order the boroughs first appear in the list, as
//   { id: 'boro:brooklyn', slug: 'brooklyn', name: 'All Brooklyn',
//     borough: 'Brooklyn', whole: true, ids: [every neighborhood id in it] }
// They count toward `limit`. Without the option the answer is what it
// always was.
export function findAreas(list, text, { limit = 8, boroughs = false } = {}) {
  if (!Array.isArray(list)) return []
  const q = foldText(text)
  if (!q) return []
  const wholes = []
  if (boroughs) {
    const seen = new Map()
    for (const row of list) {
      if (!row?.borough || row.id === undefined || row.id === null) continue
      if (row.kind && row.kind !== 'neighborhood') continue
      if (!seen.has(row.borough)) seen.set(row.borough, [])
      seen.get(row.borough).push(row.id)
    }
    for (const [borough, ids] of seen) {
      const name = 'All ' + borough
      if (!foldText(borough).startsWith(q) && !foldText(name).startsWith(q)) continue
      const slug = String(borough).trim().toLowerCase().replace(/\s+/g, '-')
      wholes.push({ id: 'boro:' + slug, slug, name, borough, whole: true, ids })
    }
  }
  const starts = []
  const words = []
  const holds = []
  for (const row of list) {
    const name = foldText(row?.name)
    if (!name) continue
    if (name.startsWith(q)) starts.push(row)
    else if (name.includes(' ' + q)) words.push(row)
    else if (name.includes(q)) holds.push(row)
  }
  const max = Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : 0
  return [...wholes, ...starts, ...words, ...holds].slice(0, max)
}
