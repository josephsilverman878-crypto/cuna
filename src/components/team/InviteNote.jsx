import { useEffect, useState } from 'react'
import { inviteNoteText } from '../../lib/teamRules'
import { peekInvite, inviteTokenHere } from '../../lib/teamInvites'
import '../../styles/pages/account.css'

// On /register/pro, for someone who opened a brokerage's invitation link:
// one line saying who invited them. It shows only what the database says
// about that exact link (the brokerage's name), and nothing when the link
// is used up, cancelled or made up, or before script 70 is applied. The
// invitation verifies nobody: the account still goes through every step.
export default function InviteNote() {
  const [text, setText] = useState('')

  useEffect(() => {
    const token = inviteTokenHere()
    if (!token) return
    let cancelled = false
    peekInvite(token).then(({ data }) => { if (!cancelled) setText(inviteNoteText(data)) }).catch(() => {})
    return () => { cancelled = true }
  }, [])

  if (!text) return null
  return <p className="au-note" role="status">{text}</p>
}
