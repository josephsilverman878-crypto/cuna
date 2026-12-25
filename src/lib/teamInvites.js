import { supabase } from './supabase'
import {
  createTeamCaller, cleanRequests, cleanInviteToken, shownListingAgents,
  keptInvite, forgetInvite, forgetAfterClaim, inviteTokenFromHash,
} from './teamRules.js'

// Brokerage invitations, the principal broker role and listing agents
// (70-brokerage-invites-colisting.sql). Every read and write is a database
// function; the three tables have no grant for the browser.
//
// There is no flag. Until script 70 is applied the functions do not exist:
// the first call that is told so remembers it (for this page load, and for
// ten minutes in this tab), every later call answers "not there" without a
// request, and every caller shows the old screen or nothing. So the app
// works unchanged before the script, and picks it up by itself after.
//
// This file is the ONLY place in src/ that names a function of script 70.
// The rules and the words are in teamRules.js (pure, tested).

const tabStore = () => { try { return window.sessionStorage } catch { return null } }

// -> { data, error, missing }. `missing` true means script 70 is not there.
const call = createTeamCaller((fn, args) => supabase.rpc(fn, args), { storage: tabStore() })

// ---------------------------------------------------------------- the team

// The Team page in one answer, or { missing: true } before script 70 (the
// page then reads the old brokerage_team()). data is null for someone on no
// team: { brokerage_id, brokerage_name, is_principal, members, invites,
// principal_offer }.
export const teamV2 = () => call('brokerage_team_v2')

// -> data { invite_id, token, on_cuna, name }. The token comes back once.
export const inviteByEmail = (email) => call('brokerage_invite', { p_email: String(email || '').trim() })
export const inviteNewLink = (inviteId) => call('brokerage_invite_relink', { p_invite: inviteId })
export const cancelInvite = (inviteId) => call('brokerage_invite_cancel', { p_invite: inviteId })
// The team owner says whether the account that opened a link made for another
// address is the person they meant. -> 'confirmed' or 'refused'.
export const confirmInvite = (inviteId, ok) => call('brokerage_invite_confirm', { p_invite: inviteId, p_ok: Boolean(ok) })
export const answerInvite = (inviteId, accept) => call('brokerage_invite_respond', { p_invite: inviteId, p_accept: Boolean(accept) })
export const leaveTeam = () => call('brokerage_leave')

export const offerPrincipal = (memberId) => call('brokerage_principal_offer', { p_member: memberId })
export const cancelPrincipalOffer = () => call('brokerage_principal_cancel')
export const answerPrincipalOffer = (offerId, accept) => call('brokerage_principal_respond', { p_offer: offerId, p_accept: Boolean(accept) })

// ---------------------------------------------------------------- what is waiting for me

// Invitations, offers of the principal broker role and listing-agent
// requests for the signed-in agent or owner account. Always the four lists.
export async function myTeamRequests() {
  const res = await call('my_team_requests')
  return { ...res, data: cleanRequests(res.data) }
}

// ---------------------------------------------------------------- the invite link

// What a sign-up page may say about a link: { brokerage_name, invited_by }
// or null. Works signed out.
export async function peekInvite(token) {
  const t = cleanInviteToken(token)
  if (!t) return { data: null, error: null, missing: false }
  return call('brokerage_invite_peek', { p_token: t })
}

const localStore = () => { try { return window.localStorage } catch { return null } }

// The token is put there by src/main.jsx when a link is opened (inviteToken.js).
export const pendingInviteToken = () => keptInvite(localStore())
// For the sign-up page, which draws before src/main.jsx has kept the token
// (a page's own effect runs first): the kept token, else the one still in
// the address bar's fragment.
export function inviteTokenHere() {
  let hash = ''
  try { hash = window.location.hash } catch { /* no window */ }
  return pendingInviteToken() || inviteTokenFromHash(hash)
}
export const forgetInviteToken = () => forgetInvite(localStore())

// A signed-in agent or owner account ties a kept link to itself, so the
// invitation shows under "Needs attention". It joins nothing. -> the
// database's word (ok, confirm, gone, taken, own, renter), or '' when nothing was kept
// or the call could not be made (the token is then kept for next time).
export async function claimKeptInvite() {
  const t = pendingInviteToken()
  if (!t) return ''
  const { data, error } = await call('brokerage_invite_claim', { p_token: t })
  if (error) return ''
  if (forgetAfterClaim(data)) forgetInviteToken()
  return typeof data === 'string' ? data : ''
}

// ---------------------------------------------------------------- listing agents

// Edit listing, the poster only: { max, on_team, agents, choices } or null.
export const listingAgentsManage = (listingId) => call('listing_agents_manage', { p_listing: listingId })
export const addListingAgent = (listingId, agentId) => call('listing_agent_add', { p_listing: listingId, p_agent: agentId })
export const removeListingAgent = (listingId, agentId) => call('listing_agent_remove', { p_listing: listingId, p_agent: agentId })
export const answerListingAgent = (listingId, accept) => call('listing_agent_respond', { p_listing: listingId, p_accept: Boolean(accept) })

// The listing page: the ACCEPTED listing agents of one listing, [{ agent_id,
// name }]. [] before script 70, on any error, and for a listing with none.
// Works signed out.
export async function listingAgentsShown(listingId, posterId) {
  if (!listingId) return []
  const { data, error } = await call('listing_agents_public', { p_ids: [listingId] })
  if (error) return []
  return shownListingAgents(data, { listingId, posterId })
}

// The agent page: live homes this person is an accepted listing agent on,
// in the shape of agent_public()'s active_listings. [] before script 70.
export async function agentCoListings(agentId) {
  if (!agentId) return []
  const { data, error } = await call('agent_colistings', { p_id: agentId })
  return error || !Array.isArray(data) ? [] : data
}
