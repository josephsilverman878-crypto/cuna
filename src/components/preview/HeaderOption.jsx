import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { ArrowUp, Menu as MenuIcon, MessageCircle, User } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useChat } from '../../context/ChatContext'
import { ROUTES, authLinks, homePath } from '../../lib/nav'
import { searchHref } from '../../lib/landingContent'
import { OTHER_SITES_BUSY } from '../../lib/searchFilters'
import { IconButton, Menu } from '../ui'
import { SignInLink, useMediaQuery, useShell } from '../shell'
import QuickSearch from '../shell/QuickSearch'
import '../../styles/preview/header.css'

// AN OPTION FOR REVIEW, drawn only at /preview/header. It is not the live
// header (that is shell/TopBar.jsx and shell/PublicHeader.jsx) and nothing
// on the live site imports it.
//
// What it is: the logo on the far left; "Rent" and "Buy" as the main links,
// then Neighborhoods; in the middle one bar that asks Cuna a question; on
// the right Sign in (the person icon) and Sign up, or a signed-in person's
// Saved, Inbox and Profile.
//
// Rent and Buy open Browse with the search in the address, written by the
// one function the front page uses (searchHref in src/lib/landingContent.js;
// Browse reads it with searchFromParams in src/lib/searchFilters.js):
//   /feed?type=rent   and   /feed?type=sale
//
// The bar is not a second chat path. Return does what every other way into
// Ask Cuna does (Neighborhood.jsx, Landing.jsx, Feed.jsx): the words go into
// the shared conversation with chat.send(), then /ask opens. With the chat
// switched off there is no /ask, so the bar is the existing quick search
// (shell/QuickSearch.jsx: an address or a neighborhood), unchanged.
//
// When the header is narrow it folds, and the two things it is about stay
// on show: the logo with Rent and Buy beside it, one menu (Neighborhoods and
// the account links), and the Ask Cuna bar as its own row under them,
// always open. "Narrow" goes by the room the header really has: under 900px
// of window, or under 1180px when the desktop sidebar (a poster, an admin)
// takes its 272px from the side.
export const HEADER_OPTION_COPY = {
  rent: 'Rent',
  buy: 'Buy',
  neighborhoods: 'Neighborhoods',
  askLabel: 'Ask Cuna a question',
  // The long example needs a long bar; anywhere tighter gets the short one,
  // so the words are never cut off mid-sentence.
  askPlaceholder: 'Ask Cuna: 2 beds near a park under $4,000',
  askPlaceholderShort: 'Ask Cuna anything',
  askSend: 'Ask Cuna',
  menu: 'Menu',
  signIn: 'Sign in',
  signUp: 'Sign up',
  saved: 'Saved',
  inbox: 'Inbox',
  profile: 'Profile',
}
const COPY = HEADER_OPTION_COPY

// Rent and Buy are always on show; Neighborhoods moves into the menu when the header is narrow.
export const HEADER_OPTION_LINKS = [
  { key: 'rent', label: COPY.rent, to: searchHref({ type: 'rent' }) },
  { key: 'buy', label: COPY.buy, to: searchHref({ type: 'sale' }) },
  { key: 'neighborhoods', label: COPY.neighborhoods, to: ROUTES.neighborhoods },
]

// Which main link is the page being shown. Browse is Buy when the address
// says type=sale, otherwise Rent.
function litKey(pathname, search) {
  if (pathname === ROUTES.neighborhoods || pathname.startsWith(ROUTES.neighborhoods + '/')) return 'neighborhoods'
  if (pathname !== ROUTES.browse) return null
  return new URLSearchParams(search).get('type') === 'sale' ? 'buy' : 'rent'
}

// The Ask Cuna bar. One form, one field with a name a screen reader says.
function AskBar({ chat, roomy = false }) {
  const navigate = useNavigate()
  const [text, setText] = useState('')

  function onSubmit(e) {
    e.preventDefault()
    const words = text.trim()
    // Nothing typed: Ask Cuna opens, empty.
    if (!words) { navigate(ROUTES.ask); return }
    // Cuna is in the middle of an answer: the words stay in the box.
    if (chat.busy) { toast(OTHER_SITES_BUSY); return }
    chat.send(words)
    setText('')
    navigate(ROUTES.ask)
  }

  return (
    <form role="search" className="pvt-ask" onSubmit={onSubmit}>
      <MessageCircle className="pvt-ask-mark" size={18} aria-hidden="true" />
      <input
        type="text" className="pvt-ask-input" autoComplete="off" enterKeyHint="send" maxLength={500}
        aria-label={COPY.askLabel} placeholder={roomy ? COPY.askPlaceholder : COPY.askPlaceholderShort}
        value={text} onChange={(e) => setText(e.target.value)}
      />
      <IconButton primary size="sm" type="submit" className="pvt-ask-send" label={COPY.askSend} icon={ArrowUp} />
    </form>
  )
}

