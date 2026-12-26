// The pages a first visit does not need, each loaded when it is opened.
//
// The front page, Browse and the listing page are in the first download
// (src/main.jsx imports them directly). Every other page lives in one of
// the group files in this folder and arrives as one download per GROUP, not
// per page: fewer files to fetch and to test, and the service worker keeps
// at most 40 saved files (ASSET_LIMIT in public/sw.js), so the number of
// files a build makes has to stay well under that.
//
// To add a page: export it from the group file it belongs to, add one line
// below, and if it has its own address add that address to GROUP_PATHS in
// src/lib/chunkLoad.js. Don't import a page from src/pages/ directly in
// main.jsx unless a first-time visitor needs it at once.
//
// A download that fails is handled by src/components/ChunkBoundary.jsx.
import { createElement, lazy } from 'react'
import { pick, withRetry, groupFor } from '../lib/chunkLoad'

export const groups = {
  signin: () => import('./signin'),
  account: () => import('./account'),
  poster: () => import('./poster'),
  legal: () => import('./legal'),
  guides: () => import('./guides'),
  chat: () => import('./chat'),
  inbox: () => import('../pages/Inbox'),
  admin: () => import('../pages/Admin'),
  // The options for review (/preview/...), routed only off the live site.
  preview: () => import('./preview'),
}

// A group file already fetched before the app first draws (preloadGroup(),
// used by main.jsx for a page that arrived pre-rendered) is drawn straight
// away, with no skeleton in between. Every other page is a plain lazy page.
const loaded = {}
export async function preloadGroup(group) {
  if (!groups[group]) return
  try { loaded[group] = await withRetry(groups[group]) } catch { /* the lazy page asks again */ }
}

const page = (group, name) => {
  const Lazy = lazy(pick(groups[group], name))
  function Page(props) {
    const ready = loaded[group]?.[name]
    return createElement(ready || Lazy, props)
  }
  Page.displayName = name
  return Page
}

export const Login = page('signin', 'Login')
export const Register = page('signin', 'Register')
export const RegisterPro = page('signin', 'RegisterPro')
export const ForgotPassword = page('signin', 'ForgotPassword')
export const ResetPassword = page('signin', 'ResetPassword')
export const AuthCallback = page('signin', 'AuthCallback')
export const ConfirmEmail = page('signin', 'ConfirmEmail')

export const Profile = page('account', 'Profile')
export const SwipeHistory = page('account', 'SwipeHistory')
export const Alerts = page('account', 'Alerts')
export const CompleteProfile = page('account', 'CompleteProfile')

export const PosterDashboard = page('poster', 'PosterDashboard')
export const PostListing = page('poster', 'PostListing')
export const EditListing = page('poster', 'EditListing')
export const Team = page('poster', 'Team')
export const Demand = page('poster', 'Demand')
export const BulkUpload = page('poster', 'BulkUpload')
export const GetVerified = page('poster', 'GetVerified')

export const Terms = page('legal', 'Terms')
export const Privacy = page('legal', 'Privacy')

export const ForBrokers = page('guides', 'ForBrokers')
export const Help = page('guides', 'Help')
export const WhatCunaDoes = page('guides', 'WhatCunaDoes')
export const Market = page('guides', 'Market')
export const Neighborhoods = page('guides', 'Neighborhoods')
export const Neighborhood = page('guides', 'Neighborhood')
export const Building = page('guides', 'Building')
export const AgentPage = page('guides', 'AgentPage')
export const BrokeragePage = page('guides', 'BrokeragePage')
export const NeighborhoodGuide = page('guides', 'NeighborhoodGuide')
export const Claim = page('guides', 'Claim')

export const AskCuna = page('chat', 'AskCuna')
export const ChatView = page('chat', 'ChatView')

export const PreviewIndex = page('preview', 'PreviewIndex')
export const HomeOptionA = page('preview', 'HomeOptionA')
export const HomeOptionB = page('preview', 'HomeOptionB')
export const HeaderOptionPage = page('preview', 'HeaderOptionPage')
export const PostOptionA = page('preview', 'PostOptionA')
export const PostOptionB = page('preview', 'PostOptionB')

export const Inbox = lazy(() => withRetry(groups.inbox))
export const Admin = lazy(() => withRetry(groups.admin))

// Starts the download for the page at `pathname`, if it is in a group. Safe
// to call for any address; a failure here is silent because the route asks
// again and that second failure is the one the person is told about.
export function preloadFor(pathname) {
  const name = groupFor(pathname)
  if (name) groups[name]().catch(() => {})
}
