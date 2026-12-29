import React, { Suspense, useEffect, useState } from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter, Routes, Route, Navigate, useLocation, useSearchParams } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import { AuthProvider, useAuth } from './context/AuthContext'
import './index.css'

// The front page, Browse and the listing page are in the first download.
// Every other page arrives when it is opened, one download per group
// (src/routes/index.js). Don't import a page here directly unless a
// first-time visitor needs it at once.
import Landing from './pages/Landing'
import Feed from './pages/Feed'
import ListingDetail from './pages/ListingDetail'
import { aiFeature, CHAT_ENABLED } from './lib/ai'
import { ChatProvider } from './context/ChatContext'
import AskCunaLauncher from './components/chat/AskCunaLauncher'
import NotFound from './pages/NotFound'
import WrongAccount from './components/WrongAccount'
import {
  Login, Register, RegisterPro, ForgotPassword, ResetPassword, AuthCallback, ConfirmEmail,
  Profile, SwipeHistory, Alerts, CompleteProfile,
  PosterDashboard, PostListing, EditListing, Team, Demand, BulkUpload, GetVerified,
  Terms, Privacy, Admin, Inbox, AskCuna,
  ForBrokers, Help, WhatCunaDoes, Market, Neighborhoods, Neighborhood, Building, AgentPage,
  BrokeragePage,
  NeighborhoodGuide, Claim,
  PreviewIndex, HomeOptionA, HomeOptionB, HeaderOptionPage, PostOptionA, PostOptionB,
  preloadFor, preloadGroup,
} from './routes'
import { groupFor } from './lib/chunkLoad'
import ChunkBoundary, { RouteFallback } from './components/ChunkBoundary'
import { Button, EmptyState } from './components/ui'
import { safeNextPath } from './lib/safeNext'
import { takeInviteFromLocation } from './lib/inviteToken'
import AppShell from './components/shell/AppShell'
import OnboardingHost from './components/onboarding/OnboardingHost'
import { needsCompleteProfile, newToNyShows, REDIRECTS, ROUTES } from './lib/nav'
import InstallPrompt from './components/InstallPrompt'
import { VERIFY_ON } from './lib/verify'
import { PREVIEW_OPTIONS_ON } from './lib/previewOptions'

// The old neighborhood quiz is gone. What it kept in this browser (answers
// in progress, a "save after sign-in" note) is removed, as Privacy says.
try { for (const key of ['cuna_newtony_answers', 'cuna_newtony_pending_save']) localStorage.removeItem(key) } catch { /* storage blocked: nothing was kept */ }

// Start the download for this address's page group now, next to the
// sign-in check, so the two wait together and not one after the other.
preloadFor(window.location.pathname)

// True when this browser holds a Supabase sign-in (the auth token key).
function hasStoredSession() {
  try {
    for (let i = 0; i < localStorage.length; i++) if (/^sb-.*-auth-token/.test(localStorage.key(i) || '')) return true
  } catch { /* storage blocked: treat as signed out */ }
  return false
}

// What /new-to-ny draws, decided once from the build's flags.
const NEW_TO_NY = newToNyShows({ chat: CHAT_ENABLED, guide: aiFeature('guide') })

function ProtectedRoute({ children, role }) {
  const { user, profile, loading } = useAuth()
  const location = useLocation()
  if (loading) return <div className="center" style={{ height: '100dvh' }}><div className="spinner" /></div>
  // Signed out: go to sign-in and come back here afterwards (Login.jsx reads ?next=).
  if (!user) return <Navigate to={'/login?next=' + encodeURIComponent(location.pathname + location.search)} replace />
  // The other kind of account: say so, with one button home (WrongAccount).
  if (role && profile?.role && profile.role !== role) return <WrongAccount pageRole={role} />
  if (role && profile?.role !== role) return <Navigate to="/" replace />
  return children
}

// A signed-in person who opens a sign-up page goes on to where they were
// headed (?next=), not to the front door. This is also what carries someone
// on when sign-up signs them in at once.
function SignedInGoesOn() {
  const [params] = useSearchParams()
  return <Navigate to={safeNextPath(params.get('next'))} replace />
}

// /feed is Browse, and anyone can open it: a visitor looks around without an
// account, a renter gets the full page, a signed-in poster or admin can look
// but not save. An old link to the chat inside the feed (/feed?view=chat)
// goes to Ask Cuna's own page.
//
// Feed is mounted only once sign-in is known, and again (the key) when the
// person changes. It clears a search from the address and takes a remembered
// tap once, so a visitor's copy must never mount for a moment before the
// session loads and use up what the signed-in copy needs.
function FeedRoute() {
  const { user, loading } = useAuth()
  const location = useLocation()
  const [params] = useSearchParams()
  if (CHAT_ENABLED && params.get('view') === 'chat') return <Navigate to="/ask" replace />
  if (loading) return <div className="center" style={{ height: '100dvh' }}><div className="spinner" /></div>
  // A saved search belongs to an account: sign in, then come back to it.
  if (!user && params.get('saved')) return <Navigate to={'/login?next=' + encodeURIComponent(location.pathname + location.search)} replace />
  return <Feed key={user?.id || 'visitor'} />
}

