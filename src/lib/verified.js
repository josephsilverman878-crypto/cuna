import { useEffect, useState } from 'react'
import { supabase } from './supabase'

// The "Verified" badge on a Cuna listing. The database decides
// (listings_verified(), 53-growth.sql): the poster is approved, the listing
// is live, its address matched city records, and it has no open flag and no
// unresolved report. The browser only asks "which of these ids?".
//
// Badges that appear together are asked for in one call, and an answer is
// kept for the life of the page. If the call fails, nothing is verified:
// the badge is never shown on a guess. Web listings have no id here, so
// they can never get it.

const known = new Map()       // id -> boolean
const waiting = new Map()     // id -> [resolve]
let timer = null

async function flush() {
  timer = null
  const ids = [...waiting.keys()].slice(0, 200)
  if (ids.length === 0) return
  const resolvers = ids.map(id => [id, waiting.get(id)])
  ids.forEach(id => waiting.delete(id))
  if (waiting.size) timer = setTimeout(flush, 0)
  let verified = new Set()
  let failed = false
  try {
    const { data, error } = await supabase.rpc('listings_verified', { p_ids: ids })
    if (error) { failed = true; console.error('Verified check failed:', error.message) }
    else verified = new Set((data || []).map(row => (typeof row === 'string' ? row : row?.listings_verified || row?.id)))
  } catch (err) {
    failed = true
    console.error('Verified check failed:', err)
  }
  for (const [id, list] of resolvers) {
    const yes = verified.has(id)
    if (!failed) known.set(id, yes)
    list.forEach(resolve => resolve(yes))
  }
}

export function isVerifiedListing(id) {
  if (!id) return Promise.resolve(false)
  if (known.has(id)) return Promise.resolve(known.get(id))
  return new Promise(resolve => {
    if (!waiting.has(id)) waiting.set(id, [])
    waiting.get(id).push(resolve)
    if (!timer) timer = setTimeout(flush, 40)
  })
}

export function useVerifiedListing(id) {
  const [verified, setVerified] = useState(() => (id && known.get(id)) || false)
  useEffect(() => {
    let cancelled = false
    setVerified((id && known.get(id)) || false)
    isVerifiedListing(id).then(yes => { if (!cancelled) setVerified(yes) })
    return () => { cancelled = true }
  }, [id])
  return verified
}

export const VERIFIED_EXPLANATION = {
  title: 'Verified listing',
  points: [
    'Cuna approved the person who posted it, after checking their license or ownership.',
    'The address matched city records.',
    'It has no open flag and no unresolved report.',
  ],
  caution: 'Verified is not a guarantee. See a home in person before you pay anything, and never wire money to someone you have not met.',
}

export const VERIFIED_AGENT_EXPLANATION = {
  title: 'Verified by Cuna',
  points: [
    'Cuna checked this person before they could post: an agent\'s license against New York Department of State records, or an owner against the city\'s property records.',
    'A person at Cuna approved the account.',
  ],
  caution: 'Verified is not a guarantee. See a home in person before you pay anything, and never wire money to someone you have not met.',
}