export default function HeaderOption() {
  const { user, profile } = useAuth()
  const chat = useChat()
  const navigate = useNavigate()
  const { pathname, search } = useLocation()
  // The sidebar takes its width out of the page, so the header needs a wider window to unfold.
  const { side } = useShell()
  const wide = useMediaQuery(side ? '(min-width: 1180px)' : '(min-width: 900px)')
  const roomy = useMediaQuery(side ? '(min-width: 1500px)' : '(min-width: 1200px)')

  const chatOn = Boolean(chat?.enabled)
  const signedIn = Boolean(user && profile)
  const renter = profile?.role === 'renter'
  const auth = authLinks(pathname, search)
  const lit = litKey(pathname, search)

  // Narrow: Rent and Buy stay in the bar, so the menu holds the rest.
  const shown = wide ? HEADER_OPTION_LINKS : HEADER_OPTION_LINKS.filter(l => l.key !== 'neighborhoods')
  const menuItems = [
    ...HEADER_OPTION_LINKS.filter(l => !shown.includes(l)).map(l => ({ key: l.key, label: l.label, onSelect: () => navigate(l.to) })),
    { separator: true, key: 'sep' },
    ...(signedIn
      ? [
          renter && { key: 'saved', label: COPY.saved, onSelect: () => navigate(ROUTES.saved) },
          { key: 'inbox', label: COPY.inbox, onSelect: () => navigate(ROUTES.inbox) },
          { key: 'profile', label: COPY.profile, onSelect: () => navigate(ROUTES.profile) },
        ]
      : [
          { key: 'signin', label: COPY.signIn, icon: User, onSelect: () => navigate(auth.login) },
          { key: 'signup', label: COPY.signUp, onSelect: () => navigate(auth.register) },
        ]),
  ]

  return (
    <header className="pvt-head">
      <div className="pvt-bar">
        <Link to={homePath(profile?.role)} className="ck-logo pvt-logo" aria-label="Cuna, home">cuna</Link>

        <nav className="pvt-links" aria-label="Main">
          {shown.map(l => (
            <Link key={l.key} to={l.to} className={'pvt-link' + (l.key === 'neighborhoods' ? ' pvt-link-quiet' : '')} aria-current={lit === l.key ? 'page' : undefined}>{l.label}</Link>
          ))}
        </nav>

        {wide && (
          <div className="pvt-mid">
            {chatOn ? <AskBar chat={chat} roomy={roomy} /> : <QuickSearch variant="bar" />}
          </div>
        )}

        <nav className="pvt-end" aria-label={signedIn ? 'Your places' : 'Account'}>
          {!wide && !chatOn && <QuickSearch variant="sheet" />}
          {wide && signedIn && (
            <>
              {renter && <Link className="pvt-link pvt-link-quiet" to={ROUTES.saved}>{COPY.saved}</Link>}
              <Link className="pvt-link pvt-link-quiet" to={ROUTES.inbox}>{COPY.inbox}</Link>
              <Link className="btn-icon pvt-profile" to={ROUTES.profile} aria-label={COPY.profile} title={COPY.profile}><User size={20} aria-hidden="true" /></Link>
            </>
          )}
          {wide && !signedIn && (
            <>
              <SignInLink to={auth.login} />
              <Link className="btn-secondary pvt-signup" to={auth.register}>{COPY.signUp}</Link>
            </>
          )}
          {!wide && <Menu label={COPY.menu} icon={MenuIcon} items={menuItems} />}
        </nav>
      </div>

      {/* Narrow: the Ask Cuna bar is its own row, always there, never behind a button. */}
      {!wide && chatOn && (
        <div className="pvt-row">
          <AskBar chat={chat} />
        </div>
      )}
    </header>
  )
}
