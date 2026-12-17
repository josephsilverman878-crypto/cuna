import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useBack } from '../shell'

// Leaving a form with unsaved work asks first.
//
//   - closing the tab, reloading or typing another address: the browser's
//     own "Leave site?" question (its wording cannot be changed)
//   - a link inside Cuna (the sidebar, the tab bar, a link on the page) and
//     the back arrow in the page header: Cuna's own question, drawn by
//     FormShell as a ConfirmDialog
//
// The browser's own back button is not caught: the app uses BrowserRouter,
// which cannot hold a step back. Post listing keeps a draft, so what was
// typed is still there after that.
//
// Buttons that move on after a save call navigate() themselves and are never
// asked about.
export function useLeaveGuard(dirty, fallback) {
  const navigate = useNavigate()
  const goBack = useBack(fallback)
  const [pending, setPending] = useState(null)   // null | { back: true } | { to: '/path' }
  const dirtyRef = useRef(dirty)
  dirtyRef.current = dirty

  useEffect(() => {
    if (!dirty) return
    const warn = (e) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  useEffect(() => {
    function onClick(e) {
      if (!dirtyRef.current || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = e.target instanceof Element ? e.target.closest('a[href]') : null
      if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return
      let url
      try { url = new URL(a.href, window.location.href) } catch { return }
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return
      e.preventDefault()
      e.stopPropagation()
      setPending({ to: url.pathname + url.search + url.hash })
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [])

  const onBack = useCallback(() => {
    if (dirtyRef.current) setPending({ back: true })
    else goBack()
  }, [goBack])
  const stay = useCallback(() => setPending(null), [])
  const leave = useCallback(() => {
    const p = pending
    setPending(null)
    if (!p) return
    if (p.back) goBack()
    else navigate(p.to)
  }, [pending, goBack, navigate])

  return { asking: Boolean(pending), onBack, stay, leave }
}
