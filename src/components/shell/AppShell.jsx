import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { useChat } from '../../context/ChatContext'
import { CHAT_ENABLED } from '../../lib/ai'
import { shellMode, fabShows, pageBarHeight } from '../../lib/nav'
import { landingMeta } from '../../lib/landingContent'
import { ShellContext, useMediaQuery, DESKTOP_QUERY } from './ShellContext'
import TabBar from './TabBar'
import SideNav from './SideNav'
import TopBar from './TopBar'

// The app shell: mounted ONCE around the routes (src/main.jsx). A signed-in
// person gets the tab bar on a phone, and on a desktop the top bar (a
// renter) or the sidebar (a poster, an admin), on every page, public pages
// included, so no page is a dead end. A signed-out visitor gets the top bar
// on a desktop and the pages' own PublicHeader on a phone. Both of those are
// the one header: Rent and Buy beside the logo, the Ask Cuna bar, the
// account side (TopBar.jsx, PublicHeader.jsx). The quiet pages
// (sign in, sign up, password and email links, "finish your profile") get
// no shell navigation. The rule is shellMode() in src/lib/nav.js.
//
// It sets --shell-bottom-h, --shell-side-w, --shell-top-h and --page-bar-h
// on its wrapper (see src/styles/shell.css) and pads the page so nothing
// hides under a bar.
const COLLAPSE_KEY = 'cuna_sidenav_collapsed'
// How far the page has to scroll before a header with an Ask Cuna bar is out
// of view: the desktop top bar is one row, the phone visitor header two.
const HEADER_GONE = { desktop: 64, phone: 128 }

function readCollapsed() {
  try { return localStorage.getItem(COLLAPSE_KEY) === '1' } catch { return false }
}

export default function AppShell({ children }) {
  const { user, profile, loading } = useAuth()
  const chat = useChat()
  const { pathname } = useLocation()
  const desktop = useMediaQuery(DESKTOP_QUERY)
  const [collapsed, setCollapsed] = useState(readCollapsed)
  const [ownBar, setOwnBar] = useState(null)   // a page's own bottom bar height, when it says so
  const [rowAsk, setRowAskOn] = useState(false) // the phone visitor header's Ask Cuna row is drawn
  const [scrolled, setScrolled] = useState(false)

  // A new page starts with the site's own tab title, so the last page's
  // title never sticks. A layout effect runs before the pages' own effects,
  // so a page that sets its title still wins. Not on first load: the title
  // the page arrived with is already right.
  const firstPage = useRef(true)
  useLayoutEffect(() => {
    if (firstPage.current) { firstPage.current = false; return }
    document.title = landingMeta(CHAT_ENABLED).title
    // The page this tab arrived on named itself as the address to share
    // (the static files' canonical link and og:url). After a move inside
    // the app that is another page's address, so it goes; a phone's Share
    // sheet then uses the address in the bar.
    document.querySelector('link[rel="canonical"]')?.remove()
    document.querySelector('meta[property="og:url"]')?.remove()
  }, [pathname])

  const mode = shellMode({
    user, profile, loading, pathname, desktop,
    chat: CHAT_ENABLED, inlineChat: Boolean(chat?.inline),
  })
  const toggle = useCallback(() => {
    setCollapsed(c => {
      try { localStorage.setItem(COLLAPSE_KEY, c ? '0' : '1') } catch { /* private mode: not remembered */ }
      return !c
    })
  }, [])
  const setPageBar = useCallback((px) => setOwnBar(px), [])
  const setRowAsk = useCallback((on) => setRowAskOn(Boolean(on)), [])

  // A header's Ask Cuna bar scrolls away with the page. Only then does the
  // floating button show (fabShows), so the two are never on screen together
  // and Ask Cuna is still one press away far down a page. Watched only while
  // such a header is there.
  const watch = mode.fabLater || (mode.fab && rowAsk)
  useEffect(() => {
    if (!watch) { setScrolled(false); return }
    const limit = desktop ? HEADER_GONE.desktop : HEADER_GONE.phone
    const read = () => setScrolled(window.scrollY > limit)
    read()
    window.addEventListener('scroll', read, { passive: true })
    return () => window.removeEventListener('scroll', read)
  }, [watch, desktop, pathname])
  const fab = fabShows(mode, { rowAsk, scrolled })

  const ctx = useMemo(() => ({
    chrome: mode.chrome, side: mode.side, top: mode.top, tabs: mode.tabs, fab, quiet: mode.quiet,
    desktop, collapsed: mode.side && collapsed, setPageBar, setRowAsk,
  }), [mode.chrome, mode.side, mode.top, mode.tabs, fab, mode.quiet, desktop, collapsed, setPageBar, setRowAsk])

  const pageBar = ownBar ?? pageBarHeight(pathname)
  // On a phone the floating Ask Cuna button lies over the bottom right
  // corner of the page: the page's last lines get room under them (shell.css).
  const fabOver = mode.fab && !desktop && Boolean(chat?.enabled) && !chat?.panelOpen
  const cls = ['app-shell', mode.side && 'app-shell--side', mode.top && 'app-shell--top', mode.tabs && 'app-shell--tabs', fabOver && 'app-shell--fab', mode.side && collapsed && 'is-collapsed']
    .filter(Boolean).join(' ')

  return (
    <ShellContext.Provider value={ctx}>
      <div className={cls} style={{ '--page-bar-h': pageBar + 'px' }}>
        {(mode.chrome || mode.top) && <a className="skip-link" href="#main">Skip to the page</a>}
        {mode.side && <SideNav collapsed={collapsed} onToggle={toggle} />}
        {mode.top && <TopBar />}
        <div className="app-main" id="main" tabIndex={-1}>{children}</div>
        {mode.tabs && <TabBar />}
      </div>
    </ShellContext.Provider>
  )
}
