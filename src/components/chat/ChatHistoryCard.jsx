import { useState } from 'react'
import toast from 'react-hot-toast'
import { useChat } from '../../context/ChatContext'

// Profile: "Delete all chats". Removes every saved Ask Cuna chat and its
// messages from the account (folders stay; they hold nothing afterwards).
export default function ChatHistoryCard() {
  const chat = useChat()
  const [confirming, setConfirming] = useState(false)
  const [working, setWorking] = useState(false)
  if (!chat?.enabled || !chat.signedIn || chat.saving !== 'on') return null
  const count = chat.chats.length

  async function removeAll() {
    setWorking(true)
    const { error } = await chat.removeAllChats()
    setWorking(false); setConfirming(false)
    if (error) { console.error('Delete all chats failed:', error); toast.error('Could not delete your chats. Try again.'); return }
    toast.success('All chats deleted')
  }

  return (
    <div className="card">
      <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '20px', margin: '0 0 4px' }}>Ask Cuna chats</h2>
      <p style={{ fontSize: '13px', color: 'var(--warm-gray)', lineHeight: 1.55, margin: '0 0 12px' }}>
        {count === 0 ? 'You have no saved chats.' : `You have ${count} saved chat${count === 1 ? '' : 's'}.`} Chats are saved to your account so you can come back to them. Only you can see them. You can delete one from its menu in the chat list, or all of them here.
      </p>
      {confirming ? (
        <div role="alertdialog" aria-label="Delete all chats" style={{ background: 'var(--sand)', borderRadius: 'var(--radius-sm)', padding: '12px' }}>
          <p style={{ fontSize: '14px', lineHeight: 1.5, margin: '0 0 10px' }}>Delete all {count} chats and their messages? This cannot be undone.</p>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button type="button" className="ck-chip ck-chip-danger" disabled={working} onClick={removeAll}>{working ? 'Deleting…' : 'Delete all chats'}</button>
            <button type="button" className="ck-chip" onClick={() => setConfirming(false)}>Cancel</button>
          </div>
        </div>
      ) : (
        <button type="button" className="btn-secondary" style={{ padding: '10px 18px', fontSize: '14px' }} disabled={count === 0} onClick={() => setConfirming(true)}>Delete all chats</button>
      )}
    </div>
  )
}
