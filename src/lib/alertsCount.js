import { useEffect, useState } from 'react'
import { getUnreadCount } from './notifications'

// The number of unread alerts (rows in `notifications`), shared by the
// sidebar and the Alerts page so they always agree. One count for the
// signed-in person; refreshed when asked and once a minute while the tab is
// in view. Reading only: marking as read stays in src/lib/notifications.js.

let count = 0
let loadedFor = null
const listeners = new Set()

function publish(next) {
  count = Math.max(0, next)
  listeners.forEach(fn => fn(count))
}

export async function refreshAlertsCount(userId) {
  if (!userId) return
  const { count: n, error } = await getUnreadCount(userId)
  if (error) { console.error('Unread alerts failed:', error); return }
  if (loadedFor === userId) publish(n)
}

// The Alerts page calls this after it marks rows read, so the sidebar
// changes at once without another query. Pass a number or a function.
export function setAlertsCount(next) {
  publish(typeof next === 'function' ? next(count) : next)
}

export function useAlertsCount(userId) {
  const [value, setValue] = useState(userId && loadedFor === userId ? count : 0)
  useEffect(() => {
    if (!userId) { setValue(0); return }
    listeners.add(setValue)
    if (loadedFor !== userId) { loadedFor = userId; count = 0 }
    setValue(count)
    refreshAlertsCount(userId)
    const timer = setInterval(() => { if (!document.hidden) refreshAlertsCount(userId) }, 60000)
    return () => { listeners.delete(setValue); clearInterval(timer) }
  }, [userId])
  return value
}
