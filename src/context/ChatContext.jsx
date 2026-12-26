import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import toast from 'react-hot-toast'
import { useAuth } from '../context/AuthContext'
import { CHAT_ENABLED, streamChat, fetchSavedSearch, titleFrom, loadTabChat, saveTabChat, clearTabChat, carryTabChat, readCarriedChat, dropCarriedChat, claimCarriedChat } from '../lib/chat'
import * as store from '../lib/chatStore'

// Ask Cuna: the one conversation the whole app shares. The chat page, the
// feed's chat and the floating side panel all read and write this state, so
// opening the panel on another page continues the same chat.
//
// Signed in: chats, messages and folders are saved to the person's account
// (src/lib/chatStore.js). Signed out: the chat is kept in this browser tab
// only, and is carried into the account when they sign in. So that it also
// survives a confirmation email (whose link opens a new tab), a copy stamped
// with the email address is kept in this browser for up to 24 hours once the
// visitor creates an account (src/lib/chatCarry.js). Only that account gets
// it back; a signed-out tab never reads it. The server never holds it.
//
// The saved search (a signed-in renter's last search in Browse): the SERVER
// reads it and says what it uses, `prefs` and `profileOn` only repeat that.
// The browser never sends a preference. `profileMode` is this chat's choice,
// in memory only: 'saved' (use it), 'fresh' (Start fresh) or 'search' (the
// chat was opened with "Ask Cuna about this search"); anything but 'saved'
// sends `use_profile: false`, which can only switch the saved search off.

const ChatContext = createContext(null)
let localId = 0
const nextId = () => 'm' + Date.now().toString(36) + (++localId)

function forServer(messages) {
  return messages
    .filter(m => !m.error && (m.content || m.context))
    .map(m => ({ role: m.role, content: m.content || '', context: m.role === 'assistant' ? (m.context || '') : '' }))
}

