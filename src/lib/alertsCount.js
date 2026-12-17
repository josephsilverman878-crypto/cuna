import { useEffect, useState } from 'react'
import { getUnreadCount } from './notifications'

// The number of unread updates (rows in `notifications`), shared by the tab
// bar, the sidebar, a renter's Inbox and a poster's Alerts page so they
// always agree. For a renter it is one of the three numbers added into the
// Inbox count (inboxCount() in src/lib/nav.js). One count for the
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

// The updates list calls this after it marks rows read, so the bars
// change at once without another query. Pass a number or a function.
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
