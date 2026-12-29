import { createContext, useCallback, useContext, useEffect, useRef, useSyncExternalStore } from 'react'
import { useLocation } from 'react-router-dom'

// What the app shell is showing right now, for the few components that need
// to know (the chat screen, the floating Ask Cuna button, page headers).
//   chrome     signed-in shell navigation is showing (not a quiet page)
//   side       the desktop sidebar is showing (a poster, an admin; it holds the chat list)
//   top        the desktop top bar is showing (a renter, or a signed-out
//              visitor: then PublicHeader draws nothing)
//   tabs       the phone tab bar is showing
//   fab        the floating Ask Cuna button shows now (fabShows() in
//              src/lib/nav.js: not while a header's Ask Cuna bar is in view)
//   quiet      a sign-in / sign-up page, or "finish your profile"
//   desktop    the window is 860px wide or more
//   collapsed  the sidebar is an icon rail
const NONE = { chrome: false, side: false, top: false, tabs: false, fab: true, quiet: false, desktop: false, collapsed: false, setPageBar: () => {}, setRowAsk: () => {} }
export const ShellContext = createContext(NONE)
export const useShell = () => useContext(ShellContext)

// A page with its own bar fixed along the bottom tells the shell how tall
// it is, so the floating Ask Cuna button sits above it. Pass 0 or nothing
// when the bar is not showing.
//   useBottomBar(72)
export function useBottomBar(height = 0) {
  const { setPageBar } = useShell()
  useEffect(() => {
    setPageBar(height || 0)
    return () => setPageBar(null)
  }, [height, setPageBar])
}

// The phone visitor header tells the shell while its Ask Cuna row is drawn,
// so the floating Ask Cuna button is not a second entry on the same screen.
export function useHeaderAsk(showing = false) {
  const { setRowAsk } = useShell()
  useEffect(() => {
    if (!showing) return
    setRowAsk(true)
    return () => setRowAsk(false)
  }, [showing, setRowAsk])
}

// The same, measured: put the returned ref on the bar itself and the shell
// follows its real height, also when it wraps to a second row.
//   const barRef = useBottomBarRef()
//   <div className="pl-bar" ref={barRef}>   (src/components/post/FormShell.jsx)
export function useBottomBarRef() {
  const { setPageBar } = useShell()
  const watcher = useRef(null)
  return useCallback((node) => {
    watcher.current?.disconnect()
    watcher.current = null
    if (!node) { setPageBar(null); return }
    const measure = () => setPageBar(Math.ceil(node.getBoundingClientRect().height))
    measure()
    if (typeof ResizeObserver !== 'undefined') {
      watcher.current = new ResizeObserver(measure)
      watcher.current.observe(node)
    }
  }, [setPageBar])
}

// The browser tab's title for a page: usePageTitle('Saved | Cuna'). The
// shell puts the site's own title back on every new path (AppShell.jsx), so
// this sets the page's again when the path changes under a page that stays
// (/inbox to /inbox/<id>). Nothing is set while `title` is empty.
export function usePageTitle(title) {
  const { pathname } = useLocation()
  useEffect(() => { if (title) document.title = title }, [title, pathname])
}

export const DESKTOP_QUERY = '(min-width: 860px)'

export function useMediaQuery(query) {
  return useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia(query)
      mq.addEventListener('change', onChange)
      return () => mq.removeEventListener('change', onChange)
    },
    () => window.matchMedia(query).matches,
    () => false,
  )
}
