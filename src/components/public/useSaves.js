import { useCallback, useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { useAuth } from '../../context/AuthContext'
import { getMySwipes, setLiked } from '../../lib/swipes'

// The heart on the listing cards of the public pages (agent, building,
// neighborhood, quiz results). Only a renter gets one: canSave is false for
// a visitor and for a poster, and the card then shows no heart.
//
// Reads and writes go through src/lib/swipes.js and nowhere else, and a
// save touches only `liked` (setLiked leaves `hidden` out on purpose).
//   const saves = useSaves()
//   <ListingCard saved={saves.savedIds.has(l.id)} onToggleSave={saves.canSave ? saves.toggle : undefined} />
export function useSaves() {
  const { user, profile } = useAuth()
  const canSave = Boolean(user?.id) && profile?.role === 'renter'
  const [savedIds, setSavedIds] = useState(() => new Set())
  const current = useRef(savedIds)
  current.current = savedIds
  const busy = useRef(new Set())

  useEffect(() => {
    if (!canSave) { setSavedIds(new Set()); return }
    let cancelled = false
    getMySwipes(user.id, 'listing_id, liked').then(({ data, error }) => {
      if (cancelled) return
      if (error) { console.error('Saved homes fetch failed:', error); return }
      setSavedIds(new Set((data || []).filter(r => r.liked).map(r => r.listing_id)))
    })
    return () => { cancelled = true }
  }, [canSave, user?.id])

  const toggle = useCallback(async (listing) => {
    const id = listing?.id
    if (!canSave || !id || busy.current.has(id)) return
    busy.current.add(id)
    const next = !current.current.has(id)
    const apply = (on) => setSavedIds(prev => {
      const s = new Set(prev)
      if (on) s.add(id); else s.delete(id)
      return s
    })
    apply(next)   // the heart answers at once; it goes back if the save fails
    const { error } = await setLiked(user.id, id, next)
    busy.current.delete(id)
    if (error) {
      console.error('Save failed:', error)
      apply(!next)
      toast.error(next ? 'That did not save. Please try again.' : 'That did not work. Please try again.')
      return
    }
    toast.success(next ? 'Saved. Find it under Saved.' : 'Removed from Saved.')
  }, [canSave, user?.id])

  return { canSave, savedIds, toggle }
}
