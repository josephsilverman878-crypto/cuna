// Reading more rows than one request gives.
//
// Supabase's API hands back at most 1,000 rows per request (the project's
// "Max rows" setting) and says nothing when it stops there: the 1,001st row
// is simply not in the answer. A list that must be complete, or a number
// worked out from rows, is then quietly wrong. Three ways out, and every read
// that can grow picks one:
//   - a count is meant: ask the database for it ({ count: 'exact', head: true })
//   - every row is needed: readAll() below, one .range() page after another
//   - a page is meant: an explicit .limit(N) and words on the screen that say
//     "the first N" (cutNote() below)
//
// Pure: no Supabase import, no import.meta.env. The caller hands in the
// query, so this runs in the browser, in /api and under plain Node (tests).

// One request's worth. Never ask for more: the server would stop at its own
// limit and the page would look complete when it is not.
export const PAGE_ROWS = 1000

// Stops a runaway read. A caller that can meet it says what it does then
// (see `truncated`).
export const MAX_ROWS = 20000

// readAll(page, options) -> { data, error, truncated, count }
//
//   page(from, to)  builds ONE request for rows from..to (inclusive, the way
//                   .range() counts) and returns it. It MUST carry an ORDER
//                   BY that ends in a unique column, or two pages can hand
//                   back the same row and skip another. Ask for the total
//                   with { count: 'exact' } where you can: then the read
//                   ends when it has that many rows, however few the server
//                   gives per request. Without a count it ends at the first
//                   page that comes back short.
//   pageSize        rows per request (default and ceiling: PAGE_ROWS)
//   maxRows         give up here; `truncated` is then true
//   until(rows)     optional. Called after each page with everything read so
//                   far; answer true to stop early ("I have what I need").
//                   An early stop is not a truncation.
//
// Never throws for a failed request: the answer is { data: null, error },
// the shape Supabase gives, so a caller's existing error branch still works.
// Rows already read are NOT returned with an error. Half a list that looks
// whole is the thing this file exists to prevent.
export async function readAll(page, { pageSize = PAGE_ROWS, maxRows = MAX_ROWS, until } = {}) {
  const size = Math.max(1, Math.min(PAGE_ROWS, Math.floor(pageSize) || PAGE_ROWS))
  const ceiling = Math.max(1, Math.floor(maxRows) || MAX_ROWS)
  const all = []
  let total = null
  for (;;) {
    const from = all.length
    const to = Math.min(from + size, ceiling) - 1
    let out
    try {
      out = await page(from, to)
    } catch (error) {
      return { data: null, error, truncated: false, count: null }
    }
    if (!out || out.error) {
      return { data: null, error: out?.error || new Error('The read gave no answer.'), truncated: false, count: null }
    }
    const rows = Array.isArray(out.data) ? out.data : []
    if (Number.isFinite(out.count)) total = out.count
    all.push(...rows)
    if (rows.length === 0) break
    if (total !== null ? all.length >= total : rows.length < to - from + 1) break
    if (until && until(all)) return { data: all, error: null, truncated: false, count: total }
    if (all.length >= ceiling) return { data: all, error: null, truncated: true, count: total }
  }
  return { data: all, error: null, truncated: false, count: total }
}

// For a caller that hands on { data, error } only and so has nowhere to say
// "this is the first part": a read that met the ceiling becomes an error.
// Half a list that looks whole is never the answer.
export function whole(out, what = 'rows') {
  if (out && !out.error && out.truncated) {
    return { data: null, error: new Error(`Too many ${what} to read in one go.`), truncated: true, count: out.count ?? null }
  }
  return out
}

// Ids too many for one request (a long .in() list makes an address the
// server refuses, and an answer of one row per id is cut at 1,000 like any
// other). each(part) returns one request; the parts are asked one after the
// other and the rows joined. Same answer shape as readAll().
export const ID_CHUNK = 100

export async function readInChunks(ids, each, { chunk = ID_CHUNK } = {}) {
  const list = [...new Set((ids || []).filter(id => id !== null && id !== undefined && id !== ''))]
  const size = Math.max(1, Math.floor(chunk) || ID_CHUNK)
  const all = []
  for (let i = 0; i < list.length; i += size) {
    let out
    try {
      out = await each(list.slice(i, i + size))
    } catch (error) {
      return { data: null, error }
    }
    if (!out || out.error) return { data: null, error: out?.error || new Error('The read gave no answer.') }
    all.push(...(Array.isArray(out.data) ? out.data : []))
  }
  return { data: all, error: null }
}

// The newest N of a list that is shown oldest first (a conversation): asked
// newest first with a limit, then turned round. The other way (oldest first
// with a limit) keeps the first N and silently drops everything said since.
// `out` is what the request answered; `limit` is what it asked for.
// Returns { data, error, earlier } where `earlier` is true when there may be
// older rows that were not read.
export function newestFirstToOldest(out, limit) {
  if (!out || out.error) return { data: null, error: out?.error || new Error('The read gave no answer.'), earlier: false }
  const rows = Array.isArray(out.data) ? [...out.data].reverse() : []
  return { data: rows, error: null, earlier: rows.length >= limit }
}

// The words for a list that shows a page, not everything.
//   cutNote({ shown: 200, total: 1350, noun: 'agents' })
//     -> 'Showing the newest 200 of 1,350 agents.'
// '' when nothing was left out. `total` may be null when it is not known.
export function cutNote({ shown, total = null, noun = 'rows', order = 'newest' } = {}) {
  const n = Number(shown) || 0
  const t = Number.isFinite(total) ? Number(total) : null
  if (t !== null && t <= n) return ''
  const first = `Showing the ${order} ${n.toLocaleString('en-US')}`
  return t === null ? `${first} ${noun}.` : `${first} of ${t.toLocaleString('en-US')} ${noun}.`
}
