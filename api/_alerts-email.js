// Builds the saved-listing summary email: subject, HTML and plain text.
// Pure: no env, no network. The footer links to Saved: emails follow
// the save itself, so unsaving a listing is how a renter stops them.
// A leading underscore keeps Vercel from exposing
// this file as a route. Used by api/alerts-digest.js and by the local sample
// renderer in cuna-security/tools (so a sample can be shown without sending).

import { esc } from './_links.js' // the one HTML escaper
import { ROUTES } from '../src/lib/nav.js'
// A line the database wrote still says "listing"; cunaWords() puts it right
// and never touches a saved search's name (it is inside quotation marks).
import { cunaWords } from '../src/lib/cunaWords.js'

const STATUS_LABEL = {
  active: 'Active', in_contract: 'In contract', rented: 'Rented',
  off_market: 'Off-market', delisted: 'De-listed',
}
const FIELD_ORDER = ['description', 'photos', 'media', 'amenities', 'pet policy', 'size', 'lease terms', 'address']
const KIND_ORDER = { status: 0, price: 1, available_date: 2, fees: 3, open_house: 4, details: 5 }


// One line per change. Several `details` rows on the same listing collapse
// into one line naming every field they covered (the database already keeps
// one such row per saver per listing per day; this is a second guard for the
// email). Other kinds keep their own sentence, oldest first.
export function linesForListing(rows) {
  const sorted = [...rows].sort((a, b) =>
    (KIND_ORDER[a.kind] ?? 9) - (KIND_ORDER[b.kind] ?? 9) || String(a.created_at).localeCompare(String(b.created_at)))
  const lines = []
  const fields = new Set()
  for (const r of sorted) {
    if (r.kind === 'details') {
      for (const f of (r.detail_fields || [])) fields.add(f)
      continue
    }
    lines.push(cunaWords(r.line || r.message))
  }
  if (fields.size) {
    const ordered = FIELD_ORDER.filter(f => fields.has(f)).concat([...fields].filter(f => !FIELD_ORDER.includes(f)))
    lines.push(`The agent or owner updated the details (${ordered.join(', ')})`)
  }
  return lines
}

