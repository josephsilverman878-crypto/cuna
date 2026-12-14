import { createContext, useCallback, useContext, useEffect, useRef, useSyncExternalStore } from 'react'

// What the app shell is showing right now, for the few components that need
// to know (the chat screen, the floating Ask Cuna button, page headers).
//   chrome     any shell navigation is showing (signed in, not a quiet page)
//   side       the desktop sidebar is showing (it holds the chat list)
//   tabs       the phone tab bar is showing
//   fab        the floating Ask Cuna button may show
//   quiet      a sign-in / sign-up page, or "finish your profile"
//   desktop    the window is 860px wide or more
//   collapsed  the sidebar is an icon rail
const NONE = { chrome: false, side: false, tabs: false, fab: true, quiet: false, desktop: false, collapsed: false, setPageBar: () => {} }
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

// The same, measured: put the returned ref on the bar itself and the shell
// follows its real height, also when it wraps to a second row.
//   const barRef = useBottomBarRef()
//   <div ref={barRef} className="bar-center" style={{ position: 'fixed', bottom: 0, ... }}>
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
