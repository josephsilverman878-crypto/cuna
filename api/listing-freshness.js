// The Yes and No links in the "Is this still available?" email.
//
//   GET  /api/listing-freshness?l=<listing>&a=yes|no&d=<asked>&t=<signature>
//        shows a page that sends the answer by itself (one tap for a person).
//        A mail scanner that merely opens links does not run the page, so it
//        cannot answer for the poster.
//   POST the same address: records the answer.
//
// The signature covers the listing, the answer and the time of the question,
// and expires after 30 days. No sign-in: the link is the proof, and all it
// can do is confirm a listing or set it Off-market (never delete or edit).
// Off unless LISTING_FRESHNESS_ENABLED=true.

import { answer, checkAnswer, freshnessOn, makeStore } from './_freshness.js'
import { baseUrl, esc } from './_links.js'

function page(res, status, title, body) {
  res.statusCode = status
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)} · Cuna</title></head>
<body style="margin:0;background:#F5F0E8;font-family:Arial,sans-serif;color:#2C2420">
<div style="max-width:440px;margin:0 auto;padding:56px 24px;text-align:center">
<p style="font-size:28px;font-family:Georgia,serif;color:#C4714A;margin:0 0 24px">Cuna</p>
<h1 style="font-size:22px;margin:0 0 12px">${esc(title)}</h1>
${body}
</div></body></html>`)
}
const p = (text) => `<p style="line-height:1.6;color:#6B5E57">${text}</p>`
const dashboard = () => `<p><a href="${esc(baseUrl())}/dashboard" style="display:inline-block;margin-top:8px;background:#C4714A;color:#fff;border-radius:10px;padding:12px 24px;font-weight:bold;text-decoration:none">Open my dashboard</a></p>`

const RESULT = {
  confirmed: ['Thanks, your listing stays up', 'We will ask again in 14 days.'],
  reactivated: ['Your listing is back up', 'Renters can see it in search again. We will ask again in 14 days.'],
  relist: ['This listing is not active', 'To show it to renters again, change its status from your dashboard.'],
  taken_down: ['Your listing is now Off-market', 'Renters no longer see it in search. Nothing was deleted, and you can put it back from your dashboard.'],
  already_down: ['This listing is already off the market', 'Nothing changed.'],
  gone: ['This listing no longer exists', 'Nothing changed.'],
}

export default async function handler(req, res) {
  if (!freshnessOn()) return res.status(404).json({ error: 'Not found' })
  if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).end()
  const q = { l: String(req.query?.l || ''), a: String(req.query?.a || ''), d: String(req.query?.d || ''), t: String(req.query?.t || '') }
  if (!checkAnswer(q)) {
    return page(res, 400, 'This link has expired', p('Sign in to Cuna and set the listing status from your dashboard.') + dashboard())
  }

  if (req.method === 'GET') {
    const action = `/api/listing-freshness?l=${esc(q.l)}&amp;a=${esc(q.a)}&amp;d=${esc(q.d)}&amp;t=${esc(q.t)}`
    const label = q.a === 'yes' ? 'Yes, still available' : 'No, take it down'
    return page(res, 200, 'One moment', `
<form id="f" method="POST" action="${action}"><noscript>${p('Tap to confirm your answer.')}</noscript>
<button type="submit" style="margin-top:12px;background:#C4714A;color:#fff;border:0;border-radius:10px;padding:12px 24px;font-size:15px;font-weight:bold;cursor:pointer">${label}</button></form>
<script>document.getElementById('f').submit()</script>`)
  }

  const store = makeStore()
  if (!store) return page(res, 503, 'Not available right now', p('Please try again later, or set the listing status from your dashboard.') + dashboard())
  try {
    const state = await answer({ listingId: q.l, answer: q.a }, { store })
    const [title, text] = RESULT[state] || RESULT.gone
    return page(res, 200, title, p(text) + dashboard())
  } catch (err) {
    console.error('Freshness answer failed:', err.message)
    return page(res, 500, 'That did not work', p('Please try again, or set the listing status from your dashboard.') + dashboard())
  }
}
