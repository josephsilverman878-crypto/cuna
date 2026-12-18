import { useLocation, useNavigate } from 'react-router-dom'
import { useChat } from '../../context/ChatContext'

// The way to an account, and back to this chat. A signed-out tap opens
// Create account (/register, which sends someone who already has an account
// in this browser on to Sign in); `door: 'login'` is the plain "Sign in"
// link beside it. The chat is kept in this tab, copied for a new tab once
// the sign-up page opens (ChatContext), and added to the account on sign-in.
export function useSignIn(door = 'register') {
  const navigate = useNavigate()
  const location = useLocation()
  const chat = useChat()
  return () => {
    try { if (chat?.panelOpen) sessionStorage.setItem('cuna_chat_panel', '1') } catch { /* private mode */ }
    navigate((door === 'login' ? '/login' : '/register') + '?next=' + encodeURIComponent(location.pathname + location.search))
  }
}