// The profile could not be read (the database is waking up, or there is no
// connection). The account is still there, so this never asks for a role.
function AccountNotLoaded() {
  const { user, fetchProfile, signOut } = useAuth()
  const [busy, setBusy] = useState(false)
  async function retry() {
    setBusy(true)
    try { await fetchProfile(user.id) } finally { setBusy(false) }
  }
  return (
    <div role="alert" className="page-body">
      <EmptyState title="We could not load your account." text="Check your connection, then try again.">
        <Button loading={busy} onClick={retry}>Try again</Button>
        <Button variant="secondary" onClick={signOut}>Sign out</Button>
      </EmptyState>
    </div>
  )
}

function AppRoutes() {
  const { user, profile, loading, profileChecked, profileError } = useAuth()
  const location = useLocation()
  // A brokerage's invitation link (/register/pro#invite=...): the token is in
  // the fragment, which is never sent to a server. It is kept in this browser
  // until the person has an account to tie it to, and then taken out of the
  // address bar. It joins nothing by itself.
  useEffect(() => {
    let store = null
    try { store = window.localStorage } catch { /* private mode: nothing is kept */ }
    const took = takeInviteFromLocation(store, location)
    if (took.kept) window.history.replaceState(window.history.state, '', took.url)
  }, [location.hash]) // eslint-disable-line react-hooks/exhaustive-deps

  // A visitor with no stored sign-in gets the landing page at once, without
  // a spinner first, so it takes over from the pre-rendered page smoothly.
  if (loading && location.pathname === '/' && !hasStoredSession()) return <Landing />
  if (loading) return <div className="center" style={{ height: '100dvh' }}><div className="spinner" /></div>

  // Signed in with no profile row yet: finish the profile first, on every
  // page that is not public. The rule lives in src/lib/nav.js because the
  // app shell needs the same answer (no navigation while this shows).
  if (needsCompleteProfile({ user, profile, pathname: location.pathname })) {
    // Just signed in and the profile is still on its way: wait for it.
    if (!profileChecked) return <div className="center" style={{ height: '100dvh' }}><div className="spinner" /></div>
    if (profileError) return <AccountNotLoaded />
    return <ChunkBoundary resetKey={location.pathname}><Suspense fallback={<RouteFallback />}><CompleteProfile /></Suspense></ChunkBoundary>
  }

  // A page that is not in the first download shows the page skeleton while
  // it arrives, and a short message with a button if it cannot be fetched
  // (src/components/ChunkBoundary.jsx). The app shell stays where it is.
  return (
    <ChunkBoundary resetKey={location.pathname}>
    <Suspense fallback={<RouteFallback />}>
    <Routes>
      <Route path="/" element={
        user
          // A renter's home is Browse, with the chat on or off.
          ? (profile?.role === 'renter'
              ? <Navigate to="/feed" replace />
              : <Navigate to="/dashboard" replace />)
          : <Landing />
      } />
      {/* The full chat for a visitor (the landing page's composer sends here). */}
      <Route path="/ask" element={CHAT_ENABLED ? <AskCuna /> : <Navigate to="/new-to-ny" replace />} />
      <Route path="/for-brokers" element={<ForBrokers />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={user ? <SignedInGoesOn /> : <Register />} />
      {/* Signed in: a poster goes on, as on /register; a renter is told why this door is not theirs. */}
      <Route path="/register/pro" element={user ? (profile?.role === 'renter' ? <WrongAccount pageRole="poster" /> : <SignedInGoesOn />) : <RegisterPro />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/auth/callback" element={<AuthCallback />} />
      <Route path="/auth/confirm" element={<ConfirmEmail />} />
      <Route path="/terms" element={<Terms />} />
      <Route path="/listing/:id" element={<ListingDetail />} />
      <Route path="/agent/:id" element={<AgentPage />} />
      <Route path="/brokerage/:id" element={<BrokeragePage />} />
      <Route path="/building/:bbl" element={<Building />} />
      <Route path="/help" element={<Help />} />
      <Route path="/what-cuna-does" element={<WhatCunaDoes />} />
      {/* "Add your photos", from a lead email. "Page not found" unless VITE_OUTSIDE_CLAIM_ENABLED is on. */}
      <Route path={ROUTES.claim} element={<Claim />} />
      <Route path="/market" element={<Market />} />
      <Route path="/neighborhoods" element={<Neighborhoods />} />
      <Route path="/neighborhoods/:slug" element={<Neighborhood />} />
      <Route path="/privacy" element={<Privacy />} />
      {/* Ask Cuna when the chat is on; the older guide when only that is on; otherwise the neighborhoods page (newToNyShows). */}
      <Route path="/new-to-ny" element={NEW_TO_NY === 'chat' ? <AskCuna mode="neighborhoods" /> : NEW_TO_NY === 'guide' ? <NeighborhoodGuide /> : <Navigate to={ROUTES.neighborhoods} replace />} />
      {/* Old addresses: /leads, /messages, /application, the old quiz pages, /swipe, /matches (REDIRECTS in src/lib/nav.js). */}
      {REDIRECTS.map(r => <Route key={r.from} path={r.from} element={<Navigate to={r.to} replace />} />)}

      {/* Open to everyone: browsing needs no account (see FeedRoute). */}
      <Route path="/feed" element={<FeedRoute />} />
      <Route path="/history" element={
        <ProtectedRoute role="renter"><SwipeHistory /></ProtectedRoute>
      } />
      <Route path="/profile" element={
        <ProtectedRoute><Profile /></ProtectedRoute>
      } />
      {/* A renter's alerts are the Updates section of the Inbox; old links and emails still land. */}
      <Route path="/alerts" element={
        <ProtectedRoute>{profile?.role === 'renter' ? <Navigate to="/inbox?tab=updates" replace /> : <Alerts />}</ProtectedRoute>
      } />
      <Route path="/admin" element={
        <ProtectedRoute><Admin /></ProtectedRoute>
      } />

      <Route path="/dashboard" element={
        <ProtectedRoute role="poster"><PosterDashboard /></ProtectedRoute>
      } />
      <Route path="/edit-listing/:id" element={
        <ProtectedRoute role="poster"><EditListing /></ProtectedRoute>
      } />
      <Route path="/post-listing" element={
        <ProtectedRoute role="poster"><PostListing /></ProtectedRoute>
      } />
      <Route path="/team" element={
        <ProtectedRoute role="poster"><Team /></ProtectedRoute>
      } />
      <Route path="/demand" element={
        <ProtectedRoute role="poster"><Demand /></ProtectedRoute>
      } />
      <Route path="/bulk" element={
        <ProtectedRoute role="poster"><BulkUpload /></ProtectedRoute>
      } />

      {/* Agent verification: with the flag off this path does not exist. */}
      {VERIFY_ON && <Route path="/get-verified" element={<ProtectedRoute role="poster"><GetVerified /></ProtectedRoute>} />}

      {/* Always routed: Inbox.jsx decides what to show (inboxSections in src/lib/nav.js). */}
      <Route path="/inbox" element={<ProtectedRoute><Inbox /></ProtectedRoute>} />
      <Route path="/inbox/:id" element={<ProtectedRoute><Inbox /></ProtectedRoute>} />

      {/* Options for review (Part 2). Open to everyone, signed in or not, and
          not on the live site's own addresses: there PREVIEW_OPTIONS_ON is
          false and these fall through to "Page not found" below. */}
      {PREVIEW_OPTIONS_ON && <Route path="/preview" element={<PreviewIndex />} />}
      {PREVIEW_OPTIONS_ON && <Route path="/preview/home-a" element={<HomeOptionA />} />}
      {PREVIEW_OPTIONS_ON && <Route path="/preview/home-b" element={<HomeOptionB />} />}
      {PREVIEW_OPTIONS_ON && <Route path="/preview/header" element={<HeaderOptionPage />} />}
      {PREVIEW_OPTIONS_ON && <Route path="/preview/post-a" element={<PostOptionA />} />}
      {PREVIEW_OPTIONS_ON && <Route path="/preview/post-b" element={<PostOptionB />} />}

      {/* The two file names the front page is served under. */}
      <Route path="/index.html" element={<Navigate to="/" replace />} />
      <Route path="/app.html" element={<Navigate to="/" replace />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
    </Suspense>
    </ChunkBoundary>
  )
}

function drawApp() {
  ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        {/* The look of a toast is the .toast class in src/styles/components.css. */}
        <Toaster position="top-center" toastOptions={{ className: 'toast' }} />
        <ChatProvider>
          <AppShell>
            <AppRoutes />
            <AskCunaLauncher />
            <OnboardingHost />
            <InstallPrompt />
          </AppShell>
        </ChatProvider>
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>
)
}

// A page that arrived pre-rendered (the guides: /for-brokers, the
// neighborhood pages) keeps its text on screen until its code is here, so
// the app takes over without a skeleton flashing in between.
const rootEl = document.getElementById('root')
const preGroup = rootEl && rootEl.children.length > 0 ? groupFor(window.location.pathname) : null
if (preGroup) preloadGroup(preGroup).then(drawApp)
else drawApp()
