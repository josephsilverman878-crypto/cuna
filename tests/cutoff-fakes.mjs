// A stand-in for the Supabase client that behaves like the real API in the
// one way that matters here: it hands back at most `maxRows` rows per
// request (1,000 on Supabase) and says nothing when it stops there. The
// 1,001st row is simply not in the answer. Used by tests/listings-cutoffs
// and tests/growth-cutoffs. No network, no database.
//
//   const db = cappedDb({ tables: { listings: rows }, rpcs: { listing_stats: (args) => rows } })
//   db.calls            every request, in order: { table | rpc, from, to, limit, ids }
//   db.failOn(n)        the n-th request from now answers an error
// Options: maxRows (default 1000), maxIds (an .in() list longer than this is
// refused, the way an address that is too long is; default no limit).

export const SERVER_MAX_ROWS = 1000

const cmp = (a, b) => (a === b ? 0 : a === null || a === undefined ? 1 : b === null || b === undefined ? -1 : a < b ? -1 : 1)

export function cappedDb({ tables = {}, rpcs = {}, maxRows = SERVER_MAX_ROWS, maxIds = Infinity } = {}) {
  const calls = []
  let failAt = 0
  function builder(source, rowsOf) {
    const q = { filters: [], orders: [], from: null, to: null, limit: null, wantCount: false, head: false, single: false, tooManyIds: false }
    const api = {
      select(_columns, opts = {}) { if (opts.count) q.wantCount = true; if (opts.head) q.head = true; return api },
      eq(col, v) { q.filters.push(r => r[col] === v); return api },
      in(col, list) { if (list.length > maxIds) q.tooManyIds = true; q.ids = list.length; const set = new Set(list); q.filters.push(r => set.has(r[col])); return api },
      not(col, op, v) { if (op === 'is' && v === null) q.filters.push(r => r[col] !== null && r[col] !== undefined); return api },
      is(col, v) { q.filters.push(r => (r[col] ?? null) === v); return api },
      lte(col, v) { q.filters.push(r => r[col] <= v); return api },
      gte(col, v) { q.filters.push(r => r[col] >= v); return api },
      order(col, { ascending = true } = {}) { q.orders.push([col, ascending]); return api },
      range(from, to) { q.from = from; q.to = to; return api },
      limit(n) { q.limit = n; return api },
      maybeSingle() { q.single = true; return api },
      then(resolve, reject) { return run().then(resolve, reject) },
    }
    async function run() {
      calls.push({ ...source, from: q.from, to: q.to, limit: q.limit, ids: q.ids ?? null, ordered: q.orders.length > 0, counted: q.wantCount })
      if (failAt && --failAt === 0) return { data: null, error: { message: 'boom', code: 'XX000' }, count: null }
      if (q.tooManyIds) return { data: null, error: { message: 'URI too long', code: '414' }, count: null }
      let rows = rowsOf().filter(r => q.filters.every(f => f(r)))
      const total = rows.length
      if (q.orders.length) {
        rows = [...rows].sort((a, b) => {
          for (const [col, asc] of q.orders) { const c = cmp(a[col], b[col]); if (c) return asc ? c : -c }
          return 0
        })
      }
      if (q.from !== null) rows = rows.slice(q.from, q.to + 1)
      if (q.limit !== null) rows = rows.slice(0, q.limit)
      // The silent part.
      rows = rows.slice(0, maxRows)
      if (q.head) return { data: null, error: null, count: q.wantCount ? total : null }
      if (q.single) return { data: rows[0] || null, error: null, count: null }
      return { data: rows, error: null, count: q.wantCount ? total : null }
    }
    return api
  }
  return {
    calls,
    failOn(n) { failAt = n },
    from(table) { return builder({ table }, () => tables[table] || []) },
    rpc(name, args = {}, opts = {}) {
      const b = builder({ rpc: name, args }, () => (rpcs[name] ? rpcs[name](args) : []))
      if (opts.count) b.select('*', { count: opts.count })
      return b
    },
  }
}

// n rows with ids that sort the way they were made: id-00001, id-00002, ...
export const idOf = (i, prefix = 'id') => `${prefix}-${String(i).padStart(5, '0')}`
export const many = (n, make) => Array.from({ length: n }, (_, i) => make(i + 1))
// A time `i` minutes after a fixed start, so "newest" is the highest i.
export const minute = (i) => new Date(Date.UTC(2026, 0, 1) + i * 60000).toISOString()
