import { useState } from 'react'
import toast from 'react-hot-toast'
import { Trash2 } from 'lucide-react'
import { useChat } from '../../context/ChatContext'
import { Button, Card, ConfirmDialog } from '../ui'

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
    setWorking(false)
    if (error) { console.error('Delete all chats failed:', error); toast.error('Could not delete your chats. Please try again.'); return }
    setConfirming(false)
    toast.success('All chats deleted')
  }

  return (
    <Card className="ck-history">
      <h2 className="card-title">Ask Cuna chats</h2>
      <p className="ck-history-text">
        {count === 0 ? 'You have no saved chats yet.' : `You have ${count} saved chat${count === 1 ? '' : 's'}.`} Chats are saved to your account so you can come back to them. Only you can see them. You can delete one from its menu in the chat list, or all of them here.
      </p>
      <Button variant="danger" quiet size="sm" icon={Trash2} disabled={count === 0} onClick={() => setConfirming(true)}>Delete all chats</Button>
      <ConfirmDialog
        open={confirming} title="Delete all chats?"
        message={`All ${count} of your chats and their messages will be gone for good. This cannot be undone.`}
        confirmLabel="Delete all chats" loading={working}
        onConfirm={removeAll} onCancel={() => setConfirming(false)}
      />
    </Card>
  )
}
