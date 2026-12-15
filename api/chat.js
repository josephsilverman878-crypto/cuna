// POST /api/chat  { messages: [{ role, content, context? }], listing_id? }
//
// Ask Cuna: the streaming chat route. The answer comes back as lines of
// JSON (one event per line; api/_chat.js lists them), so the browser can
// show it as it is written and stop it part-way.
//
// Switches (both must be 'true', server side):
//   AI_ENABLED       the kill switch for every AI feature
//   AI_CHAT_ENABLED  this route
// The browser has its own pair (VITE_AI_ENABLED, VITE_CHAT_ENABLED).
//
// Uses the same foundation as /api/ai: ANTHROPIC_API_KEY (server only), the
// daily usage allowance and global cap (ai_begin), the usage log without
// content, the fair-housing scan. Production refuses to run without the
// service-role key, so the limits can never be skipped.
//
// POST /api/chat  { action: 'agent_contact', card, intent? }
//   The one other thing this route does (it lives here because Vercel Hobby
//   allows 12 functions): the renter tapped "Message agent" on a web link
//   card, and Cuna looks for that agent's published email address
//   (api/_chat-contact.js). Answers with plain JSON, sends nothing, and is
//   off unless OUTSIDE_MESSAGING_ENABLED and everything it needs are set.
//   intent 'availability' ("Ask if it's still available") only adds the
//   question the confirmation card opens with; the path is the same.
import Anthropic from '@anthropic-ai/sdk'
import { chatEnabled, UNAVAILABLE_MESSAGE, allowance, capFor, usageView } from './_ai-config.js'
import { getStore, identify, userClient, newRequestId } from './_ai-store.js'
import { runChat, CHAT_ERROR } from './_chat.js'
import { listingContext } from './_chat-tools.js'
import { findAgentContact } from './_chat-contact.js'
import { makeOutsideStore } from './_outside-store.js'
import { outsideNo } from './_outside.js'

let sharedClient = null
function chatClient(env) {
  if (!env.ANTHROPIC_API_KEY) return null
  // One retry, and a timeout just under the function's own 60 s limit.
  if (!sharedClient) sharedClient = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 1, timeout: 55_000 })
  return sharedClient
}

// 'poster' or 'renter' for a signed-in person, read with their own token
// (their own profile row, under RLS); null for a visitor.
async function roleOf(actor, env) {
  if (actor?.kind !== 'user' || !actor.token) return null
  const c = userClient(actor.token, env)
  if (!c) return null
  const { data } = await c.from('profiles').select('role').eq('id', actor.userId).maybeSingle()
  return data?.role === 'poster' ? 'poster' : 'renter'
}

export default async function handler(req, res) {
  const env = process.env
  res.setHeader('Cache-Control', 'no-store, no-transform')
  if (req.method !== 'POST') return res.status(405).json({ ok: false, reason: 'method' })
  if (!chatEnabled(env)) return res.status(200).json({ ok: false, reason: 'disabled', message: UNAVAILABLE_MESSAGE })

  const client = chatClient(env)
  const store = getStore(env)
  if (!client || !store) {
    console.error('Chat not configured:', client ? '' : 'ANTHROPIC_API_KEY missing', store ? '' : 'service-role key missing')
    return res.status(200).json({ ok: false, reason: 'not_configured', message: UNAVAILABLE_MESSAGE })
  }

  if (req.body && typeof req.body === 'object' && req.body.action === 'agent_contact') {
    try {
      const actor = await identify(req, env)
      const ctx = { env, client, store, outside: makeOutsideStore(env), actor, role: await roleOf(actor, env), requestId: newRequestId() }
      return res.status(200).json(await findAgentContact(ctx, req.body.card, { intent: req.body.intent === 'availability' ? 'availability' : '' }))
    } catch (err) {
      console.error('Agent contact failed:', err?.code || err?.name || 'error', String(err?.message || '').slice(0, 160))
      return res.status(200).json(outsideNo('error'))
    }
  }

  const abort = new AbortController()
  let finished = false
  res.on('close', () => { if (!finished) abort.abort() })

  res.statusCode = 200
  res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8')
  res.setHeader('X-Accel-Buffering', 'no')
  const emit = (event) => { if (!res.writableEnded) res.write(JSON.stringify(event) + '\n') }

  let actor = null
  try {
    actor = await identify(req, env)
    const ctx = { env, client, store, actor, role: await roleOf(actor, env), requestId: newRequestId(), signal: abort.signal }
    ctx.listingContext = (id) => listingContext(ctx, id).catch(() => null)
    const body = req.body && typeof req.body === 'object' ? req.body : {}
    await runChat(ctx, body, emit)
  } catch (err) {
    // Only our own code's errors carry a message here; a provider error is
    // handled inside runChat, so no request text can reach the log.
    console.error('Chat handler failed:', err?.code || err?.name || 'error', err?.status ? '' : String(err?.message || '').slice(0, 160))
    emit({ t: 'error', message: CHAT_ERROR })
  }
  // The person's updated usage, as a percentage only, so the bar moves.
  try {
    if (actor) {
      const a = allowance(env)
      const s = await store.spent(actor)
      emit({ t: 'usage', usage: usageView({ spent: s.actor, cap: capFor(actor, env), globalSpent: s.global, globalCap: a.global }) })
    }
  } catch { /* the bar keeps its last value */ }
  finished = true
  res.end()
}
