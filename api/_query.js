// The public read-only routes the CDN keeps a copy of (/api/market,
// /api/recorded-sales). Nobody signs in to use them, so the only thing that
// stops a script from making Cuna do the same outside work over and over is
// that copy. The copy is filed under the whole address, though: one extra
// letter in the query string ("?borough=1&z=1", "?borough=1&") is a new
// address, a new copy, and the outside calls all over again.
//
// So these routes take ONE spelling of each question and refuse the rest:
//   readOnly()    GET and HEAD only. Anything else is never kept by the CDN.
//   exactQuery()  only the parameters named, each once, each matching its
//                 pattern, and nothing else in the query string: no second
//                 copy, no empty "?", no trailing "&", no percent-escapes.
// Nothing here logs. A leading underscore keeps Vercel from exposing this
// file as a route.

// False (and a 405 already answered) for anything but GET and HEAD.
// A request with no method at all is a test's stand-in and counts as GET.
export function readOnly(req, res) {
  const method = String(req?.method || 'GET').toUpperCase()
  if (method === 'GET' || method === 'HEAD') return true
  res.setHeader('Allow', 'GET, HEAD')
  res.status(405).json({ error: 'Method not allowed' })
  return false
}

// patterns: { name: RegExp }. A pattern must only let through characters that
// are written the same way in an address (digits, plain letters), because
// the spelling is compared letter for letter.
// Returns { ok: true, values } or { ok: false, problem }, where problem is
// the name of the parameter with a bad value, or 'unknown' for anything else
// that should not be there.
export function exactQuery(req, patterns) {
  const query = req?.query && typeof req.query === 'object' ? req.query : {}
  const values = {}
  for (const [name, value] of Object.entries(query)) {
    if (!Object.hasOwn(patterns, name)) return { ok: false, problem: 'unknown' }
    // The same parameter twice arrives as a list.
    if (typeof value !== 'string' || !patterns[name].test(value)) return { ok: false, problem: name }
    values[name] = value
  }
  // The address as it was really sent. Vercel hands it over as req.url; a
  // test that leaves it out is checked on the parsed values alone.
  if (typeof req?.url === 'string') {
    const at = req.url.indexOf('?')
    const sent = at < 0 ? '' : req.url.slice(at)
    const names = Object.keys(patterns).filter(name => Object.hasOwn(values, name))
    const exact = names.length ? '?' + names.map(name => `${name}=${values[name]}`).join('&') : ''
    if (sent !== exact) return { ok: false, problem: 'unknown' }
  }
  return { ok: true, values }
}