export function ChatProvider({ children }) {
  const { user, profile } = useAuth()
  const userId = user?.id || null
  const email = user?.email || ''
  const { pathname } = useLocation()
  const [start] = useState(() => (CHAT_ENABLED ? loadTabChat() : null))
  const [messages, setMessages] = useState(() => start?.messages || [])
  const [returned, setReturned] = useState(false)  // this chat came back through a sign-in
  const [chatId, setChatId] = useState(null)       // the saved chat's id, when there is one
  const [chats, setChats] = useState([])
  const [folders, setFolders] = useState([])
  const [saving, setSaving] = useState('unknown')  // 'on' | 'off' (tables missing) | 'unknown'
  const [busy, setBusy] = useState(false)
  const [statusLine, setStatusLine] = useState('')
  const [loadingChat, setLoadingChat] = useState(false)
  const [panelOpen, setPanelOpen] = useState(false)
  const [listing, setListing] = useState(null)     // { id, address } while a listing page is open
  const [draft, setDraft] = useState('')           // text waiting in the composer
  const [inline, setInline] = useState(0)          // how many full chat screens are showing
  const [prefs, setPrefs] = useState(null)         // the saved search the server says it uses, or null
  const [profileOn, setProfileOn] = useState(false) // the server said it uses saved searches
  const [profileMode, setMode] = useState('saved') // 'saved' | 'fresh' | 'search', for the current chat

  const abortRef = useRef(null)
  const messagesRef = useRef(messages)
  const chatIdRef = useRef(chatId)
  const importedFor = useRef(null)
  const carriedId = useRef(start?.carriedId || null)
  const modeRef = useRef('saved')                  // read by run(), so a message sent in the same tick follows
  const userIdRef = useRef(userId)
  const prefsAsk = useRef(null)                    // the request in flight: { promise, n }
  const prefsOffFor = useRef(null)                 // the account the server answered "off" for
  const prefsSeq = useRef(0)
  messagesRef.current = messages
  chatIdRef.current = chatId
  userIdRef.current = userId

  const update = useCallback((fn) => {
    setMessages(prev => {
      const next = fn(prev)
      messagesRef.current = next
      return next
    })
  }, [])

  const setProfileMode = useCallback((mode) => {
    const next = mode === 'fresh' || mode === 'search' ? mode : 'saved'
    modeRef.current = next
    setMode(next)
  }, [])

  // Asks the server whether it uses this person's saved search, and which.
  // Called by the chat screen when it opens (ChatView), never at app start.
  // One request at a time. An "off" answer is kept for this account for the
  // life of the page and not asked again, unless `force` (after a save).
  const isPoster = profile?.role === 'poster'
  const loadPrefs = useCallback((force = false) => {
    if (!CHAT_ENABLED || !userId || isPoster) return Promise.resolve()
    if (!force && prefsOffFor.current === userId) return Promise.resolve()
    if (!force && prefsAsk.current) return prefsAsk.current
    const n = ++prefsSeq.current
    const asked = fetchSavedSearch().then(answer => {
      // A newer request, or another account by now: this answer is dropped.
      if (n !== prefsSeq.current || userIdRef.current !== userId) return
      prefsOffFor.current = answer.on ? null : userId
      setProfileOn(Boolean(answer.on))
      setPrefs(answer.on ? answer.prefs || null : null)
    }).finally(() => { if (prefsAsk.current === asked) prefsAsk.current = null })
    prefsAsk.current = asked
    return asked
  }, [userId, isPoster])

  // Signed out: the tab keeps the chat (finished messages only).
  useEffect(() => {
    if (!CHAT_ENABLED || userId || busy) return
    saveTabChat(messages.filter(m => !m.streaming))
  }, [messages, userId, busy])

  // The sign-up form calls this once a confirmation email is on its way:
  // keep a copy that the new tab the email's link opens can read, for that
  // address only (src/lib/chatCarry.js).
  const keepForSignUp = useCallback((email) => {
    if (!CHAT_ENABLED || userId) return
    const id = carryTabChat(messagesRef.current, { panel: panelOpen, id: carriedId.current || '', email })
    if (id) carriedId.current = id
  }, [userId, panelOpen])

  const refreshLists = useCallback(async () => {
    const [c, f] = await Promise.all([store.listChats(), store.listFolders()])
    if (store.tablesMissing(c.error) || store.tablesMissing(f.error)) { setSaving('off'); return false }
    if (c.error || f.error) { console.error('Chats could not load:', (c.error || f.error).code); return false }
    setSaving('on'); setChats(c.data || []); setFolders(f.data || [])
    return true
  }, [])

  // Sign-in: load the saved chats, and carry a tab-only conversation into
  // the account. Sign-out: forget everything in memory.
  useEffect(() => {
    if (!CHAT_ENABLED) return
    if (!userId) {
      // Signed out: nothing of the last person stays, in memory or carried.
      if (importedFor.current) { setMessages([]); setChatId(null); dropCarriedChat(); carriedId.current = null }
      importedFor.current = null
      setChats([]); setFolders([]); setSaving('unknown')
      // The saved search belonged to the person who just left.
      prefsSeq.current++; prefsAsk.current = null
      setPrefs(null); setProfileOn(false); setProfileMode('saved')
      return
    }
    if (importedFor.current === userId) return
    importedFor.current = userId
    ;(async () => {
      const ok = await refreshLists()
      let carried = messagesRef.current.filter(m => !m.streaming && !m.error && (m.content || m.cards?.length))
      if (!ok || chatIdRef.current) return
      // A new tab (the one a confirmation link opens) has no chat of its
      // own: take the copy the sign-up form kept, only if it was stamped
      // with this account's address.
      if (carried.length === 0) {
        const mine = readCarriedChat(email)
        if (!mine) return
        carried = mine.messages
        carriedId.current = mine.id
        update(() => mine.messages)
        if (mine.panel) setPanelOpen(true)
      }
      // A chat that was carried through a sign-in page may be open in two
      // tabs (the one left on "Check your email" and the one the link
      // opened). Only one saves it; the other lets go of its copy and finds
      // the chat in the list.
      const id = carriedId.current
      if (!claimCarriedChat(id)) {
        clearTabChat(); carriedId.current = null
        update(() => [])
        return
      }
      const putBack = () => { if (id) carryTabChat(carried, { id, email }) }
      const { data, error } = await store.createChat(titleFrom(carried.find(m => m.role === 'user')?.content))
      if (error || !data) { console.error('Chat could not be saved:', error?.code); putBack(); return }
      const res = await store.addMessages(data.id, carried)
      if (res.error) { console.error('Chat messages could not be saved:', res.error.code); putBack(); return }
      clearTabChat(); carriedId.current = null
      setChatId(data.id)
      setChats(prev => [data, ...prev])
      setReturned(true)
    })()
  }, [userId, refreshLists]) // eslint-disable-line react-hooks/exhaustive-deps

  // ------------------------------------------------------------ sending
  const persist = useCallback(async (message) => {
    if (!userId || !chatIdRef.current) return
    const { data, error } = await store.addMessage(chatIdRef.current, message)
    if (error) { console.error('Chat message not saved:', error.code); return }
    update(prev => prev.map(m => (m.id === message.id ? { ...m, savedId: data.id } : m)))
    setChats(prev => {
      const mine = prev.find(c => c.id === chatIdRef.current)
      return mine ? [{ ...mine, updated_at: new Date().toISOString() }, ...prev.filter(c => c.id !== mine.id)] : prev
    })
  }, [userId, update])

  const run = useCallback(async (history, { listingId } = {}) => {
    const answerId = nextId()
    const controller = new AbortController()
    abortRef.current = controller
    setBusy(true); setStatusLine('')
    update(prev => [...prev, { id: answerId, role: 'assistant', content: '', cards: [], sources: [], context: '', streaming: true }])
    const patch = (fn) => update(prev => prev.map(m => (m.id === answerId ? fn(m) : m)))
    let failed = null
    await streamChat({
      messages: forServer(history), listingId, useProfile: modeRef.current === 'saved', signal: controller.signal,
      onEvent: (e) => {
        if (e.t === 'text') { setStatusLine(''); patch(m => ({ ...m, content: m.content + e.d })) }
        else if (e.t === 'reset') patch(m => ({ ...m, content: '' }))
        else if (e.t === 'status') setStatusLine(e.d)
        else if (e.t === 'profile') {
          // What the server used for THIS message: the line at the top of the
          // chat shows exactly that, or goes away.
          setProfileOn(true)
          if (e.used) setPrefs(e.prefs || null)
          else if (modeRef.current === 'saved') setPrefs(null)
        } else if (e.t === 'card') {
          // "Sign up to save this search." shows once in a chat.
          const again = e.card?.type === 'prefs' && e.card.visitor === true
            && messagesRef.current.some(m => (m.cards || []).some(c => c?.type === 'prefs'))
          if (!again) patch(m => ({ ...m, cards: [...m.cards, e.card] }))
        }
        else if (e.t === 'sources') patch(m => ({ ...m, sources: e.items || [] }))
        else if (e.t === 'done') patch(m => ({ ...m, context: e.context || '' }))
        else if (e.t === 'limit') failed = { content: e.message, limit: true }
        else if (e.t === 'error') failed = { content: e.message }
      },
    })
    const stopped = controller.signal.aborted
    abortRef.current = null
    setBusy(false); setStatusLine('')
    let finished = null
    update(prev => prev.map(m => {
      if (m.id !== answerId) return m
      const empty = !m.content.trim() && m.cards.length === 0
      finished = failed && empty
        ? { ...m, streaming: false, error: true, notice: failed.limit ? 'limit' : 'error', content: failed.content }
        : { ...m, streaming: false, stopped: stopped || undefined, cutOff: (!stopped && Boolean(failed)) || undefined }
      return finished
    }))
    if (finished && !finished.error && (finished.content.trim() || finished.cards.length)) await persist(finished)
  }, [update, persist])

  const send = useCallback(async (text, { listingId } = {}) => {
    const content = String(text || '').trim()
    if (!content || busy) return
    const mine = { id: nextId(), role: 'user', content }
    const history = [...messagesRef.current.filter(m => !m.error), mine]
    update(prev => [...prev.filter(m => !m.error), mine])
    setDraft('')
    // Signed in: the chat row is created with its first message.
    const canSave = userId && (saving === 'on' || (saving === 'unknown' && await refreshLists()))
    if (canSave && !chatIdRef.current) {
      const { data, error } = await store.createChat(titleFrom(content))
      if (error) console.error('Chat could not be saved:', error.code, error.message)
      else { chatIdRef.current = data.id; setChatId(data.id); setChats(prev => [data, ...prev]) }
    }
    persist(mine)
    await run(history, { listingId })
  }, [busy, userId, saving, refreshLists, update, persist, run])

  // "Ask Cuna about this search" (Browse, Saved): the sentence goes into the
  // CURRENT chat as the person's own message, and from here this chat leaves
  // the saved search out, so two different searches are not mixed.
  const askAbout = useCallback(async (text, opts) => {
    if (!String(text || '').trim() || busy) return
    setProfileMode('search')
    await send(text, opts)
  }, [busy, send, setProfileMode])

  const stop = useCallback(() => { abortRef.current?.abort() }, [])

  // Asks again for the last answer.
  const retry = useCallback(async ({ listingId } = {}) => {
    if (busy) return
    const list = messagesRef.current
    const last = list[list.length - 1]
    if (!last || last.role !== 'assistant') return
    if (last.savedId) store.deleteMessage(last.savedId).then(({ error }) => { if (error) console.error('Old answer not removed:', error.code) })
    const history = list.slice(0, -1).filter(m => !m.error)
    update(() => history)
    if (history.length && history[history.length - 1].role === 'user') await run(history, { listingId })
  }, [busy, update, run])

  // A card the page adds itself (Save or Request a tour on a listing card):
  // no model call, just the same confirmation card.
  const addLocalCard = useCallback((card) => {
    const message = { id: nextId(), role: 'assistant', content: '', cards: [card], sources: [], context: '', local: true }
    update(prev => [...prev, message])
  }, [update])

  const markCard = useCallback((messageId, index, patch) => {
    update(prev => prev.map(m => (m.id === messageId ? { ...m, cards: m.cards.map((c, i) => (i === index ? { ...c, ...patch } : c)) } : m)))
  }, [update])

  // ------------------------------------------------------------ chats
  const newChat = useCallback(() => {
    abortRef.current?.abort()
    update(() => [])
    setChatId(null); chatIdRef.current = null
    setDraft('')
    setReturned(false)
    setProfileMode('saved')
    if (!userId) { clearTabChat(); dropCarriedChat(); carriedId.current = null }
  }, [update, userId, setProfileMode])

  const openChat = useCallback(async (id) => {
    if (id === chatIdRef.current) return
    abortRef.current?.abort()
    setLoadingChat(true)
    const { data, error } = await store.listMessages(id)
    setLoadingChat(false)
    if (error) { console.error('Chat could not open:', error.code); toast.error('Could not open that chat. Please try again.'); return }
    chatIdRef.current = id; setChatId(id)
    setProfileMode('saved')
    // A confirmation card is not kept in a reopened chat: its answer was never
    // saved, so it would ask again for something already done. The same goes
    // for "Save this to your profile?" (a `prefs` card).
    update(() => (data || [])
      .map(m => ({ id: m.id, savedId: m.id, role: m.role, content: m.content || '', context: m.context, cards: (m.cards || []).filter(c => c?.type !== 'action').filter(c => c?.type !== 'prefs'), sources: m.sources || [] }))
      .filter(m => m.role !== 'assistant' || m.content.trim() || m.cards.length))
  }, [update, setProfileMode])

  const renameChat = useCallback(async (id, title) => {
    const t = String(title).trim().slice(0, 80)
    if (!t) return { error: { message: 'A chat needs a name.' } }
    const { error } = await store.renameChat(id, t)
    if (!error) setChats(prev => prev.map(c => (c.id === id ? { ...c, title: t } : c)))
    return { error }
  }, [])

  const moveChat = useCallback(async (id, folderId) => {
    const { error } = await store.moveChat(id, folderId)
    if (!error) setChats(prev => prev.map(c => (c.id === id ? { ...c, folder_id: folderId || null } : c)))
    return { error }
  }, [])

  const removeChat = useCallback(async (id) => {
    const { error } = await store.deleteChat(id)
    if (error) return { error }
    setChats(prev => prev.filter(c => c.id !== id))
    if (chatIdRef.current === id) { update(() => []); setChatId(null); chatIdRef.current = null; setProfileMode('saved') }
    return { error: null }
  }, [update, setProfileMode])

  const removeAllChats = useCallback(async () => {
    if (!userId) return { error: { message: 'Sign in first.' } }
    abortRef.current?.abort()
    const { error } = await store.deleteAllChats(userId)
    if (error) return { error }
    setChats([]); update(() => []); setChatId(null); chatIdRef.current = null; setProfileMode('saved')
    return { error: null }
  }, [userId, update, setProfileMode])

  const addFolder = useCallback(async (name) => {
    const { data, error } = await store.createFolder(name)
    if (!error && data) setFolders(prev => [...prev, data])
    return { data, error }
  }, [])

  const renameFolder = useCallback(async (id, name) => {
    const n = String(name).trim().slice(0, 60)
    if (!n) return { error: { message: 'A folder needs a name.' } }
    const { error } = await store.renameFolder(id, n)
    if (!error) setFolders(prev => prev.map(f => (f.id === id ? { ...f, name: n } : f)))
    return { error }
  }, [])

  const removeFolder = useCallback(async (id) => {
    const { error } = await store.deleteFolder(id)
    if (error) return { error }
    setFolders(prev => prev.filter(f => f.id !== id))
    setChats(prev => prev.map(c => (c.folder_id === id ? { ...c, folder_id: null } : c)))
    return { error: null }
  }, [])

  const value = useMemo(() => ({
    enabled: CHAT_ENABLED,
    role: profile?.role === 'poster' ? 'poster' : userId ? 'renter' : 'visitor',
    signedIn: Boolean(userId), saving, returned,
    messages, busy, statusLine, loadingChat, chatId, chats, folders,
    draft, setDraft,
    send, stop, retry, addLocalCard, markCard,
    prefs, profileOn, profileMode, loadPrefs, setProfileMode, askAbout,
    newChat, openChat, renameChat, moveChat, removeChat, removeAllChats, addFolder, renameFolder, removeFolder,
    panelOpen, openPanel: () => setPanelOpen(true), closePanel: () => setPanelOpen(false), keepForSignUp,
    listing, setListing,
    inline: inline > 0, showInline: () => setInline(n => n + 1), hideInline: () => setInline(n => Math.max(0, n - 1)),
  }), [inline, profile?.role, userId, saving, returned, messages, busy, statusLine, loadingChat, chatId, chats, folders, draft, send, stop, retry, addLocalCard, markCard,
    prefs, profileOn, profileMode, loadPrefs, setProfileMode, askAbout,
    newChat, openChat, renameChat, moveChat, removeChat, removeAllChats, addFolder, renameFolder, removeFolder, panelOpen, listing, keepForSignUp])

  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>
}

export function useChat() {
  return useContext(ChatContext)
}
