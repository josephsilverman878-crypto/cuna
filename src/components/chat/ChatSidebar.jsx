import { useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { Plus, FolderPlus, Folder, FolderOpen, Pencil, Trash2, FolderInput, FolderOutput, LogIn, ChevronDown, ChevronRight } from 'lucide-react'
import { useChat } from '../../context/ChatContext'
import { dateGroup, DATE_GROUPS } from '../../lib/chat'
import { friendlyDbError } from '../../lib/friendlyError'
import { Button, ConfirmDialog, Field, Menu, Sheet } from '../ui'
import { useSignIn } from './useSignIn'

// The chat list: "New chat", folders, and saved chats grouped by date. A
// sheet on a phone; on a desktop the signed-in list sits in the app shell's
// sidebar (ChatList below) and a visitor gets this column.
//
// Each chat has one "..." menu (ui/Menu): Rename, Move to a folder, Delete.
// Each folder has one too: Rename, Delete. A name is typed in a small sheet
// with a labelled field; a delete always asks first (ui/ConfirmDialog).
// Deleting a folder keeps its chats: they move to no folder.

const TRY_AGAIN = 'That did not work. Please try again.'

// The list scrolls, and a menu opened on one of the last rows would hang
// below the edge of it. Once it has opened, bring the whole menu into view.
function revealMenu(e) {
  const row = e.currentTarget
  requestAnimationFrame(() => row.querySelector('[role="menu"]')?.scrollIntoView({ block: 'nearest' }))
}

// One small sheet for every name: a new folder, a folder's name, a chat's name.
function NameSheet({ open, title, label, hint, initial = '', max = 80, saveLabel = 'Save', onSave, onClose }) {
  if (!open) return null
  return <NameForm title={title} label={label} hint={hint} initial={initial} max={max} saveLabel={saveLabel} onSave={onSave} onClose={onClose} />
}

function NameForm({ title, label, hint, initial, max, saveLabel, onSave, onClose }) {
  const [value, setValue] = useState(initial)
  const [error, setError] = useState('')
  const [working, setWorking] = useState(false)
  async function submit(e) {
    e.preventDefault()
    if (working) return
    const name = value.trim()
    if (!name) { setError(`Type a ${label.toLowerCase()} first.`); return }
    setWorking(true)
    const failed = await onSave(name)
    setWorking(false)
    if (failed) { setError(friendlyDbError(failed, TRY_AGAIN)); return }
    onClose()
  }
  return (
    <Sheet open onClose={onClose} title={title} size="sm" dismissable={!working}>
      <form className="ck-name-form" onSubmit={submit} noValidate>
        <Field
          label={label} hint={hint} error={error} value={value} maxLength={max} data-autofocus autoComplete="off"
          onChange={e => { setValue(e.target.value); if (error) setError('') }}
        />
        <div className="ck-name-actions">
          <Button variant="text" onClick={onClose} disabled={working}>Cancel</Button>
          <Button type="submit" loading={working}>{saveLabel}</Button>
        </div>
      </form>
    </Sheet>
  )
}

function ChatRow({ c, active, onOpen }) {
  const { folders, renameChat, moveChat, removeChat } = useChat()
  const [mode, setMode] = useState(null)   // 'rename' | 'delete'
  const [working, setWorking] = useState(false)

  async function move(folder) {
    const { error } = await moveChat(c.id, folder ? folder.id : null)
    if (error) { console.error('Chat move failed:', error); toast.error(friendlyDbError(error, TRY_AGAIN)); return }
    toast.success(folder ? `Moved to ${folder.name}` : 'Moved out of the folder')
  }
  async function remove() {
    setWorking(true)
    const { error } = await removeChat(c.id)
    setWorking(false)
    if (error) { console.error('Chat delete failed:', error); toast.error(friendlyDbError(error, TRY_AGAIN)); return }
    setMode(null)
    toast.success('Chat deleted')
  }

  const items = [
    { key: 'rename', label: 'Rename', icon: Pencil, onSelect: () => setMode('rename') },
    ...folders.filter(f => f.id !== c.folder_id).map(f => ({ key: 'to-' + f.id, label: `Move to ${f.name}`, icon: FolderInput, onSelect: () => move(f) })),
    c.folder_id && folders.some(f => f.id === c.folder_id) && { key: 'out', label: 'Move out of the folder', icon: FolderOutput, onSelect: () => move(null) },
    folders.length === 0 && { key: 'none', label: 'Move to a folder (make one first)', icon: FolderInput, disabled: true },
    { key: 'delete', label: 'Delete', icon: Trash2, danger: true, onSelect: () => setMode('delete') },
  ]

  return (
    <div className={'ck-chat-row' + (active ? ' ck-active' : '')} onClick={revealMenu}>
      <button type="button" className="ck-chat-title" onClick={() => onOpen(c.id)} aria-current={active ? 'true' : undefined}>
        <span className="ck-clip">{c.title}</span>
      </button>
      <Menu label={`Options for the chat ${c.title}`} items={items} buttonClassName="btn-icon btn-sm ck-more" />
      <NameSheet
        open={mode === 'rename'} title="Rename this chat" label="Chat name" initial={c.title} max={80}
        onClose={() => setMode(null)}
        onSave={async (name) => {
          const { error } = await renameChat(c.id, name)
          if (error) { console.error('Chat rename failed:', error); return error }
          toast.success('Chat renamed')
          return null
        }}
      />
      <ConfirmDialog
        open={mode === 'delete'} title="Delete this chat?"
        message={`"${c.title}" and its messages will be gone for good. This cannot be undone.`}
        confirmLabel="Delete chat" loading={working}
        onConfirm={remove} onCancel={() => setMode(null)}
      />
    </div>
  )
}

function FolderSection({ f, items, activeId, onOpen }) {
  const { renameFolder, removeFolder } = useChat()
  const [open, setOpen] = useState(true)
  const [mode, setMode] = useState(null)
  const [working, setWorking] = useState(false)

  async function remove() {
    setWorking(true)
    const { error } = await removeFolder(f.id)
    setWorking(false)
    if (error) { console.error('Folder delete failed:', error); toast.error(friendlyDbError(error, TRY_AGAIN)); return }
    setMode(null)
    toast.success('Folder deleted. Its chats are kept.')
  }

  const Icon = open ? FolderOpen : Folder
  const Arrow = open ? ChevronDown : ChevronRight
  return (
    <div className="ck-folder">
      <div className="ck-chat-row ck-folder-row" onClick={revealMenu}>
        <button type="button" className="ck-chat-title" onClick={() => setOpen(o => !o)} aria-expanded={open ? 'true' : 'false'}>
          <Icon size={16} aria-hidden="true" />
          <span className="ck-clip">{f.name}</span>
          <span className="ck-count" aria-hidden="true">{items.length}</span>
          <span className="sr-only">, {items.length} {items.length === 1 ? 'chat' : 'chats'}</span>
          <Arrow size={14} aria-hidden="true" className="ck-folder-arrow" />
        </button>
        <Menu
          label={`Options for the folder ${f.name}`} buttonClassName="btn-icon btn-sm ck-more"
          items={[
            { key: 'rename', label: 'Rename', icon: Pencil, onSelect: () => setMode('rename') },
            { key: 'delete', label: 'Delete folder', icon: Trash2, danger: true, onSelect: () => setMode('delete') },
          ]}
        />
      </div>
      {open && (
        <div className="ck-folder-items">
          {items.length === 0 ? <div className="ck-menu-note">Empty. Move a chat here from its menu.</div>
            : items.map(c => <ChatRow key={c.id} c={c} active={c.id === activeId} onOpen={onOpen} />)}
        </div>
      )}
      <NameSheet
        open={mode === 'rename'} title="Rename this folder" label="Folder name" initial={f.name} max={60}
        onClose={() => setMode(null)}
        onSave={async (name) => {
          const { error } = await renameFolder(f.id, name)
          if (error) { console.error('Folder rename failed:', error); return error }
          toast.success('Folder renamed')
          return null
        }}
      />
      <ConfirmDialog
        open={mode === 'delete'} title="Delete this folder?"
        message={`The folder "${f.name}" will be removed. Its chats are kept and moved to no folder.`}
        confirmLabel="Delete folder" loading={working}
        onConfirm={remove} onCancel={() => setMode(null)}
      />
    </div>
  )
}

// The body of the chat list: the sign-in note or "New folder", the folders,
// and the chats by date. It is shown in two places: inside ChatSidebar below
// (the sheet on a phone, the column for a visitor) and inside the app
// shell's desktop sidebar (src/components/shell/SideNav.jsx).
export function ChatList({ onPick }) {
  const { signedIn, saving, chats, folders, chatId, openChat, addFolder } = useChat()
  const signIn = useSignIn()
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
        <p>Sign in to keep your chats and sort them into folders. Signed out, a chat lives in this browser tab only.</p>
        <Button variant="secondary" size="sm" icon={LogIn} onClick={signIn}>Sign in to save this chat</Button>
      </div>
    )
  }
  if (saving === 'off') {
    return <div className="ck-side-note"><p>Saved chats are not switched on yet. You can still chat; this conversation is not kept.</p></div>
  }
  return (
    <>
      <Button variant="text" size="sm" icon={FolderPlus} className="ck-side-link" onClick={() => setAdding(true)}>New folder</Button>
      <NameSheet
        open={adding} title="New folder" label="Folder name" hint="For example: Astoria one-bedrooms." max={60} saveLabel="Create folder"
        onClose={() => setAdding(false)}
        onSave={async (name) => {
          const { error } = await addFolder(name)
          if (error) { console.error('Folder not created:', error); return error }
          toast.success('Folder created')
          return null
        }}
      />

      <div className="ck-side-scroll">
        {folders.map(f => <FolderSection key={f.id} f={f} items={chats.filter(c => c.folder_id === f.id)} activeId={chatId} onOpen={open} />)}
        {DATE_GROUPS.map(g => loose[g].length > 0 && (
          <div key={g} className="ck-group" role="group" aria-label={g}>
            <div className="ck-group-label" aria-hidden="true">{g}</div>
            {loose[g].map(c => <ChatRow key={c.id} c={c} active={c.id === chatId} onOpen={open} />)}
          </div>
        ))}
        {chats.length === 0 && (
          <div className="ck-side-note">
            <p>No chats yet. Ask Cuna anything and the chat is kept here, so you can pick it up later.</p>
          </div>
        )}
      </div>
    </>
  )
}

export default function ChatSidebar({ onPick }) {
  const { newChat } = useChat()
  return (
    <nav className="ck-sidebar" aria-label="Your chats">
      <Button variant="secondary" block icon={Plus} onClick={() => { newChat(); onPick?.() }}>New chat</Button>
      <ChatList onPick={onPick} />
    </nav>
  )
}
