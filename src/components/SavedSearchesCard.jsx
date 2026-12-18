import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search, Pencil, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { listSavedSearches, updateSavedSearch, deleteSavedSearch } from '../lib/savedSearches'
import { activeFilterChips, normalizeFilters } from '../lib/search'
import { listNeighborhoods } from '../lib/areas'
import { ROUTES } from '../lib/nav'
import { friendlyDbError } from '../lib/friendlyError'
import { Bone, Button, Card, ConfirmDialog, Field, IconButton } from './ui'
import '../styles/pages/browse.css'

// The renter's saved searches (the Searches part of Saved): show, rename, delete.
// Rows come from public.saved_searches (own rows only, by RLS).

// "Rentals, Up to $3,500, 2+ beds, Astoria" in plain words.
function describe(row, nameOf) {
  const hoods = (row.neighborhood_ids || []).map(id => ({ id, name: nameOf.get(id) })).filter(h => h.name)
  const sale = normalizeFilters(row.filters).listing_type === 'sale'
  return [sale ? 'Homes for sale' : 'Rentals', ...activeFilterChips(row.filters, hoods, row.area_geojson).map(c => c.label)].join(', ')
}

export default function SavedSearchesCard({ userId }) {
  const navigate = useNavigate()
  const [rows, setRows] = useState(null)         // null while loading
  const [failed, setFailed] = useState(false)
  const [hoods, setHoods] = useState([])
  const [editing, setEditing] = useState(null)   // { id, name, error }
  const [deleting, setDeleting] = useState(null) // the row waiting for "Delete?"
  const [busy, setBusy] = useState(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    setRows(null)
    setFailed(false)
    Promise.all([listSavedSearches(userId), listNeighborhoods().catch(() => [])]).then(([{ data, error }, list]) => {
      if (cancelled) return
      if (error) { console.error('Saved searches failed:', error); setFailed(true) }
      setRows(data || [])
      setHoods(list)
    })
    return () => { cancelled = true }
  }, [userId, attempt])

  // Closing the rename form takes its field away; the keyboard goes back to
  // that row's Rename button instead of being dropped at the top of the page.
  const listRef = useRef(null)
  const refocus = useRef(null)
  function stopEditing() {
    refocus.current = editing?.id || null
    setEditing(null)
  }
  useEffect(() => {
    if (editing || !refocus.current) return
    const id = refocus.current
    refocus.current = null
    for (const el of listRef.current?.querySelectorAll('[data-rename]') || []) {
      if (el.getAttribute('data-rename') === String(id)) { el.focus(); break }
    }
  }, [editing])

  const nameOf = useMemo(() => new Map(hoods.map(h => [h.id, h.name])), [hoods])

  async function rename() {
    const name = editing.name.trim()
    if (!name) { setEditing(ed => ({ ...ed, error: 'Give the search a name.' })); return }
    setBusy(editing.id)
    const { data, error } = await updateSavedSearch(userId, editing.id, { name })
    setBusy(null)
    if (error) { console.error('Rename search failed:', error); setEditing(ed => ({ ...ed, error: friendlyDbError(error, 'The name did not save. Please try again.') })); return }
    setRows(prev => prev.map(r => r.id === data.id ? data : r))
    stopEditing()
    toast.success('Renamed')
  }

  async function remove() {
    const row = deleting
    if (!row) return
    setBusy(row.id)
    const { error } = await deleteSavedSearch(userId, row.id)
    setBusy(null)
    if (error) { console.error('Delete search failed:', error); toast.error(friendlyDbError(error, 'That did not delete. Please try again.')); return }
    setRows(prev => prev.filter(r => r.id !== row.id))
    setDeleting(null)
    toast.success('Saved search deleted')
  }

  return (
    <Card className="ss-card">
      {/* The switch above this card already says "Searches": no second heading. */}
      <h2 className="sr-only">Saved searches</h2>
      {rows?.length > 0 && (
        <p className="ss-intro">
          Cuna tells you when a match is posted. You can keep up to 20.
        </p>
      )}
      {rows === null ? (
        <div className="ss-loading" role="status" aria-label="Loading your saved searches">
          <Bone width="52%" height={16} /><Bone width="80%" height={12} /><Bone width={130} height={36} radius={12} />
        </div>
      ) : failed ? (
        <div className="ss-state">
          <p>Your saved searches did not load. Check your connection and try again.</p>
          <Button variant="secondary" size="sm" onClick={() => setAttempt(n => n + 1)}>Try again</Button>
        </div>
      ) : rows.length === 0 ? (
        <div className="ss-state">
          <p>No saved searches yet. Set filters in Browse and tap Save search. Cuna tells you when a match is posted.</p>
          <Button variant="secondary" size="sm" icon={Search} onClick={() => navigate(ROUTES.browse)}>Browse homes</Button>
        </div>
      ) : (
        <ul className="ss-list" ref={listRef}>
          {rows.map(row => {
            const isEditing = editing?.id === row.id
            return (
              <li key={row.id} className="ss-row">
                {isEditing ? (
                  <form className="ss-edit" onSubmit={e => { e.preventDefault(); rename() }}>
                    <Field
                      label="Search name" value={editing.name} maxLength={80} autoFocus error={editing.error}
                      onChange={e => setEditing(ed => ({ ...ed, name: e.target.value, error: undefined }))}
                      onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); stopEditing() } }}
                    />
                    <div className="ss-edit-actions">
                      <Button type="submit" variant="secondary" size="sm" loading={busy === row.id}>Save name</Button>
                      <Button variant="text" size="sm" onClick={stopEditing}>Cancel</Button>
                    </div>
                  </form>
                ) : (
                  <>
                    <div className="ss-row-top">
                      <div className="ss-row-text">
                        <h3 className="ss-name">{row.name}</h3>
                        <p className="ss-summary">{describe(row, nameOf)}</p>
                      </div>
                      <div className="ss-row-actions">
                        <IconButton label={`Rename ${row.name}`} icon={Pencil} data-rename={row.id} onClick={() => setEditing({ id: row.id, name: row.name })} />
                        <IconButton label={`Delete ${row.name}`} icon={Trash2} className="ss-delete" disabled={busy === row.id} onClick={() => setDeleting(row)} />
                      </div>
                    </div>
                    <Button variant="secondary" size="sm" icon={Search} onClick={() => navigate('/feed?saved=' + row.id)}>Show homes</Button>
                  </>
                )}
              </li>
            )
          })}
        </ul>
      )}

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete this saved search?"
        message={deleting ? `"${deleting.name}" will be deleted and you will stop getting alerts for it.` : ''}
        confirmLabel="Delete search"
        loading={Boolean(deleting) && busy === deleting.id}
        onConfirm={remove}
        onCancel={() => setDeleting(null)}
      />
    </Card>
  )
}