// groups:  [{ listing: { id, address, neighborhood, city, status }, rows: [...] }]
//          changes to listings the renter saved
// matches: [{ listing: { id, address, neighborhood, city, status }, line }]
//          new listings that match one of the renter's saved searches
//          (only when SAVED_SEARCH_EMAILS_ENABLED=true; otherwise empty)
export function renderDigest({ name, groups, matches = [], base, savedUrl }) {
  savedUrl = savedUrl || `${base}${ROUTES.saved}`
  // The stop line for saved searches opens Saved on its Searches view.
  const searchesUrl = `${base}${ROUTES.savedSearches}`
  const first = (name || '').trim().split(/\s+/)[0]
  const hi = first ? `Hi ${first},` : 'Hi,'
  const count = groups.length
  const mcount = matches.length
  const subject = count === 0 && mcount > 0
    ? 'New Cunas for your saved searches'
    : 'Updates on Cunas you saved'
  const intro = count === 0 && mcount > 0
    ? (mcount === 1 ? 'A new Cuna matches one of your saved searches.' : `${mcount} new Cunas match your saved searches.`)
    : count === 1
      ? 'A Cuna you saved has changed.'
      : `${count} Cunas you saved have changed.`

  const blocksHtml = groups.map(({ listing, rows }) => {
    const link = `${base}/listing/${listing.id}`
    const where = [listing.neighborhood, listing.city].filter(Boolean).join(', ')
    const status = STATUS_LABEL[listing.status] || ''
    const sub = [where, status && status !== 'Active' ? status : ''].filter(Boolean).join(' · ')
    const items = linesForListing(rows).map(l => `<li style="margin:0 0 6px">${esc(l)}</li>`).join('')
    return `
      <div style="border:1px solid #E8DED2;border-radius:12px;padding:16px 18px;margin:0 0 14px">
        <p style="margin:0 0 2px;font-size:16px;font-weight:700"><a href="${link}" style="color:#2C2420;text-decoration:none">${esc(listing.address)}</a></p>
        ${sub ? `<p style="margin:0 0 10px;font-size:13px;color:#9B8E88">${esc(sub)}</p>` : '<div style="height:8px"></div>'}
        <ul style="padding-left:18px;margin:0 0 12px">${items}</ul>
        <a href="${link}" style="font-size:14px;color:#B44A36;font-weight:600">View Cuna</a>
      </div>`
  }).join('')

  const matchesHtml = mcount === 0 ? '' : `
      ${count > 0 ? '<p style="margin:22px 0 10px;font-size:15px;font-weight:700">New Cunas for your saved searches</p>' : ''}
      ${matches.map(({ listing, line }) => {
        const link = `${base}/listing/${listing.id}`
        const where = [listing.neighborhood, listing.city].filter(Boolean).join(', ')
        return `
      <div style="border:1px solid #E8DED2;border-radius:12px;padding:16px 18px;margin:0 0 14px">
        <p style="margin:0 0 2px;font-size:16px;font-weight:700"><a href="${link}" style="color:#2C2420;text-decoration:none">${esc(listing.address)}</a></p>
        ${where ? `<p style="margin:0 0 10px;font-size:13px;color:#9B8E88">${esc(where)}</p>` : '<div style="height:8px"></div>'}
        <p style="margin:0 0 12px;font-size:14px">${esc(cunaWords(line))}</p>
        <a href="${link}" style="font-size:14px;color:#B44A36;font-weight:600">View Cuna</a>
      </div>`
      }).join('')}`

  const footerStop = mcount > 0 && count === 0
    ? `You get these because you saved a search on Cuna. To stop them, delete the saved search in <a href="${searchesUrl}" style="color:#9B8E88">Saved</a>, under Searches.`
    : `You get these updates because you saved these Cunas. To stop updates for a Cuna, unsave it in <a href="${savedUrl}" style="color:#9B8E88">Saved</a>.${mcount > 0 ? ` To stop saved-search matches, delete the search in <a href="${searchesUrl}" style="color:#9B8E88">Saved</a>, under Searches.` : ''}`

  const html = `
    <div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#2C2420;line-height:1.5">
      <p style="font-size:20px;font-weight:700;color:#B44A36;margin:24px 0 8px">cuna</p>
      <p style="margin:0 0 6px">${esc(hi)}</p>
      <p style="margin:0 0 18px">${esc(intro)}</p>
      ${blocksHtml}
      ${matchesHtml}
      <p style="margin:18px 0 0;font-size:14px">
        <a href="${savedUrl}" style="color:#B44A36">Open Saved</a> to see everything you saved.
      </p>
      <p style="color:#9B8E88;font-size:12px;margin-top:28px;line-height:1.6">
        ${footerStop}<br>
        Cuna LLC · 433 Broadway, New York, NY 10013 · support@hellocuna.com
      </p>
    </div>`

  const text = [
    hi, '', intro, '',
    ...groups.flatMap(({ listing, rows }) => {
      const where = [listing.neighborhood, listing.city].filter(Boolean).join(', ')
      const status = STATUS_LABEL[listing.status] || ''
      const sub = [where, status && status !== 'Active' ? status : ''].filter(Boolean).join(' · ')
      return [
        listing.address + (sub ? ` (${sub})` : ''),
        ...linesForListing(rows).map(l => `  - ${l}`),
        `  ${base}/listing/${listing.id}`,
        '',
      ]
    }),
    ...(mcount > 0 ? [
      count > 0 ? 'New Cunas for your saved searches:' : '',
      ...matches.flatMap(({ listing, line }) => {
        const where = [listing.neighborhood, listing.city].filter(Boolean).join(', ')
        return [listing.address + (where ? ` (${where})` : ''), `  - ${cunaWords(line)}`, `  ${base}/listing/${listing.id}`, '']
      }),
    ].filter(l => l !== '') : []),
    `See everything you saved: ${savedUrl}`, '',
    ...(mcount > 0 && count === 0
      ? ['You get these because you saved a search on Cuna.', `To stop them, delete the saved search in Saved, under Searches: ${searchesUrl}`]
      : ['You get these updates because you saved these Cunas.', `To stop updates for a Cuna, unsave it in Saved: ${savedUrl}`,
         ...(mcount > 0 ? [`To stop saved-search matches, delete the search in Saved, under Searches: ${searchesUrl}`] : [])]),
    'Cuna LLC · 433 Broadway, New York, NY 10013 · support@hellocuna.com',
  ].join('\n')

  return { subject, html, text }
}
