import { useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { Plus, FolderPlus, Folder, FolderOpen, MoreHorizontal, Pencil, Trash2, FolderInput, Check, X } from 'lucide-react'
import { useChat } from '../../context/ChatContext'
import { dateGroup, DATE_GROUPS } from '../../lib/chat'

// The chat list: "New chat", folders, and saved chats grouped by date. A
// drawer on a phone; on a desktop the signed-in list sits in the app shell's
// sidebar (ChatList below) and a visitor gets this column. Rename, move to a folder and
// delete (with a confirm) on each chat; create, rename and delete folders.
// Deleting a folder keeps its chats: they move to no folder.

function NameForm({ initial = '', placeholder, onSave, onCancel, max = 80 }) {
  const [value, setValue] = useState(initial)
  return (
    <form className="ck-name-form" onSubmit={e => { e.preventDefault(); if (value.trim()) onSave(value.trim()) }}>
      <input autoFocus value={value} maxLength={max} placeholder={placeholder} aria-label={placeholder} onChange={e => setValue(e.target.value)}
        onKeyDown={e => { if (e.key === 'Escape') onCancel() }} />
      <button type="submit" className="ck-icon-btn" aria-label="Save"><Check size={15} /></button>
      <button type="button" className="ck-icon-btn" aria-label="Cancel" onClick={onCancel}><X size={15} /></button>
    </form>
  )
}

function Menu({ children, onClose }) {
  return (
    <>
      <div className="ck-menu-away" onClick={onClose} />
      <div className="ck-menu" role="menu">{children}</div>
    </>
  )
}

function ChatRow({ c, active, onOpen }) {
  const { folders, renameChat, moveChat, removeChat } = useChat()
  const [mode, setMode] = useState(null)   // 'menu' | 'rename' | 'move' | 'delete'
  const fail = (error) => { if (error) { console.error('Chat change failed:', error); toast.error(error.message || 'That did not work. Try again.') } }
  if (mode === 'rename') {
    return <NameForm initial={c.title} placeholder="Chat name" onCancel={() => setMode(null)} onSave={async (t) => { fail((await renameChat(c.id, t)).error); setMode(null) }} />
  }
  if (mode === 'delete') {
    return (
      <div className="ck-confirm-row" role="alertdialog" aria-label="Delete this chat">
        <span>Delete "{c.title}"? This cannot be undone.</span>
        <div>
          <button type="button" className="ck-chip ck-chip-danger" onClick={async () => { fail((await removeChat(c.id)).error); setMode(null) }}>Delete</button>
          <button type="button" className="ck-chip" onClick={() => setMode(null)}>Cancel</button>
        </div>
      </div>
    )
  }
  return (
    <div className={'ck-chat-row' + (active ? ' ck-active' : '')}>
      <button type="button" className="ck-chat-title" onClick={() => onOpen(c.id)} aria-current={active ? 'true' : undefined}>{c.title}</button>
      <button type="button" className="ck-icon-btn ck-more" aria-label={`Options for ${c.title}`} aria-haspopup="menu" onClick={() => setMode(mode ? null : 'menu')}><MoreHorizontal size={16} /></button>
      {mode === 'menu' && (
        <Menu onClose={() => setMode(null)}>
          <button type="button" role="menuitem" onClick={() => setMode('rename')}><Pencil size={14} /> Rename</button>
          <button type="button" role="menuitem" onClick={() => setMode('move')}><FolderInput size={14} /> Move to folder</button>
          <button type="button" role="menuitem" className="ck-danger" onClick={() => setMode('delete')}><Trash2 size={14} /> Delete</button>
        </Menu>
      )}
      {mode === 'move' && (
        <Menu onClose={() => setMode(null)}>
          <div className="ck-menu-label">Move to</div>
          {folders.map(f => (
            <button key={f.id} type="button" role="menuitem" disabled={c.folder_id === f.id} onClick={async () => { fail((await moveChat(c.id, f.id)).error); setMode(null) }}><Folder size={14} /> {f.name}</button>
          ))}
          <button type="button" role="menuitem" disabled={!c.folder_id} onClick={async () => { fail((await moveChat(c.id, null)).error); setMode(null) }}>No folder</button>
          {folders.length === 0 && <div className="ck-menu-note">No folders yet. Use "New folder" above.</div>}
        </Menu>
      )}
    </div>
  )
}

function FolderSection({ f, items, activeId, onOpen }) {
  const { renameFolder, removeFolder } = useChat()
  const [open, setOpen] = useState(true)
  const [mode, setMode] = useState(null)
  const fail = (error) => { if (error) { console.error('Folder change failed:', error); toast.error(error.message || 'That did not work. Try again.') } }
  return (
    <div className="ck-folder">
      {mode === 'rename' ? (
        <NameForm initial={f.name} max={60} placeholder="Folder name" onCancel={() => setMode(null)} onSave={async (n) => { fail((await renameFolder(f.id, n)).error); setMode(null) }} />
      ) : mode === 'delete' ? (
        <div className="ck-confirm-row" role="alertdialog" aria-label="Delete this folder">
          <span>Delete the folder "{f.name}"? Its chats are kept and moved to no folder.</span>
          <div>
            <button type="button" className="ck-chip ck-chip-danger" onClick={async () => { fail((await removeFolder(f.id)).error); setMode(null) }}>Delete folder</button>
            <button type="button" className="ck-chip" onClick={() => setMode(null)}>Cancel</button>
          </div>
        </div>
      ) : (
        <div className="ck-chat-row ck-folder-row">
          <button type="button" className="ck-chat-title" onClick={() => setOpen(o => !o)} aria-expanded={open}>
            {open ? <FolderOpen size={15} aria-hidden="true" /> : <Folder size={15} aria-hidden="true" />} {f.name} <span className="ck-count">{items.length}</span>
          </button>
          <button type="button" className="ck-icon-btn ck-more" aria-label={`Options for the folder ${f.name}`} aria-haspopup="menu" onClick={() => setMode(mode ? null : 'menu')}><MoreHorizontal size={16} /></button>
          {mode === 'menu' && (
            <Menu onClose={() => setMode(null)}>
              <button type="button" role="menuitem" onClick={() => setMode('rename')}><Pencil size={14} /> Rename</button>
              <button type="button" role="menuitem" className="ck-danger" onClick={() => setMode('delete')}><Trash2 size={14} /> Delete folder</button>
            </Menu>
          )}
        </div>
      )}
      {open && (
        <div className="ck-folder-items">
          {items.length === 0 ? <div className="ck-menu-note">Empty. Move a chat here from its menu.</div>
            : items.map(c => <ChatRow key={c.id} c={c} active={c.id === activeId} onOpen={onOpen} />)}
        </div>
      )}
    </div>
  )
}

// The body of the chat list: the sign-in note or "New folder", the folders,
// and the chats by date. It is shown in two places: inside ChatSidebar below
// (the drawer on a phone, the column for a visitor) and inside the app
// shell's desktop sidebar (src/components/shell/SideNav.jsx).
export function ChatList({ onPick }) {
  const { signedIn, saving, chats, folders, chatId, openChat, addFolder } = useChat()
  const navigate = useNavigate()
  const location = useLocation()
  const [adding, setAdding] = useState(false)

  const loose = useMemo(() => {
    const groups = Object.fromEntries(DATE_GROUPS.map(g => [g, []]))
    for (const c of chats) if (!c.folder_id || !folders.some(f => f.id === c.folder_id)) groups[dateGroup(c.updated_at)].push(c)
    return groups
  }, [chats, folders])
  const open = (id) => { openChat(id); onPick?.() }

  if (!signedIn) {
    return (
      <div className="ck-side-note">
        <p>Sign in to save your chats and sort them into folders. Signed out, a chat is kept in this browser tab only.</p>
        <button type="button" className="ck-chip ck-chip-strong" onClick={() => navigate('/login?next=' + encodeURIComponent(location.pathname + location.search))}>Sign in to save this chat</button>
      </div>
    )
  }
  if (saving === 'off') {
    return <div className="ck-side-note"><p>Saved chats are not switched on yet. You can still chat; this conversation is not kept.</p></div>
  }
  return (
    <>
      {adding ? (
        <NameForm max={60} placeholder="Folder name" onCancel={() => setAdding(false)} onSave={async (name) => {
          const { error } = await addFolder(name)
          if (error) { console.error('Folder not created:', error); toast.error(error.message || 'Could not create the folder') }
          setAdding(false)
        }} />
      ) : (
        <button type="button" className="ck-side-link" onClick={() => setAdding(true)}><FolderPlus size={15} aria-hidden="true" /> New folder</button>
      )}

      <div className="ck-side-scroll">
        {folders.map(f => <FolderSection key={f.id} f={f} items={chats.filter(c => c.folder_id === f.id)} activeId={chatId} onOpen={open} />)}
        {DATE_GROUPS.map(g => loose[g].length > 0 && (
          <div key={g} className="ck-group">
            <div className="ck-group-label">{g}</div>
            {loose[g].map(c => <ChatRow key={c.id} c={c} active={c.id === chatId} onOpen={open} />)}
          </div>
        ))}
        {chats.length === 0 && <div className="ck-side-note"><p>Your chats will be listed here.</p></div>}
      </div>
    </>
  )
}

export default function ChatSidebar({ onPick }) {
  const { newChat } = useChat()
  return (
    <nav className="ck-sidebar" aria-label="Your chats">
      <button type="button" className="ck-new" onClick={() => { newChat(); onPick?.() }}><Plus size={16} aria-hidden="true" /> New chat</button>
      <ChatList onPick={onPick} />
    </nav>
  )
}
